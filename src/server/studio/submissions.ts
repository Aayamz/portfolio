// Work submissions from agents: accept (optionally turning a `task`
// submission into a real task) or dismiss. Owner-only.

import { randomUUID } from 'node:crypto';
import { isDateString } from '../../lib/studio/dates';
import { logActivity } from '../activity';
import { HttpError, jsonResponse } from '../http';
import { mapSubmission } from '../mappers';
import type { Router } from '../router';
import {
  assertOk,
  parseBody,
  requireRow,
  type Protect,
  type StudioContext,
} from './context';
import { ensureUuidOr404, submissionResolveSchema, UUID_RE } from './schemas';

function clip(text: string, max = 80): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

function payloadOf(row: { payload?: unknown }): Record<string, unknown> {
  return row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
    ? (row.payload as Record<string, unknown>)
    : {};
}

export async function actOnSubmission(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  const input = await parseBody(ctx.request, submissionResolveSchema);
  const existing = await requireRow(ctx.admin, 'work_submissions', id, 'submission');
  if (existing.status !== 'pending') {
    throw new HttpError(409, 'already_resolved', `This submission was already ${existing.status}.`);
  }

  const now = new Date().toISOString();
  const note = input.note?.trim() ?? '';
  const patch: Record<string, unknown> = { resolved_at: now, resolution_note: note };

  if (input.action === 'dismiss') {
    patch.status = 'dismissed';
    const { data, error } = await ctx.admin
      .from('work_submissions')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();
    assertOk({ error }, 'dismiss submission');
    await logActivity(ctx.admin, {
      actor: ctx.owner.login,
      type: 'submission.dismissed',
      entity_type: 'submission',
      entity_id: id,
      summary: `Dismissed ${data.kind} “${clip(data.title)}”`,
    });
    return jsonResponse(mapSubmission(data));
  }

  // Accept
  patch.status = 'accepted';

  if (existing.kind === 'task') {
    const payload = payloadOf(existing);
    const dueDate = input.due_date ?? (isDateString(payload.due_date) ? payload.due_date : null);
    const priority = ['low', 'medium', 'high'].includes(String(payload.priority))
      ? String(payload.priority)
      : 'medium';

    let planId: string | null = null;
    if (typeof payload.plan_id === 'string' && UUID_RE.test(payload.plan_id)) {
      const { data: plan } = await ctx.admin.from('plans').select('id').eq('id', payload.plan_id).maybeSingle();
      if (plan) planId = payload.plan_id;
    }

    const taskId = randomUUID();
    const task = {
      id: taskId,
      title: String(existing.title).slice(0, 300),
      notes: String(existing.body ?? '').slice(0, 5000),
      due_date: dueDate,
      priority,
      plan_id: planId,
      source: 'agent',
    };
    const { error: taskError } = await ctx.admin.from('tasks').insert(task);
    assertOk({ error: taskError }, 'create task from submission');
    patch.task_id = taskId;
  }

  const { data, error } = await ctx.admin
    .from('work_submissions')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  assertOk({ error }, 'accept submission');

  await logActivity(ctx.admin, {
    actor: ctx.owner.login,
    type: 'submission.accepted',
    entity_type: 'submission',
    entity_id: id,
    summary: `Accepted ${data.kind} “${clip(data.title)}”${patch.task_id ? ' · added to tasks' : ''}`,
  });

  return jsonResponse(mapSubmission(data));
}

export async function deleteSubmission(ctx: StudioContext) {
  const id = ensureUuidOr404(ctx.params.id);
  await requireRow(ctx.admin, 'work_submissions', id, 'submission');
  const { error } = await ctx.admin.from('work_submissions').delete().eq('id', id);
  assertOk({ error }, 'delete submission');
  return jsonResponse({ ok: true, id });
}

export function registerSubmissionRoutes(router: Router, protect: Protect): void {
  router.post('/submissions/:id/action', protect(actOnSubmission));
  router.delete('/submissions/:id', protect(deleteSubmission));
}
