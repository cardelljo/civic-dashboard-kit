import { IGNORE_ATTR, linkLine, wrapText } from './shareUtils';

export type ShareImageOptions = {
  /** Printed under the picture, e.g. "901justice.org/#jail". */
  footer: string;
  /**
   * Bold line above the link naming the dashboard and its host, e.g.
   * "901 Education · Stand for Children Tennessee". Usually set once per
   * dashboard with `ShareCredit`. Omit for the link-only footer.
   */
  credit?: string;
  /** Printed before the link, e.g. "Powered by Bluff City Tech". */
  poweredBy?: string;
  /** Page background behind the block. Most dashboard cards are white. */
  background?: string;
  /** Output pixels per CSS pixel. 2 keeps text sharp on phones and in feeds. */
  pixelRatio?: number;
};

/**
 * Picture one block of the page as a PNG with a footer naming where it lives
 * (and, with `credit`, whose dashboard it is), so an image that travels
 * without its link still says where to find the data.
 *
 * html-to-image is imported on demand: it only loads for someone who taps
 * share, not for every visitor.
 */
export async function renderShareImage(node: HTMLElement, opts: ShareImageOptions): Promise<Blob> {
  const { toCanvas } = await import('html-to-image');
  const ratio = opts.pixelRatio ?? 2;
  const background = opts.background ?? '#ffffff';

  const shot = await toCanvas(node, {
    pixelRatio: ratio,
    backgroundColor: background,
    cacheBust: true,
    filter: (n: Node) => !(n instanceof Element && n.hasAttribute(IGNORE_ATTR)),
  });

  const pad = 20 * ratio;
  const family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const credited = Boolean(opts.credit);

  // Measure on a scratch context so the footer's height is known before drawing.
  const scratch = document.createElement('canvas').getContext('2d');
  if (!scratch) throw new Error('Canvas is not available');
  const widthAt = (text: string, f: string) => {
    scratch.font = f;
    return scratch.measureText(text).width;
  };
  const wrap = (text: string, f: string) => wrapText(text, shot.width, (t) => widthAt(t, f));
  // The largest size from `sizes` at which `text` fits on one line, else the smallest.
  const fit = (text: string, weight: number, sizes: number[]) => {
    for (const px of sizes) {
      const f = `${weight} ${px * ratio}px ${family}`;
      if (widthAt(text, f) <= shot.width) return { f, px };
    }
    const px = sizes[sizes.length - 1];
    return { f: `${weight} ${px * ratio}px ${family}`, px };
  };

  // The credit stays small so the picture, not the footer, fills the image:
  // one line where it fits (stepping down to 9px), wrapped only past that.
  const credit = opts.credit ? fit(opts.credit, 700, [11, 10, 9]) : null;
  const creditLines = credit ? wrap(opts.credit as string, credit.f) : [];
  // "Powered by … · link" on one line when it fits; otherwise the two parts
  // on their own lines, so a wrap never strands the separator. Without a
  // credit the link keeps its original size and weight.
  const joined = linkLine(opts.footer, opts.poweredBy);
  // The link is never larger than the credit above it (9px at the least).
  const linkMax = credit ? Math.max(9, credit.px - 1) : 13;
  const link = credited
    ? fit(joined, 400, [10, 9].filter((px) => px <= linkMax))
    : { f: `600 ${13 * ratio}px ${family}`, px: 13 };
  let linkLines = wrap(joined, link.f);
  if (opts.poweredBy && linkLines.length > 1) {
    linkLines = [...wrap(opts.poweredBy, link.f), ...wrap(opts.footer, link.f)];
  }
  const creditLineH = (credit ? credit.px + 3 : 0) * ratio;
  const linkLineH = (link.px + 3) * ratio;
  const textH = creditLines.length * creditLineH + linkLines.length * linkLineH;

  // Hairline just under the picture, then the text, then a small margin.
  const lineY = pad + shot.height + (credited ? 8 : 10) * ratio;
  const textTop = lineY + (credited ? 6 : 8) * ratio;
  const out = document.createElement('canvas');
  out.width = shot.width + pad * 2;
  out.height = Math.round(textTop + textH + (credited ? 10 : 12) * ratio);
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');

  ctx.fillStyle = background;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(shot, pad, pad);

  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(pad, lineY, shot.width, Math.max(1, ratio));
  ctx.textBaseline = 'middle';
  let y = textTop;
  if (credit) {
    ctx.fillStyle = '#1e293b';
    ctx.font = credit.f;
    for (const l of creditLines) {
      ctx.fillText(l, pad, y + creditLineH / 2, shot.width);
      y += creditLineH;
    }
  }
  ctx.fillStyle = '#475569';
  ctx.font = link.f;
  for (const l of linkLines) {
    ctx.fillText(l, pad, y + linkLineH / 2, shot.width);
    y += linkLineH;
  }

  return new Promise<Blob>((resolve, reject) => {
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the image'))), 'image/png');
  });
}
