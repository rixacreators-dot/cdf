'use client';

import { useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { FlaskConical } from 'lucide-react';
import { DEFAULT_MATERIAL_SETTINGS } from './fabric-materials';
import styles from '../Designs.module.css';

const GarmentViewer = dynamic(() => import('./GarmentViewer'), { ssr: false });

export default function ViewerTestClient() {
  const viewerRef = useRef(null);
  const [mode, setMode] = useState('original');
  const [color, setColor] = useState('#5b1f2b');
  const [status, setStatus] = useState(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const settings = useMemo(() => ({ ...DEFAULT_MATERIAL_SETTINGS, mode, color }), [mode, color]);
  const [broken, setBroken] = useState(false);

  return (
    <div className={styles.stack}>
      <div className={styles.bannerWarn} role="note">
        <FlaskConical size={16} />
        <span>
          <strong>Viewer test fixture.</strong> This abstract shape is a locally generated test file used only to
          check that the 3D viewer loads, lights, rotates and re-materials a real GLB. It is not a garment and was
          not produced by AI.
        </span>
      </div>
      <div className={styles.toolbar}>
        <div className={styles.segmented}>
          {['front', 'back', 'left', 'right'].map((view) => (
            <button key={view} type="button" className={styles.segment} onClick={() => viewerRef.current?.setView(view)}>{view}</button>
          ))}
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.btn} onClick={() => setAutoRotate((v) => !v)}>{autoRotate ? 'Stop turntable' : '360° turntable'}</button>
          <button type="button" className={styles.btn} onClick={() => setMode((m) => (m === 'original' ? 'tint' : 'original'))}>
            {mode === 'original' ? 'Apply tint material' : 'Original material'}
          </button>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Tint colour" />
          <button type="button" className={styles.btn} onClick={() => viewerRef.current?.toggleFullscreen()}>Fullscreen</button>
          <button type="button" className={styles.btnGhost} onClick={() => setBroken((b) => !b)}>
            {broken ? 'Load valid fixture' : 'Test missing-file error'}
          </button>
        </div>
      </div>
      <GarmentViewer
        ref={viewerRef}
        url={broken ? '/test-fixtures/does-not-exist.glb' : '/test-fixtures/rixa-viewer-test-fixture.glb'}
        materialSettings={settings}
        fabricTextures={null}
        autoRotate={autoRotate}
        onStatusChange={setStatus}
      />
      <p className={styles.muted} data-testid="viewer-status">
        Viewer status: {status ? `${status.status}${status.meshes ? ` · ${status.meshes} mesh · ${status.vertices} vertices` : ''}${status.message ? ` · ${status.message}` : ''}` : 'loading'}
      </p>
    </div>
  );
}
