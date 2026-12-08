'use client';

import { useMemo, useState } from 'react';
import { BookOpen, Search } from 'lucide-react';
import CourseCard from './CourseCard';
import EmptyState from '@/components/ui/EmptyState';
import styles from './CoursesBrowser.module.css';

const FILTER_OPTIONS = [
  { key: 'ALL', label: 'All Courses' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'NOT_STARTED', label: 'Not Started' },
  { key: 'COMPLETED', label: 'Completed' },
];

export default function CoursesBrowser({ courses }) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const filteredCourses = useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    return courses.filter((item) => {
      const matchesStatus =
        statusFilter === 'ALL' || item.progress.computedStatus === statusFilter;
      if (!matchesStatus) return false;
      if (!normalized) return true;
      return (
        item.course.title.toLowerCase().includes(normalized) ||
        item.course.description.toLowerCase().includes(normalized)
      );
    });
  }, [courses, searchQuery, statusFilter]);

  if (courses.length === 0) {
    return (
      <EmptyState
        icon={BookOpen}
        eyebrow="Curriculum"
        title="No Enrolled Courses Yet"
        description="You do not have any published courses assigned yet. Once enrolled by your department coordinator, your studio modules will appear here."
        actionLabel="Return to Dashboard"
        actionHref="/student/dashboard"
      />
    );
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.toolbar}>
        <div className={styles.searchWrap}>
          <Search
            size={17}
            strokeWidth={1.6}
            className={styles.searchIcon}
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search enrolled courses..."
            aria-label="Search enrolled courses"
            className={styles.searchInput}
          />
        </div>

        <div className={styles.filterGroup} role="group" aria-label="Filter courses by status">
          {FILTER_OPTIONS.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => setStatusFilter(option.key)}
              className={`${styles.filterBtn} ${
                statusFilter === option.key ? styles.filterBtnActive : ''
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {filteredCourses.length === 0 ? (
        <EmptyState
          icon={Search}
          eyebrow="Filter Results"
          title="No Matching Courses"
          description="Adjust your search query or status filter to view your enrolled courses."
        />
      ) : (
        <div className={styles.grid}>
          {filteredCourses.map((item) => (
            <CourseCard key={item.enrollmentId} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
