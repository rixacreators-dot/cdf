import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getTrustedSessionUser } from '@/features/authentication/guards';
import { createPresignedDownloadUrl } from '@/features/storage/r2-service';
import { getStorageAdapter, isR2Configured, resolveStorageSelection } from '@/lib/storage';
import { prisma } from '@/lib/prisma';

const downloadRequestSchema = z.object({
  storageKey: z.string().trim().min(1).max(500),
});

export async function POST(request) {
  const user = await getTrustedSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const selection = resolveStorageSelection();
  if (!selection.provider && !isR2Configured()) {
    return NextResponse.json(
      { error: selection.reason || 'Cloud storage is not configured on this server.' },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = downloadRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid storage key.' }, { status: 400 });
  }

  const { storageKey } = parsed.data;

  // Authorize access: Staff/Admin can access studio assets; Students only their own private assets,
  // their issued certificates, or learning materials of courses they are enrolled in.
  if (user.role === 'STUDENT') {
    const ownsPrivatePrefix =
      storageKey.startsWith(`private/students/${user.id}/`) ||
      storageKey.startsWith(`private/users/${user.id}/`);

    if (!ownsPrivatePrefix) {
      const [certificateMatch, enrolledMaterialMatch] = await Promise.all([
        prisma.certificate.findFirst({
          where: { studentId: user.id, storageKey },
          select: { id: true },
        }),
        prisma.courseSection.findFirst({
          where: {
            learningMaterialKey: storageKey,
            status: 'PUBLISHED',
            course: {
              status: 'PUBLISHED',
              enrollments: {
                some: { studentId: user.id, status: { not: 'DROPPED' } },
              },
            },
          },
          select: { id: true },
        }),
      ]);

      if (!certificateMatch && !enrolledMaterialMatch) {
        return NextResponse.json({ error: 'Access denied.' }, { status: 403 });
      }
    }
  }

  try {
    if (selection.provider === 'r2' || (!selection.provider && isR2Configured())) {
      const result = await createPresignedDownloadUrl({ storageKey });
      return NextResponse.json(result);
    }
    const storage = getStorageAdapter();
    if (storage.supportsDirectReadUrls) {
      const downloadUrl = await storage.createReadUrl(storageKey, {
        downloadName: storageKey.split('/').pop() || 'rixa-file',
      });
      return NextResponse.json({ downloadUrl, expiresInSeconds: 300 });
    }
    return NextResponse.json(
      { error: 'Direct download URLs are unavailable for local development storage.' },
      { status: 400 }
    );
  } catch {
    return NextResponse.json(
      { error: 'Unable to generate download URL.' },
      { status: 500 }
    );
  }
}
