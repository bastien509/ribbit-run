import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryKv } from '../src/server/core/store';
import { addDays, buildState, finishRun, getCourse, startRun, vote, type Deps } from '../src/server/core/game';
import { solve, voteOptions, worldsFor, type Run } from '../src/shared/engine';

const KEY = '2026-12-07';
function world(user = 'alice') {
  const kv = memoryKv();
  let t = Date.parse(`${KEY}T10:00:00Z`);
  let me = user;
  const sent: unknown[] = [];
  const deps: Deps = { kv, now: () => new Date(t), ident: async () => ({ userId: `t2_${me}`, name: me }), broadcast: async (_c, m) => void sent.push(m), setFlair: async () => {} };
  return { kv, deps, sent, wait: (s: number) => (t += s * 1000), as: (u: string) => (me = u) };
}
const dieEarly: Run = { presses: [] };

test('3 hearts a day: each start uses one, the 4th start is refused', async () => {
  const w = world();
  for (let i = 0; i < 3; i++) {
    const s = await startRun(w.deps, KEY);
    w.wait(30);
    await finishRun(w.deps, KEY, { runId: s.runId, run: dieEarly });
  }
  await assert.rejects(startRun(w.deps, KEY), /No hearts left/);
  assert.equal((await buildState(w.deps, KEY, { userId: 't2_alice', name: 'alice' })).me.heartsLeft, 0);
});

test('reaching home without falling gives the heart back; the server computes the score itself', async () => {
  const w = world();
  const c = await getCourse(w.kv, KEY);
  const run = solve(c)!;
  const s = await startRun(w.deps, KEY);
  w.wait(200);
  const r = await finishRun(w.deps, KEY, { runId: s.runId, run, score: 999999 } as never);
  assert.ok(r.outcome.finished && r.heartKept);
  assert.equal(r.state.me.heartsLeft, 3);
  assert.ok(r.outcome.score < 999999 && r.outcome.score > 500);
  assert.equal(r.state.stats.top[0]!.score, r.outcome.score);
});

test('a run sent faster than real time is refused, and a run id works only once', async () => {
  const w = world();
  const c = await getCourse(w.kv, KEY);
  const s = await startRun(w.deps, KEY);
  w.wait(5); // the full course takes over a minute
  await assert.rejects(finishRun(w.deps, KEY, { runId: s.runId, run: solve(c)! }), /faster than a frog/);
  await assert.rejects(finishRun(w.deps, KEY, { runId: s.runId, run: dieEarly }), /already ended/);
});

test('leaderboard, death map, live messages and the leader ghost', async () => {
  const w = world();
  const c = await getCourse(w.kv, KEY);
  w.as('bob');
  let s = await startRun(w.deps, KEY);
  w.wait(30);
  await finishRun(w.deps, KEY, { runId: s.runId, run: dieEarly });
  w.as('cara');
  s = await startRun(w.deps, KEY);
  w.wait(200);
  await finishRun(w.deps, KEY, { runId: s.runId, run: solve(c)! });
  const st = await buildState(w.deps, KEY, { userId: 't2_bob', name: 'bob' });
  assert.deepEqual(st.stats.top.map((r) => r.name), ['cara', 'bob']);
  assert.equal(st.stats.rank, 2);
  assert.equal(st.stats.ghost?.name, 'cara');
  assert.ok(st.stats.deaths.length >= 1 && st.stats.deaths[0]!.n === 1);
  assert.equal(st.stats.players, 2);
  assert.equal(w.sent.filter((m) => (m as { type: string }).type === 'run').length, 2);
});

test('the community vote picks tomorrow’s third world', async () => {
  const w = world();
  const tomorrow = addDays(KEY, 1);
  const opts = voteOptions(tomorrow);
  const pickW = opts.find((o) => o !== worldsFor(tomorrow)[2])!;
  for (const u of ['a', 'b', 'c']) {
    w.as(u);
    await vote(w.deps, KEY, pickW);
  }
  w.as('d');
  await vote(w.deps, KEY, opts.find((o) => o !== pickW)!);
  await assert.rejects(vote(w.deps, KEY, 'moon'), /ballot/);
  const c = await getCourse(w.kv, tomorrow);
  assert.equal(c.segments[2]!.world, pickW);
  assert.equal(c.vote, pickW);
});
