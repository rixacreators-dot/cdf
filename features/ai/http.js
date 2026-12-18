import dns from 'node:dns';

// Avoid dual-stack IPv6 connect timeouts in Windows / containerized runtimes.
try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // Ignore on runtimes where DNS ordering cannot be changed.
}

/**
 * Small fetch helpers shared by AI providers: hard timeouts, bounded retries
 * for transient failures (429 / 5xx / network), and error messages that never
 * include credentials.
 */
export class ProviderError extends Error {
  constructor(message, { status = null, retryable = false, provider } = {}) {
    super(message);
    this.status = status;
    this.retryable = retryable;
    this.provider = provider;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Providers sometimes echo (partially masked) credentials in error text.
 * Strip anything key-shaped before it reaches logs, the database or the UI.
 */
export function redactSecrets(text) {
  return String(text || '')
    .replace(/\b(sk|msy|rk|pk)[-_][A-Za-z0-9*_-]{4,}/gi, '[redacted key]')
    .replace(/Bearer\s+[A-Za-z0-9._*-]+/gi, 'Bearer [redacted]')
    .slice(0, 600);
}

export async function fetchWithRetry(
  url,
  init,
  { provider, timeoutMs, retries = 1, retryBudgetMs = 60_000 }
) {
  const started = Date.now();
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) return response;

      let detail = '';
      try {
        const body = await response.json();
        detail = body?.error?.message || body?.message || body?.error || '';
        if (typeof detail !== 'string') detail = JSON.stringify(detail);
      } catch {
        detail = response.statusText;
      }
      const retryable = response.status === 429 || response.status >= 500;
      lastError = new ProviderError(
        `${provider} request failed (${response.status})${detail ? `: ${redactSecrets(detail)}` : ''}`,
        { status: response.status, retryable, provider }
      );
      if (!retryable) throw lastError;
      const retryAfter = Number(response.headers.get('retry-after'));
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * (attempt + 1);
      if (attempt < retries && Date.now() - started + waitMs < retryBudgetMs) {
        await sleep(waitMs);
        continue;
      }
      throw lastError;
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
      lastError = new ProviderError(
        timedOut
          ? `${provider} did not respond within ${Math.round(timeoutMs / 1000)} seconds.`
          : `${provider} could not be reached: ${error.message}`,
        { retryable: !timedOut, provider }
      );
      if (!timedOut && attempt < retries && Date.now() - started < retryBudgetMs) {
        await sleep(2000 * (attempt + 1));
        continue;
      }
      throw lastError;
    }
  }
  throw lastError;
}

export function toDataUri(buffer, mimeType) {
  return `data:${mimeType};base64,${Buffer.from(buffer).toString('base64')}`;
}
