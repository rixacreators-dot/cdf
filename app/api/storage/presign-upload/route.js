import { NextResponse } from 'next/server';
import { getTrustedSessionUser } from '@/features/authentication/guards';
import { presignUploadSchema } from '@/features/authentication/validation';
import { createPresignedUploadUrl } from '@/features/storage/r2-service';
import { getStorageAdapter, isR2Configured, resolveStorageSelection } from '@/lib/storage';
import { buildStudentObjectKey, sanitizeDisplayFileName } from '@/features/storage/object-keys';
import { prisma } from '@/lib/prisma';

export async function POST(request) {
  const user = await getTrustedSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const selection = resolveStorageSelection();
  if (!selection.provider) {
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

  const parsed = presignUploadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid upload request.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { filename, contentType, sizeBytes, assetKind, submissionId } = parsed.data;

  if (
    (assetKind === 'COURSE_MEDIA' || assetKind === 'CERTIFICATE_PDF') &&
    user.role === 'STUDENT'
  ) {
    return NextResponse.json(
      { error: 'Only authorized staff or administrators can upload this asset type.' },
      { status: 403 }
    );
  }

  if (submissionId) {
    const submission = await prisma.designSubmission.findUnique({
      where: { id: submissionId },
      select: { studentId: true },
    });

    if (!submission || (submission.studentId !== user.id && user.role === 'STUDENT')) {
      return NextResponse.json(
        { error: 'Design submission not found or access denied.' },
        { status: 403 }
      );
    }
  }

  try {
    if (selection.provider === 'r2' && isR2Configured()) {
      const presigned = await createPresignedUploadUrl({
        userId: user.id,
        assetKind,
        filename,
        contentType,
        sizeBytes,
        submissionId,
      });
      return NextResponse.json(presigned);
    }

    const storage = getStorageAdapter();
    const folder = submissionId ? `submissions/${submissionId}` : assetKind.toLowerCase();
    const key = buildStudentObjectKey({ userId: user.id, folder, mimeType: contentType });
    const safeName = sanitizeDisplayFileName(filename);
    const target = await storage.createUploadTarget({
      key,
      contentType,
      size: sizeBytes,
      uploadToken: '',
    });

    return NextResponse.json({
      uploadUrl: target.url,
      method: target.method,
      headers: target.headers,
      formFields: target.formFields || null,
      storageKey: key,
      storageProvider: storage.provider,
      fileName: safeName,
      expiresInSeconds: 300,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error.message || 'Failed to prepare upload.' },
      { status: 400 }
    );
  }
}
