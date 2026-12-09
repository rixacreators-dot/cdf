import { isR2Configured } from '@/lib/storage';
import { createLocalDevStorageAdapter } from '@/features/storage/adapters/local-dev-adapter';
import { createR2StorageAdapter } from '@/features/storage/adapters/r2-adapter';

/**
 * Storage adapter selection.
 *
 * Every service talks to storage only through the adapter interface
 * (putObject, getObject, getObjectStream, headObject, deleteObject,
 * copyObject, listObjects, createUploadTarget, createReadUrl), so switching
 * from local development storage to Cloudflare R2 is configuration only.
 *
 * Rules:
 *  - On Vercel, only R2 may be used. Local storage is never selected there,
 *    even if STORAGE_PROVIDER=local, because Vercel's filesystem is ephemeral.
 *  - In any other production runtime, R2 is required unless STORAGE_PROVIDER
 *    is explicitly "local" (useful for `next start` on a developer machine).
 *  - In development, local storage is the default; set STORAGE_PROVIDER=r2
 *    to test against a real bucket.
 */
export function resolveStorageSelection() {
  const requested = (process.env.STORAGE_PROVIDER || '').trim().toLowerCase();
  const onVercel = Boolean(process.env.VERCEL);
  const isProduction = process.env.NODE_ENV === 'production';
  const r2Ready = isR2Configured();

  if (onVercel) {
    if (r2Ready) return { provider: 'r2' };
    return {
      provider: null,
      reason:
        requested === 'local'
          ? 'STORAGE_PROVIDER=local is not allowed on Vercel: its filesystem is temporary and student work would be lost. Configure Cloudflare R2.'
          : 'Permanent storage is not configured. Connect Cloudflare R2 (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME) to enable design uploads in production.',
    };
  }

  if (requested === 'r2' || (isProduction && requested !== 'local')) {
    if (r2Ready) return { provider: 'r2' };
    return {
      provider: null,
      reason:
        'Cloudflare R2 is selected but its credentials are incomplete. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET_NAME.',
    };
  }

  return { provider: 'local' };
}

const globalForStorage = globalThis;

export function getStorageAdapter() {
  const { provider, reason } = resolveStorageSelection();
  if (!provider) {
    const error = new Error(reason);
    error.code = 'STORAGE_UNAVAILABLE';
    throw error;
  }
  const cacheKey = `__rixaStorage_${provider}`;
  if (!globalForStorage[cacheKey]) {
    globalForStorage[cacheKey] =
      provider === 'r2' ? createR2StorageAdapter() : createLocalDevStorageAdapter();
  }
  return globalForStorage[cacheKey];
}

/**
 * Returns the adapter that owns an existing object, so assets written by one
 * provider are still readable after the active provider changes.
 */
export function getStorageAdapterFor(providerName) {
  if (providerName === 'r2') {
    if (!isR2Configured()) {
      const error = new Error('This asset is stored in Cloudflare R2, which is not configured on this server.');
      error.code = 'STORAGE_UNAVAILABLE';
      throw error;
    }
    globalForStorage.__rixaStorage_r2 ||= createR2StorageAdapter();
    return globalForStorage.__rixaStorage_r2;
  }
  if (providerName === 'local') {
    if (process.env.VERCEL) {
      const error = new Error('This asset was stored in local development storage and is not available on this deployment.');
      error.code = 'STORAGE_UNAVAILABLE';
      throw error;
    }
    globalForStorage.__rixaStorage_local ||= createLocalDevStorageAdapter();
    return globalForStorage.__rixaStorage_local;
  }
  throw new Error(`Unknown storage provider "${providerName}".`);
}

/**
 * Human-readable storage status for the UI. Never claims persistence that
 * does not exist.
 */
export function getStorageStatus() {
  const { provider, reason } = resolveStorageSelection();
  if (provider === 'r2') {
    return {
      provider,
      ready: true,
      durable: true,
      label: 'Private R2 Storage Active',
      message: 'Designs are stored privately in Cloudflare R2.',
    };
  }
  if (provider === 'local') {
    return {
      provider,
      ready: true,
      durable: false,
      label: 'Local Development Storage',
      message:
        'Files are saved in .local-storage on this machine for development only. They are not permanent production storage.',
    };
  }
  return {
    provider: null,
    ready: false,
    durable: false,
    label: 'Storage Not Configured',
    message: reason,
  };
}
