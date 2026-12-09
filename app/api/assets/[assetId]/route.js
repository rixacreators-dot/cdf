import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { studentRoute } from '@/features/designs/api';
import { HttpError } from '@/features/designs/design-service';
import { getStorageAdapterFor } from '@/features/storage';
import { sanitizeDisplayFileName } from '@/features/storage/object-keys';

/**
 * Authenticated asset delivery. Students can read only their own assets, plus
 * texture maps attached to shared system fabrics. Local files are streamed;
 * R2 objects are served through a short-lived presigned redirect, so private
 * storage URLs are never permanent links.
 */
export const GET = studentRoute(
  async ({ request, user, params }) => {
    const asset = await prisma.designAsset.findFirst({
      where: {
        id: params.assetId,
        OR: [
          { ownerId: user.id },
          { fabricTextures: { some: { fabricMaterial: { isSystem: true } } } },
        ],
      },
    });
    if (!asset) throw new HttpError(404, 'File not found.');

    const download = new URL(request.url).searchParams.get('download') === '1';
    const fileName = sanitizeDisplayFileName(asset.fileName, 'rixa-asset');
    const storage = getStorageAdapterFor(asset.storageProvider);

    if (storage.supportsDirectReadUrls) {
      const url = await storage.createReadUrl(asset.objectKey, {
        downloadName: download ? fileName : undefined,
        contentType: asset.mimeType,
      });
      return NextResponse.redirect(url, {
        status: 302,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    const object = await storage.getObjectStream(asset.objectKey);
    if (!object) throw new HttpError(404, 'The stored file is missing.');
    return new Response(object.stream, {
      headers: {
        'Content-Type': asset.mimeType,
        'Content-Length': String(object.size),
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${fileName}"`,
      },
    });
  },
  { roles: ['STUDENT', 'STAFF', 'ADMIN'] }
);
