import { IMAGE_MIME_TYPES } from '@/features/storage/file-inspection';

const MB = 1024 * 1024;

/**
 * What each upload may contain. Client-declared types are only a first
 * filter; the completed object is re-validated by its bytes on the server.
 */
export const UPLOAD_PURPOSES = {
  ORIGINAL_SKETCH: { mimeTypes: IMAGE_MIME_TYPES, maxBytes: 20 * MB, folder: 'originals', kind: 'image' },
  REFERENCE_IMAGE: { mimeTypes: IMAGE_MIME_TYPES, maxBytes: 20 * MB, folder: 'originals', kind: 'image' },
  TWO_D_DESIGN: { mimeTypes: ['image/png'], maxBytes: 25 * MB, folder: 'edits', kind: 'image' },
  THREE_D_MODEL: {
    mimeTypes: ['model/gltf-binary', 'model/gltf+json', 'application/octet-stream'],
    maxBytes: 50 * MB,
    folder: 'models',
    kind: 'glb',
  },
  EDITOR_DOCUMENT: { mimeTypes: ['application/json'], maxBytes: 5 * MB, folder: 'editor', kind: 'json' },
  FABRIC_SWATCH: { mimeTypes: IMAGE_MIME_TYPES, maxBytes: 20 * MB, folder: 'fabrics', kind: 'image' },
  TEXTURE_MAP: { mimeTypes: IMAGE_MIME_TYPES, maxBytes: 25 * MB, folder: 'fabrics', kind: 'image' },
};

export const MAX_IMAGE_UPLOAD_MB = 20;
