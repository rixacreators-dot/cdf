export function getDashboardPathForRole(role) {
  switch (role) {
    case 'ADMIN':
      return '/admin/dashboard';
    case 'STAFF':
      return '/staff/dashboard';
    case 'STUDENT':
    default:
      return '/student/dashboard';
  }
}

export const authConfig = {
  trustHost: true,
  pages: {
    signIn: '/login',
    error: '/login',
  },
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 days max when "Remember me" is enabled
  },
  cookies: {
    sessionToken: {
      name:
        process.env.NODE_ENV === 'production'
          ? '__Secure-rixa.session-token'
          : 'rixa.session-token',
      options: {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        secure: process.env.NODE_ENV === 'production',
      },
    },
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.role = user.role;
        token.name = user.name;
        token.email = user.email;
        token.rememberMe = Boolean(user.rememberMe);
        const ttlSeconds = token.rememberMe ? 30 * 24 * 60 * 60 : 12 * 60 * 60;
        token.sessionExpiresAt = Date.now() + ttlSeconds * 1000;
      }

      if (token.sessionExpiresAt && Date.now() > token.sessionExpiresAt) {
        return null;
      }

      return token;
    },
    async session({ session, token }) {
      if (!token || !token.sub) {
        return null;
      }

      session.user = {
        id: token.sub,
        name: token.name,
        email: token.email,
        role: token.role,
      };
      return session;
    },
  },
  providers: [],
};
