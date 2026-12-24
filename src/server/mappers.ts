// Convert database rows into the shared studio types (normalizes times,
// numerics, bigint cursors, and computed agent presence).

import type {
  ActivityEvent,
  Agent,
  AgentPresence,
  Approval,
  Goal,
  MemoryEntry,
  Milestone,
  MoneyTarget,
  Plan,
  PlanStep,
  Prospect,
  Task,
  WorkSubmission,
} from '../lib/studio/types';

/* eslint-disable @typescript-eslint/no-explicit-any */

const text = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : value === null || value === undefined ? fallback : String(value);

const nullableText = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

const hhmm = (value: unknown): string | null => {
  const s = nullableText(value);
  return s ? s.slice(0, 5) : null;
};

const num = (value: unknown, fallback = 0): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
};

export function mapTask(row: any): Task {
  return {
    id: text(row.id),
    title: text(row.title),
    notes: text(row.notes),
    done: Boolean(row.done),
    completed_at: nullableText(row.completed_at),
    due_date: nullableText(row.due_date),
    start_time: hhmm(row.start_time),
    end_time: hhmm(row.end_time),
    recurrence: (row.recurrence ?? 'none') as Task['recurrence'],
    recurrence_interval: Math.max(1, Math.trunc(num(row.recurrence_interval, 1))),
    recurrence_series_id: nullableText(row.recurrence_series_id),
    plan_id: nullableText(row.plan_id),
    priority: (row.priority ?? 'medium') as Task['priority'],
    source: text(row.source, 'manual'),
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
  };
}

export function mapPlanStep(row: any): PlanStep {
  return {
    id: text(row.id),
    plan_id: text(row.plan_id),
    title: text(row.title),
    done: Boolean(row.done),
    position: num(row.position),
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
  };
}

export function mapPlan(row: any, steps: PlanStep[] = []): Plan {
  return {
    id: text(row.id),
    name: text(row.name),
    description: text(row.description),
    status: (row.status ?? 'active') as Plan['status'],
    target_date: nullableText(row.target_date),
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
    steps,
  };
}

export function mapMilestone(row: any): Milestone {
  return {
    id: text(row.id),
    goal_id: text(row.goal_id),
    title: text(row.title),
    due_date: nullableText(row.due_date),
    done: Boolean(row.done),
    done_at: nullableText(row.done_at),
    position: num(row.position),
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
  };
}

export function mapGoal(row: any, milestones: Milestone[] = []): Goal {
  return {
    id: text(row.id),
    title: text(row.title),
    description: text(row.description),
    target_date: nullableText(row.target_date),
    status: (row.status ?? 'active') as Goal['status'],
    progress: Math.min(100, Math.max(0, Math.round(num(row.progress)))),
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
    milestones,
  };
}

export function mapMoneyTarget(row: any): MoneyTarget {
  return {
    id: text(row.id),
    name: text(row.name),
    target_amount: num(row.target_amount),
    collected_amount: num(row.collected_amount),
    deadline: nullableText(row.deadline),
    note: text(row.note),
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
  };
}

export function mapProspect(row: any): Prospect {
  return {
    id: text(row.id),
    name: text(row.name),
    segment: text(row.segment),
    score: num(row.score),
    stage: (row.stage ?? 'new') as Prospect['stage'],
    priority: (row.priority ?? 'B') as Prospect['priority'],
    offer: (row.offer ?? 'dashboard') as Prospect['offer'],
    notes: text(row.notes),
    next_follow_up: nullableText(row.next_follow_up),
    last_contacted_on: nullableText(row.last_contacted_on),
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
  };
}

export function mapApproval(row: any): Approval {
  return {
    id: text(row.id),
    title: text(row.title),
    channel: (row.channel ?? 'agent') as Approval['channel'],
    target_ref: text(row.target_ref),
    draft_text: text(row.draft_text),
    status: (row.status ?? 'pending') as Approval['status'],
    agent_id: nullableText(row.agent_id),
    decided_at: nullableText(row.decided_at),
    sent_at: nullableText(row.sent_at),
    decision_note: text(row.decision_note),
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
  };
}

export function mapSubmission(row: any): WorkSubmission {
  return {
    id: text(row.id),
    agent_id: nullableText(row.agent_id),
    kind: (row.kind ?? 'note') as WorkSubmission['kind'],
    title: text(row.title),
    body: text(row.body),
    payload: row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
      ? (row.payload as Record<string, unknown>)
      : {},
    status: (row.status ?? 'pending') as WorkSubmission['status'],
    source: text(row.source),
    approval_id: nullableText(row.approval_id),
    task_id: nullableText(row.task_id),
    memory_id: nullableText(row.memory_id),
    resolution_note: text(row.resolution_note),
    resolved_at: nullableText(row.resolved_at),
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
  };
}

export function mapMemoryEntry(row: any): MemoryEntry {
  return {
    id: text(row.id),
    agent_id: nullableText(row.agent_id),
    source: text(row.source, 'owner'),
    scope: (row.scope ?? 'global') as MemoryEntry['scope'],
    key: text(row.key),
    title: text(row.title),
    content: text(row.content),
    tags: Array.isArray(row.tags) ? row.tags.filter((t: unknown): t is string => typeof t === 'string') : [],
    confidence: num(row.confidence, 0.8),
    status: (row.status ?? 'active') as MemoryEntry['status'],
    trust: (row.trust ?? 'unreviewed') as MemoryEntry['trust'],
    superseded_by: nullableText(row.superseded_by),
    updated_at: text(row.updated_at),
    synced_at: text(row.synced_at),
    created_at: text(row.created_at),
    deleted_at: nullableText(row.deleted_at),
  };
}

export function presenceFor(lastSeenAt: string | null, now: Date): AgentPresence {
  if (!lastSeenAt) return 'never';
  const t = new Date(lastSeenAt).getTime();
  if (!Number.isFinite(t)) return 'never';
  const diff = now.getTime() - t;
  if (diff <= 5 * 60_000) return 'online';
  if (diff <= 60 * 60_000) return 'idle';
  return 'offline';
}

export function mapAgent(row: any, now: Date = new Date()): Agent {
  const lastSeenAt = nullableText(row.last_seen_at);
  const tokenPrefix = nullableText(row.token_prefix);
  return {
    id: text(row.id),
    slug: text(row.slug),
    name: text(row.name),
    role: text(row.role),
    description: text(row.description),
    active: row.active !== false,
    token_prefix: tokenPrefix,
    has_token: Boolean(row.token_hash) || tokenPrefix !== null,
    last_seen_at: lastSeenAt,
    status: (row.status ?? 'offline') as Agent['status'],
    heartbeat_summary: text(row.heartbeat_summary),
    heartbeat_meta: row.heartbeat_meta && typeof row.heartbeat_meta === 'object' ? (row.heartbeat_meta as Record<string, unknown>) : {},
    presence: presenceFor(lastSeenAt, now),
    created_at: text(row.created_at),
    updated_at: text(row.updated_at),
  };
}

export function mapActivity(row: any): ActivityEvent {
  return {
    id: text(row.id),
    agent_id: nullableText(row.agent_id),
    actor: text(row.actor, 'owner'),
    type: text(row.type),
    entity_type: text(row.entity_type),
    entity_id: text(row.entity_id),
    summary: text(row.summary),
    payload: row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload) ? (row.payload as Record<string, unknown>) : {},
    created_at: text(row.created_at),
  };
}
