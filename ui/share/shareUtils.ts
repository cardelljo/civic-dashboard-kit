/**
 * Pure helpers behind `ShareButton`: no React, so they are unit-testable
 * without a DOM render and reusable by a dashboard that wants its own trigger.
 */

/** Attribute that marks the element a share image is taken of. */
export const CAPTURE_ATTR = 'data-share-capture';
/** Attribute that keeps an element (the share button itself) out of the image. */
export const IGNORE_ATTR = 'data-share-ignore';

/**
 * The link to one block of a page: the current page plus `#id`.
 * Query strings are dropped on purpose: a shared link should point at the
 * block, not carry whatever filter or tracking state the sharer happened to have.
 */
export function blockUrl(id: string, loc: Pick<Location, 'origin' | 'pathname'> = window.location): string {
  return `${loc.origin}${loc.pathname}#${encodeURIComponent(id)}`;
}

/**
 * The element a share button links to: an explicit id wins, otherwise the
 * nearest ancestor that has an id (a dashboard `<section id>` or chart card).
 */
export function findAnchor(from: Element, anchorId?: string): HTMLElement | null {
  if (anchorId) return document.getElementById(anchorId);
  const el = from.parentElement?.closest<HTMLElement>('[id]');
  return el ?? null;
}

/**
 * The element pictured in a share image: the nearest ancestor marked
 * `data-share-capture`, else the anchor itself.
 */
export function findCaptureTarget(from: Element, anchor: HTMLElement | null): HTMLElement | null {
  return from.closest<HTMLElement>(`[${CAPTURE_ATTR}]`) ?? anchor;
}

/** A short, safe file name from a block title: "Jail population" -> "jail-population.png". */
export function imageFileName(title: string, prefix?: string): string {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/g, '');
  const parts = [prefix && slug(prefix), slug(title)].filter(Boolean);
  return `${parts.join('-') || 'chart'}.png`;
}

/** The footer line printed under a share image: where the chart lives. */
export function footerText(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/^www\./, '');
}

/**
 * Break `text` into lines no wider than `maxWidth`, at spaces. A single word
 * wider than the line (a long link) gets a line of its own rather than being
 * cut. `measure` is the canvas's measureText width, injected so this stays
 * testable without a canvas.
 */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (!line || measure(next) <= maxWidth) {
      line = next;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * The footer's second line: "Powered by … · link", or the link alone.
 */
export function linkLine(link: string, poweredBy?: string): string {
  return poweredBy ? `${poweredBy} · ${link}` : link;
}
