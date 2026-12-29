import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { readJson, studentRoute } from '@/features/designs/api';
import {
  createDesignVersion,
  HttpError,
  nextStageLabel,
  recomputeDesignStatus,
  requireOwnedDesign,
  requireOwnedVersion,
  verifyCompletedUpload,
} from '@/features/designs/design-service';

const schema = z.object({
  sourceVersionId: z.string().min(1),
  imageUploadToken: z.string().min(10),
  editorUploadToken: z.string().min(10).optional(),
  description: z.string().trim().max(500).optional().default(''),
});

/**
 * Saves a manual 2D editor checkpoint: the flattened PNG export plus the
 * editable overlay document, as a new version. Earlier versions are untouched.
 */
export const POST = studentRoute(async ({ request, user, params }) => {
  const body = schema.parse(await readJson(request));
  const design = await requireOwnedDesign(user.id, params.designId);
  const source = await requireOwnedVersion(design.id, body.sourceVersionId);
  if (source.stage !== 'TWO_D' && source.stage !== 'ORIGINAL') {
    throw new HttpError(400, 'Manual 2D edits must start from a 2D or original version.');
  }

  const image = await verifyCompletedUpload({
    user,
    uploadToken: body.imageUploadToken,
    expectedPurposes: ['TWO_D_DESIGN'],
  });
  const editor = body.editorUploadToken
    ? await verifyCompletedUpload({
        user,
        uploadToken: body.editorUploadToken,
        expectedPurposes: ['EDITOR_DOCUMENT'],
      })
    : null;

  const record = (upload, assetType) =>
    prisma.designAsset.create({
      data: {
        designId: design.id,
        ownerId: user.id,
        assetType,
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

  const imageAsset = await record(image, 'TWO_D_DESIGN');
  const editorAsset = editor ? await record(editor, 'EDITOR_DOCUMENT') : null;

  const version = await createDesignVersion({
    designId: design.id,
    stage: 'TWO_D',
    versionLabel: `${await nextStageLabel(design.id, 'TWO_D')} - Manual edit`,
    sourceVersionId: source.id,
    assetId: imageAsset.id,
    editorAssetId: editorAsset?.id ?? null,
    isAiGenerated: false,
    editDescription: body.description || 'Manual edit in the RIXA 2D editor.',
    generationMetadata: { manual: true, baseVersionId: source.id },
  });
  await prisma.design.update({
    where: { id: design.id },
    data: { currentStage: 'TWO_D_EDITING' },
  });
  await recomputeDesignStatus(design.id);
  return NextResponse.json({ version: { id: version.id } }, { status: 201 });
});
