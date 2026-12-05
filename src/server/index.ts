import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { makeApi } from './routes/api';
import { menu } from './routes/menu';
import { cron, triggers } from './routes/triggers';
import { devvitDeps, devvitPlatform } from './core/devvit';

const app = new Hono();
const internal = new Hono();

internal.route('/menu', menu);
internal.route('/triggers', triggers);
internal.route('/cron', cron);

app.route('/api', makeApi(devvitDeps, devvitPlatform));
app.route('/internal', internal);

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});
