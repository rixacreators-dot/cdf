'use client';

import dynamic from 'next/dynamic';

/**
 * Code-split boundary for the Three.js / React Three Fiber garment viewer.
 * Loaded only in the browser so dashboard and login bundles stay light and
 * WebGL code never runs during server rendering.
 */
export const LazyGarmentViewer = dynamic(
  () => import('@/components/designs/workspace/GarmentViewer'),
  { ssr: false }
);
