const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS_PER_EMAIL = 5;
const MAX_ATTEMPTS_PER_IP = 20;

const globalForRateLimit = globalThis;
const attemptsStore =
  globalForRateLimit.__rixaAuthRateLimit ?? new Map();

if (process.env.NODE_ENV !== 'production') {
  globalForRateLimit.__rixaAuthRateLimit = attemptsStore;
}

function pruneExpired(entries, now) {
  return entries.filter((timestamp) => now - timestamp < WINDOW_MS);
}

function getRemainingWindowSeconds(entries, now) {
  if (entries.length === 0) return 0;
  const oldest = Math.min(...entries);
  return Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000));
}

/**
 * Check whether an authentication attempt is currently rate-limited.
 */
export function checkAuthRateLimit({ ip, email }) {
  const now = Date.now();
  const ipKey = `ip:${ip || 'unknown'}`;
  const emailKey = `email:${(email || '').toLowerCase().trim()}`;

  const ipEntries = pruneExpired(attemptsStore.get(ipKey) ?? [], now);
  attemptsStore.set(ipKey, ipEntries);

  const emailEntries = pruneExpired(attemptsStore.get(emailKey) ?? [], now);
  attemptsStore.set(emailKey, emailEntries);

  if (email && emailEntries.length >= MAX_ATTEMPTS_PER_EMAIL) {
    return {
      allowed: false,
      retryAfterSeconds: getRemainingWindowSeconds(emailEntries, now),
    };
  }

  if (ipEntries.length >= MAX_ATTEMPTS_PER_IP) {
    return {
      allowed: false,
      retryAfterSeconds: getRemainingWindowSeconds(ipEntries, now),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Record a failed authentication attempt.
 */
export function recordFailedAuthAttempt({ ip, email }) {
  const now = Date.now();
  const ipKey = `ip:${ip || 'unknown'}`;
  const emailKey = `email:${(email || '').toLowerCase().trim()}`;

  const ipEntries = pruneExpired(attemptsStore.get(ipKey) ?? [], now);
  ipEntries.push(now);
  attemptsStore.set(ipKey, ipEntries);

  if (email) {
    const emailEntries = pruneExpired(attemptsStore.get(emailKey) ?? [], now);
    emailEntries.push(now);
    attemptsStore.set(emailKey, emailEntries);
  }
}

/**
 * Clear email rate-limit history after a successful authentication.
 */
export function clearAuthRateLimit({ email }) {
  if (!email) return;
  attemptsStore.delete(`email:${email.toLowerCase().trim()}`);
}
