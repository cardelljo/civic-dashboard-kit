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
  const font = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const creditFont = `700 ${13 * ratio}px ${font}`;
  // Without a credit the link keeps its original weight; with one it steps back.
  const linkFont = opts.credit ? `400 ${12 * ratio}px ${font}` : `600 ${13 * ratio}px ${font}`;
  const creditLineH = 18 * ratio;
  const linkLineH = 17 * ratio;

  // Measure on a scratch context so the footer's height is known before drawing.
  const scratch = document.createElement('canvas').getContext('2d');
  if (!scratch) throw new Error('Canvas is not available');
  const wrap = (text: string, f: string) => {
    scratch.font = f;
    return wrapText(text, shot.width, (t) => scratch.measureText(t).width);
  };
  const creditLines = opts.credit ? wrap(opts.credit, creditFont) : [];
  // "Powered by … · link" on one line when it fits; otherwise the two parts
  // on their own lines, so a wrap never strands the separator.
  let linkLines = wrap(linkLine(opts.footer, opts.poweredBy), linkFont);
  if (opts.poweredBy && linkLines.length > 1) {
    linkLines = [...wrap(opts.poweredBy, linkFont), ...wrap(opts.footer, linkFont)];
  }
  const textH = creditLines.length * creditLineH + linkLines.length * linkLineH;
  const footerH = Math.max(36 * ratio, textH + 14 * ratio);

  const out = document.createElement('canvas');
  out.width = shot.width + pad * 2;
  out.height = shot.height + pad * 2 + footerH;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');

  ctx.fillStyle = background;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(shot, pad, pad);

  // Footer: a hairline, then the credit (if any), then the link.
  const lineY = pad + shot.height + pad / 2;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(pad, lineY, shot.width, Math.max(1, ratio));
  ctx.textBaseline = 'middle';
  let y = lineY + (footerH - textH) / 2 + ratio;
  ctx.fillStyle = '#1e293b';
  ctx.font = creditFont;
  for (const l of creditLines) {
    ctx.fillText(l, pad, y + creditLineH / 2, shot.width);
    y += creditLineH;
  }
  ctx.fillStyle = '#475569';
  ctx.font = linkFont;
  for (const l of linkLines) {
    ctx.fillText(l, pad, y + linkLineH / 2, shot.width);
    y += linkLineH;
  }

  return new Promise<Blob>((resolve, reject) => {
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the image'))), 'image/png');
  });
}
