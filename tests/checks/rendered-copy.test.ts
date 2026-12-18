import { describe, expect, it } from 'vitest';
import { findProblems, visibleText } from '../../checks/rendered-copy.mjs';

// The redesign's Phase 0 check: rendered pages must not show internal working
// language. These cases are lines that were live on the site before the sweep.
describe('rendered copy check', () => {
  const flagged = [
    'Not yet published on this dashboard — we haven\'t built the Census ACS 5-year (job #3) data feed yet.',
    'BEA CAINC1 (job 30a)',
    "Opportunity Insights' Social Capital Atlas (jobs #26–28) is planned.",
    'Not detailed in sources reviewed this session',
    'per the project’s uploaded PILOT research',
    'used elsewhere on this dashboard (AGENTS.md — one ring per chart)',
    'The extractor is proposed and not built yet.',
    '[Placeholder: advocacy ask to be written by Stand for Children TN]',
    'Figures from data/pilot.json',
    'MLK50 (hand-entered T4)',
    'per PILOT research compiled for this dashboard; not independently verified',
    'BLS/Census Business Dynamics Statistics · via project research synthesis',
    'Headline reviewed 2026-12-01; true for data as of 2026-10.',
    'for the median of the Chamber\'s nine peer metros',
    'We could not locate its primary document, so that figure is not shown',
    "BEA / FRED data we haven't pulled yet",
  ];
  for (const line of flagged) {
    it(`flags: ${line.slice(0, 50)}`, () => {
      expect(findProblems(line).length).toBeGreaterThan(0);
    });
  }

  const clean = [
    'A $33.9M PILOT preceded a plant closure and the loss of more than 500 jobs.',
    'Jobs in Memphis, vs. the same month of 2019',
    'Not detailed in the sources we reviewed',
    'STEM pipeline',
    'for the median of nine peer metros',
  ];
  for (const line of clean) {
    it(`passes: ${line.slice(0, 50)}`, () => {
      expect(findProblems(line)).toEqual([]);
    });
  }

  it('reads visible text only, decoding entities', () => {
    const html =
      '<p>the project&rsquo;s research</p><script>var job = "job #3";</script><img alt="this session">';
    const text = visibleText(html);
    expect(text).toContain('the project’s research');
    expect(text).not.toContain('job #3');
    expect(findProblems(text).map((p) => p.rule).sort()).toEqual([
      '"this session"',
      'internal project reference',
    ]);
  });
});

describe('checkDir', () => {
  it('walks an export, skipping _next, and names the file', async () => {
    const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { checkDir } = await import('../../checks/rendered-copy.mjs');
    const dir = mkdtempSync(join(tmpdir(), 'copy-'));
    mkdirSync(join(dir, 'jail'));
    mkdirSync(join(dir, '_next'));
    writeFileSync(join(dir, 'index.html'), '<p>Jobs in Memphis</p>');
    writeFileSync(join(dir, 'jail', 'index.html'), '<p>See the fetch log</p>');
    writeFileSync(join(dir, '_next', 'x.html'), '<p>this session</p>');
    const problems = checkDir(dir);
    expect(problems).toHaveLength(1);
    expect(problems[0].file).toBe(join(dir, 'jail', 'index.html'));
  });
});
