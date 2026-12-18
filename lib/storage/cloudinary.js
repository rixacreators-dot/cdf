import dns from 'node:dns';
import https from 'node:https';
import net from 'node:net';
import { v2 as cloudinary } from 'cloudinary';
import { Readable } from 'node:stream';
import { assertSafeObjectKey } from '@/features/storage/object-keys';

// Prefer IPv4 first and avoid Node Happy-Eyeballs 250ms stall on Windows networks.
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const READ_URL_TTL_SECONDS = 300;
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']);
const RAW_3D_EXTENSIONS = new Set(['glb', 'gltf', 'obj', 'fbx', 'stl', 'usdz', 'ply']);

const MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  obj: 'model/obj',
  fbx: 'application/octet-stream',
  stl: 'model/stl',
  json: 'application/json',
  pdf: 'application/pdf',
};

function getCloudinaryConfig() {
  return {
    cloudName: (process.env.CLOUDINARY_CLOUD_NAME || '').trim(),
    apiKey: (process.env.CLOUDINARY_API_KEY || '').trim(),
    apiSecret: (process.env.CLOUDINARY_API_SECRET || '').trim(),
  };
}

export function isCloudinaryConfigured() {
  const cfg = getCloudinaryConfig();
  return Boolean(cfg.cloudName && cfg.apiKey && cfg.apiSecret);
}

export function getCloudinaryMissingConfig() {
  const cfg = getCloudinaryConfig();
  const missing = [];
  if (!cfg.cloudName) missing.push('CLOUDINARY_CLOUD_NAME');
  if (!cfg.apiKey) missing.push('CLOUDINARY_API_KEY');
  if (!cfg.apiSecret) missing.push('CLOUDINARY_API_SECRET');
  return missing;
}

function getConfiguredCloudinary() {
  const cfg = getCloudinaryConfig();
  if (!isCloudinaryConfigured()) {
    const error = new Error(
      `Cloudinary storage is not configured. Missing: ${getCloudinaryMissingConfig().join(', ')}.`
    );
    error.code = 'STORAGE_UNAVAILABLE';
    throw error;
  }
  cloudinary.config({
    cloud_name: cfg.cloudName,
    api_key: cfg.apiKey,
    api_secret: cfg.apiSecret,
    secure: true,
    urlAnalytics: false,
  });
  return { client: cloudinary, cfg };
}

/**
 * Determines the Cloudinary resource_type and public_id from a RIXA storage key.
 * - Image sketches/designs use `resource_type: 'image'` with publicId without extension.
 * - 3D models (.glb, .gltf, .obj, etc.) and JSON documents strictly use
 *   `resource_type: 'raw'` with the extension preserved in publicId so Cloudinary
 *   never treats 3D binaries as images or applies transformations.
 */
export function classifyCloudinaryKey(key, contentType = '') {
  assertSafeObjectKey(key);
  const lastDot = key.lastIndexOf('.');
  const ext = lastDot > -1 ? key.slice(lastDot + 1).toLowerCase() : '';
  const isImage =
    IMAGE_EXTENSIONS.has(ext) ||
    (String(contentType).startsWith('image/') && !RAW_3D_EXTENSIONS.has(ext));

  if (isImage) {
    return {
      resourceType: 'image',
      publicId: ext ? key.slice(0, lastDot) : key,
      format: ext || '',
      isThreeD: false,
    };
  }

  return {
    resourceType: 'raw',
    publicId: key,
    format: '',
    extension: ext,
    isThreeD: RAW_3D_EXTENSIONS.has(ext) || contentType === 'model/gltf-binary',
  };
}

export function formatCloudinaryError(error, { fileSize } = {}) {
  const rawMessage =
    error?.error?.message ||
    error?.message ||
    (typeof error === 'string' ? error : 'Cloudinary storage request failed.');
  const lower = String(rawMessage).toLowerCase();

  const sizeMatch = String(rawMessage).match(/maximum is\s+(\d+)/i);
  if (
    lower.includes('file size too large') ||
    lower.includes('maximum is') ||
    error?.http_code === 413
  ) {
    const limitMb = sizeMatch ? (Number(sizeMatch[1]) / 1048576).toFixed(0) : '10';
    const actualMb = fileSize ? `${(fileSize / 1048576).toFixed(1)} MB` : 'this file';
    return new Error(
      `Cloudinary rejected ${actualMb} because it exceeds your account's ${limitMb} MB per-file upload limit (Cloudinary free-plan limit is 10 MB). Compress the model below ${limitMb} MB, upgrade your Cloudinary plan, or migrate to Google Cloud Storage.`
    );
  }

  if (lower.includes('invalid signature') || lower.includes('must supply api_key') || error?.http_code === 401) {
    return new Error(
      'Cloudinary authentication failed. Verify CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET on the server.'
    );
  }

  return new Error(rawMessage);
}

function isNotFoundError(error) {
  const code = error?.http_code || error?.error?.http_code || error?.statusCode;
  const msg = String(error?.message || error?.error?.message || '').toLowerCase();
  return code === 404 || msg.includes('resource not found') || msg.includes('not found');
}

function httpsGetResponse(targetUrl, redirectsLeft = 3) {
  return new Promise((resolve, reject) => {
    const req = https.get(targetUrl, { family: 4, timeout: 30000 }, (res) => {
      const status = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(status) && res.headers.location && redirectsLeft > 0) {
        res.resume();
        const nextUrl = new URL(res.headers.location, targetUrl).toString();
        resolve(httpsGetResponse(nextUrl, redirectsLeft - 1));
        return;
      }
      resolve(res);
    });
    req.on('timeout', () => req.destroy(new Error('Cloudinary read request timed out.')));
    req.on('error', reject);
  });
}

function bufferFromBody(body) {
  if (Buffer.isBuffer(body)) return Promise.resolve(body);
  if (body instanceof Uint8Array) return Promise.resolve(Buffer.from(body));
  if (typeof body?.getReader === 'function') {
    return new Response(body).arrayBuffer().then((ab) => Buffer.from(ab));
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    body.on('data', (chunk) => chunks.push(chunk));
    body.on('end', () => resolve(Buffer.concat(chunks)));
    body.on('error', reject);
  });
}

/**
 * CloudinaryStorageAdapter
 *
 * Server-side Cloudinary integration for sketches, 2D garment designs, and 3D models.
 * Uses `type: 'authenticated'` so assets are never publicly exposed without a
 * server-signed delivery URL, and never exposes CLOUDINARY_API_SECRET to browsers.
 */
export function createCloudinaryStorageAdapter() {
  async function headObject(key) {
    const { client } = getConfiguredCloudinary();
    const { resourceType, publicId, format } = classifyCloudinaryKey(key);
    try {
      const resource = await client.api.resource(publicId, {
        resource_type: resourceType,
        type: 'authenticated',
      });
      const resolvedExt = resource.format || format || key.split('.').pop()?.toLowerCase() || '';
      return {
        size: resource.bytes ?? 0,
        contentType: MIME_BY_EXT[resolvedExt] || 'application/octet-stream',
        lastModified: resource.created_at ? new Date(resource.created_at) : undefined,
        storageMetadata: {
          provider: 'cloudinary',
          assetId: resource.asset_id || null,
          publicId: resource.public_id,
          resourceType: resource.resource_type,
          deliveryType: resource.type || 'authenticated',
          format: resource.format || null,
          version: resource.version || null,
          width: resource.width || null,
          height: resource.height || null,
        },
      };
    } catch (error) {
      if (isNotFoundError(error)) return null;
      throw formatCloudinaryError(error);
    }
  }

  async function createReadUrl(key, { downloadName } = {}) {
    const { client } = getConfiguredCloudinary();
    const { resourceType, publicId, format } = classifyCloudinaryKey(key);

    if (downloadName) {
      const expiresAt = Math.floor(Date.now() / 1000) + READ_URL_TTL_SECONDS;
      let dlFormat = format;
      if (resourceType === 'image') {
        const meta = await headObject(key).catch(() => null);
        dlFormat = meta?.storageMetadata?.format || format || '';
      }
      return client.utils.private_download_url(publicId, dlFormat, {
        resource_type: resourceType,
        type: 'authenticated',
        attachment: true,
        expires_at: expiresAt,
      });
    }

    // Inline signed delivery URL without transformations: preserves exact
    // uploaded pixels for images and exact binary bytes for 3D GLB files.
    return client.url(publicId, {
      resource_type: resourceType,
      type: 'authenticated',
      sign_url: true,
      secure: true,
    });
  }

  async function putObject(key, body, { contentType, metadata } = {}) {
    const { client } = getConfiguredCloudinary();
    const { resourceType, publicId } = classifyCloudinaryKey(key, contentType);
    const buffer = await bufferFromBody(body);

    const contextPairs = metadata
      ? Object.entries(metadata)
          .filter(([, value]) => value != null && String(value).length > 0)
          .map(([k, v]) => `${k}=${String(v).replace(/[|=]/g, '_')}`)
          .join('|')
      : undefined;

    try {
      const uploaded = await new Promise((resolve, reject) => {
        const stream = client.uploader.upload_stream(
          {
            resource_type: resourceType,
            public_id: publicId,
            type: 'authenticated',
            overwrite: false,
            invalidate: true,
            ...(contextPairs ? { context: contextPairs } : {}),
          },
          (error, result) => {
            if (error) reject(error);
            else resolve(result);
          }
        );
        Readable.from(buffer).pipe(stream);
      });

      return {
        size: uploaded.bytes ?? buffer.length,
        storageMetadata: {
          provider: 'cloudinary',
          assetId: uploaded.asset_id || null,
          publicId: uploaded.public_id,
          resourceType: uploaded.resource_type,
          deliveryType: uploaded.type || 'authenticated',
          format: uploaded.format || null,
          version: uploaded.version || null,
        },
      };
    } catch (error) {
      throw formatCloudinaryError(error, { fileSize: buffer.length });
    }
  }

  async function getObjectStream(key) {
    const { client } = getConfiguredCloudinary();
    const { resourceType, publicId, format } = classifyCloudinaryKey(key);
    const expiresAt = Math.floor(Date.now() / 1000) + READ_URL_TTL_SECONDS;
    let dlFormat = format;
    if (resourceType === 'image') {
      const head = await headObject(key);
      if (!head) return null;
      dlFormat = head.storageMetadata?.format || format || '';
    }
    const downloadUrl = client.utils.private_download_url(publicId, dlFormat, {
      resource_type: resourceType,
      type: 'authenticated',
      attachment: false,
      expires_at: expiresAt,
    });
    const res = await httpsGetResponse(downloadUrl);
    const status = res.statusCode || 0;
    if (status === 404) {
      res.resume();
      return null;
    }
    if (status < 200 || status >= 300) {
      res.resume();
      throw new Error(`Cloudinary read failed (${status}).`);
    }
    const headerLen = Number(res.headers['content-length']) || undefined;
    return { stream: Readable.toWeb(res), size: headerLen };
  }

  async function getObject(key) {
    const streamObj = await getObjectStream(key);
    if (!streamObj) return null;
    return Buffer.from(await new Response(streamObj.stream).arrayBuffer());
  }

  async function deleteObject(key) {
    const { client } = getConfiguredCloudinary();
    const { resourceType, publicId } = classifyCloudinaryKey(key);
    try {
      await client.uploader.destroy(publicId, {
        resource_type: resourceType,
        type: 'authenticated',
        invalidate: true,
      });
    } catch (error) {
      if (!isNotFoundError(error)) {
        throw formatCloudinaryError(error);
      }
    }
  }

  async function copyObject(sourceKey, destinationKey) {
    const buffer = await getObject(sourceKey);
    if (!buffer) {
      throw new Error('Source object not found in Cloudinary.');
    }
    const head = await headObject(sourceKey);
    await putObject(destinationKey, buffer, { contentType: head?.contentType });
  }

  async function listObjects(prefix = '') {
    const { client } = getConfiguredCloudinary();
    const results = [];
    for (const resourceType of ['image', 'raw']) {
      let nextCursor;
      do {
        const res = await client.api.resources({
          type: 'authenticated',
          resource_type: resourceType,
          prefix: prefix || undefined,
          max_results: 100,
          next_cursor: nextCursor,
        });
        for (const item of res.resources || []) {
          const fullKey =
            resourceType === 'image' && item.format ? `${item.public_id}.${item.format}` : item.public_id;
          results.push({ key: fullKey, size: item.bytes ?? 0 });
        }
        nextCursor = res.next_cursor;
      } while (nextCursor);
    }
    return results;
  }

  async function createUploadTarget({ key, contentType }) {
    const { client, cfg } = getConfiguredCloudinary();
    const { resourceType, publicId } = classifyCloudinaryKey(key, contentType);
    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = {
      overwrite: 'false',
      public_id: publicId,
      timestamp,
      type: 'authenticated',
    };
    const signature = client.utils.api_sign_request(paramsToSign, cfg.apiSecret);

    return {
      method: 'POST',
      url: `https://api.cloudinary.com/v1_1/${cfg.cloudName}/${resourceType}/upload`,
      headers: {},
      formFields: {
        api_key: cfg.apiKey,
        timestamp: String(timestamp),
        signature,
        public_id: publicId,
        type: 'authenticated',
        overwrite: 'false',
      },
    };
  }

  return {
    provider: 'cloudinary',
    durable: true,
    supportsDirectReadUrls: true,
    putObject,
    uploadFile: putObject,
    getObject,
    getObjectStream,
    headObject,
    getStorageMetadata: headObject,
    deleteObject,
    deleteFile: deleteObject,
    copyObject,
    listObjects,
    createUploadTarget,
    createReadUrl,
    getFileUrl: createReadUrl,
  };
}
