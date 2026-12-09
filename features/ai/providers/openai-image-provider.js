import { fetchWithRetry, ProviderError, toDataUri } from '@/features/ai/http';

/**
 * OpenAI Images API - image edits (image-to-image).
 * Documented at https://developers.openai.com/api/reference/resources/images/methods/edit
 *   POST https://api.openai.com/v1/images/edits  (JSON body)
 *   images: [{ image_url: "<https URL or base64 data URL>" }]  (max 16)
 *   response: data[0].b64_json
 * The model is configurable because OpenAI retires image models over time
 * (gpt-image-1 was shut down on 2026-10-23).
 */
const ENDPOINT = 'https://api.openai.com/v1/images/edits';
const DEFAULT_MODEL = 'gpt-image-2.6-sunburst';

export function getOpenAiImageConfig() {
  return {
    apiKey: (process.env.OPENAI_API_KEY || '').trim(),
    model: (process.env.OPENAI_IMAGE_MODEL || DEFAULT_MODEL).trim(),
    quality: (process.env.OPENAI_IMAGE_QUALITY || 'high').trim(),
  };
}

export const openAiImageProvider = {
  id: 'openai',
  label: 'OpenAI Images',
  capabilities: ['sketch-to-2d', 'image-edit', 'material-texture'],

  isConfigured() {
    return Boolean(getOpenAiImageConfig().apiKey);
  },

  missingConfiguration() {
    return this.isConfigured() ? [] : ['OPENAI_API_KEY'];
  },

  /**
   * @param {{ images: {buffer: Buffer, mimeType: string}[], prompt: string,
   *           size?: string, safetyIdentifier?: string }} input
   * @returns {Promise<{ buffer: Buffer, model: string, usage: object|null }>}
   */
  async editImage({ images, prompt, size = '1024x1536', safetyIdentifier }) {
    const { apiKey, model, quality } = getOpenAiImageConfig();
    if (!apiKey) {
      throw new ProviderError('OpenAI image generation is not configured (OPENAI_API_KEY is missing).', {
        provider: 'OpenAI',
      });
    }
    const body = {
      model,
      prompt: prompt.slice(0, 32000),
      images: images.slice(0, 16).map((image) => ({
        image_url: toDataUri(image.buffer, image.mimeType),
      })),
      size,
      quality,
      output_format: 'png',
      n: 1,
    };
    if (safetyIdentifier) body.safety_identifier = safetyIdentifier.slice(0, 128);

    const response = await fetchWithRetry(
      ENDPOINT,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
      // Complex image edits can take up to ~2 minutes per OpenAI's guide.
      { provider: 'OpenAI', timeoutMs: 180_000, retries: 1, retryBudgetMs: 30_000 }
    );
    const json = await response.json();
    const b64 = json?.data?.[0]?.b64_json;
    if (!b64) {
      throw new ProviderError('OpenAI returned no image data.', { provider: 'OpenAI' });
    }
    return {
      buffer: Buffer.from(b64, 'base64'),
      model: json.model || model,
      usage: json.usage || null,
    };
  },
};
