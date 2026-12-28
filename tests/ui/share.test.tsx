import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ShareButton, ShareCredit, ShareTargets, blockUrl, imageFileName, slugify } from '../../ui';
import * as shareImage from '../../ui/share/shareImage';
import { findAnchor, findCaptureTarget, footerText, linkLine, wrapText } from '../../ui/share/shareUtils';

afterEach(() => {
  vi.restoreAllMocks();
  // @ts-expect-error test cleanup of an optional API
  delete navigator.share;
  // @ts-expect-error test cleanup of an optional API
  delete navigator.canShare;
});

describe('share helpers', () => {
  it('links to the block and drops any query string', () => {
    expect(blockUrl('jail', { origin: 'https://901justice.org', pathname: '/courts/' }))
      .toBe('https://901justice.org/courts/#jail');
  });

  it('makes a safe file name from a heading and site', () => {
    expect(imageFileName('More people are in the jail — than a year ago', '901justice'))
      .toBe('901justice-more-people-are-in-the-jail-than-a-year-ago.png');
    expect(imageFileName('***')).toBe('chart.png');
  });

  it('prints the link without protocol in the image footer', () => {
    expect(footerText('https://www.901economy.org/#pilot')).toBe('901economy.org/#pilot');
  });

  it('wraps footer text at spaces and keeps a long link whole', () => {
    const measure = (t: string) => t.length; // one unit per character
    expect(wrapText('901 Justice · Justice & Safety Alliance', 20, measure))
      .toEqual(['901 Justice ·', 'Justice & Safety', 'Alliance']);
    expect(wrapText('see a-very-long-link.example/path#block', 10, measure))
      .toEqual(['see', 'a-very-long-link.example/path#block']);
    expect(wrapText('', 10, measure)).toEqual([]);
  });

  it('puts the powered-by line before the link, or shows the link alone', () => {
    expect(linkLine('901economy.org/#pilot', 'Powered by Bluff City Tech'))
      .toBe('Powered by Bluff City Tech · 901economy.org/#pilot');
    expect(linkLine('901economy.org/#pilot')).toBe('901economy.org/#pilot');
  });

  it('finds the nearest id for the link and the marked card for the image', () => {
    document.body.innerHTML = `
      <section id="jail"><div data-share-capture id="jail-peers"><span id="btn-host"><i id="b"></i></span></div></section>`;
    const b = document.getElementById('b')!;
    // The button's own wrapper has an id here; the anchor is the nearest
    // *ancestor of the button's parent*, so a wrapper id still counts.
    expect(findAnchor(b)?.id).toBe('btn-host');
    expect(findAnchor(b, 'jail')?.id).toBe('jail');
    expect(findCaptureTarget(b, findAnchor(b, 'jail'))?.id).toBe('jail-peers');
  });
});

describe('ShareButton', () => {
  it('renders one icon button and no visible text until tapped', () => {
    const { container } = render(<ShareButton title="Jail population" />);
    expect(container.textContent).toBe('');
    expect(screen.getByRole('button', { name: 'Share: Jail population' })).toBeTruthy();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('offers copy link and download where the share API is missing', () => {
    render(<ShareButton title="Jail population" />);
    fireEvent.click(screen.getByRole('button', { name: /Share:/ }));
    const items = screen.getAllByRole('menuitem').map((el) => el.textContent?.trim());
    expect(items).toEqual(['Copy link', 'Download image']);
  });

  it('offers share link and share image where the browser can share files', async () => {
    Object.assign(navigator, { share: vi.fn(), canShare: () => true });
    render(<ShareButton title="Jail population" />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: /Share:/ }));
    const items = screen.getAllByRole('menuitem').map((el) => el.textContent?.trim());
    expect(items).toEqual(['Share link', 'Copy link', 'Share image', 'Download image']);
  });

  it('drops the image actions when image is off', () => {
    render(<ShareButton title="Table" image={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Share:/ }));
    expect(screen.getAllByRole('menuitem').map((el) => el.textContent?.trim())).toEqual(['Copy link']);
  });

  it('copies the link to its section', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    render(
      <section id="pilot">
        <ShareButton title="PILOTs" image={false} />
      </section>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Share:/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: /Copy link/ }));
    });
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}${window.location.pathname}#pilot`);
    expect(screen.getByRole('status').textContent).toContain('Link copied');
  });

  it('prints the nearest ShareCredit on the image, and a prop overrides it', async () => {
    const spy = vi.spyOn(shareImage, 'renderShareImage').mockResolvedValue(new Blob());
    render(
      <ShareCredit credit="901 Education · Stand for Children Tennessee" poweredBy="Powered by Bluff City Tech">
        <section id="reading">
          <ShareButton title="Reading" />
        </section>
        <section id="pilot">
          <ShareButton title="PILOTs" credit="901 Economy" />
        </section>
      </ShareCredit>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share: Reading' }));
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(spy.mock.calls[0][1]).toMatchObject({
      credit: '901 Education · Stand for Children Tennessee',
      poweredBy: 'Powered by Bluff City Tech',
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share: PILOTs' }));
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(spy.mock.calls[1][1]).toMatchObject({ credit: '901 Economy', poweredBy: 'Powered by Bluff City Tech' });
  });

  it('leaves the credit off without a ShareCredit', async () => {
    const spy = vi.spyOn(shareImage, 'renderShareImage').mockResolvedValue(new Blob());
    render(
      <section id="jail">
        <ShareButton title="Jail" />
      </section>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Share: Jail' }));
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(spy.mock.calls[0][1].credit).toBeUndefined();
    expect(spy.mock.calls[0][1].poweredBy).toBeUndefined();
  });

  it('closes on Escape', () => {
    render(<ShareButton title="x" image={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Share:/ }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('ShareTargets', () => {
  it('slugs headings like GitHub anchors', () => {
    expect(slugify('Jail Population, 2024–2026')).toBe('jail-population-2024-2026');
    expect(slugify('—')).toBe('block');
  });

  it('adds one button per card heading, keeps existing ids, de-duplicates new ones', async () => {
    document.body.innerHTML = '';
    const { container } = render(
      <main>
        <div className="stat-card" id="kept"><h3>Peer jail rates</h3></div>
        <div className="stat-card"><h3>Daily cost</h3></div>
        <div className="stat-card"><h3>Daily cost</h3></div>
        <div className="stat-card"><p>No heading, no button</p></div>
        <div className="stat-card" data-share="off"><h3>Opted out</h3></div>
        <div className="stat-card"><h3>Outer</h3><div className="stat-card"><h4>Inner</h4></div></div>
        <ShareTargets />
      </main>,
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    const ids = Array.from(container.querySelectorAll('.stat-card')).map((c) => c.id);
    expect(ids).toEqual(['kept', 'daily-cost', 'daily-cost-2', '', '', 'outer', 'inner']);
    const labels = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual([
      'Share: Peer jail rates',
      'Share: Daily cost',
      'Share: Daily cost',
      'Share: Outer',
      'Share: Inner',
    ]);
    // Each button sits inside its own card's heading.
    expect(container.querySelector('#kept h3 [data-share-slot] button')).toBeTruthy();
    expect(container.querySelector('#kept')?.hasAttribute('data-share-capture')).toBe(true);
  });
});
