import { NextResponse } from 'next/server';
import { isDatabaseConfigured, prisma } from '@/lib/prisma';
import { isR2Configured } from '@/lib/storage';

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

  return NextResponse.json({
    status: 'ok',
    service: 'rixa-platform',
    databaseConfigured,
    databaseReachable,
    schemaReady,
    authSecretConfigured,
    r2Configured: isR2Configured(),
  });
}
