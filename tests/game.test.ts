import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryKv } from '../src/server/core/store';
import { addDays, buildState, finishRun, getCourse, recapText, startRun, vote, yesterdayOf, type Deps } from '../src/server/core/game';
import { nextOutfit, outfitFor, rescueGoal, solve, voteOptions, worldsFor, type Run } from '../src/shared/engine';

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

test('bringing the frog home completes the day and still uses the heart; the server computes the score itself', async () => {
  const w = world();
  const c = await getCourse(w.kv, KEY);
  const run = solve(c)!;
  const s = await startRun(w.deps, KEY);
  w.wait(200);
  const r = await finishRun(w.deps, KEY, { runId: s.runId, run, score: 999999 } as never);
  assert.ok(r.outcome.finished && r.completed);
  assert.equal(r.state.me.heartsLeft, 2, 'every run uses a heart, even a finished one');
  assert.equal(r.state.me.completed, true);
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

test('rescue goal: frogs saved by everyone fill one bar; reaching it gives golden frogs and a bonus heart tomorrow', async () => {
  const w = world();
  const c = await getCourse(w.kv, KEY);
  const run = solve(c)!;
  const goal = rescueGoal(0);
  assert.equal(goal, 8);
  for (let i = 0; i < goal; i++) {
    w.as(`saver${i}`);
    const s = await startRun(w.deps, KEY);
    w.wait(200);
    await finishRun(w.deps, KEY, { runId: s.runId, run });
  }
  const st = await buildState(w.deps, KEY, { userId: 't2_saver0', name: 'saver0' });
  assert.deepEqual(st.stats.rescue, { goal: 8, saved: 8, reached: true });
  assert.equal(w.sent.filter((m) => (m as { type: string }).type === 'rescue').length, 1, 'one celebration when the goal is crossed');
  // the next day: golden frogs, 4 hearts, and a bigger goal
  const tomorrow = addDays(KEY, 1);
  const t = await buildState(w.deps, tomorrow, { userId: 't2_new', name: 'new' });
  assert.equal(t.stats.golden, true);
  assert.equal(t.me.heartsMax, 4);
  assert.equal(t.stats.rescue.goal, rescueGoal(8));
});

test('daily recap names the Frog of the Day, the deadliest spot and the rescue result', async () => {
  const w = world();
  const c = await getCourse(w.kv, KEY);
  w.as('champ');
  let s = await startRun(w.deps, KEY);
  w.wait(200);
  await finishRun(w.deps, KEY, { runId: s.runId, run: solve(c)! });
  for (const u of ['a', 'b']) {
    w.as(u);
    s = await startRun(w.deps, KEY);
    w.wait(30);
    await finishRun(w.deps, KEY, { runId: s.runId, run: dieEarly });
  }
  const tomorrow = addDays(KEY, 1);
  const y = await yesterdayOf(w.kv, tomorrow);
  assert.ok(y);
  assert.equal(y!.winner?.name, 'champ');
  assert.equal(y!.players, 3);
  assert.equal(y!.deadliest?.n, 2);
  assert.equal(y!.rescued, false);
  const text = recapText(y!, await getCourse(w.kv, tomorrow));
  assert.match(text, /Frog of the Day:\*\* u\/champ/);
  assert.match(text, /Deadliest spot/);
  assert.match(text, /1\/8 frogs made it home/);
  assert.equal(await yesterdayOf(w.kv, KEY), null, 'no recap when nobody played the day before');
});

test('streak outfits: scarf at 2 days, hat at 5, shades at 10, crown at 20', () => {
  assert.equal(outfitFor(1), 'none');
  assert.equal(outfitFor(2), 'scarf');
  assert.equal(outfitFor(7), 'hat');
  assert.equal(outfitFor(12), 'glasses');
  assert.equal(outfitFor(30), 'crown');
  assert.equal(nextOutfit(3)?.outfit, 'hat');
  assert.equal(nextOutfit(25), null);
});
