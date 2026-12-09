import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { getTrustedSessionUser } from '@/features/authentication/guards';
import { HttpError } from '@/features/designs/design-service';

/**
 * Wraps a route handler with authentication, role checks and consistent
 * error responses. Error responses never include stack traces or secrets.
 */
export function studentRoute(handler, { roles = ['STUDENT'] } = {}) {
  return async (request, context) => {
    const user = await getTrustedSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }
    if (!roles.includes(user.role)) {
      return NextResponse.json({ error: 'Access denied.' }, { status: 403 });
    }
    try {
      const params = context?.params ? await context.params : {};
      return await handler({ request, user, params });
    } catch (error) {
      if (error instanceof HttpError) {
        return NextResponse.json({ error: error.message }, { status: error.status });
      }
      if (error instanceof ZodError) {
        return NextResponse.json(
          { error: error.issues[0]?.message || 'Invalid request.' },
          { status: 400 }
        );
      }
      if (error?.code === 'STORAGE_UNAVAILABLE') {
        return NextResponse.json({ error: error.message }, { status: 503 });
      }
      if (error?.provider) {
        return NextResponse.json({ error: error.message }, { status: 502 });
      }
      console.error('[RIXA] Design API error', { reason: error?.message });
      return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
    }
  };
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'Invalid JSON payload.');
  }
}
