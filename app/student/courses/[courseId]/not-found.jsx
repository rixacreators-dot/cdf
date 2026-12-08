import { BookOpen } from 'lucide-react';
import EmptyState from '@/components/ui/EmptyState';

export default function CourseNotFound() {
  return (
    <div style={{ padding: '48px 24px', maxWidth: '640px', margin: '0 auto' }}>
      <EmptyState
        icon={BookOpen}
        eyebrow="Course Unavailable"
        title="Course Not Found"
        description="This course does not exist, is not published yet, or is not assigned to your studio account."
        actionLabel="Back to My Courses"
        actionHref="/student/courses"
      />
    </div>
  );
}
