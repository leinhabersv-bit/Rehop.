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
    left: number; top: number; width: number; height: number; panelLeft: number; panelEdge: number; above: boolean;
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
      const rect = target.getBoundingClientRect();
      const { innerWidth, innerHeight } = window;
      const left = Math.max(4, rect.left - 6);
      const right = Math.min(innerWidth - 4, rect.right + 6);
      const top = Math.max(4, rect.top - 6);
      const bottom = Math.min(innerHeight - 4, rect.bottom + 6);
      const panelWidth = Math.min(350, innerWidth - 24);
      const above = top > innerHeight - bottom;

      if (right <= left || bottom <= top) return;
      setSpot({
        left, top, width: right - left, height: bottom - top,
        panelLeft: Math.max(12, Math.min((left + right - panelWidth) / 2, innerWidth - panelWidth - 12)),
        panelEdge: above ? innerHeight - top + 10 : bottom + 10,
        above,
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
          <div className={styles.card} style={spot ? {
            left: spot.panelLeft, bottom: spot.above ? spot.panelEdge : 'auto',
            top: spot.above ? 'auto' : spot.panelEdge,
          } : undefined}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#475673]">Quick tour · {index + 1} of {steps.length}</p>
              <button type="button" aria-label="Close tour" className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-[#edf1ff]"
                onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true" /></button>
            </div>
            <h2 id="feature-tour-title" tabIndex={-1} ref={heading} className="text-xl font-black text-[#171b37] outline-none">{current.title}</h2>
            <p id="feature-tour-detail" className="mt-2 text-sm leading-relaxed text-[#475673]">{current.text}</p>
            <div className="mt-4 flex items-center justify-between gap-2">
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
