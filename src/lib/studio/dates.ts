// Pure date / recurrence helpers. The studio runs on IST (Asia/Kolkata) so the
// owner's "today" is stable whether they open the panel in Bhopal or on a
// serverless function in another region.

import type { Recurrence, Task } from './types';

export const STUDIO_TIME_ZONE = 'Asia/Kolkata';
export const STUDIO_TZ_OFFSET_MINUTES = 330; // UTC+05:30, no DST

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isDateString(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function isTimeString(value: unknown): value is string {
  return typeof value === 'string' && TIME_RE.test(value);
}

export interface IstNow {
  date: string;
  time: string;
  minutes: number;
  hour: number;
  minute: number;
}

/** Current calendar date/time in IST, independent of the server's local zone. */
export function istNow(now: Date = new Date()): IstNow {
  const shifted = new Date(now.getTime() + STUDIO_TZ_OFFSET_MINUTES * 60_000);
  const y = shifted.getUTCFullYear();
  const mo = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  const h = String(shifted.getUTCHours()).padStart(2, '0');
  const mi = String(shifted.getUTCMinutes()).padStart(2, '0');
  return {
    date: `${y}-${mo}-${d}`,
    time: `${h}:${mi}`,
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

export function todayInIST(now: Date = new Date()): string {
  return istNow(now).date;
}

function parseDateParts(date: string): [number, number, number] {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Invalid date string: ${date}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Add (or subtract) whole days to a YYYY-MM-DD date string, staying in calendar space. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = parseDateParts(date);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function diffDays(from: string, to: string): number {
  const [fy, fm, fd] = parseDateParts(from);
  const [ty, tm, td] = parseDateParts(to);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}

export function minutesOfTime(time: string | null | undefined): number | null {
  if (!time) return null;
  const m = TIME_RE.exec(time);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Default notification anchor for a task with no start time (09:00 IST). */
export const DEFAULT_TASK_MINUTES = 9 * 60;

/** Start-of-task minutes used for sorting Today and firing "due" reminders. */
export function taskStartMinutes(task: Pick<Task, 'start_time'>): number {
  return minutesOfTime(task.start_time) ?? DEFAULT_TASK_MINUTES;
}

export function nextOccurrenceDate(
  task: Pick<Task, 'recurrence' | 'recurrence_interval' | 'due_date'>,
  today: string,
): string | null {
  if (task.recurrence === 'none') return null;
  return addDays(task.due_date ?? today, recurrenceStepDays(task.recurrence, task.recurrence_interval));
}

/**
 * Next occurrence date strictly after `today`. Used when completing a task, so
 * ticking an overdue daily task spawns the next upcoming one instead of another
 * overdue copy. Falls back to a bounded step count for absurd intervals.
 */
export function nextOpenOccurrenceDate(
  task: Pick<Task, 'recurrence' | 'recurrence_interval' | 'due_date'>,
  today: string,
): string | null {
  if (task.recurrence === 'none') return null;
  const step = recurrenceStepDays(task.recurrence, task.recurrence_interval);
  if (step <= 0) return null;
  let next = task.due_date ?? today;
  let guard = 0;
  while (next <= today && guard < 4000) {
    next = addDays(next, step);
    guard += 1;
  }
  return next;
}

export function recurrenceStepDays(recurrence: Recurrence, interval: number): number {
  const n = Math.max(1, Math.trunc(interval || 1));
  switch (recurrence) {
    case 'daily':
      return n;
    case 'weekly':
      return 7 * n;
    case 'every_n_days':
      return n;
    default:
      return 0;
  }
}

export function isOverdue(task: Pick<Task, 'done' | 'due_date'>, today: string): boolean {
  return !task.done && !!task.due_date && task.due_date < today;
}

export function isDueToday(task: Pick<Task, 'done' | 'due_date'>, today: string): boolean {
  return !task.done && task.due_date === today;
}

/** Sort open tasks for a day: timed tasks first in clock order, then untimed by creation. */
export function compareTasksByTime(
  a: Pick<Task, 'start_time' | 'created_at' | 'title'>,
  b: Pick<Task, 'start_time' | 'created_at' | 'title'>,
): number {
  const at = a.start_time ? minutesOfTime(a.start_time) : null;
  const bt = b.start_time ? minutesOfTime(b.start_time) : null;
  if (at !== null && bt !== null && at !== bt) return at - bt;
  if (at !== null && bt === null) return -1;
  if (at === null && bt !== null) return 1;
  const c = a.created_at.localeCompare(b.created_at);
  return c !== 0 ? c : a.title.localeCompare(b.title);
}

export function clampProgress(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
}
