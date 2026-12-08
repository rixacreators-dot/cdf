'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'framer-motion';
import { ArrowRight, ChevronDown } from 'lucide-react';
import RixaWordmark from '@/components/branding/RixaWordmark';
import styles from './CinematicLanding.module.css';

export default function CinematicLanding() {
  const stageRef = useRef(null);
  const runwayVideoRef = useRef(null);
  const [heroOverlayHidden, setHeroOverlayHidden] = useState(false);

  const rawProgress = useMotionValue(0);
  const smoothProgress = useSpring(rawProgress, {
    stiffness: 210,
    damping: 32,
    mass: 0.35,
  });

  useEffect(() => {
    const videoEl = runwayVideoRef.current;
    if (videoEl) {
      videoEl.play().catch(() => {});
    }
  }, []);

  useEffect(() => {
    let rafId = null;

    const updateProgress = () => {
      rafId = null;
      const stageEl = stageRef.current;
      if (!stageEl) return;
      const rect = stageEl.getBoundingClientRect();
      const scrollableDistance = Math.max(1, stageEl.offsetHeight - window.innerHeight);
      const traveled = Math.min(scrollableDistance, Math.max(0, -rect.top));
      const next = traveled / scrollableDistance;
      rawProgress.set(next);
      setHeroOverlayHidden(next > 0.38);
    };

    const onScrollOrResize = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateProgress);
      }
    };

    updateProgress();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [rawProgress]);

  function handleAtelierJump(event) {
    event.preventDefault();
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const scrollableDistance = Math.max(0, stageEl.offsetHeight - window.innerHeight);
    window.scrollTo({
      top: stageEl.offsetTop + scrollableDistance,
      behavior: 'smooth',
    });
  }

  // Phase 1 (0 -> 0.42): Studio frame expands to full-screen viewport
  const frameWidth = useTransform(
    smoothProgress,
    [0, 0.42, 1],
    ['86vw', '100vw', '100vw']
  );
  const frameHeight = useTransform(
    smoothProgress,
    [0, 0.42, 1],
    ['74vh', '100vh', '100vh']
  );
  const frameRadius = useTransform(smoothProgress, [0, 0.42, 1], [24, 0, 0]);
  const studioScale = useTransform(
    smoothProgress,
    [0, 0.42, 0.86],
    [1.03, 1, 0.96]
  );

  // Initial hero title & scroll cue fade completely out before Phase 2
  const initialOverlayOpacity = useTransform(
    smoothProgress,
    [0, 0.22, 0.36],
    [1, 0.45, 0]
  );
  const initialOverlayY = useTransform(smoothProgress, [0, 0.36], [0, -28]);

  // Phase 2 (0.44 -> 0.88): Runway section jumps up, zooms in, and fits full screen
  const runwayOpacity = useTransform(
    smoothProgress,
    [0.42, 0.56, 0.88, 1],
    [0, 1, 1, 1]
  );
  const runwayScale = useTransform(
    smoothProgress,
    [0.42, 0.86, 1],
    [0.74, 1, 1]
  );
  const runwayY = useTransform(
    smoothProgress,
    [0.42, 0.86, 1],
    ['26vh', '0vh', '0vh']
  );
  const runwayRadius = useTransform(
    smoothProgress,
    [0.42, 0.86, 1],
    [28, 0, 0]
  );
  const runwayContentOpacity = useTransform(
    smoothProgress,
    [0.54, 0.78, 1],
    [0, 1, 1]
  );
  const runwayContentY = useTransform(
    smoothProgress,
    [0.54, 0.82, 1],
    [28, 0, 0]
  );
  const runwayPointerEvents = useTransform(smoothProgress, (v) =>
    v >= 0.52 ? 'auto' : 'none'
  );

  // Top nav backdrop
  const navBackdropOpacity = useTransform(smoothProgress, [0, 0.4], [0, 0.92]);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <motion.div
          className={styles.headerBackdrop}
          style={{ opacity: navBackdropOpacity }}
        />
        <div className={styles.headerInner}>
          <Link href="/" className={styles.brandLink} aria-label="RIXA Home">
            <RixaWordmark tone="light" size="sm" />
          </Link>

          <nav className={styles.nav} aria-label="Primary navigation">
            <a
              href="#atelier-vision"
              onClick={handleAtelierJump}
              className={styles.navLink}
            >
              Atelier
            </a>
            <Link href="/login" className={styles.navAction}>
              <span>Enter RIXA</span>
              <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* Unified Scroll Stage: Studio Expand -> Runway Jump-Up & Zoom-In Full View */}
        <section
          ref={stageRef}
          className={styles.scrollStage}
          aria-label="RIXA Studio Showcase"
        >
          <div className={styles.stickyViewport}>
            <div className={styles.ambientGlow} aria-hidden="true" />

            {/* Layer 1: Expanding Studio Photograph */}
            <motion.div
              className={styles.mediaFrame}
              style={{
                width: frameWidth,
                height: frameHeight,
                borderRadius: frameRadius,
              }}
            >
              <motion.div
                className={styles.imageLayer}
                style={{ scale: studioScale }}
              >
                <Image
                  src="/images/rixa-hero.jpg"
                  alt="RIXA digital fashion design studio with sculpted gold couture gown on mannequin and natural window sunlight"
                  fill
                  priority
                  unoptimized
                  quality={100}
                  sizes="100vw"
                  className={styles.heroImage}
                />
              </motion.div>

              <div className={styles.scrim} aria-hidden="true" />

              <motion.div
                className={`${styles.initialOverlay} ${
                  heroOverlayHidden ? styles.overlayHidden : ''
                }`}
                style={{
                  opacity: initialOverlayOpacity,
                  y: initialOverlayY,
                }}
              >
                <span className={styles.kicker}>
                  Costume Design &amp; Fashion Studio
                </span>
                <RixaWordmark
                  tone="light"
                  size="hero"
                  className={styles.heroWordmark}
                />
                <p className={styles.tagline}>
                  Where Creativity Meets Fashion Technology.
                </p>

                <div className={styles.scrollHint} aria-hidden="true">
                  <span>Scroll to enter the studio</span>
                  <ChevronDown
                    size={16}
                    strokeWidth={1.8}
                    className={styles.scrollArrow}
                  />
                </div>
              </motion.div>
            </motion.div>

            {/* Layer 2: Runway Video Editorial Section — Scroll-to-Zoom-In to Full Screen */}
            <motion.section
              id="atelier-vision"
              className={styles.zoomSection}
              style={{
                opacity: runwayOpacity,
                scale: runwayScale,
                y: runwayY,
                borderRadius: runwayRadius,
                pointerEvents: runwayPointerEvents,
              }}
              aria-label="The RIXA Experience"
            >
              <div className={styles.runwayBackdrop} aria-hidden="true">
                <video
                  ref={runwayVideoRef}
                  className={styles.runwayVideo}
                  src="/videos/rixa-runway.mp4"
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="auto"
                  disablePictureInPicture
                />
                <div className={styles.runwayScrim} />
              </div>

              <motion.div
                className={styles.editorialContainer}
                style={{
                  opacity: runwayContentOpacity,
                  y: runwayContentY,
                }}
              >
                <div className={styles.editorialRule} />

                <div className={styles.editorialGrid}>
                  <div className={styles.editorialLabelCol}>
                    <span className={styles.sectionEyebrow}>
                      The RIXA Experience
                    </span>
                    <p className={styles.sectionMeta}>
                      Department of Costume Design &amp; Fashion
                    </p>
                  </div>

                  <div className={styles.editorialContentCol}>
                    <h1 className={styles.editorialHeadline}>
                      Transform Your Imagination Into Reality.
                    </h1>
                    <p className={styles.editorialDescription}>
                      An innovative fashion design learning experience that
                      brings creativity, digital visualization and modern design
                      technology together.
                    </p>

                    <div className={styles.ctaRow}>
                      <Link href="/login" className={styles.primaryCta}>
                        <span className={styles.ctaContent}>
                          <span>ENTER RIXA</span>
                          <ArrowRight
                            size={17}
                            strokeWidth={1.9}
                            aria-hidden="true"
                          />
                        </span>
                      </Link>
                    </div>
                  </div>
                </div>
              </motion.div>
            </motion.section>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <RixaWordmark tone="light" size="sm" />
          <p className={styles.footerCopy}>
            RIXA Fashion Design Learning &amp; 3D Visualization Platform
          </p>
        </div>
      </footer>
    </div>
  );
}
