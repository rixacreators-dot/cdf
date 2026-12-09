import LoginForm from '@/components/auth/LoginForm';

// Rendered statically and served from the CDN. Signed-in users are redirected
// to their dashboard by middleware.js before this page is ever reached, so no
// per-request session or database lookup is needed here.

export const metadata = {
  title: 'Sign In — RIXA Studio',
  description: 'Sign in to the RIXA fashion design learning and 3D studio.',
};

export default function LoginPage() {
  const databaseConfigured = Boolean(
    (process.env.DATABASE_URL || '').trim()
  );
  const authSecretConfigured = Boolean(
    (process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || '').trim()
  );

  return (
    <LoginForm
      databaseConfigured={databaseConfigured}
      authSecretConfigured={authSecretConfigured}
    />
  );
}
