import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson, studentRoute } from '@/features/designs/api';
import {
  HttpError,
  requireOwnedDesign,
  requireOwnedVersion,
  serializeJob,
} from '@/features/designs/design-service';
import { startImageJob } from '@/features/jobs/job-service';

export const maxDuration = 300;

const schema = z.object({
  sourceVersionId: z.string().min(1),
  instruction: z
    .string()
    .trim()
    .min(3, 'Describe the change you want.')
    .max(1000),
});

export const POST = studentRoute(async ({ request, user, params }) => {
  const body = schema.parse(await readJson(request));
  const design = await requireOwnedDesign(user.id, params.designId);
  const sourceVersion = await requireOwnedVersion(design.id, body.sourceVersionId);
  if (sourceVersion.stage !== 'TWO_D' || !sourceVersion.asset?.mimeType.startsWith('image/')) {
    throw new HttpError(400, 'AI editing works on 2D design versions.');
  }
  const job = await startImageJob({
    user,
    design,
    jobType: 'EDIT_2D',
    sourceVersion,
    input: { instruction: body.instruction },
  });
  return NextResponse.json({ job: serializeJob(job) }, { status: 202 });
});
