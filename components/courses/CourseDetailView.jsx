'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Download,
  FileText,
  Layers,
  UploadCloud,
} from 'lucide-react';
import EmptyState from '@/components/ui/EmptyState';
import styles from './CourseDetailView.module.css';

const STATUS_DISPLAY = {
  NOT_STARTED: 'Not Started',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
};

export default function CourseDetailView({ initialDetail }) {
  const [sections, setSections] = useState(initialDetail.sections);
  const [progress, setProgress] = useState(initialDetail.progress);
  const [updatingId, setUpdatingId] = useState(null);
  const [downloadingId, setDownloadingId] = useState(null);
  const [feedbackError, setFeedbackError] = useState('');

  const { course } = initialDetail;

  const nextSection =
    sections.find((section) => !section.isCompleted) || sections[0] || null;

  function scrollToNextSection() {
    if (!nextSection) return;
    const el = document.getElementById(`section-${nextSection.id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  async function handleToggleSection(section) {
    setFeedbackError('');
    setUpdatingId(section.id);

    const targetCompleted = !section.isCompleted;

    try {
      const res = await fetch(
        `/api/student/courses/${course.id}/sections/${section.id}/progress`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isCompleted: targetCompleted }),
        }
      );

      const payload = await res.json();
      if (!res.ok) {
        setFeedbackError(payload.error || 'Could not update section progress.');
        setUpdatingId(null);
        return;
      }

      setSections((prev) =>
        prev.map((item) =>
          item.id === section.id
            ? {
                ...item,
                isCompleted: targetCompleted,
                completedAt: targetCompleted ? new Date().toISOString() : null,
              }
            : item
        )
      );
      setProgress(payload.progress);
    } catch {
      setFeedbackError('Network error while saving progress.');
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleDownloadMaterial(section) {
    if (!section.learningMaterialKey) return;
    setFeedbackError('');
    setDownloadingId(section.id);

    try {
      const res = await fetch('/api/storage/presign-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storageKey: section.learningMaterialKey }),
      });

      const payload = await res.json();
      if (!res.ok || !payload.downloadUrl) {
        setFeedbackError(
          payload.error || 'Unable to retrieve learning material at this time.'
        );
        setDownloadingId(null);
        return;
      }

      window.open(payload.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch {
      setFeedbackError('Unable to download learning material.');
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.topNav}>
        <Link href="/student/courses" className={styles.backLink}>
          <ArrowLeft size={16} strokeWidth={1.7} aria-hidden="true" />
          <span>Back to My Courses</span>
        </Link>
      </div>

      {/* Editorial Course Hero Card */}
      <section className={styles.heroCard} aria-label="Course overview">
        <div className={styles.coverPane}>
          {course.thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={course.thumbnail}
              alt={course.title}
              className={styles.coverImage}
            />
          ) : (
            <div className={styles.coverFallback} aria-hidden="true">
              <BookOpen size={36} strokeWidth={1.2} />
              <span>RIXA STUDIO CURRICULUM</span>
            </div>
          )}
        </div>

        <div className={styles.heroBody}>
          <div className={styles.badgeRow}>
            <span className={styles.statusChip}>
              {STATUS_DISPLAY[progress.computedStatus] || 'Active'}
            </span>
            <span className={styles.sectionCount}>
              {progress.totalSections}{' '}
              {progress.totalSections === 1 ? 'Section' : 'Sections'}
            </span>
          </div>

          <h1 className={styles.courseTitle}>{course.title}</h1>
          <p className={styles.courseDescription}>{course.description}</p>

          <div className={styles.progressPanel}>
            <div className={styles.progressMeta}>
              <span>Course Completion</span>
              <strong>
                {progress.percentage}% ({progress.completedSections}/
                {progress.totalSections})
              </strong>
            </div>
            <div
              className={styles.progressTrack}
              role="progressbar"
              aria-valuenow={progress.percentage}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={styles.progressFill}
                style={{ width: `${progress.percentage}%` }}
              />
            </div>
          </div>

          <div className={styles.heroActions}>
            {nextSection ? (
              <button
                type="button"
                onClick={scrollToNextSection}
                className={styles.continueBtn}
              >
                <span>
                  {progress.computedStatus === 'COMPLETED'
                    ? 'Review Sections'
                    : 'Continue Learning'}
                </span>
                <ArrowRight size={16} strokeWidth={1.7} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {feedbackError ? (
        <div className={styles.errorBanner} role="alert">
          {feedbackError}
        </div>
      ) : null}

      {/* Dynamic Course Sections */}
      <section className={styles.sectionsBlock} aria-label="Course Sections">
        <div className={styles.sectionsHeader}>
          <div>
            <span className={styles.eyebrow}>Dynamic Curriculum</span>
            <h2 className={styles.sectionsTitle}>Course Content &amp; Sections</h2>
          </div>
        </div>

        {sections.length === 0 ? (
          <EmptyState
            icon={Layers}
            eyebrow="Curriculum Pending"
            title="No Published Sections Yet"
            description="Course modules and studio assignments will appear here once published by your faculty instructor."
          />
        ) : (
          <ol className={styles.sectionList}>
            {sections.map((section, index) => (
              <li
                key={section.id}
                id={`section-${section.id}`}
                className={`${styles.sectionCard} ${
                  section.isCompleted ? styles.sectionCompleted : ''
                }`}
              >
                <div className={styles.orderBadge}>
                  {String(index + 1).padStart(2, '0')}
                </div>

                <div className={styles.sectionMain}>
                  <div className={styles.sectionTitleRow}>
                    <h3 className={styles.sectionTitle}>{section.title}</h3>
                    <span
                      className={`${styles.completionTag} ${
                        section.isCompleted ? styles.tagDone : styles.tagPending
                      }`}
                    >
                      {section.isCompleted ? 'Completed' : 'Pending'}
                    </span>
                  </div>

                  {section.description ? (
                    <p className={styles.sectionDescription}>
                      {section.description}
                    </p>
                  ) : null}

                  <div className={styles.sectionExtras}>
                    {section.learningMaterialKey ? (
                      <button
                        type="button"
                        onClick={() => handleDownloadMaterial(section)}
                        disabled={downloadingId === section.id}
                        className={styles.materialBtn}
                      >
                        <FileText size={14} strokeWidth={1.7} aria-hidden="true" />
                        <span>
                          {downloadingId === section.id
                            ? 'Preparing Material...'
                            : section.learningMaterialLabel ||
                              'Download Studio Material'}
                        </span>
                        <Download size={13} strokeWidth={1.7} aria-hidden="true" />
                      </button>
                    ) : null}

                    {section.requiresSubmission ? (
                      <Link
                        href="/student/designs"
                        className={styles.submissionTag}
                      >
                        <UploadCloud size={14} strokeWidth={1.7} aria-hidden="true" />
                        <span>Design Submission Required</span>
                      </Link>
                    ) : null}
                  </div>
                </div>

                <div className={styles.sectionActionCol}>
                  <button
                    type="button"
                    onClick={() => handleToggleSection(section)}
                    disabled={updatingId === section.id}
                    className={`${styles.toggleCompleteBtn} ${
                      section.isCompleted ? styles.btnDone : ''
                    }`}
                  >
                    {section.isCompleted ? (
                      <CheckCircle2 size={17} strokeWidth={1.8} aria-hidden="true" />
                    ) : (
                      <Circle size={17} strokeWidth={1.7} aria-hidden="true" />
                    )}
                    <span>
                      {updatingId === section.id
                        ? 'Saving...'
                        : section.isCompleted
                        ? 'Completed'
                        : 'Mark Complete'}
                    </span>
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
