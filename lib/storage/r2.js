import { S3Client } from '@aws-sdk/client-s3';

const globalForR2 = globalThis;

function getR2Config() {
  return {
    accountId: process.env.R2_ACCOUNT_ID?.trim() || '',
    accessKeyId: process.env.R2_ACCESS_KEY_ID?.trim() || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY?.trim() || '',
    bucketName: process.env.R2_BUCKET_NAME?.trim() || '',
    region: process.env.R2_REGION?.trim() || 'auto',
    endpoint: process.env.R2_ENDPOINT?.trim() || '',
  };
}

export function isR2Configured() {
  const cfg = getR2Config();
  return Boolean(
    cfg.accountId && cfg.accessKeyId && cfg.secretAccessKey && cfg.bucketName
  );
}

export function getR2MissingConfig() {
  const cfg = getR2Config();
  const missing = [];
  if (!cfg.accountId) missing.push('R2_ACCOUNT_ID');
  if (!cfg.accessKeyId) missing.push('R2_ACCESS_KEY_ID');
  if (!cfg.secretAccessKey) missing.push('R2_SECRET_ACCESS_KEY');
  if (!cfg.bucketName) missing.push('R2_BUCKET_NAME');
  return missing;
}

export function getR2BucketName() {
  const cfg = getR2Config();
  if (!cfg.bucketName) {
    throw new Error('R2_BUCKET_NAME environment variable is not configured.');
  }
  return cfg.bucketName;
}

export function getR2Client() {
  const cfg = getR2Config();
  if (!isR2Configured()) {
    throw new Error(
      'Cloudflare R2 credentials are incomplete. Configure R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME on the server.'
    );
  }

  if (!globalForR2.__rixaR2Client) {
    globalForR2.__rixaR2Client = new S3Client({
      region: cfg.region,
      endpoint: cfg.endpoint || `https://${cfg.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
    });
  }

  return globalForR2.__rixaR2Client;
}
