import { requireRole } from '@/features/authentication/guards';
import { getStudentDesigns } from '@/features/courses/course-service';
import { listStudentDesignCards } from '@/features/designs/design-service';
import { getStorageStatus } from '@/features/storage';
import { getAiStatus } from '@/features/ai/registry';
import StudioShell from '@/components/layout/StudioShell';
import DesignsPortfolio from '@/components/designs/DesignsPortfolio';
import styles from '@/components/studio-3d/StudioWorkspace.module.css';

export const metadata = {
  title: 'My Designs — RIXA Studio',
};

export default async function StudentDesignsPage() {
  const user = await requireRole(['STUDENT']);
  const [designs, { submissions }] = await Promise.all([
    listStudentDesignCards(user.id),
    getStudentDesigns(user.id),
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
      <DesignsPortfolio designs={designs} storage={getStorageStatus()} ai={getAiStatus()} />

      {submissions.length > 0 ? (
        <section style={{ marginTop: 32 }} aria-labelledby="course-submissions">
          <span className={styles.eyebrow}>Course Modules</span>
          <h2 id="course-submissions" className={styles.heading} style={{ marginBottom: 16 }}>
            Course Submissions &amp; Faculty Reviews
          </h2>
          <div className={styles.grid}>
            {submissions.map((item) => (
              <article key={item.id} className={styles.designCard}>
                <span className={styles.designStatus}>{item.status}</span>
                <h3 className={styles.designTitle}>{item.title}</h3>
                <p className={styles.designMeta}>
                  {item.course?.title || 'Independent Studio Study'}
                  {item.section ? ` • ${item.section.title}` : ''}
                </p>
                {item.reviewFeedback ? <p className={styles.copy}>{item.reviewFeedback}</p> : null}
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </StudioShell>
  );
}
