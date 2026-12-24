// Zod input schemas for studio + agent endpoints. Every write validates here
// before touching Supabase.

import { z } from 'zod';
import { isDateString, isTimeString } from '../../lib/studio/dates';
import {
  APPROVAL_CHANNELS,
  MEMORY_SCOPES,
  OFFERS,
  PROSPECT_STAGES,
} from '../../lib/studio/types';
import { HttpError } from '../http';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MEMORY_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
export const AGENT_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,30}$/;

const dateSchema = z.string().refine(isDateString, { message: 'Date must be a real YYYY-MM-DD date.' });
const timeSchema = z.string().refine(isTimeString, { message: 'Time must be HH:MM (24-hour).' });
const uuidSchema = z.string().regex(UUID_RE, { message: 'Expected a UUID.' });
const nullableDate = dateSchema.nullable();
const nullableTime = timeSchema.nullable();
const nullableUuid = uuidSchema.nullable();

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected', 'sent'] as const;
export const MEMORY_STATUSES = ['active', 'superseded', 'archived'] as const;
export const MEMORY_TRUST_LEVELS = ['unreviewed', 'verified'] as const;

const recurrenceSchema = z.enum(['none', 'daily', 'weekly', 'every_n_days']);
const taskPrioritySchema = z.enum(['low', 'medium', 'high']);
const planStatusSchema = z.enum(['active', 'on_hold', 'done', 'archived']);
const goalStatusSchema = z.enum(['active', 'achieved', 'paused', 'dropped']);
const prospectStageSchema = z.enum(PROSPECT_STAGES as [string, ...string[]]);
const prospectPrioritySchema = z.enum(['A', 'B', 'C']);
const offerSchema = z.enum(OFFERS as [string, ...string[]]);
const channelSchema = z.enum(APPROVAL_CHANNELS as [string, ...string[]]);
const memoryScopeSchema = z.enum(MEMORY_SCOPES as [string, ...string[]]);
const memoryStatusSchema = z.enum(MEMORY_STATUSES);
const memoryTrustSchema = z.enum(MEMORY_TRUST_LEVELS);

const tagsSchema = z.array(z.string().trim().min(1).max(40)).max(20);

/* ---------------------------------- Tasks --------------------------------- */

export const taskCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    notes: z.string().max(5000).optional(),
    due_date: nullableDate.optional(),
    start_time: nullableTime.optional(),
    end_time: nullableTime.optional(),
    recurrence: recurrenceSchema.optional(),
    recurrence_interval: z.number().int().min(1).max(365).optional(),
    plan_id: nullableUuid.optional(),
    priority: taskPrioritySchema.optional(),
  })
  .strict();

export const taskUpdateSchema = taskCreateSchema
  .partial()
  .extend({ done: z.boolean().optional() })
  .strict();

/* ---------------------------------- Plans --------------------------------- */

export const planCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().max(5000).optional(),
    status: planStatusSchema.optional(),
    target_date: nullableDate.optional(),
  })
  .strict();

export const planUpdateSchema = planCreateSchema.partial().strict();

export const planStepCreateSchema = z.object({ title: z.string().trim().min(1).max(300) }).strict();
export const planStepUpdateSchema = z
  .object({ title: z.string().trim().min(1).max(300).optional(), done: z.boolean().optional() })
  .strict();

/* ---------------------------------- Goals --------------------------------- */

export const goalCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    description: z.string().max(5000).optional(),
    target_date: nullableDate.optional(),
    status: goalStatusSchema.optional(),
    progress: z.number().min(0).max(100).optional(),
  })
  .strict();

export const goalUpdateSchema = goalCreateSchema.partial().strict();

export const milestoneCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    due_date: nullableDate.optional(),
  })
  .strict();

export const milestoneUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    due_date: nullableDate.optional(),
    done: z.boolean().optional(),
  })
  .strict();

/* ---------------------------------- Money --------------------------------- */

export const moneyCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    target_amount: z.number().finite().min(0).max(1_000_000_000_000),
    collected_amount: z.number().finite().min(0).max(1_000_000_000_000),
    deadline: nullableDate.optional(),
    note: z.string().max(2000).optional(),
  })
  .strict();

export const moneyUpdateSchema = moneyCreateSchema.partial().strict();

/* -------------------------------- Prospects ------------------------------- */

export const prospectCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    segment: z.string().max(200).optional(),
    score: z.number().int().min(0).max(100).optional(),
    stage: prospectStageSchema.optional(),
    priority: prospectPrioritySchema.optional(),
    offer: offerSchema.optional(),
    notes: z.string().max(5000).optional(),
    next_follow_up: nullableDate.optional(),
    last_contacted_on: nullableDate.optional(),
  })
  .strict();

export const prospectUpdateSchema = prospectCreateSchema.partial().strict();

/* -------------------------------- Approvals ------------------------------- */

export const approvalCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    channel: channelSchema,
    target_ref: z.string().max(300).optional(),
    draft_text: z.string().min(1).max(50_000),
    agent_id: nullableUuid.optional(),
  })
  .strict();

export const approvalUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    channel: channelSchema.optional(),
    target_ref: z.string().max(300).optional(),
    draft_text: z.string().min(1).max(50_000).optional(),
    decision_note: z.string().max(2000).optional(),
  })
  .strict();

export const approvalActionSchema = z
  .object({
    action: z.enum(['approve', 'reject', 'sent', 'reopen']),
    note: z.string().max(2000).optional(),
  })
  .strict();

/* ------------------------------- Submissions ------------------------------ */

export const submissionResolveSchema = z
  .object({
    action: z.enum(['accept', 'dismiss']),
    note: z.string().max(2000).optional(),
    due_date: nullableDate.optional(),
  })
  .strict();

/* ---------------------------------- Memory -------------------------------- */

export const memoryCreateSchema = z
  .object({
    scope: memoryScopeSchema,
    key: z.string().trim().regex(MEMORY_KEY_RE, { message: 'Keys use letters, digits, . _ : -' }),
    title: z.string().max(300).optional(),
    content: z.string().min(1).max(20_000),
    tags: tagsSchema.optional(),
    confidence: z.number().min(0).max(1).optional(),
    status: z.enum(['active', 'archived']).optional(),
    trust: memoryTrustSchema.optional(),
  })
  .strict();

export const memoryUpdateSchema = z
  .object({
    scope: memoryScopeSchema.optional(),
    key: z.string().trim().regex(MEMORY_KEY_RE, { message: 'Keys use letters, digits, . _ : -' }).optional(),
    title: z.string().max(300).optional(),
    content: z.string().min(1).max(20_000).optional(),
    tags: tagsSchema.optional(),
    confidence: z.number().min(0).max(1).optional(),
    status: memoryStatusSchema.optional(),
    trust: memoryTrustSchema.optional(),
    superseded_by: nullableUuid.optional(),
  })
  .strict();

/* ---------------------------------- Agents -------------------------------- */

export const agentCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    slug: z.string().trim().regex(AGENT_SLUG_RE, { message: 'Slug must be 2–31 chars: a–z, 0–9, hyphen.' }).optional(),
    role: z.string().trim().min(1).max(120),
    description: z.string().max(1000).optional(),
  })
  .strict();

export const agentUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    role: z.string().trim().min(1).max(120).optional(),
    description: z.string().max(1000).optional(),
    active: z.boolean().optional(),
  })
  .strict();

/* ----------------------------------- Push --------------------------------- */

export const pushSubscribeSchema = z
  .object({
    endpoint: z.string().url().max(2000),
    keys: z
      .object({
        p256dh: z.string().min(1).max(400),
        auth: z.string().min(1).max(400),
      })
      .strict(),
    user_agent: z.string().max(400).optional(),
  })
  .strict();

export const pushUnsubscribeSchema = z.object({ endpoint: z.string().url().max(2000) }).strict();

/* -------------------------------- Agent API ------------------------------- */

const isoDateTime = z
  .string()
  .max(40)
  .refine((value) => !Number.isNaN(Date.parse(value)), { message: 'updated_at must be an ISO-8601 timestamp.' });

export const agentHeartbeatSchema = z
  .object({
    status: z.enum(['online', 'idle', 'offline']).optional(),
    summary: z.string().max(300).optional(),
    meta: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const agentMemoryEntrySchema = z
  .object({
    key: z.string().trim().regex(MEMORY_KEY_RE, { message: 'Keys use letters, digits, . _ : -' }),
    scope: memoryScopeSchema,
    title: z.string().max(300).optional(),
    content: z.string().min(1).max(10_000),
    tags: tagsSchema.optional(),
    confidence: z.number().min(0).max(1).optional(),
    status: memoryStatusSchema.optional(),
    updated_at: isoDateTime,
  })
  .strict();

export const agentMemorySyncSchema = z
  .object({ entries: z.array(agentMemoryEntrySchema).min(1).max(50) })
  .strict();

export const agentApprovalCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    channel: channelSchema.optional(),
    target_ref: z.string().max(300).optional(),
    draft_text: z.string().min(1).max(50_000),
  })
  .strict();

export const agentWorkItemSchema = z
  .object({
    kind: z.enum(['task', 'draft', 'note']),
    title: z.string().trim().min(1).max(300),
    body: z.string().max(20_000).optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
    client_ref: z.string().trim().min(1).max(100).optional(),
    source: z.string().trim().max(100).optional(),
  })
  .strict();

export function ensureUuid(value: string): string {
  if (!UUID_RE.test(value)) throw new Error('invalid uuid');
  return value;
}

export function ensureUuidOr404(value: string): string {
  if (!UUID_RE.test(value)) throw new HttpError(404, 'not_found', 'Not found.');
  return value;
}
