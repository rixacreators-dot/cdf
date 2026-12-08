import NextAuth from 'next-auth';
import { NextResponse } from 'next/server';
import { authConfig, getDashboardPathForRole } from '@/lib/auth.config';

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const { nextUrl } = req;
  const pathname = nextUrl.pathname;
  const sessionUser = req.auth?.user;
  const role = sessionUser?.role;

  const isStudentRoute = pathname.startsWith('/student');
  const isStaffRoute = pathname.startsWith('/staff');
  const isAdminRoute = pathname.startsWith('/admin');
  const isAuthRoute = pathname === '/login' || pathname === '/signup';

  if (isAuthRoute && sessionUser && role) {
    return NextResponse.redirect(new URL(getDashboardPathForRole(role), nextUrl));
  }

  if (isStudentRoute || isStaffRoute || isAdminRoute) {
    if (!sessionUser || !role) {
      const loginUrl = new URL('/login', nextUrl);
      loginUrl.searchParams.set('callbackUrl', pathname);
      return NextResponse.redirect(loginUrl);
    }

    if (isAdminRoute && role !== 'ADMIN') {
      return NextResponse.redirect(new URL(getDashboardPathForRole(role), nextUrl));
    }

    if (isStaffRoute && role !== 'STAFF' && role !== 'ADMIN') {
      return NextResponse.redirect(new URL(getDashboardPathForRole(role), nextUrl));
    }

    if (isStudentRoute && role !== 'STUDENT') {
      return NextResponse.redirect(new URL(getDashboardPathForRole(role), nextUrl));
    }
  }

  return NextResponse.next();
});

export const config = {
  matcher: ['/login', '/signup', '/student/:path*', '/staff/:path*', '/admin/:path*'],
};
