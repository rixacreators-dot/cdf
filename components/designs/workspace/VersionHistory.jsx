'use client';

import { useState } from 'react';
import { AlertCircle, Box, CheckCircle2, Download, Eye, Layers, RotateCcw, Sparkles } from 'lucide-react';
import { apiJson, formatDateTime } from '../client-api';
import Dialog from '../Dialog';
import styles from '../Designs.module.css';
import ws from './Workspace.module.css';

const STAGE_LABEL = { ORIGINAL: 'Original', TWO_D: '2D', THREE_D: '3D' };

export function VersionBadges({ version, approvedVersionId }) {
  return (
    <span className={styles.versionBadges}>
      <span className={styles.badge}>{STAGE_LABEL[version.stage]}</span>
      {version.stage === 'ORIGINAL' ? <span className={styles.badgeDark}>Source file</span> : null}
      {version.isAiGenerated ? (
        <span className={styles.badgeAi}><Sparkles size={10} /> AI</span>
      ) : version.stage !== 'ORIGINAL' ? (
        <span className={styles.badge}>Manual</span>
      ) : null}
      {version.generationMetadata?.inferred ? (
        <span className={styles.badgeWarn}>AI assumption &middot; confirm</span>
      ) : null}
      {version.id === approvedVersionId ? (
        <span className={styles.badgeOk}><CheckCircle2 size={10} /> Approved</span>
      ) : null}
      {version.materialAssignment ? <span className={styles.badge}>Material</span> : null}
    </span>
  );
}

export default function VersionHistory({ design, refreshDesign, goTo, focusVersionId }) {
  const [preview, setPreview] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState('');
  const byId = Object.fromEntries(design.versions.map((v) => [v.id, v]));
  const ordered = [...design.versions].reverse();

  async function restore(version) {
    setBusyId(version.id);
    setMessage('');
    try {
      await apiJson(`/api/designs/${design.id}/versions/${version.id}/restore`, { method: 'POST' });
      await refreshDesign();
      setMessage(`Restored v${version.versionNumber} as a new version. Nothing was deleted.`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className={ws.panel}>
      <div className={styles.sectionHeader}>
        <span className={ws.panelTitle}><Layers size={15} /> Version history</span>
        <span className={styles.muted}>Every change is kept. Restoring creates a new version.</span>
      </div>
      {message ? (
        <div className={styles.banner} role="status"><AlertCircle size={15} /> {message}</div>
      ) : null}
      <ul className={styles.versionList}>
        {ordered.map((version) => {
          const source = version.sourceVersionId ? byId[version.sourceVersionId] : null;
          const isImage = version.asset?.mimeType?.startsWith('image/');
          return (
            <li
              key={version.id}
              className={`${styles.versionRow} ${version.id === focusVersionId ? styles.versionRowActive : ''}`}
            >
              <span className={styles.versionThumb}>
                {isImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={version.asset.url} alt="" loading="lazy" />
                ) : (
                  <Box size={20} />
                )}
              </span>
              <span className={styles.versionText}>
                <strong>v{version.versionNumber} &middot; {version.versionLabel}</strong>
                <VersionBadges version={version} approvedVersionId={design.approvedVersionId} />
                <p>
                  {formatDateTime(version.createdAt)}
                  {source ? ` · from v${source.versionNumber}` : ''}
                  {version.editDescription ? ` · ${version.editDescription}` : ''}
                </p>
                {version.generationMetadata?.inferenceNote ? (
                  <p style={{ color: 'var(--color-warning)' }}>{version.generationMetadata.inferenceNote}</p>
                ) : null}
              </span>
              <span className={styles.versionActions}>
                {isImage ? (
                  <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => setPreview(version)}>
                    <Eye size={13} /> View
                  </button>
                ) : null}
                {version.stage === 'TWO_D' ? (
                  <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => goTo('2d', version.id)}>
                    Open in 2D
                  </button>
                ) : null}
                {version.stage === 'THREE_D' ? (
                  <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => goTo('3d', version.id)}>
                    Open in 3D
                  </button>
                ) : null}
                {version.stage !== 'ORIGINAL' ? (
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSmall}`}
                    disabled={busyId === version.id}
                    onClick={() => restore(version)}
                  >
                    <RotateCcw size={13} /> Restore
                  </button>
                ) : null}
                {version.asset ? (
                  <a className={`${styles.btnGhost} ${styles.btnSmall}`} href={version.asset.downloadUrl}>
                    <Download size={13} /> {version.stage === 'THREE_D' ? 'GLB' : 'PNG'}
                  </a>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
      {preview ? (
        <Dialog
          wide
          eyebrow={`Version ${preview.versionNumber}`}
          title={preview.versionLabel}
          onClose={() => setPreview(null)}
        >
          <div className={ws.imageFrame}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview.asset.url} alt={preview.versionLabel} />
          </div>
          <p className={styles.muted}>{preview.editDescription}</p>
        </Dialog>
      ) : null}
    </div>
  );
}
