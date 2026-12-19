'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Check, MessageSquare } from 'lucide-react';
import {
  FEEDBACK_KINDS,
  FEEDBACK_SOURCES,
  HONEYPOT_FIELD,
  MAX_MESSAGE,
  currentPage,
  feedbackBody,
  validateFeedback,
  type FeedbackKind,
} from './feedbackUtils';

export type FeedbackBandProps = {
  /**
   * Where the form posts: a webhook that stores the entry (the shared n8n
   * workflow in civic-dashboard-pipeline's `n8n/dashboard-feedback.json`). Empty or missing renders nothing, so a site can ship
   * the band before the endpoint exists without showing a dead form.
   */
  endpoint?: string;
  /** Which dashboard this is, as the stored entry should name it. */
  dashboard: string;
  /** Band heading. */
  heading?: string;
  /** One line under the heading. */
  intro?: string;
  /** Short line beside the send button about what happens to an entry. */
  privacyNote?: string;
  className?: string;
};

type State =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'sent' }
  | { kind: 'error'; text: string };

/**
 * A "help build this" band with a feedback form behind one button.
 *
 * Closed, it is a heading, one line and a button, so it costs a page little.
 * Open, it asks what kind of input this is, the message, what brought the
 * visitor here, and an optional email for updates. The page and section the
 * visitor wrote from go along with it. A link to `#feedback` opens it.
 *
 * Posting is form-encoded (no CORS preflight). The endpoint must answer with
 * a 2xx and allow the site's origin; anything else shows an error and keeps
 * what was typed. A hidden honeypot field travels with each entry so the
 * workflow can drop bot posts.
 */
export default function FeedbackBand({
  endpoint,
  dashboard,
  heading = 'Help build this dashboard',
  intro = 'Tell us what’s useful, what’s missing, or what you want to know.',
  privacyNote = 'We read every message. Your email is only used to reply or send updates you ask for.',
  className,
}: FeedbackBandProps) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [kind, setKind] = useState<FeedbackKind>('idea');
  const [message, setMessage] = useState('');
  const [source, setSource] = useState('');
  const [email, setEmail] = useState('');
  const [updates, setUpdates] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const formId = useId();

  useEffect(() => {
    const check = () => {
      if (window.location.hash === '#feedback') setOpen(true);
    };
    check();
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
  }, []);

  useEffect(() => {
    if (open && state.kind === 'idle') messageRef.current?.focus({ preventScroll: true });
  }, [open, state.kind]);

  if (!endpoint) return null;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = validateFeedback({ message, email });
    if (problem) {
      setState({ kind: 'error', text: problem });
      return;
    }
    setState({ kind: 'sending' });
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        body: feedbackBody({
          dashboard,
          kind,
          message,
          source,
          email,
          updates,
          page: currentPage(),
          honeypot,
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setState({ kind: 'sent' });
      setMessage('');
      setSource('');
      setEmail('');
      setUpdates(false);
    } catch {
      setState({ kind: 'error', text: 'That didn’t send. Please try again in a moment.' });
    }
  };

  const label = 'block text-sm font-semibold text-slate-800 mb-1';
  const field =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300';

  return (
    <section id="feedback" aria-labelledby={`${formId}-h`} className={className ?? 'bg-slate-50 border-t border-slate-200'}>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <h2 id={`${formId}-h`} className="font-display text-xl sm:text-2xl font-bold text-slate-900">
          {heading}
        </h2>
        <p className="mt-1 text-base text-slate-700">{intro}</p>

        {state.kind === 'sent' ? (
          <div role="status" className="mt-5 flex items-start gap-2 rounded-lg bg-white border border-slate-200 p-4 text-slate-800">
            <Check className="w-5 h-5 mt-0.5 text-emerald-600 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Thank you. We got it.</p>
              <button
                type="button"
                className="mt-1 text-sm underline text-slate-700 hover:text-slate-900"
                onClick={() => setState({ kind: 'idle' })}
              >
                Send something else
              </button>
            </div>
          </div>
        ) : !open ? (
          <button
            type="button"
            aria-controls={`${formId}-form`}
            aria-expanded={false}
            onClick={() => setOpen(true)}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
          >
            <MessageSquare className="w-4 h-4" aria-hidden="true" />
            Share your input
          </button>
        ) : (
          <form id={`${formId}-form`} onSubmit={onSubmit} noValidate className="mt-5 space-y-5">
            <fieldset>
              <legend className={label}>What would you like to share?</legend>
              <div className="flex flex-wrap gap-2">
                {FEEDBACK_KINDS.map((k) => (
                  <label
                    key={k.value}
                    className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm ${
                      kind === k.value ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-800'
                    }`}
                  >
                    <input
                      type="radio"
                      name="kind"
                      value={k.value}
                      checked={kind === k.value}
                      onChange={() => setKind(k.value)}
                      className="sr-only"
                    />
                    {k.label}
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor={`${formId}-msg`} className={label}>
                Your message
              </label>
              <textarea
                id={`${formId}-msg`}
                ref={messageRef}
                name="message"
                required
                rows={5}
                maxLength={MAX_MESSAGE}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className={field}
              />
            </div>

            <div>
              <label htmlFor={`${formId}-src`} className={label}>
                What brought you here? <span className="font-normal text-slate-500">(optional)</span>
              </label>
              <select id={`${formId}-src`} name="source" value={source} onChange={(e) => setSource(e.target.value)} className={field}>
                <option value="">Choose one</option>
                {FEEDBACK_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor={`${formId}-email`} className={label}>
                Email <span className="font-normal text-slate-500">(optional, if you’d like a reply)</span>
              </label>
              <input
                id={`${formId}-email`}
                type="email"
                name="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={field}
              />
              {email.trim() && (
                <label className="mt-2 flex items-center gap-2 text-sm text-slate-800">
                  <input type="checkbox" checked={updates} onChange={(e) => setUpdates(e.target.checked)} />
                  Send me updates about this dashboard
                </label>
              )}
            </div>

            {/* Honeypot: hidden from people and screen readers; bots fill it. */}
            <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
              <label>
                Website
                <input
                  type="text"
                  name={HONEYPOT_FIELD}
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </label>
            </div>

            {state.kind === 'error' && (
              <p role="alert" className="text-sm font-semibold text-red-700">
                {state.text}
              </p>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <button
                type="submit"
                disabled={state.kind === 'sending'}
                className="inline-flex justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-60"
              >
                {state.kind === 'sending' ? 'Sending…' : 'Send'}
              </button>
              <p className="text-sm text-slate-600">{privacyNote}</p>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
