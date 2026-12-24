import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TASK_MINUTES,
  addDays,
  clampProgress,
  compareTasksByTime,
  diffDays,
  isDateString,
  isDueToday,
  isOverdue,
  isTimeString,
  istNow,
  minutesOfTime,
  nextOccurrenceDate,
  nextOpenOccurrenceDate,
  recurrenceStepDays,
  taskStartMinutes,
  todayInIST,
} from '../dates';

describe('studio dates', () => {
  it('validates real calendar dates and rejects impossible ones', () => {
    expect(isDateString('2026-12-24')).toBe(true);
    expect(isDateString('2024-02-29')).toBe(true);
    expect(isDateString('2026-02-29')).toBe(false);
    expect(isDateString('2026-13-01')).toBe(false);
    expect(isDateString('24-12-2026')).toBe(false);
    expect(isDateString(20261224)).toBe(false);
  });

  it('validates 24h times', () => {
    expect(isTimeString('00:00')).toBe(true);
    expect(isTimeString('23:59')).toBe(true);
    expect(isTimeString('24:00')).toBe(false);
    expect(isTimeString('9:30')).toBe(false);
    expect(isTimeString(null)).toBe(false);
  });

  it('computes IST now independent of local timezone', () => {
    const now = new Date('2026-12-24T20:30:00.000Z');
    const ist = istNow(now);
    expect(ist).toEqual({ date: '2026-12-25', time: '02:00', hour: 2, minute: 0, minutes: 120 });
    expect(todayInIST(now)).toBe('2026-12-25');
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
    expect(() => addDays('not-a-date', 1)).toThrow('Invalid date string');
  });

  it('diffs calendar days', () => {
    expect(diffDays('2026-12-24', '2026-12-24')).toBe(0);
    expect(diffDays('2026-12-24', '2026-12-26')).toBe(2);
    expect(diffDays('2026-12-26', '2026-12-24')).toBe(-2);
    expect(() => diffDays('2026-12-24', 'bad')).toThrow('Invalid date string');
  });

  it('parses time strings and defaults task start minutes', () => {
    expect(minutesOfTime('09:30')).toBe(570);
    expect(minutesOfTime('')).toBeNull();
    expect(minutesOfTime(null)).toBeNull();
    expect(minutesOfTime('25:00')).toBeNull();
    expect(taskStartMinutes({ start_time: '07:15' })).toBe(435);
    expect(taskStartMinutes({ start_time: null })).toBe(DEFAULT_TASK_MINUTES);
  });

  it('calculates recurrence steps', () => {
    expect(recurrenceStepDays('none', 5)).toBe(0);
    expect(recurrenceStepDays('daily', 0)).toBe(1);
    expect(recurrenceStepDays('daily', 3)).toBe(3);
    expect(recurrenceStepDays('weekly', 2)).toBe(14);
    expect(recurrenceStepDays('every_n_days', 4.9)).toBe(4);
  });

  it('calculates next occurrence dates', () => {
    expect(nextOccurrenceDate({ recurrence: 'none', recurrence_interval: 1, due_date: '2026-12-24' }, '2026-12-24')).toBeNull();
    expect(nextOccurrenceDate({ recurrence: 'daily', recurrence_interval: 1, due_date: '2026-12-24' }, '2026-12-24')).toBe('2026-12-25');
    expect(nextOccurrenceDate({ recurrence: 'weekly', recurrence_interval: 2, due_date: null }, '2026-12-24')).toBe('2027-01-07');
  });

  it('finds the next open occurrence strictly after today', () => {
    expect(nextOpenOccurrenceDate({ recurrence: 'none', recurrence_interval: 1, due_date: null }, '2026-12-24')).toBeNull();
    expect(nextOpenOccurrenceDate({ recurrence: 'daily', recurrence_interval: 1, due_date: '2026-12-20' }, '2026-12-24')).toBe('2026-12-25');
    expect(nextOpenOccurrenceDate({ recurrence: 'weekly', recurrence_interval: 1, due_date: '2026-12-24' }, '2026-12-24')).toBe('2026-12-31');
    expect(nextOpenOccurrenceDate({ recurrence: 'every_n_days', recurrence_interval: 0, due_date: '2026-12-24' }, '2026-12-24')).toBe('2026-12-25');
  });

  it('checks overdue and due-today tasks', () => {
    expect(isOverdue({ done: false, due_date: '2026-12-23' }, '2026-12-24')).toBe(true);
    expect(isOverdue({ done: true, due_date: '2026-12-23' }, '2026-12-24')).toBe(false);
    expect(isOverdue({ done: false, due_date: '2026-12-24' }, '2026-12-24')).toBe(false);
    expect(isOverdue({ done: false, due_date: null }, '2026-12-24')).toBe(false);
    expect(isDueToday({ done: false, due_date: '2026-12-24' }, '2026-12-24')).toBe(true);
    expect(isDueToday({ done: true, due_date: '2026-12-24' }, '2026-12-24')).toBe(false);
  });

  it('sorts tasks by time then creation then title', () => {
    const base = { created_at: '2026-12-20T10:00:00.000Z', title: 'A' };
    const morning = { ...base, start_time: '09:00', title: 'Morning' };
    const noon = { ...base, start_time: '12:00', title: 'Noon' };
    const untimed = { ...base, start_time: null, title: 'Untimed' };
    const untimedLater = { ...base, start_time: null, title: 'Untimed', created_at: '2026-12-21T10:00:00.000Z' };
    const sorted = [untimedLater, noon, untimed, morning].sort(compareTasksByTime);
    expect(sorted.map((t) => t.title)).toEqual(['Morning', 'Noon', 'Untimed', 'Untimed']);
    expect(compareTasksByTime(morning, untimed)).toBeLessThan(0);
    expect(compareTasksByTime(untimed, morning)).toBeGreaterThan(0);
    expect(
      compareTasksByTime(
        { ...base, start_time: '09:00', title: 'B' },
        { ...base, start_time: '09:00', title: 'A' },
      ),
    ).toBeGreaterThan(0);
    expect(
      compareTasksByTime(
        { ...base, start_time: null, title: 'Same' },
        { ...base, start_time: null, title: 'Same' },
      ),
    ).toBe(0);
  });

  it('clamps progress values', () => {
    expect(clampProgress(55.4)).toBe(55);
    expect(clampProgress(-10)).toBe(0);
    expect(clampProgress(150)).toBe(100);
    expect(clampProgress('42')).toBe(42);
    expect(clampProgress('nope')).toBe(0);
    expect(clampProgress(Infinity)).toBe(0);
  });
});
