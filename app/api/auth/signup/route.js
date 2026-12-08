import { NextResponse } from 'next/server';
import { isDatabaseConfigured, prisma } from '@/lib/prisma';
import { hashPassword } from '@/features/authentication/password';
import { signupSchema } from '@/features/authentication/validation';
import {
  checkAuthRateLimit,
  clearAuthRateLimit,
  recordFailedAuthAttempt,
} from '@/features/authentication/rate-limit';

function extractClientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return request.headers.get('x-real-ip') || 'unknown';
}

export async function POST(request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        error:
          'PostgreSQL database connection is not configured. Configure DATABASE_URL to create an account.',
      },
      { status: 503 }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message || 'Invalid registration details.',
      },
      { status: 400 }
    );
  }

  const { name, email, password } = parsed.data;
  const ip = extractClientIp(request);

  const rateLimit = checkAuthRateLimit({ ip, email });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error:
          'Too many registration attempts. Please wait a few minutes before trying again.',
      },
      { status: 429 }
    );
  }

  try {
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing) {
      recordFailedAuthAttempt({ ip, email });
      return NextResponse.json(
        { error: 'An account with this email address already exists.' },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);

    // Public registration strictly creates STUDENT accounts only.
    // Staff and Admin accounts can only be provisioned by authorized administrators.
    const createdUser = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name,
          email,
          passwordHash,
          role: 'STUDENT',
          department: 'Costume Design and Fashion',
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
        },
      });

      await tx.activityLog.create({
        data: {
          userId: user.id,
          type: 'ACCOUNT_CREATED',
          message: 'Registered a RIXA Student Atelier account.',
        },
      });

      return user;
    });

    clearAuthRateLimit({ email });

    return NextResponse.json({ user: createdUser }, { status: 201 });
  } catch (error) {
    console.error('[RIXA Signup Error]', {
      code: error?.code,
      name: error?.name,
      message: error?.message,
    });

    if (error?.code === 'P2002') {
      return NextResponse.json(
        { error: 'An account with this email address already exists.' },
        { status: 409 }
      );
    }

    if (error?.code === 'P2021' || error?.code === 'P2022') {
      return NextResponse.json(
        {
          error:
            'Database schema is not initialized yet. Run database migrations (prisma migrate deploy) and redeploy.',
        },
        { status: 503 }
      );
    }

    if (
      error?.code === 'P1000' ||
      error?.code === 'P1001' ||
      error?.code === 'P1003' ||
      error?.code === 'P1017'
    ) {
      return NextResponse.json(
        {
          error:
            'Unable to connect to the PostgreSQL database. Verify your DATABASE_URL configuration.',
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { error: 'Unable to complete registration right now.' },
      { status: 500 }
    );
  }
}
