import type { Course, HazardKind, Outcome, Run, WorldId } from './engine';

export type RunSummary = { score: number; meters: number; flies: number; finished: boolean; death: HazardKind | null };
export type LeaderRow = { name: string; score: number; finished: boolean };
export type DeathSpot = { x: number; kind: HazardKind; n: number };
export type Ghost = { name: string; score: number; run: Run };

export type Me = {
  loggedIn: boolean;
  name: string | null;
  heartsLeft: number;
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
export type FinishResponse = { ok: true; outcome: Outcome; best: boolean; rank: number | null; heartKept: boolean; state: StateResponse };
export type SimpleResponse = { ok: boolean; message: string };

export type LiveMessage =
  | { type: 'run'; name: string; score: number; meters: number; finished: boolean; death: { kind: HazardKind; x: number } | null }
  | { type: 'vote'; votes: Partial<Record<WorldId, number>> };
