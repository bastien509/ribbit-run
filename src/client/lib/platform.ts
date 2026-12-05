// Thin wrappers around the Devvit client SDK. Outside Reddit (local preview)
// they fall back to plain browser behaviour so the game still runs.
import * as dv from '@devvit/web/client';
import type { LiveMessage } from '../../shared/api';

const onReddit = (): boolean => {
  try {
    return typeof (globalThis as { devvit?: unknown }).devvit === 'object' && !new URLSearchParams(location.search).has('mock');
  } catch {
    return false;
  }
};

export function expand(e: MouseEvent, entry: 'game' | 'editor', title: string): void {
  if (onReddit()) {
    try {
      dv.requestExpandedMode(e, entry, { title });
      return;
    } catch (err) {
      console.error(err);
    }
  }
  location.href = `${entry}.html${location.search}`;
}

export function toast(text: string): void {
  if (onReddit()) {
    try {
      dv.showToast(text);
      return;
    } catch {
      /* fall through */
    }
  }
  window.dispatchEvent(new CustomEvent('ribbit-toast', { detail: text }));
}

export function go(url: string): void {
  if (onReddit()) {
    try {
      dv.navigateTo(url);
      return;
    } catch {
      /* fall through */
    }
  }
  window.open(url, '_blank', 'noopener');
}

export function askLogin(): void {
  try {
    dv.showLoginPrompt();
  } catch {
    toast('Log in to Reddit to save your score.');
  }
}

export function context(): { postData?: Record<string, unknown> | undefined; username?: string | undefined } {
  try {
    const c = (globalThis as { devvit?: { context?: { postData?: Record<string, unknown>; username?: string } } }).devvit?.context;
    return c ?? {};
  } catch {
    return {};
  }
}

/** Listen to other frogs finishing runs. Returns a stop function. */
export async function live(channel: string, onMsg: (m: LiveMessage) => void): Promise<() => void> {
  if (!onReddit()) return () => {};
  try {
    const conn = await dv.connectRealtime({
      channel,
      onMessage: (data) => {
        const m = data as LiveMessage;
        if (m && (m.type === 'run' || m.type === 'vote' || m.type === 'rescue')) onMsg(m);
      },
    });
    return () => {
      void conn.disconnect();
    };
  } catch (err) {
    console.error('realtime', err);
    return () => {};
  }
}

export const store = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(`ribbit:${k}`);
    } catch {
      return null;
    }
  },
  set(k: string, v: string): void {
    try {
      localStorage.setItem(`ribbit:${k}`, v);
    } catch {
      /* private mode */
    }
  },
};
