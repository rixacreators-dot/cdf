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
} from '@/features/designs/design-service';
import { getVisibleFabric } from '@/features/designs/fabric-service';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const schema = z.object({
  sourceVersionId: z.string().min(1),
  fabricMaterialId: z.string().nullable().optional(),
  textureAssetId: z.string().nullable().optional(),
  description: z.string().trim().max(300).optional().default(''),
  materialProperties: z.object({
    mode: z.enum(['original', 'tint', 'fabric']),
    color: hex,
    roughness: z.number().min(0).max(1),
    metalness: z.number().min(0).max(1),
    sheen: z.number().min(0).max(1),
    opacity: z.number().min(0.2).max(1),
    textureScale: z.number().min(0.1).max(50),
    normalStrength: z.number().min(0).max(3),
    weave: z.string().max(20).optional(),
  }),
});

/**
 * Saves a material change as a new 3D version. The GLB geometry is shared
 * with the source version; only the recorded material assignment differs.
 */
export const POST = studentRoute(async ({ request, user, params }) => {
  const body = schema.parse(await readJson(request));
  const design = await requireOwnedDesign(user.id, params.designId);
  const source = await requireOwnedVersion(design.id, body.sourceVersionId);
  if (source.stage !== 'THREE_D') {
    throw new HttpError(400, 'Materials can only be saved on a 3D version.');
  }
  const fabric = body.fabricMaterialId
    ? await getVisibleFabric(user.id, body.fabricMaterialId)
    : null;

  let textureAssetId = null;
  if (body.textureAssetId) {
    // The texture must belong to the selected (visible) fabric.
    const texture = await prisma.fabricTexture.findFirst({
      where: { assetId: body.textureAssetId, fabricMaterialId: fabric?.id || '__none__' },
    });
    if (!texture) throw new HttpError(400, 'That texture is not part of the selected fabric.');
    textureAssetId = texture.assetId;
  }

  const label = await nextStageLabel(design.id, 'THREE_D');
  const version = await createDesignVersion({
    designId: design.id,
    stage: 'THREE_D',
    versionLabel: `${label} - Material updated`,
    sourceVersionId: source.id,
    assetId: source.assetId,
    isAiGenerated: false,
    editDescription:
      body.description ||
      `Material updated${fabric ? ` to ${fabric.name}` : ''} (appearance only; geometry unchanged).`,
    generationMetadata: { manualMaterialEdit: true, geometryChanged: false },
  });
  await prisma.designMaterialAssignment.create({
    data: {
      designId: design.id,
      versionId: version.id,
      fabricMaterialId: fabric?.id ?? null,
      assetId: textureAssetId,
      materialProperties: {
        ...body.materialProperties,
        note: 'Visual material settings for real-time rendering. Not a physical fabric simulation.',
      },
    },
  });
  await prisma.design.update({
    where: { id: design.id },
    data: { currentStage: 'THREE_D_EDITING' },
  });
  await recomputeDesignStatus(design.id);
  return NextResponse.json({ version: { id: version.id } }, { status: 201 });
});
