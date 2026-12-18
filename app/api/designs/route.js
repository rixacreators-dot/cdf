import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { readJson, studentRoute } from '@/features/designs/api';
import {
  createDesignVersion,
  listStudentDesignCards,
  verifyCompletedUpload,
} from '@/features/designs/design-service';

export const GET = studentRoute(async ({ user }) => {
  return NextResponse.json({ designs: await listStudentDesignCards(user.id) });
});

const createSchema = z.object({
  uploadToken: z.string().min(10),
  name: z.string().trim().min(1, 'Please name your design.').max(120),
  description: z.string().trim().max(2000).optional().default(''),
});

/**
 * Step 3 of the upload flow: registers the uploaded original and creates the
 * design with its permanent "Original Upload" version.
 */
export const POST = studentRoute(async ({ request, user }) => {
  const body = createSchema.parse(await readJson(request));
  const upload = await verifyCompletedUpload({
    user,
    uploadToken: body.uploadToken,
    expectedPurposes: ['ORIGINAL_SKETCH', 'REFERENCE_IMAGE'],
  });

  const design = await prisma.$transaction(async (tx) => {
    const created = await tx.design.create({
      data: {
        studentId: user.id,
        name: body.name,
        description: body.description || null,
        currentStage: 'UPLOADED',
      },
    });
    const asset = await tx.designAsset.create({
      data: {
        designId: created.id,
        ownerId: user.id,
        assetType: upload.purpose,
        storageProvider: upload.storageProvider,
        objectKey: upload.objectKey,
        fileName: upload.fileName,
        mimeType: upload.mimeType,
        fileSize: upload.fileSize,
        width: upload.width,
        height: upload.height,
        metadata: {
          role: 'original',
          immutable: true,
          ...(upload.storageMetadata ? { storage: upload.storageMetadata } : {}),
        },
      },
    });
    return tx.design.update({
      where: { id: created.id },
      data: { originalAssetId: asset.id },
    });
  });

  await createDesignVersion({
    designId: design.id,
    stage: 'ORIGINAL',
    versionLabel: upload.purpose === 'REFERENCE_IMAGE' ? 'Original Reference Image' : 'Original Upload',
    assetId: design.originalAssetId,
    editDescription: 'Original file uploaded by the student. This file is never modified.',
  });

  return NextResponse.json({ design: { id: design.id } }, { status: 201 });
});
