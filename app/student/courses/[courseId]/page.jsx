import { notFound } from 'next/navigation';
import { requireRole } from '@/features/authentication/guards';
import { getStudentCourseDetail } from '@/features/courses/course-service';
import StudioShell from '@/components/layout/StudioShell';
import CourseDetailView from '@/components/courses/CourseDetailView';

export async function generateMetadata({ params }) {
  const { courseId } = await params;
  return {
    title: `Course Details (${courseId.slice(0, 6)}) — RIXA Studio`,
  };
}

export default async function StudentCourseDetailPage({ params }) {
  const user = await requireRole(['STUDENT']);
  const { courseId } = await params;

  const detail = await getStudentCourseDetail(user.id, courseId);
  if (!detail) {
    notFound();
  }

  return (
    <StudioShell
      user={user}
      pageTitle={detail.course.title}
      breadcrumbs={[
        { label: 'RIXA Studio', href: '/student/dashboard' },
        { label: 'My Courses', href: '/student/courses' },
        { label: detail.course.title },
      ]}
    >
      <CourseDetailView initialDetail={detail} />
    </StudioShell>
  );
}
