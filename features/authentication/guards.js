import { redirect } from 'next/navigation';
import { auth } from '@/lib/auth';
import { getDashboardPathForRole } from '@/lib/auth.config';
import { isDatabaseConfigured, prisma } from '@/lib/prisma';

/**
 * Always resolves the authenticated user and role directly from PostgreSQL
 * rather than trusting client state or stale token claims alone.
 */
export async function getTrustedSessionUser() {
  const session = await auth();
  if (!session?.user?.id || !isDatabaseConfigured()) {
    return null;
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        profileImage: true,
        department: true,
        createdAt: true,
      },
    });
    return user;
  } catch {
    return null;
  }
}

/**
 * Server-side role authorization guard for App Router pages.
 */
export async function requireRole(allowedRoles) {
  const user = await getTrustedSessionUser();
  if (!user) {
    redirect('/login');
  }

  if (!allowedRoles.includes(user.role)) {
    redirect(getDashboardPathForRole(user.role));
  }

  return user;
}
