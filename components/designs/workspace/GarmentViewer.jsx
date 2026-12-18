'use client';

import { Component, Suspense, forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Html, Lightformer, OrbitControls, useGLTF, useProgress } from '@react-three/drei';
import { Box3, Vector3 } from 'three';
import { applyMaterialSettings } from './fabric-materials';
import vs from './GarmentViewer.module.css';

const CAMERA_DISTANCE = 3.4;
const VIEWS = {
  front: [0, 0.15, CAMERA_DISTANCE],
  back: [0, 0.15, -CAMERA_DISTANCE],
  left: [-CAMERA_DISTANCE, 0.15, 0],
  right: [CAMERA_DISTANCE, 0.15, 0],
  top: [0, CAMERA_DISTANCE, 0.01],
};

class ViewerErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    this.props.onError?.(error);
  }

  render() {
    if (this.state.error) return null;
    return this.props.children;
  }
}

function LoadingIndicator() {
  const { progress } = useProgress();
  const pct = Math.min(100, Math.max(0, Math.round(progress)));
  return (
    <Html center>
      <div className={vs.loading}>
        {pct > 0 ? `Loading 3D model\u2026 ${pct}%` : 'Loading 3D model\u2026'}
      </div>
    </Html>
  );
}

/**
 * Loads the GLB, normalises it (centred, ~2 units tall, resting on the
 * floor), verifies it has mesh geometry and applies material settings.
 */
function GarmentModel({ url, materialSettings, fabricTextures, onReady, onError }) {
  const gltf = useGLTF(url);
  const scene = gltf.scene;

  const stats = useMemo(() => {
    let meshes = 0;
    let vertices = 0;
    scene.traverse((object) => {
      if (object.isMesh) {
        meshes += 1;
        vertices += object.geometry?.attributes?.position?.count || 0;
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    return { meshes, vertices };
  }, [scene]);

  useMemo(() => {
    scene.position.set(0, 0, 0);
    scene.scale.setScalar(1);
    scene.updateMatrixWorld(true);
    const box = new Box3().setFromObject(scene);
    const size = box.getSize(new Vector3());
    const centre = box.getCenter(new Vector3());
    const scale = 2 / Math.max(size.x, size.y, size.z || 1, 1e-6);
    scene.scale.setScalar(scale);
    scene.position.set(-centre.x * scale, -box.min.y * scale - 1, -centre.z * scale);
  }, [scene]);

  // Callbacks are read through refs so parent re-renders never re-fire them.
  const callbacksRef = useRef({ onReady, onError });
  callbacksRef.current = { onReady, onError };

  useEffect(() => {
    if (stats.meshes === 0 || stats.vertices === 0) {
      callbacksRef.current.onError?.(new Error('This model contains no renderable mesh geometry.'));
    } else {
      callbacksRef.current.onReady?.({ ...stats, scene });
    }
  }, [stats, scene]);

  useEffect(() => {
    applyMaterialSettings(scene, materialSettings, fabricTextures);
  }, [scene, materialSettings, fabricTextures]);

  return <primitive object={scene} />;
}

function CameraRig({ apiRef }) {
  const { camera, controls, gl, scene } = useThree();
  useImperativeHandle(apiRef, () => ({
    setView(name) {
      const position = VIEWS[name] || VIEWS.front;
      camera.position.set(...position);
      controls?.target.set(0, 0, 0);
      camera.lookAt(0, 0, 0);
      controls?.update();
    },
    screenshot() {
      return gl.domElement.toDataURL('image/png');
    },
    getScene() {
      return scene;
    },
  }), [camera, controls, gl, scene]);
  return null;
}

/**
 * Interactive 360° garment viewer. Exposes setView, screenshot,
 * exportGlb and fullscreen through its ref.
 */
const GarmentViewer = forwardRef(function GarmentViewer(
  { url, materialSettings, fabricTextures, autoRotate = false, onStatusChange },
  ref
) {
  const wrapRef = useRef(null);
  const rigRef = useRef(null);
  const modelSceneRef = useRef(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setError(null);
  }, [url]);

  useImperativeHandle(ref, () => ({
    setView: (name) => rigRef.current?.setView(name),
    screenshot: () => rigRef.current?.screenshot(),
    async exportGlb() {
      const target = modelSceneRef.current;
      if (!target) throw new Error('No model is loaded.');
      const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
      const exporter = new GLTFExporter();
      const result = await exporter.parseAsync(target, { binary: true });
      return new Blob([result], { type: 'model/gltf-binary' });
    },
    toggleFullscreen() {
      const element = wrapRef.current;
      if (!element) return;
      if (document.fullscreenElement) document.exitFullscreen();
      else element.requestFullscreen?.();
    },
  }));

  function handleError(err) {
    const message = /404|not found/i.test(err?.message || '')
      ? 'The 3D model file is missing from storage.'
      : /Unexpected|JSON|magic|glTF|parse/i.test(err?.message || '')
        ? 'The 3D model file is invalid or corrupted and could not be read.'
        : err?.message || 'The 3D model could not be rendered.';
    setError(message);
    onStatusChange?.({ status: 'error', message });
  }

  return (
    <div ref={wrapRef} className={vs.wrap}>
      {error ? (
        <div className={vs.error} role="alert">
          <strong>3D model unavailable</strong>
          <span>{error}</span>
        </div>
      ) : null}
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: VIEWS.front, fov: 35, near: 0.05, far: 100 }}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener('webglcontextlost', () =>
            handleError(new Error('The browser lost the WebGL context. Reload the page to continue.'))
          );
        }}
      >
        <color attach="background" args={['#f3ede4']} />
        <hemisphereLight args={['#fff8ee', '#3a3029', 0.55]} />
        <directionalLight
          castShadow
          position={[3, 5, 4]}
          intensity={1.5}
          shadow-mapSize={[2048, 2048]}
          shadow-bias={-0.0004}
        />
        <directionalLight position={[-4, 2.5, -3]} intensity={0.6} />
        {/* Studio environment built from light panels: no HDR download needed. */}
        <Environment resolution={256} frames={1}>
          <Lightformer intensity={2} position={[0, 4, 3]} scale={[8, 3, 1]} />
          <Lightformer intensity={1.2} position={[-5, 1, -1]} rotation-y={Math.PI / 2} scale={[6, 4, 1]} />
          <Lightformer intensity={1.2} position={[5, 1, -1]} rotation-y={-Math.PI / 2} scale={[6, 4, 1]} />
          <Lightformer intensity={0.6} position={[0, -3, 0]} rotation-x={Math.PI / 2} scale={[10, 10, 1]} color="#d8c5aa" />
        </Environment>
        <ViewerErrorBoundary key={url} onError={handleError}>
          <Suspense fallback={<LoadingIndicator />}>
            {url && !error ? (
              <GarmentModel
                url={url}
                materialSettings={materialSettings}
                fabricTextures={fabricTextures}
                onReady={(info) => {
                  modelSceneRef.current = info.scene;
                  onStatusChange?.({ status: 'ready', meshes: info.meshes, vertices: info.vertices });
                }}
                onError={handleError}
              />
            ) : null}
          </Suspense>
        </ViewerErrorBoundary>
        <ContactShadows position={[0, -1.001, 0]} opacity={0.45} blur={2.4} scale={6} far={2.5} />
        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.08}
          enablePan
          minDistance={0.8}
          maxDistance={9}
          autoRotate={autoRotate}
          autoRotateSpeed={1.6}
        />
        <CameraRig apiRef={rigRef} />
      </Canvas>
    </div>
  );
});

export default GarmentViewer;
