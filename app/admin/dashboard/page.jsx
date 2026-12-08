import { requireRole } from '@/features/authentication/guards';
import RixaWordmark from '@/components/branding/RixaWordmark';
import RoleSignOutButton from '@/components/auth/RoleSignOutButton';
import styles from '@/components/studio-3d/StudioWorkspace.module.css';

export const metadata = {
  title: 'Admin Studio — RIXA',
};

export default async function AdminDashboardPage() {
  const user = await requireRole(['ADMIN']);

  return (
    <main className={styles.roleStubPage}>
      <div className={styles.roleStubCard}>
        <RixaWordmark tone="dark" size="md" subtitle="Department Administration" />
        <h1 className={styles.heading}>Welcome, {user.name}</h1>
        <p className={styles.copy}>
          Your account is authenticated with <strong>{user.role}</strong>{' '}
          privileges. Account provisioning, enrollment management, and platform
          governance modules are protected and prepared for the administrative
          release phase.
        </p>
        <RoleSignOutButton />
      </div>
    </main>
  );
}
