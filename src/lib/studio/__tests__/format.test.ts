import { describe, expect, it } from 'vitest';
import {
  APPROVAL_CHANNEL_LABELS,
  APPROVAL_STATUS_LABELS,
  GOAL_STATUS_LABELS,
  MEMORY_SCOPE_LABELS,
  MEMORY_STATUS_LABELS,
  OFFER_LABELS,
  PLAN_STATUS_LABELS,
  PRESENCE_LABELS,
  PRIORITY_LABELS,
  STAGE_LABELS,
  SUBMISSION_KIND_LABELS,
  SUBMISSION_STATUS_LABELS,
  daysLabel,
  deadlineTone,
  formatCompactMoney,
  formatDateLong,
  formatDateShort,
  formatDateWithYear,
  formatDateTimeIst,
  formatMoney,
  formatTime,
  presenceCopy,
  taskTimeLabel,
  timeAgo,
  timeBlockLabel,
} from '../format';

describe('studio format helpers', () => {
  it('formats money with Indian grouping', () => {
    expect(formatMoney(125000)).toContain('1,25,000');
    expect(formatMoney(Number.NaN)).toContain('0');
    expect(formatCompactMoney(125000000)).toBe('₹12.5Cr');
    expect(formatCompactMoney(250000)).toBe('₹2.5L');
    expect(formatCompactMoney(1500)).toBe('₹1.5k');
    expect(formatCompactMoney(500)).toBe('₹500');
    expect(formatCompactMoney(Number.NaN)).toBe('₹0');
  });

  it('formats short dates with relative labels', () => {
    expect(formatDateShort(null)).toBe('—');
    expect(formatDateShort('not-a-date')).toBe('not-a-date');
    expect(formatDateShort('2026-12-24', '2026-12-24')).toBe('Today');
    expect(formatDateShort('2026-12-25', '2026-12-24')).toBe('Tomorrow');
    expect(formatDateShort('2026-12-23', '2026-12-24')).toBe('Yesterday');
    expect(formatDateShort('2026-12-30', '2026-12-24')).toBe('30 Dec');
    expect(formatDateShort('2027-01-05', '2026-12-24')).toBe('5 Jan 2027');
    expect(formatDateShort('2026-01-05')).toMatch(/5 Jan/);
  });

  it('formats long dates and dates with year', () => {
    expect(formatDateLong('2026-12-24')).toBe('Thursday, 24 December');
    expect(formatDateLong('bad')).toBe('bad');
    expect(formatDateWithYear('2026-12-24')).toBe('24 Dec 2026');
    expect(formatDateWithYear('bad')).toBe('bad');
  });

  it('formats times and task time blocks', () => {
    expect(formatTime(null)).toBe('');
    expect(formatTime('09:30:00')).toBe('09:30');
    expect(timeBlockLabel({ start_time: '09:00', end_time: '10:30' })).toBe('09:00–10:30');
    expect(timeBlockLabel({ start_time: '09:00', end_time: null })).toBe('from 09:00');
    expect(timeBlockLabel({ start_time: null, end_time: '11:00' })).toBe('by 11:00');
    expect(timeBlockLabel({ start_time: null, end_time: null })).toBeNull();
    expect(taskTimeLabel({ start_time: '09:00', end_time: null })).toBe('from 09:00');
    expect(taskTimeLabel({ start_time: null, end_time: null })).toBe('Anytime');
  });

  it('formats relative day labels and deadline tones', () => {
    expect(daysLabel(null, '2026-12-24')).toBe('');
    expect(daysLabel('2026-12-24', '2026-12-24')).toBe('today');
    expect(daysLabel('2026-12-25', '2026-12-24')).toBe('tomorrow');
    expect(daysLabel('2026-12-23', '2026-12-24')).toBe('1d overdue');
    expect(daysLabel('2026-12-20', '2026-12-24')).toBe('4d overdue');
    expect(daysLabel('2026-12-29', '2026-12-24')).toBe('in 5d');
    expect(deadlineTone(null, '2026-12-24')).toBe('normal');
    expect(deadlineTone('2026-12-23', '2026-12-24')).toBe('past');
    expect(deadlineTone('2026-12-26', '2026-12-24')).toBe('soon');
    expect(deadlineTone('2026-12-30', '2026-12-24')).toBe('normal');
  });

  it('formats relative timestamps', () => {
    const now = new Date('2026-12-24T12:00:00.000Z');
    expect(timeAgo(null, now)).toBe('never');
    expect(timeAgo('bad', now)).toBe('unknown');
    expect(timeAgo('2026-12-24T11:59:40.000Z', now)).toBe('just now');
    expect(timeAgo('2026-12-24T11:35:00.000Z', now)).toBe('25m ago');
    expect(timeAgo('2026-12-24T09:00:00.000Z', now)).toBe('3h ago');
    expect(timeAgo('2026-12-21T12:00:00.000Z', now)).toBe('3d ago');
    expect(timeAgo('2026-11-01T12:00:00.000Z', now)).toBe('1 Nov');
    expect(timeAgo('2027-01-01T00:00:00.000Z', now)).toBe('just now');
  });

  it('formats IST date-times', () => {
    expect(formatDateTimeIst('2026-12-24T20:30:00.000Z')).toBe('25 Dec, 02:00');
    expect(formatDateTimeIst('not-a-date')).toBe('not-a-date');
  });

  it('exposes readable label maps', () => {
    expect(Object.keys(STAGE_LABELS)).toHaveLength(9);
    expect(Object.keys(PLAN_STATUS_LABELS)).toHaveLength(4);
    expect(Object.keys(GOAL_STATUS_LABELS)).toHaveLength(4);
    expect(Object.keys(APPROVAL_STATUS_LABELS)).toHaveLength(4);
    expect(Object.keys(APPROVAL_CHANNEL_LABELS)).toHaveLength(5);
    expect(Object.keys(SUBMISSION_KIND_LABELS)).toHaveLength(3);
    expect(Object.keys(SUBMISSION_STATUS_LABELS)).toHaveLength(3);
    expect(Object.keys(MEMORY_SCOPE_LABELS)).toHaveLength(5);
    expect(Object.keys(MEMORY_STATUS_LABELS)).toHaveLength(3);
    expect(Object.keys(PRIORITY_LABELS)).toHaveLength(3);
    expect(Object.keys(OFFER_LABELS)).toHaveLength(3);
    expect(Object.keys(PRESENCE_LABELS)).toHaveLength(4);
  });

  it('builds presence copy', () => {
    const now = new Date('2026-12-24T12:00:00.000Z');
    expect(presenceCopy(null, now)).toBe('Never checked in');
    expect(presenceCopy('2026-12-24T11:30:00.000Z', now)).toBe('Last seen 30m ago');
  });
});
