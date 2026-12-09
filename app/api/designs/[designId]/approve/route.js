import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { readJson, studentRoute } from '@/features/designs/api';
import { HttpError, requireOwnedDesign, requireOwnedVersion } from '@/features/designs/design-service';

const schema = z.object({ versionId: z.string().min(1) });

export const POST = studentRoute(async ({ request, user, params }) => {
  const body = schema.parse(await readJson(request));
  const design = await requireOwnedDesign(user.id, params.designId);
  const version = await requireOwnedVersion(design.id, body.versionId);
  if (version.stage !== 'TWO_D' || !version.asset?.mimeType.startsWith('image/')) {
    throw new HttpError(400, 'Only a 2D design version can be approved for 3D conversion.');
  }
  await prisma.design.update({
    where: { id: design.id },
    data: { approvedVersionId: version.id, currentStage: 'TWO_D_APPROVED' },
  });
  return NextResponse.json({ ok: true, approvedVersionId: version.id });
});
