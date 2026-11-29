'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CircleHelp, X } from 'lucide-react';
import { helpSteps } from './help-steps';
import styles from './guided-help.module.css';

type Step = ReturnType<typeof helpSteps>[number];

function visibleTarget(selector: string) {
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).find(node => {
    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && getComputedStyle(node).visibility === 'visible';
  });
}

export function GuidedHelp({ path, loading }: { path: string; loading: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [index, setIndex] = useState(0);
  const [spot, setSpot] = useState<{
    left: number; top: number; width: number; height: number;
    panelLeft: number; panelTop?: number; panelBottom?: number; panelWidth: number; panelHeight: number;
  }>();
  const current = steps[index];

  function start() {
    const available = helpSteps(path).filter(step => visibleTarget(step.target));
    setIndex(0);
    setSteps(available.length ? available : [{
      target: 'header', title: 'Getting your screen ready',
      text: 'Open Help again once this screen loads to see its controls.',
    }]);
  }

  function select(index: number) {
    setSpot(undefined);
    setIndex(index);
  }

  useEffect(() => {
    if (!current || !dialog.current) return;
    if (!dialog.current.open) dialog.current.showModal();

    const target = visibleTarget(current.target);
    if (!target) {
      // A ride can change stage while its tour is open.
      dialog.current.close();
      return;
    }
    target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });

    const measure = () => {
      if (!target.isConnected) {
        dialog.current?.close();
        return;
      }
      const rect = target.getBoundingClientRect();
      const { innerWidth, innerHeight } = window;
      const left = Math.max(4, rect.left - 6);
      const right = Math.min(innerWidth - 4, rect.right + 6);
      const top = Math.max(4, rect.top - 6);
      const bottom = Math.min(innerHeight - 4, rect.bottom + 6);
      if (right <= left || bottom <= top) return;
      const belowSpace = innerHeight - bottom - 22;
      const aboveSpace = top - 22;
      const leftSpace = left - 22;
      const rightSpace = innerWidth - right - 22;
      const above = aboveSpace > belowSpace;
      const useSide = Math.max(aboveSpace, belowSpace) < 240 && Math.max(leftSpace, rightSpace) >= 260;
      const placeRight = rightSpace >= leftSpace;
      const panelWidth = Math.min(350, useSide ? Math.max(leftSpace, rightSpace) : innerWidth - 24);
      setSpot({
        left, top, width: right - left, height: bottom - top,
        panelLeft: useSide ? (placeRight ? right + 10 : left - panelWidth - 10)
          : Math.max(12, Math.min((left + right - panelWidth) / 2, innerWidth - panelWidth - 12)),
        panelTop: useSide ? 12 : above ? undefined : bottom + 10,
        panelBottom: !useSide && above ? innerHeight - top + 10 : undefined,
        panelWidth,
        panelHeight: useSide ? innerHeight - 24 : Math.max(aboveSpace, belowSpace),
      });
    };

    measure();
    heading.current?.focus({ preventScroll: true });
    const resize = new ResizeObserver(measure);
    resize.observe(target);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [current]);

  return (
    <>
      <button type="button" onClick={start} disabled={loading} aria-label="Help and feature tour"
        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-2 text-xs font-extrabold text-[#173ed7] hover:bg-[#edf1ff] focus-visible:outline-2 focus-visible:outline-[#173ed7] disabled:opacity-60">
        <CircleHelp size={16} aria-hidden="true" /> <span>Help</span>
      </button>
      <dialog ref={dialog} aria-labelledby="feature-tour-title" aria-describedby="feature-tour-detail"
        className={styles.dialog} onClose={() => { setSteps([]); setSpot(undefined); }}>
        {current && <>
          {spot && <div data-tour-spotlight className={styles.spotlight} aria-hidden="true"
            style={{ left: spot.left, top: spot.top, width: spot.width, height: spot.height }} />}
          <div data-tour-card className={styles.card} style={spot ? {
            left: spot.panelLeft, bottom: spot.panelBottom ?? 'auto', top: spot.panelTop ?? 'auto',
            width: spot.panelWidth, maxHeight: spot.panelHeight,
          } : undefined}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#475673]">Quick tour · {index + 1} of {steps.length}</p>
              <button type="button" aria-label="Close tour" className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-[#edf1ff]"
                onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true" /></button>
            </div>
            <div className={styles.copy}>
              <h2 id="feature-tour-title" tabIndex={-1} ref={heading} className="text-xl font-black text-[#171b37] outline-none">{current.title}</h2>
              <p id="feature-tour-detail" className="mt-2 text-sm leading-relaxed text-[#475673]">{current.text}</p>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2">
              <button type="button" className="btn ghost !min-h-11 gap-1.5" disabled={index === 0}
                onClick={() => select(index - 1)}><ArrowLeft size={15} aria-hidden="true" /> Back</button>
              <button type="button" className="btn !min-h-11 gap-1.5"
                onClick={() => index + 1 === steps.length ? dialog.current?.close() : select(index + 1)}>
                {index + 1 === steps.length ? 'Done' : 'Next'} <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        </>}
      </dialog>
    </>
  );
}
