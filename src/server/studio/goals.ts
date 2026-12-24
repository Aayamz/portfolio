// Goals + milestones. Milestone completion automatically drives goal progress
// (percent of milestones done); goals without milestones keep manual progress.

import { logActivity } from '../activity';
import { jsonResponse } from '../http';
import { mapGoal, mapMilestone } from '../mappers';
import type { Router } from '../router';
import {
  assertOk,
  hasKey,
  parseBody,
  requireRow,
  type Protect,
  type StudioContext,
} from './context';
import {
  ensureUuidOr404,
  goalCreateSchema,
  goalUpdateSchema,
  milestoneCreateSchema,
  milestoneUpdateSchema,
} from './schemas';
import type { SupabaseClient } from '@supabase/supabase-js';

function clip(text: string, max = 70): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

export async function recomputeGoalProgress(admin: SupabaseClient, goalId: string): Promise<void> {
  const { data, error } = await admin.from('milestones').select('done').eq('goal_id', goalId);
  assertOk({ error }, 'read milestones for progress');
  const total = data?.length ?? 0;
  if (total === 0) return;
  const done = (data ?? []).filter((m) => Boolean(m.done)).length;
  const progress = Math.round((done / total) * 100);
  const { error: updateError } = await admin.from('goals').update({ progress }).eq('id', goalId);
  assertOk({ error: updateError }, 'update goal progress');
}

export async function createGoal(ctx: StudioContext) {
  const input = await parseBody(ctx.request, goalCreateSchema);
  const { data, error } = await ctx.admin
    .from('goals')
    .insert({
      title: input.title,
      description: input.description ?? '',
      target_date: input.target_date ?? null,
      status: input.status ?? 'active',
      progress: Math.round(input.progress ?? 0),
    })
    .select('*')
    .single();
  assertOk({ error }, 'create goal');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'goal.created',
    entity_type: 'goal',
    entity_id: data.id,
    summary: `Added goal “${clip(input.title)}”`,
  });
  return jsonResponse(mapGoal(data), 201);
}

export async function updateGoal(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, goalUpdateSchema);
  const existing = await requireRow(ctx.admin, 'goals', id, 'goal');
  const patch: Record<string, unknown> = {};
  for (const field of ['title', 'description', 'target_date', 'status', 'progress'] as const) {
    if (hasKey(input, field)) patch[field] = field === 'progress' ? Math.round(input.progress ?? 0) : input[field];
  }
  if (Object.keys(patch).length === 0) return jsonResponse(mapGoal(existing));
  const { data, error } = await ctx.admin.from('goals').update(patch).eq('id', id).select('*').single();
  assertOk({ error }, 'update goal');
  if (hasKey(input, 'status') && input.status !== existing.status) {
    await logActivity(ctx.admin, {
      actor: ctx.owner.login,
      type: 'goal.status',
      entity_type: 'goal',
      entity_id: id,
      summary: `Marked goal “${clip(data.title)}” as ${data.status}`,
    });
  }
  return jsonResponse(mapGoal(data));
}

export async function deleteGoal(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const existing = await requireRow(ctx.admin, 'goals', id, 'goal');
  const { error } = await ctx.admin.from('goals').delete().eq('id', id);
  assertOk({ error }, 'delete goal');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'goal.deleted',
    entity_type: 'goal',
    entity_id: id,
    summary: `Deleted goal “${clip(existing.title)}”`,
  });
  return jsonResponse({ ok: true, id });
}

export async function createMilestone(ctx: StudioContext) {
  const goalId = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, milestoneCreateSchema);
  await requireRow(ctx.admin, 'goals', goalId, 'goal');

  const { data: last, error: posError } = await ctx.admin
    .from('milestones')
    .select('position')
    .eq('goal_id', goalId)
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle();
  assertOk({ error: posError }, 'read milestone positions');

  const { data, error } = await ctx.admin
    .from('milestones')
    .insert({
      goal_id: goalId,
      title: input.title,
      due_date: input.due_date ?? null,
      position: (last?.position ?? 0) + 1,
    })
    .select('*')
    .single();
  assertOk({ error }, 'create milestone');
  await recomputeGoalProgress(ctx.admin, goalId);
  return jsonResponse(mapMilestone(data), 201);
}

export async function updateMilestone(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, milestoneUpdateSchema);
  const existing = await requireRow(ctx.admin, 'milestones', id, 'milestone');
  const patch: Record<string, unknown> = {};
  if (hasKey(input, 'title')) patch.title = input.title;
  if (hasKey(input, 'due_date')) patch.due_date = input.due_date;
  if (hasKey(input, 'done')) {
    patch.done = input.done;
    patch.done_at = input.done ? new Date().toISOString() : null;
  }
  if (Object.keys(patch).length === 0) return jsonResponse(mapMilestone(existing));
  const { data, error } = await ctx.admin.from('milestones').update(patch).eq('id', id).select('*').single();
  assertOk({ error }, 'update milestone');
  if (hasKey(input, 'done')) await recomputeGoalProgress(ctx.admin, existing.goal_id);
  if (hasKey(input, 'done') && Boolean(input.done) !== Boolean(existing.done)) {
    await logActivity(ctx.admin, {
      actor: ctx.owner.login,
      type: input.done ? 'milestone.completed' : 'milestone.reopened',
      entity_type: 'milestone',
      entity_id: id,
      summary: `${input.done ? 'Reached' : 'Reopened'} milestone “${clip(data.title)}”`,
    });
  }
  return jsonResponse(mapMilestone(data));
}

export async function deleteMilestone(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const existing = await requireRow(ctx.admin, 'milestones', id, 'milestone');
  const { error } = await ctx.admin.from('milestones').delete().eq('id', id);
  assertOk({ error }, 'delete milestone');
  await recomputeGoalProgress(ctx.admin, existing.goal_id);
  return jsonResponse({ ok: true, id });
}

export function registerGoalRoutes(router: Router, protect: Protect): void {
  router.post('/goals', protect(createGoal));
  router.patch('/goals/:id', protect(updateGoal));
  router.delete('/goals/:id', protect(deleteGoal));
  router.post('/goals/:id/milestones', protect(createMilestone));
  router.patch('/milestones/:id', protect(updateMilestone));
  router.delete('/milestones/:id', protect(deleteMilestone));
}
