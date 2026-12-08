import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getTrustedSessionUser } from '@/features/authentication/guards';
import { isDatabaseConfigured, prisma } from '@/lib/prisma';

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
});

export async function PATCH(request) {
  const user = await getTrustedSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 503 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid profile data.' },
      { status: 400 }
    );
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { name: parsed.data.name },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      department: true,
    },
  });

  return NextResponse.json({ user: updated });
}
