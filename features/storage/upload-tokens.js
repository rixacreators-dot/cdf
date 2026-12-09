import crypto from 'node:crypto';

const TOKEN_TTL_MS = 15 * 60 * 1000;

function getSigningKey() {
  const secret = (process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || '').trim();
  if (!secret) {
    throw new Error('AUTH_SECRET is required to sign upload tokens.');
  }
  return crypto.createHash('sha256').update(`rixa-upload-token:${secret}`).digest();
}

/**
 * A signed, short-lived token that authorises one specific upload: the object
 * key, owner, declared type and size limit. It is returned by the upload init
 * endpoint and must be presented again to complete the upload, so a student
 * can never register an object key they were not issued.
 */
export function signUploadToken(payload) {
  const body = Buffer.from(
    JSON.stringify({ ...payload, exp: Date.now() + TOKEN_TTL_MS })
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningKey())
    .update(body)
    .digest('base64url');
  return `${body}.${signature}`;
}

export function verifyUploadToken(token) {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const [body, signature] = token.split('.');
  if (!body || !signature) return null;
  const expected = crypto
    .createHmac('sha256', getSigningKey())
    .update(body)
    .digest('base64url');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}
