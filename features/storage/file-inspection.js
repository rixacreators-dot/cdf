/**
 * Content-based file inspection. MIME types and extensions supplied by the
 * browser are never trusted; the actual bytes decide what a file is.
 */

export const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export function sniffImageMime(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function pngSize(buf) {
  if (buf.length < 24 || buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function jpegSize(buf) {
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buf[offset + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = buf.readUInt16BE(offset + 2);
    const isSof =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;
    if (isSof) {
      return {
        height: buf.readUInt16BE(offset + 5),
        width: buf.readUInt16BE(offset + 7),
      };
    }
    if (length < 2) return null;
    offset += 2 + length;
  }
  return null;
}

function webpSize(buf) {
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8 ' && buf.length >= 30) {
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === 'VP8L' && buf.length >= 25) {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X' && buf.length >= 30) {
    return {
      width: 1 + buf.readUIntLE(24, 3),
      height: 1 + buf.readUIntLE(27, 3),
    };
  }
  return null;
}

/**
 * Validates an image by its bytes and returns { mimeType, width, height }.
 * Throws a user-facing error when the file is not a supported, decodable image.
 */
export function inspectImage(buffer, { minSide = 32, maxSide = 12000 } = {}) {
  const mimeType = sniffImageMime(buffer);
  if (!mimeType) {
    throw new Error('The file is not a valid PNG, JPEG or WebP image.');
  }
  const size =
    mimeType === 'image/png'
      ? pngSize(buffer)
      : mimeType === 'image/jpeg'
        ? jpegSize(buffer)
        : webpSize(buffer);
  if (!size || !size.width || !size.height) {
    throw new Error('The image dimensions could not be read. The file may be corrupted.');
  }
  if (size.width < minSide || size.height < minSide) {
    throw new Error(`The image is too small. Each side must be at least ${minSide}px.`);
  }
  if (size.width > maxSide || size.height > maxSide) {
    throw new Error(`The image is too large. Each side must be at most ${maxSide}px.`);
  }
  return { mimeType, ...size };
}

/**
 * Validates a binary glTF (GLB) file and confirms it contains real mesh
 * geometry: a glTF 2.0 header, a JSON chunk, at least one mesh primitive with
 * a POSITION accessor and a non-zero vertex count.
 */
export function inspectGlb(buffer) {
  if (!buffer || buffer.length < 20) {
    throw new Error('The 3D model file is empty or truncated.');
  }
  if (buffer.toString('ascii', 0, 4) !== 'glTF') {
    throw new Error('The 3D model is not a binary glTF (GLB) file.');
  }
  const version = buffer.readUInt32LE(4);
  const declaredLength = buffer.readUInt32LE(8);
  if (version !== 2) {
    throw new Error(`Unsupported glTF version ${version}; glTF 2.0 is required.`);
  }
  if (declaredLength !== buffer.length) {
    throw new Error('The GLB file length does not match its header. The download may be incomplete.');
  }
  const jsonLength = buffer.readUInt32LE(12);
  const jsonType = buffer.readUInt32LE(16);
  if (jsonType !== 0x4e4f534a || 20 + jsonLength > buffer.length) {
    throw new Error('The GLB file has no valid JSON chunk.');
  }
  let gltf;
  try {
    gltf = JSON.parse(buffer.toString('utf8', 20, 20 + jsonLength));
  } catch {
    throw new Error('The GLB JSON chunk could not be parsed.');
  }
  const meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];
  const accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];
  let primitiveCount = 0;
  let vertexCount = 0;
  for (const mesh of meshes) {
    for (const primitive of mesh.primitives || []) {
      const positionIndex = primitive.attributes?.POSITION;
      if (typeof positionIndex === 'number' && accessors[positionIndex]) {
        primitiveCount += 1;
        vertexCount += accessors[positionIndex].count || 0;
      }
    }
  }
  if (primitiveCount === 0 || vertexCount === 0) {
    throw new Error('The 3D model contains no mesh geometry.');
  }
  return {
    meshCount: meshes.length,
    primitiveCount,
    vertexCount,
    materialCount: Array.isArray(gltf.materials) ? gltf.materials.length : 0,
    textureCount: Array.isArray(gltf.textures) ? gltf.textures.length : 0,
    generator: gltf.asset?.generator || null,
  };
}

/**
 * Validates a glTF 2.0 JSON (.gltf) file and confirms it has mesh geometry.
 */
export function inspectGltfJson(buffer, { maxBytes = 50 * 1024 * 1024 } = {}) {
  if (!buffer || buffer.length === 0 || buffer.length > maxBytes) {
    throw new Error('The glTF 3D model file is empty or exceeds size limits.');
  }
  let gltf;
  try {
    gltf = JSON.parse(buffer.toString('utf8'));
  } catch {
    throw new Error('The 3D model is not a valid glTF JSON (.gltf) or binary GLB (.glb) file.');
  }
  if (!gltf || typeof gltf !== 'object' || !gltf.asset?.version) {
    throw new Error('The file is missing a valid glTF 2.0 asset header.');
  }
  const meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];
  const accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];
  let primitiveCount = 0;
  let vertexCount = 0;
  for (const mesh of meshes) {
    for (const primitive of mesh.primitives || []) {
      const positionIndex = primitive.attributes?.POSITION;
      if (typeof positionIndex === 'number' && accessors[positionIndex]) {
        primitiveCount += 1;
        vertexCount += accessors[positionIndex].count || 0;
      }
    }
  }
  if (primitiveCount === 0 || vertexCount === 0) {
    throw new Error('The glTF 3D model contains no mesh geometry.');
  }
  return {
    meshCount: meshes.length,
    primitiveCount,
    vertexCount,
    materialCount: Array.isArray(gltf.materials) ? gltf.materials.length : 0,
    textureCount: Array.isArray(gltf.textures) ? gltf.textures.length : 0,
    generator: gltf.asset?.generator || null,
  };
}

export function inspectJsonDocument(buffer, { maxBytes = 5 * 1024 * 1024 } = {}) {
  if (!buffer || buffer.length === 0 || buffer.length > maxBytes) {
    throw new Error('The editor document is empty or too large.');
  }
  try {
    const parsed = JSON.parse(buffer.toString('utf8'));
    if (!parsed || typeof parsed !== 'object') throw new Error();
    return { mimeType: 'application/json' };
  } catch {
    throw new Error('The editor document is not valid JSON.');
  }
}
