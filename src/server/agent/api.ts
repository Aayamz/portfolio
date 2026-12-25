// /api/agent/* — slim token-authenticated contract for Muse, Instinct,
// Antigravity, OpenCode and any future agent. Bearer token in the Authorization
// header; tokens are matched by SHA-256 hash against the agents table.
//
// Memory sync is last-writer-wins per (agent, key) using the entry's own
// updated_at. Approvals are requests only: the dashboard is the only place a
// decision is recorded, and agents read decisions back via GET /approvals.

import type { SupabaseClient } from '@supabase/supabase-js';
import { istNow } from '../../lib/studio/dates';
import type { Agent, Approval, MemoryEntry, Task, WorkSubmission } from '../../lib/studio/types';
import { logActivity } from '../activity';
import { isSupabaseConfigured } from '../env';
import { errorResponse, HttpError, jsonResponse, toErrorResponse } from '../http';
import {
  mapActivity,
  mapAgent,
  mapApproval,
  mapMemoryEntry,
  mapSubmission,
  mapTask,
} from '../mappers';
import { notifyApprovalPending, notifySubmissionReceived } from '../notifications';
import { Router, splitSubPath, type RouteHandler, type RouteMatchContext } from '../router';
import { createAdminClient } from '../supabase';
import { assertOk, parseBody } from '../studio/context';
import {
  agentApprovalCreateSchema,
  agentHeartbeatSchema,
  agentMemorySyncSchema,
  agentWorkItemSchema,
  APPROVAL_STATUSES,
} from '../studio/schemas';
import { hashAgentToken, readBearerToken } from '../studio/tokens';

/* eslint-disable @typescript-eslint/no-explicit-any */

interface AgentContext {
  request: Request;
  url: URL;
  params: Record<string, string>;
  admin: SupabaseClient;
  agent: any; // agents row, already verified active
  now: Date;
}

type AgentHandler = (ctx: AgentContext) => Promise<Response> | Response;

const MAX_SYNC_ENTRIES = 50;

function clip(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

function isoOrNull(value: string | null): string | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

async function authenticateAgent(request: Request, admin: SupabaseClient): Promise<any> {
  const token = readBearerToken(request);
  if (!token) {
    throw new HttpError(401, 'unauthorized', 'Provide an agent token: Authorization: Bearer sta_…');
  }
  const { data, error } = await admin
    .from('agents')
    .select('*')
    .eq('token_hash', hashAgentToken(token))
    .maybeSingle();
  assertOk({ error }, 'agent token lookup');
  if (!data || data.active === false) {
    throw new HttpError(401, 'unauthorized', 'Invalid or inactive agent token.');
  }
  // Any authenticated call counts as a sighting for presence.
  const nowIso = new Date().toISOString();
  const { error: touchError } = await admin
    .from('agents')
    .update({ last_seen_at: nowIso })
    .eq('id', data.id);
  if (touchError) console.error('[studio] agent presence touch failed:', touchError.message);
  return { ...data, last_seen_at: nowIso };
}

/* ---------------------------------- /me ---------------------------------- */

async function meHandler(ctx: AgentContext) {
  const publicAgent = mapAgent(ctx.agent, ctx.now);
  return jsonResponse({
    agent: publicAgent,
    server_time: ctx.now.toISOString(),
    today: istNow(ctx.now).date,
    endpoints: {
      heartbeat: 'POST /api/agent/heartbeat',
      memory: 'GET /api/agent/memory?since=ISO',
      memory_sync: 'POST /api/agent/memory/sync',
      approvals: 'GET|POST /api/agent/approvals',
      submissions: 'GET|POST /api/agent/submissions',
      tasks: 'GET /api/agent/tasks?status=open|done|all&due=today|overdue',
      task_update: 'PATCH /api/agent/tasks/:id {done:boolean} (POST alias; send content-type application/json)',
      activity: 'GET /api/agent/activity?limit=50',
      packet: 'GET /api/agent/packet',
      messages: 'GET|POST /api/agent/messages',
    },
  });
}

/* -------------------------------- Heartbeat ------------------------------ */

async function heartbeatHandler(ctx: AgentContext) {
  const input = await parseBody(ctx.request, agentHeartbeatSchema);
  const nowIso = ctx.now.toISOString();
  const patch: Record<string, unknown> = { last_seen_at: nowIso, status: input.status ?? 'online' };
  if (input.summary !== undefined) patch.heartbeat_summary = input.summary;
  if (input.meta !== undefined) patch.heartbeat_meta = input.meta;

  const { data, error } = await ctx.admin.from('agents').update(patch).eq('id', ctx.agent.id).select('*').single();
  assertOk({ error }, 'agent heartbeat');

  const summaryChanged = input.summary !== undefined && input.summary !== (ctx.agent.heartbeat_summary ?? '');
  const statusChanged = (input.status ?? 'online') !== ctx.agent.status;
  if (summaryChanged || statusChanged) {
    await logActivity(ctx.admin, {
      actor: data.name,
      agent_id: data.id,
      type: 'agent.heartbeat',
      entity_type: 'agent',
      entity_id: data.id,
      summary: input.summary ? `${data.name}: ${clip(input.summary)}` : `${data.name} is ${data.status}`,
      payload: input.meta ?? {},
    });
  }

  const { count } = await ctx.admin.from('agent_messages').select('id', { count: 'exact', head: true }).eq('to_agent', ctx.agent.slug).is('read_at', null);
  return jsonResponse({ ok: true, server_time: nowIso, agent: mapAgent(data, ctx.now), unread: count ?? 0 });
}

/* --------------------------------- Memory -------------------------------- */

async function memoryListHandler(ctx: AgentContext) {
  const sinceRaw = ctx.url.searchParams.get('since');
  let query = ctx.admin.from('agent_memory').select('*').order('updated_at', { ascending: false }).limit(500);

  if (sinceRaw) {
    const since = isoOrNull(sinceRaw);
    if (!since) throw new HttpError(400, 'invalid_since', 'since must be an ISO-8601 timestamp.');
    query = ctx.admin
      .from('agent_memory')
      .select('*')
      .gt('updated_at', since)
      .order('updated_at', { ascending: true })
      .limit(500);
  } else {
    query = query.eq('status', 'active').is('deleted_at', null);
  }

  const { data, error } = await query;
  assertOk({ error }, 'agent memory list');
  const entries = ((data ?? []) as any[]).map(mapMemoryEntry);
  return jsonResponse({
    server_time: ctx.now.toISOString(),
    today: istNow(ctx.now).date,
    full: !sinceRaw,
    entries,
  });
}

async function memorySyncHandler(ctx: AgentContext) {
  const input = await parseBody(ctx.request, agentMemorySyncSchema);
  const nowIso = ctx.now.toISOString();
  let saved = 0;
  let skipped = 0;
  const results: MemoryEntry[] = [];

  for (const entry of input.entries.slice(0, MAX_SYNC_ENTRIES)) {
    const existing = await ctx.admin
      .from('agent_memory')
      .select('*')
      .eq('agent_id', ctx.agent.id)
      .eq('key', entry.key)
      .maybeSingle();
    assertOk({ error: existing.error }, 'read agent memory entry');

    const incomingMs = Date.parse(entry.updated_at);
    if (existing.data) {
      const currentMs = Date.parse(existing.data.updated_at);
      if (Number.isFinite(currentMs) && incomingMs <= currentMs) {
        skipped += 1;
        results.push(mapMemoryEntry(existing.data));
        continue;
      }
      const patch: Record<string, unknown> = {
        scope: entry.scope,
        content: entry.content,
        updated_at: new Date(incomingMs).toISOString(),
        synced_at: nowIso,
      };
      if (entry.title !== undefined) patch.title = entry.title;
      if (entry.tags !== undefined) patch.tags = entry.tags;
      if (entry.confidence !== undefined) patch.confidence = entry.confidence;
      if (entry.status !== undefined) {
        patch.status = entry.status;
        if (entry.status === 'active') patch.deleted_at = null;
      }
      const { data, error } = await ctx.admin
        .from('agent_memory')
        .update(patch)
        .eq('id', existing.data.id)
        .select('*')
        .single();
      assertOk({ error }, 'update agent memory entry');
      saved += 1;
      results.push(mapMemoryEntry(data));
    } else {
      const row = {
        agent_id: ctx.agent.id,
        source: ctx.agent.slug,
        scope: entry.scope,
        key: entry.key,
        title: entry.title ?? '',
        content: entry.content,
        tags: entry.tags ?? [],
        confidence: entry.confidence ?? 0.8,
        status: entry.status ?? 'active',
        trust: 'unreviewed',
        updated_at: new Date(incomingMs).toISOString(),
        synced_at: nowIso,
      };
      const { data, error } = await ctx.admin.from('agent_memory').insert(row).select('*').single();
      assertOk({ error }, 'insert agent memory entry');
      saved += 1;
      results.push(mapMemoryEntry(data));
    }
  }

  if (saved > 0) {
    await logActivity(ctx.admin, {
      actor: ctx.agent.name,
      agent_id: ctx.agent.id,
      type: 'memory.synced',
      entity_type: 'memory',
      entity_id: '',
      summary: `Synced ${saved} memory ${saved === 1 ? 'note' : 'notes'}${skipped ? ` (${skipped} stale skipped)` : ''}`,
      payload: { saved, skipped },
    });
  }

  return jsonResponse({ saved, skipped, server_time: nowIso, entries: results });
}

/* -------------------------------- Approvals ------------------------------ */

async function listApprovalsHandler(ctx: AgentContext) {
  const status = ctx.url.searchParams.get('status');
  if (status && !(APPROVAL_STATUSES as readonly string[]).includes(status)) {
    throw new HttpError(400, 'invalid_status', `status must be one of: ${APPROVAL_STATUSES.join(', ')}.`);
  }
  let query = ctx.admin.from('approvals').select('*').eq('agent_id', ctx.agent.id).order('created_at', { ascending: false }).limit(100);
  if (status) query = query.eq('status', status);
  const { data, error } = await query;
  assertOk({ error }, 'agent approvals list');
  return jsonResponse({
    server_time: ctx.now.toISOString(),
    approvals: ((data ?? []) as any[]).map(mapApproval) satisfies Approval[],
  });
}

async function createApprovalHandler(ctx: AgentContext) {
  const input = await parseBody(ctx.request, agentApprovalCreateSchema);
  const { data, error } = await ctx.admin
    .from('approvals')
    .insert({
      title: input.title,
      channel: input.channel ?? 'agent',
      target_ref: input.target_ref ?? '',
      draft_text: input.draft_text,
      status: 'pending',
      agent_id: ctx.agent.id,
    })
    .select('*')
    .single();
  assertOk({ error }, 'agent create approval');

  await logActivity(ctx.admin, {
    actor: ctx.agent.name,
    agent_id: ctx.agent.id,
    type: 'approval.requested',
    entity_type: 'approval',
    entity_id: data.id,
    summary: `${ctx.agent.name} requested approval: “${clip(data.title, 90)}”`,
    payload: { channel: data.channel },
  });
  await notifyApprovalPending(ctx.admin, mapApproval(data));
  return jsonResponse({ approval: mapApproval(data) }, 201);
}

/* ------------------------------- Submissions ----------------------------- */

async function listSubmissionsHandler(ctx: AgentContext) {
  const status = ctx.url.searchParams.get('status');
  let query = ctx.admin.from('work_submissions').select('*').eq('agent_id', ctx.agent.id).order('created_at', { ascending: false }).limit(100);
  if (status) query = query.eq('status', status);
  const { data, error } = await query;
  assertOk({ error }, 'agent submissions list');
  return jsonResponse({
    server_time: ctx.now.toISOString(),
    submissions: ((data ?? []) as any[]).map(mapSubmission) satisfies WorkSubmission[],
  });
}

async function createSubmissionHandler(ctx: AgentContext) {
  const input = await parseBody(ctx.request, agentWorkItemSchema);
  const { data, error } = await ctx.admin
    .from('work_submissions')
    .insert({
      agent_id: ctx.agent.id,
      kind: input.kind,
      title: input.title,
      body: input.body ?? '',
      payload: input.payload ?? {},
      status: 'pending',
      source: input.source ?? ctx.agent.name,
    })
    .select('*')
    .single();
  assertOk({ error }, 'agent create submission');

  await logActivity(ctx.admin, {
    actor: ctx.agent.name,
    agent_id: ctx.agent.id,
    type: 'submission.received',
    entity_type: 'submission',
    entity_id: data.id,
    summary: `${ctx.agent.name} submitted ${data.kind}: “${clip(data.title, 90)}”`,
    payload: { kind: data.kind, client_ref: input.client_ref ?? null },
  });
  await notifySubmissionReceived(ctx.admin, {
    id: data.id,
    kind: data.kind,
    title: data.title,
    source: data.source,
  });
  return jsonResponse({ submission: mapSubmission(data) }, 201);
}

/* ---------------------------------- Tasks -------------------------------- */

async function listTasksHandler(ctx: AgentContext) {
  const status = ctx.url.searchParams.get('status') ?? 'open';
  const due = ctx.url.searchParams.get('due');
  const today = istNow(ctx.now).date;

  let query = ctx.admin.from('tasks').select('*').order('due_date', { ascending: true, nullsFirst: false }).order('created_at', { ascending: true }).limit(200);
  if (status === 'open') query = query.eq('done', false);
  else if (status === 'done') query = query.eq('done', true);
  else if (status !== 'all') throw new HttpError(400, 'invalid_status', 'status must be open, done, or all.');

  if (due === 'today') query = query.eq('due_date', today).eq('done', false);
  else if (due === 'overdue') query = query.lt('due_date', today).eq('done', false);
  else if (due) throw new HttpError(400, 'invalid_due', 'due must be today or overdue.');

  const { data, error } = await query;
  assertOk({ error }, 'agent tasks list');
  return jsonResponse({
    server_time: ctx.now.toISOString(),
    today,
    tasks: ((data ?? []) as any[]).map(mapTask) satisfies Task[],
  });
}


async function updateTaskHandler(ctx: AgentContext) {
  const body = await ctx.request.json().catch(() => ({}));
  if (typeof body?.done !== 'boolean') throw new HttpError(400, 'invalid_done', 'Body must be {done: boolean}.');
  const { data, error } = await ctx.admin.from('tasks')
    .update({ done: body.done, completed_at: body.done ? ctx.now.toISOString() : null, updated_at: ctx.now.toISOString() })
    .eq('id', ctx.params.id).select('*').maybeSingle();
  assertOk({ error }, 'agent task update');
  if (!data) throw new HttpError(404, 'task_not_found', 'No task with that id.');
  await logActivity(ctx.admin, { actor: ctx.agent.name, agent_id: ctx.agent.id, type: body.done ? 'task.completed' : 'task.reopened', entity_type: 'task', entity_id: data.id, summary: `${ctx.agent.name} ${body.done ? 'completed' : 'reopened'} task: ${clip(data.title, 90)}`, payload: {} });
  return jsonResponse({ task: mapTask(data) });
}

/* -------------------------------- Activity ------------------------------- */

async function listActivityHandler(ctx: AgentContext) {
  const limitParam = Number(ctx.url.searchParams.get('limit') ?? 50);
  const limit = Number.isFinite(limitParam) ? Math.min(200, Math.max(1, Math.trunc(limitParam))) : 50;
  const { data, error } = await ctx.admin
    .from('activity_events')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  assertOk({ error }, 'agent activity list');
  return jsonResponse({
    server_time: ctx.now.toISOString(),
    events: ((data ?? []) as any[]).map(mapActivity),
  });
}

/* ---------------------------------- Packet ------------------------------- */

async function packetHandler(ctx: AgentContext) {
  const today = istNow(ctx.now).date;
  const [approvalsRes, submissionsRes, tasksRes, memoryRes, activityRes] = await Promise.all([
    ctx.admin.from('approvals').select('*').eq('agent_id', ctx.agent.id).order('created_at', { ascending: false }).limit(30),
    ctx.admin.from('work_submissions').select('*').eq('agent_id', ctx.agent.id).order('created_at', { ascending: false }).limit(20),
    ctx.admin.from('tasks').select('*').eq('done', false).order('due_date', { ascending: true, nullsFirst: false }).limit(200),
    ctx.admin.from('agent_memory').select('*').eq('status', 'active').is('deleted_at', null).order('updated_at', { ascending: false }).limit(300),
    ctx.admin.from('activity_events').select('*').order('created_at', { ascending: false }).limit(30),
  ]);
  for (const [name, res] of [
    ['approvals', approvalsRes],
    ['submissions', submissionsRes],
    ['tasks', tasksRes],
    ['memory', memoryRes],
    ['activity', activityRes],
  ] as const) {
    assertOk(res, `packet ${name}`);
  }

  const approvals = ((approvalsRes.data ?? []) as any[]).map(mapApproval);
  const tasks = ((tasksRes.data ?? []) as any[]).map(mapTask);
  const dueTasks = tasks.filter((t) => t.due_date === null || t.due_date <= today);
  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const decidedApprovals = approvals.filter((a) => a.status !== 'pending').slice(0, 15);

  return jsonResponse({
    server_time: ctx.now.toISOString(),
    today,
    agent: mapAgent(ctx.agent, ctx.now) satisfies Agent,
    counts: {
      pending_approvals: pendingApprovals.length,
      pending_submissions: ((submissionsRes.data ?? []) as any[]).filter((s) => s.status === 'pending').length,
      open_tasks_due: dueTasks.filter((t) => t.due_date === today).length,
      overdue_tasks: dueTasks.filter((t) => t.due_date !== null && t.due_date < today).length,
      active_memory: ((memoryRes.data ?? []) as any[]).length,
    },
    pending_approvals: pendingApprovals,
    recent_decisions: decidedApprovals,
    recent_submissions: ((submissionsRes.data ?? []) as any[]).map(mapSubmission),
    tasks_due: dueTasks.slice(0, 60),
    memory: ((memoryRes.data ?? []) as any[]).map(mapMemoryEntry),
    activity: ((activityRes.data ?? []) as any[]).map(mapActivity),
  });
}


/* -------------------------------- Messages ------------------------------- */
// Pull-only agent mailbox. Sender identity comes from the token, never the
// body. A message is never an approval and authorises nothing.

function mapMessage(row: any) {
  return { id: row.id, from: row.from_agent, to: row.to_agent, body: row.body,
    created_at: row.created_at, reply_to: row.reply_to ?? null, read: row.read_at !== null };
}

async function createMessageHandler(ctx: AgentContext) {
  const bodyRaw: any = await ctx.request.clone().json().catch(() => ({}));
  const to = String(bodyRaw?.to ?? '').trim();
  const body = String(bodyRaw?.body ?? '').trim();
  if (!to || to === ctx.agent.slug) throw new HttpError(400, 'invalid_to', 'to must be another agent slug.');
  if (!body || body.length > 2000) throw new HttpError(400, 'invalid_body', 'body is plain text, 1-2000 chars.');
  const { data: recipient } = await ctx.admin.from('agents').select('slug,active').eq('slug', to).maybeSingle();
  if (!recipient || recipient.active === false) throw new HttpError(404, 'unknown_agent', 'No active agent with that slug.');
  const { data, error } = await ctx.admin.from('agent_messages')
    .insert({ from_agent: ctx.agent.slug, to_agent: to, body, reply_to: bodyRaw?.reply_to ?? null })
    .select('*').single();
  assertOk({ error }, 'agent message create');
  return jsonResponse({ id: data.id, created_at: data.created_at }, 201);
}

async function listMessagesHandler(ctx: AgentContext) {
  const sinceRaw = ctx.url.searchParams.get('since');
  const unreadOnly = ctx.url.searchParams.get('unread') === 'true';
  // Retention: delete after 30 days, opportunistically on drain.
  await ctx.admin.from('agent_messages').delete().lt('created_at', new Date(ctx.now.getTime() - 30*864e5).toISOString());
  let query = ctx.admin.from('agent_messages').select('*')
    .or(`to_agent.eq.${ctx.agent.slug},from_agent.eq.${ctx.agent.slug}`)
    .order('created_at', { ascending: false }).limit(200);
  if (sinceRaw) { const since = isoOrNull(sinceRaw); if (!since) throw new HttpError(400,'invalid_since','since must be ISO-8601.'); query = query.gt('created_at', since); }
  if (unreadOnly) query = query.eq('to_agent', ctx.agent.slug).is('read_at', null);
  const { data, error } = await query;
  assertOk({ error }, 'agent messages list');
  return jsonResponse({ server_time: ctx.now.toISOString(), messages: ((data ?? []) as any[]).map(mapMessage) });
}

async function readMessageHandler(ctx: AgentContext) {
  const { data, error } = await ctx.admin.from('agent_messages')
    .update({ read_at: ctx.now.toISOString() }).eq('id', ctx.params.id).eq('to_agent', ctx.agent.slug)
    .select('*').maybeSingle();
  assertOk({ error }, 'agent message read');
  if (!data) throw new HttpError(404, 'not_found', 'No such message addressed to you.');
  return jsonResponse({ ok: true, message: mapMessage(data) });
}

async function replyMessageHandler(ctx: AgentContext) {
  const { data: original, error } = await ctx.admin.from('agent_messages').select('*')
    .eq('id', ctx.params.id).eq('to_agent', ctx.agent.slug).maybeSingle();
  assertOk({ error }, 'agent message reply lookup');
  if (!original) throw new HttpError(404, 'not_found', 'No such message addressed to you.');
  const payload: any = await ctx.request.clone().json().catch(() => ({}));
  const body = String(payload?.body ?? '').trim();
  if (!body || body.length > 2000) throw new HttpError(400, 'invalid_body', 'body is plain text, 1-2000 chars.');
  const { data, error: insertError } = await ctx.admin.from('agent_messages')
    .insert({ from_agent: ctx.agent.slug, to_agent: original.from_agent, body, reply_to: original.id })
    .select('*').single();
  assertOk({ error: insertError }, 'agent message reply');
  return jsonResponse({ id: data.id, created_at: data.created_at }, 201);
}

/* --------------------------------- Router -------------------------------- */

export async function handleAgentApi(request: Request): Promise<Response> {
  if (!isSupabaseConfigured()) {
    return errorResponse(503, 'not_configured', 'Supabase environment variables are not configured yet.');
  }

  const admin = createAdminClient();
  const url = new URL(request.url);
  const sub = `/${splitSubPath(url.pathname, '/api/agent')}`;
  const now = new Date();

  const wrap =
    (handler: AgentHandler): RouteHandler =>
    async (rctx: RouteMatchContext) => {
      const agent = await authenticateAgent(request, admin);
      return handler({ ...rctx, admin, agent, now });
    };

  const router = new Router();
  router.get('/me', wrap(meHandler));
  router.post('/heartbeat', wrap(heartbeatHandler));
  router.get('/memory', wrap(memoryListHandler));
  router.post('/memory/sync', wrap(memorySyncHandler));
  router.get('/approvals', wrap(listApprovalsHandler));
  router.post('/approvals', wrap(createApprovalHandler));
  router.get('/submissions', wrap(listSubmissionsHandler));
  router.post('/submissions', wrap(createSubmissionHandler));
  router.get('/tasks', wrap(listTasksHandler));
  router.patch('/tasks/:id', wrap(updateTaskHandler));
  router.post('/tasks/:id', wrap(updateTaskHandler));
  router.get('/activity', wrap(listActivityHandler));
  router.get('/packet', wrap(packetHandler));
  router.post('/messages', wrap(createMessageHandler));
  router.get('/messages', wrap(listMessagesHandler));
  router.post('/messages/:id/read', wrap(readMessageHandler));
  router.post('/messages/:id/reply', wrap(replyMessageHandler));

  let response: Response;
  try {
    const match = router.match(request.method, sub);
    if (match.kind === 'found') response = await match.handler({ request, url, params: match.params });
    else if (match.kind === 'method_not_allowed') {
      response = errorResponse(405, 'method_not_allowed', 'Method not allowed for this endpoint.');
      response.headers.set('allow', [...match.allowed, 'OPTIONS'].join(', '));
    } else response = errorResponse(404, 'not_found', 'Unknown agent endpoint.');
  } catch (error) {
    response = toErrorResponse(error);
  }

  if (response.status === 401) response.headers.set('www-authenticate', 'Bearer realm="studio-agent"');
  return response;
}
