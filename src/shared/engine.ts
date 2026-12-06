// Ribbit Run engine. Shared by the client (to play and draw) and the server (to replay and verify).
// The simulation is deterministic: fixed 60 Hz ticks and only + - * / on numbers, so the same
// inputs give the same result in every browser and on the server.

export const TICK_HZ = 60;
export const HEARTS = 3;

// ---------------------------------------------------------------- seeded random

export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length)]!;
const between = (r: () => number, a: number, b: number) => Math.round(a + r() * (b - a));

// ---------------------------------------------------------------- worlds

export type WorldId = 'kitchen' | 'woods' | 'garden' | 'pond' | 'volcano';
export type HazardKind = 'pot' | 'burner' | 'fire' | 'hole' | 'icehole' | 'icicle' | 'lava' | 'geyser' | 'croc' | 'bird';

export const WORLDS: Record<WorldId, { name: string; icon: string; speed: number; blurb: string }> = {
  kitchen: { name: 'Hot Kitchen', icon: '🍲', speed: 3.2, blurb: 'Boiling pots and stove burners' },
  woods: { name: 'Campfire Woods', icon: '🔥', speed: 3.4, blurb: 'Campfires in the dark forest' },
  garden: { name: 'Hole-y Garden', icon: '🌻', speed: 3.5, blurb: 'Holes everywhere. Mind your step' },
  pond: { name: 'Frozen Pond', icon: '🧊', speed: 3.6, blurb: 'Ice holes below, icicles above' },
  volcano: { name: 'Lava Swamp', icon: '🌋', speed: 3.8, blurb: 'Lava pools, geysers and crocodiles' },
};
export const WORLD_IDS = Object.keys(WORLDS) as WorldId[];

export const DEATH_TEXT: Record<HazardKind, { verb: string; icon: string }> = {
  pot: { verb: 'boiled in a pot', icon: '🍲' },
  burner: { verb: 'toasted on a burner', icon: '♨️' },
  fire: { verb: 'singed by a campfire', icon: '🔥' },
  hole: { verb: 'fell down a hole', icon: '⚫' },
  icehole: { verb: 'fell through the ice', icon: '🧊' },
  icicle: { verb: 'bonked by an icicle', icon: '🥶' },
  lava: { verb: 'melted in lava', icon: '🌋' },
  geyser: { verb: 'launched by a geyser', icon: '💨' },
  croc: { verb: 'snapped by a crocodile', icon: '🐊' },
  bird: { verb: 'snatched by a bird', icon: '🦅' },
};

/** A hazard on the course. Gaps (hole, icehole, lava) are deadly to stand over; the rest are deadly to touch. */
export type Hazard = {
  kind: HazardKind;
  x: number;
  w: number;
  /** Height of the solid part (0 for gaps). For icicles and birds: the bottom edge, measured from the ground. */
  h: number;
  /** Pulsing hazards (burner, geyser, croc) are dangerous only while "on". */
  period?: number;
  on?: number;
  phase?: number;
};
export type Fly = { x: number; y: number };
export type Segment = { world: WorldId; start: number; end: number };
export type Course = { key: string; num: number; length: number; segments: Segment[]; hazards: Hazard[]; flies: Fly[]; vote?: WorldId | undefined };

// Frog physics (units: world units and ticks)
export const FROG = { w: 30, h: 24, x0: 120 };
const JUMP_V = 9.2;
const G_HOLD = 0.36; // gravity while rising and the button is held
const G = 0.78;
const BUFFER = 7; // a press this many ticks before landing still counts
const MAX_HOLD = 26;

export const WORLD_LEN = 3600;
const SAFE_START = 520;

/** Is a pulsing hazard dangerous at this tick? */
export function isOn(z: Hazard, tick: number): boolean {
  if (!z.period) return true;
  return (tick + (z.phase ?? 0)) % z.period < (z.on ?? z.period);
}

/** The visible height of a hazard at a tick (for drawing and collision). */
export function hazardHeight(z: Hazard, tick: number): number {
  if (z.kind === 'burner') return isOn(z, tick) ? z.h : 4;
  if (z.kind === 'geyser') return isOn(z, tick) ? z.h : 10;
  if (z.kind === 'croc') return isOn(z, tick) ? z.h : 18;
  return z.h;
}

const isGap = (k: HazardKind) => k === 'hole' || k === 'icehole' || k === 'lava';

// ---------------------------------------------------------------- simulation

export type Press = [down: number, up: number];
export type Run = { presses: Press[] };
export type Outcome = {
  ticks: number;
  x: number;
  flies: number;
  finished: boolean;
  death: null | { kind: HazardKind; x: number; world: WorldId; tick: number };
  score: number;
  meters: number;
};

export const METERS = (x: number) => Math.max(0, Math.floor((x - FROG.x0) / 20));
export function scoreOf(o: { x: number; flies: number; finished: boolean }): number {
  return METERS(o.x) + o.flies * 25 + (o.finished ? 500 : 0);
}

export type FrogState = { tick: number; x: number; y: number; vy: number; grounded: boolean; holding: boolean; holdT: number; buffered: number; flies: number; got: Set<number> };

export function newFrog(): FrogState {
  return { tick: 0, x: FROG.x0, y: 0, vy: 0, grounded: true, holding: false, holdT: 0, buffered: -999, flies: 0, got: new Set() };
}
export const cloneFrog = (f: FrogState): FrogState => ({ ...f, got: new Set(f.got) });

function speedAt(c: Course, x: number): number {
  for (const s of c.segments) if (x < s.end) return WORLDS[s.world].speed;
  return WORLDS[c.segments[c.segments.length - 1]!.world].speed;
}
export function worldAt(c: Course, x: number): WorldId {
  for (const s of c.segments) if (x < s.end) return s.world;
  return c.segments[c.segments.length - 1]!.world;
}

/**
 * Advances the frog one tick. `down` is true on the tick the button is pressed, `held` while it stays down.
 * Returns a death if the frog hits a hazard this tick.
 */
export function step(c: Course, f: FrogState, down: boolean, held: boolean): Outcome['death'] | 'finish' | null {
  const t = f.tick;
  if (down) f.buffered = t;
  // jump: on the ground and pressed now (or a few ticks before landing)
  if (f.grounded && t - f.buffered <= BUFFER) {
    f.vy = JUMP_V;
    f.grounded = false;
    f.buffered = -999;
    f.holding = true;
    f.holdT = 0;
  }
  if (!held) f.holding = false;
  if (f.holding) f.holdT++;
  if (f.holdT > MAX_HOLD) f.holding = false;

  f.x += speedAt(c, f.x);
  if (!f.grounded) {
    f.vy -= f.holding && f.vy > 0 ? G_HOLD : G;
    f.y += f.vy;
  }
  const fx0 = f.x - FROG.w / 2 + 4;
  const fx1 = f.x + FROG.w / 2 - 4;
  if (f.y <= 0) {
    // on the ground: deadly if the frog's middle is over a hole, the ice or lava
    let gap: Hazard | undefined;
    for (const z of c.hazards) {
      if (z.x > f.x) break;
      if (isGap(z.kind) && f.x > z.x + 6 && f.x < z.x + z.w - 6) {
        gap = z;
        break;
      }
    }
    if (gap) {
      f.tick++;
      return { kind: gap.kind, x: f.x, world: worldAt(c, f.x), tick: f.tick };
    }
    f.y = 0;
    f.vy = 0;
    f.grounded = true;
  }

  // solid hazards
  const fy0 = f.y + 2;
  const fy1 = f.y + FROG.h - 2;
  for (const z of c.hazards) {
    if (z.x > fx1 + 4) break;
    if (z.x + z.w < fx0 || isGap(z.kind)) continue;
    if (z.kind === 'icicle' || z.kind === 'bird') {
      if (fy1 > z.h) {
        f.tick++;
        return { kind: z.kind, x: f.x, world: worldAt(c, f.x), tick: f.tick };
      }
      continue;
    }
    const hh = hazardHeight(z, t);
    if (!isOn(z, t)) continue;
    if (fy0 < hh) {
      f.tick++;
      return { kind: z.kind, x: f.x, world: worldAt(c, f.x), tick: f.tick };
    }
  }
  // flies
  for (let i = 0; i < c.flies.length; i++) {
    const fl = c.flies[i]!;
    if (fl.x > fx1 + 20) break;
    if (f.got.has(i)) continue;
    if (Math.abs(fl.x - f.x) < 22 && Math.abs(fl.y - (f.y + FROG.h / 2)) < 24) {
      f.got.add(i);
      f.flies++;
    }
  }
  f.tick++;
  if (f.x >= c.length) return 'finish';
  return null;
}

/** Plays a full run from recorded presses (what the server does to verify a score). */
export function replay(c: Course, run: Run, maxTicks = 60 * 60 * 4): Outcome {
  const f = newFrog();
  const presses = run.presses.slice(0, 2000);
  let pi = 0;
  let death: Outcome['death'] = null;
  let finished = false;
  while (f.tick < maxTicks) {
    while (pi < presses.length && presses[pi]![1] < f.tick) pi++;
    const p = presses[pi];
    const down = !!p && p[0] === f.tick;
    const held = !!p && p[0] <= f.tick && f.tick <= p[1];
    const r = step(c, f, down, held);
    if (r === 'finish') {
      finished = true;
      break;
    }
    if (r) {
      death = r;
      break;
    }
  }
  const o = { ticks: f.tick, x: f.x, flies: f.flies, finished };
  return { ...o, death, score: scoreOf(o), meters: METERS(f.x) };
}

/** Checks the shape of a run sent by a client. */
export function validRun(r: unknown): r is Run {
  if (!r || typeof r !== 'object') return false;
  const p = (r as Run).presses;
  if (!Array.isArray(p) || p.length > 2000) return false;
  let last = -1;
  for (const x of p) {
    if (!Array.isArray(x) || x.length !== 2) return false;
    const [a, b] = x;
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < a || a <= last) return false;
    last = b;
  }
  return true;
}

// ---------------------------------------------------------------- course generation

/** Widest solid obstacle of height h a full leap can clear at this speed (simulating the real jump), minus a margin. */
function clearW(speed: number, h: number, margin = 75): number {
  let y = 0, vy = JUMP_V, t = 0, above = 0;
  do {
    vy -= t < MAX_HOLD && vy > 0 ? G_HOLD : G;
    y += vy;
    t++;
    if (y + 2 >= h) above++;
  } while (y > 0);
  return Math.floor(above * speed - (FROG.w - 8) - margin);
}
const cap = (w: number, speed: number, h: number) => Math.min(w, clearW(speed, h));

type Pattern = (r: () => number, x: number, speed: number) => { hazards: Hazard[]; flies: Fly[]; w: number };

const air = (speed: number, hold: boolean) => {
  // distance covered by a short hop / full leap at this speed (for spacing), from the physics above
  const up = hold ? Math.ceil(JUMP_V / G_HOLD) : Math.ceil(JUMP_V / G);
  const peak = hold ? (JUMP_V * JUMP_V) / (2 * G_HOLD) : (JUMP_V * JUMP_V) / (2 * G);
  const down = Math.ceil(Math.sqrt((2 * peak) / G));
  return { dist: (up + down) * speed, peak };
};

const PATTERNS: Record<WorldId, Pattern[]> = {
  kitchen: [
    (r, x, s) => {
      const h = between(r, 30, 44), w = cap(between(r, 40, 56), s, h);
      return { hazards: [{ kind: 'pot', x, w, h }], flies: r() < 0.6 ? [{ x: x + w / 2, y: h + 46 }] : [], w };
    },
    (r, x) => {
      const w = between(r, 50, 70);
      return { hazards: [{ kind: 'burner', x, w, h: 30, period: between(r, 110, 140), on: between(r, 40, 55), phase: between(r, 0, 100) }], flies: [], w };
    },
    (r, x, s) => {
      const w1 = cap(between(r, 40, 50), s, 34), gap = between(r, 160, 200), w2 = cap(between(r, 40, 50), s, 38);
      return { hazards: [{ kind: 'pot', x, w: w1, h: 34 }, { kind: 'pot', x: x + w1 + gap, w: w2, h: 38 }], flies: [{ x: x + w1 + gap / 2, y: 30 }], w: w1 + gap + w2 };
    },
  ],
  woods: [
    (r, x, s) => {
      const h = between(r, 24, 34), w = cap(between(r, 56, 90), s, h);
      return { hazards: [{ kind: 'fire', x, w, h }], flies: r() < 0.7 ? [{ x: x + w / 2, y: 90 }] : [], w };
    },
    (r, x, s) => {
      const h = between(r, 40, 52), w = cap(between(r, 34, 46), s, h);
      return { hazards: [{ kind: 'fire', x, w, h }], flies: [], w };
    },
  ],
  garden: [
    (r, x, s) => {
      const w = Math.min(between(r, 60, 130), air(s, true).dist - 50);
      return { hazards: [{ kind: 'hole', x, w, h: 0 }], flies: w > 100 ? [{ x: x + w / 2, y: 100 }] : [], w };
    },
    (r, x, s) => {
      const w1 = Math.min(between(r, 50, 70), air(s, false).dist - 30), gap = between(r, 120, 150), w2 = Math.min(between(r, 50, 70), air(s, false).dist - 30);
      return { hazards: [{ kind: 'hole', x, w: w1, h: 0 }, { kind: 'hole', x: x + w1 + gap, w: w2, h: 0 }], flies: [{ x: x + w1 + gap / 2, y: 20 }], w: w1 + gap + w2 };
    },
  ],
  pond: [
    (r, x, s) => {
      const w = Math.min(between(r, 60, 120), air(s, true).dist - 50);
      return { hazards: [{ kind: 'icehole', x, w, h: 0 }], flies: [{ x: x + w / 2, y: 95 }], w };
    },
    (r, x, s) => {
      // ice hole with icicles above: a short hop is safe, a full leap bonks your head
      const w = Math.min(between(r, 40, 52), air(s, false).dist - 40);
      return {
        hazards: [
          { kind: 'icicle', x: x - 30, w: w + 60, h: 100 },
          { kind: 'icehole', x, w, h: 0 },
        ],
        flies: [{ x: x + w / 2, y: 40 }],
        w,
      };
    },
  ],
  volcano: [
    (r, x, s) => {
      const w = Math.min(between(r, 90, 140), air(s, true).dist - 46);
      return { hazards: [{ kind: 'lava', x, w, h: 0 }], flies: [{ x: x + w / 2, y: 110 }], w };
    },
    (r, x) => {
      const w = between(r, 36, 44);
      return { hazards: [{ kind: 'geyser', x, w, h: 150, period: between(r, 90, 130), on: between(r, 36, 50), phase: between(r, 0, 120) }], flies: [], w };
    },
    (r, x, s) => {
      const w = cap(between(r, 80, 96), s, 46);
      return { hazards: [{ kind: 'croc', x, w, h: 46, period: between(r, 70, 100), on: between(r, 30, 44), phase: between(r, 0, 90) }], flies: [{ x: x + w / 2, y: 100 }], w };
    },
  ],
};

/** The worlds for a day: two from the date, the third chosen by yesterday's community vote (or the date). */
export function worldsFor(key: string, vote?: WorldId): WorldId[] {
  const r = rng(hashString(`ribbit-worlds:${key}`));
  const order = WORLD_IDS.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const two = order.slice(0, 2);
  const third = vote && !two.includes(vote) ? vote : order[2]!;
  const dow = new Date(`${key}T12:00:00Z`).getUTCDay();
  const list = [...two, third];
  if (dow === 0 || dow === 6) list.push(order.find((w) => !list.includes(w))!); // weekends: a fourth world
  return list;
}

/** Options for tomorrow's community vote: worlds that are not already in tomorrow's first two. */
export function voteOptions(tomorrowKey: string): WorldId[] {
  const two = worldsFor(tomorrowKey).slice(0, 2);
  return WORLD_IDS.filter((w) => !two.includes(w));
}

export let lastFail: { c: Course; at: number } | null = null;
export function generateCourse(key: string, num: number, vote?: WorldId): Course {
  const worlds = worldsFor(key, vote);
  for (let attempt = 0; attempt < 50; attempt++) {
    const r = rng(hashString(`ribbit:${key}:${attempt}`));
    const hazards: Hazard[] = [];
    const flies: Fly[] = [];
    const segments: Segment[] = [];
    let x = SAFE_START;
    let start = 0;
    worlds.forEach((world, wi) => {
      const speed = WORLDS[world].speed;
      const end = start + WORLD_LEN + (wi === 0 ? SAFE_START : 0);
      segments.push({ world, start, end });
      const difficulty = (wi + 1) / worlds.length; // later worlds are denser
      if (wi > 0) x = start + 220;
      while (true) {
        const p = pick(r, PATTERNS[world])(r, x, speed);
        if (x + p.w > end - 260) break;
        hazards.push(...p.hazards);
        flies.push(...p.flies);
        const land = air(speed, true).dist;
        x += p.w + Math.round(land * (1.0 - 0.25 * difficulty)) + between(r, 30, 160);
        if (r() < 0.25) flies.push({ x: x - between(r, 40, 80), y: between(r, 20, 60) });
      }
      start = end;
      x = start;
    });
    hazards.sort((a, b) => a.x - b.x);
    flies.sort((a, b) => a.x - b.x);
    const c: Course = { key, num, length: start, segments, hazards, flies, vote };
    addBirds(c, rng(hashString(`ribbit-birds:${key}:${attempt}`)));
    if (solve(c)) return c;
    lastFail = { c, at: solveStats.furthest };
  }
  throw new Error(`no course for ${key}`);
}

// ---------------------------------------------------------------- birds

/** Takeoff frames (any hold) that get a walking frog safely past these hazards. Same measure as the fairness test. */
function takeoffWindow(c: Course, walk: FrogState[], group: Hazard[]): number {
  const x0 = Math.min(...group.map((z) => z.x));
  const xEnd = Math.max(...group.map((z) => z.x + z.w));
  const sub: Course = { ...c, hazards: group, flies: [] };
  let win = 0;
  for (const s of walk) {
    if (s.x < x0 - 240 || s.x > x0 + 10) continue;
    for (const hold of [0, 3, 6, 9, 12, 15, 18, 21, MAX_HOLD]) {
      const q = cloneFrog(s);
      const at = q.tick;
      let dead = false;
      while (q.x < xEnd + 60) {
        const r = step(sub, q, q.tick === at, q.tick <= at + hold);
        if (r === 'finish') break;
        if (r) { dead = true; break; }
      }
      if (!dead) { win++; break; }
    }
  }
  return win;
}

/** Birds always fly low enough to catch a full leap: the top of the frog at the peak of one, minus a margin. */
const BIRD_MAX_H = (() => {
  let y = 0, vy = JUMP_V, t = 0, top = 0;
  do {
    vy -= t < MAX_HOLD && vy > 0 ? G_HOLD : G;
    y += vy;
    t++;
    top = Math.max(top, y);
  } while (y > 0);
  return Math.floor(top + FROG.h - 2 - 12);
})();
const BIRD_WINDOW = 10; // frames a bird obstacle must still leave (the fairness test asks for 8)

/**
 * The last world before the Home Pond: birds circle above the obstacles. A small hop still works,
 * but a leap that is too high gets the frog snatched. Each bird flies as low as it can while the
 * obstacle stays fair. Earlier worlds are not changed.
 */
function addBirds(c: Course, r: () => number) {
  const last = c.segments[c.segments.length - 1]!;
  const empty: Course = { ...c, hazards: [], flies: [] };
  const walk: FrogState[] = [];
  const f = newFrog();
  while (f.x < c.length - 50) {
    if (f.x > last.start - 300) walk.push(cloneFrog(f));
    step(empty, f, false, false);
  }
  // obstacles of the last world, grouped like the fairness test does
  const groups: Hazard[][] = [];
  for (const z of c.hazards) {
    if (z.x < last.start || z.x + z.w > last.end) continue;
    const g = groups[groups.length - 1];
    if (g && z.x - Math.max(...g.map((q) => q.x + q.w)) < 40) g.push(z);
    else groups.push([z]);
  }
  const birds: Hazard[] = [];
  let skip = 1; // the first obstacle of the world has no bird: time to notice them
  for (const g of groups) {
    if (skip-- > 0 || r() < 0.2 || g.some((z) => z.kind === 'icicle' || z.kind === 'geyser')) continue;
    // a leap low enough for a bird may need a narrower obstacle (wide gaps and big fires): shrink it a little at a time
    const widths = g.map((z) => z.w);
    found: for (const k of [1, 0.85, 0.7, 0.6]) {
      g.forEach((z, i) => (z.w = Math.min(widths[i]!, Math.max(24, Math.round(widths[i]! * k)))));
      const x0 = Math.min(...g.map((z) => z.x)) - 30;
      const x1 = Math.max(...g.map((z) => z.x + z.w)) + 30;
      for (let h = 64; h <= BIRD_MAX_H; h += 6) {
        const bird: Hazard = { kind: 'bird', x: x0, w: x1 - x0, h };
        if (takeoffWindow(c, walk, [bird, ...g]) >= BIRD_WINDOW) {
          birds.push(bird);
          break found;
        }
      }
      g.forEach((z, i) => (z.w = widths[i]!));
    }
  }
  c.hazards.push(...birds);
  c.hazards.sort((a, b) => a.x - b.x);
  // flies inside a bird's reach would only lure the frog into it
  c.flies = c.flies.filter((fl) => !birds.some((b) => fl.x > b.x - 20 && fl.x < b.x + b.w + 20 && fl.y + 12 > b.h - FROG.h));
}

// ---------------------------------------------------------------- last-world practice

/**
 * The day's final world on its own, for local practice. The frog's position is fixed by the tick, so the
 * practice frog enters that world exactly where and when the real one does, and the timed hazards
 * (geysers, crocs, burners) keep the real run's clock. That keeps it as beatable as the full course.
 */
export function lastWorldCourse(c: Course): Course {
  const last = c.segments[c.segments.length - 1]!;
  const empty: Course = { ...c, hazards: [], flies: [] };
  const f = newFrog();
  while (f.x < last.start) step(empty, f, false, false);
  // a run-up at this world's own speed that ends exactly where and when the real frog enters the world
  const speed = WORLDS[last.world].speed;
  const n = Math.ceil(400 / speed);
  const off = f.x - FROG.x0 - n * speed;
  const shift = f.tick - n;
  return {
    ...c,
    key: `${c.key}:last`,
    length: c.length - off,
    segments: [{ world: last.world, start: 0, end: last.end - off }],
    hazards: c.hazards
      .filter((z) => z.x >= last.start - 60)
      .map((z) => ({ ...z, x: z.x - off, ...(z.period ? { phase: ((((z.phase ?? 0) + shift) % z.period) + z.period) % z.period } : {}) })),
    flies: c.flies.filter((fl) => fl.x >= last.start).map((fl) => ({ ...fl, x: fl.x - off })),
  };
}

// ---------------------------------------------------------------- solver

/**
 * Finds a run that reaches the finish, or null. Used to prove every daily course can be beaten.
 * The frog moves at a fixed speed, so when it stands on the ground its whole state is the tick.
 * That makes a depth-first search with a "dead tick" memo fast.
 */
export const solveStats = { furthest: 0 };
export function solve(c: Course, maxTicks = 60 * 60 * 4): Run | null {
  solveStats.furthest = 0;
  const HOLDS = [0, 3, 6, 9, 12, 15, 18, 21, MAX_HOLD];
  const dead = new Set<number>();
  const presses: Press[] = [];

  // jump at `from.tick` holding for `hold` ticks; returns the state on landing
  const leap = (from: FrogState, hold: number): FrogState | 'finish' | null => {
    const f = cloneFrog(from);
    const at = f.tick;
    while (f.tick < maxTicks) {
      const r = step(c, f, f.tick === at, f.tick <= at + hold);
      if (r === 'finish') return 'finish';
      if (r) return null;
      if (f.grounded && f.tick > at + 1) return f;
    }
    return null;
  };

  const dfs = (start: FrogState): boolean => {
    const f = cloneFrog(start);
    // walk along the ground; at every tick try jumping (with each hold), deepest first
    while (f.tick < maxTicks) {
      if (dead.has(f.tick)) return false;
      if (f.x > solveStats.furthest) solveStats.furthest = f.x;
      // only consider jumping when an obstacle is close, like a person would (keeps replays natural)
      let near = false;
      for (const z of c.hazards) {
        if (z.x + z.w < f.x) continue;
        near = z.x - f.x < 150;
        break;
      }
      for (const hold of near ? HOLDS : []) {
        const g = leap(f, hold);
        if (!g) continue;
        presses.push([f.tick, f.tick + hold]);
        if (g === 'finish' || dfs(g)) return true;
        presses.pop();
      }
      dead.add(f.tick);
      const r = step(c, f, false, false);
      if (r === 'finish') return true;
      if (r) return false;
    }
    return false;
  };

  return dfs(newFrog()) ? { presses } : null;
}

// ---------------------------------------------------------------- streak badges

export const BADGES = [
  { days: 2, icon: '🐸', name: 'Tadpole' },
  { days: 5, icon: '🍃', name: 'Lily Hopper' },
  { days: 10, icon: '🌿', name: 'Swamp Champ' },
  { days: 20, icon: '👑', name: 'Frog King' },
] as const;
export function badgeFor(streak: number): string | null {
  let b: string | null = null;
  for (const x of BADGES) if (streak >= x.days) b = `${x.icon} ${x.name}`;
  return b;
}

// ---------------------------------------------------------------- community rescue goal

/** When the subreddit reaches the rescue goal, everyone gets this many extra hearts the next day (and golden frogs). */
export const BONUS_HEARTS = 1;
/** The day's goal: a bit more than yesterday's frogs saved, so it is always a stretch but reachable. */
export function rescueGoal(yesterdaySaved: number): number {
  return Math.max(8, Math.min(500, Math.round(yesterdaySaved * 1.1 + 2)));
}

// ---------------------------------------------------------------- outfits

export type Outfit = 'none' | 'scarf' | 'hat' | 'glasses' | 'crown';
export const OUTFITS: { days: number; outfit: Outfit; icon: string; name: string }[] = [
  { days: 2, outfit: 'scarf', icon: '🧣', name: 'Red scarf' },
  { days: 5, outfit: 'hat', icon: '👒', name: 'Sun hat' },
  { days: 10, outfit: 'glasses', icon: '🕶️', name: 'Cool shades' },
  { days: 20, outfit: 'crown', icon: '👑', name: 'Frog crown' },
];
/** Your frog wears the best outfit your streak has earned. */
export function outfitFor(streak: number): Outfit {
  let o: Outfit = 'none';
  for (const x of OUTFITS) if (streak >= x.days) o = x.outfit;
  return o;
}
export function nextOutfit(streak: number): (typeof OUTFITS)[number] | null {
  return OUTFITS.find((x) => streak < x.days) ?? null;
}
