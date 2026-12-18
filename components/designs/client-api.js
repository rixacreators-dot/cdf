'use client';

export async function apiJson(url, { method = 'GET', body, signal } = {}) {
  const response = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal,
    cache: 'no-store',
  });
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const error = new Error(payload?.error || `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/**
 * Three-step upload used everywhere:
 *   1. POST /api/designs/uploads  -> signed upload token + target
 *   2. PUT bytes to the target (local dev route or presigned R2 URL)
 *   3. caller sends the token to the endpoint that registers the file
 * Returns { uploadToken, promise, abort }.
 */
export function uploadFile(file, purpose, { onProgress } = {}) {
  let xhr = null;
  let aborted = false;

  const resolvedType =
    file.type ||
    (file.name?.toLowerCase().endsWith('.glb') ? 'model/gltf-binary' : 'application/octet-stream');

  const promise = (async () => {
    const { uploadToken, upload } = await apiJson('/api/designs/uploads', {
      method: 'POST',
      body: {
        purpose,
        fileName: file.name || `${purpose.toLowerCase()}.bin`,
        contentType: resolvedType,
        size: file.size,
      },
    });
    if (aborted) throw new DOMException('Upload cancelled', 'AbortError');

    await new Promise((resolve, reject) => {
      xhr = new XMLHttpRequest();
      xhr.open(upload.method, upload.url);
      Object.entries(upload.headers || {}).forEach(([key, value]) =>
        xhr.setRequestHeader(key, value)
      );
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else {
          let message = `Upload failed (${xhr.status}).`;
          try {
            message = JSON.parse(xhr.responseText).error || message;
          } catch {
            /* non-JSON body (e.g. R2 XML) */
          }
          reject(new Error(message));
        }
      };
      xhr.onerror = () => reject(new Error('Network error during upload.'));
      xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
      xhr.send(file);
    });
    return uploadToken;
  })();

  return {
    promise,
    abort() {
      aborted = true;
      xhr?.abort();
    },
  };
}

/**
 * Polls a processing job until it reaches a final state.
 */
export async function pollJob(jobId, { onUpdate, intervalMs = 3000, signal } = {}) {
  for (;;) {
    if (signal?.aborted) throw new DOMException('Polling stopped', 'AbortError');
    const { job } = await apiJson(`/api/jobs/${jobId}`, { signal });
    onUpdate?.(job);
    if (['SUCCEEDED', 'FAILED', 'CANCELED'].includes(job.status)) return job;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

export function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
