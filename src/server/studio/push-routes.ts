// Web push subscription management + a test notification button.

import { HttpError, jsonResponse } from '../http';
import { getVapidConfig } from '../env';
import { countSubscriptions, sendPushToAll } from '../push';
import type { Router } from '../router';
import { assertOk, parseBody, type Protect, type StudioContext } from './context';
import { pushSubscribeSchema, pushUnsubscribeSchema } from './schemas';

export async function subscribePush(ctx: StudioContext) {
  const input = await parseBody(ctx.request, pushSubscribeSchema);
  const { error } = await ctx.admin.from('push_subscriptions').upsert(
    {
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      user_agent: input.user_agent ?? ctx.request.headers.get('user-agent')?.slice(0, 400) ?? '',
      failure_count: 0,
    },
    { onConflict: 'endpoint' },
  );
  assertOk({ error }, 'save push subscription');
  return jsonResponse({ ok: true, subscriptions: await countSubscriptions(ctx.admin) });
}

export async function unsubscribePush(ctx: StudioContext) {
  const input = await parseBody(ctx.request, pushUnsubscribeSchema);
  const { error } = await ctx.admin.from('push_subscriptions').delete().eq('endpoint', input.endpoint);
  assertOk({ error }, 'remove push subscription');
  return jsonResponse({ ok: true, subscriptions: await countSubscriptions(ctx.admin) });
}

export async function testPush(ctx: StudioContext) {
  if (!getVapidConfig()) {
    throw new HttpError(503, 'push_not_configured', 'VAPID keys are not configured on the server yet.');
  }
  const result = await sendPushToAll(ctx.admin, {
    title: 'Studio · Test notification',
    body: 'Push notifications are wired up. This is what a studio alert looks like.',
    url: '/studio',
    tag: 'studio-test',
  });
  return jsonResponse({ ok: true, ...result });
}

export function registerPushRoutes(router: Router, protect: Protect): void {
  router.post('/push/subscribe', protect(subscribePush));
  router.post('/push/unsubscribe', protect(unsubscribePush));
  router.post('/push/test', protect(testPush));
}
