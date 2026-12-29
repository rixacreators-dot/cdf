'use client';

import {
  CanvasTexture,
  Color,
  DoubleSide,
  MeshPhysicalMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
} from 'three';

const SIZE = 256;

/**
 * Height field (0..1) for a weave structure. These are visual approximations
 * for real-time preview, not measurements of a real fabric.
 */
function weaveHeight(weave, x, y) {
  const yarn = 16; // pixels per yarn
  const u = (x % yarn) / yarn;
  const v = (y % yarn) / yarn;
  const cellX = Math.floor(x / yarn);
  const cellY = Math.floor(y / yarn);
  const roundX = Math.sin(Math.PI * u);
  const roundY = Math.sin(Math.PI * v);
  switch (weave) {
    case 'twill': {
      const over = (cellX + cellY) % 4 < 2;
      return over ? 0.55 + 0.45 * roundY : 0.35 + 0.45 * roundX;
    }
    case 'satin': {
      const over = (cellX * 3 + cellY) % 5 !== 0;
      return over ? 0.75 + 0.2 * roundY : 0.4 + 0.3 * roundX;
    }
    case 'knit': {
      const loopU = ((x % yarn) - yarn / 2) / (yarn / 2);
      const loopV = (y % (yarn * 1.4)) / (yarn * 1.4);
      const vShape = Math.abs(Math.abs(loopU) - loopV);
      return 1 - Math.min(1, vShape * 1.8);
    }
    case 'pile': {
      const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      return 0.6 + 0.4 * (n - Math.floor(n));
    }
    case 'sheer': {
      const fine = 6;
      const fu = Math.sin((Math.PI * (x % fine)) / fine);
      const fv = Math.sin((Math.PI * (y % fine)) / fine);
      return Math.max(fu, fv) * 0.8;
    }
    case 'plain':
    default: {
      const over = (cellX + cellY) % 2 === 0;
      return over ? 0.5 + 0.5 * roundY : 0.5 + 0.5 * roundX;
    }
  }
}

const proceduralCache = new Map();

/**
 * Procedural albedo (greyscale weave shading) and normal map for a weave type.
 */
export function getProceduralWeaveTextures(weave = 'plain') {
  if (proceduralCache.has(weave)) return proceduralCache.get(weave);
  const heights = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      heights[y * SIZE + x] = weaveHeight(weave, x, y);
    }
  }
  const h = (x, y) => heights[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];

  const albedoCanvas = document.createElement('canvas');
  const normalCanvas = document.createElement('canvas');
  albedoCanvas.width = albedoCanvas.height = SIZE;
  normalCanvas.width = normalCanvas.height = SIZE;
  const albedo = albedoCanvas.getContext('2d').createImageData(SIZE, SIZE);
  const normal = normalCanvas.getContext('2d').createImageData(SIZE, SIZE);
  const strength = 2.2;
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const i = (y * SIZE + x) * 4;
      const shade = Math.round(255 * (0.78 + 0.22 * h(x, y)));
      albedo.data[i] = albedo.data[i + 1] = albedo.data[i + 2] = shade;
      albedo.data[i + 3] = 255;
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      normal.data[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      normal.data[i + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      normal.data[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      normal.data[i + 3] = 255;
    }
  }
  albedoCanvas.getContext('2d').putImageData(albedo, 0, 0);
  normalCanvas.getContext('2d').putImageData(normal, 0, 0);

  const map = new CanvasTexture(albedoCanvas);
  map.colorSpace = SRGBColorSpace;
  const normalMap = new CanvasTexture(normalCanvas);
  [map, normalMap].forEach((texture) => {
    texture.wrapS = texture.wrapT = RepeatWrapping;
  });
  const result = { map, normalMap, swatchUrl: albedoCanvas.toDataURL('image/png') };
  proceduralCache.set(weave, result);
  return result;
}

/**
 * CSS background for a swatch tile: uploaded swatch/albedo image if present,
 * otherwise the procedural weave tinted with the preset colour.
 */
export function swatchStyle(fabric) {
  const image =
    fabric.textures.find((t) => t.mapType === 'SWATCH') ||
    fabric.textures.find((t) => t.mapType === 'ALBEDO');
  if (image) return { backgroundImage: `url(${image.url})` };
  const preset = fabric.renderPreset || {};
  if (typeof document === 'undefined') return { backgroundColor: preset.color || '#e8e0d4' };
  const { swatchUrl } = getProceduralWeaveTextures(preset.weave || 'plain');
  return {
    backgroundColor: preset.color || '#e8e0d4',
    backgroundImage: `url(${swatchUrl})`,
    backgroundBlendMode: 'multiply',
    backgroundSize: '64px 64px',
  };
}

const textureLoader = typeof window !== 'undefined' ? new TextureLoader() : null;
if (textureLoader) textureLoader.setCrossOrigin('anonymous');
const loadedTextureCache = new Map();

function loadTexture(url, isColor) {
  const key = `${url}|${isColor}`;
  if (!loadedTextureCache.has(key)) {
    loadedTextureCache.set(
      key,
      new Promise((resolve, reject) => {
        textureLoader.load(
          url,
          (texture) => {
            texture.wrapS = texture.wrapT = RepeatWrapping;
            if (isColor) texture.colorSpace = SRGBColorSpace;
            resolve(texture);
          },
          undefined,
          () => {
            loadedTextureCache.delete(key);
            reject(new Error('A fabric texture image could not be loaded.'));
          }
        );
      })
    );
  }
  return loadedTextureCache.get(key);
}

/**
 * Resolves the textures to use for a fabric: uploaded/AI maps where present,
 * procedural weave maps otherwise. Returns { map, normalMap, roughnessMap,
 * procedural, warnings }.
 */
export async function resolveFabricTextures(fabric) {
  const warnings = [];
  const byType = (type) => fabric?.textures?.find((t) => t.mapType === type);
  const procedural = getProceduralWeaveTextures(fabric?.renderPreset?.weave || 'plain');
  const result = { map: procedural.map, normalMap: procedural.normalMap, roughnessMap: null, procedural: true, warnings };
  if (!fabric) return result;

  const albedo = byType('ALBEDO') || byType('SWATCH');
  const normal = byType('NORMAL');
  const roughness = byType('ROUGHNESS');
  try {
    if (albedo) {
      result.map = await loadTexture(albedo.url, true);
      result.procedural = false;
      result.albedoAssetId = albedo.assetId;
    }
  } catch (error) {
    warnings.push(error.message);
  }
  try {
    if (normal) result.normalMap = await loadTexture(normal.url, false);
  } catch (error) {
    warnings.push(error.message);
  }
  try {
    if (roughness) result.roughnessMap = await loadTexture(roughness.url, false);
  } catch (error) {
    warnings.push(error.message);
  }
  return result;
}

/**
 * Applies visual material settings to every mesh in a loaded glTF scene.
 * The original generated materials are kept so "original" mode restores them.
 *
 * settings: { mode: 'original' | 'tint' | 'fabric', color, roughness,
 *             metalness, sheen, opacity, textureScale, normalStrength }
 */
export function applyMaterialSettings(scene, settings, fabricTextures) {
  const created = [];
  scene.traverse((object) => {
    if (!object.isMesh) return;
    if (!object.userData.rixaOriginalMaterial) {
      object.userData.rixaOriginalMaterial = object.material;
    }
    const original = object.userData.rixaOriginalMaterial;
    const previous = object.material;

    if (settings.mode === 'original') {
      object.material = original;
    } else {
      const base = Array.isArray(original) ? original[0] : original;
      const material = new MeshPhysicalMaterial({
        color: new Color(settings.color),
        roughness: settings.roughness,
        metalness: settings.metalness,
        sheen: settings.sheen,
        sheenRoughness: 0.5,
        sheenColor: new Color(settings.color),
        transparent: settings.opacity < 1,
        opacity: settings.opacity,
        side: DoubleSide,
      });
      if (settings.mode === 'tint') {
        // Keep the AI-generated surface detail and tint it.
        material.map = base?.map || null;
        material.normalMap = base?.normalMap || null;
        material.roughnessMap = base?.roughnessMap || null;
      } else if (fabricTextures) {
        const repeat = settings.textureScale;
        const clone = (texture) => {
          if (!texture) return null;
          const copy = texture.clone();
          copy.repeat.set(repeat, repeat);
          copy.needsUpdate = true;
          return copy;
        };
        material.map = clone(fabricTextures.map);
        material.normalMap = clone(fabricTextures.normalMap);
        material.roughnessMap = clone(fabricTextures.roughnessMap);
      }
      if (material.normalMap) {
        material.normalScale = new Vector2(settings.normalStrength, settings.normalStrength);
      }
      object.material = material;
      created.push(material);
    }

    if (previous && previous !== original && previous !== object.material && !Array.isArray(previous)) {
      ['map', 'normalMap', 'roughnessMap'].forEach((key) => {
        if (previous[key] && previous[key] !== original?.[key]) previous[key].dispose?.();
      });
      previous.dispose?.();
    }
  });
  return created;
}

export const DEFAULT_MATERIAL_SETTINGS = {
  mode: 'original',
  color: '#ffffff',
  roughness: 0.8,
  metalness: 0,
  sheen: 0.3,
  opacity: 1,
  textureScale: 6,
  normalStrength: 0.6,
};

export function settingsFromFabric(fabric, current) {
  const preset = fabric?.renderPreset || {};
  const hasImageAlbedo = fabric?.textures?.some((t) => t.mapType === 'ALBEDO' || t.mapType === 'SWATCH');
  return {
    ...current,
    mode: 'fabric',
    color: hasImageAlbedo ? '#ffffff' : preset.color || current.color,
    roughness: preset.roughness ?? current.roughness,
    sheen: preset.sheen ?? current.sheen,
    opacity: preset.opacity ?? 1,
    weave: preset.weave || 'plain',
  };
}
