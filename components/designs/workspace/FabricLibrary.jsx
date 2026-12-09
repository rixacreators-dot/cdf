'use client';

import { useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Plus, Search, Sparkles, Trash2, UploadCloud } from 'lucide-react';
import { apiJson, IMAGE_TYPES, uploadFile } from '../client-api';
import Dialog from '../Dialog';
import { swatchStyle } from './fabric-materials';
import styles from '../Designs.module.css';
import ws from './Workspace.module.css';

const PROPERTY_ROWS = [
  ['category', 'Category'],
  ['composition', 'Fibre composition'],
  ['weaveType', 'Weave type'],
  ['knitType', 'Knit type'],
  ['gsm', 'GSM (g/m²)'],
  ['thicknessMm', 'Thickness (mm)'],
  ['stretch', 'Stretch'],
  ['elasticity', 'Elasticity'],
  ['flexibility', 'Flexibility'],
  ['stiffness', 'Stiffness'],
  ['roughness', 'Surface roughness'],
  ['surfaceTexture', 'Surface texture'],
  ['transparency', 'Transparency'],
  ['drapeProperties', 'Drape'],
  ['shrinkage', 'Shrinkage'],
  ['sourceInfo', 'Source & verification notes'],
];

const VERIFICATION_LABEL = {
  NOT_MEASURED: 'Not measured',
  SUPPLIER_STATED: 'Supplier stated',
  STAFF_VERIFIED: 'Staff verified',
  LAB_MEASURED: 'Lab measured',
};

const MAP_TYPES = [
  ['SWATCH', 'Reference photo / swatch'],
  ['ALBEDO', 'Albedo (base colour) map'],
  ['NORMAL', 'Normal map'],
  ['ROUGHNESS', 'Roughness map'],
  ['METALLIC', 'Metallic map'],
  ['AMBIENT_OCCLUSION', 'Ambient occlusion map'],
];

const TEXT_FIELDS = ['composition', 'weaveType', 'knitType', 'stretch', 'elasticity', 'flexibility', 'stiffness', 'roughness', 'surfaceTexture', 'transparency', 'drapeProperties', 'shrinkage'];

function CreateFabricDialog({ onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', category: '', gsm: '', thicknessMm: '', sourceInfo: '', verificationStatus: 'NOT_MEASURED', color: '#e8e0d4', weave: 'plain', renderRoughness: 0.8, sheen: 0.3, opacity: 1 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (event) => setForm((f) => ({ ...f, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = {
        name: form.name,
        category: form.category,
        gsm: form.gsm ? Number(form.gsm) : null,
        thicknessMm: form.thicknessMm ? Number(form.thicknessMm) : null,
        sourceInfo: form.sourceInfo,
        verificationStatus: form.verificationStatus,
        renderPreset: { color: form.color, weave: form.weave, roughness: Number(form.renderRoughness), sheen: Number(form.sheen), opacity: Number(form.opacity) },
      };
      TEXT_FIELDS.forEach((field) => {
        body[field] = form[field] || null;
      });
      const { fabric } = await apiJson('/api/fabrics', { method: 'POST', body });
      onCreated(fabric);
    } catch (createError) {
      setError(createError.message);
      setBusy(false);
    }
  }

  return (
    <Dialog
      wide
      eyebrow="Fabric library"
      title="Add a custom fabric"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className={styles.btnGhost} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="fabric-form" className={styles.btnPrimary} disabled={busy || form.name.trim().length < 2 || form.category.trim().length < 2}>
            {busy ? 'Saving...' : 'Add Fabric'}
          </button>
        </>
      }
    >
      <form id="fabric-form" onSubmit={submit} className={styles.stack} style={{ gap: 14 }}>
        <div className={styles.bannerWarn}>
          <Info size={16} />
          <span>Only enter values you have measured or that a supplier states. Leave anything unknown blank; it will show as &ldquo;Not measured&rdquo;.</span>
        </div>
        <div className={styles.fieldGrid}>
          <div className={styles.field}><label className={styles.label} htmlFor="f-name">Fabric name *</label><input id="f-name" className={styles.input} value={form.name} maxLength={80} onChange={set('name')} /></div>
          <div className={styles.field}><label className={styles.label} htmlFor="f-category">Category *</label><input id="f-category" className={styles.input} value={form.category} maxLength={60} onChange={set('category')} placeholder="e.g. Silk, Custom blend" /></div>
          <div className={styles.field}><label className={styles.label} htmlFor="f-gsm">GSM</label><input id="f-gsm" type="number" min="1" step="any" className={styles.input} value={form.gsm} onChange={set('gsm')} /></div>
          <div className={styles.field}><label className={styles.label} htmlFor="f-thick">Thickness (mm)</label><input id="f-thick" type="number" min="0.01" step="any" className={styles.input} value={form.thicknessMm} onChange={set('thicknessMm')} /></div>
          {TEXT_FIELDS.map((field) => (
            <div key={field} className={styles.field}>
              <label className={styles.label} htmlFor={`f-${field}`}>{PROPERTY_ROWS.find(([k]) => k === field)?.[1]}</label>
              <input id={`f-${field}`} className={styles.input} value={form[field] || ''} maxLength={200} onChange={set(field)} />
            </div>
          ))}
          <div className={styles.field}>
            <label className={styles.label} htmlFor="f-verify">Data source</label>
            <select id="f-verify" className={styles.select} value={form.verificationStatus} onChange={set('verificationStatus')}>
              <option value="NOT_MEASURED">Not measured</option>
              <option value="SUPPLIER_STATED">Supplier stated</option>
            </select>
          </div>
        </div>
        <div className={styles.field}><label className={styles.label} htmlFor="f-source">Source &amp; verification notes</label><textarea id="f-source" className={styles.textarea} value={form.sourceInfo} maxLength={1000} onChange={set('sourceInfo')} placeholder="Supplier, label, test method..." /></div>
        <span className={styles.label}>3D preview appearance (visual only)</span>
        <div className={styles.fieldGrid}>
          <div className={styles.field}><label className={styles.label} htmlFor="f-color">Colour</label><input id="f-color" type="color" className={ws.colorInput} value={form.color} onChange={set('color')} /></div>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="f-weave">Preview weave</label>
            <select id="f-weave" className={styles.select} value={form.weave} onChange={set('weave')}>
              {['plain', 'twill', 'satin', 'knit', 'pile', 'sheer'].map((w) => <option key={w} value={w}>{w}</option>)}
            </select>
          </div>
        </div>
        {error ? <div className={styles.bannerError}><AlertCircle size={16} />{error}</div> : null}
      </form>
    </Dialog>
  );
}

export default function FabricLibrary({ fabrics, ai, refreshFabrics, trackJob, activeJob }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');
  const [selectedId, setSelectedId] = useState(fabrics[0]?.id || null);
  const [showCreate, setShowCreate] = useState(false);
  const [mapType, setMapType] = useState('SWATCH');
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const fileRef = useRef(null);

  const categories = useMemo(() => ['ALL', ...new Set(fabrics.map((f) => f.category))], [fabrics]);
  const visible = fabrics.filter(
    (f) =>
      (category === 'ALL' || f.category === category) &&
      (!query || `${f.name} ${f.category}`.toLowerCase().includes(query.toLowerCase()))
  );
  const selected = fabrics.find((f) => f.id === selectedId) || null;
  const jobRunning = Boolean(activeJob && ['QUEUED', 'RUNNING', 'FINALIZING'].includes(activeJob.status));

  async function uploadTexture(file) {
    if (!file || !selected) return;
    if (!IMAGE_TYPES.includes(file.type)) {
      setMessage({ type: 'error', text: 'Please choose a PNG, JPG or WebP image.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    setProgress(0);
    try {
      const uploadToken = await uploadFile(file, mapType === 'SWATCH' ? 'FABRIC_SWATCH' : 'TEXTURE_MAP', { onProgress: setProgress }).promise;
      await apiJson(`/api/fabrics/${selected.id}/textures`, { method: 'POST', body: { uploadToken, mapType } });
      await refreshFabrics();
      setMessage({ type: 'ok', text: 'Texture uploaded.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function generateTexture() {
    setBusy(true);
    setMessage(null);
    try {
      const { job } = await apiJson(`/api/fabrics/${selected.id}/generate-texture`, { method: 'POST' });
      const final = await trackJob(job);
      if (final?.status === 'SUCCEEDED') setMessage({ type: 'ok', text: 'AI texture generated and added as an albedo map.' });
      else if (final?.status === 'FAILED') setMessage({ type: 'error', text: final.errorMessage });
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function removeFabric() {
    if (!window.confirm(`Delete the custom fabric "${selected.name}" and its textures?`)) return;
    setBusy(true);
    try {
      await apiJson(`/api/fabrics/${selected.id}`, { method: 'DELETE' });
      const fresh = await refreshFabrics();
      setSelectedId(fresh[0]?.id || null);
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={ws.fabricLayout}>
      <div className={ws.panel}>
        <div className={styles.toolbar}>
          <label className={styles.searchBox}>
            <Search size={15} />
            <span className={styles.visuallyHidden}>Search fabrics</span>
            <input className={styles.input} type="search" placeholder="Search fabrics..." value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <select className={styles.select} style={{ width: 'auto' }} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">
            {categories.map((c) => <option key={c} value={c}>{c === 'ALL' ? 'All categories' : c}</option>)}
          </select>
          <button type="button" className={styles.btnPrimary} onClick={() => setShowCreate(true)}>
            <Plus size={14} /> Custom Fabric
          </button>
        </div>
        <div className={ws.swatchGrid} style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))' }}>
          {visible.map((fabric) => (
            <button key={fabric.id} type="button" className={fabric.id === selectedId ? ws.swatchActive : ws.swatch} onClick={() => setSelectedId(fabric.id)}>
              <span className={ws.swatchTile} style={swatchStyle(fabric)} />
              <strong style={{ fontSize: '0.78rem', color: 'var(--color-espresso)' }}>{fabric.name}</strong>
              <span>{fabric.isOwn ? 'Custom' : fabric.category}</span>
            </button>
          ))}
        </div>
        <div className={styles.banner}>
          <Info size={16} />
          <span>
            Textures make fabrics look realistic in 3D, but they do not reproduce real fabric physics. Weight,
            stretch, stiffness and drape are shown only where they were measured or supplied, and are not simulated.
          </span>
        </div>
      </div>

      {selected ? (
        <div className={ws.sideColumn}>
          <div className={ws.panel}>
            <div className={styles.sectionHeader}>
              <span className={ws.panelTitle}>{selected.name}</span>
              <span className={selected.verificationStatus === 'NOT_MEASURED' ? styles.badge : styles.badgeOk}>
                {VERIFICATION_LABEL[selected.verificationStatus]}
              </span>
            </div>
            <span className={ws.swatchTile} style={{ ...swatchStyle(selected), height: 120, aspectRatio: 'auto' }} />
            <table className={ws.propTable}>
              <tbody>
                {PROPERTY_ROWS.map(([key, label]) => (
                  <tr key={key}>
                    <th>{label}</th>
                    <td>{selected[key] === null || selected[key] === undefined || selected[key] === '' ? <span className={ws.notMeasured}>Not measured</span> : String(selected[key])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {selected.isOwn ? (
              <button type="button" className={`${styles.btnGhost} ${styles.btnSmall}`} onClick={removeFabric} disabled={busy}>
                <Trash2 size={13} /> Delete custom fabric
              </button>
            ) : (
              <p className={styles.hint}>System category entry. Create a custom fabric to add your own swatches and measurements.</p>
            )}
          </div>

          <div className={ws.panel}>
            <span className={ws.panelTitle}>Textures &amp; material maps</span>
            {selected.textures.length === 0 ? (
              <p className={styles.muted}>No uploaded textures. The 3D viewer uses a procedural {selected.renderPreset?.weave || 'plain'} weave preview.</p>
            ) : (
              <div className={ws.swatchGrid}>
                {selected.textures.map((texture) => (
                  <a key={texture.id} className={ws.swatch} href={texture.url} target="_blank" rel="noreferrer">
                    <span className={ws.swatchTile} style={{ backgroundImage: `url(${texture.url})` }} />
                    {texture.mapType.toLowerCase().replace('_', ' ')}
                    {texture.aiGenerated ? <span className={styles.badgeAi}>AI</span> : null}
                  </a>
                ))}
              </div>
            )}
            {selected.isOwn ? (
              <>
                <div className={styles.field}>
                  <label className={styles.label} htmlFor="map-type">Upload as</label>
                  <select id="map-type" className={styles.select} value={mapType} onChange={(e) => setMapType(e.target.value)}>
                    {MAP_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </div>
                <button type="button" className={styles.btn} onClick={() => fileRef.current?.click()} disabled={busy}>
                  <UploadCloud size={14} /> {progress !== null ? `Uploading ${progress}%` : 'Upload Image'}
                </button>
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className={styles.visuallyHidden} onChange={(e) => { uploadTexture(e.target.files?.[0]); e.target.value = ''; }} />
                <button
                  type="button"
                  className={styles.btnPrimary}
                  onClick={generateTexture}
                  disabled={busy || jobRunning || !ai.twoD.ready || !selected.textures.some((t) => t.mapType === 'SWATCH')}
                  title={!ai.twoD.ready ? ai.twoD.message : undefined}
                >
                  <Sparkles size={14} /> AI Seamless Texture from Photo
                </button>
                {!ai.twoD.ready ? <p className={styles.hint}>{ai.twoD.message}</p> : null}
              </>
            ) : null}
            {message ? (
              <div className={message.type === 'error' ? styles.bannerError : styles.bannerOk}>
                {message.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
                <span>{message.text}</span>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {showCreate ? (
        <CreateFabricDialog
          onClose={() => setShowCreate(false)}
          onCreated={async (fabric) => {
            setShowCreate(false);
            await refreshFabrics();
            setSelectedId(fabric.id);
          }}
        />
      ) : null}
    </div>
  );
}
