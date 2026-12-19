/**
 * Pure helpers behind `FeedbackBand`: no React, so they are unit-testable
 * without a DOM render.
 */

/** The kinds of input a visitor can pick. The value is what the sheet stores. */
export const FEEDBACK_KINDS = [
  { value: 'idea', label: 'An idea or data request' },
  { value: 'error', label: 'Something looks wrong' },
  { value: 'experience', label: 'My own experience' },
  { value: 'question', label: 'A question' },
] as const;

export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]['value'];

/** "What brought you here?" choices. Optional for the visitor. */
export const FEEDBACK_SOURCES = [
  'A link someone shared',
  'Work or research',
  'A news story',
  'A community meeting',
  'Something else',
] as const;

/** Longest message accepted. The receiving workflow should enforce it too. */
export const MAX_MESSAGE = 4000;

/** Name of the hidden field bots fill and people never see. */
export const HONEYPOT_FIELD = 'website';

export type FeedbackInput = {
  dashboard: string;
  kind: FeedbackKind;
  message: string;
  source?: string;
  email?: string;
  updates?: boolean;
  /** The page and section the visitor wrote from: pathname plus any `#hash`. */
  page: string;
  /** Hidden honeypot. Anything here means a bot. */
  honeypot?: string;
};

/** A loose shape check: something@something.something, no spaces. */
export function looksLikeEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
}

/** Why the form can't be sent yet, in reader words, or null when it can. */
export function validateFeedback(input: Pick<FeedbackInput, 'message' | 'email'>): string | null {
  const msg = input.message.trim();
  if (!msg) return 'Please write a few words before sending.';
  if (msg.length > MAX_MESSAGE) return `Please keep it under ${MAX_MESSAGE.toLocaleString('en-US')} characters.`;
  const email = (input.email ?? '').trim();
  if (email && !looksLikeEmail(email)) return 'That email address doesn’t look complete.';
  return null;
}

/**
 * The request body. Form-encoded on purpose: a urlencoded POST is a "simple"
 * cross-origin request, so the browser sends it without a CORS preflight,
 * and an n8n Webhook node parses it into `body` fields as-is.
 * `updates` is only "yes" when an email was given.
 */
export function feedbackBody(input: FeedbackInput): URLSearchParams {
  const email = (input.email ?? '').trim();
  const body = new URLSearchParams();
  body.set('dashboard', input.dashboard);
  body.set('kind', input.kind);
  body.set('message', input.message.trim().slice(0, MAX_MESSAGE));
  body.set('source', input.source ?? '');
  body.set('email', email);
  body.set('updates', email && input.updates ? 'yes' : 'no');
  body.set('page', input.page);
  body.set(HONEYPOT_FIELD, input.honeypot ?? '');
  return body;
}

/** The page plus section a visitor is on, without the query string. */
export function currentPage(loc: Pick<Location, 'pathname' | 'hash'> = window.location): string {
  const hash = loc.hash === '#feedback' ? '' : loc.hash;
  return `${loc.pathname}${hash}`;
}
