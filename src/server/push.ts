// Web Push delivery via VAPID. Subscriptions are stored server-side; dead
// endpoints (404/410) are pruned, transient failures are counted.

import type { SupabaseClient } from '@supabase/supabase-js';
import * as webpush from 'web-push';
import { getVapidConfig } from './env';
import type { PushPayload } from '../lib/studio/push-types';

export interface PushDeliveryResult {
  configured: boolean;
  subscriptions: number;
  sent: number;
  failed: number;
  removed: number;
}

interface StoredSubscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  failure_count: number;
}

export async function listSubscriptions(supabase: SupabaseClient): Promise<StoredSubscription[]> {
  const { data, error } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth, failure_count');
  if (error) {
    console.error('[studio] could not list push subscriptions:', error.message);
    return [];
  }
  return (data ?? []) as StoredSubscription[];
}

export async function countSubscriptions(supabase: SupabaseClient): Promise<number> {
  const { count, error } = await supabase
    .from('push_subscriptions')
    .select('id', { count: 'exact', head: true });
  if (error) {
    console.error('[studio] could not count push subscriptions:', error.message);
    return 0;
  }
  return count ?? 0;
}

function isGone(error: unknown): boolean {
  const status = (error as { statusCode?: number } | null)?.statusCode;
  return status === 404 || status === 410;
}

/** Send one payload to every stored subscription. Never throws. */
export async function sendPushToAll(supabase: SupabaseClient, payload: PushPayload): Promise<PushDeliveryResult> {
  const result: PushDeliveryResult = { configured: false, subscriptions: 0, sent: 0, failed: 0, removed: 0 };
  const vapid = getVapidConfig();
  if (!vapid) return result;
  result.configured = true;

  try {
    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  } catch (error) {
    console.error('[studio] invalid VAPID configuration:', error instanceof Error ? error.message : error);
    result.configured = false;
    return result;
  }

  const subscriptions = await listSubscriptions(supabase);
  result.subscriptions = subscriptions.length;
  if (subscriptions.length === 0) return result;

  const body = JSON.stringify(payload);
  const now = new Date().toISOString();

  for (const sub of subscriptions) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        body,
        { TTL: 3600, urgency: 'normal' },
      );
      result.sent += 1;
      await supabase
        .from('push_subscriptions')
        .update({ last_success_at: now, failure_count: 0 })
        .eq('id', sub.id);
    } catch (error) {
      result.failed += 1;
      if (isGone(error)) {
        result.removed += 1;
        await supabase.from('push_subscriptions').delete().eq('id', sub.id);
      } else {
        await supabase
          .from('push_subscriptions')
          .update({ failure_count: (sub.failure_count ?? 0) + 1 })
          .eq('id', sub.id);
      }
    }
  }
  return result;
}
