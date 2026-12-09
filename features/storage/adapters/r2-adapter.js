import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getR2BucketName, getR2Client } from '@/lib/storage';
import { assertSafeObjectKey } from '@/features/storage/object-keys';

const UPLOAD_URL_TTL_SECONDS = 300;
const READ_URL_TTL_SECONDS = 300;

function isNotFound(error) {
  return (
    error?.name === 'NotFound' ||
    error?.name === 'NoSuchKey' ||
    error?.$metadata?.httpStatusCode === 404
  );
}

/**
 * R2StorageAdapter: Cloudflare R2 (S3-compatible) production storage.
 *
 * The bucket must stay private. Browsers only ever receive short-lived
 * presigned URLs generated on the server; R2 credentials never leave the server.
 */
export function createR2StorageAdapter() {
  const client = () => getR2Client();
  const bucket = () => getR2BucketName();

  async function headObject(key) {
    assertSafeObjectKey(key);
    try {
      const out = await client().send(
        new HeadObjectCommand({ Bucket: bucket(), Key: key })
      );
      return {
        size: out.ContentLength ?? 0,
        contentType: out.ContentType,
        lastModified: out.LastModified,
      };
    } catch (error) {
      if (isNotFound(error)) return null;
      throw error;
    }
  }

  return {
    provider: 'r2',
    durable: true,
    supportsDirectReadUrls: true,

    async putObject(key, body, { contentType, metadata } = {}) {
      assertSafeObjectKey(key);
      const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body);
      await client().send(
        new PutObjectCommand({
          Bucket: bucket(),
          Key: key,
          Body: buffer,
          ContentType: contentType,
          ContentLength: buffer.length,
          Metadata: metadata,
        })
      );
      return { size: buffer.length };
    },

    async getObject(key) {
      assertSafeObjectKey(key);
      try {
        const out = await client().send(
          new GetObjectCommand({ Bucket: bucket(), Key: key })
        );
        return Buffer.from(await out.Body.transformToByteArray());
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },

    async getObjectStream(key) {
      assertSafeObjectKey(key);
      try {
        const out = await client().send(
          new GetObjectCommand({ Bucket: bucket(), Key: key })
        );
        return { stream: out.Body.transformToWebStream(), size: out.ContentLength };
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },

    headObject,

    async deleteObject(key) {
      assertSafeObjectKey(key);
      await client().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
    },

    async copyObject(sourceKey, destinationKey) {
      assertSafeObjectKey(sourceKey);
      assertSafeObjectKey(destinationKey);
      await client().send(
        new CopyObjectCommand({
          Bucket: bucket(),
          Key: destinationKey,
          CopySource: `${bucket()}/${sourceKey}`,
        })
      );
    },

    async listObjects(prefix) {
      const results = [];
      let ContinuationToken;
      do {
        const out = await client().send(
          new ListObjectsV2Command({
            Bucket: bucket(),
            Prefix: prefix,
            ContinuationToken,
          })
        );
        for (const item of out.Contents || []) {
          results.push({ key: item.Key, size: item.Size ?? 0 });
        }
        ContinuationToken = out.IsTruncated ? out.NextContinuationToken : undefined;
      } while (ContinuationToken);
      return results;
    },

    async createUploadTarget({ key, contentType, size }) {
      assertSafeObjectKey(key);
      const url = await getSignedUrl(
        client(),
        new PutObjectCommand({
          Bucket: bucket(),
          Key: key,
          ContentType: contentType,
          ContentLength: size,
        }),
        { expiresIn: UPLOAD_URL_TTL_SECONDS }
      );
      return { method: 'PUT', url, headers: { 'Content-Type': contentType } };
    },

    async createReadUrl(key, { downloadName, contentType } = {}) {
      assertSafeObjectKey(key);
      return getSignedUrl(
        client(),
        new GetObjectCommand({
          Bucket: bucket(),
          Key: key,
          ResponseContentType: contentType,
          ResponseContentDisposition: downloadName
            ? `attachment; filename="${downloadName.replace(/[^\w.-]/g, '_')}"`
            : undefined,
          ResponseCacheControl: 'private, max-age=300',
        }),
        { expiresIn: READ_URL_TTL_SECONDS }
      );
    },
  };
}
