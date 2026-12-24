// Agent roster management: create agents, rotate their bearer tokens (shown
// once), edit or deactivate them. Tokens are stored only as SHA-256 hashes.

import { logActivity } from '../activity';
import { HttpError, jsonResponse } from '../http';
import { mapAgent } from '../mappers';
import type { Router } from '../router';
import {
  assertOk,
  hasKey,
  parseBody,
  requireRow,
  type Protect,
  type StudioContext,
} from './context';
import { agentCreateSchema, agentUpdateSchema, ensureUuidOr404 } from './schemas';
import { generateAgentToken } from './tokens';

export function slugifyAgentName(name: string): string {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return base.length >= 2 ? base : 'agent';
}

async function uniqueSlug(ctx: StudioContext, base: string): Promise<string> {
  for (let n = 1; n <= 50; n++) {
    const candidate = n === 1 ? base : `${base.slice(0, 28)}-${n}`;
    const { data, error } = await ctx.admin.from('agents').select('id').eq('slug', candidate).maybeSingle();
    assertOk({ error }, 'check agent slug');
    if (!data) return candidate;
  }
  throw new HttpError(409, 'conflict', 'Could not find a free slug for that agent name.');
}

export async function createAgent(ctx: StudioContext) {
  const input = await parseBody(ctx.request, agentCreateSchema);
  let slug: string;
  if (input.slug) {
    const { data: taken, error } = await ctx.admin.from('agents').select('id').eq('slug', input.slug).maybeSingle();
    assertOk({ error }, 'check agent slug');
    if (taken) throw new HttpError(409, 'conflict', 'That agent slug is already in use.');
    slug = input.slug;
  } else {
    slug = await uniqueSlug(ctx, slugifyAgentName(input.name));
  }

  const { token, hash, prefix } = generateAgentToken();
  const { data, error } = await ctx.admin
    .from('agents')
    .insert({
      slug,
      name: input.name,
      role: input.role,
      description: input.description ?? '',
      token_hash: hash,
      token_prefix: prefix,
      status: 'offline',
    })
    .select('*')
    .single();
  assertOk({ error }, 'create agent');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'agent.created',
    entity_type: 'agent',
    entity_id: data.id,
    summary: `Added agent “${data.name}” and minted a token`,
  });
  return jsonResponse({ agent: mapAgent(data), token }, 201);
}

export async function updateAgent(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, agentUpdateSchema);
  const existing = await requireRow(ctx.admin, 'agents', id, 'agent');
  const patch: Record<string, unknown> = {};
  for (const field of ['name', 'role', 'description', 'active'] as const) {
    if (hasKey(input, field)) patch[field] = input[field];
  }
  if (Object.keys(patch).length === 0) return jsonResponse({ agent: mapAgent(existing) });
  const { data, error } = await ctx.admin.from('agents').update(patch).eq('id', id).select('*').single();
  assertOk({ error }, 'update agent');
  if (hasKey(input, 'active') && input.active !== existing.active) {
    await logActivity(ctx.admin, {
      actor: ctx.owner.login,
      type: input.active ? 'agent.enabled' : 'agent.disabled',
      entity_type: 'agent',
      entity_id: id,
      summary: `${input.active ? 'Enabled' : 'Paused'} agent “${data.name}”`,
    });
  }
  return jsonResponse({ agent: mapAgent(data) });
}

export async function rotateAgentToken(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const existing = await requireRow(ctx.admin, 'agents', id, 'agent');
  const { token, hash, prefix } = generateAgentToken();
  const { data, error } = await ctx.admin
    .from('agents')
    .update({ token_hash: hash, token_prefix: prefix })
    .eq('id', id)
    .select('*')
    .single();
  assertOk({ error }, 'rotate agent token');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'agent.token_rotated',
    entity_type: 'agent',
    entity_id: id,
    summary: `Rotated the token for “${existing.name}”`,
  });
  return jsonResponse({ agent: mapAgent(data), token });
}

export async function deleteAgent(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const existing = await requireRow(ctx.admin, 'agents', id, 'agent');
  const { error } = await ctx.admin.from('agents').delete().eq('id', id);
  assertOk({ error }, 'delete agent');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'agent.deleted',
    entity_type: 'agent',
    entity_id: id,
    summary: `Removed agent “${existing.name}”`,
  });
  return jsonResponse({ ok: true, id });
}

export function registerAgentRoutes(router: Router, protect: Protect): void {
  router.post('/agents', protect(createAgent));
  router.patch('/agents/:id', protect(updateAgent));
  router.post('/agents/:id/token', protect(rotateAgentToken));
  router.delete('/agents/:id', protect(deleteAgent));
}
