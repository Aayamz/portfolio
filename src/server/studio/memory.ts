// Owner-side memory management. Entries are never hard-deleted from the
// dashboard: deletes set deleted_at + archived so agents syncing with `since`
// receive the tombstone.

import { logActivity } from '../activity';
import { jsonResponse } from '../http';
import { mapMemoryEntry } from '../mappers';
import type { Router } from '../router';
import { assertOk, hasKey, parseBody, requireRow, type Protect, type StudioContext } from './context';
import { ensureUuidOr404, memoryCreateSchema, memoryUpdateSchema } from './schemas';

function clip(text: string, max = 70): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

export async function createMemory(ctx: StudioContext) {
  const input = await parseBody(ctx.request, memoryCreateSchema);
  const { data, error } = await ctx.admin
    .from('agent_memory')
    .insert({
      agent_id: null,
      source: 'owner',
      scope: input.scope,
      key: input.key,
      title: input.title ?? '',
      content: input.content,
      tags: input.tags ?? [],
      confidence: input.confidence ?? 0.9,
      status: input.status ?? 'active',
      trust: input.trust ?? 'verified',
    })
    .select('*')
    .single();
  assertOk({ error }, 'create memory');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'memory.created',
    entity_type: 'memory',
    entity_id: data.id,
    summary: `Saved memory “${clip(data.title || data.key)}”`,
  });
  return jsonResponse(mapMemoryEntry(data), 201);
}

export async function updateMemory(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, memoryUpdateSchema);
  const existing = await requireRow(ctx.admin, 'agent_memory', id, 'memory entry');
  const patch: Record<string, unknown> = {};
  for (const field of ['scope', 'key', 'title', 'content', 'tags', 'confidence', 'status', 'trust', 'superseded_by'] as const) {
    if (hasKey(input, field)) patch[field] = input[field];
  }
  if (input.status === 'active' && existing.deleted_at) patch.deleted_at = null;
  if (Object.keys(patch).length === 0) return jsonResponse(mapMemoryEntry(existing));
  const { data, error } = await ctx.admin.from('agent_memory').update(patch).eq('id', id).select('*').single();
  assertOk({ error }, 'update memory');
  if (hasKey(input, 'trust') && input.trust !== existing.trust) {
    await logActivity(ctx.admin, {
      actor: ctx.owner.login,
      type: 'memory.trust',
      entity_type: 'memory',
      entity_id: id,
      summary: `Marked memory “${clip(data.title || data.key)}” ${input.trust}`,
    });
  }
  return jsonResponse(mapMemoryEntry(data));
}

export async function deleteMemory(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const existing = await requireRow(ctx.admin, 'agent_memory', id, 'memory entry');
  const { data, error } = await ctx.admin
    .from('agent_memory')
    .update({ status: 'archived', deleted_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single();
  assertOk({ error }, 'archive memory');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'memory.archived',
    entity_type: 'memory',
    entity_id: id,
    summary: `Archived memory “${clip(existing.title || existing.key)}”`,
  });
  return jsonResponse(mapMemoryEntry(data));
}

export function registerMemoryRoutes(router: Router, protect: Protect): void {
  router.post('/memory', protect(createMemory));
  router.patch('/memory/:id', protect(updateMemory));
  router.delete('/memory/:id', protect(deleteMemory));
}
