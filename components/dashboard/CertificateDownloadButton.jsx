'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import styles from './DashboardOverview.module.css';

export default function CertificateDownloadButton({ storageKey }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleDownload() {
    if (!storageKey) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/storage/presign-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storageKey }),
      });
      const data = await res.json();
      if (!res.ok || !data.downloadUrl) {
        setError(data.error || 'Certificate file is not available yet.');
        setLoading(false);
        return;
      }
      window.open(data.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch {
      setError('Unable to retrieve certificate download link.');
    } finally {
      setLoading(false);
    }
  }

  if (!storageKey) {
    return (
      <span className={styles.certPendingLabel}>Document Pending</span>
    );
  }

  return (
    <div className={styles.certActionWrap}>
      <button
        type="button"
        onClick={handleDownload}
        disabled={loading}
        className={styles.certBtn}
      >
        <Download size={14} strokeWidth={1.7} aria-hidden="true" />
        <span>{loading ? 'Preparing...' : 'View / Download'}</span>
      </button>
      {error ? <small className={styles.certError}>{error}</small> : null}
    </div>
  );
}
