'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Columns2,
  Layers,
  PenTool,
  RotateCcw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { apiJson, uploadFile } from '../client-api';
import { VersionBadges } from './VersionHistory';
import styles from '../Designs.module.css';
import ws from './Workspace.module.css';

const ImageEditor2D = dynamic(() => import('./ImageEditor2D'), {
  ssr: false,
  loading: () => <div className={ws.imageFrame}><p className={styles.muted}>Loading editor...</p></div>,
});

const CATEGORIES = [
  'Kurti', 'Kurta', 'Saree blouse', 'Lehenga', 'Anarkali', 'Salwar suit', 'Dress', 'Gown',
  'Top / Blouse', 'Shirt', 'T-shirt', 'Jacket', 'Coat', 'Skirt', 'Trousers', 'Jumpsuit',
];

const EDIT_EXAMPLES = [
  'Change the sleeve into a full sleeve.',
  'Make the neckline round.',
  'Add embroidery along the lower border.',
  'Change the fabric appearance to silk.',
  'Make the waistline slightly fitted.',
  'Add two pockets on the front.',
  'Change the base color to dark maroon.',
  'Make the design more suitable for a formal occasion.',
];

const ACTIVE = ['QUEUED', 'RUNNING', 'FINALIZING'];

function AiNotConfigured({ status }) {
  return (
    <div className={styles.bannerWarn} role="status">
      <AlertCircle size={16} />
      <span>
        {status.message}{' '}
        {status.missing?.length ? <>Required: <code>{status.missing.join(', ')}</code>.</> : null}
      </span>
    </div>
  );
}

export default function TwoDStudio({ design, fabrics, ai, activeJob, trackJob, refreshDesign, goTo, focusVersionId }) {
  const originals = design.versions.filter((v) => v.stage === 'ORIGINAL');
  const versions2d = design.versions.filter((v) => v.stage === 'TWO_D');
  const selectable = useMemo(() => [...originals, ...versions2d].reverse(), [originals, versions2d]);

  const initialSelection =
    (focusVersionId && selectable.find((v) => v.id === focusVersionId)?.id) ||
    versions2d[versions2d.length - 1]?.id ||
    originals[0]?.id ||
    null;
  const [selectedId, setSelectedId] = useState(initialSelection);
  const [mode, setMode] = useState(versions2d.length ? 'edit' : 'compare');
  const [category, setCategory] = useState('');
  const [customCategory, setCustomCategory] = useState('');
  const [notes, setNotes] = useState(design.description || '');
  const [colors, setColors] = useState('');
  const [fabricId, setFabricId] = useState('');
  const [view, setView] = useState('front');
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null); // { type, text }
  const [lastResult, setLastResult] = useState(null);

  useEffect(() => {
    if (!selectable.some((v) => v.id === selectedId)) setSelectedId(initialSelection);
  }, [selectable, selectedId, initialSelection]);

  const selected = selectable.find((v) => v.id === selectedId) || null;
  const jobRunning = Boolean(activeJob && ACTIVE.includes(activeJob.status));
  const aiReady = ai.twoD.ready;
  const isApproved = selected && selected.id === design.approvedVersionId;

  async function runJob(startRequest) {
    setBusy(true);
    setMessage(null);
    try {
      const { job } = await startRequest();
      const final = await trackJob(job);
      if (final?.status === 'SUCCEEDED' && final.resultVersionId) {
        setSelectedId(final.resultVersionId);
        setLastResult({ versionId: final.resultVersionId, sourceVersionId: final.sourceVersionId, jobType: final.jobType });
        setMode('compare');
      } else if (final?.status === 'FAILED') {
        setMessage({ type: 'error', text: final.errorMessage || 'The AI job failed.' });
      }
      return final;
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
      return null;
    } finally {
      setBusy(false);
    }
  }

  function generate() {
    const chosenCategory = category === '__custom' ? customCategory.trim() : category;
    runJob(() =>
      apiJson(`/api/designs/${design.id}/generate-2d`, {
        method: 'POST',
        body: {
          sourceVersionId: originals[0]?.id,
          view,
          category: chosenCategory,
          notes,
          colors,
          fabricMaterialId: fabricId || null,
        },
      })
    );
  }

  function aiEdit(event) {
    event?.preventDefault();
    if (!selected || selected.stage !== 'TWO_D') return;
    runJob(() =>
      apiJson(`/api/designs/${design.id}/edit-2d`, {
        method: 'POST',
        body: { sourceVersionId: selected.id, instruction: instruction.trim() },
      })
    ).then((final) => {
      if (final?.status === 'SUCCEEDED') setInstruction('');
    });
  }

  async function saveManual({ imageBlob, docBlob, description }) {
    setBusy(true);
    setMessage(null);
    try {
      const imageFile = new File([imageBlob], 'manual-edit.png', { type: 'image/png' });
      const docFile = new File([docBlob], 'editor-document.json', { type: 'application/json' });
      const [imageUploadToken, editorUploadToken] = await Promise.all([
        uploadFile(imageFile, 'TWO_D_DESIGN').promise,
        uploadFile(docFile, 'EDITOR_DOCUMENT').promise,
      ]);
      const { version } = await apiJson(`/api/designs/${design.id}/versions`, {
        method: 'POST',
        body: { sourceVersionId: selected.id, imageUploadToken, editorUploadToken, description },
      });
      await refreshDesign();
      setSelectedId(version.id);
      setMessage({ type: 'ok', text: 'Manual edit saved as a new version.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function revertLastResult() {
    if (!lastResult) return;
    const source = design.versions.find((v) => v.id === lastResult.sourceVersionId);
    setBusy(true);
    try {
      if (source?.stage === 'TWO_D') {
        const { version } = await apiJson(`/api/designs/${design.id}/versions/${source.id}/restore`, { method: 'POST' });
        await refreshDesign();
        setSelectedId(version.id);
        setMessage({ type: 'ok', text: `Reverted to v${source.versionNumber}. The AI result is still kept in history.` });
      } else {
        setSelectedId(source?.id || originals[0]?.id);
        setMessage({ type: 'ok', text: 'Back to your original. The AI result remains in version history.' });
      }
      setLastResult(null);
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function approve() {
    if (!selected || selected.stage !== 'TWO_D') return;
    setBusy(true);
    try {
      await apiJson(`/api/designs/${design.id}/approve`, { method: 'POST', body: { versionId: selected.id } });
      await refreshDesign();
      goTo('3d');
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
      setBusy(false);
    }
  }

  const original = originals[0];
  const resultVersion = lastResult ? design.versions.find((v) => v.id === lastResult.versionId) : null;

  return (
    <div className={ws.studioGrid}>
      {/* Left: versions */}
      <div className={ws.panel}>
        <span className={ws.panelTitle}><Layers size={15} /> Versions</span>
        <div className={ws.miniVersions}>
          {selectable.map((version) => (
            <button
              key={version.id}
              type="button"
              className={version.id === selectedId ? ws.miniVersionActive : ws.miniVersion}
              onClick={() => setSelectedId(version.id)}
            >
              <span className={ws.miniThumb}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {version.asset ? <img src={version.asset.url} alt="" loading="lazy" /> : null}
              </span>
              <span className={ws.miniText}>
                v{version.versionNumber} &middot; {version.versionLabel}
                <VersionBadges version={version} approvedVersionId={design.approvedVersionId} />
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Centre: compare / editor */}
      <div className={styles.stack} style={{ gap: 12, minWidth: 0 }}>
        <div className={styles.toolbar}>
          <div className={styles.segmented}>
            <button type="button" className={mode === 'compare' ? styles.segmentActive : styles.segment} onClick={() => setMode('compare')}>
              <Columns2 size={13} /> Review
            </button>
            <button type="button" className={mode === 'edit' ? styles.segmentActive : styles.segment} onClick={() => setMode('edit')} disabled={!selected}>
              <PenTool size={13} /> Manual Edit
            </button>
          </div>
          {selected ? (
            <span className={styles.muted}>
              Viewing v{selected.versionNumber} &middot; {selected.versionLabel}
            </span>
          ) : null}
        </div>

        {message ? (
          <div className={message.type === 'error' ? styles.bannerError : styles.bannerOk} role="status">
            {message.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
            <span>{message.text}</span>
          </div>
        ) : null}

        {resultVersion && resultVersion.id === selectedId ? (
          <div className={styles.bannerWarn} role="status">
            <Sparkles size={16} />
            <span style={{ flex: 1 }}>
              Review the AI result (saved as v{resultVersion.versionNumber}). Check that it still matches your design
              {resultVersion.generationMetadata?.inferred ? ' - the back view is an AI assumption and must be confirmed' : ''}.
            </span>
            <button type="button" className={`${styles.btn} ${styles.btnSmall}`} onClick={() => setLastResult(null)}>Keep</button>
            <button type="button" className={`${styles.btnGhost} ${styles.btnSmall}`} onClick={revertLastResult} disabled={busy}>
              <RotateCcw size={12} /> Revert
            </button>
          </div>
        ) : null}

        {selected?.generationMetadata?.inferenceNote ? (
          <div className={styles.bannerWarn}><AlertCircle size={16} /><span>{selected.generationMetadata.inferenceNote}</span></div>
        ) : null}

        {mode === 'edit' && selected?.asset ? (
          <ImageEditor2D
            key={selected.id}
            baseImageUrl={selected.asset.url}
            editorDocUrl={selected.editorAsset?.url || null}
            versionLabel={`v${selected.versionNumber}`}
            onSave={saveManual}
            saving={busy}
          />
        ) : (
          <div className={ws.compare}>
            <div className={ws.imageFrame}>
              <span className={`${styles.badgeDark} ${ws.compareLabel}`}>Original</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {original?.asset ? <img src={original.asset.url} alt="Original upload" /> : null}
            </div>
            <div className={ws.imageFrame}>
              <span className={`${styles.badgeAi} ${ws.compareLabel}`}>
                {selected && selected.stage !== 'ORIGINAL' ? `v${selected.versionNumber}` : 'No 2D version yet'}
              </span>
              {selected && selected.stage !== 'ORIGINAL' && selected.asset ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={selected.asset.url} alt={selected.versionLabel} />
              ) : (
                <p className={styles.muted} style={{ padding: 24, textAlign: 'center' }}>
                  Run AI 2D conversion to create a refined design from your original.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right: AI generation, AI edit, approval */}
      <div className={ws.sideColumn}>
        <div className={ws.panel}>
          <span className={ws.panelTitle}><Sparkles size={15} /> AI 2D Conversion</span>
          {!aiReady ? <AiNotConfigured status={ai.twoD} /> : null}
          <div className={styles.field}>
            <label className={styles.label} htmlFor="gen-category">Garment category</label>
            <select id="gen-category" className={styles.select} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Detect from sketch</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              <option value="__custom">Other...</option>
            </select>
            {category === '__custom' ? (
              <input className={styles.input} style={{ marginTop: 6 }} placeholder="Garment category" value={customCategory} maxLength={80} onChange={(e) => setCustomCategory(e.target.value)} />
            ) : null}
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="gen-notes">Design notes (optional)</label>
            <textarea id="gen-notes" className={styles.textarea} value={notes} maxLength={600} onChange={(e) => setNotes(e.target.value)} placeholder="Details that are hard to see in the sketch" />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="gen-colors">Colour preferences</label>
            <input id="gen-colors" className={styles.input} value={colors} maxLength={200} onChange={(e) => setColors(e.target.value)} placeholder="e.g. ivory body, gold border" />
          </div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="gen-fabric">Fabric (optional)</label>
            <select id="gen-fabric" className={styles.select} value={fabricId} onChange={(e) => setFabricId(e.target.value)}>
              <option value="">Not specified</option>
              {fabrics.map((f) => <option key={f.id} value={f.id}>{f.name}{f.isOwn ? ' (custom)' : ''}</option>)}
            </select>
          </div>
          <div className={styles.segmented} role="radiogroup" aria-label="View">
            <button type="button" role="radio" aria-checked={view === 'front'} className={view === 'front' ? styles.segmentActive : styles.segment} onClick={() => setView('front')}>Front view</button>
            <button type="button" role="radio" aria-checked={view === 'back'} className={view === 'back' ? styles.segmentActive : styles.segment} onClick={() => setView('back')}>Back view</button>
          </div>
          {view === 'back' ? (
            <p className={styles.hint}>
              If your sketch shows only the front, the back view is an AI-generated assumption and will be labelled for you to confirm.
            </p>
          ) : null}
          <button type="button" className={styles.btnPrimary} disabled={!aiReady || busy || jobRunning || !original} onClick={generate}>
            <Wand2 size={14} /> {versions2d.length ? 'Generate Again' : 'Generate 2D Design'}
          </button>
          <p className={styles.hint}>Each result is saved as a new version. Your original is never changed.</p>
        </div>

        <form className={ws.panel} onSubmit={aiEdit}>
          <span className={ws.panelTitle}><Wand2 size={15} /> AI Prompt Edit</span>
          {selected?.stage !== 'TWO_D' ? (
            <p className={styles.muted}>Select a 2D version to edit it with AI.</p>
          ) : null}
          <textarea
            className={styles.textarea}
            value={instruction}
            maxLength={1000}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="Describe one change, e.g. Make the neckline round."
            disabled={!aiReady || selected?.stage !== 'TWO_D'}
            aria-label="AI edit instruction"
          />
          <div className={ws.chips}>
            {EDIT_EXAMPLES.map((example) => (
              <button key={example} type="button" className={ws.chip} onClick={() => setInstruction(example)}>
                {example}
              </button>
            ))}
          </div>
          <button
            type="submit"
            className={styles.btnPrimary}
            disabled={!aiReady || busy || jobRunning || selected?.stage !== 'TWO_D' || instruction.trim().length < 3}
          >
            <Sparkles size={14} /> Apply AI Edit
          </button>
        </form>

        <div className={ws.panelDark}>
          <span className={styles.eyebrow}>Approval</span>
          {isApproved ? (
            <p style={{ fontSize: '0.88rem' }}><CheckCircle2 size={14} /> v{selected.versionNumber} is approved for 3D.</p>
          ) : (
            <p style={{ fontSize: '0.86rem', color: 'var(--color-text-on-dark-muted)' }}>
              Approve the 2D version you want converted into a 3D garment.
            </p>
          )}
          <button
            type="button"
            className={styles.btnPrimary}
            style={{ background: 'var(--color-champagne)', borderColor: 'var(--color-champagne)', color: 'var(--color-espresso)', whiteSpace: 'normal', height: 'auto', minHeight: 40, padding: '8px 14px' }}
            disabled={busy || jobRunning || selected?.stage !== 'TWO_D'}
            onClick={isApproved ? () => goTo('3d') : approve}
          >
            {isApproved ? 'Go to 3D Studio' : 'Approve 2D Design & Proceed to 3D'} <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
