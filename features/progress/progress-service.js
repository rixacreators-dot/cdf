/**
 * Derive course completion percentage and status strictly from persisted
 * published sections and completed SectionProgress records.
 */
export function calculateCourseProgress(publishedSections, sectionProgressList) {
  const totalSections = publishedSections.length;
  if (totalSections === 0) {
    return {
      totalSections: 0,
      completedSections: 0,
      percentage: 0,
      computedStatus: 'NOT_STARTED',
    };
  }

  const publishedIds = new Set(publishedSections.map((section) => section.id));
  const completedIds = new Set(
    sectionProgressList
      .filter((entry) => entry.isCompleted && publishedIds.has(entry.sectionId))
      .map((entry) => entry.sectionId)
  );

  const completedSections = completedIds.size;
  const percentage = Math.round((completedSections / totalSections) * 100);

  let computedStatus = 'NOT_STARTED';
  if (completedSections > 0 && completedSections < totalSections) {
    computedStatus = 'IN_PROGRESS';
  } else if (completedSections === totalSections) {
    computedStatus = 'COMPLETED';
  }

  return {
    totalSections,
    completedSections,
    percentage,
    computedStatus,
  };
}
