// Plans (projects with steps). Steps are inline rows; tasks can also link to a
// plan via tasks.plan_id and then show up in Today like any other task.

import { logActivity } from '../activity';
import { HttpError, jsonResponse } from '../http';
import { mapPlan, mapPlanStep } from '../mappers';
import type { Router } from '../router';
import { assertOk, hasKey, parseBody, requireRow, type Protect, type StudioContext } from './context';
import {
  ensureUuidOr404,
  planCreateSchema,
  planStepCreateSchema,
  planStepUpdateSchema,
  planUpdateSchema,
} from './schemas';

function clip(text: string, max = 70): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

export async function createPlan(ctx: StudioContext) {
  const input = await parseBody(ctx.request, planCreateSchema);
  const { data, error } = await ctx.admin
    .from('plans')
    .insert({
      name: input.name,
      description: input.description ?? '',
      status: input.status ?? 'active',
      target_date: input.target_date ?? null,
    })
    .select('*')
    .single();
  assertOk({ error }, 'create plan');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'plan.created',
    entity_type: 'plan',
    entity_id: data.id,
    summary: `Created plan “${clip(input.name)}”`,
  });
  return jsonResponse(mapPlan(data), 201);
}

export async function updatePlan(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, planUpdateSchema);
  const existing = await requireRow(ctx.admin, 'plans', id, 'plan');
  const patch: Record<string, unknown> = {};
  for (const field of ['name', 'description', 'status', 'target_date'] as const) {
    if (hasKey(input, field)) patch[field] = input[field];
  }
  if (Object.keys(patch).length === 0) return jsonResponse(mapPlan(existing));
  const { data, error } = await ctx.admin.from('plans').update(patch).eq('id', id).select('*').single();
  assertOk({ error }, 'update plan');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'plan.updated',
    entity_type: 'plan',
    entity_id: id,
    summary: `Updated plan “${clip(data.name)}”`,
  });
  return jsonResponse(mapPlan(data));
}

export async function deletePlan(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const existing = await requireRow(ctx.admin, 'plans', id, 'plan');
  const { error } = await ctx.admin.from('plans').delete().eq('id', id);
  assertOk({ error }, 'delete plan');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'plan.deleted',
    entity_type: 'plan',
    entity_id: id,
    summary: `Deleted plan “${clip(existing.name)}”`,
  });
  return jsonResponse({ ok: true, id });
}

export async function createPlanStep(ctx: StudioContext) {
  const planId = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, planStepCreateSchema);
  await requireRow(ctx.admin, 'plans', planId, 'plan');

  const { data: last, error: posError } = await ctx.admin
    .from('plan_steps')
    .select('position')
    .eq('plan_id', planId)
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle();
  assertOk({ error: posError }, 'read plan step positions');

  const { data, error } = await ctx.admin
    .from('plan_steps')
    .insert({ plan_id: planId, title: input.title, position: (last?.position ?? 0) + 1 })
    .select('*')
    .single();
  assertOk({ error }, 'create plan step');
  return jsonResponse(mapPlanStep(data), 201);
}

export async function updatePlanStep(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, planStepUpdateSchema);
  const existing = await requireRow(ctx.admin, 'plan_steps', id, 'plan step');
  const patch: Record<string, unknown> = {};
  if (hasKey(input, 'title')) patch.title = input.title;
  if (hasKey(input, 'done')) patch.done = input.done;
  if (Object.keys(patch).length === 0) return jsonResponse(mapPlanStep(existing));
  const { data, error } = await ctx.admin.from('plan_steps').update(patch).eq('id', id).select('*').single();
  assertOk({ error }, 'update plan step');
  return jsonResponse(mapPlanStep(data));
}

export async function deletePlanStep(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  await requireRow(ctx.admin, 'plan_steps', id, 'plan step');
  const { error } = await ctx.admin.from('plan_steps').delete().eq('id', id);
  assertOk({ error }, 'delete plan step');
  return jsonResponse({ ok: true, id });
}

/** PATCH /plans/:id/steps/:stepId — convenience route nested under a plan. */
export async function updateNestedPlanStep(ctx: StudioContext) {
  const planId = ensureUuidOr404(ctx.params.id);
  const stepId = ensureUuidOr404(ctx.params.stepId);
  const existing = await requireRow(ctx.admin, 'plan_steps', stepId, 'plan step');
  if (existing.plan_id !== planId) throw new HttpError(404, 'not_found', 'That plan step no longer exists.');
  return updatePlanStep({
    ...ctx,
    params: { ...ctx.params, id: stepId },
  });
}

export function registerPlanRoutes(router: Router, protect: Protect): void {
  router.post('/plans', protect(createPlan));
  router.patch('/plans/:id', protect(updatePlan));
  router.delete('/plans/:id', protect(deletePlan));
  router.post('/plans/:id/steps', protect(createPlanStep));
  router.patch('/plans/:id/steps/:stepId', protect(updateNestedPlanStep));
  router.patch('/plan-steps/:id', protect(updatePlanStep));
  router.delete('/plan-steps/:id', protect(deletePlanStep));
}
