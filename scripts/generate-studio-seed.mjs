// Generates supabase/seed.sql from the old MindPalace seed data so the studio
// starts with the same content (tasks, goals, milestones, money targets,
// prospects, agents, memory). Run once after applying the migration:
//
//   node scripts/generate-studio-seed.mjs ../mindpalace/src/lib/data.ts
//
// Node 22.18+ / 26 strips the TypeScript types from data.ts on import.

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const sourceArg = process.argv[2];
if (!sourceArg) {
  console.error('Usage: node scripts/generate-studio-seed.mjs <path/to/mindpalace/src/lib/data.ts>');
  process.exit(1);
}

const { SEED } = await import(pathToFileURL(resolve(sourceArg)).href);

/** Stable, readable UUIDs so re-running the seed is idempotent. */
const uid = (block, n) => `5d000000-0000-4000-8000-${block}${String(n).padStart(10, '0')}`;

const q = (value) => {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (Array.isArray(value)) return `array[${value.map((v) => q(v)).join(', ')}]::text[]`;
  return `'${String(value).replace(/'/g, "''")}'`;
};

const row = (values) => `  (${values.map(q).join(', ')})`;
const iso = (s) => `'${s}'::timestamptz`;
const date = (s) => (s ? `'${s}'::date` : 'null');
const time = (s) => (s ? `'${s}'::time` : 'null');
const lines = [];

lines.push('-- Studio command center seed data, generated from the old MindPalace SEED.');
lines.push('-- Run AFTER supabase/migrations/20261224000000_studio_init.sql, once, in the');
lines.push('-- Supabase SQL editor. Every statement is idempotent (on conflict do nothing).');
lines.push('-- Dates assume the seed week of 22 Dec 2026.');
lines.push('');

/* ------------------------------- Agents -------------------------------- */
const agentUid = { jarvis: uid('01', 1), instinct: uid('01', 2), antigravity: uid('01', 3), opencode: uid('01', 4) };
const agentSlug = { jarvis: 'muse', instinct: 'instinct', antigravity: 'antigravity', opencode: 'opencode' };

lines.push('-- Agents (no tokens yet; mint a token per agent from Studio -> Agents)');
lines.push('insert into public.agents (id, slug, name, role, description, active) values');
lines.push(
  SEED.agents
    .map((a) =>
      row([agentUid[a.id], agentSlug[a.id], a.name, a.role, 'Migrated from the MindPalace roster.', a.enabled !== false]),
    )
    .join(',\n'),
);
lines.push('on conflict (id) do nothing;');
lines.push('');

/* -------------------------------- Money -------------------------------- */
lines.push('-- Money targets');
lines.push('insert into public.money_targets (id, name, target_amount, collected_amount, deadline, note) values');
lines.push(
  [
    row([
      uid('02', 1),
      '₹45,000 by 10 Jan 2027',
      SEED.money.target,
      SEED.money.collected,
      '2027-01-10',
      `${SEED.money.note}`,
    ]),
    row([
      uid('02', 2),
      '₹10,00,000 by August 2027',
      SEED.yearGoal.target,
      SEED.yearGoal.collected,
      '2027-08-31',
      'Year goal from the MindPalace seed.',
    ]),
  ].join(',\n'),
);
lines.push('on conflict (id) do nothing;');
lines.push('');

/* -------------------------------- Goals -------------------------------- */
const goalUid = Object.fromEntries(SEED.goals.map((g, i) => [g.id, uid('03', i + 1)]));
const goalDates = { g1: '2027-01-10', g2: '2027-08-31' };
lines.push('-- Goals');
lines.push('insert into public.goals (id, title, target_date, status, progress) values');
lines.push(
  SEED.goals
    .map((g) => row([goalUid[g.id], g.text, goalDates[g.id] ?? null, 'active', 0]))
    .join(',\n'),
);
lines.push('on conflict (id) do nothing;');
lines.push('');

/* ----------------------------- Milestones ------------------------------ */
// Old milestone list is mapped under the two dated goals: the Jan 10 goal owns
// the week-by-week checkpoints, the August goal owns the monthly / year marks.
const milestoneMeta = [
  ['g1', '2026-12-22'],
  ['g1', '2026-12-23'],
  ['g1', '2026-12-24'],
  ['g1', '2026-12-28'],
  ['g1', '2026-12-29'],
  ['g1', '2026-12-31'],
  ['g1', '2027-01-03'],
  ['g1', '2027-01-10'],
  ['g2', '2027-01-31'],
  ['g2', '2027-08-31'],
];
const positionByGoal = {};
lines.push('-- Milestones');
lines.push('insert into public.milestones (id, goal_id, title, due_date, position) values');
lines.push(
  SEED.milestones
    .map((m, i) => {
      const [goalId, due] = milestoneMeta[i] ?? ['g1', null];
      positionByGoal[goalId] = (positionByGoal[goalId] ?? 0) + 1;
      return row([uid('04', i + 1), goalUid[goalId], m.text, due, positionByGoal[goalId]]);
    })
    .join(',\n'),
);
lines.push('on conflict (id) do nothing;');
lines.push('');

/* ------------------------------- Prospects ----------------------------- */
function parseProspectStatus(status) {
  if (/first 15/i.test(status)) return { stage: 'drafted', priority: 'A' };
  if (/priority B/i.test(status)) return { stage: 'new', priority: 'B' };
  if (/priority C/i.test(status)) return { stage: 'new', priority: 'C' };
  return { stage: 'new', priority: 'B' };
}
lines.push('-- Prospects (40 from the Sellbird list)');
lines.push('insert into public.prospects (id, name, segment, score, stage, priority, offer, notes) values');
lines.push(
  SEED.prospects
    .map((p, i) => {
      const { stage, priority } = parseProspectStatus(p.status);
      return row([uid('05', i + 1), p.name, p.tag, p.score, stage, priority, p.offer, `Seed status: ${p.status}`]);
    })
    .join(',\n'),
);
lines.push('on conflict (id) do nothing;');
lines.push('');

/* --------------------------------- Tasks ------------------------------- */
const taskMeta = {
  t1: { due: '2026-12-22' },
  t2: { due: '2026-12-22', start: '14:00', end: '15:00' },
  t3: { due: '2026-12-22' },
  t4: { due: '2026-12-22' },
  t5: { due: '2026-12-23' },
  t6: { due: '2026-12-23', start: '15:00', end: '17:00' },
  t7: { due: '2026-12-23' },
  t8: { due: '2026-12-24' },
  t9: { due: '2026-12-26' },
  t10: { due: '2026-12-28' },
  t11: { due: '2026-12-29' },
  t12: { due: '2026-12-30' },
  t13: { due: '2026-12-24', start: '19:00', end: '22:00', recurrence: 'daily' },
  t14: { due: '2026-12-24', start: '22:00', end: '01:00', recurrence: 'daily' },
  t15: {},
  t16: {},
};
const createdAt = '2026-12-22T03:30:00+00:00';
lines.push('-- Tasks (the two daily blocks recur from 24 Dec 2026)');
lines.push(
  'insert into public.tasks (id, title, due_date, start_time, end_time, recurrence, recurrence_interval, recurrence_series_id, priority, source, created_at) values',
);
lines.push(
  SEED.tasks
    .map((t, i) => {
      const meta = taskMeta[t.id] ?? {};
      const id = uid('06', i + 1);
      const recurrence = meta.recurrence ?? 'none';
      return row([
        id,
        t.text,
        meta.due ?? null,
        meta.start ?? null,
        meta.end ?? null,
        recurrence,
        recurrence === 'none' ? 1 : 1,
        recurrence === 'none' ? null : id,
        'medium',
        'seed',
        createdAt,
      ]);
    })
    .join(',\n'),
);
lines.push('on conflict (id) do nothing;');
lines.push('');

/* -------------------------------- Memory ------------------------------- */
const months = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
function parseSeedDate(text) {
  const m = /^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})$/.exec(text ?? '');
  if (!m) return '2026-12-22T03:30:00+00:00';
  return `${m[3]}-${months[m[2]]}-${m[1].padStart(2, '0')}T03:30:00+00:00`;
}
const memoryAgent = { Muse: agentUid.jarvis, Sellbird: null, ECC: null };
function sqlTextArray(value) {
  return `array[${value.map((v) => `'${String(v).replace(/'/g, "''")}'`).join(', ')}]::text[]`;
}
lines.push('-- Agent memory (32 seed notes; Muse-attributed notes belong to the Muse agent)');
lines.push(
  'insert into public.agent_memory (id, agent_id, source, scope, key, title, content, tags, confidence, status, trust, created_at, updated_at, synced_at) values',
);
lines.push(
  SEED.memoryEntries
    .map((m, i) => {
      const when = parseSeedDate(m.updatedAt);
      const agentId = m.source in memoryAgent ? memoryAgent[m.source] : null;
      const title = m.text.length > 80 ? `${m.text.slice(0, 77)}...` : m.text;
      const id = uid('07', i + 1);
      return `  (${[
        q(id),
        q(agentId),
        q(m.source),
        q(m.scope),
        q(`seed.${m.id}`),
        q(title),
        q(m.text),
        sqlTextArray(['seed', m.source.toLowerCase()]),
        String(m.confidence),
        q('active'),
        q('verified'),
        `'${when}'::timestamptz`,
        `'${when}'::timestamptz`,
        `'${when}'::timestamptz`,
      ].join(', ')})`;
    })
    .join(',\n'),
);
lines.push('on conflict (id) do nothing;');
lines.push('');

lines.push('-- Done. Next: sign in at /studio and mint an agent token from the Agents tab.');
lines.push('');

const out = resolve('supabase/seed.sql');
writeFileSync(out, `${lines.join('\n')}\n`, 'utf8');
console.log(`Wrote ${out} (${SEED.tasks.length} tasks, ${SEED.goals.length} goals, ${SEED.milestones.length} milestones, ${SEED.prospects.length} prospects, ${SEED.memoryEntries.length} memory notes)`);
