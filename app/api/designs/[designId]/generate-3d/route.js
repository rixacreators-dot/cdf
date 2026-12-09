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

export const maxDuration = 60;

const schema = z.object({
  texturePrompt: z.string().trim().max(800).optional().default(''),
});

export const POST = studentRoute(async ({ request, user, params }) => {
  const body = schema.parse(await readJson(request));
  const design = await requireOwnedDesign(user.id, params.designId);
  if (!design.approvedVersionId) {
    throw new HttpError(400, 'Approve a 2D design before starting 3D conversion.');
  }
  const sourceVersion = await requireOwnedVersion(design.id, design.approvedVersionId);
  const job = await startModelJob({
    user,
    design,
    jobType: 'GENERATE_3D',
    sourceVersion,
    input: { texturePrompt: body.texturePrompt || null },
  });
  return NextResponse.json({ job: serializeJob(job) }, { status: 202 });
});
