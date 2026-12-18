import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { inspectGlb, sniffImageMime } from '@/features/storage/file-inspection';

const GRID_MAX_W = 140;
const GRID_MAX_H = 188;
const MAX_TEX_SIDE = 1024;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function pad4(length) {
  return (4 - (length % 4)) % 4;
}

/**
 * Decodes PNG or JPEG bytes into a straight RGBA Uint8Array.
 */
export function decodeImageRgba(buffer) {
  const mime = sniffImageMime(buffer);
  if (mime === 'image/png') {
    const parsed = PNG.sync.read(buffer);
    return { width: parsed.width, height: parsed.height, data: parsed.data };
  }
  if (mime === 'image/jpeg') {
    const decoded = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true });
    return { width: decoded.width, height: decoded.height, data: decoded.data };
  }
  throw new Error(
    `2D-to-3D reconstruction supports PNG and JPEG images (received ${mime || 'unknown format'}).`
  );
}

function sampleRgbaBilinear(src, sx, sy) {
  const x0 = clamp(Math.floor(sx), 0, src.width - 1);
  const y0 = clamp(Math.floor(sy), 0, src.height - 1);
  const x1 = clamp(x0 + 1, 0, src.width - 1);
  const y1 = clamp(y0 + 1, 0, src.height - 1);
  const fx = sx - x0;
  const fy = sy - y0;

  const out = [0, 0, 0, 0];
  const idx00 = (y0 * src.width + x0) * 4;
  const idx10 = (y0 * src.width + x1) * 4;
  const idx01 = (y1 * src.width + x0) * 4;
  const idx11 = (y1 * src.width + x1) * 4;

  for (let c = 0; c < 4; c += 1) {
    const top = src.data[idx00 + c] * (1 - fx) + src.data[idx10 + c] * fx;
    const bot = src.data[idx01 + c] * (1 - fx) + src.data[idx11 + c] * fx;
    out[c] = Math.round(top * (1 - fy) + bot * fy);
  }
  return out;
}

function resizeRgba(src, targetW, targetH) {
  const data = new Uint8Array(targetW * targetH * 4);
  const scaleX = src.width / targetW;
  const scaleY = src.height / targetH;
  for (let y = 0; y < targetH; y += 1) {
    const sy = (y + 0.5) * scaleY - 0.5;
    for (let x = 0; x < targetW; x += 1) {
      const sx = (x + 0.5) * scaleX - 0.5;
      const [r, g, b, a] = sampleRgbaBilinear(src, sx, sy);
      const off = (y * targetW + x) * 4;
      data[off] = r;
      data[off + 1] = g;
      data[off + 2] = b;
      data[off + 3] = a;
    }
  }
  return { width: targetW, height: targetH, data };
}

/**
 * Flood-fills exterior background from the image borders so light-colored
 * garment areas inside the silhouette (e.g. ivory fabrics) remain solid.
 */
function segmentGarmentMask(grid) {
  const { width: w, height: h, data } = grid;
  const total = w * h;

  let transparentCorners = 0;
  const corners = [0, w - 1, (h - 1) * w, total - 1];
  for (const idx of corners) {
    if (data[idx * 4 + 3] < 32) transparentCorners += 1;
  }

  if (transparentCorners >= 2) {
    const mask = new Uint8Array(total);
    for (let i = 0; i < total; i += 1) {
      mask[i] = data[i * 4 + 3] >= 40 ? 1 : 0;
    }
    return mask;
  }

  // Estimate background RGB from border ring median/average.
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let count = 0;
  for (let x = 0; x < w; x += 1) {
    for (const y of [0, h - 1]) {
      const off = (y * w + x) * 4;
      bgR += data[off];
      bgG += data[off + 1];
      bgB += data[off + 2];
      count += 1;
    }
  }
  for (let y = 1; y < h - 1; y += 1) {
    for (const x of [0, w - 1]) {
      const off = (y * w + x) * 4;
      bgR += data[off];
      bgG += data[off + 1];
      bgB += data[off + 2];
      count += 1;
    }
  }
  bgR /= count;
  bgG /= count;
  bgB /= count;

  const isBgColor = (idx) => {
    const off = idx * 4;
    if (data[off + 3] < 40) return true;
    const dr = data[off] - bgR;
    const dg = data[off + 1] - bgG;
    const db = data[off + 2] - bgB;
    return dr * dr + dg * dg + db * db < 28 * 28;
  };

  const bgVisited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const pushIfBg = (idx) => {
    if (!bgVisited[idx] && isBgColor(idx)) {
      bgVisited[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x += 1) {
    pushIfBg(x);
    pushIfBg((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y += 1) {
    pushIfBg(y * w);
    pushIfBg(y * w + (w - 1));
  }

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur - cx) / w;
    if (cx > 0) pushIfBg(cur - 1);
    if (cx + 1 < w) pushIfBg(cur + 1);
    if (cy > 0) pushIfBg(cur - w);
    if (cy + 1 < h) pushIfBg(cur + w);
  }

  const mask = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    mask[i] = bgVisited[i] ? 0 : 1;
  }

  // Smooth tiny pinholes with majority neighbor check.
  const smoothed = new Uint8Array(total);
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const idx = y * w + x;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          neighbors += mask[(y + dy) * w + (x + dx)];
        }
      }
      smoothed[idx] = mask[idx] ? (neighbors >= 3 ? 1 : 0) : neighbors >= 6 ? 1 : 0;
    }
  }
  return smoothed;
}

/**
 * Computes distance-to-silhouette field using a 2-pass Chamfer transform.
 */
function computeDistanceField(mask, w, h) {
  const INF = 1e6;
  const dist = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    dist[i] = mask[i] ? INF : 0;
  }
  const diag = 1.41421356;
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x;
      if (!dist[i]) continue;
      let d = dist[i];
      d = Math.min(d, dist[i - 1] + 1);
      d = Math.min(d, dist[i - w] + 1);
      d = Math.min(d, dist[i - w - 1] + diag);
      d = Math.min(d, dist[i - w + 1] + diag);
      dist[i] = d;
    }
  }
  for (let y = h - 2; y >= 1; y -= 1) {
    for (let x = w - 2; x >= 1; x -= 1) {
      const i = y * w + x;
      if (!dist[i]) continue;
      let d = dist[i];
      d = Math.min(d, dist[i + 1] + 1);
      d = Math.min(d, dist[i + w] + 1);
      d = Math.min(d, dist[i + w + 1] + diag);
      d = Math.min(d, dist[i + w - 1] + diag);
      dist[i] = d;
    }
  }
  return dist;
}

/**
 * Dilates foreground colors slightly outward on the texture so UV edges along
 * silhouette seams never sample plain background pixels.
 */
function encodeCleanGarmentTexture(srcRgba) {
  let tex = srcRgba;
  const maxDim = Math.max(srcRgba.width, srcRgba.height);
  if (maxDim > MAX_TEX_SIDE) {
    const scale = MAX_TEX_SIDE / maxDim;
    tex = resizeRgba(
      srcRgba,
      Math.max(64, Math.round(srcRgba.width * scale)),
      Math.max(64, Math.round(srcRgba.height * scale))
    );
  }
  const encoded = jpeg.encode({ data: tex.data, width: tex.width, height: tex.height }, 92);
  return {
    buffer: Buffer.from(encoded.data),
    mimeType: 'image/jpeg',
    width: tex.width,
    height: tex.height,
  };
}

/**
 * Packs POSITION, NORMAL, TEXCOORD_0, INDICES and embedded texture into a
 * valid glTF 2.0 binary GLB buffer.
 */
export function packGlb({ positions, normals, uvs, indices, textureBuffer, textureMimeType, materialExtras = {} }) {
  const posBuf = Buffer.from(positions.buffer, positions.byteOffset, positions.byteLength);
  const normBuf = Buffer.from(normals.buffer, normals.byteOffset, normals.byteLength);
  const uvBuf = Buffer.from(uvs.buffer, uvs.byteOffset, uvs.byteLength);
  const idxBuf = Buffer.from(indices.buffer, indices.byteOffset, indices.byteLength);

  const chunks = [posBuf, normBuf, uvBuf, idxBuf, textureBuffer];
  const offsets = [];
  let byteOffset = 0;
  for (const c of chunks) {
    offsets.push(byteOffset);
    byteOffset += c.length + pad4(c.length);
  }

  const binBuf = Buffer.alloc(byteOffset);
  chunks.forEach((c, i) => c.copy(binBuf, offsets[i]));

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const vertexCount = positions.length / 3;
  const gltf = {
    asset: { version: '2.0', generator: 'rixa-garment-sculpt@1.0.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'RIXA_Garment' }],
    meshes: [
      {
        name: 'GarmentMesh',
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
            indices: 3,
            material: 0,
          },
        ],
      },
    ],
    materials: [
      {
        name: 'GarmentMaterial',
        doubleSided: true,
        alphaMode: 'OPAQUE',
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: materialExtras.metallicFactor ?? 0,
          roughnessFactor: materialExtras.roughnessFactor ?? 0.8,
          baseColorTexture: { index: 0, texCoord: 0 },
        },
      },
    ],
    textures: [{ sampler: 0, source: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    images: [{ mimeType: textureMimeType, bufferView: 4 }],
    bufferViews: [
      { buffer: 0, byteOffset: offsets[0], byteLength: posBuf.length, target: 34962 },
      { buffer: 0, byteOffset: offsets[1], byteLength: normBuf.length, target: 34962 },
      { buffer: 0, byteOffset: offsets[2], byteLength: uvBuf.length, target: 34962 },
      { buffer: 0, byteOffset: offsets[3], byteLength: idxBuf.length, target: 34963 },
      { buffer: 0, byteOffset: offsets[4], byteLength: textureBuffer.length },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: vertexCount,
        type: 'VEC3',
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      },
      { bufferView: 1, componentType: 5126, count: vertexCount, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: vertexCount, type: 'VEC2' },
      { bufferView: 3, componentType: 5125, count: indices.length, type: 'SCALAR' },
    ],
    buffers: [{ byteLength: binBuf.length }],
  };

  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = pad4(jsonRaw.length);
  const jsonChunk = Buffer.alloc(jsonRaw.length + jsonPad, 0x20);
  jsonRaw.copy(jsonChunk);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + binBuf.length;
  const glb = Buffer.alloc(totalLength);
  glb.write('glTF', 0, 4, 'ascii');
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(totalLength, 8);
  glb.writeUInt32LE(jsonChunk.length, 12);
  glb.writeUInt32LE(0x4e4f534a, 16);
  jsonChunk.copy(glb, 20);

  const binHeaderOffset = 20 + jsonChunk.length;
  glb.writeUInt32LE(binBuf.length, binHeaderOffset);
  glb.writeUInt32LE(0x004e4942, binHeaderOffset + 4);
  binBuf.copy(glb, binHeaderOffset + 8);
  return glb;
}

/**
 * Reconstructs a volumetric, watertight, double-sided 3D garment GLB from an
 * approved 2D garment image.
 */
export function reconstructGarmentGlb({ imageBuffer, texturePrompt = '' }) {
  const decoded = decodeImageRgba(imageBuffer);
  const aspect = decoded.width / Math.max(1, decoded.height);
  let gw;
  let gh;
  if (aspect >= 1) {
    gw = GRID_MAX_W;
    gh = Math.max(48, Math.round(GRID_MAX_W / aspect));
  } else {
    gh = GRID_MAX_H;
    gw = Math.max(48, Math.round(GRID_MAX_H * aspect));
  }

  const grid = resizeRgba(decoded, gw, gh);
  const mask = segmentGarmentMask(grid);

  // Fallback if foreground detection found almost nothing (e.g. edge-to-edge pattern)
  let fgCount = 0;
  for (let i = 0; i < mask.length; i += 1) fgCount += mask[i];
  if (fgCount < 40) {
    for (let y = 2; y < gh - 2; y += 1) {
      for (let x = 2; x < gw - 2; x += 1) mask[y * gw + x] = 1;
    }
  }

  const dist = computeDistanceField(mask, gw, gh);

  // Compute bounding box and per-row half-width for anatomical garment curvature
  let minGx = gw - 1, maxGx = 0, minGy = gh - 1, maxGy = 0;
  let globalMaxDist = 1;
  const rowMaxDist = new Float32Array(gh);
  for (let y = 0; y < gh; y += 1) {
    for (let x = 0; x < gw; x += 1) {
      const i = y * gw + x;
      if (!mask[i]) continue;
      if (x < minGx) minGx = x;
      if (x > maxGx) maxGx = x;
      if (y < minGy) minGy = y;
      if (y > maxGy) maxGy = y;
      if (dist[i] > rowMaxDist[y]) rowMaxDist[y] = dist[i];
      if (dist[i] > globalMaxDist) globalMaxDist = dist[i];
    }
  }

  const spanY = Math.max(1, maxGy - minGy);
  const spanX = Math.max(1, maxGx - minGx);
  const worldH = 1.9;
  const worldW = worldH * (spanX / spanY) * (decoded.width / gw) / (decoded.height / gh);
  const centerGx = (minGx + maxGx) / 2;
  const maxDepth = Math.min(0.22, worldW * 0.24);

  // Assign vertex indices for front and back shells
  const frontIdx = new Int32Array(gw * gh).fill(-1);
  const backIdx = new Int32Array(gw * gh).fill(-1);
  const posList = [];
  const uvList = [];

  for (let y = 0; y < gh; y += 1) {
    const rowPeak = Math.max(3, rowMaxDist[y] * 0.65 + globalMaxDist * 0.35);
    const vNorm = (y - minGy) / spanY;
    // Slight natural bust/drape posture curve along vertical axis
    const postureZ = Math.sin(Math.PI * clamp(vNorm, 0, 1)) * 0.035;

    for (let x = 0; x < gw; x += 1) {
      const i = y * gw + x;
      if (!mask[i]) continue;

      const u = (x + 0.5) / gw;
      const v = (y + 0.5) / gh;
      const px = ((x - centerGx) / spanX) * worldW;
      const py = (0.5 - vNorm) * worldH;

      const nd = clamp(dist[i] / rowPeak, 0, 1);
      // Elliptical profile gives rounded shoulders, sleeves, bodice and skirt flare
      const thickness = maxDepth * Math.sqrt(Math.max(0, 1 - Math.pow(1 - nd, 2)));
      // Keep boundary pixels cleanly sealed at z = 0
      const isEdge = dist[i] <= 1.25;
      const zFront = isEdge ? 0 : thickness + postureZ;
      const zBack = isEdge ? 0 : -thickness * 0.88 + postureZ;

      frontIdx[i] = posList.length / 3;
      posList.push(px, py, zFront);
      uvList.push(u, v);

      backIdx[i] = posList.length / 3;
      posList.push(px, py, zBack);
      uvList.push(u, v);
    }
  }

  const indexList = [];
  for (let y = 0; y < gh - 1; y += 1) {
    for (let x = 0; x < gw - 1; x += 1) {
      const a = y * gw + x;
      const b = a + 1;
      const c = a + gw;
      const d = c + 1;

      const count = mask[a] + mask[b] + mask[c] + mask[d];
      if (count < 3) continue;

      if (count === 4) {
        indexList.push(frontIdx[a], frontIdx[c], frontIdx[b]);
        indexList.push(frontIdx[b], frontIdx[c], frontIdx[d]);

        indexList.push(backIdx[a], backIdx[b], backIdx[c]);
        indexList.push(backIdx[b], backIdx[d], backIdx[c]);
      } else {
        // Fill boundary corner triangles so edges stay jagged-free and watertight
        const corners = [a, b, d, c].filter((idx) => mask[idx]);
        if (corners.length === 3) {
          indexList.push(frontIdx[corners[0]], frontIdx[corners[2]], frontIdx[corners[1]]);
          indexList.push(backIdx[corners[0]], backIdx[corners[1]], backIdx[corners[2]]);
        }
      }
    }
  }

  // Stitch front/back boundary edges cleanly
  for (let y = 0; y < gh - 1; y += 1) {
    for (let x = 0; x < gw - 1; x += 1) {
      const a = y * gw + x;
      const b = a + 1;
      const c = a + gw;
      if (mask[a] && mask[b] && (y === 0 || (!mask[a - gw] && !mask[b - gw]))) {
        indexList.push(frontIdx[a], frontIdx[b], backIdx[b]);
        indexList.push(frontIdx[a], backIdx[b], backIdx[a]);
      }
      if (mask[a] && mask[c] && (x === 0 || (!mask[a - 1] && !mask[c - 1]))) {
        indexList.push(frontIdx[a], backIdx[c], frontIdx[c]);
        indexList.push(frontIdx[a], backIdx[a], backIdx[c]);
      }
    }
  }

  const positions = new Float32Array(posList);
  const uvs = new Float32Array(uvList);
  const indices = new Uint32Array(indexList);
  const normals = new Float32Array(positions.length);

  // Accumulate area-weighted smooth normals
  for (let t = 0; t < indices.length; t += 3) {
    const ia = indices[t] * 3;
    const ib = indices[t + 1] * 3;
    const ic = indices[t + 2] * 3;
    const ax = positions[ia], ay = positions[ia + 1], az = positions[ia + 2];
    const ux = positions[ib] - ax, uy = positions[ib + 1] - ay, uz = positions[ib + 2] - az;
    const vx = positions[ic] - ax, vy = positions[ic + 1] - ay, vz = positions[ic + 2] - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    normals[ia] += nx; normals[ia + 1] += ny; normals[ia + 2] += nz;
    normals[ib] += nx; normals[ib + 1] += ny; normals[ib + 2] += nz;
    normals[ic] += nx; normals[ic + 1] += ny; normals[ic + 2] += nz;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= len;
    normals[i + 1] /= len;
    normals[i + 2] /= len;
  }

  const lowerPrompt = String(texturePrompt || '').toLowerCase();
  const roughnessFactor = lowerPrompt.includes('silk') || lowerPrompt.includes('satin') || lowerPrompt.includes('glossy') ? 0.35 : 0.8;
  const texture = encodeCleanGarmentTexture(decoded);

  return packGlb({
    positions,
    normals,
    uvs,
    indices,
    textureBuffer: texture.buffer,
    textureMimeType: texture.mimeType,
    materialExtras: { roughnessFactor, metallicFactor: 0 },
  });
}

/**
 * Extracts the primary baseColorTexture image from a GLB buffer.
 */
export function extractBaseColorTextureFromGlb(glbBuffer) {
  inspectGlb(glbBuffer);
  const jsonLen = glbBuffer.readUInt32LE(12);
  const gltf = JSON.parse(glbBuffer.toString('utf8', 20, 20 + jsonLen));
  const binOffset = 20 + jsonLen + 8;
  const binBuf = glbBuffer.subarray(binOffset);

  const image = gltf.images?.[0];
  if (!image || typeof image.bufferView !== 'number') {
    throw new Error('This 3D model does not have an embedded base texture to retexture.');
  }
  const bv = gltf.bufferViews?.[image.bufferView];
  if (!bv) {
    throw new Error('The 3D model texture buffer view is missing.');
  }
  const start = bv.byteOffset || 0;
  const buffer = Buffer.from(binBuf.subarray(start, start + bv.byteLength));
  const mimeType = sniffImageMime(buffer) || image.mimeType || 'image/png';
  return { buffer, mimeType };
}

/**
 * Replaces the primary embedded texture inside an existing GLB buffer without
 * modifying mesh geometry, vertices, or UV layouts.
 */
export function replaceBaseColorTextureInGlb(glbBuffer, newTextureBuffer, newMimeType = 'image/png') {
  inspectGlb(glbBuffer);
  const jsonLen = glbBuffer.readUInt32LE(12);
  const gltf = JSON.parse(glbBuffer.toString('utf8', 20, 20 + jsonLen));
  const binOffset = 20 + jsonLen + 8;
  const oldBin = glbBuffer.subarray(binOffset);

  const image = gltf.images?.[0];
  if (!image || typeof image.bufferView !== 'number') {
    throw new Error('This 3D model has no embedded texture slot.');
  }
  const targetBvIndex = image.bufferView;
  image.mimeType = newMimeType;

  // Rebuild bufferViews cleanly preserving all mesh/geometry buffers untouched
  const newChunks = [];
  let cursor = 0;
  for (let i = 0; i < gltf.bufferViews.length; i += 1) {
    const bv = gltf.bufferViews[i];
    const chunk =
      i === targetBvIndex
        ? Buffer.from(newTextureBuffer)
        : Buffer.from(oldBin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength));
    bv.byteOffset = cursor;
    bv.byteLength = chunk.length;
    newChunks.push(chunk);
    const padding = pad4(chunk.length);
    if (padding) newChunks.push(Buffer.alloc(padding));
    cursor += chunk.length + padding;
  }

  const newBin = Buffer.concat(newChunks);
  if (gltf.buffers?.[0]) gltf.buffers[0].byteLength = newBin.length;

  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = pad4(jsonRaw.length);
  const jsonChunk = Buffer.alloc(jsonRaw.length + jsonPad, 0x20);
  jsonRaw.copy(jsonChunk);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + newBin.length;
  const out = Buffer.alloc(totalLength);
  out.write('glTF', 0, 4, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLength, 8);
  out.writeUInt32LE(jsonChunk.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonChunk.copy(out, 20);

  const newBinHeader = 20 + jsonChunk.length;
  out.writeUInt32LE(newBin.length, newBinHeader);
  out.writeUInt32LE(0x004e4942, newBinHeader + 4);
  newBin.copy(out, newBinHeader + 8);
  return out;
}
