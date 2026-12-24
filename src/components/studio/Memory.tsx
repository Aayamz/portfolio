// Agent memory tab: browse, search, edit, verify and archive the shared context
// agents sync through /api/agent/memory. Owner entries live alongside agent ones.

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Archive, CheckCheck, Pencil, Plus, RotateCcw, Search, ShieldCheck } from 'lucide-react';
import {
  MEMORY_SCOPE_LABELS,
  MEMORY_STATUS_LABELS,
  timeAgo,
} from '../../lib/studio/format';
import {
  MEMORY_SCOPES,
  type MemoryEntry,
  type MemoryScope,
  type MemoryStatus,
  type MemoryTrust,
} from '../../lib/studio/types';
import { useStudio } from './context';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  Segmented,
  Select,
  Textarea,
  type BadgeTone,
  type SegmentedOption,
} from './ui';

export const MEMORY_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;

/** Tags come in as a comma-separated string; normalize to the server's constraints. */
export function parseMemoryTags(raw: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of raw.split(',')) {
    const tag = part.trim().slice(0, 40);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
    if (tags.length >= 20) break;
  }
  return tags;
}

type MemoryFilter = 'active' | 'all' | 'archived';

function scopeTone(scope: MemoryScope): BadgeTone {
  if (scope === 'selling') return 'gold';
  if (scope === 'video') return 'blue';
  if (scope === 'code') return 'green';
  return 'neutral';
}

function statusTone(status: MemoryStatus): BadgeTone {
  if (status === 'active') return 'green';
  if (status === 'superseded') return 'blue';
  return 'muted';
}

function MemoryFormModal({
  open,
  onClose,
  entry,
}: {
  open: boolean;
  onClose: () => void;
  entry: MemoryEntry | null;
}) {
  const { mutate } = useStudio();
  const [scope, setScope] = useState<MemoryScope>('global');
  const [key, setKey] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState('');
  const [confidence, setConfidence] = useState('100');
  const [trust, setTrust] = useState<MemoryTrust>('verified');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setScope(entry?.scope ?? 'global');
    setKey(entry?.key ?? '');
    setTitle(entry?.title ?? '');
    setContent(entry?.content ?? '');
    setTags((entry?.tags ?? []).join(', '));
    setConfidence(String(Math.round((entry?.confidence ?? 1) * 100)));
    setTrust(entry?.trust ?? 'verified');
    setSaving(false);
  }, [open, entry]);

  const keyOk = MEMORY_KEY_PATTERN.test(key.trim());
  const keyTouched = key.length > 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!keyOk || !content.trim() || saving) return;
    setSaving(true);
    const pct = Math.max(0, Math.min(100, Number(confidence) || 0));
    const body = {
      scope,
      key: key.trim(),
      title: title.trim(),
      content,
      tags: parseMemoryTags(tags),
      confidence: Math.round(pct) / 100,
      trust,
    };
    const result = entry
      ? await mutate(`/memory/${entry.id}`, { method: 'PATCH', body })
      : await mutate('/memory', { method: 'POST', body });
    setSaving(false);
    if (result) onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={entry ? 'Edit memory' : 'New memory'}
      description={
        entry
          ? `Source: ${entry.source}. Edits keep the key; agents syncing the same key later may overwrite it unless their timestamp is older.`
          : 'Owner entries are stored with source "owner" and verified trust. Agents can read them on their next sync.'
      }
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="st-memory-form"
            disabled={saving || !keyOk || !content.trim()}
          >
            {saving ? 'Saving…' : entry ? 'Save memory' : 'Add memory'}
          </Button>
        </>
      }
    >
      <form id="st-memory-form" className="st-form" onSubmit={submit}>
        <div className="st-form-row">
          <Field label="Scope">
            <Select value={scope} onChange={(e) => setScope(e.target.value as MemoryScope)}>
              {(MEMORY_SCOPES as MemoryScope[]).map((value) => (
                <option key={value} value={value}>
                  {MEMORY_SCOPE_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Key"
            hint={
              keyTouched && !keyOk
                ? 'Use 1–120 chars: letters, digits, . _ : - (must start with a letter or digit).'
                : 'Stable key agents sync against, e.g. selling.objection.price.'
            }
          >
            <Input
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="area.topic.name"
              maxLength={120}
              spellCheck={false}
              required
              autoFocus
            />
          </Field>
        </div>
        <Field label="Title" hint="Optional, shown in lists and notifications.">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Short human label for this note"
            maxLength={300}
          />
        </Field>
        <Field label="Content">
          <Textarea
            rows={7}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="What should every agent know?"
            maxLength={20_000}
            required
          />
        </Field>
        <div className="st-form-row st-form-row-3">
          <Field label="Tags" hint="Comma separated, up to 20.">
            <Input
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="pricing, objection"
            />
          </Field>
          <Field label="Confidence (%)">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              value={confidence}
              onChange={(e) => setConfidence(e.target.value)}
            />
          </Field>
          <Field label="Trust">
            <Select value={trust} onChange={(e) => setTrust(e.target.value as MemoryTrust)}>
              <option value="verified">Verified</option>
              <option value="unreviewed">Unreviewed</option>
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}

function MemoryCard({
  entry,
  agentName,
  onEdit,
}: {
  entry: MemoryEntry;
  agentName: string | null;
  onEdit: (entry: MemoryEntry) => void;
}) {
  const { mutate, toast } = useStudio();
  const [working, setWorking] = useState(false);
  const archived = entry.status === 'archived' || entry.deleted_at !== null;

  async function setTrust(trust: MemoryTrust) {
    if (working) return;
    setWorking(true);
    const result = await mutate(`/memory/${entry.id}`, { method: 'PATCH', body: { trust } });
    setWorking(false);
    if (result) toast(trust === 'verified' ? 'Marked verified' : 'Marked unreviewed', 'success');
  }

  async function archive() {
    if (working) return;
    if (!window.confirm(`Archive memory “${entry.title || entry.key}”? Agents receive it as a tombstone on sync.`)) return;
    setWorking(true);
    const result = await mutate(`/memory/${entry.id}`, { method: 'DELETE' });
    setWorking(false);
    if (result) toast('Memory archived', 'info');
  }

  async function restore() {
    if (working) return;
    setWorking(true);
    const result = await mutate(`/memory/${entry.id}`, { method: 'PATCH', body: { status: 'active' } });
    setWorking(false);
    if (result) toast('Memory restored', 'success');
  }

  return (
    <article className={`st-card st-memory-card${archived ? ' is-archived' : ''}`}>
      <div className="st-memory-head">
        <div className="st-memory-tags">
          <Badge tone={scopeTone(entry.scope)}>{MEMORY_SCOPE_LABELS[entry.scope]}</Badge>
          <Badge tone={entry.trust === 'verified' ? 'green' : 'gold'}>
            {entry.trust === 'verified' ? 'Verified' : 'Unreviewed'}
          </Badge>
          {entry.status !== 'active' ? <Badge tone={statusTone(entry.status)}>{MEMORY_STATUS_LABELS[entry.status]}</Badge> : null}
          <span className="st-memory-source">
            {entry.agent_id ? (agentName ?? 'Agent') : entry.source === 'owner' ? 'You' : entry.source}
            {agentName ? <span className="st-muted"> · {entry.source}</span> : null}
          </span>
          <span className="st-memory-age">{timeAgo(entry.updated_at)}</span>
        </div>
        <div className="st-memory-tools">
          <IconButton
            label={entry.trust === 'verified' ? `Mark ${entry.key} unreviewed` : `Mark ${entry.key} verified`}
            size="sm"
            disabled={working}
            onClick={() => setTrust(entry.trust === 'verified' ? 'unreviewed' : 'verified')}
          >
            {entry.trust === 'verified' ? <RotateCcw size={14} aria-hidden="true" /> : <ShieldCheck size={14} aria-hidden="true" />}
          </IconButton>
          <IconButton label={`Edit memory ${entry.key}`} size="sm" disabled={working} onClick={() => onEdit(entry)}>
            <Pencil size={14} aria-hidden="true" />
          </IconButton>
          {archived ? (
            <IconButton label={`Restore memory ${entry.key}`} size="sm" disabled={working} onClick={restore}>
              <CheckCheck size={14} aria-hidden="true" />
            </IconButton>
          ) : (
            <IconButton label={`Archive memory ${entry.key}`} size="sm" disabled={working} onClick={archive}>
              <Archive size={14} aria-hidden="true" />
            </IconButton>
          )}
        </div>
      </div>

      <h2 className="st-memory-title">{entry.title || entry.key}</h2>
      {entry.title ? <code className="st-memory-key">{entry.key}</code> : null}
      <p className="st-memory-content">{entry.content}</p>

      <div className="st-memory-foot">
        <span className="st-mono">{entry.key}</span>
        <span className="st-muted">Confidence {Math.round(entry.confidence * 100)}%</span>
        {entry.tags.length > 0 ? (
          <span className="st-memory-taglist">
            {entry.tags.map((tag) => (
              <span key={tag} className="st-hashtag">
                #{tag}
              </span>
            ))}
          </span>
        ) : null}
      </div>
    </article>
  );
}

export function MemoryTab() {
  const { data } = useStudio();
  const [query, setQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | MemoryScope>('all');
  const [filter, setFilter] = useState<MemoryFilter>('active');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MemoryEntry | null>(null);

  const counts = useMemo(
    () => ({
      active: data.memory.filter((m) => m.status === 'active' && !m.deleted_at).length,
      archived: data.memory.filter((m) => m.status !== 'active' || m.deleted_at !== null).length,
      all: data.memory.length,
    }),
    [data.memory],
  );

  const agentNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const agent of data.agents) map.set(agent.id, agent.name);
    return map;
  }, [data.agents]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.memory.filter((entry) => {
      const archived = entry.status !== 'active' || entry.deleted_at !== null;
      if (filter === 'active' && archived) return false;
      if (filter === 'archived' && !archived) return false;
      if (scopeFilter !== 'all' && entry.scope !== scopeFilter) return false;
      if (q) {
        const haystack = `${entry.key} ${entry.title} ${entry.content} ${entry.tags.join(' ')} ${entry.source}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [data.memory, filter, scopeFilter, query]);

  const options: SegmentedOption<MemoryFilter>[] = [
    { value: 'active', label: 'Active', count: counts.active },
    { value: 'archived', label: 'Archived', count: counts.archived },
    { value: 'all', label: 'All', count: counts.all },
  ];

  return (
    <section className="st-tab st-fade" aria-labelledby="st-memory-title">
      <header className="st-page-head">
        <div>
          <p className="st-eyebrow">Shared context agents sync</p>
          <h1 id="st-memory-title" className="st-h1">
            Memory
          </h1>
        </div>
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus size={16} aria-hidden="true" /> New entry
        </Button>
      </header>

      <div className="st-toolbar st-toolbar-wrap">
        <div className="st-search">
          <Search size={15} aria-hidden="true" />
          <Input
            aria-label="Search memory"
            placeholder="Search key, title, content, tags…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <Select
          aria-label="Filter by scope"
          value={scopeFilter}
          onChange={(e) => setScopeFilter(e.target.value as 'all' | MemoryScope)}
          className="st-select-compact st-filter-select"
        >
          <option value="all">All scopes</option>
          {(MEMORY_SCOPES as MemoryScope[]).map((scope) => (
            <option key={scope} value={scope}>
              {MEMORY_SCOPE_LABELS[scope]}
            </option>
          ))}
        </Select>
        <div className="st-scroll-x">
          <Segmented options={options} value={filter} onChange={setFilter} label="Memory filter" />
        </div>
      </div>

      <p className="st-result-line">
        Showing <strong>{visible.length}</strong> of {data.memory.length} entries. Agents pull them with{' '}
        <code className="st-inline-code">GET /api/agent/memory</code>; archived entries sync as tombstones.
      </p>

      {data.memory.length === 0 ? (
        <div className="st-card">
          <EmptyState
            title="No memory yet."
            hint="Everything agents should remember — positioning, offers, objections, voice rules — lives here. Add a note, or let agents sync their own."
            action={
              <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
                <Plus size={14} aria-hidden="true" /> Add memory
              </Button>
            }
          />
        </div>
      ) : visible.length === 0 ? (
        <div className="st-card">
          <EmptyState
            title="No entries match those filters."
            hint="Try a different search, scope, or status."
            action={
              <Button
                variant="subtle"
                size="sm"
                onClick={() => {
                  setQuery('');
                  setScopeFilter('all');
                  setFilter('all');
                }}
              >
                Clear filters
              </Button>
            }
          />
        </div>
      ) : (
        <div className="st-memory-list">
          {visible.map((entry) => (
            <MemoryCard
              key={entry.id}
              entry={entry}
              agentName={entry.agent_id ? (agentNames.get(entry.agent_id) ?? null) : null}
              onEdit={setEditing}
            />
          ))}
        </div>
      )}

      <MemoryFormModal open={creating} onClose={() => setCreating(false)} entry={null} />
      <MemoryFormModal open={editing !== null} onClose={() => setEditing(null)} entry={editing} />
    </section>
  );
}
