import { requireRole } from '@/features/authentication/guards';
import RixaWordmark from '@/components/branding/RixaWordmark';
import RoleSignOutButton from '@/components/auth/RoleSignOutButton';
import styles from '@/components/studio-3d/StudioWorkspace.module.css';

export const metadata = {
  title: 'Staff Studio — RIXA',
};

export default async function StaffDashboardPage() {
  const user = await requireRole(['STAFF', 'ADMIN']);

  return (
    <main className={styles.roleStubPage}>
      <div className={styles.roleStubCard}>
        <RixaWordmark tone="dark" size="md" subtitle="Faculty Staff Portal" />
        <h1 className={styles.heading}>Welcome, {user.name}</h1>
        <p className={styles.copy}>
          Your account is authenticated with <strong>{user.role}</strong>{' '}
          privileges. Course authoring, section publishing, and student design
          review tools are architected and scheduled for the upcoming faculty
          release phase.
        </p>
        <RoleSignOutButton />
      </div>
    </main>
  );
}
