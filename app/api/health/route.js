import { NextResponse } from 'next/server';
import { isDatabaseConfigured } from '@/lib/prisma';
import { isR2Configured } from '@/lib/storage';

export async function GET() {
  return NextResponse.json({
    status: 'ok',
    service: 'rixa-platform',
    databaseConfigured: isDatabaseConfigured(),
    r2Configured: isR2Configured(),
  });
}
