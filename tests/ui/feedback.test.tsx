import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FeedbackBand, feedbackBody, validateFeedback } from '../../ui';
import { currentPage } from '../../ui/feedback/feedbackUtils';

afterEach(() => {
  vi.restoreAllMocks();
  window.location.hash = '';
});

describe('feedback helpers', () => {
  it('needs a message and a complete email if one is given', () => {
    expect(validateFeedback({ message: '   ' })).toMatch(/few words/);
    expect(validateFeedback({ message: 'hi', email: 'me@' })).toMatch(/email/);
    expect(validateFeedback({ message: 'hi', email: 'me@example.org' })).toBeNull();
    expect(validateFeedback({ message: 'x'.repeat(4001) })).toMatch(/under/);
  });

  it('sends updates=yes only with an email', () => {
    const base = { dashboard: '901 Justice', kind: 'idea' as const, message: ' more court data ', page: '/courts/#bail' };
    const noEmail = feedbackBody({ ...base, updates: true });
    expect(noEmail.get('updates')).toBe('no');
    expect(noEmail.get('message')).toBe('more court data');
    const withEmail = feedbackBody({ ...base, email: ' a@b.co ', updates: true });
    expect(withEmail.get('updates')).toBe('yes');
    expect(withEmail.get('email')).toBe('a@b.co');
    expect(withEmail.get('website')).toBe('');
  });

  it('records the page and section, but not the band itself', () => {
    expect(currentPage({ pathname: '/courts/', hash: '#bail' })).toBe('/courts/#bail');
    expect(currentPage({ pathname: '/', hash: '#feedback' })).toBe('/');
  });
});

describe('FeedbackBand', () => {
  it('renders nothing without an endpoint', () => {
    const { container } = render(<FeedbackBand dashboard="901 Justice" />);
    expect(container.innerHTML).toBe('');
  });

  it('opens, posts the entry and thanks the visitor', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    render(<FeedbackBand endpoint="https://n8n.example.org/webhook/feedback" dashboard="901 Education" />);
    fireEvent.click(screen.getByRole('button', { name: /share your input/i }));
    fireEvent.click(screen.getByLabelText('Something looks wrong'));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'The 2024 number looks off' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://n8n.example.org/webhook/feedback');
    const body = init.body as URLSearchParams;
    expect(body.get('dashboard')).toBe('901 Education');
    expect(body.get('kind')).toBe('error');
    expect(body.get('message')).toBe('The 2024 number looks off');
    expect(screen.getByRole('status').textContent).toMatch(/thank you/i);
  });

  it('keeps what was typed and says so when sending fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    render(<FeedbackBand endpoint="https://n8n.example.org/webhook/feedback" dashboard="901 Economy" />);
    fireEvent.click(screen.getByRole('button', { name: /share your input/i }));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'PILOT data by year' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    expect(screen.getByRole('alert').textContent).toMatch(/didn’t send/);
    expect((screen.getByLabelText('Your message') as HTMLTextAreaElement).value).toBe('PILOT data by year');
  });

  it('does not post an empty message', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<FeedbackBand endpoint="https://n8n.example.org/webhook/feedback" dashboard="901 Justice" />);
    fireEvent.click(screen.getByRole('button', { name: /share your input/i }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/few words/);
  });

  it('opens from a #feedback link', () => {
    window.location.hash = '#feedback';
    render(<FeedbackBand endpoint="https://n8n.example.org/webhook/feedback" dashboard="901 Justice" />);
    expect(screen.getByLabelText('Your message')).toBeTruthy();
  });
});
