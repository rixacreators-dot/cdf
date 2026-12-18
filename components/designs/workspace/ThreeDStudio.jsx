'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  ArrowLeft,
  Box,
  Camera,
  CheckCircle2,
  Download,
  Expand,
  Info,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { apiJson, uploadFile } from '../client-api';
import { VersionBadges } from './VersionHistory';
import {
  DEFAULT_MATERIAL_SETTINGS,
  resolveFabricTextures,
  settingsFromFabric,
  swatchStyle,
} from './fabric-materials';
import styles from '../Designs.module.css';
import ws from './Workspace.module.css';

const GarmentViewer = dynamic(() => import('./GarmentViewer'), {
  ssr: false,
  loading: () => <div className={ws.imageFrame}><p className={styles.muted}>Loading 3D viewer...</p></div>,
});

const ACTIVE = ['QUEUED', 'RUNNING', 'FINALIZING'];
const GEOMETRY_WORDS = ['pleat', 'collar', 'neckline', 'neck', 'sleeve', 'length', 'longer', 'shorter', 'pocket', 'ruffle', 'flare', 'fitted', 'silhouette', 'shape', 'hem', 'slit', 'hood', 'layer', 'add a'];
const RETEXTURE_EXAMPLES = [
  'Change the garment to cotton material.',
  'Make the fabric look slightly glossy satin.',
  'Change the garment to dark green.',
  'Add floral embroidery along the lower border.',
];

function Slider({ label, value, min, max, step, onChange, format = (v) => v.toFixed(2) }) {
  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      <div className={ws.sliderRow}>
        <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
        <span className={ws.sliderValue}>{format(value)}</span>
      </div>
    </div>
  );
}

function ImportGlbButton({ onFile, disabled, className = styles.btn, label = 'Import 3D Model' }) {
  const inputRef = useRef(null);
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
        style={{ display: 'none' }}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) onFile(file);
        }}
      />
      <button
        type="button"
        className={className}
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        <UploadCloud size={14} /> {label}
      </button>
    </>
  );
}

export default function ThreeDStudio({ design, fabrics, ai, activeJob, trackJob, refreshDesign, goTo, focusVersionId }) {
  const viewerRef = useRef(null);
  const versions3d = design.versions.filter((v) => v.stage === 'THREE_D');
  const approved = design.versions.find((v) => v.id === design.approvedVersionId) || null;
  const initial =
    (focusVersionId && versions3d.find((v) => v.id === focusVersionId)?.id) ||
    versions3d[versions3d.length - 1]?.id ||
    null;

  const [selectedId, setSelectedId] = useState(initial);
  const [settings, setSettings] = useState(DEFAULT_MATERIAL_SETTINGS);
  const [fabricId, setFabricId] = useState('');
  const [fabricTextures, setFabricTextures] = useState(null);
  const [textureWarnings, setTextureWarnings] = useState([]);
  const [viewerStatus, setViewerStatus] = useState(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const [texturePrompt, setTexturePrompt] = useState('');
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (!selectedId && initial) setSelectedId(initial);
  }, [initial, selectedId]);

  const selected = versions3d.find((v) => v.id === selectedId) || null;
  const selectedFabric = fabrics.find((f) => f.id === fabricId) || null;
  const jobRunning = Boolean(activeJob && ACTIVE.includes(activeJob.status));

  // Load the saved material for the selected version.
  useEffect(() => {
    const assignment = selected?.materialAssignment;
    if (assignment?.materialProperties) {
      const { note: _note, ...props } = assignment.materialProperties;
      setSettings({ ...DEFAULT_MATERIAL_SETTINGS, ...props });
      setFabricId(assignment.fabricMaterialId || '');
    } else {
      setSettings(DEFAULT_MATERIAL_SETTINGS);
      setFabricId('');
    }
    setViewerStatus(null);
  }, [selected?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Resolve textures whenever the fabric changes.
  useEffect(() => {
    let cancelled = false;
    if (!selectedFabric) {
      setFabricTextures(null);
      setTextureWarnings([]);
      return undefined;
    }
    resolveFabricTextures(selectedFabric).then((textures) => {
      if (cancelled) return;
      setFabricTextures(textures);
      setTextureWarnings(textures.warnings);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedFabric]);

  const viewerSettings = useMemo(
    () => (settings.mode === 'fabric' && !fabricTextures ? { ...settings, mode: 'tint' } : settings),
    [settings, fabricTextures]
  );

  const savedSettingsJson = JSON.stringify(selected?.materialAssignment?.materialProperties ? { ...DEFAULT_MATERIAL_SETTINGS, ...selected.materialAssignment.materialProperties, note: undefined } : DEFAULT_MATERIAL_SETTINGS);
  const dirty =
    JSON.stringify({ ...settings, note: undefined }) !== savedSettingsJson ||
    (fabricId || '') !== (selected?.materialAssignment?.fabricMaterialId || '');

  function update(patch) {
    setSettings((current) => ({ ...current, ...patch }));
  }

  function chooseFabric(fabric) {
    setFabricId(fabric.id);
    setSettings((current) => settingsFromFabric(fabric, current));
  }

  async function startJob(request, successText) {
    setBusy(true);
    setMessage(null);
    try {
      const { job } = await request();
      const final = await trackJob(job);
      if (final?.status === 'SUCCEEDED' && final.resultVersionId) {
        setSelectedId(final.resultVersionId);
        setMessage({ type: 'ok', text: successText });
      } else if (final?.status === 'FAILED') {
        setMessage({ type: 'error', text: final.errorMessage || 'The 3D job failed.' });
      }
      return final;
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
      return null;
    } finally {
      setBusy(false);
    }
  }

  function generate3d() {
    startJob(
      () => apiJson(`/api/designs/${design.id}/generate-3d`, { method: 'POST', body: { texturePrompt } }),
      '3D garment generated and saved as a new version.'
    );
  }

  async function importGlb(file) {
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.glb') && !lowerName.endsWith('.gltf')) {
      setMessage({ type: 'error', text: 'Please select a binary GLB (.glb) or glTF (.gltf) 3D file.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const upload = uploadFile(file, 'THREE_D_MODEL');
      const uploadToken = await upload.promise;
      const { version } = await apiJson(`/api/designs/${design.id}/import-3d`, {
        method: 'POST',
        body: {
          uploadToken,
          description: `Imported 3D garment model (${file.name}).`,
        },
      });
      await refreshDesign();
      if (version?.id) setSelectedId(version.id);
      setMessage({ type: 'ok', text: `Imported ${file.name} as a new 3D version.` });
    } catch (error) {
      setMessage({ type: 'error', text: error.message || 'Could not import this 3D model file.' });
    } finally {
      setBusy(false);
    }
  }

  function retexture(event) {
    event.preventDefault();
    startJob(
      () =>
        apiJson(`/api/designs/${design.id}/retexture-3d`, {
          method: 'POST',
          body: { sourceVersionId: selected.id, instruction: instruction.trim() },
        }),
      'AI retexture saved as a new 3D version. Geometry is unchanged.'
    ).then((final) => {
      if (final?.status === 'SUCCEEDED') setInstruction('');
    });
  }

  async function saveMaterial() {
    setBusy(true);
    setMessage(null);
    try {
      const textureAssetId = settings.mode === 'fabric' && fabricTextures?.albedoAssetId ? fabricTextures.albedoAssetId : null;
      const { version } = await apiJson(`/api/designs/${design.id}/materials`, {
        method: 'POST',
        body: {
          sourceVersionId: selected.id,
          fabricMaterialId: settings.mode === 'fabric' ? fabricId || null : null,
          textureAssetId,
          materialProperties: {
            mode: settings.mode,
            color: settings.color,
            roughness: settings.roughness,
            metalness: settings.metalness,
            sheen: settings.sheen,
            opacity: settings.opacity,
            textureScale: settings.textureScale,
            normalStrength: settings.normalStrength,
            weave: settings.weave,
          },
        },
      });
      await refreshDesign();
      setSelectedId(version.id);
      setMessage({ type: 'ok', text: 'Material saved as a new 3D version.' });
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  }

  function download(blobOrUrl, filename) {
    const link = document.createElement('a');
    link.href = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
    link.download = filename;
    link.click();
    if (typeof blobOrUrl !== 'string') setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  }

  async function exportWithMaterials() {
    try {
      const blob = await viewerRef.current.exportGlb();
      download(blob, `${design.name.replace(/[^\w-]+/g, '-')}-v${selected.versionNumber}-materials.glb`);
    } catch (error) {
      setMessage({ type: 'error', text: `GLB export failed: ${error.message}` });
    }
  }

  const geometryWarning = GEOMETRY_WORDS.some((word) => instruction.toLowerCase().includes(word));

  // ---------- No 3D version yet: generation panel ----------
  if (!selected) {
    return (
      <div className={ws.studioGridTwo}>
        <div className={ws.imageFrame}>
          {approved?.asset ? (
            <>
              <span className={`${styles.badgeOk} ${ws.compareLabel}`}>Approved 2D &middot; v{approved.versionNumber}</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={approved.asset.url} alt="Approved 2D design" />
            </>
          ) : (
            <div className={styles.emptyCard} style={{ border: 'none' }}>
              <Box size={30} />
              <p className={styles.copy}>Approve a 2D design before converting it to 3D.</p>
              <button type="button" className={styles.btn} onClick={() => goTo('2d')}>
                <ArrowLeft size={14} /> Go to 2D Studio
              </button>
            </div>
          )}
        </div>
        <div className={ws.sideColumn}>
          <div className={ws.panel}>
            <span className={ws.panelTitle}><Box size={15} /> AI 3D Garment Generation</span>
            {!ai.threeD.ready ? (
              <div className={styles.bannerWarn}>
                <AlertCircle size={16} />
                <span>
                  {ai.threeD.message} {ai.threeD.missing?.length ? <>Required: <code>{ai.threeD.missing.join(', ')}</code>.</> : null}
                </span>
              </div>
            ) : null}
            <p className={styles.muted}>
              Your approved 2D design is sent to {ai.threeD.providerLabel || 'the 3D provider'}, which returns a real
              textured 3D mesh (GLB). Generation usually takes a few minutes.
            </p>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="texture-prompt">Texture guidance (optional)</label>
              <textarea id="texture-prompt" className={styles.textarea} value={texturePrompt} maxLength={800} onChange={(e) => setTexturePrompt(e.target.value)} placeholder="e.g. soft matte cotton, ivory with gold border" />
            </div>
            <div className={ws.actionRow}>
              <button type="button" className={styles.btnPrimary} disabled={!approved || !ai.threeD.ready || busy || jobRunning} onClick={generate3d}>
                <Sparkles size={14} /> Proceed to 3D Conversion
              </button>
              <ImportGlbButton onFile={importGlb} disabled={busy || jobRunning} />
            </div>
            {message ? (
              <div className={message.type === 'error' ? styles.bannerError : styles.bannerOk}>
                {message.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
                <span>{message.text}</span>
              </div>
            ) : null}
          </div>
          <div className={styles.banner}>
            <Info size={16} />
            <span>
              The 3D model shows shape and surface appearance. It is not a physical cloth simulation: fabric
              weight, stretch and drape are not simulated.
            </span>
          </div>
          <a className={`${styles.btnGhost} ${styles.btnSmall}`} href="/student/designs/viewer-test">
            Test the 3D viewer with a sample fixture (not a garment)
          </a>
        </div>
      </div>
    );
  }

  // ---------- 3D viewer + editing ----------
  return (
    <div className={ws.studioGridTwo}>
      <div className={styles.stack} style={{ gap: 12, minWidth: 0 }}>
        <div className={styles.toolbar}>
          <div className={styles.segmented} aria-label="Camera views">
            {['front', 'back', 'left', 'right'].map((view) => (
              <button key={view} type="button" className={styles.segment} onClick={() => viewerRef.current?.setView(view)}>
                {view === 'left' || view === 'right' ? `${view} side` : view}
              </button>
            ))}
          </div>
          <div className={styles.headerActions}>
            <button type="button" className={`${styles.iconBtn} ${autoRotate ? styles.iconBtnActive : ''}`} onClick={() => setAutoRotate((v) => !v)} title="360° turntable" aria-label="Toggle 360 degree turntable">
              <RefreshCw size={15} />
            </button>
            <button type="button" className={styles.iconBtn} onClick={() => viewerRef.current?.setView('front')} title="Reset camera" aria-label="Reset camera">
              <RotateCcw size={15} />
            </button>
            <button type="button" className={styles.iconBtn} onClick={() => viewerRef.current?.toggleFullscreen()} title="Fullscreen" aria-label="Fullscreen">
              <Expand size={15} />
            </button>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => {
                const shot = viewerRef.current?.screenshot?.();
                if (shot) download(shot, `${design.name}-3d.png`);
              }}
              title="Save PNG snapshot"
              aria-label="Save PNG snapshot"
              disabled={viewerStatus?.status !== 'ready'}
            >
              <Camera size={15} />
            </button>
          </div>
        </div>

        <GarmentViewer
          ref={viewerRef}
          url={selected.asset?.url}
          materialSettings={viewerSettings}
          fabricTextures={fabricTextures}
          autoRotate={autoRotate}
          onStatusChange={setViewerStatus}
        />

        <p className={styles.muted}>
          Drag to rotate 360°, scroll or pinch to zoom, right-drag or two-finger drag to pan.
          {viewerStatus?.status === 'ready' ? ` ${viewerStatus.meshes} mesh(es), ${viewerStatus.vertices.toLocaleString()} vertices.` : ''}
        </p>

        {message ? (
          <div className={message.type === 'error' ? styles.bannerError : styles.bannerOk} role="status">
            {message.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
            <span>{message.text}</span>
          </div>
        ) : null}

        <div className={ws.panel}>
          <div className={ws.panelHead}>
            <span className={ws.panelTitle}><Box size={15} /> 3D Versions</span>
            <ImportGlbButton onFile={importGlb} disabled={busy || jobRunning} className={`${styles.btn} ${styles.btnSmall}`} label="Import .GLB" />
          </div>
          <div className={ws.miniVersions} style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {versions3d.map((version) => (
              <button key={version.id} type="button" className={version.id === selectedId ? ws.miniVersionActive : ws.miniVersion} style={{ gridTemplateColumns: '1fr' }} onClick={() => setSelectedId(version.id)}>
                <span className={ws.miniText}>
                  v{version.versionNumber} &middot; {version.versionLabel}
                  <VersionBadges version={version} approvedVersionId={design.approvedVersionId} />
                </span>
              </button>
            ))}
          </div>
          {selected.generationMetadata?.geometryChanged === false ? (
            <p className={styles.hint}>This version shares its geometry with an earlier version; only surface appearance changed.</p>
          ) : null}
        </div>
      </div>

      <div className={ws.sideColumn}>
        <div className={ws.panel}>
          <span className={ws.panelTitle}><Palette size={15} /> Material</span>
          <div className={styles.segmented}>
            {[
              ['original', 'AI texture'],
              ['tint', 'Tint'],
              ['fabric', 'Fabric'],
            ].map(([mode, label]) => (
              <button key={mode} type="button" className={settings.mode === mode ? styles.segmentActive : styles.segment} onClick={() => update({ mode })}>
                {label}
              </button>
            ))}
          </div>

          {settings.mode === 'fabric' ? (
            <>
              <div className={ws.swatchGrid}>
                {fabrics.map((fabric) => (
                  <button key={fabric.id} type="button" className={fabric.id === fabricId ? ws.swatchActive : ws.swatch} onClick={() => chooseFabric(fabric)} title={fabric.name}>
                    <span className={ws.swatchTile} style={swatchStyle(fabric)} />
                    {fabric.name}
                  </button>
                ))}
              </div>
              {selectedFabric && fabricTextures?.procedural ? (
                <p className={styles.hint}>Procedural weave preview. Upload a real swatch or texture in the Fabric Library for photographic detail.</p>
              ) : null}
              {!fabricId ? <p className={styles.hint}>Choose a fabric to preview it on the garment.</p> : null}
              <p className={styles.hint}>Fabric textures are mapped onto the model&apos;s existing UV layout, so seams may be visible.</p>
            </>
          ) : null}

          {settings.mode !== 'original' ? (
            <>
              <div className={styles.field}>
                <span className={styles.label}>Colour</span>
                <input type="color" className={ws.colorInput} value={settings.color} onChange={(e) => update({ color: e.target.value })} aria-label="Material colour" />
              </div>
              <Slider label="Roughness" value={settings.roughness} min={0} max={1} step={0.01} onChange={(roughness) => update({ roughness })} />
              <Slider label="Reflectivity (metalness)" value={settings.metalness} min={0} max={1} step={0.01} onChange={(metalness) => update({ metalness })} />
              <Slider label="Sheen" value={settings.sheen} min={0} max={1} step={0.01} onChange={(sheen) => update({ sheen })} />
              <Slider label="Opacity" value={settings.opacity} min={0.2} max={1} step={0.01} onChange={(opacity) => update({ opacity })} />
              {settings.mode === 'fabric' ? (
                <>
                  <Slider label="Texture scale" value={settings.textureScale} min={0.5} max={30} step={0.5} onChange={(textureScale) => update({ textureScale })} format={(v) => `${v}×`} />
                  <Slider label="Surface relief" value={settings.normalStrength} min={0} max={2} step={0.05} onChange={(normalStrength) => update({ normalStrength })} />
                </>
              ) : null}
            </>
          ) : (
            <p className={styles.muted}>Showing the textures produced by AI generation.</p>
          )}
          {textureWarnings.map((warning) => (
            <div key={warning} className={styles.bannerWarn}><AlertCircle size={15} /><span>{warning}</span></div>
          ))}
          <div className={styles.headerActions}>
            <button type="button" className={styles.btnGhost} onClick={() => { setSettings(DEFAULT_MATERIAL_SETTINGS); setFabricId(''); }} disabled={busy}>
              <RotateCcw size={13} /> Reset
            </button>
            <button type="button" className={styles.btnPrimary} onClick={saveMaterial} disabled={busy || !dirty || (settings.mode === 'fabric' && !fabricId)}>
              <Save size={13} /> Save as New Version
            </button>
          </div>
          <p className={styles.hint}>Material changes affect appearance only. They do not simulate fabric weight, stretch or drape.</p>
        </div>

        <form className={ws.panel} onSubmit={retexture}>
          <span className={ws.panelTitle}><Sparkles size={15} /> AI Retexture</span>
          {!ai.threeD.ready ? (
            <div className={styles.bannerWarn}><AlertCircle size={16} /><span>{ai.threeD.message}</span></div>
          ) : null}
          <textarea className={styles.textarea} value={instruction} maxLength={800} onChange={(e) => setInstruction(e.target.value)} placeholder="Describe the new surface appearance" aria-label="AI retexture instruction" disabled={!ai.threeD.ready} />
          <div className={ws.chips}>
            {RETEXTURE_EXAMPLES.map((example) => (
              <button key={example} type="button" className={ws.chip} onClick={() => setInstruction(example)}>{example}</button>
            ))}
          </div>
          {geometryWarning ? (
            <div className={styles.bannerWarn}>
              <AlertCircle size={16} />
              <span>
                AI retexture changes surface appearance only; it cannot change the garment&apos;s shape. For collars,
                pleats, sleeves or lengths, edit the 2D design and generate a new 3D model.
              </span>
            </div>
          ) : null}
          <button type="submit" className={styles.btnPrimary} disabled={!ai.threeD.ready || busy || jobRunning || instruction.trim().length < 3}>
            <Sparkles size={14} /> Apply AI Retexture
          </button>
        </form>

        <div className={ws.panel}>
          <span className={ws.panelTitle}><Download size={15} /> Export</span>
          <a className={styles.btn} href={selected.asset?.downloadUrl}>
            <Download size={14} /> GLB (as generated)
          </a>
          <button type="button" className={styles.btn} onClick={exportWithMaterials} disabled={viewerStatus?.status !== 'ready'}>
            <Download size={14} /> GLB with current materials
          </button>
          <button
            type="button"
            className={styles.btn}
            onClick={() => {
              const shot = viewerRef.current?.screenshot?.();
              if (shot) download(shot, `${design.name}-3d.png`);
            }}
            disabled={viewerStatus?.status !== 'ready'}
          >
            <Camera size={14} /> PNG snapshot
          </button>
        </div>
      </div>
    </div>
  );
}
