// Shared test fixtures for the studio components.

import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import type {
  ActivityEvent,
  Agent,
  Approval,
  Bootstrap,
  Goal,
  MemoryEntry,
  Milestone,
  MoneyTarget,
  Plan,
  PlanStep,
  Prospect,
  Task,
  WorkSubmission,
} from '../../../lib/studio/types';
import { StudioContext, type StudioApi } from '../context';

export function makeBootstrap(overrides: Partial<Bootstrap> = {}): Bootstrap {
  return {
    me: { login: 'Aayamz', name: 'Aayam Soni', avatar_url: '' },
    today: '2026-12-24',
    now: '2026-12-24T06:30:00.000Z',
    tasks: [],
    plans: [],
    goals: [],
    money: [],
    prospects: [],
    approvals: [],
    submissions: [],
    memory: [],
    agents: [],
    activity: [],
    push: { configured: false, publicKey: null, subscriptions: 0 },
    ...overrides,
  };
}

export function makeStudioApi(overrides: Partial<StudioApi> = {}): StudioApi {
  return {
    data: makeBootstrap(),
    tab: 'overview',
    busy: false,
    navigate: vi.fn(),
    toast: vi.fn(),
    mutate: vi.fn(async () => null) as unknown as StudioApi['mutate'],
    refresh: vi.fn(async () => undefined),
    ...overrides,
  };
}

export function renderWithStudio(
  ui: ReactElement,
  api: StudioApi = makeStudioApi(),
): RenderResult & { api: StudioApi } {
  const result = render(<StudioContext.Provider value={api}>{ui}</StudioContext.Provider>);
  return { ...result, api };
}

const CREATED = '2026-12-20T10:00:00.000Z';

export function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't1',
    title: 'Ship the landing page',
    notes: '',
    done: false,
    completed_at: null,
    due_date: '2026-12-24',
    start_time: null,
    end_time: null,
    recurrence: 'none',
    recurrence_interval: 1,
    recurrence_series_id: null,
    plan_id: null,
    priority: 'medium',
    source: 'owner',
    created_at: CREATED,
    updated_at: CREATED,
    ...overrides,
  };
}

export function makeStep(overrides: Partial<PlanStep> = {}): PlanStep {
  return {
    id: 's1',
    plan_id: 'p1',
    title: 'Research the niche',
    done: false,
    position: 0,
    created_at: CREATED,
    updated_at: CREATED,
    ...overrides,
  };
}

export function makePlan(overrides: Partial<Plan> = {}): Plan {
  return {
    id: 'p1',
    name: 'First dashboard client',
    description: 'Land one retainer',
    status: 'active',
    target_date: '2027-01-15',
    created_at: CREATED,
    updated_at: CREATED,
    steps: [],
    ...overrides,
  };
}

export function makeMilestone(overrides: Partial<Milestone> = {}): Milestone {
  return {
    id: 'ms1',
    goal_id: 'g1',
    title: 'Ten discovery calls',
    due_date: '2026-12-20',
    done: false,
    done_at: null,
    position: 0,
    created_at: CREATED,
    updated_at: CREATED,
    ...overrides,
  };
}

export function makeGoal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: 'g1',
    title: 'Three retainer clients',
    description: 'Steady monthly revenue',
    target_date: '2026-12-26',
    status: 'active',
    progress: 40,
    created_at: CREATED,
    updated_at: CREATED,
    milestones: [],
    ...overrides,
  };
}

export function makeMoneyTarget(overrides: Partial<MoneyTarget> = {}): MoneyTarget {
  return {
    id: 'm1',
    name: 'Q1 retainers',
    target_amount: 100000,
    collected_amount: 25000,
    deadline: '2027-01-15',
    note: 'Two clients on monthly retainer',
    created_at: CREATED,
    updated_at: CREATED,
    ...overrides,
  };
}

export function makeProspect(overrides: Partial<Prospect> = {}): Prospect {
  return {
    id: 'pr1',
    name: 'Kama Ayurveda',
    segment: 'D2C skincare',
    score: 82,
    stage: 'contacted',
    priority: 'A',
    offer: 'dashboard',
    notes: 'Founder active on LinkedIn',
    next_follow_up: '2026-12-24',
    last_contacted_on: '2026-12-20',
    created_at: CREATED,
    updated_at: CREATED,
    ...overrides,
  };
}

export function makeApproval(overrides: Partial<Approval> = {}): Approval {
  return {
    id: 'a1',
    title: 'Follow-up to Meera',
    channel: 'email',
    target_ref: 'meera@example.com',
    draft_text: 'Hi Meera, following up on the dashboard idea.',
    status: 'pending',
    agent_id: null,
    decided_at: null,
    sent_at: null,
    decision_note: '',
    created_at: '2026-12-24T05:00:00.000Z',
    updated_at: '2026-12-24T05:00:00.000Z',
    ...overrides,
  };
}

export function makeSubmission(overrides: Partial<WorkSubmission> = {}): WorkSubmission {
  return {
    id: 'sub1',
    agent_id: null,
    kind: 'task',
    title: 'Draft outreach to five brands',
    body: 'A short task the agent suggested.',
    payload: { due_date: '2026-12-26' },
    status: 'pending',
    source: 'agent',
    approval_id: null,
    task_id: null,
    memory_id: null,
    resolution_note: '',
    resolved_at: null,
    created_at: '2026-12-24T05:30:00.000Z',
    updated_at: '2026-12-24T05:30:00.000Z',
    ...overrides,
  };
}

export function makeMemory(overrides: Partial<MemoryEntry> = {}): MemoryEntry {
  return {
    id: 'mem1',
    agent_id: null,
    source: 'owner',
    scope: 'selling',
    key: 'selling.objection.price',
    title: 'Price objection',
    content: 'Lead with the outcome, then the price.',
    tags: ['pricing', 'objection'],
    confidence: 0.9,
    status: 'active',
    trust: 'verified',
    superseded_by: null,
    updated_at: '2026-12-23T10:00:00.000Z',
    synced_at: '2026-12-23T10:00:00.000Z',
    created_at: CREATED,
    deleted_at: null,
    ...overrides,
  };
}

export function makeAgent(overrides: Partial<Agent> = {}): Agent {
  return {
    id: 'ag1',
    slug: 'outreach-scout',
    name: 'Outreach Scout',
    role: 'Finds prospects and drafts outreach',
    description: 'Researches brands and drafts first-touch emails.',
    active: true,
    token_prefix: 'st_abc12',
    has_token: true,
    last_seen_at: '2026-12-24T06:00:00.000Z',
    status: 'online',
    heartbeat_summary: 'Scanned 12 prospects',
    heartbeat_meta: {},
    presence: 'online',
    created_at: CREATED,
    updated_at: CREATED,
    ...overrides,
  };
}

export function makeActivity(overrides: Partial<ActivityEvent> = {}): ActivityEvent {
  return {
    id: 'ev1',
    agent_id: null,
    actor: 'owner',
    type: 'task.created',
    entity_type: 'task',
    entity_id: 't1',
    summary: 'Created task: Ship the landing page',
    payload: {},
    created_at: '2026-12-24T06:00:00.000Z',
    ...overrides,
  };
}
