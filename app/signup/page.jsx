import { redirect } from 'next/navigation';
import LoginForm from '@/components/auth/LoginForm';
import { getTrustedSessionUser } from '@/features/authentication/guards';
import { getDashboardPathForRole } from '@/lib/auth.config';
import { isDatabaseConfigured } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Create Student Account — RIXA Studio',
  description: 'Register a CDF student account for RIXA Studio.',
};

export default async function SignupPage() {
  const user = await getTrustedSessionUser();
  if (user) {
    redirect(getDashboardPathForRole(user.role));
  }

  const authSecretConfigured = Boolean(
    (process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || '').trim()
  );

  return (
    <LoginForm
      databaseConfigured={isDatabaseConfigured()}
      authSecretConfigured={authSecretConfigured}
      initialMode="signup"
    />
  );
}
