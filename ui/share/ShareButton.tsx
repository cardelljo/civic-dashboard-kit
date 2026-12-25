'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Check, Download, Link, Share2 } from 'lucide-react';
import { renderShareImage } from './shareImage';
import { useShareCredit } from './ShareCredit';
import {
  IGNORE_ATTR,
  blockUrl,
  findAnchor,
  findCaptureTarget,
  footerText,
  imageFileName,
} from './shareUtils';

export type ShareButtonProps = {
  /**
   * What is being shared, in reader words: the share-sheet title and the image
   * file name. Usually the block's heading.
   */
  title: string;
  /**
   * The id the link points at. Omit to use the nearest ancestor with an id
   * (the `<section id>` or chart card the button sits in).
   */
  anchorId?: string;
  /**
   * Offer the image actions. Default true. Turn off for a block that does not
   * picture well on its own (a long table, a map that needs its tiles).
   */
  image?: boolean;
  /** Prefix for the image file name. Defaults to the site's host name. */
  siteName?: string;
  /** Background behind the pictured block. Default white. */
  imageBackground?: string;
  /**
   * Bold credit line on the image. Defaults to the nearest `ShareCredit`.
   */
  credit?: string;
  /** Printed before the link on the image. Defaults to the nearest `ShareCredit`. */
  poweredBy?: string;
  /** `sm` sits inline after a card heading without growing its line. */
  size?: 'md' | 'sm';
  className?: string;
};

type Status = { kind: 'ok' | 'error'; text: string } | null;

type NavigatorWithShare = Navigator & {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
};

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

/**
 * A small share control for one block of a dashboard: a link straight to it,
 * and a picture of it to download or send.
 *
 * It renders one icon button and no text, so it adds nothing to read. Tapping
 * it opens a short menu:
 *
 *  - **Share link** (phones and anywhere the Web Share API exists) or
 *    **Copy link**: the page URL plus `#id` of the block.
 *  - **Share image** (where the browser can share files, i.e. most phones):
 *    sends a PNG of the block through the system share sheet.
 *  - **Download image**: saves the same PNG.
 *
 * The picture is the nearest ancestor marked `data-share-capture`, else the
 * linked element, with a footer naming its link (and, under `ShareCredit`,
 * the dashboard and its host). The button and its menu
 * carry `data-share-ignore`, so they stay out of the picture. Rendering starts
 * when the menu opens, so the file is usually ready by the time "Share image"
 * is tapped -- Safari only allows sharing a file close to the tap.
 *
 * Pair it with `ShareHashScroller` once per page, so a shared link lands on
 * the block after charts finish laying out.
 */
export default function ShareButton({
  title,
  anchorId,
  image = true,
  siteName,
  imageBackground,
  credit,
  poweredBy,
  size = 'md',
  className,
}: ShareButtonProps) {
  const inherited = useShareCredit();
  const imageCredit = credit ?? inherited.credit;
  const imagePoweredBy = poweredBy ?? inherited.poweredBy;
  const rootRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [alignLeft, setAlignLeft] = useState(false);
  const [canShareLink, setCanShareLink] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);
  const imageRef = useRef<Promise<Blob> | null>(null);
  const menuId = useId();

  useEffect(() => {
    const nav = navigator as NavigatorWithShare;
    setCanShareLink(typeof nav.share === 'function');
    try {
      const probe = new File([new Blob()], 'probe.png', { type: 'image/png' });
      setCanShareFiles(typeof nav.canShare === 'function' && nav.canShare({ files: [probe] }));
    } catch {
      setCanShareFiles(false);
    }
  }, []);

  // Close on outside tap or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const resolveUrl = useCallback(() => {
    const root = rootRef.current;
    if (!root) return null;
    const anchor = findAnchor(root, anchorId);
    return anchor?.id ? blockUrl(anchor.id) : window.location.href.split('#')[0];
  }, [anchorId]);

  const startImage = useCallback(() => {
    const root = rootRef.current;
    if (!root || !image) return null;
    if (!imageRef.current) {
      const target = findCaptureTarget(root, findAnchor(root, anchorId));
      const url = resolveUrl();
      if (!target || !url) return null;
      imageRef.current = renderShareImage(target, {
        footer: footerText(url),
        credit: imageCredit,
        poweredBy: imagePoweredBy,
        background: imageBackground,
      });
      // A failed render should be retried on the next tap, not cached.
      imageRef.current.catch(() => {
        imageRef.current = null;
      });
    }
    return imageRef.current;
  }, [anchorId, image, imageBackground, imageCredit, imagePoweredBy, resolveUrl]);

  const toggle = () => {
    setStatus(null);
    if (!open) {
      // Open toward whichever side has room for the menu.
      const rect = rootRef.current?.getBoundingClientRect();
      setAlignLeft(rect ? rect.right < 224 : false);
      imageRef.current = null; // the block may have changed since last time
      // Defer so the menu paints before the DOM clone starts.
      window.setTimeout(() => startImage(), 0);
    }
    setOpen(!open);
  };

  const fileName = () =>
    imageFileName(title, siteName ?? window.location.hostname.split('.')[0]);

  const onCopyLink = async () => {
    const url = resolveUrl();
    if (!url) return;
    const ok = await copyText(url);
    setStatus(ok ? { kind: 'ok', text: 'Link copied' } : { kind: 'error', text: url });
  };

  const onShareLink = async () => {
    const url = resolveUrl();
    if (!url) return;
    try {
      await (navigator as NavigatorWithShare).share?.({ title, url });
      setOpen(false);
    } catch (err) {
      if (!isAbort(err)) await onCopyLink();
    }
  };

  const onDownload = async () => {
    const pending = startImage();
    if (!pending) return;
    setStatus({ kind: 'ok', text: 'Making image…' });
    try {
      const blob = await pending;
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = fileName();
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
      setStatus({ kind: 'ok', text: 'Image saved' });
    } catch {
      setStatus({ kind: 'error', text: "Couldn't make the image" });
    }
  };

  const onShareImage = async () => {
    const pending = startImage();
    if (!pending) return;
    try {
      const blob = await pending;
      const file = new File([blob], fileName(), { type: 'image/png' });
      const url = resolveUrl() ?? undefined;
      // The link goes in `text`, not `url`: some share targets drop the file
      // when a url is passed. The footer printed on the image carries it too.
      await (navigator as NavigatorWithShare).share?.({ title, text: url, files: [file] });
      setOpen(false);
    } catch (err) {
      if (isAbort(err)) return;
      // NotAllowedError (the tap went stale while the image rendered) or a
      // target that refuses files: save it instead so the reader still gets it.
      await onDownload();
    }
  };

  const item =
    'flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-800 hover:bg-slate-100 focus:bg-slate-100 focus:outline-none';

  return (
    <span
      ref={rootRef}
      className={`relative inline-flex ${className ?? ''}`}
      {...{ [IGNORE_ATTR]: '' }}
    >
      <button
        type="button"
        onClick={toggle}
        aria-label={`Share: ${title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title="Share"
        className={`inline-flex items-center justify-center rounded-full ${
          size === 'sm' ? '-my-1.5 h-8 w-8' : 'h-9 w-9'
        } text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400`}
      >
        <Share2 aria-hidden="true" className={size === 'sm' ? 'h-4 w-4' : 'h-[18px] w-[18px]'} />
      </button>
      {open && (
        <span
          id={menuId}
          role="menu"
          className={`absolute ${alignLeft ? 'left-0' : 'right-0'} top-full z-40 mt-1 block w-52 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-left normal-case tracking-normal shadow-lg`}
        >
          {canShareLink ? (
            <button type="button" role="menuitem" className={item} onClick={onShareLink}>
              <Share2 aria-hidden="true" className="h-4 w-4 text-slate-500" /> Share link
            </button>
          ) : null}
          <button type="button" role="menuitem" className={item} onClick={onCopyLink}>
            <Link aria-hidden="true" className="h-4 w-4 text-slate-500" /> Copy link
          </button>
          {image && canShareFiles ? (
            <button type="button" role="menuitem" className={item} onClick={onShareImage}>
              <Share2 aria-hidden="true" className="h-4 w-4 text-slate-500" /> Share image
            </button>
          ) : null}
          {image ? (
            <button type="button" role="menuitem" className={item} onClick={onDownload}>
              <Download aria-hidden="true" className="h-4 w-4 text-slate-500" /> Download image
            </button>
          ) : null}
          {status ? (
            <span
              role="status"
              className={`flex items-center gap-1.5 break-all border-t border-slate-100 px-3 py-2 text-xs font-medium ${
                status.kind === 'ok' ? 'text-slate-600' : 'text-slate-800'
              }`}
            >
              {status.kind === 'ok' && status.text !== 'Making image…' ? (
                <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              ) : null}
              {status.text}
            </span>
          ) : null}
        </span>
      )}
    </span>
  );
}
