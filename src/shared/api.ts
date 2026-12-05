import type { Course, HazardKind, Outcome, Run, WorldId } from './engine';

export type RunSummary = { score: number; meters: number; flies: number; finished: boolean; death: HazardKind | null };
export type LeaderRow = { name: string; score: number; finished: boolean };
export type DeathSpot = { x: number; kind: HazardKind; n: number };
export type Ghost = { name: string; score: number; run: Run };
/** The community rescue goal: every frog that reaches home counts for everyone. */
export type Rescue = { goal: number; saved: number; reached: boolean };
/** Yesterday's results, shown in the game and posted as the daily recap comment. */
export type Yesterday = {
  num: number;
  players: number;
  saved: number;
  goal: number;
  rescued: boolean;
  winner: { name: string; score: number } | null;
  deadliest: { kind: HazardKind; n: number; world: WorldId } | null;
  /** The world yesterday's vote added to today's course, if any. */
  voted: WorldId | null;
};

export type Me = {
  loggedIn: boolean;
  name: string | null;
  heartsLeft: number;
  /** 3, or 4 the day after the community reached its rescue goal. */
  heartsMax: number;
  /** True once the player brought the frog home today. */
  completed: boolean;
  best: number;
  runs: RunSummary[];
  streak: number;
  badge: string | null;
  vote: WorldId | null;
  shared: boolean;
  /** Your own best run today, replayed as your ghost. */
  ghost: Ghost | null;
};

export type Stats = {
  players: number;
  runs: number;
  finishes: number;
  top: LeaderRow[];
  rank: number | null;
  deaths: DeathSpot[];
  /** Today's leader, replayed as a ghost frog next to you. */
  ghost: Ghost | null;
  votes: Partial<Record<WorldId, number>>;
  voteOptions: WorldId[];
  rescue: Rescue;
  /** Today's reward for reaching yesterday's goal: golden frogs and a bonus heart. */
  golden: boolean;
  yesterday: Yesterday | null;
};

export type StateResponse = {
  course: Course;
  dayLabel: string;
  todayKey: string;
  isToday: boolean;
  me: Me;
  stats: Stats;
  channel: string;
  /** Seconds until hearts refill (next UTC midnight). */
  resetIn: number;
};

export type StartResponse = { ok: true; runId: string; heartsLeft: number };
export type FinishRequest = { runId: string; run: Run };
/** `completed`: this run brought the frog home, so the player's day is complete (their best score stays on the board). */
export type FinishResponse = { ok: true; outcome: Outcome; best: boolean; rank: number | null; completed: boolean; state: StateResponse };
export type SimpleResponse = { ok: boolean; message: string };

export type LiveMessage =
  | { type: 'run'; name: string; score: number; meters: number; finished: boolean; death: { kind: HazardKind; x: number } | null; saved: number }
  | { type: 'rescue'; name: string; goal: number }
  | { type: 'vote'; votes: Partial<Record<WorldId, number>> };
