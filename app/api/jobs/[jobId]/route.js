import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { studentRoute } from '@/features/designs/api';
import { HttpError, serializeJob } from '@/features/designs/design-service';
import { refreshJob } from '@/features/jobs/job-service';

// Finalizing a 3D job downloads and stores the GLB inside this request.
export const maxDuration = 60;

export const GET = studentRoute(async ({ user, params }) => {
  const job = await prisma.processingJob.findFirst({
    where: { id: params.jobId, studentId: user.id },
  });
  if (!job) throw new HttpError(404, 'Job not found.');
  const current = await refreshJob(job);
  return NextResponse.json({ job: serializeJob(current) });
});
