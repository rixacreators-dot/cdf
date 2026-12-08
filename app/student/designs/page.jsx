import { Layers } from 'lucide-react';
import { requireRole } from '@/features/authentication/guards';
import { getStudentDesigns } from '@/features/courses/course-service';
import { isR2Configured } from '@/lib/storage';
import StudioShell from '@/components/layout/StudioShell';
import EmptyState from '@/components/ui/EmptyState';
import { LazyGarmentViewportPlaceholder } from '@/components/studio-3d/GarmentViewportBoundary';
import styles from '@/components/studio-3d/StudioWorkspace.module.css';

export const metadata = {
  title: 'My Designs — RIXA Studio',
};

export default async function StudentDesignsPage() {
  const user = await requireRole(['STUDENT']);
  const [{ submissions }, r2Ready] = await Promise.all([
    getStudentDesigns(user.id),
    Promise.resolve(isR2Configured()),
  ]);

  return (
    <StudioShell
      user={user}
      pageTitle="My Designs"
      breadcrumbs={[
        { label: 'RIXA Studio', href: '/student/dashboard' },
        { label: 'My Designs' },
      ]}
    >
      <div className={styles.stack}>
        <section className={styles.introCard}>
          <div>
            <span className={styles.eyebrow}>2D &amp; 3D Garment Portfolio</span>
            <h1 className={styles.heading}>My Designs</h1>
            <p className={styles.copy}>
              Manage original fashion sketches, faculty design reviews, and
              upcoming 3D garment visualizations stored privately in RIXA.
            </p>
          </div>
          <span className={styles.storageBadge}>
            {r2Ready ? 'Private R2 Storage Active' : 'R2 Storage Pending Setup'}
          </span>
        </section>

        <LazyGarmentViewportPlaceholder />

        {submissions.length === 0 ? (
          <EmptyState
            icon={Layers}
            eyebrow="Studio Portfolio"
            title="No Design Submissions Yet"
            description="Your uploaded sketches, refined 2D patterns, and 3D garment models will appear here once submitted for course modules."
            actionLabel="Explore My Courses"
            actionHref="/student/courses"
          />
        ) : (
          <div className={styles.grid}>
            {submissions.map((item) => (
              <article key={item.id} className={styles.designCard}>
                <span className={styles.designStatus}>{item.status}</span>
                <h2 className={styles.designTitle}>{item.title}</h2>
                <p className={styles.designMeta}>
                  {item.course?.title || 'Independent Studio Study'}
                  {item.section ? ` • ${item.section.title}` : ''}
                </p>
                {item.reviewFeedback ? (
                  <p className={styles.copy}>{item.reviewFeedback}</p>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </div>
    </StudioShell>
  );
}
