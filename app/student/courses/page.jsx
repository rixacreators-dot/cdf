import { requireRole } from '@/features/authentication/guards';
import { getStudentCourses } from '@/features/courses/course-service';
import StudioShell from '@/components/layout/StudioShell';
import CoursesBrowser from '@/components/courses/CoursesBrowser';

export const metadata = {
  title: 'My Courses — RIXA Studio',
};

export default async function StudentCoursesPage() {
  const user = await requireRole(['STUDENT']);
  const { courses } = await getStudentCourses(user.id);

  return (
    <StudioShell
      user={user}
      pageTitle="My Courses"
      breadcrumbs={[
        { label: 'RIXA Studio', href: '/student/dashboard' },
        { label: 'My Courses' },
      ]}
    >
      <CoursesBrowser courses={courses} />
    </StudioShell>
  );
}
