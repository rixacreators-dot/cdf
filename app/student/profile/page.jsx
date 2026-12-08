import { requireRole } from '@/features/authentication/guards';
import StudioShell from '@/components/layout/StudioShell';
import ProfileForm from '@/components/dashboard/ProfileForm';

export const metadata = {
  title: 'My Profile — RIXA Studio',
};

export default async function StudentProfilePage() {
  const user = await requireRole(['STUDENT']);

  return (
    <StudioShell
      user={user}
      pageTitle="My Profile"
      breadcrumbs={[
        { label: 'RIXA Studio', href: '/student/dashboard' },
        { label: 'My Profile' },
      ]}
    >
      <ProfileForm user={user} />
    </StudioShell>
  );
}
