// Tasks: CRUD plus recurrence spawning when a recurring task is completed.

import { randomUUID } from 'node:crypto';
import { todayInIST, nextOpenOccurrenceDate } from '../../lib/studio/dates';
import type { Recurrence } from '../../lib/studio/types';
import { logActivity } from '../activity';
import { jsonResponse } from '../http';
import { mapTask } from '../mappers';
import type { Router } from '../router';
import { assertOk, hasKey, parseBody, requireRow, type Protect, type StudioContext } from './context';
import { ensureUuidOr404, taskCreateSchema, taskUpdateSchema } from './schemas';

const TASK_FIELDS = [
  'title',
  'notes',
  'due_date',
  'start_time',
  'end_time',
  'recurrence',
  'recurrence_interval',
  'plan_id',
  'priority',
] as const;

function clip(text: string, max = 80): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

export async function createTask(ctx: StudioContext) {
  const input = await parseBody(ctx.request, taskCreateSchema);
  const id = randomUUID();
  const recurrence: Recurrence = input.recurrence ?? 'none';
  const row = {
    id,
    title: input.title,
    notes: input.notes ?? '',
    due_date: input.due_date ?? null,
    start_time: input.start_time ?? null,
    end_time: input.end_time ?? null,
    recurrence,
    recurrence_interval: input.recurrence_interval ?? 1,
    recurrence_series_id: recurrence === 'none' ? null : id,
    plan_id: input.plan_id ?? null,
    priority: input.priority ?? 'medium',
    source: 'owner',
  };
  const { data, error } = await ctx.admin.from('tasks').insert(row).select('*').single();
  assertOk({ error }, 'create task');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'task.created',
    entity_type: 'task',
    entity_id: id,
    summary: `Added task “${clip(input.title)}”`,
  });
  return jsonResponse(mapTask(data), 201);
}

export async function updateTask(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, taskUpdateSchema);
  const existing = await requireRow(ctx.admin, 'tasks', id, 'task');

  const patch: Record<string, unknown> = {};
  for (const field of TASK_FIELDS) {
    if (hasKey(input, field)) patch[field] = input[field];
  }

  if (hasKey(input, 'recurrence')) {
    if (input.recurrence === 'none') patch.recurrence_series_id = null;
    else patch.recurrence_series_id = existing.recurrence_series_id ?? existing.id;
  }

  let spawned: Record<string, unknown> | null = null;
  const isDoneToggle = hasKey(input, 'done') && Boolean(input.done) !== Boolean(existing.done);

  if (isDoneToggle) {
    if (input.done) {
      patch.done = true;
      patch.completed_at = new Date().toISOString();
      const effective = { ...existing, ...patch, recurrence: (patch.recurrence ?? existing.recurrence) as Recurrence };
      if (effective.recurrence !== 'none') {
        const nextDue = nextOpenOccurrenceDate(
          { recurrence: effective.recurrence, recurrence_interval: Number(effective.recurrence_interval) || 1, due_date: effective.due_date ?? null },
          todayInIST(),
        );
        if (nextDue) {
          spawned = {
            id: randomUUID(),
            title: effective.title,
            notes: effective.notes ?? '',
            due_date: nextDue,
            start_time: effective.start_time ?? null,
            end_time: effective.end_time ?? null,
            recurrence: effective.recurrence,
            recurrence_interval: effective.recurrence_interval ?? 1,
            recurrence_series_id: effective.recurrence_series_id ?? existing.id,
            plan_id: effective.plan_id ?? null,
            priority: effective.priority ?? 'medium',
            source: 'recurrence',
          };
        }
      }
    } else {
      patch.done = false;
      patch.completed_at = null;
    }
  }

  if (Object.keys(patch).length === 0) return jsonResponse(mapTask(existing));

  const { data, error } = await ctx.admin.from('tasks').update(patch).eq('id', id).select('*').single();
  assertOk({ error }, 'update task');

  if (spawned) {
    const { error: spawnError } = await ctx.admin.from('tasks').insert(spawned);
    if (spawnError) console.error('[studio] could not spawn recurring task:', spawnError.message);
  }

  if (isDoneToggle) {
    await logActivity(ctx.admin, {
      actor: ctx.owner.login,
      type: patch.done ? 'task.completed' : 'task.reopened',
      entity_type: 'task',
      entity_id: id,
      summary: patch.done
        ? `Completed “${clip(existing.title)}”${spawned ? ' · next recurrence scheduled' : ''}`
        : `Reopened “${clip(existing.title)}”`,
    });
  } else {
    await logActivity(ctx.admin, {
      actor: ctx.owner.login,
      type: 'task.updated',
      entity_type: 'task',
      entity_id: id,
      summary: `Updated task “${clip(data.title)}”`,
    });
  }

  return jsonResponse(mapTask(data));
}

export async function deleteTask(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const existing = await requireRow(ctx.admin, 'tasks', id, 'task');
  const { error } = await ctx.admin.from('tasks').delete().eq('id', id);
  assertOk({ error }, 'delete task');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'task.deleted',
    entity_type: 'task',
    entity_id: id,
    summary: `Deleted task “${clip(existing.title)}”`,
  });
  return jsonResponse({ ok: true, id });
}

export function registerTaskRoutes(router: Router, protect: Protect): void {
  router.post('/tasks', protect(createTask));
  router.patch('/tasks/:id', protect(updateTask));
  router.delete('/tasks/:id', protect(deleteTask));
}
