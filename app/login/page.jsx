import { redirect } from 'next/navigation';
import LoginForm from '@/components/auth/LoginForm';
import { getTrustedSessionUser } from '@/features/authentication/guards';
import { getDashboardPathForRole } from '@/lib/auth.config';
import { isDatabaseConfigured } from '@/lib/prisma';

export const metadata = {
  title: 'Sign In — RIXA Studio',
  description: 'Sign in to the RIXA fashion design learning and 3D studio.',
};

export default async function LoginPage() {
  const user = await getTrustedSessionUser();
  if (user) {
    redirect(getDashboardPathForRole(user.role));
  }

  return <LoginForm databaseConfigured={isDatabaseConfigured()} />;
}
