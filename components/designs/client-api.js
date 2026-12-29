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

const IMAGE_EXT_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

export function resolveImageMime(file) {
  if (!file) return '';
  if (file.type === 'image/jpg') return 'image/jpeg';
  if (IMAGE_TYPES.includes(file.type)) return file.type;
  const ext = file.name?.split('.').pop()?.toLowerCase() || '';
  return IMAGE_EXT_MIME[ext] || file.type || '';
}

/**
 * Three-step upload used everywhere:
 *   1. POST /api/designs/uploads  -> signed upload token + target
 *   2. PUT/POST bytes to the target (local dev route, Cloudinary, or presigned URL)
 *   3. caller sends the token to the endpoint that registers the file
 * Returns { promise, abort }.
 */
export function uploadFile(file, purpose, { onProgress } = {}) {
  let xhr = null;
  let aborted = false;

  const imageMime = resolveImageMime(file);
  const resolvedType =
    (IMAGE_TYPES.includes(imageMime) ? imageMime : file.type) ||
    (file.name?.toLowerCase().endsWith('.glb')
      ? 'model/gltf-binary'
      : file.name?.toLowerCase().endsWith('.gltf')
        ? 'model/gltf+json'
        : 'application/octet-stream');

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
      if (!upload.formFields) {
        Object.entries(upload.headers || {}).forEach(([key, value]) =>
          xhr.setRequestHeader(key, value)
        );
      }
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
            const parsed = JSON.parse(xhr.responseText);
            message =
              parsed?.error?.message ||
              (typeof parsed?.error === 'string' ? parsed.error : '') ||
              parsed?.message ||
              message;
          } catch {
            /* non-JSON body */
          }
          const lower = String(message).toLowerCase();
          if (
            lower.includes('file size too large') ||
            lower.includes('maximum is') ||
            xhr.status === 413
          ) {
            const mb = (file.size / 1048576).toFixed(1);
            const limitMatch = String(message).match(/maximum is\s+(\d+)/i);
            const maxMb = limitMatch
              ? (Number(limitMatch[1]) / 1048576).toFixed(0)
              : '10';
            message = `This file (${mb} MB) exceeds Cloudinary's ${maxMb} MB per-file upload limit (free-plan accounts allow up to 10 MB). Compress the file below ${maxMb} MB or upgrade your Cloudinary plan.`;
          }
          reject(new Error(message));
        }
      };
      xhr.onerror = () => reject(new Error('Network error during upload.'));
      xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
      if (upload.formFields) {
        const formData = new FormData();
        Object.entries(upload.formFields).forEach(([key, value]) => {
          formData.append(key, String(value));
        });
        formData.append('file', file);
        xhr.send(formData);
      } else {
        xhr.send(file);
      }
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
 * Tolerates brief transient network/gateway glitches without aborting active jobs.
 */
export async function pollJob(jobId, { onUpdate, intervalMs = 3000, signal } = {}) {
  let transientFailures = 0;
  for (;;) {
    if (signal?.aborted) throw new DOMException('Polling stopped', 'AbortError');
    try {
      const { job } = await apiJson(`/api/jobs/${jobId}`, { signal });
      transientFailures = 0;
      onUpdate?.(job);
      if (['SUCCEEDED', 'FAILED', 'CANCELED'].includes(job.status)) return job;
    } catch (error) {
      if (error.name === 'AbortError') throw error;
      const isTransient = !error.status || error.status >= 500 || error.status === 429;
      transientFailures += 1;
      if (!isTransient || transientFailures > 3) throw error;
    }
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
