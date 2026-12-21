import { type ReactNode, useEffect, useState } from 'react';
import { API_URL } from '../api/client.ts';
import { CricketBall } from './ui.tsx';

const MAX_WAIT_MS = 60_000;

/**
 * Render's free tier sleeps after 15 minutes idle and takes about a minute to wake.
 * Rather than keep-warm pings (against Render's acceptable use policy), the app polls /healthz
 * with backoff and shows why it is waiting.
 */
export function WakeGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'checking' | 'waking' | 'up' | 'down'>('checking');

  useEffect(() => {
    let cancelled = false;
    const started = Date.now();
    const slow = setTimeout(() => !cancelled && setState((s) => (s === 'checking' ? 'waking' : s)), 1500);

    async function poll(delay: number) {
      try {
        const res = await fetch(`${API_URL}/healthz`, { cache: 'no-store' });
        if (res.ok) {
          if (!cancelled) setState('up');
          return;
        }
      } catch {
        // asleep or unreachable: retry below
      }
      if (cancelled) return;
      if (Date.now() - started > MAX_WAIT_MS) {
        setState('down');
        return;
      }
      setState('waking');
      setTimeout(() => void poll(Math.min(delay * 2, 8000)), delay);
    }
    void poll(1000);
    return () => {
      cancelled = true;
      clearTimeout(slow);
    };
  }, []);

  if (state === 'up') return <>{children}</>;
  if (state === 'down') {
    return (
      <div className="error">
        The server didn't answer within a minute. Try reloading the page; if it keeps failing, the API may be
        down.
      </div>
    );
  }
  if (state === 'checking') return null;
  return (
    <div className="notice" role="status">
      <CricketBall className="spin" /> <strong>Waking the server…</strong> The API runs on a free tier that
      sleeps when idle and takes up to a minute to start. This page will load by itself.
    </div>
  );
}
