import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { studentRoute } from '@/features/designs/api';
import { requireOwnFabric } from '@/features/designs/fabric-service';
import { getStorageAdapterFor } from '@/features/storage';

export const DELETE = studentRoute(async ({ user, params }) => {
  const fabric = await requireOwnFabric(user.id, params.fabricId);
  const textures = await prisma.fabricTexture.findMany({
    where: { fabricMaterialId: fabric.id },
    include: { asset: true },
  });
  for (const texture of textures) {
    await getStorageAdapterFor(texture.asset.storageProvider)
      .deleteObject(texture.asset.objectKey)
      .catch(() => {});
  }
  await prisma.$transaction([
    prisma.designAsset.deleteMany({ where: { id: { in: textures.map((t) => t.assetId) } } }),
    prisma.fabricMaterial.delete({ where: { id: fabric.id } }),
  ]);
  return NextResponse.json({ ok: true });
});
