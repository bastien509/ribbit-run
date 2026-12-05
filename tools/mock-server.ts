// Local test server. NOT deployed. Runs the real game API on memory storage with a fake identity
// and simulated players, so the UI can be tested without Reddit.
//   http://localhost:8790/splash.html?mock&day=2026-12-07&user=alice   (&anon=1, &fake=0, &unlimited = endless hearts)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { Hono } from 'hono';
import { makeApi } from '../src/server/routes/api';
import { memoryKv } from '../src/server/core/store';
import { addDays, finishRun, getCourse, startRun, vote, type Deps } from '../src/server/core/game';
import { replay, rng, solve, voteOptions, type Run } from '../src/shared/engine';

const kv = memoryKv();
const boot = Date.now();
let shift = 0;
let req = new URL('http://x/');
const now = () => {
  const day = req.searchParams.get('day');
  return day ? new Date(Date.parse(`${day}T10:00:00Z`) + (Date.now() - boot) + shift) : new Date(Date.now() + shift);
};
const user = () => req.searchParams.get('user') ?? 'you';
const deps: Deps = {
  kv,
  now,
  ident: async () => (req.searchParams.get('anon') ? null : { userId: `t2_${user()}`, name: user() }),
  broadcast: async () => {},
  setFlair: async (n, t) => console.log(`[flair] ${n}: ${t}`),
};
const app = new Hono();
app.route('/api', makeApi(deps, { postKey: () => req.searchParams.get('day') ?? undefined, comment: async (t) => console.log(`[comment as ${user()}]\n${t}`), subscribe: async () => console.log('[subscribe]') }));

const NAMES = ['lilypad_lou', 'toadally_rad', 'hopscotch_hal', 'ribbit_rita', 'pondering_pete', 'croak_n_roll', 'tadpole_tia', 'bullfrog_bo', 'swampy_sue', 'leapy_lee', 'mossy_max', 'fly_catcher_fay', 'greenhopper', 'puddle_jumper', 'bogwalker', 'reed_runner', 'newt_nora', 'marsh_mike', 'drizzle_dee', 'lotus_lars'];
const seeded = new Set<string>();
async function seed(key: string, n: number, withYesterday = true) {
  if (seeded.has(key)) return;
  seeded.add(key);
  // yesterday's players too, so the recap card and the rescue goal have history
  if (withYesterday) await seed(addDays(key, -1), n, false);
  const keep = req;
  const c = await getCourse(kv, key);
  const best = solve(c)!;
  const r = rng(77);
  const opts = voteOptions(addDays(key, 1));
  for (let i = 0; i < n; i++) {
    req = new URL(`http://x/?user=${NAMES[i % NAMES.length]}${i >= NAMES.length ? i : ''}&day=${key}`);
    const tries = 1 + Math.floor(r() * 3);
    for (let k = 0; k < tries; k++) {
      // a simulated player follows the solver's run but fumbles one jump somewhere (or none, sometimes)
      const fumble = r() < 0.12 ? -1 : Math.floor(r() * best.presses.length * (0.15 + 0.85 * r()));
      const run: Run = { presses: fumble < 0 ? best.presses : best.presses.slice(0, fumble) }; // stops pressing = falls at the next hazard
      const s = await startRun(deps, key).catch(() => null);
      if (!s) break;
      shift += (replay(c, run).ticks / 60) * 1000 + 3000;
      const res = await finishRun(deps, key, { runId: s.runId, run }).catch((e) => console.error(e));
      if (res && res.outcome.finished) break;
    }
    if (r() < 0.7) await vote(deps, key, opts[Math.floor(r() * r() * opts.length)]!).catch(() => {});
  }
  req = keep;
}

const ROOT = normalize(join(import.meta.dirname, '..', 'dist', 'client'));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.map': 'application/json', '.png': 'image/png', '.txt': 'text/plain' };
createServer(async (inReq, res) => {
  const url = new URL(inReq.url ?? '/', 'http://localhost:8790');
  if (url.pathname.startsWith('/api/')) {
    req = url;
    const fake = Number(url.searchParams.get('fake') ?? 16);
    if (fake > 0) await seed(url.searchParams.get('day') ?? new Date().toISOString().slice(0, 10), fake);
    req = url;
    // test only: &unlimited gives back every heart before each run
    if (url.searchParams.has('unlimited') && url.pathname === '/api/start') {
      const day = url.searchParams.get('day') ?? new Date().toISOString().slice(0, 10);
      await kv.hSet(`d:${day}:hearts`, { [`t2_${user()}`]: '0' });
    }
    const chunks: Buffer[] = [];
    for await (const c of inReq) chunks.push(c as Buffer);
    const r = await app.fetch(new Request(`http://localhost${url.pathname}`, { method: inReq.method, headers: { 'content-type': 'application/json' }, body: inReq.method === 'POST' ? Buffer.concat(chunks) : null }));
    res.writeHead(r.status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  const path = normalize(join(ROOT, url.pathname === '/' ? 'splash.html' : decodeURIComponent(url.pathname)));
  if (!path.startsWith(ROOT)) return void res.writeHead(403).end();
  try {
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(8790, () => console.log('ribbit mock http://localhost:8790/splash.html?mock'));
