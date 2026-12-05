import { context, reddit, redis, realtime } from '@devvit/web/server';
import type { Deps } from './game';
import type { Kv } from './store';
import type { Platform } from '../routes/api';
import { addDays, dayKey, dayNum, getCourse, recapText, routeName, yesterdayOf } from './game';

export const redisKv: Kv = {
  get: (k) => redis.get(k),
  set: async (k, v) => {
    await redis.set(k, v);
  },
  del: (k) => redis.del(k),
  incrBy: (k, by) => redis.incrBy(k, by),
  hGet: (k, f) => redis.hGet(k, f),
  hSet: async (k, v) => {
    await redis.hSet(k, v);
  },
  hGetAll: async (k) => (await redis.hGetAll(k)) ?? {},
  hIncrBy: (k, f, by) => redis.hIncrBy(k, f, by),
  zAdd: async (k, member, score) => {
    await redis.zAdd(k, { member, score });
  },
  zScore: (k, m) => redis.zScore(k, m),
  zRank: (k, m) => redis.zRank(k, m),
  zCard: (k) => redis.zCard(k),
  zRangeAsc: async (k, a, b) => (await redis.zRange(k, a, b, { by: 'rank' })).map((e) => ({ member: e.member, score: e.score })),
  zRangeDesc: async (k, a, b) => (await redis.zRange(k, a, b, { by: 'rank', reverse: true })).map((e) => ({ member: e.member, score: e.score })),
  expire: (k, s) => redis.expire(k, s),
};

export const devvitDeps: Deps = {
  kv: redisKv,
  now: () => new Date(),
  ident: async () => {
    const userId = context.userId;
    if (!userId) return null;
    const name = context.username ?? (await reddit.getCurrentUsername());
    return name ? { userId, name } : null;
  },
  broadcast: (ch, msg) => realtime.send(ch, msg as never),
  setFlair: async (name, text) => {
    if (!context.subredditName) return;
    await reddit.setUserFlair({ subredditName: context.subredditName, username: name, text, backgroundColor: '#3FB950', textColor: 'dark' });
  },
};

export const devvitPlatform: Platform = {
  postKey: () => (context.postData as { key?: unknown } | undefined)?.key,
  comment: async (text) => {
    if (!context.postId) throw new Error('no post');
    await reddit.submitComment({ id: context.postId, text, runAs: 'USER' });
  },
  subscribe: async () => {
    await reddit.subscribeToCurrentSubreddit();
  },
};

/** Creates the day's course post once. Safe to call many times. */
export async function ensureDailyPost(now = new Date()): Promise<{ postId: string; created: boolean }> {
  const key = dayKey(now);
  const existing = await redis.get(`daypost:${key}`);
  if (existing) return { postId: existing, created: false };
  const lock = await redis.incrBy(`daypost-lock:${key}`, 1);
  await redis.expire(`daypost-lock:${key}`, 120);
  if (lock > 1) throw new Error('daily post is being created');
  const subredditName = context.subredditName;
  if (!subredditName) throw new Error('no subreddit');
  const c = await getCourse(redisKv, key);
  const post = await reddit.submitCustomPost({
    subredditName,
    title: `🐸 Ribbit Run · Day ${dayNum(key)} · ${routeName(c)}${c.vote ? ' (world picked by you!)' : ''}`,
    entry: 'default',
    postData: { key },
  });
  await redis.set(`daypost:${key}`, post.id);
  await postRecap(post.id, key, c, subredditName).catch((e) => console.error(`recap failed: ${e}`));
  return { postId: post.id, created: true };
}

/** Posts (and pins) yesterday's recap on the new post, and gives yesterday's winner the Frog of the Day flair. */
async function postRecap(postId: string, key: string, course: Awaited<ReturnType<typeof getCourse>>, subredditName: string) {
  const y = await yesterdayOf(redisKv, key);
  if (!y) return;
  const comment = await reddit.submitComment({ id: postId as `t3_${string}`, text: recapText(y, course), runAs: 'APP' });
  await comment.distinguish(true).catch((e) => console.error(`pin failed: ${e}`));
  if (y.winner) {
    await reddit
      .setUserFlair({ subredditName, username: y.winner.name, text: `👑 Frog of the Day · Day ${y.num}`, backgroundColor: '#F5C518', textColor: 'dark' })
      .catch((e) => console.error(`flair failed: ${e}`));
  }
  void addDays;
}
