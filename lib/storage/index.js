import {
  createCloudinaryStorageAdapter,
  getCloudinaryMissingConfig,
  isCloudinaryConfigured,
} from '@/lib/storage/cloudinary';
import {
  createGcsStorageAdapter,
  getGcsMissingConfig,
  isGcsConfigured,
} from '@/lib/storage/google-cloud';
import {
  getR2BucketName,
  getR2Client,
  getR2MissingConfig,
  isR2Configured,
} from '@/lib/storage/r2';
import { createLocalDevStorageAdapter } from '@/features/storage/adapters/local-dev-adapter';
import { createR2StorageAdapter } from '@/features/storage/adapters/r2-adapter';

export {
  createCloudinaryStorageAdapter,
  getCloudinaryMissingConfig,
  isCloudinaryConfigured,
} from '@/lib/storage/cloudinary';
export {
  createGcsStorageAdapter,
  getGcsMissingConfig,
  isGcsConfigured,
} from '@/lib/storage/google-cloud';
export {
  getR2BucketName,
  getR2Client,
  getR2MissingConfig,
  isR2Configured,
} from '@/lib/storage/r2';

const globalForStorage = globalThis;

/**
 * Resolves the active storage provider from environment variables:
 *   - `STORAGE_PROVIDER=cloudinary` (default on Vercel and production hosts)
 *   - `STORAGE_PROVIDER=gcs` (future migration target)
 *   - `STORAGE_PROVIDER=r2` (legacy optional support)
 *   - `STORAGE_PROVIDER=local` (local dev only; never permitted on Vercel)
 */
export function resolveStorageSelection() {
  const requested = (process.env.STORAGE_PROVIDER || '').trim().toLowerCase();
  const onVercel = Boolean(process.env.VERCEL);
  const isProduction = process.env.NODE_ENV === 'production';

  const cloudinaryReady = isCloudinaryConfigured();
  const r2Ready = isR2Configured();

  if (requested === 'gcs') {
    if (isGcsConfigured()) {
      return {
        provider: null,
        reason:
          'Google Cloud Storage SDK adapter is not enabled in the prototype build. Set STORAGE_PROVIDER=cloudinary.',
      };
    }
    return {
      provider: null,
      reason: `Google Cloud Storage is selected but not configured (${getGcsMissingConfig().join(', ')}). Use STORAGE_PROVIDER=cloudinary for the prototype.`,
    };
  }

  if (onVercel) {
    if (requested === 'local') {
      return {
        provider: null,
        reason:
          'STORAGE_PROVIDER=local is not allowed on Vercel because the serverless filesystem is temporary. Configure Cloudinary credentials instead.',
      };
    }
    if (requested === 'r2') {
      if (r2Ready) return { provider: 'r2' };
      return {
        provider: null,
        reason: `Storage is not configured. Missing: ${getR2MissingConfig().join(', ')}.`,
      };
    }
    if (cloudinaryReady) return { provider: 'cloudinary' };
    return {
      provider: null,
      reason: `Cloudinary storage is not configured. Set ${getCloudinaryMissingConfig().join(', ')} and STORAGE_PROVIDER=cloudinary.`,
    };
  }

  if (requested === 'cloudinary') {
    if (cloudinaryReady) return { provider: 'cloudinary' };
    return {
      provider: null,
      reason: `Cloudinary storage is selected but incomplete. Missing: ${getCloudinaryMissingConfig().join(', ')}.`,
    };
  }

  if (requested === 'r2') {
    if (r2Ready) return { provider: 'r2' };
    return {
      provider: null,
      reason: `R2 storage is selected but incomplete. Missing: ${getR2MissingConfig().join(', ')}.`,
    };
  }

  if (isProduction && requested !== 'local') {
    if (cloudinaryReady) return { provider: 'cloudinary' };
    if (r2Ready) return { provider: 'r2' };
    return {
      provider: null,
      reason: `Cloud storage is not configured. Set ${getCloudinaryMissingConfig().join(', ')} and STORAGE_PROVIDER=cloudinary.`,
    };
  }

  if (!requested && cloudinaryReady) {
    return { provider: 'cloudinary' };
  }

  return { provider: 'local' };
}

export function getActiveStorageProvider() {
  return resolveStorageSelection().provider;
}

export function isStorageConfigured() {
  return Boolean(resolveStorageSelection().provider);
}

function buildAdapter(provider) {
  if (provider === 'cloudinary') return createCloudinaryStorageAdapter();
  if (provider === 'r2') return createR2StorageAdapter();
  if (provider === 'gcs') return createGcsStorageAdapter();
  return createLocalDevStorageAdapter();
}

export function getStorageAdapter() {
  const { provider, reason } = resolveStorageSelection();
  if (!provider) {
    const error = new Error(reason);
    error.code = 'STORAGE_UNAVAILABLE';
    throw error;
  }
  const cacheKey = `__rixaStorage_${provider}`;
  if (!globalForStorage[cacheKey]) {
    globalForStorage[cacheKey] = buildAdapter(provider);
  }
  return globalForStorage[cacheKey];
}

export function getStorageAdapterFor(providerName) {
  if (providerName === 'cloudinary') {
    if (!isCloudinaryConfigured()) {
      const error = new Error(
        'This asset is stored in Cloudinary, which is not configured on this server.'
      );
      error.code = 'STORAGE_UNAVAILABLE';
      throw error;
    }
    globalForStorage.__rixaStorage_cloudinary ||= createCloudinaryStorageAdapter();
    return globalForStorage.__rixaStorage_cloudinary;
  }
  if (providerName === 'r2') {
    if (!isR2Configured()) {
      const error = new Error(
        'This asset was stored in legacy object storage that is not configured on this server.'
      );
      error.code = 'STORAGE_UNAVAILABLE';
      throw error;
    }
    globalForStorage.__rixaStorage_r2 ||= createR2StorageAdapter();
    return globalForStorage.__rixaStorage_r2;
  }
  if (providerName === 'local') {
    if (process.env.VERCEL) {
      const error = new Error(
        'This asset was stored in local development storage and is not available on this deployment.'
      );
      error.code = 'STORAGE_UNAVAILABLE';
      throw error;
    }
    globalForStorage.__rixaStorage_local ||= createLocalDevStorageAdapter();
    return globalForStorage.__rixaStorage_local;
  }
  if (providerName === 'gcs') {
    globalForStorage.__rixaStorage_gcs ||= createGcsStorageAdapter();
    return globalForStorage.__rixaStorage_gcs;
  }
  throw new Error(`Unknown storage provider "${providerName}".`);
}

export function getStorageStatus() {
  const { provider, reason } = resolveStorageSelection();
  if (provider === 'cloudinary') {
    return {
      provider: 'cloudinary',
      ready: true,
      durable: true,
      label: 'STORAGE CONNECTED',
      message:
        'Cloudinary cloud storage is connected for sketches, 2D designs and 3D models.',
    };
  }
  if (provider === 'r2') {
    return {
      provider: 'r2',
      ready: true,
      durable: true,
      label: 'STORAGE CONNECTED',
      message: 'Cloud object storage is connected.',
    };
  }
  if (provider === 'local') {
    return {
      provider: 'local',
      ready: true,
      durable: false,
      label: 'Local Development Storage',
      message:
        'Files are saved in .local-storage on this machine for development only. Set Cloudinary credentials for cloud storage.',
    };
  }
  return {
    provider: null,
    ready: false,
    durable: false,
    label: 'STORAGE NOT CONFIGURED',
    message: reason,
  };
}

// Provider-independent high-level storage facade
export async function uploadFile(key, body, options) {
  return getStorageAdapter().putObject(key, body, options);
}

export async function deleteFile(key, providerName) {
  const adapter = providerName ? getStorageAdapterFor(providerName) : getStorageAdapter();
  return adapter.deleteObject(key);
}

export async function getFileUrl(key, options = {}) {
  const adapter = options.providerName
    ? getStorageAdapterFor(options.providerName)
    : getStorageAdapter();
  return adapter.createReadUrl(key, options);
}

export async function getStorageMetadata(key, providerName) {
  const adapter = providerName ? getStorageAdapterFor(providerName) : getStorageAdapter();
  return adapter.headObject(key);
}
