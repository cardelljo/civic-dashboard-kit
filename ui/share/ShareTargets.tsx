'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import ShareButton from './ShareButton';
import { CAPTURE_ATTR } from './shareUtils';

export type ShareTargetsProps = {
  /** Which elements are shareable blocks. All three dashboards use `.stat-card`. */
  selector?: string;
  /** Where a block's title comes from: its first own heading. */
  headingSelector?: string;
  /** Limit the scan to this part of the page. */
  rootSelector?: string;
};

type Target = { slot: HTMLElement; id: string; title: string };

const SLOT_ATTR = 'data-share-slot';

/** GitHub-style heading anchor: lower-case words joined by hyphens. */
export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/g, '') || 'block'
  );
}

function scan(selector: string, headingSelector: string, rootSelector: string): Target[] {
  const root = document.querySelector(rootSelector) ?? document.body;
  const out: Target[] = [];
  root.querySelectorAll<HTMLElement>(selector).forEach((card) => {
    if (card.getAttribute('data-share') === 'off') return;
    // The card's own heading, not one inside a nested card.
    const heading = Array.from(card.querySelectorAll<HTMLElement>(headingSelector)).find(
      (h) => h.closest(selector) === card,
    );
    if (!heading) return;
    const title = (heading.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!title) return;

    if (!card.id) {
      const base = slugify(title);
      let id = base;
      for (let n = 2; document.getElementById(id); n += 1) id = `${base}-${n}`;
      card.id = id;
    }
    card.setAttribute(CAPTURE_ATTR, '');

    let slot = heading.querySelector<HTMLElement>(`:scope > [${SLOT_ATTR}]`);
    if (!slot) {
      slot = document.createElement('span');
      slot.setAttribute(SLOT_ATTR, '');
      slot.style.display = 'inline-flex';
      slot.style.verticalAlign = 'middle';
      slot.style.marginLeft = '0.25rem';
      heading.appendChild(slot);
    }
    out.push({ slot, id: card.id, title });
  });
  return out;
}

/**
 * Gives every card on the page a share button, without touching each card.
 *
 * On mount it finds each block (`.stat-card` by default) that has a heading,
 * gives the block an id from its heading if it has none, marks it as the
 * image to take, and places a small `ShareButton` after the heading. It
 * re-scans when the page changes (tabs, toggles, late-loading charts).
 *
 * Trade-offs, on purpose:
 *  - An id made from a heading changes if the heading is reworded, and old
 *    links then land at the top of the page. Give a card an explicit `id` to
 *    keep its link stable; an existing id is always kept.
 *  - Ids are set after hydration, so the browser's own `#jump` cannot find
 *    them; `ShareHashScroller` retries until they exist.
 *  - `data-share="off"` on a card leaves it out.
 */
export default function ShareTargets({
  selector = '.stat-card',
  headingSelector = 'h2, h3, h4',
  rootSelector = 'main',
}: ShareTargetsProps) {
  const [targets, setTargets] = useState<Target[]>([]);

  useEffect(() => {
    let frame = 0;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = scan(selector, headingSelector, rootSelector);
        setTargets((prev) =>
          prev.length === next.length && prev.every((t, i) => t.slot === next[i].slot && t.title === next[i].title)
            ? prev
            : next,
        );
      });
    };
    run();
    const root = document.querySelector(rootSelector) ?? document.body;
    const observer = new MutationObserver((records) => {
      // Ignore changes inside our own slots (menus opening and closing).
      if (records.every((r) => (r.target as Element).closest?.(`[${SLOT_ATTR}]`))) return;
      run();
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [selector, headingSelector, rootSelector]);

  return (
    <>
      {targets.map((t) =>
        createPortal(<ShareButton title={t.title} anchorId={t.id} size="sm" />, t.slot, t.id),
      )}
    </>
  );
}
