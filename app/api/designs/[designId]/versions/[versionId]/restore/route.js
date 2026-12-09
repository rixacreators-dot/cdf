import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { studentRoute } from '@/features/designs/api';
import {
  createDesignVersion,
  HttpError,
  requireOwnedDesign,
  requireOwnedVersion,
} from '@/features/designs/design-service';

/**
 * Reverting never deletes history: it creates a new version that points at
 * the earlier version's files, recording where it came from.
 */
export const POST = studentRoute(async ({ user, params }) => {
  const design = await requireOwnedDesign(user.id, params.designId);
  const source = await requireOwnedVersion(design.id, params.versionId);
  if (source.stage === 'ORIGINAL') {
    throw new HttpError(400, 'The original upload is always kept; there is nothing to restore.');
  }
  const assignment = await prisma.designMaterialAssignment.findFirst({
    where: { versionId: source.id },
    orderBy: { createdAt: 'desc' },
  });
  const version = await createDesignVersion({
    designId: design.id,
    stage: source.stage,
    versionLabel: `Restored from v${source.versionNumber}`,
    sourceVersionId: source.id,
    assetId: source.assetId,
    editorAssetId: source.editorAssetId,
    isAiGenerated: source.isAiGenerated,
    editDescription: `Reverted to version ${source.versionNumber} (${source.versionLabel}).`,
    generationMetadata: source.generationMetadata ?? undefined,
  });
  if (assignment) {
    await prisma.designMaterialAssignment.create({
      data: {
        designId: design.id,
        versionId: version.id,
        fabricMaterialId: assignment.fabricMaterialId,
        assetId: assignment.assetId,
        materialProperties: assignment.materialProperties,
      },
    });
  }
  await prisma.design.update({
    where: { id: design.id },
    data: { currentStage: source.stage === 'THREE_D' ? 'THREE_D_EDITING' : 'TWO_D_EDITING' },
  });
  return NextResponse.json({ version: { id: version.id } }, { status: 201 });
});
