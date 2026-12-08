import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Layers,
} from 'lucide-react';
import CourseCard from '@/components/courses/CourseCard';
import EmptyState from '@/components/ui/EmptyState';
import CertificateDownloadButton from './CertificateDownloadButton';
import styles from './DashboardOverview.module.css';

function formatDate(dateValue) {
  if (!dateValue) return '';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(dateValue));
}

export default function DashboardOverview({ user, data }) {
  const { metrics, courses, recentActivities, certificates } = data;

  const summaryCards = [
    {
      label: 'Enrolled Courses',
      value: metrics.enrolledCourses,
      icon: BookOpen,
      accent: 'ivory',
    },
    {
      label: 'Courses In Progress',
      value: metrics.coursesInProgress,
      icon: Layers,
      accent: 'gold',
    },
    {
      label: 'Completed Courses',
      value: metrics.completedCourses,
      icon: CheckCircle2,
      accent: 'success',
    },
    {
      label: 'Pending Reviews',
      value: metrics.pendingReviews,
      icon: Clock,
      accent: 'espresso',
    },
  ];

  return (
    <div className={styles.wrapper}>
      {/* Welcome Banner */}
      <section className={styles.welcomeBanner} aria-label="Welcome overview">
        <div className={styles.welcomeContent}>
          <span className={styles.welcomeEyebrow}>
            RIXA Digital Design Atelier
          </span>
          <h1 className={styles.welcomeHeading}>
            Welcome Back, {user.name}
          </h1>
          <p className={styles.welcomeDescription}>
            Your creative journey continues. Explore your courses and bring your
            designs to life.
          </p>
        </div>

        <div className={styles.welcomeActions}>
          <Link href="/student/courses" className={styles.welcomePrimaryBtn}>
            <span>Browse My Courses</span>
            <ArrowRight size={16} strokeWidth={1.7} aria-hidden="true" />
          </Link>
        </div>
      </section>

      {/* Progress Overview Metrics */}
      <section className={styles.metricsGrid} aria-label="Progress overview">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className={styles.metricCard}>
              <div className={styles.metricTop}>
                <span className={styles.metricLabel}>{card.label}</span>
                <span
                  className={`${styles.metricIcon} ${styles[`accent_${card.accent}`]}`}
                  aria-hidden="true"
                >
                  <Icon size={18} strokeWidth={1.6} />
                </span>
              </div>
              <div className={styles.metricValue}>{card.value}</div>
            </div>
          );
        })}
      </section>

      {/* My Courses Section */}
      <section className={styles.sectionBlock} aria-label="My Courses">
        <div className={styles.sectionHeader}>
          <div>
            <span className={styles.sectionEyebrow}>Curriculum</span>
            <h2 className={styles.sectionTitle}>My Courses</h2>
          </div>
          {courses.length > 0 ? (
            <Link href="/student/courses" className={styles.sectionLink}>
              <span>View all courses</span>
              <ArrowRight size={15} strokeWidth={1.7} aria-hidden="true" />
            </Link>
          ) : null}
        </div>

        {courses.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            eyebrow="Atelier Enrollment"
            title="No Enrolled Courses Yet"
            description="Your studio curriculum will appear here once your Costume Design and Fashion courses are assigned to your account."
          />
        ) : (
          <div className={styles.coursesGrid}>
            {courses.slice(0, 6).map((item) => (
              <CourseCard key={item.enrollmentId} item={item} />
            ))}
          </div>
        )}
      </section>

      {/* Lower Two-Column Grid: Recent Activity & Certificates */}
      <div className={styles.lowerGrid}>
        {/* Recent Activity */}
        <section className={styles.panelCard} aria-label="Recent Activity">
          <div className={styles.panelHeader}>
            <div>
              <span className={styles.sectionEyebrow}>Studio Timeline</span>
              <h2 className={styles.panelTitle}>Recent Activity</h2>
            </div>
            <Activity size={18} strokeWidth={1.6} className={styles.panelIcon} aria-hidden="true" />
          </div>

          {recentActivities.length === 0 ? (
            <div className={styles.panelEmpty}>
              <p>
                No course or design activity recorded yet. Progress updates and
                submission reviews will appear here as you work.
              </p>
            </div>
          ) : (
            <ul className={styles.activityList}>
              {recentActivities.map((item) => (
                <li key={item.id} className={styles.activityItem}>
                  <span className={styles.activityDot} aria-hidden="true" />
                  <div className={styles.activityBody}>
                    <p className={styles.activityMsg}>{item.message}</p>
                    <span className={styles.activityMeta}>
                      {formatDate(item.createdAt)}
                      {item.course ? ` • ${item.course.title}` : ''}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Certificates */}
        <section className={styles.panelCard} aria-label="Certificates">
          <div className={styles.panelHeader}>
            <div>
              <span className={styles.sectionEyebrow}>Credentials</span>
              <h2 className={styles.panelTitle}>Certificates</h2>
            </div>
            <Award size={18} strokeWidth={1.6} className={styles.panelIcon} aria-hidden="true" />
          </div>

          {certificates.length === 0 ? (
            <div className={styles.panelEmpty}>
              <p>
                Certificates are awarded upon completing all published sections
                of an enrolled RIXA course.
              </p>
            </div>
          ) : (
            <ul className={styles.certList}>
              {certificates.map((cert) => (
                <li key={cert.id} className={styles.certItem}>
                  <div>
                    <h3 className={styles.certTitle}>{cert.course.title}</h3>
                    <p className={styles.certMeta}>
                      Credential #{cert.certificateNumber} • Issued{' '}
                      {formatDate(cert.issuedAt)}
                    </p>
                  </div>
                  <CertificateDownloadButton storageKey={cert.storageKey} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
