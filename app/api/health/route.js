import { NextResponse } from 'next/server';
import { isDatabaseConfigured, prisma } from '@/lib/prisma';
import { isR2Configured } from '@/lib/storage';
import { getStorageStatus } from '@/features/storage';
import { getAiStatus } from '@/features/ai/registry';

export async function GET() {
  const databaseConfigured = isDatabaseConfigured();
  const authSecretConfigured = Boolean(
    (process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || '').trim()
  );
  let databaseReachable = false;
  let schemaReady = false;

  if (databaseConfigured) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      databaseReachable = true;
      await prisma.user.count();
      schemaReady = true;
    } catch {
      // Do not expose internal DB diagnostics
    }
  }

  const storage = getStorageStatus();
  const ai = getAiStatus();

  return NextResponse.json({
    status: 'ok',
    service: 'rixa-platform',
    databaseConfigured,
    databaseReachable,
    schemaReady,
    authSecretConfigured,
    r2Configured: isR2Configured(),
    storageReady: storage.ready,
    storageProvider: storage.provider,
    ai2dReady: ai.twoD.ready,
    ai2dProvider: ai.twoD.provider,
    ai3dReady: ai.threeD.ready,
    ai3dProvider: ai.threeD.provider,
  });
}
