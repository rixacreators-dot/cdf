import { Award } from 'lucide-react';
import { requireRole } from '@/features/authentication/guards';
import { getStudentCertificates } from '@/features/courses/course-service';
import StudioShell from '@/components/layout/StudioShell';
import EmptyState from '@/components/ui/EmptyState';
import CertificateDownloadButton from '@/components/dashboard/CertificateDownloadButton';
import styles from '@/components/studio-3d/StudioWorkspace.module.css';

export const metadata = {
  title: 'Certificates — RIXA Studio',
};

function formatDate(value) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value));
}

export default async function StudentCertificatesPage() {
  const user = await requireRole(['STUDENT']);
  const { certificates } = await getStudentCertificates(user.id);

  return (
    <StudioShell
      user={user}
      pageTitle="Certificates"
      breadcrumbs={[
        { label: 'RIXA Studio', href: '/student/dashboard' },
        { label: 'Certificates' },
      ]}
    >
      <div className={styles.stack}>
        <section className={styles.introCard}>
          <div>
            <span className={styles.eyebrow}>Verified Credentials</span>
            <h1 className={styles.heading}>Certificates</h1>
            <p className={styles.copy}>
              Official completion credentials issued upon finishing published
              course modules and studio requirements.
            </p>
          </div>
        </section>

        {certificates.length === 0 ? (
          <EmptyState
            icon={Award}
            eyebrow="Credentials"
            title="No Certificates Issued Yet"
            description="Complete all published sections of an enrolled course to earn your RIXA completion certificate."
            actionLabel="View My Courses"
            actionHref="/student/courses"
          />
        ) : (
          <div className={styles.grid}>
            {certificates.map((cert) => (
              <article key={cert.id} className={styles.designCard}>
                <span className={styles.designStatus}>
                  #{cert.certificateNumber}
                </span>
                <h2 className={styles.designTitle}>{cert.course.title}</h2>
                <p className={styles.designMeta}>
                  Issued on {formatDate(cert.issuedAt)}
                </p>
                <div style={{ marginTop: '8px' }}>
                  <CertificateDownloadButton storageKey={cert.storageKey} />
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </StudioShell>
  );
}
