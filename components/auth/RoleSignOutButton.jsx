'use client';

import { signOut } from 'next-auth/react';
import { LogOut } from 'lucide-react';
import styles from '@/components/studio-3d/StudioWorkspace.module.css';

export default function RoleSignOutButton() {
  return (
    <button
      type="button"
      onClick={() => signOut({ callbackUrl: '/login' })}
      className={styles.saveBtn}
      style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
    >
      <LogOut size={15} strokeWidth={1.7} aria-hidden="true" />
      <span>Sign Out</span>
    </button>
  );
}
