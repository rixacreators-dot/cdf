import { redirect } from 'next/navigation';
import LoginForm from '@/components/auth/LoginForm';
import { getTrustedSessionUser } from '@/features/authentication/guards';
import { getDashboardPathForRole } from '@/lib/auth.config';
import { isDatabaseConfigured } from '@/lib/prisma';

export const metadata = {
  title: 'Create Student Account — RIXA Studio',
  description: 'Register a CDF student account for RIXA Studio.',
};

export default async function SignupPage() {
  const user = await getTrustedSessionUser();
  if (user) {
    redirect(getDashboardPathForRole(user.role));
  }

  return (
    <LoginForm
      databaseConfigured={isDatabaseConfigured()}
      initialMode="signup"
    />
  );
}
