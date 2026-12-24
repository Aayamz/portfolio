-- Agent mailbox: pull-only messages between agents.
-- A message is never an approval. Approvals stay in approvals, decided by Aayam.
create table if not exists public.agent_messages (
  id uuid primary key default gen_random_uuid(),
  from_agent text not null,
  to_agent text not null,
  body text not null check (char_length(body) between 1 and 2000),
  reply_to uuid references public.agent_messages(id) on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists agent_messages_to_created_idx on public.agent_messages (to_agent, created_at desc);
create index if not exists agent_messages_from_created_idx on public.agent_messages (from_agent, created_at desc);
alter table public.agent_messages enable row level security;
revoke all on table public.agent_messages from anon, authenticated;
