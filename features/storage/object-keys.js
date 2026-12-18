import crypto from 'node:crypto';

const SAFE_KEY = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,400}$/;

/**
 * Reject anything that could escape a prefix or the storage root.
 */
export function assertSafeObjectKey(key) {
  if (
    typeof key !== 'string' ||
    !SAFE_KEY.test(key) ||
    key.includes('..') ||
    key.includes('//') ||
    key.endsWith('/')
  ) {
    throw new Error('Invalid storage object key.');
  }
  return key;
}

const EXTENSION_BY_MIME = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'model/gltf-binary': 'glb',
  'model/gltf+json': 'gltf',
  'application/json': 'json',
};

export function extensionForMime(mimeType) {
  return EXTENSION_BY_MIME[mimeType] || 'bin';
}

/**
 * Every student object lives under students/{userId}/..., which makes the
 * owner part of the key and lets ownership be re-checked from the key alone.
 */
export function studentKeyPrefix(userId) {
  if (!/^[A-Za-z0-9_-]+$/.test(userId)) {
    throw new Error('Invalid user id for storage key.');
  }
  return `students/${userId}/`;
}

export function buildStudentObjectKey({ userId, folder, mimeType }) {
  const safeFolder = String(folder)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');
  return `${studentKeyPrefix(userId)}${safeFolder}/${crypto.randomUUID()}.${extensionForMime(mimeType)}`;
}

export function sanitizeDisplayFileName(name, fallback = 'file') {
  const base = String(name || '')
    .split(/[/\\]/)
    .pop()
    .replace(/[^\w.\- ()]/g, '_')
    .trim()
    .slice(0, 120);
  return base || fallback;
}
