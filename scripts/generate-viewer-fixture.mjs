/**
 * Generates public/test-fixtures/rixa-viewer-test-fixture.glb
 *
 * A deliberately abstract torus-knot mesh used ONLY to verify that the 3D
 * viewer can load, light, rotate and re-material a real binary glTF file.
 * It is not a garment and is never presented as AI-generated student work.
 *
 *   node scripts/generate-viewer-fixture.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { TorusKnotGeometry } from 'three';

const geometry = new TorusKnotGeometry(0.7, 0.24, 220, 32);
const position = geometry.getAttribute('position');
const normal = geometry.getAttribute('normal');
const uv = geometry.getAttribute('uv');
const index = geometry.getIndex();

function minMax(attr) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < attr.count; i += 1) {
    for (let c = 0; c < 3; c += 1) {
      const v = attr.array[i * 3 + c];
      if (v < min[c]) min[c] = v;
      if (v > max[c]) max[c] = v;
    }
  }
  return { min, max };
}

const chunks = [
  Buffer.from(new Float32Array(position.array).buffer),
  Buffer.from(new Float32Array(normal.array).buffer),
  Buffer.from(new Float32Array(uv.array).buffer),
  Buffer.from(new Uint32Array(index.array).buffer),
];
const offsets = [];
let byteLength = 0;
for (const chunk of chunks) {
  offsets.push(byteLength);
  byteLength += chunk.length;
}
const bin = Buffer.concat(chunks);

const { min, max } = minMax(position);
const gltf = {
  asset: { version: '2.0', generator: 'RIXA viewer test fixture (not a garment)' },
  extras: { rixaTestFixture: true, note: 'Viewer test asset. Not AI-generated. Not a garment.' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, name: 'ViewerTestFixture' }],
  meshes: [
    {
      name: 'ViewerTestFixture',
      primitives: [
        { attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0, mode: 4 },
      ],
    },
  ],
  materials: [
    {
      name: 'FixtureMaterial',
      pbrMetallicRoughness: { baseColorFactor: [0.77, 0.63, 0.42, 1], metallicFactor: 0, roughnessFactor: 0.6 },
      doubleSided: true,
    },
  ],
  buffers: [{ byteLength: bin.length }],
  bufferViews: [
    { buffer: 0, byteOffset: offsets[0], byteLength: chunks[0].length, target: 34962 },
    { buffer: 0, byteOffset: offsets[1], byteLength: chunks[1].length, target: 34962 },
    { buffer: 0, byteOffset: offsets[2], byteLength: chunks[2].length, target: 34962 },
    { buffer: 0, byteOffset: offsets[3], byteLength: chunks[3].length, target: 34963 },
  ],
  accessors: [
    { bufferView: 0, componentType: 5126, count: position.count, type: 'VEC3', min, max },
    { bufferView: 1, componentType: 5126, count: normal.count, type: 'VEC3' },
    { bufferView: 2, componentType: 5126, count: uv.count, type: 'VEC2' },
    { bufferView: 3, componentType: 5125, count: index.count, type: 'SCALAR' },
  ],
};

const pad = (buffer, byte) => {
  const remainder = buffer.length % 4;
  return remainder ? Buffer.concat([buffer, Buffer.alloc(4 - remainder, byte)]) : buffer;
};
const jsonChunk = pad(Buffer.from(JSON.stringify(gltf)), 0x20);
const binChunk = pad(bin, 0);
const total = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
const header = Buffer.alloc(12);
header.write('glTF', 0, 'ascii');
header.writeUInt32LE(2, 4);
header.writeUInt32LE(total, 8);
const jsonHeader = Buffer.alloc(8);
jsonHeader.writeUInt32LE(jsonChunk.length, 0);
jsonHeader.writeUInt32LE(0x4e4f534a, 4);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(binChunk.length, 0);
binHeader.writeUInt32LE(0x004e4942, 4);

const outDir = path.join(process.cwd(), 'public', 'test-fixtures');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'rixa-viewer-test-fixture.glb');
fs.writeFileSync(outFile, Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binChunk]));
console.log(`Wrote ${outFile} (${total} bytes, ${position.count} vertices)`);
