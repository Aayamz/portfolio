// Presentational bits shared by task lists (Tasks, Today, Plan detail).

import { Clock, Repeat, Layers } from 'lucide-react';
import { isOverdue } from '../../lib/studio/dates';
import { formatDateShort, taskTimeLabel } from '../../lib/studio/format';
import type { Plan, Task } from '../../lib/studio/types';
import { Badge, type BadgeTone } from './ui';

export function recurrenceLabel(task: Pick<Task, 'recurrence' | 'recurrence_interval'>): string | null {
  const n = Math.max(1, task.recurrence_interval || 1);
  switch (task.recurrence) {
    case 'daily':
      return n > 1 ? `Every ${n} days` : 'Daily';
    case 'weekly':
      return n > 1 ? `Every ${n} weeks` : 'Weekly';
    case 'every_n_days':
      return `Every ${n}d`;
    default:
      return null;
  }
}

export function planNameFor(plans: Plan[], planId: string | null): string | null {
  if (!planId) return null;
  return plans.find((plan) => plan.id === planId)?.name ?? null;
}

export function dueLabel(task: Pick<Task, 'due_date' | 'done'>, today: string): { label: string; tone: BadgeTone } | null {
  if (!task.due_date) return null;
  const overdue = isOverdue(task, today);
  const label = overdue ? `Overdue · ${formatDateShort(task.due_date, today)}` : formatDateShort(task.due_date, today);
  if (overdue) return { label, tone: 'red' };
  if (task.due_date === today) return { label, tone: 'gold' };
  return { label, tone: 'neutral' };
}

export function TaskMetaLine({
  task,
  plans,
  today,
  showDue = true,
}: {
  task: Task;
  plans: Plan[];
  today: string;
  showDue?: boolean;
}) {
  const due = showDue ? dueLabel(task, today) : null;
  const repeat = recurrenceLabel(task);
  const plan = planNameFor(plans, task.plan_id);
  const hasTime = Boolean(task.start_time || task.end_time);
  return (
    <span className="st-meta-line">
      {due ? <Badge tone={due.tone}>{due.label}</Badge> : null}
      {hasTime ? (
        <span className="st-meta">
          <Clock size={11} aria-hidden="true" />
          {taskTimeLabel(task)}
        </span>
      ) : null}
      {repeat ? (
        <span className="st-meta">
          <Repeat size={11} aria-hidden="true" />
          {repeat}
        </span>
      ) : null}
      {plan ? (
        <span className="st-meta">
          <Layers size={11} aria-hidden="true" />
          {plan}
        </span>
      ) : null}
      {task.priority === 'high' ? <Badge tone="red">High</Badge> : null}
      {task.notes ? <span className="st-meta">Notes</span> : null}
    </span>
  );
}
