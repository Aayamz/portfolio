// Prospects: CRUD over the outreach list.

import { logActivity } from '../activity';
import { jsonResponse } from '../http';
import { mapProspect } from '../mappers';
import type { Router } from '../router';
import { assertOk, hasKey, parseBody, requireRow, type Protect, type StudioContext } from './context';
import { ensureUuidOr404, prospectCreateSchema, prospectUpdateSchema } from './schemas';
import { PROSPECT_STAGES } from '../../lib/studio/types';

function stageLabel(stage: string): string {
  return PROSPECT_STAGES.includes(stage as (typeof PROSPECT_STAGES)[number]) ? stage : 'new';
}

export async function createProspect(ctx: StudioContext) {
  const input = await parseBody(ctx.request, prospectCreateSchema);
  const { data, error } = await ctx.admin
    .from('prospects')
    .insert({
      name: input.name,
      segment: input.segment ?? '',
      score: input.score ?? 0,
      stage: stageLabel(input.stage ?? 'new'),
      priority: input.priority ?? 'B',
      offer: input.offer ?? 'dashboard',
      notes: input.notes ?? '',
      next_follow_up: input.next_follow_up ?? null,
      last_contacted_on: input.last_contacted_on ?? null,
    })
    .select('*')
    .single();
  assertOk({ error }, 'create prospect');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'prospect.created',
    entity_type: 'prospect',
    entity_id: data.id,
    summary: `Added prospect “${input.name}”`,
  });
  return jsonResponse(mapProspect(data), 201);
}

export async function updateProspect(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, prospectUpdateSchema);
  const existing = await requireRow(ctx.admin, 'prospects', id, 'prospect');
  const patch: Record<string, unknown> = {};
  for (const field of [
    'name',
    'segment',
    'score',
    'stage',
    'priority',
    'offer',
    'notes',
    'next_follow_up',
    'last_contacted_on',
  ] as const) {
    if (hasKey(input, field)) patch[field] = input[field];
  }
  if (Object.keys(patch).length === 0) return jsonResponse(mapProspect(existing));
  const { data, error } = await ctx.admin.from('prospects').update(patch).eq('id', id).select('*').single();
  assertOk({ error }, 'update prospect');
  if (hasKey(input, 'stage') && input.stage !== existing.stage) {
    await logActivity(ctx.admin, {
      actor: ctx.owner.login,
      type: 'prospect.stage',
      entity_type: 'prospect',
      entity_id: id,
      summary: `Moved ${data.name}: ${existing.stage} → ${data.stage}`,
    });
  }
  return jsonResponse(mapProspect(data));
}

export async function deleteProspect(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const existing = await requireRow(ctx.admin, 'prospects', id, 'prospect');
  const { error } = await ctx.admin.from('prospects').delete().eq('id', id);
  assertOk({ error }, 'delete prospect');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'prospect.deleted',
    entity_type: 'prospect',
    entity_id: id,
    summary: `Removed prospect “${existing.name}”`,
  });
  return jsonResponse({ ok: true, id });
}

export function registerProspectRoutes(router: Router, protect: Protect): void {
  router.post('/prospects', protect(createProspect));
  router.patch('/prospects/:id', protect(updateProspect));
  router.delete('/prospects/:id', protect(deleteProspect));
}
