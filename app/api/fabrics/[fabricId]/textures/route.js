import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { readJson, studentRoute } from '@/features/designs/api';
import { verifyCompletedUpload } from '@/features/designs/design-service';
import { requireOwnFabric } from '@/features/designs/fabric-service';

const schema = z.object({
  uploadToken: z.string().min(10),
  mapType: z.enum(['SWATCH', 'ALBEDO', 'NORMAL', 'ROUGHNESS', 'METALLIC', 'AMBIENT_OCCLUSION']),
});

export const POST = studentRoute(async ({ request, user, params }) => {
  const body = schema.parse(await readJson(request));
  const fabric = await requireOwnFabric(user.id, params.fabricId);
  const upload = await verifyCompletedUpload({
    user,
    uploadToken: body.uploadToken,
    expectedPurposes: ['FABRIC_SWATCH', 'TEXTURE_MAP'],
  });
  const asset = await prisma.designAsset.create({
    data: {
      designId: null,
      ownerId: user.id,
      assetType: body.mapType === 'SWATCH' ? 'FABRIC_SWATCH' : 'TEXTURE_MAP',
      storageProvider: upload.storageProvider,
      objectKey: upload.objectKey,
      fileName: upload.fileName,
      mimeType: upload.mimeType,
      fileSize: upload.fileSize,
      width: upload.width,
      height: upload.height,
      metadata: upload.storageMetadata ? { storage: upload.storageMetadata } : undefined,
    },
  });
  const texture = await prisma.fabricTexture.create({
    data: {
      fabricMaterialId: fabric.id,
      assetId: asset.id,
      mapType: body.mapType,
      metadata: { uploadedByStudent: true },
    },
  });
  return NextResponse.json({ texture: { id: texture.id, assetId: asset.id } }, { status: 201 });
});
