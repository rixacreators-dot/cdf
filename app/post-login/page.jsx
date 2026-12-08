import { redirect } from 'next/navigation';
import { getTrustedSessionUser } from '@/features/authentication/guards';
import { getDashboardPathForRole } from '@/lib/auth.config';

export default async function PostLoginPage() {
  const user = await getTrustedSessionUser();
  if (!user) {
    redirect('/login');
  }

  redirect(getDashboardPathForRole(user.role));
}
