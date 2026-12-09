import { requireRole } from '@/features/authentication/guards';
import StudioShell from '@/components/layout/StudioShell';
import ViewerTestClient from '@/components/designs/workspace/ViewerTestClient';

export const metadata = {
  title: '3D Viewer Test Fixture — RIXA Studio',
};

export default async function ViewerTestPage() {
  const user = await requireRole(['STUDENT']);
  return (
    <StudioShell
      user={user}
      pageTitle="3D Viewer Test"
      breadcrumbs={[
        { label: 'RIXA Studio', href: '/student/dashboard' },
        { label: 'My Designs', href: '/student/designs' },
        { label: 'Viewer Test Fixture' },
      ]}
    >
      <ViewerTestClient />
    </StudioShell>
  );
}
