import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloneFrog, generateCourse, newFrog, step, type Course, type FrogState, type Hazard } from '../src/shared/engine';

// Human fairness: walking up to each obstacle, how many different takeoff frames (with any hold) get the frog safely past it?
function windows(c: Course) {
  // tick -> walking state on an empty copy of the course (x depends only on time)
  const empty: Course = { ...c, hazards: [], flies: [] };
  const walk: FrogState[] = [];
  const f = newFrog();
  while (f.x < c.length - 50) { walk.push(cloneFrog(f)); step(empty, f, false, false); }
  const out: { kind: string; win: number }[] = [];
  const groups: Hazard[][] = [];
  for (const z of c.hazards) { const g = groups[groups.length - 1]; if (g && z.x - (g[g.length - 1]!.x + g[g.length - 1]!.w) < 40) g.push(z); else groups.push([z]); }
  for (const g of groups) {
    const z0 = g[0]!, zEnd = Math.max(...g.map((z) => z.x + z.w));
    const sub: Course = { ...c, hazards: g, flies: [] };
    let win = 0;
    for (const s of walk) {
      if (s.x < z0.x - 240 || s.x > z0.x + 10) continue;
      let ok = false;
      for (const hold of [0, 3, 6, 9, 12, 15, 18, 21, 26]) {
        const q = cloneFrog(s); const at = q.tick; let dead = false;
        while (q.x < zEnd + 60) { const r = step(sub, q, q.tick === at, q.tick <= at + hold); if (r === 'finish') break; if (r) { dead = true; break; } }
        if (!dead) { ok = true; break; }
      }
      if (ok) win++;
    }
    out.push({ kind: g.map((z) => z.kind).join('+'), win });
  }
  return out;
}

test('every obstacle leaves a human-sized timing window (at least 8 frames, median at least 15)', () => {
  const all: number[] = [];
  for (let i = 0; i < 10; i++) {
    const k = new Date(Date.UTC(2026, 11, 4 + i)).toISOString().slice(0, 10);
    for (const w of windows(generateCourse(k, 1))) {
      assert.ok(w.win >= 8, `${k}: ${w.kind} leaves only ${w.win} frames`);
      all.push(w.win);
    }
  }
  all.sort((a, b) => a - b);
  assert.ok(all[Math.floor(all.length / 2)]! >= 15);
});
