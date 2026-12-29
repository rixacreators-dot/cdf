import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson, studentRoute } from '@/features/designs/api';
import {
  HttpError,
  requireOwnedDesign,
  requireOwnedVersion,
  serializeJob,
} from '@/features/designs/design-service';
import { startModelJob } from '@/features/jobs/job-service';

export const maxDuration = 300;

const schema = z.object({
  sourceVersionId: z.string().min(1),
  instruction: z.string().trim().min(3, 'Describe the new surface appearance.').max(800),
});

/**
 * AI retexture: changes the garment's surface appearance only. Geometry
 * changes (collars, pleats, lengths) need a new 2D edit and 3D regeneration.
 */
export const POST = studentRoute(async ({ request, user, params }) => {
  const body = schema.parse(await readJson(request));
  const design = await requireOwnedDesign(user.id, params.designId);
  const sourceVersion = await requireOwnedVersion(design.id, body.sourceVersionId);
  if (sourceVersion.stage !== 'THREE_D' || sourceVersion.asset?.mimeType !== 'model/gltf-binary') {
    throw new HttpError(400, 'AI retexturing needs a 3D model version.');
  }
  const job = await startModelJob({
    user,
    design,
    jobType: 'RETEXTURE_3D',
    sourceVersion,
    input: { instruction: body.instruction },
  });
  return NextResponse.json({ job: serializeJob(job) }, { status: 202 });
});
