#!/usr/bin/env node
// Fails a build when a rendered page shows internal working language to readers:
// job numbers, "this session", repo file names, extractor and fetch-log talk,
// unfilled "[Placeholder" copy, review stamps and research notes. Redesign Phase 0
// (trust sweep), per docs/REDESIGN_DIRECTION_2026-10.md. Moved here from 901economy's
// scripts/check_rendered_copy.mjs (2026-11-14) so all three dashboards run one rule set.
//
// Usage, after `npm run build` (a static export):
//   npx check-rendered-copy [outDir]          (default: out)
// or import { RULES, visibleText, findProblems, checkDir } from
//   'civic-dashboard-kit/checks/rendered-copy'.
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RULES = [
  { name: 'job number', re: /\bjobs? #\s?\d+|\bjob \d+[a-z]\b/i },
  { name: '"this session"', re: /\bthis session\b/i },
  { name: 'repo file name', re: /\b[\w-]+\.(?:md|py|tsx?|sql)\b/ },
  { name: 'data file name', re: /\bdata\/[\w-]+\.json\b/ },
  { name: 'extractor or fetch talk', re: /\bextractors?\b|\bfetch[ _]log\b|\bfetch_[a-z_]+/i },
  { name: 'internal project reference', re: /\b(?:this|the) project['’]s\b/i },
  { name: 'placeholder copy', re: /\[placeholder/i },
  { name: 'source tier label', re: /\bhand-entered T\d\b/i },
  { name: 'research notes', re: /\bcompiled for this dashboard\b|\bproject research synthesis\b/i },
  { name: 'review stamp', re: /\bHeadline reviewed\b/i },
  { name: 'Chamber label', re: /\bChamber['’]s (?:nine|ten|\d+) peer/i },
  { name: 'research gap note', re: /\bwe could not (?:locate|confirm|reach)\b|\bwe haven['’]t (?:built|pulled)\b/i },
];

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', mdash: '—', ndash: '–' };

/** Visible text of an HTML page: drops scripts, styles and tags, keeps title/alt/aria-label. */
export function visibleText(html) {
  const attrs = [...html.matchAll(/\s(?:title|alt|aria-label)="([^"]*)"/g)].map((m) => m[1]);
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, '\n');
  return [body, ...attrs]
    .join('\n')
    .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e) =>
      e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENTITIES[e] ?? m),
    );
}

/** Every rule match in some text, one entry per line and rule. */
export function findProblems(text, rules = RULES) {
  const out = [];
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    for (const rule of rules) {
      const m = line.match(rule.re);
      if (m) out.push({ rule: rule.name, match: m[0], line: line.slice(0, 160) });
    }
  }
  return out;
}

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === '_next' ? [] : htmlFiles(p);
    return name.endsWith('.html') ? [p] : [];
  });
}

/** Problems in every .html page under a static export directory. */
export function checkDir(dir, rules = RULES) {
  return htmlFiles(dir).flatMap((file) =>
    findProblems(visibleText(readFileSync(file, 'utf8')), rules).map((p) => ({ file, ...p })),
  );
}

function isMain() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isMain()) {
  const dir = process.argv[2] ?? 'out';
  const problems = checkDir(dir);
  for (const p of problems) console.log(`${p.file}: ${p.rule}: "${p.match}" in: ${p.line}`);
  if (problems.length) {
    console.error(`\n${problems.length} piece(s) of internal language on rendered pages. Reword them for readers.`);
    process.exit(1);
  }
  console.log('Rendered copy check passed: no internal language found.');
}
