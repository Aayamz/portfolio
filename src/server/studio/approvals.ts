// Approvals: dashboard is the only place a decision can be made. Agents can
// create pending approvals through /api/agent/approvals; owners can also write
// and edit approvals directly here.

import { logActivity } from '../activity';
import { HttpError, jsonResponse } from '../http';
import { mapApproval } from '../mappers';
import { markApprovalHandled } from '../notifications';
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
  approvalActionSchema,
  approvalCreateSchema,
  approvalUpdateSchema,
  ensureUuidOr404,
} from './schemas';
import type { ApprovalStatus } from '../../lib/studio/types';

function clip(text: string, max = 80): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

interface Transition {
  from: ApprovalStatus[];
  to: ApprovalStatus;
}

export const APPROVAL_TRANSITIONS: Record<'approve' | 'reject' | 'sent' | 'reopen', Transition> = {
  approve: { from: ['pending', 'rejected'], to: 'approved' },
  reject: { from: ['pending', 'approved'], to: 'rejected' },
  sent: { from: ['approved'], to: 'sent' },
  reopen: { from: ['approved', 'rejected', 'sent'], to: 'pending' },
};

export async function createApproval(ctx: StudioContext) {
  const input = await parseBody(ctx.request, approvalCreateSchema);
  const { data, error } = await ctx.admin
    .from('approvals')
    .insert({
      title: input.title,
      channel: input.channel,
      target_ref: input.target_ref ?? '',
      draft_text: input.draft_text,
      agent_id: input.agent_id ?? null,
      status: 'pending',
    })
    .select('*')
    .single();
  assertOk({ error }, 'create approval');
  // Written from the dashboard: record its key so the sweep doesn't push it to
  // the person who just created it.
  await markApprovalHandled(ctx.admin, data.id);
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'approval.created',
    entity_type: 'approval',
    entity_id: data.id,
    summary: `Drafted approval “${clip(input.title)}”`,
  });
  return jsonResponse(mapApproval(data), 201);
}

export async function updateApproval(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, approvalUpdateSchema);
  const existing = await requireRow(ctx.admin, 'approvals', id, 'approval');
  if (existing.status !== 'pending') {
    throw new HttpError(409, 'not_editable', 'Only pending approvals can be edited. Reopen it first.');
  }
  const patch: Record<string, unknown> = {};
  for (const field of ['title', 'channel', 'target_ref', 'draft_text', 'decision_note'] as const) {
    if (hasKey(input, field)) patch[field] = input[field];
  }
  if (Object.keys(patch).length === 0) return jsonResponse(mapApproval(existing));
  const { data, error } = await ctx.admin.from('approvals').update(patch).eq('id', id).select('*').single();
  assertOk({ error }, 'update approval');
  return jsonResponse(mapApproval(data));
}

export async function actOnApproval(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, approvalActionSchema);
  const existing = await requireRow(ctx.admin, 'approvals', id, 'approval');
  const transition = APPROVAL_TRANSITIONS[input.action];
  const from = existing.status as ApprovalStatus;
  if (!transition.from.includes(from)) {
    throw new HttpError(409, 'invalid_transition', `Cannot ${input.action} an approval that is ${from}.`);
  }

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status: transition.to };
  const note = input.note?.trim();

  if (input.action === 'approve') {
    patch.decided_at = now;
    patch.sent_at = null;
    patch.decision_note = note ?? '';
  } else if (input.action === 'reject') {
    patch.decided_at = now;
    patch.sent_at = null;
    patch.decision_note = note ?? '';
  } else if (input.action === 'sent') {
    patch.sent_at = now;
    patch.decided_at = existing.decided_at ?? now;
    if (note) patch.decision_note = note;
  } else if (input.action === 'reopen') {
    patch.decided_at = null;
    patch.sent_at = null;
    patch.decision_note = note ?? '';
  }

  const { data, error } = await ctx.admin.from('approvals').update(patch).eq('id', id).select('*').single();
  assertOk({ error }, 'update approval status');

  const verb =
    input.action === 'approve'
      ? 'Approved'
      : input.action === 'reject'
        ? 'Rejected'
        : input.action === 'sent'
          ? 'Marked sent'
          : 'Reopened';
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: `approval.${input.action}`,
    entity_type: 'approval',
    entity_id: id,
    summary: `${verb} “${clip(data.title)}”${note ? ` — ${clip(note, 100)}` : ''}`,
    payload: { from, to: transition.to, note: note ?? '' },
  });

  return jsonResponse(mapApproval(data));
}

export async function deleteApproval(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const existing = await requireRow(ctx.admin, 'approvals', id, 'approval');
  const { error } = await ctx.admin.from('approvals').delete().eq('id', id);
  assertOk({ error }, 'delete approval');
  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'approval.deleted',
    entity_type: 'approval',
    entity_id: id,
    summary: `Deleted approval “${clip(existing.title)}”`,
  });
  return jsonResponse({ ok: true, id });
}

export function registerApprovalRoutes(router: Router, protect: Protect): void {
  router.post('/approvals', protect(createApproval));
  router.patch('/approvals/:id', protect(updateApproval));
  router.post('/approvals/:id/action', protect(actOnApproval));
  router.delete('/approvals/:id', protect(deleteApproval));
}
