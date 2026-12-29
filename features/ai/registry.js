import { openAiImageProvider } from '@/features/ai/providers/openai-image-provider';
import { meshyProvider } from '@/features/ai/providers/meshy-provider';
import { sculpt3dProvider } from '@/features/ai/providers/sculpt-3d-provider';

/**
 * Provider registry. Each capability resolves to one provider chosen by
 * environment variable, so a provider can be swapped without touching the
 * design workflow, API routes or UI.
 *
 *   AI_2D_PROVIDER       sketch-to-2D + 2D image edits + fabric textures (default: openai)
 *   AI_3D_PROVIDER       auto (meshy if MESHY_API_KEY set, else RIXA 3D sculpt), meshy, or sculpt
 */
const IMAGE_PROVIDERS = { openai: openAiImageProvider };
const MODEL_PROVIDERS = { meshy: meshyProvider, sculpt: sculpt3dProvider };

export function getImageProvider() {
  const id = (process.env.AI_2D_PROVIDER || 'openai').trim().toLowerCase();
  return IMAGE_PROVIDERS[id] || null;
}

export function getModelProvider() {
  const id = (process.env.AI_3D_PROVIDER || 'auto').trim().toLowerCase();
  if (id === 'auto') {
    return meshyProvider.isConfigured() ? meshyProvider : sculpt3dProvider;
  }
  return MODEL_PROVIDERS[id] || null;
}

function describe(provider, capabilityLabel, envName) {
  if (!provider) {
    return {
      ready: false,
      provider: null,
      label: capabilityLabel,
      missing: [envName],
      message: `${envName} names an unknown provider.`,
    };
  }
  const missing = provider.missingConfiguration();
  return {
    ready: missing.length === 0,
    provider: provider.id,
    providerLabel: provider.label,
    label: capabilityLabel,
    missing,
    message:
      missing.length === 0
        ? `${provider.label} is ready.`
        : `${capabilityLabel} needs configuration: set ${missing.join(', ')} on the server.`,
  };
}

/**
 * Safe-to-render configuration status (never includes secret values).
 */
export function getAiStatus() {
  const twoD = describe(getImageProvider(), 'AI 2D generation & editing', 'AI_2D_PROVIDER');
  const modelProvider = getModelProvider();
  const threeDBase = describe(modelProvider, '3D garment generation', 'AI_3D_PROVIDER');
  const retextureReady =
    threeDBase.ready &&
    (modelProvider?.id !== 'sculpt' || openAiImageProvider.isConfigured());

  return {
    twoD,
    threeD: {
      ...threeDBase,
      retextureReady,
      retextureMessage: retextureReady
        ? threeDBase.message
        : 'AI 3D retexturing needs OPENAI_API_KEY (or MESHY_API_KEY) configured on the server.',
    },
    analysis: {
      ready: false,
      provider: null,
      label: 'Garment analysis',
      missing: [],
      message: 'Automatic garment analysis is not implemented yet; category and details are entered by the student.',
    },
  };
}
