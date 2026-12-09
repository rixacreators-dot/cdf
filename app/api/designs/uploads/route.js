import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson, studentRoute } from '@/features/designs/api';
import { HttpError } from '@/features/designs/design-service';
import { UPLOAD_PURPOSES } from '@/features/designs/upload-purposes';
import { getStorageAdapter } from '@/features/storage';
import { buildStudentObjectKey, sanitizeDisplayFileName } from '@/features/storage/object-keys';
import { signUploadToken } from '@/features/storage/upload-tokens';

const schema = z.object({
  purpose: z.enum(Object.keys(UPLOAD_PURPOSES)),
  fileName: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(1).max(100),
  size: z.number().int().positive(),
});

/**
 * Step 1 of every upload: validates the declared file and returns a signed
 * upload token plus where to send the bytes (local API route in development,
 * presigned R2 URL in production).
 */
export const POST = studentRoute(async ({ request, user }) => {
  const body = schema.parse(await readJson(request));
  const purpose = UPLOAD_PURPOSES[body.purpose];
  if (!purpose.mimeTypes.includes(body.contentType)) {
    throw new HttpError(400, `Unsupported file type. Allowed: ${purpose.mimeTypes.join(', ')}.`);
  }
  if (body.size > purpose.maxBytes) {
    throw new HttpError(400, `File is too large. Maximum size is ${Math.round(purpose.maxBytes / 1048576)} MB.`);
  }

  const storage = getStorageAdapter();
  const key = buildStudentObjectKey({
    userId: user.id,
    folder: purpose.folder,
    mimeType: body.contentType,
  });
  const uploadToken = signUploadToken({
    key,
    userId: user.id,
    purpose: body.purpose,
    contentType: body.contentType,
    size: body.size,
    provider: storage.provider,
    fileName: sanitizeDisplayFileName(body.fileName),
  });
  const upload = await storage.createUploadTarget({
    key,
    contentType: body.contentType,
    size: body.size,
    uploadToken,
  });
  return NextResponse.json({ uploadToken, upload });
});
