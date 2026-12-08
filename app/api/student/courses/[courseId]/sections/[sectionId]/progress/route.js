import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getTrustedSessionUser } from '@/features/authentication/guards';
import { setSectionCompletion } from '@/features/courses/course-service';

const toggleSchema = z.object({
  isCompleted: z.boolean(),
});

export async function PATCH(request, context) {
  const user = await getTrustedSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  if (user.role !== 'STUDENT') {
    return NextResponse.json({ error: 'Student role required.' }, { status: 403 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = toggleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const params = await context.params;
  const { courseId, sectionId } = params;

  try {
    const result = await setSectionCompletion({
      studentId: user.id,
      courseId,
      sectionId,
      isCompleted: parsed.data.isCompleted,
    });

    if (!result) {
      return NextResponse.json(
        { error: 'Course section or enrollment not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: 'Unable to update section progress.' },
      { status: 500 }
    );
  }
}
