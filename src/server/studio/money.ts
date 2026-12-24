// Money targets: CRUD only. Amounts are stored as numeric and mapped to numbers.

import { logActivity } from '../activity';
import { jsonResponse } from '../http';
import { mapMoneyTarget } from '../mappers';
import type { Router } from '../router';
import { assertOk, hasKey, parseBody, requireRow, type Protect, type StudioContext } from './context';
import { moneyCreateSchema, moneyUpdateSchema, ensureUuidOr404 } from './schemas';

export async function createMoneyTarget(ctx: StudioContext) {
  const input = await parseBody(ctx.request, moneyCreateSchema);
  const { data, error } = await ctx.admin
    .from('money_targets')
    .insert({
      name: input.name,
      target_amount: input.target_amount,
      collected_amount: input.collected_amount,
      deadline: input.deadline ?? null,
      note: input.note ?? '',
    })
    .select('*')
    .single();
  assertOk({ error }, 'create money target');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'money.created',
    entity_type: 'money_target',
    entity_id: data.id,
    summary: `Added money target “${input.name}”`,
  });
  return jsonResponse(mapMoneyTarget(data), 201);
}

export async function updateMoneyTarget(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, moneyUpdateSchema);
  const existing = await requireRow(ctx.admin, 'money_targets', id, 'money target');
  const patch: Record<string, unknown> = {};
  for (const field of ['name', 'target_amount', 'collected_amount', 'deadline', 'note'] as const) {
    if (hasKey(input, field)) patch[field] = input[field];
  }
  if (Object.keys(patch).length === 0) return jsonResponse(mapMoneyTarget(existing));
  const { data, error } = await ctx.admin.from('money_targets').update(patch).eq('id', id).select('*').single();
  assertOk({ error }, 'update money target');
  if (hasKey(input, 'collected_amount') && Number(input.collected_amount) !== Number(existing.collected_amount)) {
    await logActivity(ctx.admin, {
      actor: ctx.owner.login,
      type: 'money.collected',
      entity_type: 'money_target',
      entity_id: id,
      summary: `Updated collected amount on “${data.name}”`,
      payload: { from: Number(existing.collected_amount), to: Number(input.collected_amount) },
    });
  }
  return jsonResponse(mapMoneyTarget(data));
}

export async function deleteMoneyTarget(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const existing = await requireRow(ctx.admin, 'money_targets', id, 'money target');
  const { error } = await ctx.admin.from('money_targets').delete().eq('id', id);
  assertOk({ error }, 'delete money target');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'money.deleted',
    entity_type: 'money_target',
    entity_id: id,
    summary: `Deleted money target “${existing.name}”`,
  });
  return jsonResponse({ ok: true, id });
}

export function registerMoneyRoutes(router: Router, protect: Protect): void {
  router.post('/money', protect(createMoneyTarget));
  router.patch('/money/:id', protect(updateMoneyTarget));
  router.delete('/money/:id', protect(deleteMoneyTarget));
}
