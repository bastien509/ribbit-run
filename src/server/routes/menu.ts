import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { ensureDailyPost } from '../core/devvit';

export const menu = new Hono();

const urlFor = (postId: string) => `https://www.reddit.com/r/${context.subredditName}/comments/${postId.replace('t3_', '')}`;

menu.post('/daily-post', async (c) => {
  try {
    const { postId, created } = await ensureDailyPost();
    return c.json<UiResponse>({ showToast: created ? 'Today’s course is posted.' : 'Today’s course was already posted.', navigateTo: urlFor(postId) });
  } catch (error) {
    console.error(`daily post failed: ${error}`);
    return c.json<UiResponse>({ showToast: 'Could not post today’s course.' }, 400);
  }
});
