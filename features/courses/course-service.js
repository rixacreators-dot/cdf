import { isDatabaseConfigured, prisma } from '@/lib/prisma';
import { calculateCourseProgress } from '@/features/progress/progress-service';

function mapCourseCard(enrollment) {
  const publishedSections = enrollment.course.sections || [];
  const progress = calculateCourseProgress(
    publishedSections,
    enrollment.sectionProgress || []
  );

  const nextSection = publishedSections.find(
    (section) =>
      !enrollment.sectionProgress.some(
        (sp) => sp.sectionId === section.id && sp.isCompleted
      )
  );

  return {
    enrollmentId: enrollment.id,
    enrolledAt: enrollment.enrolledAt,
    enrollmentStatus: enrollment.status,
    course: {
      id: enrollment.course.id,
      title: enrollment.course.title,
      description: enrollment.course.description,
      thumbnail: enrollment.course.thumbnail,
      status: enrollment.course.status,
    },
    progress,
    nextSectionId: nextSection?.id || publishedSections[0]?.id || null,
  };
}

export async function getStudentDashboardData(studentId) {
  if (!isDatabaseConfigured()) {
    return {
      databaseReady: false,
      metrics: {
        enrolledCourses: 0,
        coursesInProgress: 0,
        completedCourses: 0,
        pendingReviews: 0,
      },
      courses: [],
      recentActivities: [],
      certificates: [],
    };
  }

  const [enrollments, pendingReviewsCount, recentActivities, certificates] =
    await Promise.all([
      prisma.enrollment.findMany({
        where: {
          studentId,
          status: { not: 'DROPPED' },
          course: { status: 'PUBLISHED' },
        },
        include: {
          course: {
            include: {
              sections: {
                where: { status: 'PUBLISHED' },
                orderBy: { sortOrder: 'asc' },
                select: { id: true, sortOrder: true },
              },
            },
          },
          sectionProgress: {
            select: { sectionId: true, isCompleted: true },
          },
        },
        orderBy: { enrolledAt: 'desc' },
      }),
      prisma.designSubmission.count({
        where: {
          studentId,
          status: { in: ['SUBMITTED', 'IN_REVIEW'] },
        },
      }),
      prisma.activityLog.findMany({
        where: { userId: studentId },
        include: {
          course: {
            select: { id: true, title: true },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      prisma.certificate.findMany({
        where: { studentId },
        include: {
          course: {
            select: { id: true, title: true },
          },
        },
        orderBy: { issuedAt: 'desc' },
      }),
    ]);

  const courses = enrollments.map(mapCourseCard);

  const completedCourses = courses.filter(
    (item) =>
      item.enrollmentStatus === 'COMPLETED' ||
      item.progress.computedStatus === 'COMPLETED'
  ).length;

  const coursesInProgress = courses.filter(
    (item) =>
      item.enrollmentStatus !== 'COMPLETED' &&
      item.progress.computedStatus === 'IN_PROGRESS'
  ).length;

  return {
    databaseReady: true,
    metrics: {
      enrolledCourses: courses.length,
      coursesInProgress,
      completedCourses,
      pendingReviews: pendingReviewsCount,
    },
    courses,
    recentActivities,
    certificates,
  };
}

export async function getStudentCourses(studentId, { search = '', status = 'ALL' } = {}) {
  if (!isDatabaseConfigured()) {
    return { databaseReady: false, courses: [] };
  }

  const enrollments = await prisma.enrollment.findMany({
    where: {
      studentId,
      status: { not: 'DROPPED' },
      course: {
        status: 'PUBLISHED',
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { description: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
    },
    include: {
      course: {
        include: {
          sections: {
            where: { status: 'PUBLISHED' },
            orderBy: { sortOrder: 'asc' },
            select: { id: true, sortOrder: true },
          },
        },
      },
      sectionProgress: {
        select: { sectionId: true, isCompleted: true },
      },
    },
    orderBy: { enrolledAt: 'desc' },
  });

  let courses = enrollments.map(mapCourseCard);

  if (status && status !== 'ALL') {
    courses = courses.filter((item) => item.progress.computedStatus === status);
  }

  return { databaseReady: true, courses };
}

export async function getStudentCourseDetail(studentId, courseId) {
  if (!isDatabaseConfigured()) {
    return null;
  }

  const enrollment = await prisma.enrollment.findUnique({
    where: {
      studentId_courseId: {
        studentId,
        courseId,
      },
    },
    include: {
      course: {
        include: {
          sections: {
            where: { status: 'PUBLISHED' },
            orderBy: { sortOrder: 'asc' },
          },
        },
      },
      sectionProgress: true,
    },
  });

  if (!enrollment || enrollment.course.status !== 'PUBLISHED') {
    return null;
  }

  const progressMap = new Map(
    enrollment.sectionProgress.map((sp) => [sp.sectionId, sp])
  );

  const sections = enrollment.course.sections.map((section) => {
    const sp = progressMap.get(section.id);
    return {
      id: section.id,
      title: section.title,
      description: section.description,
      sortOrder: section.sortOrder,
      learningMaterialKey: section.learningMaterialKey,
      learningMaterialLabel: section.learningMaterialLabel,
      requiresSubmission: section.requiresSubmission,
      isCompleted: Boolean(sp?.isCompleted),
      completedAt: sp?.completedAt || null,
    };
  });

  const progress = calculateCourseProgress(
    enrollment.course.sections,
    enrollment.sectionProgress
  );

  return {
    enrollmentId: enrollment.id,
    enrollmentStatus: enrollment.status,
    enrolledAt: enrollment.enrolledAt,
    course: {
      id: enrollment.course.id,
      title: enrollment.course.title,
      description: enrollment.course.description,
      thumbnail: enrollment.course.thumbnail,
      status: enrollment.course.status,
    },
    sections,
    progress,
  };
}

export async function setSectionCompletion({
  studentId,
  courseId,
  sectionId,
  isCompleted,
}) {
  if (!isDatabaseConfigured()) {
    throw new Error('Database is not configured.');
  }

  return prisma.$transaction(async (tx) => {
    const enrollment = await tx.enrollment.findUnique({
      where: {
        studentId_courseId: {
          studentId,
          courseId,
        },
      },
      include: {
        course: {
          include: {
            sections: {
              where: { status: 'PUBLISHED' },
              orderBy: { sortOrder: 'asc' },
              select: { id: true, title: true },
            },
          },
        },
      },
    });

    if (!enrollment || enrollment.course.status !== 'PUBLISHED') {
      return null;
    }

    const targetSection = enrollment.course.sections.find(
      (section) => section.id === sectionId
    );
    if (!targetSection) {
      return null;
    }

    await tx.sectionProgress.upsert({
      where: {
        enrollmentId_sectionId: {
          enrollmentId: enrollment.id,
          sectionId,
        },
      },
      create: {
        enrollmentId: enrollment.id,
        sectionId,
        isCompleted,
        completedAt: isCompleted ? new Date() : null,
      },
      update: {
        isCompleted,
        completedAt: isCompleted ? new Date() : null,
      },
    });

    const allProgress = await tx.sectionProgress.findMany({
      where: { enrollmentId: enrollment.id },
      select: { sectionId: true, isCompleted: true },
    });

    const recalculated = calculateCourseProgress(
      enrollment.course.sections,
      allProgress
    );

    const nextEnrollmentStatus =
      recalculated.totalSections > 0 &&
      recalculated.completedSections === recalculated.totalSections
        ? 'COMPLETED'
        : 'ACTIVE';

    await tx.enrollment.update({
      where: { id: enrollment.id },
      data: { status: nextEnrollmentStatus },
    });

    await tx.activityLog.create({
      data: {
        userId: studentId,
        courseId,
        type: isCompleted ? 'SECTION_COMPLETED' : 'SECTION_REOPENED',
        message: isCompleted
          ? `Completed module "${targetSection.title}" in ${enrollment.course.title}.`
          : `Reopened module "${targetSection.title}" in ${enrollment.course.title}.`,
      },
    });

    return {
      progress: recalculated,
      enrollmentStatus: nextEnrollmentStatus,
    };
  });
}

export async function getStudentDesigns(studentId) {
  if (!isDatabaseConfigured()) {
    return { databaseReady: false, submissions: [] };
  }

  const submissions = await prisma.designSubmission.findMany({
    where: { studentId },
    include: {
      course: { select: { id: true, title: true } },
      section: { select: { id: true, title: true } },
      versions: { orderBy: { version: 'desc' }, take: 3 },
    },
    orderBy: { updatedAt: 'desc' },
  });

  return { databaseReady: true, submissions };
}

export async function getStudentCertificates(studentId) {
  if (!isDatabaseConfigured()) {
    return { databaseReady: false, certificates: [] };
  }

  const certificates = await prisma.certificate.findMany({
    where: { studentId },
    include: {
      course: { select: { id: true, title: true, thumbnail: true } },
    },
    orderBy: { issuedAt: 'desc' },
  });

  return { databaseReady: true, certificates };
}
