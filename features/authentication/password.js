import { hash, verify, Algorithm } from '@node-rs/argon2';

const ARGON2ID_OPTIONS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 65536, // 64 MiB
  timeCost: 3,
  parallelism: 1,
};

/**
 * Hash a plaintext password using Argon2id.
 * @param {string} password
 * @returns {Promise<string>}
 */
export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('Password must be a non-empty string.');
  }
  return hash(password, ARGON2ID_OPTIONS);
}

/**
 * Verify a plaintext password against a stored Argon2id hash.
 * @param {string} storedHash
 * @param {string} password
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(storedHash, password) {
  if (!storedHash || typeof password !== 'string' || password.length === 0) {
    return false;
  }
  try {
    return await verify(storedHash, password, ARGON2ID_OPTIONS);
  } catch {
    return false;
  }
}
