'use client';

import dynamic from 'next/dynamic';
import { Box } from 'lucide-react';
import styles from './StudioWorkspace.module.css';

/**
 * Dynamic code-splitting boundary reserved for the VFX & 3D Engineering team.
 * Future Three.js / React Three Fiber / Drei GLB garment viewers should be
 * imported lazily inside this boundary so dashboard and login bundles stay light.
 */
export const LazyGarmentViewportPlaceholder = dynamic(
  () =>
    Promise.resolve(function GarmentViewportNotice() {
      return (
        <div className={styles.viewportStub}>
          <Box size={22} strokeWidth={1.5} aria-hidden="true" />
          <div>
            <strong>3D Garment Viewport Boundary Ready</strong>
            <p>
              Code-split module reserved for future React Three Fiber / GLB
              garment inspection and virtual rampwalk integration.
            </p>
          </div>
        </div>
      );
    }),
  { ssr: false }
);
