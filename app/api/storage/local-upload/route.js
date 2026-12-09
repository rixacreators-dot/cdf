import { NextResponse } from 'next/server';
import { getTrustedSessionUser } from '@/features/authentication/guards';
import { getStorageAdapter } from '@/features/storage';
import { verifyUploadToken } from '@/features/storage/upload-tokens';

/**
 * Receives upload bytes for LocalDevStorageAdapter only. Never active on
 * Vercel or when R2 is the selected provider.
 */
export async function PUT(request) {
  const user = await getTrustedSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
  const token = verifyUploadToken(new URL(request.url).searchParams.get('token'));
  if (!token || token.userId !== user.id || token.provider !== 'local') {
    return NextResponse.json({ error: 'Upload session is invalid or expired.' }, { status: 403 });
  }

  let storage;
  try {
    storage = getStorageAdapter();
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 503 });
  }
  if (storage.provider !== 'local') {
    return NextResponse.json({ error: 'Local uploads are disabled.' }, { status: 403 });
  }

  const declared = Number(request.headers.get('content-length'));
  if (declared && declared !== token.size) {
    return NextResponse.json({ error: 'Upload size does not match.' }, { status: 400 });
  }
  if (await storage.headObject(token.key)) {
    return NextResponse.json({ error: 'This upload was already received.' }, { status: 409 });
  }
  const buffer = Buffer.from(await request.arrayBuffer());
  if (buffer.length !== token.size) {
    return NextResponse.json({ error: 'Upload size does not match.' }, { status: 400 });
  }
  await storage.putObject(token.key, buffer, { contentType: token.contentType });
  return NextResponse.json({ ok: true });
}
