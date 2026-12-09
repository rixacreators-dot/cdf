import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { readJson, studentRoute } from '@/features/designs/api';
import {
  deleteDesignCompletely,
  getDesignWorkspace,
  HttpError,
  requireOwnedDesign,
} from '@/features/designs/design-service';

export const GET = studentRoute(async ({ user, params }) => {
  const design = await getDesignWorkspace(user.id, params.designId);
  if (!design) throw new HttpError(404, 'Design not found.');
  return NextResponse.json({ design });
});

const patchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  trainingConsent: z.boolean().optional(),
});

export const PATCH = studentRoute(async ({ request, user, params }) => {
  const body = patchSchema.parse(await readJson(request));
  await requireOwnedDesign(user.id, params.designId);
  const data = {};
  if (body.name !== undefined) data.name = body.name;
  if (body.description !== undefined) data.description = body.description || null;
  if (body.trainingConsent !== undefined) {
    data.trainingConsent = body.trainingConsent;
    data.trainingConsentAt = body.trainingConsent ? new Date() : null;
  }
  await prisma.design.update({ where: { id: params.designId }, data });
  return NextResponse.json({ design: await getDesignWorkspace(user.id, params.designId) });
});

export const DELETE = studentRoute(async ({ user, params }) => {
  const removedObjects = await deleteDesignCompletely(user.id, params.designId);
  return NextResponse.json({ ok: true, removedObjects });
});
