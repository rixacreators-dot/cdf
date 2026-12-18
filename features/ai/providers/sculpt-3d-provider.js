import {
  extractBaseColorTextureFromGlb,
  reconstructGarmentGlb,
  replaceBaseColorTextureInGlb,
} from '@/features/ai/providers/glb-builder';
import { openAiImageProvider } from '@/features/ai/providers/openai-image-provider';

/**
 * RIXA Built-in 3D Garment Reconstruction Provider.
 *
 * Converts an approved 2D garment design into a watertight, UV-mapped 3D
 * volumetric glTF 2.0 binary (.glb) directly on the server without requiring
 * external 3D credits. When OPENAI_API_KEY is configured, AI retexturing
 * updates the GLB's embedded UV texture in place while keeping geometry identical.
 */
export const sculpt3dProvider = {
  id: 'sculpt',
  label: 'RIXA 3D Garment Studio',
  capabilities: ['garment-3d', 'retexture-3d'],

  isConfigured() {
    return true;
  },

  missingConfiguration() {
    return [];
  },

  async createImageTo3dTask({ imageBuffer, texturePrompt }) {
    const immediateBuffer = reconstructGarmentGlb({
      imageBuffer,
      texturePrompt: texturePrompt || '',
    });
    return {
      immediateBuffer,
      request: {
        mode: 'volumetric-garment-reconstruction',
        texturePrompt: texturePrompt || null,
      },
    };
  },

  async createRetextureTask({ modelBuffer, texturePrompt, safetyIdentifier }) {
    if (!openAiImageProvider.isConfigured()) {
      throw new Error(
        'AI 3D retexturing needs either MESHY_API_KEY or OPENAI_API_KEY configured on the server.'
      );
    }

    const { buffer: texBuffer, mimeType } = extractBaseColorTextureFromGlb(modelBuffer);
    const prompt = [
      `Edit this UV garment texture map. Apply only this surface appearance change: "${String(texturePrompt || '').slice(0, 800)}".`,
      'Preserve the exact UV layout, island boundaries, background colour and motif positions pixel-for-pixel so the texture still wraps onto the existing 3D mesh without shifting seams.',
      'Only change the surface colour, material finish, print or embroidery as requested.',
    ].join('\n');

    const edited = await openAiImageProvider.editImage({
      images: [{ buffer: texBuffer, mimeType }],
      prompt,
      size: '1024x1024',
      safetyIdentifier,
    });

    const immediateBuffer = replaceBaseColorTextureInGlb(
      modelBuffer,
      edited.buffer,
      'image/png'
    );

    return {
      immediateBuffer,
      request: {
        mode: 'uv-texture-retexture',
        model: edited.model,
      },
    };
  },
};
