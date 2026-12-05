// A small storage interface. On Reddit it is backed by Devvit Redis;
// in local tests it is backed by memory, so the game logic is the same.

export type Kv = {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
  incrBy(key: string, by: number): Promise<number>;
  hGet(key: string, field: string): Promise<string | undefined>;
  hSet(key: string, values: Record<string, string>): Promise<void>;
  hGetAll(key: string): Promise<Record<string, string>>;
  hIncrBy(key: string, field: string, by: number): Promise<number>;
  zAdd(key: string, member: string, score: number): Promise<void>;
  zScore(key: string, member: string): Promise<number | undefined>;
  zRank(key: string, member: string): Promise<number | undefined>;
  zCard(key: string): Promise<number>;
  /** Lowest scores first. */
  zRangeAsc(key: string, start: number, stop: number): Promise<{ member: string; score: number }[]>;
  /** Highest scores first. */
  zRangeDesc(key: string, start: number, stop: number): Promise<{ member: string; score: number }[]>;
  expire(key: string, seconds: number): Promise<void>;
};

export function memoryKv(): Kv & { dump(): Map<string, unknown> } {
  const strings = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const zsets = new Map<string, Map<string, number>>();
  const h = (k: string) => {
    let m = hashes.get(k);
    if (!m) hashes.set(k, (m = new Map()));
    return m;
  };
  const z = (k: string) => {
    let m = zsets.get(k);
    if (!m) zsets.set(k, (m = new Map()));
    return m;
  };
  const sorted = (k: string) => [...z(k).entries()].map(([member, score]) => ({ member, score })).sort((a, b) => a.score - b.score || (a.member < b.member ? -1 : 1));
  const slice = <T>(arr: T[], a: number, b: number) => arr.slice(a, b < 0 ? arr.length + b + 1 : b + 1);
  return {
    async get(k) {
      return strings.get(k);
    },
    async set(k, v) {
      strings.set(k, v);
    },
    async del(k) {
      strings.delete(k);
      hashes.delete(k);
      zsets.delete(k);
    },
    async incrBy(k, by) {
      const v = Number(strings.get(k) ?? 0) + by;
      strings.set(k, String(v));
      return v;
    },
    async hGet(k, f) {
      return hashes.get(k)?.get(f);
    },
    async hSet(k, vals) {
      const m = h(k);
      for (const [f, v] of Object.entries(vals)) m.set(f, v);
    },
    async hGetAll(k) {
      return Object.fromEntries(hashes.get(k) ?? []);
    },
    async hIncrBy(k, f, by) {
      const m = h(k);
      const v = Number(m.get(f) ?? 0) + by;
      m.set(f, String(v));
      return v;
    },
    async zAdd(k, member, score) {
      z(k).set(member, score);
    },
    async zScore(k, member) {
      return zsets.get(k)?.get(member);
    },
    async zRank(k, member) {
      const i = sorted(k).findIndex((e) => e.member === member);
      return i < 0 ? undefined : i;
    },
    async zCard(k) {
      return zsets.get(k)?.size ?? 0;
    },
    async zRangeAsc(k, a, b) {
      return slice(sorted(k), a, b);
    },
    async zRangeDesc(k, a, b) {
      return slice(sorted(k).reverse(), a, b);
    },
    async expire() {},
    dump() {
      return new Map<string, unknown>([...strings, ...hashes, ...zsets]);
    },
  };
}
