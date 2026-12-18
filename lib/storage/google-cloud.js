/**
 * Future Google Cloud Storage Provider (Migration-Ready Stub)
 *
 * Reserved for post-prototype migration when `STORAGE_PROVIDER=gcs`.
 * Does not connect to Google Cloud or require GCS credentials during the
 * Cloudinary prototype phase.
 */

export function isGcsConfigured() {
  return Boolean(
    (process.env.GCS_BUCKET_NAME || '').trim() &&
      (process.env.GCS_PROJECT_ID || '').trim() &&
      (process.env.GCS_CLIENT_EMAIL || '').trim() &&
      (process.env.GCS_PRIVATE_KEY || '').trim()
  );
}

export function getGcsMissingConfig() {
  const missing = [];
  if (!(process.env.GCS_BUCKET_NAME || '').trim()) missing.push('GCS_BUCKET_NAME');
  if (!(process.env.GCS_PROJECT_ID || '').trim()) missing.push('GCS_PROJECT_ID');
  if (!(process.env.GCS_CLIENT_EMAIL || '').trim()) missing.push('GCS_CLIENT_EMAIL');
  if (!(process.env.GCS_PRIVATE_KEY || '').trim()) missing.push('GCS_PRIVATE_KEY');
  return missing;
}

function notActiveError() {
  const error = new Error(
    'Google Cloud Storage is reserved for post-prototype migration. Set STORAGE_PROVIDER=cloudinary for the prototype.'
  );
  error.code = 'STORAGE_UNAVAILABLE';
  return error;
}

export function createGcsStorageAdapter() {
  const fail = async () => {
    throw notActiveError();
  };

  return {
    provider: 'gcs',
    durable: true,
    supportsDirectReadUrls: true,
    putObject: fail,
    uploadFile: fail,
    getObject: fail,
    getObjectStream: fail,
    headObject: fail,
    getStorageMetadata: fail,
    deleteObject: fail,
    deleteFile: fail,
    copyObject: fail,
    listObjects: fail,
    createUploadTarget: fail,
    createReadUrl: fail,
    getFileUrl: fail,
  };
}
