// Push notification orchestration: immediate notifications for agent activity
// and the periodic sweep (called by /api/cron/notify) that handles the daily
// brief, due/overdue tasks, and approaching deadlines.

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  notificationKeys,
  planNotifications,
  type NotificationCandidate,
  type NotificationKind,
} from '../lib/studio/notifications';
import type { Approval, SubmissionKind, WorkSubmission } from '../lib/studio/types';
import { logActivity } from './activity';
import {
  mapApproval,
  mapGoal,
  mapMilestone,
  mapMoneyTarget,
  mapSubmission,
  mapTask,
} from './mappers';
import { countSubscriptions, sendPushToAll } from './push';

export type DispatchOutcome = 'sent' | 'already' | 'skipped' | 'failed';

function clip(text: string, max = 140): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

async function claim(supabase: SupabaseClient, candidate: Pick<NotificationCandidate, 'key' | 'kind'>): Promise<boolean> {
  const { error } = await supabase
    .from('notification_log')
    .insert({ key: candidate.key, kind: candidate.kind });
  if (!error) return true;
  if (error.code === '23505') return false;
  console.error('[studio] could not claim notification key:', error.message);
  return false;
}

async function release(supabase: SupabaseClient, key: string): Promise<void> {
  const { error } = await supabase.from('notification_log').delete().eq('key', key);
  if (error) console.error('[studio] could not release notification key:', error.message);
}

async function dispatch(supabase: SupabaseClient, candidate: NotificationCandidate): Promise<DispatchOutcome> {
  const subscriptions = await countSubscriptions(supabase);
  if (subscriptions === 0) return 'skipped';

  const claimed = await claim(supabase, candidate);
  if (!claimed) return 'already';

  const result = await sendPushToAll(supabase, {
    title: candidate.title,
    body: candidate.body,
    url: candidate.url,
    tag: candidate.tag,
  });
  if (result.sent === 0) {
    // Nothing reached a device: release the key so the next sweep retries.
    await release(supabase, candidate.key);
    return result.failed > 0 || !result.configured ? 'failed' : 'skipped';
  }
  return 'sent';
}

/** Best-effort immediate push. Never throws into the calling request. */
export async function notifyImmediate(supabase: SupabaseClient, candidate: NotificationCandidate): Promise<void> {
  try {
    await dispatch(supabase, candidate);
  } catch (error) {
    console.error('[studio] immediate push failed:', error instanceof Error ? error.message : error);
  }
}

export async function notifyApprovalPending(supabase: SupabaseClient, approval: Approval): Promise<void> {
  await notifyImmediate(supabase, {
    key: notificationKeys.approval(approval.id),
    kind: 'approval_pending',
    title: `Approval needed · ${clip(approval.title, 70)}`,
    body: clip(approval.draft_text || `${approval.channel} draft is waiting for review.`),
    url: '/studio/approvals',
    tag: `approval-${approval.id}`,
  });
}

export async function notifySubmissionReceived(
  supabase: SupabaseClient,
  submission: Pick<WorkSubmission, 'id' | 'kind' | 'title' | 'source'>,
): Promise<void> {
  const kind: SubmissionKind = submission.kind;
  await notifyImmediate(supabase, {
    key: notificationKeys.submission(submission.id),
    kind: 'submission_new',
    title: `New ${kind} from ${submission.source || 'an agent'}`,
    body: clip(submission.title),
    url: '/studio/inbox',
    tag: `submission-${submission.id}`,
  });
}

/**
 * An approval created directly in the dashboard does not need a push to the
 * person who just created it; recording its key keeps the sweep from
 * announcing it as new later.
 */
export async function markApprovalHandled(supabase: SupabaseClient, approvalId: string): Promise<void> {
  const { error } = await supabase
    .from('notification_log')
    .upsert(
      { key: notificationKeys.approval(approvalId), kind: 'approval_pending' satisfies NotificationKind },
      { onConflict: 'key', ignoreDuplicates: true },
    );
  if (error) console.error('[studio] could not mark approval handled:', error.message);
}

export interface SweepResult {
  subscriptions: number;
  planned: number;
  sent: number;
  failed: number;
  skipped: number;
}

export async function runNotificationSweep(supabase: SupabaseClient, now: Date = new Date()): Promise<SweepResult> {
  const subscriptions = await countSubscriptions(supabase);
  if (subscriptions === 0) {
    return { subscriptions: 0, planned: 0, sent: 0, failed: 0, skipped: 0 };
  }

  const [tasksRes, goalsRes, milestonesRes, moneyRes, approvalsRes, submissionsRes] = await Promise.all([
    supabase.from('tasks').select('*').eq('done', false).not('due_date', 'is', null),
    supabase.from('goals').select('*').eq('status', 'active'),
    supabase.from('milestones').select('*'),
    supabase.from('money_targets').select('*'),
    supabase.from('approvals').select('*').eq('status', 'pending'),
    supabase.from('work_submissions').select('*').eq('status', 'pending'),
  ]);

  for (const res of [tasksRes, goalsRes, milestonesRes, moneyRes, approvalsRes, submissionsRes]) {
    if (res.error) throw new Error(`notification sweep query failed: ${res.error.message}`);
  }

  const milestonesByGoal = new Map<string, ReturnType<typeof mapMilestone>[]>();
  for (const row of milestonesRes.data ?? []) {
    const milestone = mapMilestone(row);
    const list = milestonesByGoal.get(milestone.goal_id) ?? [];
    list.push(milestone);
    milestonesByGoal.set(milestone.goal_id, list);
  }

  const snapshot = {
    tasks: (tasksRes.data ?? []).map(mapTask),
    goals: (goalsRes.data ?? []).map((row) => mapGoal(row, milestonesByGoal.get(String(row.id)) ?? [])),
    money: (moneyRes.data ?? []).map(mapMoneyTarget),
    approvals: (approvalsRes.data ?? []).map(mapApproval),
    submissions: (submissionsRes.data ?? []).map(mapSubmission),
  };

  // First pass (nothing marked sent) tells us which dedupe keys matter; fetch
  // only those keys, then plan again with the real sent set.
  const drafts = planNotifications({ ...snapshot, now, sent: new Set<string>() });
  let alreadySent = new Set<string>();
  if (drafts.length > 0) {
    const { data, error } = await supabase
      .from('notification_log')
      .select('key')
      .in('key', drafts.map((candidate) => candidate.key));
    if (error) throw new Error(`notification sweep dedupe lookup failed: ${error.message}`);
    alreadySent = new Set((data ?? []).map((row) => String(row.key)));
  }

  const candidates = planNotifications({ ...snapshot, now, sent: alreadySent });
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const candidate of candidates) {
    const outcome = await dispatch(supabase, candidate);
    if (outcome === 'sent') sent += 1;
    else if (outcome === 'failed') failed += 1;
    else skipped += 1;
  }

  // Keep forever: approval:* and submission:* (prevents re-announcing old pending items).
  // Other keys are date-bucketed and can be pruned after 45 days.
  const cutoff = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000).toISOString();
  const prune = await supabase
    .from('notification_log')
    .delete()
    .lt('sent_at', cutoff)
    .not('key', 'like', 'approval:%')
    .not('key', 'like', 'submission:%');
  if (prune.error) console.error('[studio] notification log prune failed:', prune.error.message);

  if (sent > 0) {
    await logActivity(supabase, {
      actor: 'system',
      type: 'push.sent',
      entity_type: 'push',
      summary: `Sent ${sent} push notification${sent === 1 ? '' : 's'}`,
      payload: { kinds: candidates.map((candidate) => candidate.kind) },
    });
  }

  return { subscriptions, planned: candidates.length, sent, failed, skipped };
}
