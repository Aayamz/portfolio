// Display helpers shared by the studio client and server. No browser/DOM access.

import { addDays, diffDays } from './dates';
import type {
  AgentPresence,
  ApprovalChannel,
  ApprovalStatus,
  GoalStatus,
  MemoryScope,
  MemoryStatus,
  Offer,
  PlanStatus,
  ProspectPriority,
  ProspectStage,
  SubmissionKind,
  SubmissionStatus,
  Task,
} from './types';

const INR = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatMoney(amount: number): string {
  const n = Number.isFinite(amount) ? amount : 0;
  return INR.format(n);
}

export function formatCompactMoney(amount: number): string {
  const n = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(n) >= 1_00_00_000) return `₹${(n / 1_00_00_000).toLocaleString('en-IN', { maximumFractionDigits: 2 })}Cr`;
  if (Math.abs(n) >= 1_00_000) return `₹${(n / 1_00_000).toLocaleString('en-IN', { maximumFractionDigits: 2 })}L`;
  if (Math.abs(n) >= 1_000) return `₹${(n / 1_000).toLocaleString('en-IN', { maximumFractionDigits: 1 })}k`;
  return `₹${Math.round(n)}`;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function dateParts(date: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

export function formatDateShort(date: string | null | undefined, today?: string): string {
  if (!date) return '—';
  const p = dateParts(date);
  if (!p) return date;
  if (today && date === today) return 'Today';
  if (today && date === addDays(today, 1)) return 'Tomorrow';
  if (today && date === addDays(today, -1)) return 'Yesterday';
  const base = `${p.d} ${MONTHS_SHORT[p.m - 1]}`;
  const sameYear = today ? today.startsWith(String(p.y)) : new Date().getFullYear() === p.y;
  return sameYear ? base : `${base} ${p.y}`;
}

export function formatDateLong(date: string): string {
  const p = dateParts(date);
  if (!p) return date;
  const weekday = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  return `${WEEKDAYS[weekday]}, ${p.d} ${MONTHS_LONG[p.m - 1]}`;
}

export function formatDateWithYear(date: string): string {
  const p = dateParts(date);
  if (!p) return date;
  return `${p.d} ${MONTHS_SHORT[p.m - 1]} ${p.y}`;
}

export function formatTime(hhmm: string | null | undefined): string {
  if (!hhmm) return '';
  return hhmm.slice(0, 5);
}

/** "14:00–15:00", "from 14:00", "by 15:00" or null. Handles blocks past midnight. */
export function timeBlockLabel(task: Pick<Task, 'start_time' | 'end_time'>): string | null {
  const start = formatTime(task.start_time);
  const end = formatTime(task.end_time);
  if (start && end) return `${start}–${end}`;
  if (start) return `from ${start}`;
  if (end) return `by ${end}`;
  return null;
}

export function daysLabel(date: string | null | undefined, today: string): string {
  if (!date) return '';
  const days = diffDays(today, date);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return '1d overdue';
  if (days < 0) return `${Math.abs(days)}d overdue`;
  return `in ${days}d`;
}

export function deadlineTone(date: string | null | undefined, today: string): 'normal' | 'soon' | 'past' {
  if (!date) return 'normal';
  const days = diffDays(today, date);
  if (days < 0) return 'past';
  if (days <= 3) return 'soon';
  return 'normal';
}

/** Short relative timestamp from an ISO instant ("just now", "5m ago", "3d ago"). */
export function timeAgo(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return 'never';
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return 'unknown';
  const diff = Math.max(0, now.getTime() - t);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${days}d ago`;
  const d = new Date(t);
  return `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}`;
}

export function formatDateTimeIst(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  const shifted = new Date(d.getTime() + 330 * 60_000);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${shifted.getUTCDate()} ${MONTHS_SHORT[shifted.getUTCMonth()]}, ${hh}:${mm}`;
}

export const STAGE_LABELS: Record<ProspectStage, string> = {
  new: 'New',
  researching: 'Researching',
  drafted: 'Drafted',
  contacted: 'Contacted',
  follow_up: 'Follow-up',
  replied: 'Replied',
  call_booked: 'Call booked',
  won: 'Won',
  lost: 'Lost',
};

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  active: 'Active',
  on_hold: 'On hold',
  done: 'Done',
  archived: 'Archived',
};

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  active: 'Active',
  achieved: 'Achieved',
  paused: 'Paused',
  dropped: 'Dropped',
};

export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  sent: 'Sent',
};

export const APPROVAL_CHANNEL_LABELS: Record<ApprovalChannel, string> = {
  email: 'Email',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  agent: 'Agent',
  other: 'Other',
};

export const SUBMISSION_KIND_LABELS: Record<SubmissionKind, string> = {
  task: 'Task',
  draft: 'Draft',
  note: 'Note',
};

export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  pending: 'Pending',
  accepted: 'Accepted',
  dismissed: 'Dismissed',
};

export const MEMORY_SCOPE_LABELS: Record<MemoryScope, string> = {
  global: 'Global',
  project: 'Project',
  selling: 'Selling',
  video: 'Video',
  code: 'Code',
};

export const MEMORY_STATUS_LABELS: Record<MemoryStatus, string> = {
  active: 'Active',
  superseded: 'Superseded',
  archived: 'Archived',
};

export const PRIORITY_LABELS: Record<ProspectPriority, string> = { A: 'Priority A', B: 'Priority B', C: 'Priority C' };

export const OFFER_LABELS: Record<Offer, string> = {
  dashboard: 'Dashboard',
  motion: 'Motion',
  both: 'Both',
};

export const PRESENCE_LABELS: Record<AgentPresence, string> = {
  online: 'Online',
  idle: 'Idle',
  offline: 'Offline',
  never: 'Never seen',
};

export function taskTimeLabel(task: Pick<Task, 'start_time' | 'end_time'>): string {
  const block = timeBlockLabel(task);
  return block ?? 'Anytime';
}

/** Short relative "x ago" for heartbeat-style instants. Kept as a helper for presence copy. */
export function presenceCopy(lastSeenAt: string | null, now: Date = new Date()): string {
  if (!lastSeenAt) return 'Never checked in';
  return `Last seen ${timeAgo(lastSeenAt, now)}`;
}
