import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { assertSafeObjectKey } from '@/features/storage/object-keys';

/**
 * LocalDevStorageAdapter
 *
 * Development-only object storage on the local filesystem. Files live in
 * `.local-storage/` at the project root: outside `public/`, so nothing is ever
 * served statically, and git-ignored so student uploads are never committed.
 * All reads go through authenticated API routes.
 *
 * This adapter is never selected on Vercel (see features/storage/index.js):
 * Vercel's filesystem is ephemeral and would silently lose student work.
 */
export function createLocalDevStorageAdapter({
  rootDir = path.join(process.cwd(), '.local-storage'),
} = {}) {
  const root = path.resolve(rootDir);

  function resolveKey(key) {
    assertSafeObjectKey(key);
    const resolved = path.resolve(root, ...key.split('/'));
    // Defence in depth against path traversal, even after key validation.
    if (!resolved.startsWith(root + path.sep)) {
      throw new Error('Object key resolves outside the storage root.');
    }
    return resolved;
  }

  async function headObject(key) {
    try {
      const stat = await fsp.stat(resolveKey(key));
      if (!stat.isFile()) return null;
      return { size: stat.size, lastModified: stat.mtime };
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw error;
    }
  }

  return {
    provider: 'local',
    durable: false,
    supportsDirectReadUrls: false,

    async putObject(key, body) {
      const target = resolveKey(key);
      await fsp.mkdir(path.dirname(target), { recursive: true });
      // Write to a temp file then rename so readers never see partial files.
      const temp = `${target}.${process.pid}.${Date.now()}.partial`;
      if (body instanceof Uint8Array || Buffer.isBuffer(body)) {
        await fsp.writeFile(temp, body, { flag: 'wx' });
      } else {
        // Web ReadableStream (e.g. request.body) or Node stream.
        const nodeStream =
          typeof body?.getReader === 'function' ? Readable.fromWeb(body) : body;
        await new Promise((resolve, reject) => {
          const out = fs.createWriteStream(temp, { flags: 'wx' });
          nodeStream.on('error', reject);
          out.on('error', reject);
          out.on('finish', resolve);
          nodeStream.pipe(out);
        });
      }
      await fsp.rename(temp, target);
      const stat = await fsp.stat(target);
      return { size: stat.size };
    },

    async getObject(key) {
      try {
        return await fsp.readFile(resolveKey(key));
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },

    async getObjectStream(key) {
      const head = await headObject(key);
      if (!head) return null;
      const stream = Readable.toWeb(fs.createReadStream(resolveKey(key)));
      return { stream, size: head.size };
    },

    headObject,

    async deleteObject(key) {
      try {
        await fsp.unlink(resolveKey(key));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    },

    async copyObject(sourceKey, destinationKey) {
      const target = resolveKey(destinationKey);
      await fsp.mkdir(path.dirname(target), { recursive: true });
      await fsp.copyFile(resolveKey(sourceKey), target, fs.constants.COPYFILE_EXCL);
    },

    async listObjects(prefix) {
      assertSafeObjectKey(prefix.replace(/\/$/, ''));
      const base = resolveKey(prefix.replace(/\/$/, ''));
      const results = [];
      async function walk(dir) {
        let entries;
        try {
          entries = await fsp.readdir(dir, { withFileTypes: true });
        } catch (error) {
          if (error.code === 'ENOENT') return;
          throw error;
        }
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            await walk(full);
          } else if (!entry.name.endsWith('.partial')) {
            const stat = await fsp.stat(full);
            results.push({
              key: path.relative(root, full).split(path.sep).join('/'),
              size: stat.size,
            });
          }
        }
      }
      await walk(base);
      return results;
    },

    /**
     * Local uploads go through an authenticated API route rather than a
     * presigned URL. The signed upload token authorises exactly one key.
     */
    async createUploadTarget({ uploadToken }) {
      return {
        method: 'PUT',
        url: `/api/storage/local-upload?token=${encodeURIComponent(uploadToken)}`,
        headers: {},
      };
    },

    async createReadUrl() {
      // Local files are only ever streamed through /api/assets/[assetId].
      return null;
    },
  };
}
