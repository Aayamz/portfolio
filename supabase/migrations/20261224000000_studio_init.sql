-- Studio command center schema (dedicated Supabase project).
-- Security model: every table has RLS enabled with NO policies, and anon /
-- authenticated roles have all privileges revoked. Only the service-role key
-- (server-side API routes) can read or write. Never expose the service key to
-- the browser.

create extension if not exists pgcrypto;

create or replace function public.studio_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  -- Keep an explicitly supplied updated_at (agent memory sync passes the
  -- agent's own timestamp for last-writer-wins). Ordinary updates get now().
  if new.updated_at is not distinct from old.updated_at then
    new.updated_at = now();
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Agents
-- ---------------------------------------------------------------------------
create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,30}$'),
  name text not null check (char_length(name) between 1 and 80),
  role text not null default '',
  description text not null default '',
  active boolean not null default true,
  token_hash text unique,
  token_prefix text,
  last_seen_at timestamptz,
  status text not null default 'offline' check (status in ('online', 'idle', 'offline')),
  heartbeat_summary text not null default '',
  heartbeat_meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Plans (projects with steps; tasks may also link to a plan)
-- ---------------------------------------------------------------------------
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  description text not null default '',
  status text not null default 'active' check (status in ('active', 'on_hold', 'done', 'archived')),
  target_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.plan_steps (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  done boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists plan_steps_plan_idx on public.plan_steps (plan_id, position);

-- ---------------------------------------------------------------------------
-- Tasks
-- ---------------------------------------------------------------------------
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 300),
  notes text not null default '',
  done boolean not null default false,
  completed_at timestamptz,
  due_date date,
  start_time time,
  end_time time,
  recurrence text not null default 'none' check (recurrence in ('none', 'daily', 'weekly', 'every_n_days')),
  recurrence_interval integer not null default 1 check (recurrence_interval between 1 and 365),
  recurrence_series_id uuid,
  plan_id uuid references public.plans(id) on delete set null,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_due_idx on public.tasks (done, due_date);
create index if not exists tasks_plan_idx on public.tasks (plan_id);

-- ---------------------------------------------------------------------------
-- Goals + milestones
-- ---------------------------------------------------------------------------
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 300),
  description text not null default '',
  target_date date,
  status text not null default 'active' check (status in ('active', 'achieved', 'paused', 'dropped')),
  progress integer not null default 0 check (progress between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  due_date date,
  done boolean not null default false,
  done_at timestamptz,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists milestones_goal_idx on public.milestones (goal_id, position);

-- ---------------------------------------------------------------------------
-- Money targets
-- ---------------------------------------------------------------------------
create table if not exists public.money_targets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  target_amount numeric(14, 2) not null default 0 check (target_amount >= 0),
  collected_amount numeric(14, 2) not null default 0 check (collected_amount >= 0),
  deadline date,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Prospects
-- ---------------------------------------------------------------------------
create table if not exists public.prospects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  segment text not null default '',
  score integer not null default 0 check (score between 0 and 100),
  stage text not null default 'new' check (stage in ('new', 'researching', 'drafted', 'contacted', 'follow_up', 'replied', 'call_booked', 'won', 'lost')),
  priority text not null default 'B' check (priority in ('A', 'B', 'C')),
  offer text not null default 'dashboard' check (offer in ('dashboard', 'motion', 'both')),
  notes text not null default '',
  next_follow_up date,
  last_contacted_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists prospects_stage_idx on public.prospects (stage, score desc);

-- ---------------------------------------------------------------------------
-- Approvals (dashboard-only decisions; agents can request via /api/agent)
-- ---------------------------------------------------------------------------
create table if not exists public.approvals (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 300),
  channel text not null default 'agent' check (channel in ('email', 'linkedin', 'youtube', 'agent', 'other')),
  target_ref text not null default '',
  draft_text text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'sent')),
  agent_id uuid references public.agents(id) on delete set null,
  decided_at timestamptz,
  sent_at timestamptz,
  decision_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists approvals_status_idx on public.approvals (status, created_at desc);

-- ---------------------------------------------------------------------------
-- Agent memory
-- ---------------------------------------------------------------------------
create table if not exists public.agent_memory (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid references public.agents(id) on delete set null,
  source text not null default 'owner',
  scope text not null default 'global' check (scope in ('global', 'project', 'selling', 'video', 'code')),
  key text not null check (char_length(key) between 1 and 120),
  title text not null default '',
  content text not null,
  tags text[] not null default '{}',
  confidence numeric(4, 3) not null default 0.8 check (confidence between 0 and 1),
  status text not null default 'active' check (status in ('active', 'superseded', 'archived')),
  trust text not null default 'unreviewed' check (trust in ('unreviewed', 'verified')),
  superseded_by uuid references public.agent_memory(id) on delete set null,
  synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  -- Agent-owned keys are unique per agent. Owner rows have agent_id null, so
  -- Postgres treats them as distinct here; the server enforces key uniqueness
  -- for owner rows (see partial index below).
  unique (agent_id, key)
);
create unique index if not exists agent_memory_owner_key_uidx
  on public.agent_memory (lower(key)) where agent_id is null;
create index if not exists agent_memory_updated_idx on public.agent_memory (updated_at desc);

-- ---------------------------------------------------------------------------
-- Work submissions from agents
-- ---------------------------------------------------------------------------
create table if not exists public.work_submissions (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid references public.agents(id) on delete set null,
  kind text not null default 'note' check (kind in ('task', 'draft', 'note')),
  title text not null check (char_length(title) between 1 and 300),
  body text not null default '',
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
  source text not null default '',
  approval_id uuid references public.approvals(id) on delete set null,
  task_id uuid references public.tasks(id) on delete set null,
  memory_id uuid references public.agent_memory(id) on delete set null,
  resolution_note text not null default '',
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists work_submissions_status_idx on public.work_submissions (status, created_at desc);

-- ---------------------------------------------------------------------------
-- Activity feed (append-only)
-- ---------------------------------------------------------------------------
create table if not exists public.activity_events (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid references public.agents(id) on delete set null,
  actor text not null default 'owner',
  type text not null,
  entity_type text not null default '',
  entity_id text not null default '',
  summary text not null default '',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists activity_events_created_idx on public.activity_events (created_at desc);

-- ---------------------------------------------------------------------------
-- Web push
-- ---------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  failure_count integer not null default 0,
  last_success_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notification_log (
  key text primary key,
  kind text not null,
  sent_at timestamptz not null default now()
);
create index if not exists notification_log_sent_idx on public.notification_log (sent_at);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'agents', 'plans', 'plan_steps', 'tasks', 'goals', 'milestones',
    'money_targets', 'prospects', 'approvals', 'agent_memory',
    'work_submissions', 'push_subscriptions'
  ]
  loop
    execute format('drop trigger if exists %I on public.%I', 'set_updated_at', t);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.studio_set_updated_at()',
      'set_updated_at', t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lockdown: RLS on, zero policies, revoke anon/authenticated privileges
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'agents', 'plans', 'plan_steps', 'tasks', 'goals', 'milestones',
    'money_targets', 'prospects', 'approvals', 'agent_memory',
    'work_submissions', 'activity_events', 'push_subscriptions',
    'notification_log'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
  end loop;
end;
$$;
