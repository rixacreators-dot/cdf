'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, ImagePlus, UploadCloud } from 'lucide-react';
import Dialog from './Dialog';
import { apiJson, IMAGE_TYPES, resolveImageMime, uploadFile } from './client-api';
import styles from './Designs.module.css';

const MAX_MB = 20;

const SOURCE_OPTIONS = [
  {
    value: 'ORIGINAL_SKETCH',
    label: 'Original Sketch',
    hint: 'Hand-drawn, scanned or digital garment sketch.',
  },
  {
    value: 'REFERENCE_IMAGE',
    label: 'Reference Image',
    hint: 'Garment photograph or design reference.',
  },
];

function validateFile(file) {
  if (!IMAGE_TYPES.includes(resolveImageMime(file))) {
    return 'Please choose a PNG, JPG or WebP image.';
  }
  if (file.size > MAX_MB * 1024 * 1024) {
    return `This image is ${(file.size / 1048576).toFixed(1)} MB. The maximum is ${MAX_MB} MB.`;
  }
  return null;
}

export default function NewDesignDialog({ initialSource = 'ORIGINAL_SKETCH', onClose }) {
  const router = useRouter();
  const inputRef = useRef(null);
  const uploadRef = useRef(null);
  const [source, setSource] = useState(initialSource);
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState(null);
  const [phase, setPhase] = useState('idle'); // idle | uploading | saving
  const [error, setError] = useState('');

  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl]);

  function chooseFile(next) {
    if (!next) return;
    const problem = validateFile(next);
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setFile(next);
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(next);
    });
    if (!name) {
      setName(next.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 80));
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!file) {
      setError('Choose an image to upload.');
      return;
    }
    if (!name.trim()) {
      setError('Please name your design.');
      return;
    }
    setError('');
    setPhase('uploading');
    setProgress(0);
    const upload = uploadFile(file, source, { onProgress: setProgress });
    uploadRef.current = upload;
    try {
      const uploadToken = await upload.promise;
      setPhase('saving');
      const { design } = await apiJson('/api/designs', {
        method: 'POST',
        body: { uploadToken, name: name.trim(), description: description.trim() },
      });
      router.push(`/student/designs/${design.id}`);
      router.refresh();
    } catch (uploadError) {
      setPhase('idle');
      setProgress(null);
      setError(
        uploadError.name === 'AbortError' ? 'Upload cancelled.' : uploadError.message
      );
    } finally {
      uploadRef.current = null;
    }
  }

  const busy = phase !== 'idle';

  return (
    <Dialog
      eyebrow="Create New Design"
      title="Upload your garment design"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          {phase === 'uploading' ? (
            <button type="button" className={styles.btn} onClick={() => uploadRef.current?.abort()}>
              Cancel Upload
            </button>
          ) : (
            <button type="button" className={styles.btnGhost} onClick={onClose} disabled={busy}>
              Cancel
            </button>
          )}
          <button type="submit" form="new-design-form" className={styles.btnPrimary} disabled={busy || !file}>
            {phase === 'uploading'
              ? `Uploading ${progress ?? 0}%`
              : phase === 'saving'
                ? 'Saving...'
                : 'Create Design'}
          </button>
        </>
      }
    >
      <form id="new-design-form" onSubmit={handleSubmit} className={styles.stack} style={{ gap: 16 }}>
        <div className={styles.segmented} role="radiogroup" aria-label="Upload type">
          {SOURCE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={source === option.value}
              className={source === option.value ? styles.segmentActive : styles.segment}
              onClick={() => setSource(option.value)}
              disabled={busy}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className={styles.muted} style={{ marginTop: -8 }}>
          {SOURCE_OPTIONS.find((o) => o.value === source)?.hint}
        </p>

        {!file ? (
          <div
            className={`${styles.dropzone} ${dragging ? styles.dropzoneActive : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              chooseFile(e.dataTransfer.files?.[0]);
            }}
          >
            <UploadCloud size={30} strokeWidth={1.4} aria-hidden="true" />
            <strong>Drag &amp; drop your image here</strong>
            <span className={styles.muted}>or click to browse. PNG, JPG or WebP, up to {MAX_MB} MB.</span>
          </div>
        ) : (
          <div className={styles.previewWrap}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewUrl} alt="Selected design preview" className={styles.previewImg} />
            <div className={styles.stack} style={{ gap: 8 }}>
              <strong style={{ fontSize: '0.9rem', wordBreak: 'break-all' }}>{file.name}</strong>
              <span className={styles.muted}>
                {(file.size / 1048576).toFixed(2)} MB &middot; {file.type.replace('image/', '').toUpperCase()}
              </span>
              <span className={styles.muted}>
                Your original file is stored privately and is never overwritten by edits.
              </span>
              {!busy ? (
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSmall}`}
                  style={{ alignSelf: 'flex-start' }}
                  onClick={() => inputRef.current?.click()}
                >
                  <ImagePlus size={14} /> Choose a different image
                </button>
              ) : null}
            </div>
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className={styles.visuallyHidden}
          onChange={(e) => {
            chooseFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        {progress !== null ? (
          <div className={styles.progressTrack} aria-label="Upload progress">
            <div className={styles.progressBar} style={{ width: `${progress}%` }} />
          </div>
        ) : null}

        <div className={styles.field}>
          <label className={styles.label} htmlFor="design-name">Design name</label>
          <input
            id="design-name"
            className={styles.input}
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Summer Kurti"
            disabled={busy}
          />
        </div>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="design-description">Description (optional)</label>
          <textarea
            id="design-description"
            className={styles.textarea}
            value={description}
            maxLength={2000}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Occasion, inspiration, intended fabric..."
            disabled={busy}
          />
        </div>

        {error ? (
          <div className={styles.bannerError} role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        ) : null}
      </form>
    </Dialog>
  );
}
