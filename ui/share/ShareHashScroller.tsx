'use client';

import { useEffect } from 'react';

export type ShareHashScrollerProps = {
  /**
   * Pixels to leave above the block. Omit to measure the page's sticky or
   * fixed `<header>`, so the block doesn't land underneath it.
   */
  offset?: number;
};

function headerOffset(): number {
  const header = document.querySelector('header');
  if (!header) return 8;
  const pos = window.getComputedStyle(header).position;
  return pos === 'sticky' || pos === 'fixed' ? header.getBoundingClientRect().height + 8 : 8;
}

function targetFromHash(): HTMLElement | null {
  const raw = window.location.hash.slice(1);
  if (!raw) return null;
  let id = raw;
  try {
    id = decodeURIComponent(raw);
  } catch {
    /* keep the raw value */
  }
  return document.getElementById(id);
}

/**
 * Makes a shared `#block` link land on its block.
 *
 * The browser's own jump happens before charts size themselves, so on a long
 * dashboard the block drifts away as the page above it grows. This jumps
 * again once the page has loaded, then once more after late layout, minus the
 * sticky header, and briefly rings the block so a visitor sees what was
 * shared. Renders nothing. Mount it once per page (a layout is fine).
 */
export default function ShareHashScroller({ offset }: ShareHashScrollerProps) {
  useEffect(() => {
    const timers: number[] = [];

    const jump = () => {
      const el = targetFromHash();
      if (!el) return null;
      const top = el.getBoundingClientRect().top + window.scrollY - (offset ?? headerOffset());
      window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
      return el;
    };

    const ring = (el: HTMLElement) => {
      if (typeof el.animate !== 'function') return;
      el.animate(
        [
          { boxShadow: '0 0 0 4px rgba(100, 116, 139, 0.45)' },
          { boxShadow: '0 0 0 4px rgba(100, 116, 139, 0.45)', offset: 0.6 },
          { boxShadow: '0 0 0 4px rgba(100, 116, 139, 0)' },
        ],
        { duration: 2200, easing: 'ease-out' },
      );
    };

    // If the visitor starts scrolling, stop pulling them back.
    const cancel = () => {
      timers.forEach((t) => window.clearTimeout(t));
      timers.length = 0;
    };

    const land = () => {
      cancel();
      // The block may not exist yet (ShareTargets gives cards their ids after
      // hydration), and charts and maps keep resizing for a moment after load,
      // so jump now and again shortly.
      jump();
      timers.push(window.setTimeout(jump, 350));
      timers.push(
        window.setTimeout(() => {
          const settled = jump();
          if (settled) ring(settled);
        }, 900),
      );
    };

    if (window.location.hash) {
      if (document.readyState === 'complete') land();
      else window.addEventListener('load', land, { once: true });
    }
    window.addEventListener('hashchange', land);
    window.addEventListener('wheel', cancel, { passive: true });
    window.addEventListener('touchstart', cancel, { passive: true });
    window.addEventListener('keydown', cancel);
    return () => {
      cancel();
      window.removeEventListener('wheel', cancel);
      window.removeEventListener('touchstart', cancel);
      window.removeEventListener('keydown', cancel);
      window.removeEventListener('load', land);
      window.removeEventListener('hashchange', land);
    };
  }, [offset]);

  return null;
}
