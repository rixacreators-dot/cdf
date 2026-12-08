import { requireRole } from '@/features/authentication/guards';
import { getStudentDashboardData } from '@/features/courses/course-service';
import StudioShell from '@/components/layout/StudioShell';
import DashboardOverview from '@/components/dashboard/DashboardOverview';

export const metadata = {
  title: 'Student Dashboard — RIXA Studio',
};

export default async function StudentDashboardPage() {
  const user = await requireRole(['STUDENT']);
  const data = await getStudentDashboardData(user.id);

  return (
    <StudioShell
      user={user}
      pageTitle="Dashboard"
      breadcrumbs={[{ label: 'RIXA Studio' }, { label: 'Dashboard' }]}
      notifications={data.recentActivities}
    >
      <DashboardOverview user={user} data={data} />
    </StudioShell>
  );
}
