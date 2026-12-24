import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const env = Object.fromEntries(
  readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => l && !l.trim().startsWith('#') && l.includes('=')).map((l) => {
    const i = l.indexOf('=');
    return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')];
  }),
);
const { createClient } = await import('@supabase/supabase-js');
const sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const { data: agents, error: agErr } = await sb.from('agents').select('id, slug, name, token_hash, last_seen_at, status');
if (agErr) throw agErr;
console.log('agents:', agents.map((a) => ({ id: a.id, slug: a.slug, name: a.name, has_token: Boolean(a.token_hash), last_seen_at: a.last_seen_at, status: a.status })));
const { data: mem, error } = await sb.from('agent_memory').select('id, agent_id, source, key, content, updated_at, trust, status, synced_at');
if (error) throw error;
console.log('supabase memory rows:', mem.length, 'owner rows:', mem.filter((m) => !m.agent_id).length);
const bySource = {};
for (const m of mem) bySource[m.source] = (bySource[m.source] || 0) + 1;
console.log('supabase memory by source:', bySource);
const keyPrefix = {};
for (const m of mem) { const p = m.key.split('.')[0]; keyPrefix[p] = (keyPrefix[p] || 0) + 1; }
console.log('supabase key prefixes:', keyPrefix, 'non-seed keys:', mem.filter((m) => !m.key.startsWith('seed.')).length);
const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
const d1 = JSON.parse(readFileSync('C:/Users/Admin/AppData/Local/Temp/opencode/d1-export/memory_entries.json', 'utf8').replace(/^\uFEFF/, ''));
const d1Seed = d1.filter((m) => /^me\d+$/.test(m.id));
const sbSeed = mem.filter((m) => m.key.startsWith('seed.'));
const d1ByNum = new Map(d1Seed.map((m) => [m.id.replace('me', ''), norm(m.text)]));
let same = 0, diff = 0;
for (const m of sbSeed) {
  const num = m.key.replace('seed.me', '');
  if (d1ByNum.get(num) === norm(m.content)) same++;
  else { diff++; console.log('diff seed key', m.key, 'source', m.source, 'agent', m.agent_id); }
}
console.log('seed rows match D1 by number:', same, 'differ:', diff);
// timestamp diff summary for matching seed rows
const tsDiff = sbSeed.map((m) => { const n = m.key.replace('seed.me', ''); const d = d1Seed.find((x) => x.id === `me${n}`); return d ? (Date.parse(m.updated_at) - Date.parse(d.updated_at)) / 3600000 : null; }).filter((x) => x !== null);
console.log('seed updated_at delta hours distinct:', [...new Set(tsDiff)].slice(0, 10));
