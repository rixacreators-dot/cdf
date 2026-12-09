'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Circle,
  Download,
  Eye,
  EyeOff,
  Hand,
  Lock,
  Maximize,
  MousePointer2,
  Pencil,
  Redo2,
  RotateCcw,
  Save,
  Square,
  Trash2,
  Type,
  Undo2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import styles from '../Designs.module.css';
import es from './ImageEditor2D.module.css';

// Properties persisted for every overlay object in the editor document.
const EDITOR_PROPS = [
  'layerId',
  'layerName',
  'selectable',
  'evented',
  'lockMovementX',
  'lockMovementY',
  'lockRotation',
  'lockScalingX',
  'lockScalingY',
  'hasControls',
];

const TOOLS = [
  { key: 'select', label: 'Select, move, resize & rotate', icon: MousePointer2 },
  { key: 'pan', label: 'Pan', icon: Hand },
  { key: 'draw', label: 'Freehand draw', icon: Pencil },
  { key: 'text', label: 'Text label', icon: Type },
  { key: 'rect', label: 'Rectangle annotation', icon: Square },
  { key: 'ellipse', label: 'Ellipse annotation', icon: Circle },
  { key: 'arrow', label: 'Arrow annotation', icon: ArrowUpRight },
];

const MAX_EXPORT_SIDE = 4096;

function newLayerId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Fabric.js 2D editor. The base design image is a locked raster layer;
 * drawings, shapes, arrows and text are editable vector layers on top.
 */
export default function ImageEditor2D({ baseImageUrl, editorDocUrl, onSave, saving, versionLabel }) {
  const wrapRef = useRef(null);
  const canvasElRef = useRef(null);
  const fabricRef = useRef(null);
  const fabricLibRef = useRef(null);
  const baseRef = useRef(null);
  const imageSizeRef = useRef({ width: 1, height: 1 });
  const historyRef = useRef({ stack: [], index: -1 });
  const suppressRef = useRef(false);
  const toolRef = useRef('select');
  const panRef = useRef(false);
  const styleRef = useRef({ stroke: '#a8834b', fill: 'transparent', width: 4 });

  const [tool, setTool] = useState('select');
  const [stroke, setStroke] = useState('#a8834b');
  const [fill, setFill] = useState('#ffffff');
  const [fillEnabled, setFillEnabled] = useState(false);
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [baseOpacity, setBaseOpacity] = useState(1);
  const [layers, setLayers] = useState([]);
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });
  const [zoom, setZoom] = useState(1);
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [description, setDescription] = useState('');

  useEffect(() => {
    styleRef.current = { stroke, fill: fillEnabled ? fill : 'transparent', width: strokeWidth };
    const canvas = fabricRef.current;
    if (canvas?.freeDrawingBrush) {
      canvas.freeDrawingBrush.color = stroke;
      canvas.freeDrawingBrush.width = strokeWidth;
    }
  }, [stroke, fill, fillEnabled, strokeWidth]);

  const overlays = useCallback(() => {
    const canvas = fabricRef.current;
    if (!canvas) return [];
    return canvas.getObjects().filter((obj) => obj !== baseRef.current);
  }, []);

  const refreshLayers = useCallback(() => {
    const canvas = fabricRef.current;
    if (!canvas) return;
    const active = new Set(canvas.getActiveObjects());
    setLayers(
      overlays()
        .map((obj) => ({
          obj,
          id: obj.layerId,
          name: obj.layerName || obj.type,
          visible: obj.visible !== false,
          locked: obj.selectable === false,
          active: active.has(obj),
        }))
        .reverse()
    );
  }, [overlays]);

  const updateHistoryState = useCallback(() => {
    const { stack, index } = historyRef.current;
    setHistoryState({ canUndo: index > 0, canRedo: index < stack.length - 1 });
  }, []);

  const snapshot = useCallback(
    () => overlays().map((obj) => obj.toObject(EDITOR_PROPS)),
    [overlays]
  );

  const pushHistory = useCallback(() => {
    if (suppressRef.current) return;
    const history = historyRef.current;
    history.stack = history.stack.slice(0, history.index + 1);
    history.stack.push(snapshot());
    if (history.stack.length > 60) history.stack.shift();
    history.index = history.stack.length - 1;
    updateHistoryState();
    refreshLayers();
  }, [snapshot, updateHistoryState, refreshLayers]);

  const restoreOverlays = useCallback(
    async (objects) => {
      const canvas = fabricRef.current;
      const { util } = fabricLibRef.current;
      suppressRef.current = true;
      canvas.discardActiveObject();
      overlays().forEach((obj) => canvas.remove(obj));
      const restored = await util.enlivenObjects(objects);
      restored.forEach((obj) => canvas.add(obj));
      canvas.requestRenderAll();
      suppressRef.current = false;
      refreshLayers();
    },
    [overlays, refreshLayers]
  );

  const fitToView = useCallback(() => {
    const canvas = fabricRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const width = wrap.clientWidth;
    const height = Math.max(420, Math.min(window.innerHeight * 0.68, 900));
    canvas.setDimensions({ width, height });
    const { width: iw, height: ih } = imageSizeRef.current;
    const scale = Math.min(width / iw, height / ih) * 0.94;
    canvas.setViewportTransform([scale, 0, 0, scale, (width - iw * scale) / 2, (height - ih * scale) / 2]);
    setZoom(scale);
    canvas.requestRenderAll();
  }, []);

  const applyTool = useCallback((next) => {
    const canvas = fabricRef.current;
    toolRef.current = next;
    setTool(next);
    if (!canvas) return;
    canvas.isDrawingMode = next === 'draw';
    canvas.selection = next === 'select';
    canvas.defaultCursor = next === 'pan' ? 'grab' : ['text', 'rect', 'ellipse', 'arrow'].includes(next) ? 'crosshair' : 'default';
    canvas.skipTargetFind = next === 'pan';
    if (next === 'draw') {
      const { PencilBrush } = fabricLibRef.current;
      canvas.freeDrawingBrush = new PencilBrush(canvas);
      canvas.freeDrawingBrush.color = styleRef.current.stroke;
      canvas.freeDrawingBrush.width = styleRef.current.width;
    }
  }, []);

  // ---- Create the fabric canvas once ----
  useEffect(() => {
    let disposed = false;
    let canvas;
    let resizeObserver;
    let onKey;

    (async () => {
      const fabric = await import('fabric');
      if (disposed) return;
      fabricLibRef.current = fabric;
      canvas = new fabric.Canvas(canvasElRef.current, {
        preserveObjectStacking: true,
        selection: true,
        backgroundColor: '#faf7f2',
        stopContextMenu: true,
      });
      fabricRef.current = canvas;

      canvas.on('object:added', (event) => {
        const obj = event.target;
        if (obj === baseRef.current) return;
        if (!obj.layerId) obj.layerId = newLayerId();
        if (!obj.layerName) obj.layerName = obj.type === 'path' ? 'Drawing' : obj.type;
        pushHistory();
      });
      canvas.on('object:modified', pushHistory);
      canvas.on('object:removed', (event) => {
        if (event.target !== baseRef.current) pushHistory();
      });
      canvas.on('text:editing:exited', pushHistory);
      canvas.on('selection:created', refreshLayers);
      canvas.on('selection:updated', refreshLayers);
      canvas.on('selection:cleared', refreshLayers);

      canvas.on('mouse:down', (opt) => {
        const current = toolRef.current;
        if (current === 'pan') {
          panRef.current = true;
          canvas.defaultCursor = 'grabbing';
          return;
        }
        if (!['text', 'rect', 'ellipse', 'arrow'].includes(current)) return;
        const point = opt.scenePoint || canvas.getScenePoint(opt.e);
        const { stroke: color, fill: fillColor, width } = styleRef.current;
        const { IText, Rect, Ellipse, Path } = fabricLibRef.current;
        let obj;
        if (current === 'text') {
          obj = new IText('Label', {
            left: point.x,
            top: point.y,
            fill: color,
            fontSize: Math.max(18, imageSizeRef.current.width / 28),
            fontFamily: 'Georgia, serif',
            layerName: 'Text label',
          });
        } else if (current === 'rect') {
          obj = new Rect({ left: point.x, top: point.y, width: 160, height: 110, fill: fillColor, stroke: color, strokeWidth: width, strokeUniform: true, layerName: 'Rectangle' });
        } else if (current === 'ellipse') {
          obj = new Ellipse({ left: point.x, top: point.y, rx: 80, ry: 55, fill: fillColor, stroke: color, strokeWidth: width, strokeUniform: true, layerName: 'Ellipse' });
        } else {
          obj = new Path('M 0 0 L 140 0 M 118 -16 L 140 0 L 118 16', {
            left: point.x,
            top: point.y,
            fill: '',
            stroke: color,
            strokeWidth: width,
            strokeLineCap: 'round',
            strokeLineJoin: 'round',
            strokeUniform: true,
            layerName: 'Arrow',
          });
        }
        canvas.add(obj);
        canvas.setActiveObject(obj);
        applyTool('select');
        if (current === 'text') {
          obj.enterEditing();
          obj.selectAll();
        }
      });
      canvas.on('mouse:move', (opt) => {
        if (!panRef.current) return;
        const { Point } = fabricLibRef.current;
        canvas.relativePan(new Point(opt.e.movementX, opt.e.movementY));
      });
      canvas.on('mouse:up', () => {
        if (panRef.current) {
          panRef.current = false;
          canvas.defaultCursor = 'grab';
        }
      });
      canvas.on('mouse:wheel', (opt) => {
        if (!opt.e.ctrlKey && !opt.e.metaKey) return; // plain wheel scrolls the page
        const { Point } = fabricLibRef.current;
        let next = canvas.getZoom() * 0.999 ** opt.e.deltaY;
        next = Math.min(8, Math.max(0.05, next));
        canvas.zoomToPoint(new Point(opt.e.offsetX, opt.e.offsetY), next);
        setZoom(next);
        opt.e.preventDefault();
        opt.e.stopPropagation();
      });

      onKey = (event) => {
        const active = canvas.getActiveObject();
        if (active?.isEditing) return;
        const target = event.target;
        if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
        const mod = event.ctrlKey || event.metaKey;
        if ((event.key === 'Delete' || event.key === 'Backspace') && canvas.getActiveObjects().length) {
          canvas.getActiveObjects().forEach((obj) => canvas.remove(obj));
          canvas.discardActiveObject();
          canvas.requestRenderAll();
          event.preventDefault();
        } else if (mod && event.key.toLowerCase() === 'z' && !event.shiftKey) {
          document.getElementById('rixa-editor-undo')?.click();
          event.preventDefault();
        } else if (mod && (event.key.toLowerCase() === 'y' || (event.shiftKey && event.key.toLowerCase() === 'z'))) {
          document.getElementById('rixa-editor-redo')?.click();
          event.preventDefault();
        }
      };
      window.addEventListener('keydown', onKey);

      resizeObserver = new ResizeObserver(() => fitToView());
      resizeObserver.observe(wrapRef.current);
      setReloadKey((key) => key + 1);
    })();

    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      if (onKey) window.removeEventListener('keydown', onKey);
      if (canvas) canvas.dispose();
      fabricRef.current = null;
    };
  }, [applyTool, fitToView, pushHistory, refreshLayers]);

  // ---- Load the base image and any saved overlays ----
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas || reloadKey === 0) return;
    let cancelled = false;
    (async () => {
      setStatus('loading');
      setError('');
      try {
        const { FabricImage } = fabricLibRef.current;
        let doc = null;
        if (editorDocUrl) {
          const response = await fetch(editorDocUrl, { cache: 'no-store' });
          if (response.ok) doc = await response.json();
        }
        // Only ever load bases from our authenticated asset route.
        const base =
          doc?.baseImageUrl && doc.baseImageUrl.startsWith('/api/assets/') ? doc.baseImageUrl : baseImageUrl;
        // In production, /api/assets redirects to a presigned R2 URL on another
        // origin. Loading with CORS keeps the canvas untainted so it can export.
        const image = await FabricImage.fromURL(base, { crossOrigin: 'anonymous' });
        if (cancelled) return;
        if (!image.width || !image.height) throw new Error('The design image could not be decoded.');

        suppressRef.current = true;
        canvas.clear();
        canvas.backgroundColor = '#faf7f2';
        image.set({ left: 0, top: 0, originX: 'left', originY: 'top', selectable: false, evented: false, hoverCursor: 'default', opacity: 1 });
        baseRef.current = image;
        baseRef.current.__baseUrl = base;
        canvas.add(image);
        imageSizeRef.current = { width: image.width, height: image.height };
        suppressRef.current = false;

        historyRef.current = { stack: [], index: -1 };
        await restoreOverlays(doc?.objects || []);
        historyRef.current = { stack: [snapshot()], index: 0 };
        updateHistoryState();
        setBaseOpacity(1);
        fitToView();
        applyTool('select');
        setStatus('ready');
      } catch (loadError) {
        if (!cancelled) {
          setStatus('error');
          setError(loadError.message || 'The editor could not load this design.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey, baseImageUrl, editorDocUrl, restoreOverlays, snapshot, updateHistoryState, fitToView, applyTool]);

  async function undo() {
    const history = historyRef.current;
    if (history.index <= 0) return;
    history.index -= 1;
    await restoreOverlays(history.stack[history.index]);
    updateHistoryState();
  }

  async function redo() {
    const history = historyRef.current;
    if (history.index >= history.stack.length - 1) return;
    history.index += 1;
    await restoreOverlays(history.stack[history.index]);
    updateHistoryState();
  }

  function zoomBy(factor) {
    const canvas = fabricRef.current;
    const { Point } = fabricLibRef.current;
    const next = Math.min(8, Math.max(0.05, canvas.getZoom() * factor));
    canvas.zoomToPoint(new Point(canvas.getWidth() / 2, canvas.getHeight() / 2), next);
    setZoom(next);
  }

  function applyColorToSelection(kind, value) {
    const canvas = fabricRef.current;
    const selected = canvas?.getActiveObjects() || [];
    if (!selected.length) return;
    selected.forEach((obj) => {
      if (kind === 'stroke') {
        if (obj.type === 'i-text' || obj.type === 'text' || obj.type === 'textbox') obj.set('fill', value);
        else obj.set('stroke', value);
      } else if (kind === 'fill' && !['path', 'i-text', 'text', 'textbox'].includes(obj.type)) {
        obj.set('fill', value);
      } else if (kind === 'width' && obj.strokeWidth !== undefined) {
        obj.set('strokeWidth', value);
      }
    });
    canvas.requestRenderAll();
    pushHistory();
  }

  function layerAction(layer, action) {
    const canvas = fabricRef.current;
    const obj = layer.obj;
    if (action === 'visible') obj.set('visible', !layer.visible);
    if (action === 'lock') {
      const lock = !layer.locked;
      obj.set({ selectable: !lock, evented: !lock, hasControls: !lock });
      if (lock) canvas.discardActiveObject();
    }
    if (action === 'up') canvas.bringObjectForward(obj);
    if (action === 'down' && canvas.getObjects().indexOf(obj) > 1) canvas.sendObjectBackwards(obj);
    if (action === 'select' && !layer.locked) canvas.setActiveObject(obj);
    if (action === 'delete') canvas.remove(obj);
    canvas.requestRenderAll();
    if (action !== 'select' && action !== 'delete') pushHistory();
    refreshLayers();
  }

  function deleteSelection() {
    const canvas = fabricRef.current;
    canvas.getActiveObjects().forEach((obj) => canvas.remove(obj));
    canvas.discardActiveObject();
    canvas.requestRenderAll();
  }

  /**
   * Renders the composition at the base image's own resolution.
   */
  function renderComposition(format) {
    const canvas = fabricRef.current;
    const { width: iw, height: ih } = imageSizeRef.current;
    const scale = Math.min(1, MAX_EXPORT_SIDE / Math.max(iw, ih));
    const vpt = canvas.viewportTransform.slice();
    const size = { width: canvas.getWidth(), height: canvas.getHeight() };
    const background = canvas.backgroundColor;
    canvas.discardActiveObject();
    canvas.backgroundColor = '#ffffff';
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
    canvas.setDimensions({ width: iw, height: ih });
    const dataUrl = canvas.toDataURL({ format, quality: 0.92, multiplier: scale });
    canvas.backgroundColor = background;
    canvas.setDimensions(size);
    canvas.setViewportTransform(vpt);
    canvas.requestRenderAll();
    return dataUrl;
  }

  function exportImage(format) {
    const link = document.createElement('a');
    link.href = renderComposition(format);
    link.download = `rixa-design-${(versionLabel || 'edit').replace(/[^\w-]+/g, '-').toLowerCase()}.${format === 'jpeg' ? 'jpg' : 'png'}`;
    link.click();
  }

  async function save() {
    const pngUrl = renderComposition('png');
    const imageBlob = await (await fetch(pngUrl)).blob();
    const doc = {
      format: 'rixa-2d-editor',
      version: 1,
      baseImageUrl: baseRef.current?.__baseUrl || baseImageUrl,
      width: imageSizeRef.current.width,
      height: imageSizeRef.current.height,
      objects: snapshot(),
    };
    const docBlob = new Blob([JSON.stringify(doc)], { type: 'application/json' });
    await onSave({ imageBlob, docBlob, description: description.trim() });
    setDescription('');
  }

  const hasEdits = historyState.canUndo;

  return (
    <div className={es.editor}>
      <div className={es.toolbar} role="toolbar" aria-label="2D editing tools">
        <div className={es.toolGroup}>
          {TOOLS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={tool === key}
              className={`${styles.iconBtn} ${tool === key ? styles.iconBtnActive : ''}`}
              onClick={() => applyTool(key)}
              disabled={status !== 'ready'}
            >
              <Icon size={16} strokeWidth={1.7} />
            </button>
          ))}
        </div>
        <div className={es.toolGroup}>
          <button id="rixa-editor-undo" type="button" className={styles.iconBtn} onClick={undo} disabled={!historyState.canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
            <Undo2 size={16} />
          </button>
          <button id="rixa-editor-redo" type="button" className={styles.iconBtn} onClick={redo} disabled={!historyState.canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
            <Redo2 size={16} />
          </button>
          <button type="button" className={styles.iconBtn} onClick={deleteSelection} title="Delete selection" aria-label="Delete selection" disabled={status !== 'ready'}>
            <Trash2 size={16} />
          </button>
        </div>
        <div className={es.toolGroup}>
          <button type="button" className={styles.iconBtn} onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out" title="Zoom out">
            <ZoomOut size={16} />
          </button>
          <span className={es.zoomLabel}>{Math.round(zoom * 100)}%</span>
          <button type="button" className={styles.iconBtn} onClick={() => zoomBy(1.2)} aria-label="Zoom in" title="Zoom in (Ctrl + wheel)">
            <ZoomIn size={16} />
          </button>
          <button type="button" className={styles.iconBtn} onClick={fitToView} aria-label="Fit to view" title="Fit to view">
            <Maximize size={16} />
          </button>
        </div>
        <div className={es.toolGroup}>
          <label className={es.colorField} title="Stroke / text colour">
            <span>Line</span>
            <input type="color" value={stroke} onChange={(e) => { setStroke(e.target.value); applyColorToSelection('stroke', e.target.value); }} />
          </label>
          <label className={es.colorField} title="Shape fill colour">
            <span>
              <input type="checkbox" checked={fillEnabled} onChange={(e) => { setFillEnabled(e.target.checked); applyColorToSelection('fill', e.target.checked ? fill : 'transparent'); }} aria-label="Enable fill" /> Fill
            </span>
            <input type="color" value={fill} disabled={!fillEnabled} onChange={(e) => { setFill(e.target.value); applyColorToSelection('fill', e.target.value); }} />
          </label>
          <label className={es.colorField} title="Line width">
            <span>Width</span>
            <input type="range" min={1} max={30} value={strokeWidth} onChange={(e) => { const v = Number(e.target.value); setStrokeWidth(v); applyColorToSelection('width', v); }} />
          </label>
        </div>
      </div>

      <div className={es.body}>
        <div ref={wrapRef} className={es.canvasWrap}>
          <canvas ref={canvasElRef} />
          {status === 'loading' ? <div className={es.overlay}>Loading design...</div> : null}
          {status === 'error' ? <div className={`${es.overlay} ${es.overlayError}`}>{error}</div> : null}
        </div>

        <aside className={es.layers} aria-label="Layers">
          <span className={es.layersTitle}>Layers</span>
          <ul>
            {layers.map((layer) => (
              <li key={layer.id} className={layer.active ? es.layerActive : es.layer}>
                <button type="button" className={es.layerName} onClick={() => layerAction(layer, 'select')}>
                  {layer.name}
                </button>
                <span className={es.layerButtons}>
                  <button type="button" onClick={() => layerAction(layer, 'visible')} aria-label={layer.visible ? 'Hide layer' : 'Show layer'}>
                    {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                  <button type="button" onClick={() => layerAction(layer, 'lock')} aria-label={layer.locked ? 'Unlock layer' : 'Lock layer'}>
                    {layer.locked ? <Lock size={13} /> : <Unlock size={13} />}
                  </button>
                  <button type="button" onClick={() => layerAction(layer, 'up')} aria-label="Move layer up"><ChevronUp size={13} /></button>
                  <button type="button" onClick={() => layerAction(layer, 'down')} aria-label="Move layer down"><ChevronDown size={13} /></button>
                  <button type="button" onClick={() => layerAction(layer, 'delete')} aria-label="Delete layer"><Trash2 size={13} /></button>
                </span>
              </li>
            ))}
            <li className={es.layerBase}>
              <span className={es.layerName}><Lock size={12} /> Base artwork (raster)</span>
              <label className={es.baseOpacity}>
                Opacity
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={baseOpacity}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setBaseOpacity(v);
                    baseRef.current?.set('opacity', v);
                    fabricRef.current?.requestRenderAll();
                  }}
                />
              </label>
            </li>
          </ul>
          <p className={styles.muted}>
            The base design is a flattened image. Your drawings, shapes, arrows and labels are
            editable layers. To change the garment itself, use AI Edit.
          </p>
        </aside>
      </div>

      <div className={es.footer}>
        <input
          className={styles.input}
          placeholder="Describe this edit (optional)"
          value={description}
          maxLength={300}
          onChange={(e) => setDescription(e.target.value)}
        />
        <div className={styles.headerActions}>
          <button type="button" className={styles.btnGhost} onClick={() => setReloadKey((k) => k + 1)} disabled={status !== 'ready'} title="Discard unsaved changes">
            <RotateCcw size={14} /> Reset
          </button>
          <button type="button" className={styles.btn} onClick={() => exportImage('png')} disabled={status !== 'ready'}>
            <Download size={14} /> PNG
          </button>
          <button type="button" className={styles.btn} onClick={() => exportImage('jpeg')} disabled={status !== 'ready'}>
            <Download size={14} /> JPG
          </button>
          <button type="button" className={styles.btnPrimary} onClick={save} disabled={status !== 'ready' || saving || !hasEdits}>
            <Save size={14} /> {saving ? 'Saving...' : 'Save as New Version'}
          </button>
        </div>
      </div>
    </div>
  );
}
