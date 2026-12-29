'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Box,
  CheckCircle2,
  History,
  Image as ImageIcon,
  Loader2,
  Palette,
  PenTool,
  Settings,
  X,
} from 'lucide-react';
import { apiJson, formatDateTime, pollJob } from '../client-api';
import Dialog from '../Dialog';
import TwoDStudio from './TwoDStudio';
import ThreeDStudio from './ThreeDStudio';
import FabricLibrary from './FabricLibrary';
import VersionHistory from './VersionHistory';
import styles from '../Designs.module.css';
import ws from './Workspace.module.css';

const TABS = [
  { key: 'overview', label: 'Original', icon: ImageIcon },
  { key: '2d', label: '2D Studio', icon: PenTool },
  { key: '3d', label: '3D Studio', icon: Box },
  { key: 'fabrics', label: 'Fabric Library', icon: Palette },
  { key: 'versions', label: 'Versions', icon: History },
  { key: 'settings', label: 'Settings', icon: Settings },
];

const STEPS = [
  { key: 'UPLOADED', label: 'Upload' },
  { key: 'TWO_D_GENERATED', label: 'AI 2D' },
  { key: 'TWO_D_EDITING', label: 'Edit 2D' },
  { key: 'TWO_D_APPROVED', label: 'Approve' },
  { key: 'THREE_D_GENERATED', label: 'AI 3D' },
  { key: 'THREE_D_EDITING', label: 'Edit 3D' },
];

const JOB_LABELS = {
  SKETCH_TO_2D: 'AI 2D conversion',
  EDIT_2D: 'AI 2D edit',
  GENERATE_3D: 'AI 3D garment generation',
  RETEXTURE_3D: 'AI 3D retexture',
  FABRIC_TEXTURE: 'AI fabric texture',
};

const ACTIVE = ['QUEUED', 'RUNNING', 'FINALIZING'];

function Stepper({ stage }) {
  const index = STEPS.findIndex((step) => step.key === stage);
  return (
    <ol className={ws.stepper} aria-label="Design workflow progress">
      {STEPS.map((step, i) => (
        <li
          key={step.key}
          className={`${ws.step} ${i < index ? ws.stepDone : ''} ${i === index ? ws.stepCurrent : ''}`}
          aria-current={i === index ? 'step' : undefined}
        >
          <span className={ws.stepNumber}>{i < index ? <CheckCircle2 size={12} /> : i + 1}</span>
          {step.label}
        </li>
      ))}
    </ol>
  );
}

export function JobStatus({ job, onDismiss }) {
  if (!job) return null;
  const active = ACTIVE.includes(job.status);
  return (
    <div className={job.status === 'FAILED' ? styles.bannerError : ws.jobCard} role="status" aria-live="polite">
      <div className={ws.jobCardRow}>
        {active ? <Loader2 size={15} className="rixa-spin" /> : job.status === 'FAILED' ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
        <strong>{JOB_LABELS[job.jobType] || job.jobType}</strong>
        <span className={styles.muted}>
          {active ? `${job.status.toLowerCase()} · ${job.progress}%` : job.status.toLowerCase()}
        </span>
        {!active && onDismiss ? (
          <button
            type="button"
            className={styles.iconBtn}
            style={{ marginLeft: 'auto', width: 26, height: 26 }}
            onClick={onDismiss}
            aria-label="Dismiss status"
            title="Dismiss"
          >
            <X size={14} />
          </button>
        ) : null}
      </div>
      {active ? (
        <div className={styles.progressTrack}>
          <div className={styles.progressBar} style={{ width: `${Math.max(4, job.progress)}%` }} />
        </div>
      ) : null}
      {job.status === 'FAILED' && job.errorMessage ? <span>{job.errorMessage}</span> : null}
      {active ? (
        <span className={styles.muted}>
          {job.jobType === 'GENERATE_3D' || job.jobType === 'RETEXTURE_3D'
            ? '3D generation usually takes a few minutes. You can leave this page; progress is saved.'
            : 'This usually takes under two minutes.'}
        </span>
      ) : null}
    </div>
  );
}

function OverviewTab({ design, goTo }) {
  const latest2d = [...design.versions].reverse().find((v) => v.stage === 'TWO_D');
  const has3d = design.versions.some((v) => v.stage === 'THREE_D');
  const next = has3d
    ? { tab: '3d', label: 'Open 3D Studio' }
    : design.approvedVersionId
      ? { tab: '3d', label: 'Proceed to 3D Conversion' }
      : latest2d
        ? { tab: '2d', label: 'Continue in 2D Studio' }
        : { tab: '2d', label: 'Start AI 2D Conversion' };
  return (
    <div className={ws.studioGridTwo}>
      <div className={ws.imageFrame}>
        <span className={`${styles.badgeDark} ${ws.compareLabel}`}>Original &middot; never modified</span>
        {design.originalAsset ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={design.originalAsset.url} alt={`Original upload for ${design.name}`} />
        ) : (
          <p className={styles.muted}>Original file unavailable.</p>
        )}
      </div>
      <div className={ws.sideColumn}>
        <div className={ws.panel}>
          <span className={ws.panelTitle}>Design details</span>
          {design.description ? <p className={styles.copy}>{design.description}</p> : <p className={styles.muted}>No description.</p>}
          {design.originalAsset ? (
            <table className={ws.propTable}>
              <tbody>
                <tr><th>File</th><td>{design.originalAsset.fileName}</td></tr>
                <tr><th>Type</th><td>{design.originalAsset.assetType === 'REFERENCE_IMAGE' ? 'Reference image' : 'Original sketch'}</td></tr>
                <tr><th>Dimensions</th><td>{design.originalAsset.width} × {design.originalAsset.height}px</td></tr>
                <tr><th>Size</th><td>{(design.originalAsset.fileSize / 1048576).toFixed(2)} MB</td></tr>
                <tr><th>Created</th><td>{formatDateTime(design.createdAt)}</td></tr>
                <tr><th>Last modified</th><td>{formatDateTime(design.updatedAt)}</td></tr>
              </tbody>
            </table>
          ) : null}
          <a className={`${styles.btn} ${styles.btnSmall}`} href={design.originalAsset?.downloadUrl}>
            Download original
          </a>
        </div>
        <div className={ws.panelDark}>
          <span className={styles.eyebrow}>Next step</span>
          <p style={{ fontSize: '0.9rem' }}>
            {has3d
              ? 'Your 3D garment is ready. Explore it in 360° and refine materials.'
              : design.approvedVersionId
                ? 'Your 2D design is approved and ready for 3D conversion.'
                : latest2d
                  ? 'Refine your 2D design, then approve it for 3D.'
                  : 'Convert your sketch into a clean, professional 2D design with AI.'}
          </p>
          <button type="button" className={styles.btnPrimary} style={{ background: 'var(--color-champagne)', color: 'var(--color-espresso)', borderColor: 'var(--color-champagne)' }} onClick={() => goTo(next.tab)}>
            {next.label} <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

function SettingsTab({ design, onChange }) {
  const router = useRouter();
  const [name, setName] = useState(design.name);
  const [description, setDescription] = useState(design.description || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [showDelete, setShowDelete] = useState(false);

  async function save(patch, okMessage) {
    setSaving(true);
    setMessage('');
    try {
      const { design: updated } = await apiJson(`/api/designs/${design.id}`, { method: 'PATCH', body: patch });
      onChange(updated);
      setMessage(okMessage);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await apiJson(`/api/designs/${design.id}`, { method: 'DELETE' });
      router.push('/student/designs');
      router.refresh();
    } catch (error) {
      setMessage(error.message);
      setDeleting(false);
    }
  }

  return (
    <div className={ws.studioGridTwo}>
      <div className={ws.panel}>
        <span className={ws.panelTitle}>Design information</span>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="settings-name">Name</label>
          <input id="settings-name" className={styles.input} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="settings-description">Description</label>
          <textarea id="settings-description" className={styles.textarea} value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <button type="button" className={styles.btnPrimary} disabled={saving || !name.trim()} onClick={() => save({ name: name.trim(), description }, 'Design details saved.')}>
          Save Details
        </button>
        {message ? <p className={styles.muted} role="status">{message}</p> : null}
      </div>
      <div className={ws.sideColumn}>
        <div className={ws.panel}>
          <span className={ws.panelTitle}>Training data consent</span>
          <p className={styles.muted}>
            RIXA never trains AI models on your designs automatically. If you opt in, your approved
            designs may be reviewed by faculty for a future curated, governed training dataset. You
            can withdraw consent at any time.
          </p>
          <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: '0.88rem' }}>
            <input
              type="checkbox"
              checked={design.trainingConsent}
              disabled={saving}
              onChange={(e) =>
                save(
                  { trainingConsent: e.target.checked },
                  e.target.checked ? 'Consent recorded.' : 'Consent withdrawn.'
                )
              }
            />
            Allow this design to be considered for curated training data
          </label>
          {design.trainingConsentAt ? (
            <span className={styles.muted}>Consent given {formatDateTime(design.trainingConsentAt)}</span>
          ) : null}
        </div>
        <div className={ws.panel}>
          <span className={ws.panelTitle} style={{ color: 'var(--color-danger)' }}>Delete design</span>
          <p className={styles.muted}>Permanently removes the original, every version and all generated files.</p>
          <button type="button" className={styles.btnDanger} onClick={() => setShowDelete(true)}>Delete Design</button>
        </div>
      </div>
      {showDelete ? (
        <Dialog
          eyebrow="Permanent action"
          title={`Delete "${design.name}"?`}
          onClose={() => setShowDelete(false)}
          busy={deleting}
          footer={
            <>
              <button type="button" className={styles.btnGhost} onClick={() => setShowDelete(false)} disabled={deleting}>Keep Design</button>
              <button type="button" className={styles.btnDanger} disabled={deleting || confirmText !== 'DELETE'} onClick={remove}>
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </>
          }
        >
          <p className={styles.copy}>This cannot be undone.</p>
          <label className={styles.label} htmlFor="ws-confirm-delete">Type DELETE to confirm</label>
          <input id="ws-confirm-delete" className={styles.input} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
        </Dialog>
      ) : null}
    </div>
  );
}

export default function DesignWorkspace({
  initialDesign,
  initialFabrics,
  storage,
  ai,
  initialTab = 'overview',
  initialVersionId = null,
}) {
  const [design, setDesign] = useState(initialDesign);
  const [fabrics, setFabrics] = useState(initialFabrics);
  const [tab, setTab] = useState(TABS.some((t) => t.key === initialTab) ? initialTab : 'overview');
  const [activeJob, setActiveJob] = useState(null);
  const [focusVersionId, setFocusVersionId] = useState(initialVersionId);
  const pollingRef = useRef(null);

  const refreshDesign = useCallback(async () => {
    const { design: fresh } = await apiJson(`/api/designs/${initialDesign.id}`);
    setDesign(fresh);
    return fresh;
  }, [initialDesign.id]);

  const refreshFabrics = useCallback(async () => {
    const { fabrics: fresh } = await apiJson('/api/fabrics');
    setFabrics(fresh);
    return fresh;
  }, []);

  const clearJob = useCallback(() => setActiveJob(null), []);

  /**
   * Follows a processing job to completion, then reloads the design.
   * Resolves with the final job.
   */
  const trackJob = useCallback(
    async (job) => {
      pollingRef.current?.abort();
      const controller = new AbortController();
      pollingRef.current = controller;
      setActiveJob(job);
      try {
        const final = ['SUCCEEDED', 'FAILED', 'CANCELED'].includes(job.status)
          ? job
          : await pollJob(job.id, { onUpdate: setActiveJob, signal: controller.signal });
        await Promise.all([refreshDesign(), job.jobType === 'FABRIC_TEXTURE' ? refreshFabrics() : null]);
        return final;
      } catch (error) {
        if (error.name !== 'AbortError') {
          setActiveJob((current) => (current ? { ...current, status: 'FAILED', errorMessage: error.message } : current));
        }
        return null;
      }
    },
    [refreshDesign, refreshFabrics]
  );

  // Resume tracking a job that was already running when the page loaded.
  useEffect(() => {
    const running = initialDesign.jobs.find((job) => ACTIVE.includes(job.status));
    if (running) trackJob(running);
    return () => pollingRef.current?.abort();
  }, [initialDesign.jobs, trackJob]);

  const goTo = useCallback((nextTab, versionId = null) => {
    setTab(nextTab);
    if (versionId) setFocusVersionId(versionId);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', nextTab);
    if (versionId) url.searchParams.set('version', versionId);
    else url.searchParams.delete('version');
    window.history.replaceState(null, '', url);
  }, []);

  const shared = { design, fabrics, ai, storage, activeJob, trackJob, refreshDesign, refreshFabrics, goTo, focusVersionId };

  return (
    <div className={styles.stack} style={{ gap: 18 }}>
      <div>
        <Link href="/student/designs" className={`${styles.btnGhost} ${styles.btnSmall}`} style={{ marginLeft: -12 }}>
          <ArrowLeft size={14} /> All designs
        </Link>
      </div>
      <header className={ws.header}>
        <div>
          <span className={styles.eyebrow}>RIXA Garment Studio</span>
          <div className={ws.titleRow}>
            <h1 className={ws.title}>{design.name}</h1>
            <span className={design.status === 'COMPLETED' ? styles.badgeOk : design.status === 'PROCESSING' ? styles.badgeWarn : styles.badge}>
              {design.status.toLowerCase()}
            </span>
          </div>
          <p className={styles.muted} style={{ marginTop: 6 }}>
            {design.stageLabel} &middot; {design.versions.length} versions &middot; Modified {formatDateTime(design.updatedAt)}
          </p>
        </div>
        {!storage.durable && storage.ready ? (
          <span className={styles.badgeWarn} title={storage.message}>Local development storage</span>
        ) : null}
      </header>

      <Stepper stage={design.currentStage} />

      {activeJob ? <JobStatus job={activeJob} onDismiss={clearJob} /> : null}

      <nav className={ws.tabs} role="tablist" aria-label="Design workspace sections">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? ws.tabActive : ws.tab}
            onClick={() => goTo(key)}
          >
            <Icon size={15} strokeWidth={1.7} /> {label}
          </button>
        ))}
      </nav>

      <div role="tabpanel">
        {tab === 'overview' ? <OverviewTab design={design} goTo={goTo} /> : null}
        {tab === '2d' ? <TwoDStudio {...shared} /> : null}
        {tab === '3d' ? <ThreeDStudio {...shared} /> : null}
        {tab === 'fabrics' ? <FabricLibrary {...shared} /> : null}
        {tab === 'versions' ? <VersionHistory {...shared} /> : null}
        {tab === 'settings' ? <SettingsTab design={design} onChange={setDesign} /> : null}
      </div>
    </div>
  );
}
