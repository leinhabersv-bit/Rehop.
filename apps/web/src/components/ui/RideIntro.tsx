'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowRight, Info, Play, X } from 'lucide-react';
import styles from './ride-intro.module.css';

const clip = '/images/ride-seek-intro.mp4?v=loop';
const demoClip = '/media/ride-and-seek-demo.mp4';

export function RideIntro({ tracking }: { tracking?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const demo = useRef<HTMLDialogElement>(null);
  const demoVideo = useRef<HTMLVideoElement>(null);
  const watchButton = useRef<HTMLButtonElement>(null);
  const [watching, setWatching] = useState(false);

  function openDemo() {
    const panel = demo.current;
    const player = demoVideo.current;
    if (!panel || !player || panel.open) return;
    panel.showModal();
    video.current?.pause();
    setWatching(true);
    player.src = demoClip;
    void player.play().catch(() => {
      // The native controls remain available if autoplay is blocked.
    });
  }

  function closeDemo() {
    const player = demoVideo.current;
    if (player) {
      player.pause();
      player.removeAttribute('src');
      player.load();
    }
    setWatching(false);
    watchButton.current?.focus();
  }

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    function syncPlayback() {
      if (!element) return;
      if (!visible || document.hidden || motion.matches || watching || demo.current?.open) {
        element.pause();
        return;
      }
      if (!element.getAttribute('src')) element.src = clip;
      void element.play().catch(() => {
        // The matching poster remains visible if autoplay is blocked.
      });
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncPlayback();
    });
    observer.observe(element);
    motion.addEventListener('change', syncPlayback);
    document.addEventListener('visibilitychange', syncPlayback);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', syncPlayback);
      document.removeEventListener('visibilitychange', syncPlayback);
      element.pause();
    };
  }, [watching]);

  return (
    <section aria-labelledby="intro-title" className={styles.scene}>
      <video
        ref={video}
        className={styles.video}
        poster="/images/ride-seek-intro.webp?v=loop"
        preload="none"
        muted
        playsInline
        loop
        aria-hidden="true"
      />
      <div className={styles.content}>
        <h1 id="intro-title" className={styles.title}>
          RIDE <span className={styles.amp}>&amp;</span> SEEK
        </h1>
        <p className={styles.tagline}>Rides with a backup plan.</p>
        <div className={styles.actions}>
          {tracking ? <Link href={tracking} className={styles.action}>
            Track ride <ArrowRight size={17} aria-hidden="true" />
          </Link> : <a href="#trip-planner" className={styles.action}>
            Plan your ride <ArrowDown size={17} aria-hidden="true" />
          </a>}
          <button ref={watchButton} type="button" className={styles.watchAction} onClick={openDemo}>
            <Play size={16} aria-hidden="true" /> Watch demo
          </button>
          {!tracking && <a href="#ride-features" className={styles.secondaryAction}>
            <Info size={16} aria-hidden="true" /> How it works
          </a>}
        </div>
      </div>
      <dialog ref={demo} className={styles.demoPanel} aria-labelledby="demo-title" onClose={closeDemo}>
        <div className={styles.demoHeader}>
          <h2 id="demo-title" className={styles.demoTitle}>RIDE &amp; SEEK demo</h2>
          <button type="button" className={styles.demoClose} aria-label="Close demo"
            onClick={() => demo.current?.close()}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <video
          ref={demoVideo}
          className={styles.demoVideo}
          aria-label="RIDE & SEEK product walkthrough"
          controls
          playsInline
          preload="none"
          poster={watching ? '/media/ride-and-seek-demo.webp' : undefined}
        />
      </dialog>
    </section>
  );
}
