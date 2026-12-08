'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import styles from '@/components/studio-3d/StudioWorkspace.module.css';

export default function ProfileForm({ user }) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setStatusMessage('');
    setErrorMessage('');
    setSaving(true);

    try {
      const res = await fetch('/api/student/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });

      const payload = await res.json();
      if (!res.ok) {
        setErrorMessage(payload.error || 'Unable to update profile.');
        setSaving(false);
        return;
      }

      setStatusMessage('Profile details updated.');
      router.refresh();
    } catch {
      setErrorMessage('Network error while updating profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.profileCard}>
      <div>
        <span className={styles.eyebrow}>Account Details</span>
        <h1 className={styles.heading}>My Profile</h1>
      </div>

      <div className={styles.metaGrid}>
        <div className={styles.metaItem}>
          <label>Studio Email</label>
          <span>{user.email}</span>
        </div>
        <div className={styles.metaItem}>
          <label>Role</label>
          <span>{user.role}</span>
        </div>
        <div className={styles.metaItem}>
          <label>Department</label>
          <span>{user.department || 'Costume Design and Fashion'}</span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className={styles.stack}>
        <div className={styles.formRow}>
          <label htmlFor="profile-name" className={styles.formLabel}>
            Full Name
          </label>
          <input
            id="profile-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={2}
            maxLength={80}
            className={styles.formInput}
          />
        </div>

        {statusMessage ? (
          <p className={styles.statusMsg} role="status">
            {statusMessage}
          </p>
        ) : null}
        {errorMessage ? (
          <p className={styles.errorMsg} role="alert">
            {errorMessage}
          </p>
        ) : null}

        <button type="submit" disabled={saving} className={styles.saveBtn}>
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </form>
    </div>
  );
}
