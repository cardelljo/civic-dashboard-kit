import { IGNORE_ATTR } from './shareUtils';

export type ShareImageOptions = {
  /** Printed under the picture, e.g. "901justice.org/#jail". */
  footer: string;
  /** Page background behind the block. Most dashboard cards are white. */
  background?: string;
  /** Output pixels per CSS pixel. 2 keeps text sharp on phones and in feeds. */
  pixelRatio?: number;
};

/**
 * Picture one block of the page as a PNG with a footer naming where it lives,
 * so an image that travels without its link still says where to find the data.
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
  const footerH = 36 * ratio;
  const out = document.createElement('canvas');
  out.width = shot.width + pad * 2;
  out.height = shot.height + pad * 2 + footerH;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');

  ctx.fillStyle = background;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(shot, pad, pad);

  // Footer: a hairline, then the link.
  const lineY = pad + shot.height + pad / 2;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(pad, lineY, shot.width, Math.max(1, ratio));
  ctx.fillStyle = '#475569';
  ctx.font = `600 ${13 * ratio}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText(opts.footer, pad, lineY + footerH / 2 + ratio, shot.width);

  return new Promise<Blob>((resolve, reject) => {
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the image'))), 'image/png');
  });
}
