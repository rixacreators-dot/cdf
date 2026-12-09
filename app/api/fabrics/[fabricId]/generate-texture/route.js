import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { studentRoute } from '@/features/designs/api';
import { HttpError, serializeJob } from '@/features/designs/design-service';
import { requireOwnFabric } from '@/features/designs/fabric-service';
import { startImageJob } from '@/features/jobs/job-service';

export const maxDuration = 300;

/**
 * AI-assisted seamless texture from the fabric's reference photograph.
 * The result is a visual albedo map; it says nothing about fabric physics.
 */
export const POST = studentRoute(async ({ user, params }) => {
  const fabric = await requireOwnFabric(user.id, params.fabricId);
  const reference = await prisma.fabricTexture.findFirst({
    where: { fabricMaterialId: fabric.id, mapType: 'SWATCH' },
    orderBy: { createdAt: 'desc' },
  });
  if (!reference) {
    throw new HttpError(400, 'Upload a fabric reference photograph first.');
  }
  const job = await startImageJob({
    user,
    design: null,
    fabricMaterial: fabric,
    jobType: 'FABRIC_TEXTURE',
    input: {
      referenceAssetId: reference.assetId,
      fabricName: `${fabric.name} (${fabric.category})`,
      notes: fabric.surfaceTexture || '',
    },
  });
  return NextResponse.json({ job: serializeJob(job) }, { status: 202 });
});
