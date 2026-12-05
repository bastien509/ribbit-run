import { Hono, type Context } from 'hono';
import type { FinishRequest, SimpleResponse } from '../../shared/api';
import { buildState, finishRun, GameError, resolveKey, resultText, startRun, vote, type Deps } from '../core/game';

export type Platform = {
  postKey: () => unknown;
  comment: (text: string) => Promise<void>;
  subscribe: () => Promise<void>;
};

export function makeApi(deps: Deps, platform: Platform): Hono {
  const api = new Hono();
  const key = () => resolveKey(platform.postKey(), deps.now());
  const wrap = (fn: (c: Context) => Promise<Response>) => async (c: Context) => {
    try {
      return await fn(c);
    } catch (e) {
      if (e instanceof GameError) return c.json({ ok: false, message: e.message }, e.status);
      console.error(e);
      return c.json({ ok: false, message: 'Something went wrong. Please try again.' }, 400);
    }
  };
  const body = async <T>(c: Context): Promise<Partial<T>> => ((await c.req.json().catch(() => ({}))) ?? {}) as Partial<T>;

  api.get('/state', wrap(async (c) => c.json(await buildState(deps, key(), await deps.ident()))));
  api.post('/start', wrap(async (c) => c.json(await startRun(deps, key()))));
  api.post('/finish', wrap(async (c) => c.json(await finishRun(deps, key(), await body<FinishRequest>(c)))));
  api.post(
    '/vote',
    wrap(async (c) => {
      const b = await body<{ world: string }>(c);
      return c.json({ ok: true, votes: await vote(deps, key(), b.world) });
    })
  );
  api.post(
    '/share',
    wrap(async (c) => {
      const who = await deps.ident();
      if (!who) return c.json<SimpleResponse>({ ok: false, message: 'Log in to share.' }, 401);
      const k = key();
      const st = await buildState(deps, k, who);
      if (!st.me.runs.length) return c.json<SimpleResponse>({ ok: false, message: 'Hop at least once first!' }, 400);
      const n = await deps.kv.hIncrBy(`d:${k}:shared`, who.userId, 1);
      if (n > 1) return c.json<SimpleResponse>({ ok: false, message: 'You already shared today.' }, 400);
      await platform.comment(resultText(st));
      return c.json<SimpleResponse>({ ok: true, message: 'Shared in the comments!' });
    })
  );
  api.post(
    '/subscribe',
    wrap(async (c) => {
      await platform.subscribe();
      return c.json<SimpleResponse>({ ok: true, message: 'Joined! A new course hops in every day.' });
    })
  );
  return api;
}
