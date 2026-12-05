import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
import { ensureDailyPost } from '../core/devvit';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const { postId } = await ensureDailyPost();
    return c.json<TriggerResponse>({ status: 'success', message: `Daily course ${postId}` }, 200);
  } catch (error) {
    console.error(`install post failed: ${error}`);
    return c.json<TriggerResponse>({ status: 'error', message: 'Failed to create post' }, 400);
  }
});

export const cron = new Hono();

cron.post('/daily-post', async (c) => {
  try {
    const { postId, created } = await ensureDailyPost();
    console.log(`daily post ${postId} created=${created}`);
    return c.json({ status: 'ok' }, 200);
  } catch (error) {
    console.error(`daily cron failed: ${error}`);
    return c.json({ status: 'error' }, 500);
  }
});
