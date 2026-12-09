import { NextResponse } from 'next/server';
import { studentRoute } from '@/features/designs/api';
import { duplicateDesign } from '@/features/designs/design-service';

export const POST = studentRoute(async ({ user, params }) => {
  const copy = await duplicateDesign(user.id, params.designId);
  return NextResponse.json({ design: { id: copy.id } }, { status: 201 });
});
