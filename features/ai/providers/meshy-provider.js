import { fetchWithRetry, ProviderError, toDataUri } from '@/features/ai/http';

/**
 * Meshy API v2 (v1 is deprecated and stops working on 2027-03-15).
 * Documented at https://docs.meshy.ai/api/v2/image-to-3d and /api/v2/retexture
 *   POST /openapi/v2/image-to-3d  -> 202, task object with "id"
 *   POST /openapi/v2/retexture    -> 202, task object with "id"
 *   GET  /openapi/v2/tasks/{id}   -> { status, progress, output.model_urls.glb, task_error }
 * Output URLs expire (about 3 days), so results are copied into RIXA storage
 * immediately on success.
 */
const BASE_URL = 'https://api.meshy.ai/openapi/v2';
const MAX_MODEL_DOWNLOAD_BYTES = 200 * 1024 * 1024;
const MAX_MODEL_DATA_URI_BYTES = 70 * 1024 * 1024; // base64 grows ~33%; Meshy allows 100 MB

export function getMeshyConfig() {
  return {
    apiKey: (process.env.MESHY_API_KEY || '').trim(),
    aiModel: (process.env.MESHY_AI_MODEL || 'latest').trim(),
    textureModel: (process.env.MESHY_TEXTURE_MODEL || 'meshy-7').trim(),
  };
}

function authHeaders(apiKey) {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };
}

function requireKey() {
  const config = getMeshyConfig();
  if (!config.apiKey) {
    throw new ProviderError('Meshy 3D generation is not configured (MESHY_API_KEY is missing).', {
      provider: 'Meshy',
    });
  }
  return config;
}

function normaliseTask(task) {
  const status = String(task?.status || 'UNKNOWN').toUpperCase();
  const errorMessage =
    task?.task_error?.message ||
    (task?.task_error ? JSON.stringify(task.task_error).slice(0, 500) : null);
  return {
    id: task?.id,
    status,
    progress: Number.isFinite(task?.progress) ? task.progress : 0,
    succeeded: status === 'SUCCEEDED',
    failed: ['FAILED', 'CANCELED', 'CANCELLED', 'EXPIRED'].includes(status),
    glbUrl: task?.output?.model_urls?.glb || null,
    thumbnailUrl: task?.output?.thumbnail_url || null,
    textureUrls: Array.isArray(task?.output?.texture_urls) ? task.output.texture_urls : [],
    consumedCredits: task?.consumed_credits ?? null,
    errorMessage,
  };
}

export const meshyProvider = {
  id: 'meshy',
  label: 'Meshy',
  capabilities: ['garment-3d', 'retexture-3d'],

  isConfigured() {
    return Boolean(getMeshyConfig().apiKey);
  },

  missingConfiguration() {
    return this.isConfigured() ? [] : ['MESHY_API_KEY'];
  },

  /**
   * Starts an image-to-3D task from the approved 2D design.
   */
  async createImageTo3dTask({ imageBuffer, imageMimeType, texturePrompt }) {
    const { apiKey, aiModel, textureModel } = requireKey();
    const body = {
      image_url: toDataUri(imageBuffer, imageMimeType),
      ai_model: aiModel,
      should_texture: true,
      texture_model: textureModel,
      enable_pbr: true,
      target_formats: ['glb'],
    };
    if (texturePrompt) body.texture_prompt = texturePrompt.slice(0, 800);

    const response = await fetchWithRetry(
      `${BASE_URL}/image-to-3d`,
      { method: 'POST', headers: authHeaders(apiKey), body: JSON.stringify(body) },
      { provider: 'Meshy', timeoutMs: 60_000, retries: 1, retryBudgetMs: 20_000 }
    );
    const task = await response.json();
    if (!task?.id) throw new ProviderError('Meshy did not return a task id.', { provider: 'Meshy' });
    return { taskId: task.id, request: { ai_model: aiModel, texture_model: textureModel, enable_pbr: true } };
  },

  /**
   * Re-textures an existing model. This changes surface appearance only;
   * the mesh geometry is not modified.
   */
  async createRetextureTask({ modelBuffer, texturePrompt }) {
    const { apiKey, textureModel } = requireKey();
    if (modelBuffer.length > MAX_MODEL_DATA_URI_BYTES) {
      throw new ProviderError('This 3D model is too large to send for AI retexturing.', { provider: 'Meshy' });
    }
    const body = {
      model_url: toDataUri(modelBuffer, 'model/gltf-binary'),
      texture_prompt: texturePrompt.slice(0, 800),
      texture_model: textureModel,
      enable_pbr: true,
      target_formats: ['glb'],
    };
    const response = await fetchWithRetry(
      `${BASE_URL}/retexture`,
      { method: 'POST', headers: authHeaders(apiKey), body: JSON.stringify(body) },
      { provider: 'Meshy', timeoutMs: 120_000, retries: 1, retryBudgetMs: 20_000 }
    );
    const task = await response.json();
    if (!task?.id) throw new ProviderError('Meshy did not return a task id.', { provider: 'Meshy' });
    return { taskId: task.id, request: { texture_model: textureModel, enable_pbr: true } };
  },

  async getTask(taskId) {
    const { apiKey } = requireKey();
    const response = await fetchWithRetry(
      `${BASE_URL}/tasks/${encodeURIComponent(taskId)}`,
      { method: 'GET', headers: authHeaders(apiKey) },
      { provider: 'Meshy', timeoutMs: 20_000, retries: 1, retryBudgetMs: 10_000 }
    );
    return normaliseTask(await response.json());
  },

  async downloadModel(url) {
    if (!/^https:\/\//.test(url)) {
      throw new ProviderError('Meshy returned an invalid model URL.', { provider: 'Meshy' });
    }
    const response = await fetchWithRetry(
      url,
      { method: 'GET' },
      { provider: 'Meshy', timeoutMs: 45_000, retries: 1, retryBudgetMs: 10_000 }
    );
    const declared = Number(response.headers.get('content-length'));
    if (declared && declared > MAX_MODEL_DOWNLOAD_BYTES) {
      throw new ProviderError('The generated model is larger than the 200 MB limit.', { provider: 'Meshy' });
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > MAX_MODEL_DOWNLOAD_BYTES) {
      throw new ProviderError('The generated model is larger than the 200 MB limit.', { provider: 'Meshy' });
    }
    return buffer;
  },
};
