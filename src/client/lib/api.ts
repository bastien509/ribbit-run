import type { FinishRequest, FinishResponse, SimpleResponse, StartResponse, StateResponse } from '../../shared/api';
import type { WorldId } from '../../shared/engine';

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}${location.search.includes('mock') ? location.search : ''}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? null : JSON.stringify(body),
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({ ok: false, message: 'No connection.' }))) as T & { message?: string };
  if (!res.ok) throw new Error(data.message ?? `Error ${res.status}`);
  return data;
}

export const api = {
  state: () => call<StateResponse>('state'),
  start: () => call<StartResponse>('start', {}),
  finish: (b: FinishRequest) => call<FinishResponse>('finish', b),
  vote: (world: WorldId) => call<{ ok: boolean; votes: Partial<Record<WorldId, number>> }>('vote', { world }),
  share: () => call<SimpleResponse>('share', {}),
  subscribe: () => call<SimpleResponse>('subscribe', {}),
};
