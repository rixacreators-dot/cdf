import crypto from 'crypto';
import { argon2idAsync } from '@noble/hashes/argon2.js';

const NATIVE_OPTIONS = {
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
};

const NOBLE_OPTIONS = {
  m: 19456, // OWASP minimum recommended Argon2id memory (19 MiB)
  t: 2,
  p: 1,
  dkLen: 32,
};

let nativeModuleCache = undefined;

async function getNativeArgon2() {
  if (nativeModuleCache !== undefined) {
    return nativeModuleCache;
  }
  try {
    const mod = await import('@node-rs/argon2');
    if (typeof mod.hash === 'function' && typeof mod.verify === 'function') {
      nativeModuleCache = mod;
      return nativeModuleCache;
    }
  } catch {
    // Fallback to pure-JS Argon2id on serverless environments without native addon
  }
  nativeModuleCache = null;
  return null;
}

function toBase64NoPad(bytes) {
  return Buffer.from(bytes).toString('base64').replace(/=+$/, '');
}

function fromBase64(str) {
  const padded = str.padEnd(str.length + ((4 - (str.length % 4)) % 4), '=');
  return Buffer.from(padded, 'base64');
}

function parsePhcArgon2id(phc) {
  // Format: $argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>
  const parts = phc.split('$');
  if (parts.length !== 6 || parts[1] !== 'argon2id') {
    return null;
  }

  const params = {};
  for (const pair of parts[3].split(',')) {
    const [k, v] = pair.split('=');
    params[k] = Number(v);
  }

  if (!params.m || !params.t || !params.p) {
    return null;
  }

  const salt = fromBase64(parts[4]);
  const expectedHash = fromBase64(parts[5]);
  return {
    m: params.m,
    t: params.t,
    p: params.p,
    salt,
    expectedHash,
  };
}

/**
 * Hash a plaintext password using Argon2id (native when available, pure-JS RFC 9106 fallback).
 * @param {string} password
 * @returns {Promise<string>}
 */
export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('Password must be a non-empty string.');
  }

  const native = await getNativeArgon2();
  if (native) {
    try {
      return await native.hash(password, {
        algorithm: native.Algorithm.Argon2id,
        ...NATIVE_OPTIONS,
      });
    } catch {
      nativeModuleCache = null;
    }
  }

  const salt = crypto.randomBytes(16);
  const derived = await argon2idAsync(password, salt, NOBLE_OPTIONS);
  return `$argon2id$v=19$m=${NOBLE_OPTIONS.m},t=${NOBLE_OPTIONS.t},p=${NOBLE_OPTIONS.p}$${toBase64NoPad(salt)}$${toBase64NoPad(derived)}`;
}

/**
 * Verify a plaintext password against a stored Argon2id PHC hash.
 * @param {string} storedHash
 * @param {string} password
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(storedHash, password) {
  if (!storedHash || typeof password !== 'string' || password.length === 0) {
    return false;
  }

  const native = await getNativeArgon2();
  if (native) {
    try {
      return await native.verify(storedHash, password, {
        algorithm: native.Algorithm.Argon2id,
        ...NATIVE_OPTIONS,
      });
    } catch {
      // Fall through to pure-JS verification
    }
  }

  const parsed = parsePhcArgon2id(storedHash);
  if (!parsed) {
    return false;
  }

  try {
    const derived = Buffer.from(
      await argon2idAsync(password, parsed.salt, {
        m: parsed.m,
        t: parsed.t,
        p: parsed.p,
        dkLen: parsed.expectedHash.length,
      })
    );
    if (derived.length !== parsed.expectedHash.length) {
      return false;
    }
    return crypto.timingSafeEqual(derived, parsed.expectedHash);
  } catch {
    return false;
  }
}
