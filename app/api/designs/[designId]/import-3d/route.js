import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { readJson, studentRoute } from '@/features/designs/api';
import {
  createDesignVersion,
  nextStageLabel,
  recomputeDesignStatus,
  requireOwnedDesign,
  verifyCompletedUpload,
} from '@/features/designs/design-service';

const schema = z.object({
  uploadToken: z.string().min(10),
  description: z.string().trim().max(500).optional().default(''),
});

/**
 * Registers an externally generated 3D GLB model uploaded by the student as
 * a new THREE_D version on this design.
 */
export const POST = studentRoute(async ({ request, user, params }) => {
  const body = schema.parse(await readJson(request));
  const design = await requireOwnedDesign(user.id, params.designId);

  const upload = await verifyCompletedUpload({
    user,
    uploadToken: body.uploadToken,
    expectedPurposes: ['THREE_D_MODEL'],
  });

  const asset = await prisma.designAsset.create({
    data: {
      designId: design.id,
      ownerId: user.id,
      assetType: 'THREE_D_MODEL',
      storageProvider: upload.storageProvider,
      objectKey: upload.objectKey,
      fileName: upload.fileName,
      mimeType: upload.mimeType || 'model/gltf-binary',
      fileSize: upload.fileSize,
      metadata: {
        imported: true,
        geometry: upload.geometry || null,
        ...(upload.storageMetadata ? { storage: upload.storageMetadata } : {}),
      },
    },
  });

  const label = await nextStageLabel(design.id, 'THREE_D');
  const version = await createDesignVersion({
    designId: design.id,
    stage: 'THREE_D',
    versionLabel: `${label} - Imported GLB`,
    sourceVersionId: design.approvedVersionId || null,
    assetId: asset.id,
    isAiGenerated: false,
    editDescription: body.description || `Imported 3D model (${upload.fileName}).`,
    generationMetadata: {
      imported: true,
      geometry: upload.geometry || null,
      geometryChanged: true,
    },
  });

  await prisma.design.update({
    where: { id: design.id },
    data: { currentStage: 'THREE_D_GENERATED' },
  });
  await recomputeDesignStatus(design.id);

  return NextResponse.json({ version: { id: version.id } }, { status: 201 });
});
