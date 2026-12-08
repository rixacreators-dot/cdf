import Link from 'next/link';
import { ArrowRight, BookOpen } from 'lucide-react';
import styles from './CourseCard.module.css';

const STATUS_LABELS = {
  NOT_STARTED: { label: 'Not Started', tone: 'neutral' },
  IN_PROGRESS: { label: 'In Progress', tone: 'gold' },
  COMPLETED: { label: 'Completed', tone: 'success' },
};

export default function CourseCard({ item }) {
  const { course, progress } = item;
  const statusMeta =
    STATUS_LABELS[progress.computedStatus] || STATUS_LABELS.NOT_STARTED;

  return (
    <article className={styles.card}>
      <Link href={`/student/courses/${course.id}`} className={styles.thumbLink}>
        {course.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={course.thumbnail}
            alt={course.title}
            className={styles.thumbnail}
          />
        ) : (
          <div className={styles.thumbnailFallback} aria-hidden="true">
            <BookOpen size={28} strokeWidth={1.3} />
            <span>RIXA ATELIER</span>
          </div>
        )}
        <span className={`${styles.statusBadge} ${styles[statusMeta.tone]}`}>
          {statusMeta.label}
        </span>
      </Link>

      <div className={styles.body}>
        <Link href={`/student/courses/${course.id}`} className={styles.titleLink}>
          <h3 className={styles.title}>{course.title}</h3>
        </Link>
        <p className={styles.description}>{course.description}</p>

        <div className={styles.progressSection}>
          <div className={styles.progressHeader}>
            <span className={styles.progressLabel}>
              {progress.totalSections > 0
                ? `${progress.completedSections} of ${progress.totalSections} sections`
                : 'Curriculum pending'}
            </span>
            <span className={styles.progressPercent}>{progress.percentage}%</span>
          </div>
          <div
            className={styles.progressTrack}
            role="progressbar"
            aria-valuenow={progress.percentage}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${course.title} completion`}
          >
            <div
              className={styles.progressFill}
              style={{ width: `${progress.percentage}%` }}
            />
          </div>
        </div>

        <div className={styles.footer}>
          <Link
            href={`/student/courses/${course.id}`}
            className={styles.continueBtn}
          >
            <span>
              {progress.computedStatus === 'COMPLETED'
                ? 'Review Course'
                : 'Continue Learning'}
            </span>
            <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
