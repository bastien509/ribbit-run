import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateCourse, lastWorldCourse, newFrog, replay, solve, step, validRun, voteOptions, worldsFor, WORLD_IDS, type Course } from '../src/shared/engine';

const days: string[] = [];
for (let i = 0; i < 60; i++) days.push(new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10));
const cache = new Map<string, Course>();
const course = (k: string) => cache.get(k) ?? (cache.set(k, generateCourse(k, 1)), cache.get(k)!);

test('every daily course is proven beatable: the solver finds a run and the replay reaches the finish', () => {
  for (const k of days) {
    const c = course(k);
    const run = solve(c);
    assert.ok(run, `${k}: no solution`);
    const o = replay(c, run!);
    assert.ok(o.finished, `${k}: solver run does not finish (died: ${o.death?.kind} at ${o.death?.x})`);
    assert.ok(c.hazards.length >= 18, `${k}: too few hazards (${c.hazards.length})`);
  }
});

test('courses are deterministic and differ day to day', () => {
  const a = generateCourse(days[3]!, 1), b = generateCourse(days[3]!, 1), c = generateCourse(days[4]!, 1);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.hazards, c.hazards);
});

test('doing nothing dies at the first hazard; a run is replayed exactly the same twice', () => {
  const c = course(days[0]!);
  const idle = replay(c, { presses: [] });
  assert.ok(!idle.finished && idle.death);
  const run = solve(c)!;
  assert.deepEqual(replay(c, run), replay(c, run));
});

test('weekends get a fourth world; the community vote picks the third', () => {
  assert.equal(worldsFor('2026-12-05').length, 4); // Saturday
  assert.equal(worldsFor('2026-12-07').length, 3); // Monday
  const opts = voteOptions('2026-12-07');
  assert.equal(opts.length, 3);
  for (const w of opts) assert.equal(worldsFor('2026-12-07', w)[2], w);
  assert.ok(opts.every((w) => WORLD_IDS.includes(w)));
});

test('bad run payloads are rejected', () => {
  assert.ok(validRun({ presses: [[1, 5], [9, 9]] }));
  for (const bad of [null, {}, { presses: 'x' }, { presses: [[5, 1]] }, { presses: [[1, 5], [5, 7]] }, { presses: [[1.5, 2]] }, { presses: Array.from({ length: 2001 }, (_, i) => [i * 2, i * 2]) }])
    assert.ok(!validRun(bad), JSON.stringify(bad).slice(0, 40));
});

test('the last world has birds: a full leap under one gets the frog snatched, earlier worlds have none', () => {
  for (let i = 0; i < 6; i++) {
    const k = new Date(Date.UTC(2026, 11, 4 + i)).toISOString().slice(0, 10);
    const c = generateCourse(k, 1);
    const last = c.segments[c.segments.length - 1]!;
    const birds = c.hazards.filter((z) => z.kind === 'bird');
    assert.ok(birds.length >= 3, `${k}: only ${birds.length} birds`);
    assert.ok(birds.every((b) => b.x >= last.start - 40), `${k}: a bird outside the last world`);
    // a lone bird over flat ground: walking is safe, a full leap is not
    const b = birds[0]!;
    const sky: Course = { ...c, hazards: [{ ...b }], flies: [] };
    const walk = replay(sky, { presses: [] }, 60 * 60);
    assert.ok(walk.death === null || walk.death.kind !== 'bird');
    const f = newFrog();
    let death = null;
    while (f.x < b.x + b.w + 40 && !death) {
      const r = step(sky, f, f.x >= b.x - 60 && f.x < b.x - 60 + 4, f.x >= b.x - 60 && f.x < b.x + 100);
      if (r && r !== 'finish') death = r;
    }
    assert.equal(death?.kind, 'bird', `${k}: a full leap under the bird at h=${b.h} was not caught`);
  }
});

test('last-world practice keeps the real timing: every practice map is beatable', () => {
  for (let i = 0; i < 10; i++) {
    const k = new Date(Date.UTC(2026, 11, 4 + i)).toISOString().slice(0, 10);
    for (const vote of [undefined, ...WORLD_IDS]) {
      const p = lastWorldCourse(generateCourse(k, 1, vote));
      const run = solve(p);
      assert.ok(run, `${k} vote ${vote}: practice of ${p.segments[0]!.world} has no solution`);
      assert.ok(replay(p, run).finished);
    }
  }
});
