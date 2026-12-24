// Pure notification planner. Given a snapshot of the studio, decide which push
// notifications should go out right now. The server claims each candidate's
// dedupe key in `notification_log` before sending, so repeated cron runs never
// double-notify.

import { diffDays, istNow, taskStartMinutes, todayInIST } from './dates';
import type { Approval, Goal, MoneyTarget, Task, WorkSubmission } from './types';

export const BRIEF_MINUTES = 8 * 60; // 08:00 IST
export const OVERDUE_DIGEST_MINUTES = 9 * 60; // 09:00 IST
export const DUE_LEAD_MINUTES = 30; // notify 30 minutes before a timed start
export const DEADLINE_WINDOW_DAYS = 7;
export const MAX_NOTIFICATIONS_PER_RUN = 12;
export const DAILY_BRIEF_TITLE = 'Studio · Today';

export type NotificationKind =
  | 'daily_brief'
  | 'approval_pending'
  | 'submission_new'
  | 'task_due'
  | 'overdue_digest'
  | 'goal_deadline'
  | 'money_deadline';

export interface NotificationCandidate {
  key: string;
  kind: NotificationKind;
  title: string;
  body: string;
  url: string;
  tag: string;
}

export interface NotificationSnapshot {
  tasks: Task[];
  goals: Goal[];
  money: MoneyTarget[];
  approvals: Approval[];
  submissions: WorkSubmission[];
}

export interface PlanInput extends NotificationSnapshot {
  now: Date;
  sent: ReadonlySet<string>;
}

export const notificationKeys = {
  approval: (id: string) => `approval:${id}`,
  submission: (id: string) => `submission:${id}`,
  taskDue: (task: Pick<Task, 'id' | 'due_date' | 'start_time'>) =>
    `task_due:${task.id}:${task.due_date ?? 'none'}:${task.start_time ?? 'any'}`,
  overdueDigest: (today: string) => `overdue_digest:${today}`,
  goalDeadline: (goal: Pick<Goal, 'id' | 'target_date'>, bucket: '7' | '1') =>
    `goal_deadline:${goal.id}:${goal.target_date ?? 'none'}:${bucket}`,
  moneyDeadline: (target: Pick<MoneyTarget, 'id' | 'deadline'>, bucket: '7' | '1') =>
    `money_deadline:${target.id}:${target.deadline ?? 'none'}:${bucket}`,
  dailyBrief: (today: string) => `daily_brief:${today}`,
} as const;

function truncate(text: string, max = 140): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

function listFew(titles: string[], max = 3): string {
  const shown = titles.slice(0, max).join(', ');
  return titles.length > max ? `${shown} +${titles.length - max} more` : shown;
}

export function planNotifications(input: PlanInput): NotificationCandidate[] {
  const { now, tasks, goals, money, approvals, submissions, sent } = input;
  const ist = istNow(now);
  const today = ist.date;
  const out: NotificationCandidate[] = [];
  const emitted = new Set<string>();

  const add = (candidate: NotificationCandidate) => {
    if (sent.has(candidate.key) || emitted.has(candidate.key)) return;
    emitted.add(candidate.key);
    out.push(candidate);
  };

  const openTasks = tasks.filter((t) => !t.done);
  const dueToday = openTasks.filter((t) => t.due_date === today);
  const overdue = openTasks.filter((t) => t.due_date !== null && t.due_date < today);
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const pendingSubmissions = submissions.filter((s) => s.status === 'pending' && s.kind !== 'draft');

  // Daily brief — once per IST day, at or after 08:00.
  if (ist.minutes >= BRIEF_MINUTES) {
    const parts = [
      `${dueToday.length} due today`,
      overdue.length > 0 ? `${overdue.length} overdue` : null,
      pendingApprovals.length > 0 ? `${pendingApprovals.length} approval${pendingApprovals.length === 1 ? '' : 's'}` : null,
      pendingSubmissions.length > 0 ? `${pendingSubmissions.length} new submission${pendingSubmissions.length === 1 ? '' : 's'}` : null,
    ].filter(Boolean);
    add({
      key: notificationKeys.dailyBrief(today),
      kind: 'daily_brief',
      title: DAILY_BRIEF_TITLE,
      body: parts.join(' · ') || 'Nothing due today. Good day to build.',
      url: '/studio',
      tag: 'daily-brief',
    });
  }

  // Approvals waiting on a word (covers agent submissions created before push was set up).
  for (const approval of pendingApprovals) {
    add({
      key: notificationKeys.approval(approval.id),
      kind: 'approval_pending',
      title: `Approval needed · ${truncate(approval.title, 70)}`,
      body: truncate(approval.draft_text || `${approval.channel} draft is waiting for review.`, 140),
      url: '/studio/approvals',
      tag: `approval-${approval.id}`,
    });
  }

  // Fresh work items submitted by agents (drafts are covered by their approval).
  for (const submission of pendingSubmissions) {
    add({
      key: notificationKeys.submission(submission.id),
      kind: 'submission_new',
      title: `New ${submission.kind} from ${submission.source || 'an agent'}`,
      body: truncate(submission.title, 140),
      url: '/studio/inbox',
      tag: `submission-${submission.id}`,
    });
  }

  // One overdue digest per day, from 09:00 IST, so a backlog never floods the phone.
  if (overdue.length > 0 && ist.minutes >= OVERDUE_DIGEST_MINUTES) {
    const sorted = [...overdue].sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? ''));
    add({
      key: notificationKeys.overdueDigest(today),
      kind: 'overdue_digest',
      title: `${overdue.length} overdue task${overdue.length === 1 ? '' : 's'}`,
      body: truncate(listFew(sorted.map((t) => t.title)), 140),
      url: '/studio/tasks',
      tag: 'overdue-digest',
    });
  }

  // Tasks due today — 30 minutes before their start (or 09:00 for untimed tasks).
  const sortedDue = [...dueToday].sort((a, b) => taskStartMinutes(a) - taskStartMinutes(b));
  for (const task of sortedDue) {
    const start = taskStartMinutes(task);
    if (ist.minutes < start - DUE_LEAD_MINUTES) continue;
    const when = task.start_time ? `at ${task.start_time.slice(0, 5)}` : 'today';
    add({
      key: notificationKeys.taskDue(task),
      kind: 'task_due',
      title: `Due ${when} · ${truncate(task.title, 70)}`,
      body: task.start_time
        ? `Starts in ${Math.max(0, start - ist.minutes)} min · ${task.end_time ? `until ${task.end_time.slice(0, 5)}` : 'due today'}`
        : 'Due today. Tick it off when done.',
      url: '/studio/tasks',
      tag: `task-due-${task.id}`,
    });
  }

  // Goal deadlines — 7 days out and 1 day out, once per bucket.
  for (const goal of goals) {
    if (goal.status !== 'active' || !goal.target_date) continue;
    const days = diffDays(today, goal.target_date);
    if (days < 0 || days > DEADLINE_WINDOW_DAYS) continue;
    const bucket: '7' | '1' = days <= 1 ? '1' : '7';
    add({
      key: notificationKeys.goalDeadline(goal, bucket),
      kind: 'goal_deadline',
      title: days === 0 ? 'Goal deadline is today' : `Goal deadline in ${days}d`,
      body: truncate(`${goal.title} · ${goal.progress}%`, 140),
      url: '/studio/goals',
      tag: `goal-deadline-${goal.id}`,
    });
  }

  // Money target deadlines — same two buckets, skipped once collected.
  for (const target of money) {
    if (!target.deadline || target.collected_amount >= target.target_amount) continue;
    const days = diffDays(today, target.deadline);
    if (days < 0 || days > DEADLINE_WINDOW_DAYS) continue;
    const bucket: '7' | '1' = days <= 1 ? '1' : '7';
    add({
      key: notificationKeys.moneyDeadline(target, bucket),
      kind: 'money_deadline',
      title: days === 0 ? 'Money target deadline is today' : `Money target deadline in ${days}d`,
      body: truncate(`${target.name} · ${Math.round((target.collected_amount / Math.max(1, target.target_amount)) * 100)}% collected`, 140),
      url: '/studio/money',
      tag: `money-deadline-${target.id}`,
    });
  }

  return out.slice(0, MAX_NOTIFICATIONS_PER_RUN);
}

export function todayInIstForNotifications(now: Date = new Date()): string {
  return todayInIST(now);
}
