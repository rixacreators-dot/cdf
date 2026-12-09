import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { readJson, studentRoute } from '@/features/designs/api';
import { HttpError, requireOwnedDesign, serializeJob } from '@/features/designs/design-service';
import { getVisibleFabric } from '@/features/designs/fabric-service';
import { startImageJob } from '@/features/jobs/job-service';

// The AI call runs after the response (next/server `after`) within this budget.
export const maxDuration = 300;

const schema = z.object({
  sourceVersionId: z.string().optional(),
  view: z.enum(['front', 'back']).default('front'),
  category: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(600).optional().default(''),
  colors: z.string().trim().max(200).optional().default(''),
  fabricMaterialId: z.string().optional().nullable(),
});

export const POST = studentRoute(async ({ request, user, params }) => {
  const body = schema.parse(await readJson(request));
  const design = await requireOwnedDesign(user.id, params.designId);

  // 2D conversion always starts from an original (uploaded) version.
  const sourceVersion = await prisma.designVersion.findFirst({
    where: {
      designId: design.id,
      stage: 'ORIGINAL',
      ...(body.sourceVersionId ? { id: body.sourceVersionId } : {}),
    },
    orderBy: { versionNumber: 'asc' },
  });
  if (!sourceVersion) throw new HttpError(404, 'Original upload not found.');

  const fabric = body.fabricMaterialId
    ? await getVisibleFabric(user.id, body.fabricMaterialId)
    : null;

  const job = await startImageJob({
    user,
    design,
    jobType: 'SKETCH_TO_2D',
    sourceVersion,
    input: {
      view: body.view,
      category: body.category,
      notes: body.notes,
      colors: body.colors,
      fabricMaterialId: fabric?.id || null,
      fabricName: fabric?.name || null,
    },
  });
  return NextResponse.json({ job: serializeJob(job) }, { status: 202 });
});
