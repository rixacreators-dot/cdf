import crypto from 'crypto';
import { GetObjectCommand, PutObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getR2BucketName, getR2Client, isR2Configured } from '@/lib/storage';

const ALLOWED_MIME_BY_KIND = {
  SKETCH_ORIGINAL: ['image/png', 'image/jpeg', 'image/webp'],
  REFERENCE_PHOTO: ['image/png', 'image/jpeg', 'image/webp'],
  REFINED_2D: ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'],
  MODEL_3D_GLB: ['model/gltf-binary', 'model/gltf+json', 'application/octet-stream'],
  TEXTURE_MAP: ['image/png', 'image/jpeg', 'image/webp'],
  ANIMATION_CLIP: ['model/gltf-binary', 'application/json', 'application/octet-stream'],
  COURSE_MEDIA: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'video/mp4'],
  CERTIFICATE_PDF: ['application/pdf'],
};

const MAX_BYTES_BY_KIND = {
  SKETCH_ORIGINAL: 20 * 1024 * 1024,
  REFERENCE_PHOTO: 20 * 1024 * 1024,
  REFINED_2D: 25 * 1024 * 1024,
  MODEL_3D_GLB: 100 * 1024 * 1024,
  TEXTURE_MAP: 25 * 1024 * 1024,
  ANIMATION_CLIP: 50 * 1024 * 1024,
  COURSE_MEDIA: 100 * 1024 * 1024,
  CERTIFICATE_PDF: 15 * 1024 * 1024,
};

function sanitizeFilename(filename) {
  const base = filename.split(/[/\\]/).pop() || 'asset';
  return base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
}

/**
 * Build a non-public, deterministic tenant-scoped R2 object key.
 */
export function buildAssetStorageKey({ userId, assetKind, submissionId, filename }) {
  const safeName = sanitizeFilename(filename);
  const uniqueId = crypto.randomUUID();
  const folder = assetKind.toLowerCase();

  if (submissionId) {
    return `private/students/${userId}/submissions/${submissionId}/${folder}/${uniqueId}-${safeName}`;
  }
  return `private/users/${userId}/${folder}/${uniqueId}-${safeName}`;
}

/**
 * Generate a short-lived presigned PUT URL for private R2 upload.
 */
export async function createPresignedUploadUrl({
  userId,
  assetKind,
  filename,
  contentType,
  sizeBytes,
  submissionId,
}) {
  if (!isR2Configured()) {
    throw new Error('Cloudflare R2 storage is not configured.');
  }

  const allowedTypes = ALLOWED_MIME_BY_KIND[assetKind] || [];
  if (!allowedTypes.includes(contentType)) {
    throw new Error(`Unsupported MIME type "${contentType}" for ${assetKind}.`);
  }

  const maxBytes = MAX_BYTES_BY_KIND[assetKind] || 20 * 1024 * 1024;
  if (sizeBytes > maxBytes) {
    throw new Error(`File exceeds maximum allowed size for ${assetKind}.`);
  }

  const key = buildAssetStorageKey({ userId, assetKind, submissionId, filename });
  const client = getR2Client();
  const bucket = getR2BucketName();

  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: contentType,
    ContentLength: sizeBytes,
    Metadata: {
      uploadedBy: userId,
      assetKind,
    },
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 300 });

  return {
    uploadUrl,
    storageKey: key,
    expiresInSeconds: 300,
  };
}

/**
 * Generate a short-lived presigned GET URL for private R2 asset retrieval.
 */
export async function createPresignedDownloadUrl({ storageKey, expiresInSeconds = 300 }) {
  if (!isR2Configured()) {
    throw new Error('Cloudflare R2 storage is not configured.');
  }
  if (!storageKey) {
    throw new Error('A storage key is required.');
  }

  const client = getR2Client();
  const bucket = getR2BucketName();

  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: storageKey,
  });

  const downloadUrl = await getSignedUrl(client, command, {
    expiresIn: expiresInSeconds,
  });

  return {
    downloadUrl,
    expiresInSeconds,
  };
}

/**
 * Verify that an object exists in R2 before recording its metadata in PostgreSQL.
 */
export async function verifyObjectExists(storageKey) {
  if (!isR2Configured()) {
    return false;
  }

  const client = getR2Client();
  const bucket = getR2BucketName();

  try {
    await client.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: storageKey,
      })
    );
    return true;
  } catch {
    return false;
  }
}
