import { badgeFor, DEATH_TEXT, generateCourse, HEARTS, replay, validRun, voteOptions, WORLD_IDS, WORLDS, type Course, type HazardKind, type Run, type WorldId } from '../../shared/engine';
import type { DeathSpot, FinishResponse, Ghost, LeaderRow, Me, RunSummary, StartResponse, StateResponse, Stats } from '../../shared/api';
import type { Kv } from './store';

export type Ident = { userId: string; name: string };
export type Deps = {
  kv: Kv;
  now: () => Date;
  ident: () => Promise<Ident | null>;
  broadcast: (channel: string, msg: unknown) => Promise<void>;
  setFlair: (name: string, text: string) => Promise<void>;
};

export const LAUNCH_KEY = '2026-12-04';
const DAY = 86_400_000;
const KEEP = 60 * 60 * 24 * 60;

export const dayKey = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (key: string, n: number) => dayKey(new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY));
export const dayNum = (key: string) => Math.max(1, Math.round((Date.parse(`${key}T00:00:00Z`) - Date.parse(`${LAUNCH_KEY}T00:00:00Z`)) / DAY) + 1);
export const isDayKey = (k: unknown): k is string => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && !Number.isNaN(Date.parse(`${k}T00:00:00Z`));
export const channelFor = (key: string) => `ribbit_${key.replace(/[^a-z0-9_-]/gi, '_')}`;
export const resolveKey = (postKey: unknown, now: Date) => (isDayKey(postKey) && postKey <= dayKey(now) ? postKey : dayKey(now));
export const dayLabel = (key: string) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
export const routeName = (c: Course) => c.segments.map((s) => WORLDS[s.world].name).join(' → ');

export class GameError extends Error {
  constructor(
    public status: 400 | 401 | 404 | 429,
    message: string
  ) {
    super(message);
  }
}

/** The community's pick for a day's third world: the most-voted option from the day before. */
async function votedWorld(kv: Kv, key: string): Promise<WorldId | undefined> {
  const votes = await kv.hGetAll(`d:${addDays(key, -1)}:votes`);
  const opts = voteOptions(key);
  let best: WorldId | undefined;
  let n = 0;
  for (const w of opts) {
    const v = Number(votes[w] ?? 0);
    if (v > n) {
      n = v;
      best = w;
    }
  }
  return best;
}

/** Get-or-create the day's course. Once created it never changes, so everyone plays the same one. */
export async function getCourse(kv: Kv, key: string): Promise<Course> {
  const raw = await kv.get(`course:${key}`);
  if (raw) return JSON.parse(raw) as Course;
  const c = generateCourse(key, dayNum(key), await votedWorld(kv, key));
  await kv.set(`course:${key}`, JSON.stringify(c));
  await kv.expire(`course:${key}`, KEEP);
  return c;
}

type UserRow = { name: string; streak: number; last: string; days: number };
async function readUser(kv: Kv, uid: string): Promise<UserRow> {
  const h = await kv.hGetAll(`u:${uid}`);
  return { name: h.name ?? '', streak: Number(h.streak ?? 0), last: h.last ?? '', days: Number(h.days ?? 0) };
}
const parse = <T>(s: string | undefined, d: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : d;
  } catch {
    return d;
  }
};
const lbScore = (score: number, now: Date) => score * 100000 + (99999 - Math.floor((now.getTime() % DAY) / 1000));
const fromLb = (v: number) => Math.floor(v / 100000);

export async function buildState(deps: Deps, key: string, who: Ident | null): Promise<StateResponse> {
  const { kv } = deps;
  const course = await getCourse(kv, key);
  const today = dayKey(deps.now());
  const [players, runs, finishes, topRaw, deathsRaw, votesRaw] = await Promise.all([
    kv.get(`d:${key}:players`),
    kv.get(`d:${key}:runs`),
    kv.get(`d:${key}:finishes`),
    kv.zRangeDesc(`d:${key}:lb`, 0, 9),
    kv.hGetAll(`d:${key}:deaths`),
    kv.hGetAll(`d:${key}:votes`),
  ]);
  const top: LeaderRow[] = [];
  for (const e of topRaw) {
    const b = parse<{ name: string; finished: boolean } | null>(await kv.hGet(`d:${key}:best`, e.member), null);
    top.push({ name: b?.name ?? 'frog', score: fromLb(e.score), finished: !!b?.finished });
  }
  const deaths: DeathSpot[] = Object.entries(deathsRaw)
    .map(([f, n]) => {
      const [x, kind] = f.split('|');
      return { x: Number(x), kind: kind as HazardKind, n: Number(n) };
    })
    .sort((a, b) => b.n - a.n)
    .slice(0, 60);
  let ghost: Ghost | null = null;
  if (topRaw[0]) {
    const b = parse<{ name: string; score: number; run: Run } | null>(await kv.hGet(`d:${key}:best`, topRaw[0].member), null);
    if (b) ghost = { name: b.name, score: b.score, run: b.run };
  }
  const votes: Partial<Record<WorldId, number>> = {};
  for (const w of WORLD_IDS) if (votesRaw[w]) votes[w] = Number(votesRaw[w]);
  let rank: number | null = null;
  const me: Me = { loggedIn: !!who, name: who?.name ?? null, heartsLeft: HEARTS, best: 0, runs: [], streak: 0, badge: null, vote: null, shared: false, ghost: null };
  if (who) {
    const [used, mineRaw, u, myVote, shared, myBest, r, total] = await Promise.all([
      kv.hGet(`d:${key}:hearts`, who.userId),
      kv.hGet(`d:${key}:mine`, who.userId),
      readUser(kv, who.userId),
      kv.hGet(`d:${key}:vote`, who.userId),
      kv.hGet(`d:${key}:shared`, who.userId),
      kv.hGet(`d:${key}:best`, who.userId),
      kv.zRank(`d:${key}:lb`, who.userId),
      kv.zCard(`d:${key}:lb`),
    ]);
    me.heartsLeft = Math.max(0, HEARTS - Number(used ?? 0));
    me.runs = parse<RunSummary[]>(mineRaw, []);
    me.best = me.runs.reduce((m, x) => Math.max(m, x.score), 0);
    const alive = u.last === key || u.last === addDays(key, -1);
    me.streak = alive ? u.streak : 0;
    me.badge = badgeFor(me.streak);
    me.vote = (myVote as WorldId | undefined) ?? null;
    me.shared = !!shared;
    const b = parse<{ name: string; score: number; run: Run } | null>(myBest, null);
    if (b) me.ghost = { name: b.name, score: b.score, run: b.run };
    if (r !== undefined) rank = total - r;
  }
  const stats: Stats = { players: Number(players ?? 0), runs: Number(runs ?? 0), finishes: Number(finishes ?? 0), top, rank, deaths, ghost, votes, voteOptions: voteOptions(addDays(key, 1)) };
  const now = deps.now();
  return {
    course,
    dayLabel: dayLabel(key),
    todayKey: today,
    isToday: key === today,
    me,
    stats,
    channel: channelFor(key),
    resetIn: Math.max(0, Math.floor((Date.parse(`${addDays(dayKey(now), 1)}T00:00:00Z`) - now.getTime()) / 1000)),
  };
}

/** Starting a run uses one heart. Finishing the course without falling gives it back. */
export async function startRun(deps: Deps, key: string): Promise<StartResponse> {
  const who = await deps.ident();
  if (!who) throw new GameError(401, 'Log in to Reddit to play and save your score.');
  if (key !== dayKey(deps.now())) throw new GameError(400, 'This day is over. Play today’s course!');
  const { kv } = deps;
  const used = await kv.hIncrBy(`d:${key}:hearts`, who.userId, 1);
  if (used > HEARTS) {
    await kv.hIncrBy(`d:${key}:hearts`, who.userId, -1);
    throw new GameError(429, 'No hearts left today. Your frog rests until midnight UTC!');
  }
  await kv.expire(`d:${key}:hearts`, KEEP);
  const runId = `${deps.now().getTime().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
  await kv.hSet(`d:${key}:active`, { [who.userId]: JSON.stringify({ runId, at: deps.now().getTime() }) });
  return { ok: true, runId, heartsLeft: HEARTS - used };
}

export async function finishRun(deps: Deps, key: string, body: { runId?: unknown; run?: unknown }): Promise<FinishResponse> {
  const who = await deps.ident();
  if (!who) throw new GameError(401, 'Log in to save your score.');
  const { kv } = deps;
  const active = parse<{ runId: string; at: number } | null>(await kv.hGet(`d:${key}:active`, who.userId), null);
  if (!active || active.runId !== body.runId) throw new GameError(400, 'That run already ended. Start a new one!');
  if (!validRun(body.run)) throw new GameError(400, 'That run could not be read.');
  await kv.hSet(`d:${key}:active`, { [who.userId]: '' });

  const course = await getCourse(kv, key);
  const outcome = replay(course, body.run);
  // the run must have taken about as long in real time as it does in the game
  const elapsed = deps.now().getTime() - active.at;
  if (elapsed < (outcome.ticks / 60) * 1000 * 0.8 - 1500) throw new GameError(400, 'That run was faster than a frog can hop. It was not counted.');

  const heartKept = outcome.finished;
  if (heartKept) await kv.hIncrBy(`d:${key}:hearts`, who.userId, -1);

  // stats
  const first = (await kv.hIncrBy(`d:${key}:seen`, who.userId, 1)) === 1;
  if (first) await kv.incrBy(`d:${key}:players`, 1);
  await kv.incrBy(`d:${key}:runs`, 1);
  if (outcome.finished) await kv.incrBy(`d:${key}:finishes`, 1);
  if (outcome.death) await kv.hIncrBy(`d:${key}:deaths`, `${Math.floor(outcome.death.x / 40) * 40}|${outcome.death.kind}`, 1);

  const mine = parse<RunSummary[]>(await kv.hGet(`d:${key}:mine`, who.userId), []);
  const summary: RunSummary = { score: outcome.score, meters: outcome.meters, flies: outcome.flies, finished: outcome.finished, death: outcome.death?.kind ?? null };
  mine.push(summary);
  await kv.hSet(`d:${key}:mine`, { [who.userId]: JSON.stringify(mine.slice(-30)) });

  const prevBest = parse<{ score: number } | null>(await kv.hGet(`d:${key}:best`, who.userId), null);
  const best = !prevBest || outcome.score > prevBest.score;
  if (best) {
    await kv.hSet(`d:${key}:best`, { [who.userId]: JSON.stringify({ name: who.name, score: outcome.score, finished: outcome.finished, run: body.run }) });
    await kv.zAdd(`d:${key}:lb`, who.userId, lbScore(outcome.score, deps.now()));
  }
  for (const k of ['seen', 'deaths', 'mine', 'best', 'lb', 'active']) await kv.expire(`d:${key}:${k}`, KEEP);

  // streak: any run counts as playing the day
  const u = await readUser(kv, who.userId);
  if (u.last !== key) {
    const streak = u.last === addDays(key, -1) ? u.streak + 1 : 1;
    await kv.hSet(`u:${who.userId}`, { name: who.name, streak: String(streak), last: key, days: String(u.days + 1) });
    const badge = badgeFor(streak);
    if (badge && badge !== badgeFor(u.streak)) await deps.setFlair(who.name, `${badge} · ${streak}-day streak`).catch(() => {});
  }

  await deps
    .broadcast(channelFor(key), {
      type: 'run',
      name: who.name,
      score: outcome.score,
      meters: outcome.meters,
      finished: outcome.finished,
      death: outcome.death ? { kind: outcome.death.kind, x: outcome.death.x } : null,
    })
    .catch(() => {});

  const state = await buildState(deps, key, who);
  return { ok: true, outcome, best, rank: state.stats.rank, heartKept, state };
}

export async function vote(deps: Deps, key: string, world: unknown): Promise<Partial<Record<WorldId, number>>> {
  const who = await deps.ident();
  if (!who) throw new GameError(401, 'Log in to vote.');
  const opts = voteOptions(addDays(key, 1));
  if (!opts.includes(world as WorldId)) throw new GameError(400, 'That world is not on tomorrow’s ballot.');
  if (key !== dayKey(deps.now())) throw new GameError(400, 'Voting for this day is closed.');
  const prev = await deps.kv.hGet(`d:${key}:vote`, who.userId);
  if (prev === world) return readVotes(deps.kv, key);
  if (prev) await deps.kv.hIncrBy(`d:${key}:votes`, prev, -1);
  await deps.kv.hSet(`d:${key}:vote`, { [who.userId]: String(world) });
  await deps.kv.hIncrBy(`d:${key}:votes`, String(world), 1);
  const votes = await readVotes(deps.kv, key);
  await deps.broadcast(channelFor(key), { type: 'vote', votes }).catch(() => {});
  return votes;
}
async function readVotes(kv: Kv, key: string): Promise<Partial<Record<WorldId, number>>> {
  const raw = await kv.hGetAll(`d:${key}:votes`);
  const out: Partial<Record<WorldId, number>> = {};
  for (const w of WORLD_IDS) if (Number(raw[w] ?? 0) > 0) out[w] = Number(raw[w]);
  return out;
}

/** A spoiler-free result for the comments. */
export function resultText(st: StateResponse): string {
  const runs = st.me.runs;
  const best = runs.reduce<RunSummary | null>((b, r) => (!b || r.score > b.score ? r : b), null);
  const hearts = '💚'.repeat(st.me.heartsLeft) + '🖤'.repeat(Math.max(0, 3 - st.me.heartsLeft));
  const line = best?.finished ? `🏁 Made it home with ${best.score} points` : best ? `${DEATH_TEXT[best.death!].icon} Best: ${best.score} points before my frog ${DEATH_TEXT[best.death!].verb}` : '';
  return [`🐸 Ribbit Run · Day ${st.course.num} · ${routeName(st.course)}`, line, `${hearts}${st.stats.rank ? ` · #${st.stats.rank} today` : ''}${st.me.streak > 1 ? ` · 🔥 ${st.me.streak}-day streak` : ''}`, 'Can your frog get further?'].filter(Boolean).join('\n');
}
