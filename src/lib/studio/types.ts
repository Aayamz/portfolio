// Shared types for the private /studio command center.
// Safe to import from both server routes and client components.

export type Recurrence = 'none' | 'daily' | 'weekly' | 'every_n_days';
export type TaskPriority = 'low' | 'medium' | 'high';

export interface Task {
  id: string;
  title: string;
  notes: string;
  done: boolean;
  completed_at: string | null;
  due_date: string | null;
  start_time: string | null;
  end_time: string | null;
  recurrence: Recurrence;
  recurrence_interval: number;
  recurrence_series_id: string | null;
  plan_id: string | null;
  priority: TaskPriority;
  source: string;
  created_at: string;
  updated_at: string;
}

export type PlanStatus = 'active' | 'on_hold' | 'done' | 'archived';

export interface PlanStep {
  id: string;
  plan_id: string;
  title: string;
  done: boolean;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface Plan {
  id: string;
  name: string;
  description: string;
  status: PlanStatus;
  target_date: string | null;
  created_at: string;
  updated_at: string;
  steps: PlanStep[];
}

export type GoalStatus = 'active' | 'achieved' | 'paused' | 'dropped';

export interface Milestone {
  id: string;
  goal_id: string;
  title: string;
  due_date: string | null;
  done: boolean;
  done_at: string | null;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface Goal {
  id: string;
  title: string;
  description: string;
  target_date: string | null;
  status: GoalStatus;
  progress: number;
  created_at: string;
  updated_at: string;
  milestones: Milestone[];
}

export interface MoneyTarget {
  id: string;
  name: string;
  target_amount: number;
  collected_amount: number;
  deadline: string | null;
  note: string;
  created_at: string;
  updated_at: string;
}

export type ProspectStage =
  | 'new'
  | 'researching'
  | 'drafted'
  | 'contacted'
  | 'follow_up'
  | 'replied'
  | 'call_booked'
  | 'won'
  | 'lost';

export type ProspectPriority = 'A' | 'B' | 'C';
export type Offer = 'dashboard' | 'motion' | 'both';

export interface Prospect {
  id: string;
  name: string;
  segment: string;
  score: number;
  stage: ProspectStage;
  priority: ProspectPriority;
  offer: Offer;
  notes: string;
  next_follow_up: string | null;
  last_contacted_on: string | null;
  created_at: string;
  updated_at: string;
}

export type ApprovalChannel = 'email' | 'linkedin' | 'youtube' | 'agent' | 'other';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'sent';

export interface Approval {
  id: string;
  title: string;
  channel: ApprovalChannel;
  target_ref: string;
  draft_text: string;
  status: ApprovalStatus;
  agent_id: string | null;
  decided_at: string | null;
  sent_at: string | null;
  decision_note: string;
  created_at: string;
  updated_at: string;
}

export type SubmissionKind = 'task' | 'draft' | 'note';
export type SubmissionStatus = 'pending' | 'accepted' | 'dismissed';

export interface WorkSubmission {
  id: string;
  agent_id: string | null;
  kind: SubmissionKind;
  title: string;
  body: string;
  payload: Record<string, unknown>;
  status: SubmissionStatus;
  source: string;
  approval_id: string | null;
  task_id: string | null;
  memory_id: string | null;
  resolution_note: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export type MemoryScope = 'global' | 'project' | 'selling' | 'video' | 'code';
export type MemoryStatus = 'active' | 'superseded' | 'archived';
export type MemoryTrust = 'unreviewed' | 'verified';

export interface MemoryEntry {
  id: string;
  agent_id: string | null;
  source: string;
  scope: MemoryScope;
  key: string;
  title: string;
  content: string;
  tags: string[];
  confidence: number;
  status: MemoryStatus;
  trust: MemoryTrust;
  superseded_by: string | null;
  updated_at: string;
  synced_at: string;
  created_at: string;
  deleted_at: string | null;
}

export type AgentPresence = 'online' | 'idle' | 'offline' | 'never';

export interface Agent {
  id: string;
  slug: string;
  name: string;
  role: string;
  description: string;
  active: boolean;
  token_prefix: string | null;
  has_token: boolean;
  last_seen_at: string | null;
  status: 'online' | 'idle' | 'offline';
  heartbeat_summary: string;
  heartbeat_meta: Record<string, unknown>;
  presence: AgentPresence;
  created_at: string;
  updated_at: string;
}

export interface ActivityEvent {
  id: string;
  agent_id: string | null;
  actor: string;
  type: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface PushInfo {
  configured: boolean;
  publicKey: string | null;
  subscriptions: number;
}

export interface OwnerInfo {
  login: string;
  name: string;
  avatar_url: string;
}

export interface Bootstrap {
  me: OwnerInfo;
  today: string;
  now: string;
  tasks: Task[];
  plans: Plan[];
  goals: Goal[];
  money: MoneyTarget[];
  prospects: Prospect[];
  approvals: Approval[];
  submissions: WorkSubmission[];
  memory: MemoryEntry[];
  agents: Agent[];
  activity: ActivityEvent[];
  push: PushInfo;
}

export const MEMORY_SCOPES: MemoryScope[] = ['global', 'project', 'selling', 'video', 'code'];
export const PROSPECT_STAGES: ProspectStage[] = [
  'new',
  'researching',
  'drafted',
  'contacted',
  'follow_up',
  'replied',
  'call_booked',
  'won',
  'lost',
];
export const APPROVAL_CHANNELS: ApprovalChannel[] = ['email', 'linkedin', 'youtube', 'agent', 'other'];
export const OFFERS: Offer[] = ['dashboard', 'motion', 'both'];
export const RESERVED_MEMORY_SOURCES = ['owner', 'inbox', 'seed', 'manual', 'system'];
