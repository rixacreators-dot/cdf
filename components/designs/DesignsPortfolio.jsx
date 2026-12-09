'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Box,
  Copy,
  Edit3,
  FolderOpen,
  History,
  ImagePlus,
  Layers,
  Loader2,
  MoreHorizontal,
  PenLine,
  Plus,
  Search,
  Shirt,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import Dialog from './Dialog';
import NewDesignDialog from './NewDesignDialog';
import { apiJson, formatDate, formatDateTime } from './client-api';
import styles from './Designs.module.css';

const FILTERS = [
  { value: 'ALL', label: 'All Designs' },
  { value: 'DRAFT', label: 'Drafts' },
  { value: 'PROCESSING', label: 'Processing' },
  { value: 'COMPLETED', label: 'Completed' },
];

const SORTS = {
  updated: { label: 'Last modified', fn: (a, b) => b.updatedAt.localeCompare(a.updatedAt) },
  created: { label: 'Date created', fn: (a, b) => b.createdAt.localeCompare(a.createdAt) },
  name: { label: 'Name A-Z', fn: (a, b) => a.name.localeCompare(b.name) },
};

const STATUS_BADGE = {
  DRAFT: styles.badge,
  PROCESSING: styles.badgeWarn,
  COMPLETED: styles.badgeOk,
};

function StatusTiles({ storage, ai }) {
  const tiles = [
    { ready: storage.ready, title: storage.label, text: storage.message },
    { ready: ai.twoD.ready, title: 'AI 2D Studio', text: ai.twoD.message },
    { ready: ai.threeD.ready, title: 'AI 3D Studio', text: ai.threeD.message },
  ];
  return (
    <div className={styles.statusRow}>
      {tiles.map((tile) => (
        <div key={tile.title} className={styles.statusTile}>
          <span className={tile.ready ? styles.dotReady : styles.dotPending} aria-hidden="true" />
          <div>
            <strong>{tile.title}</strong>
            <p>{tile.text}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function DesignCard({ design, onAction }) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = () => setMenuOpen(false);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [menuOpen]);

  const actions = [
    { key: 'open', label: 'Open', icon: FolderOpen },
    { key: 'edit', label: 'Edit in 2D Studio', icon: Edit3 },
    { key: 'rename', label: 'Rename', icon: PenLine },
    { key: 'duplicate', label: 'Duplicate', icon: Copy },
    { key: 'versions', label: 'View Versions', icon: History },
    { key: 'delete', label: 'Delete', icon: Trash2, danger: true },
  ];

  return (
    <article className={styles.card}>
      <Link href={`/student/designs/${design.id}`} className={styles.thumb} aria-label={`Open ${design.name}`}>
        {design.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={design.thumbnailUrl} alt="" loading="lazy" />
        ) : (
          <Shirt size={40} strokeWidth={1.2} aria-hidden="true" />
        )}
        <span className={styles.thumbBadges}>
          <span className={STATUS_BADGE[design.status] || styles.badge}>
            {design.status === 'PROCESSING' ? <Loader2 size={11} className="rixa-spin" /> : null}
            {design.status.toLowerCase()}
          </span>
          {design.has3d ? (
            <span className={styles.badgeDark}>
              <Box size={11} /> 3D
            </span>
          ) : null}
        </span>
      </Link>
      <div className={styles.cardBody}>
        <h3 className={styles.cardTitle} title={design.name}>
          <Link href={`/student/designs/${design.id}`}>{design.name}</Link>
        </h3>
        <div className={styles.cardMeta}>
          <span>Created {formatDate(design.createdAt)}</span>
          <span>Modified {formatDateTime(design.updatedAt)}</span>
        </div>
        <div className={styles.cardFooter}>
          <span className={styles.badgeAi}>{design.stageLabel}</span>
          <div className={styles.menuWrap}>
            <button
              type="button"
              className={styles.iconBtn}
              aria-label={`Actions for ${design.name}`}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={(event) => {
                event.stopPropagation();
                setMenuOpen((open) => !open);
              }}
            >
              <MoreHorizontal size={16} />
            </button>
            {menuOpen ? (
              <div className={styles.menu} role="menu">
                {actions.map(({ key, label, icon: Icon, danger }) => (
                  <button
                    key={key}
                    type="button"
                    role="menuitem"
                    className={`${styles.menuItem} ${danger ? styles.menuItemDanger : ''}`}
                    onClick={() => {
                      setMenuOpen(false);
                      onAction(key, design);
                    }}
                  >
                    <Icon size={15} strokeWidth={1.6} />
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
        <span className={styles.muted}>
          {design.versionCount} version{design.versionCount === 1 ? '' : 's'}
        </span>
      </div>
    </article>
  );
}

function RenameDialog({ design, onClose, onDone }) {
  const [name, setName] = useState(design.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await apiJson(`/api/designs/${design.id}`, { method: 'PATCH', body: { name: name.trim() } });
      onDone();
    } catch (saveError) {
      setError(saveError.message);
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="Rename design"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className={styles.btnGhost} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="rename-form" className={styles.btnPrimary} disabled={busy || !name.trim()}>
            {busy ? 'Saving...' : 'Save Name'}
          </button>
        </>
      }
    >
      <form id="rename-form" onSubmit={save}>
        <label className={styles.label} htmlFor="rename-input">Design name</label>
        <input id="rename-input" className={styles.input} value={name} maxLength={120} autoFocus onChange={(e) => setName(e.target.value)} />
      </form>
      {error ? <div className={styles.bannerError}><AlertCircle size={16} />{error}</div> : null}
    </Dialog>
  );
}

function DeleteDialog({ design, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [error, setError] = useState('');
  async function remove() {
    setBusy(true);
    try {
      await apiJson(`/api/designs/${design.id}`, { method: 'DELETE' });
      onDone();
    } catch (deleteError) {
      setError(deleteError.message);
      setBusy(false);
    }
  }
  return (
    <Dialog
      eyebrow="Permanent action"
      title={`Delete "${design.name}"?`}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className={styles.btnGhost} onClick={onClose} disabled={busy}>Keep Design</button>
          <button type="button" className={styles.btnDanger} onClick={remove} disabled={busy || confirmText !== 'DELETE'}>
            {busy ? 'Deleting...' : 'Delete Permanently'}
          </button>
        </>
      }
    >
      <p className={styles.copy}>
        This permanently deletes the original upload, all {design.versionCount} versions, generated 2D
        images and 3D models. It cannot be undone.
      </p>
      <div className={styles.field}>
        <label className={styles.label} htmlFor="confirm-delete">Type DELETE to confirm</label>
        <input id="confirm-delete" className={styles.input} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
      </div>
      {error ? <div className={styles.bannerError}><AlertCircle size={16} />{error}</div> : null}
    </Dialog>
  );
}

function VersionsDialog({ design, onClose }) {
  return (
    <Dialog eyebrow="Version history" title={design.name} onClose={onClose} wide>
      {design.versions.length === 0 ? (
        <p className={styles.muted}>No versions yet.</p>
      ) : (
        <ul className={styles.versionList}>
          {design.versions.map((version) => (
            <li key={version.id} className={styles.versionRow}>
              <span className={styles.versionThumb}>
                {version.stage === 'THREE_D' ? <Box size={18} /> : <Layers size={18} />}
              </span>
              <span className={styles.versionText}>
                <strong>v{version.versionNumber} &middot; {version.versionLabel}</strong>
                <p>{formatDateTime(version.createdAt)}</p>
              </span>
              <span className={styles.versionActions}>
                <Link
                  className={`${styles.btn} ${styles.btnSmall}`}
                  href={`/student/designs/${design.id}?tab=versions&version=${version.id}`}
                >
                  View
                </Link>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

export default function DesignsPortfolio({ designs, storage, ai }) {
  const router = useRouter();
  const [filter, setFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('updated');
  const [newDesignSource, setNewDesignSource] = useState(null);
  const [dialog, setDialog] = useState(null); // { type, design }
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);

  // Keep processing cards fresh while AI jobs run.
  const processing = designs.some((d) => d.status === 'PROCESSING');
  useEffect(() => {
    if (!processing) return undefined;
    const timer = setInterval(() => router.refresh(), 8000);
    return () => clearInterval(timer);
  }, [processing, router]);

  const counts = useMemo(
    () => ({
      ALL: designs.length,
      DRAFT: designs.filter((d) => d.status === 'DRAFT').length,
      PROCESSING: designs.filter((d) => d.status === 'PROCESSING').length,
      COMPLETED: designs.filter((d) => d.status === 'COMPLETED').length,
    }),
    [designs]
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return designs
      .filter((d) => filter === 'ALL' || d.status === filter)
      .filter(
        (d) =>
          !q ||
          d.name.toLowerCase().includes(q) ||
          (d.description || '').toLowerCase().includes(q) ||
          d.stageLabel.toLowerCase().includes(q)
      )
      .sort(SORTS[sort].fn);
  }, [designs, filter, query, sort]);

  const recent = designs.slice(0, 4);

  async function handleAction(action, design) {
    if (action === 'open') router.push(`/student/designs/${design.id}`);
    if (action === 'edit') router.push(`/student/designs/${design.id}?tab=2d`);
    if (['rename', 'delete', 'versions'].includes(action)) setDialog({ type: action, design });
    if (action === 'duplicate') {
      setBusyId(design.id);
      setNotice('');
      try {
        await apiJson(`/api/designs/${design.id}/duplicate`, { method: 'POST' });
        setNotice(`Duplicated "${design.name}".`);
        router.refresh();
      } catch (error) {
        setNotice(error.message);
      } finally {
        setBusyId(null);
      }
    }
  }

  function closeAndRefresh(message) {
    setDialog(null);
    if (message) setNotice(message);
    router.refresh();
  }

  return (
    <div className={styles.stack}>
      <section className={styles.pageHeader}>
        <div>
          <span className={styles.eyebrow}>2D &amp; 3D Garment Portfolio</span>
          <h1 className={styles.heading}>My Designs</h1>
          <p className={styles.copy}>
            Turn your own sketches into refined 2D designs and interactive 3D garments. Your
            original uploads are kept unchanged, and every edit is saved as a new version.
          </p>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.btn} onClick={() => setNewDesignSource('REFERENCE_IMAGE')} disabled={!storage.ready}>
            <ImagePlus size={15} /> Upload Reference
          </button>
          <button type="button" className={styles.btn} onClick={() => setNewDesignSource('ORIGINAL_SKETCH')} disabled={!storage.ready}>
            <UploadCloud size={15} /> Upload Sketch
          </button>
          <button type="button" className={styles.btnPrimary} onClick={() => setNewDesignSource('ORIGINAL_SKETCH')} disabled={!storage.ready}>
            <Plus size={15} /> Create New Design
          </button>
        </div>
      </section>

      <StatusTiles storage={storage} ai={ai} />

      {!storage.ready ? (
        <div className={styles.bannerWarn} role="status">
          <AlertCircle size={16} />
          <span>
            Design uploads are disabled on this deployment because permanent storage is not
            connected yet. {storage.message}
          </span>
        </div>
      ) : null}

      {notice ? (
        <div className={styles.banner} role="status">
          <span>{notice}</span>
        </div>
      ) : null}

      {designs.length > 0 && filter === 'ALL' && !query ? (
        <section className={styles.section} aria-labelledby="recent-heading">
          <div className={styles.sectionHeader}>
            <h2 id="recent-heading" className={styles.subheading}>Recent Designs</h2>
          </div>
          <div className={styles.recentStrip}>
            {recent.map((design) => (
              <Link key={design.id} href={`/student/designs/${design.id}`} className={styles.recentItem}>
                <span className={styles.recentThumb}>
                  {design.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={design.thumbnailUrl} alt="" loading="lazy" />
                  ) : (
                    <Shirt size={20} />
                  )}
                </span>
                <span className={styles.recentText}>
                  <strong>{design.name}</strong>
                  <span>{design.stageLabel} &middot; {formatDateTime(design.updatedAt)}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className={styles.section} aria-labelledby="all-heading">
        <h2 id="all-heading" className={styles.visuallyHidden}>All designs</h2>
        <div className={styles.toolbar}>
          <div className={styles.segmented} role="tablist" aria-label="Filter designs">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                role="tab"
                aria-selected={filter === f.value}
                className={filter === f.value ? styles.segmentActive : styles.segment}
                onClick={() => setFilter(f.value)}
              >
                {f.label} <span className={styles.count}>{counts[f.value]}</span>
              </button>
            ))}
          </div>
          <div className={styles.headerActions} style={{ flex: '1 1 320px', justifyContent: 'flex-end' }}>
            <label className={styles.searchBox}>
              <Search size={15} />
              <span className={styles.visuallyHidden}>Search designs</span>
              <input
                className={styles.input}
                type="search"
                placeholder="Search designs..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <label>
              <span className={styles.visuallyHidden}>Sort designs</span>
              <select className={styles.select} value={sort} onChange={(e) => setSort(e.target.value)}>
                {Object.entries(SORTS).map(([value, { label }]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {designs.length === 0 ? (
          <div className={styles.emptyCard}>
            <Shirt size={34} strokeWidth={1.2} />
            <h3 className={styles.subheading}>Start your first garment design</h3>
            <p className={styles.copy}>
              Upload a hand-drawn sketch, a digital illustration or a garment photograph to begin.
            </p>
            <button type="button" className={styles.btnPrimary} onClick={() => setNewDesignSource('ORIGINAL_SKETCH')} disabled={!storage.ready}>
              <Plus size={15} /> Create New Design
            </button>
          </div>
        ) : visible.length === 0 ? (
          <div className={styles.emptyCard}>
            <Search size={26} />
            <p className={styles.copy}>No designs match these filters.</p>
          </div>
        ) : (
          <div className={styles.grid}>
            {visible.map((design) => (
              <div key={design.id} style={{ opacity: busyId === design.id ? 0.6 : 1 }}>
                <DesignCard design={design} onAction={handleAction} />
              </div>
            ))}
          </div>
        )}
      </section>

      {newDesignSource ? (
        <NewDesignDialog initialSource={newDesignSource} onClose={() => setNewDesignSource(null)} />
      ) : null}
      {dialog?.type === 'rename' ? (
        <RenameDialog design={dialog.design} onClose={() => setDialog(null)} onDone={() => closeAndRefresh('Design renamed.')} />
      ) : null}
      {dialog?.type === 'delete' ? (
        <DeleteDialog design={dialog.design} onClose={() => setDialog(null)} onDone={() => closeAndRefresh('Design deleted permanently.')} />
      ) : null}
      {dialog?.type === 'versions' ? (
        <VersionsDialog design={dialog.design} onClose={() => setDialog(null)} />
      ) : null}
    </div>
  );
}
