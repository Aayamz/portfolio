// Agents tab: the roster of agents that can call the studio API. Creating an
// agent mints a bearer token (shown once); tokens can be rotated, agents paused
// (which blocks their token) or removed. Tokens are stored hashed server-side.

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Bot, Copy, Pencil, Plus, Power, RefreshCw, Trash2 } from 'lucide-react';
import { PRESENCE_LABELS, formatDateShort, presenceCopy, timeAgo } from '../../lib/studio/format';
import type { Agent } from '../../lib/studio/types';
import { useStudio } from './context';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  Textarea,
  copyText,
  type BadgeTone,
} from './ui';

const AGENT_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,30}$/;

function presenceTone(presence: Agent['presence']): BadgeTone {
  if (presence === 'online') return 'green';
  if (presence === 'idle') return 'gold';
  return 'muted';
}

function AgentFormModal({
  open,
  onClose,
  agent,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  agent: Agent | null;
  onCreated: (token: string, name: string) => void;
}) {
  const { mutate } = useStudio();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [role, setRole] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(agent?.name ?? '');
    setSlug('');
    setRole(agent?.role ?? '');
    setDescription(agent?.description ?? '');
    setSaving(false);
  }, [open, agent]);

  const slugTouched = slug.trim().length > 0;
  const slugOk = !slugTouched || AGENT_SLUG_RE.test(slug.trim());
  const canSave = name.trim().length > 0 && role.trim().length > 0 && slugOk && !saving;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    if (agent) {
      const result = await mutate<{ agent: Agent }>(`/agents/${agent.id}`, {
        method: 'PATCH',
        body: {
          name: name.trim(),
          role: role.trim(),
          description: description.trim(),
        },
      });
      setSaving(false);
      if (result) onClose();
      return;
    }

    const body: Record<string, unknown> = {
      name: name.trim(),
      role: role.trim(),
      description: description.trim(),
    };
    if (slugTouched) body.slug = slug.trim();
    const result = await mutate<{ agent: Agent; token: string }>('/agents', { method: 'POST', body });
    setSaving(false);
    if (result) {
      onClose();
      onCreated(result.token, result.agent.name);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={agent ? `Edit ${agent.name}` : 'New agent'}
      description={
        agent
          ? 'Update how this agent is described in the roster. Its token and status stay unchanged.'
          : 'The agent gets a bearer token once, shown after creation. Only its hash is stored.'
      }
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="st-agent-form" disabled={!canSave}>
            {saving ? 'Saving…' : agent ? 'Save changes' : 'Create agent'}
          </Button>
        </>
      }
    >
      <form id="st-agent-form" className="st-form" onSubmit={submit}>
        <div className="st-form-row">
          <Field label="Name" hint="Shown across the studio and in activity.">
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Outreach Scout"
              maxLength={80}
              required
              autoFocus
            />
          </Field>
          <Field label="Role" hint="Short description of what this agent does.">
            <Input
              value={role}
              onChange={(event) => setRole(event.target.value)}
              placeholder="e.g. Finds prospects and drafts outreach"
              maxLength={120}
              required
            />
          </Field>
        </div>
        {agent ? (
          <Field label="Slug" hint="The slug is fixed once an agent is created.">
            <Input value={agent.slug} readOnly disabled aria-label="Agent slug (read only)" />
          </Field>
        ) : (
          <Field
            label="Slug (optional)"
            hint={
              slugTouched && !slugOk
                ? 'Use 2–31 lowercase letters, digits or hyphens, starting with a letter or digit.'
                : 'Used in API examples. Leave blank to derive one from the name.'
            }
          >
            <Input
              value={slug}
              onChange={(event) => setSlug(event.target.value.toLowerCase())}
              placeholder="outreach-scout"
              maxLength={31}
              spellCheck={false}
            />
          </Field>
        )}
        <Field label="Description" hint="Optional notes about this agent's scope and limits.">
          <Textarea
            rows={4}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What should this agent handle, and what needs your approval?"
            maxLength={1000}
          />
        </Field>
      </form>
    </Modal>
  );
}

function AgentCard({
  agent,
  onEdit,
  onToken,
}: {
  agent: Agent;
  onEdit: (agent: Agent) => void;
  onToken: (token: string, name: string) => void;
}) {
  const { mutate, toast } = useStudio();
  const [working, setWorking] = useState(false);

  async function toggleActive() {
    if (working) return;
    setWorking(true);
    const next = !agent.active;
    const result = await mutate<{ agent: Agent }>(`/agents/${agent.id}`, {
      method: 'PATCH',
      body: { active: next },
    });
    setWorking(false);
    if (result) toast(next ? `${agent.name} enabled` : `${agent.name} paused`, next ? 'success' : 'info');
  }

  async function rotate() {
    if (working) return;
    if (!window.confirm(`Rotate ${agent.name}'s token? Its current token stops working immediately.`)) return;
    setWorking(true);
    const result = await mutate<{ agent: Agent; token: string }>(`/agents/${agent.id}/token`, { method: 'POST' });
    setWorking(false);
    if (result) {
      onToken(result.token, agent.name);
      toast('Token rotated; previous token is now invalid', 'success');
    }
  }

  async function remove() {
    if (working) return;
    if (!window.confirm(`Remove ${agent.name}? Its token stops working and it disappears from the roster.`)) return;
    setWorking(true);
    const result = await mutate<{ ok: true; id: string }>(`/agents/${agent.id}`, { method: 'DELETE' });
    setWorking(false);
    if (result) toast(`${agent.name} removed`, 'info');
  }

  return (
    <article className={`st-card st-agent-card${agent.active ? '' : ' is-paused'}`}>
      <div className="st-agent-head">
        <div className="st-agent-head-main">
          <span className="st-goal-icon" aria-hidden="true">
            <Bot size={16} />
          </span>
          <div>
            <h2 className="st-agent-name">{agent.name}</h2>
            <p className="st-agent-role">
              {agent.role} <code className="st-inline-code">{agent.slug}</code>
            </p>
          </div>
        </div>
        <div className="st-agent-tags">
          <Badge tone={presenceTone(agent.presence)}>{PRESENCE_LABELS[agent.presence]}</Badge>
          {agent.active ? <Badge tone="green">Active</Badge> : <Badge tone="muted">Paused</Badge>}
        </div>
      </div>

      {agent.description ? <p className="st-agent-desc">{agent.description}</p> : null}

      <dl className="st-agent-meta">
        <div>
          <dt>Last seen</dt>
          <dd title={agent.last_seen_at ? timeAgo(agent.last_seen_at) : undefined}>
            {presenceCopy(agent.last_seen_at)}
          </dd>
        </div>
        <div>
          <dt>Token</dt>
          <dd>
            {agent.has_token ? (
              <code className="st-mono">{agent.token_prefix ? `${agent.token_prefix}…` : 'issued'}</code>
            ) : (
              <span className="st-muted">none</span>
            )}
          </dd>
        </div>
        <div>
          <dt>Added</dt>
          <dd>{formatDateShort(agent.created_at.slice(0, 10))}</dd>
        </div>
      </dl>

      {agent.heartbeat_summary ? <p className="st-agent-heartbeat">{agent.heartbeat_summary}</p> : null}

      <div className="st-agent-actions">
        <Button size="sm" onClick={() => onEdit(agent)} disabled={working}>
          <Pencil size={14} aria-hidden="true" /> Edit
        </Button>
        <Button size="sm" onClick={() => void rotate()} disabled={working}>
          <RefreshCw size={14} aria-hidden="true" /> Rotate token
        </Button>
        <Button size="sm" variant={agent.active ? 'subtle' : 'primary'} onClick={() => void toggleActive()} disabled={working}>
          <Power size={14} aria-hidden="true" /> {agent.active ? 'Pause' : 'Enable'}
        </Button>
        <Button size="sm" variant="danger" onClick={() => void remove()} disabled={working}>
          <Trash2 size={14} aria-hidden="true" /> Remove
        </Button>
      </div>
    </article>
  );
}

export function AgentsTab() {
  const { data, toast } = useStudio();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Agent | null>(null);
  const [issued, setIssued] = useState<{ token: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const agents = useMemo(
    () => [...data.agents].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)),
    [data.agents],
  );
  const activeCount = agents.filter((agent) => agent.active).length;
  const onlineCount = agents.filter((agent) => agent.presence === 'online').length;

  useEffect(() => {
    if (issued) setCopied(false);
  }, [issued]);

  function revealToken(token: string, name: string) {
    setIssued({ token, name });
  }

  async function copyToken() {
    if (!issued) return;
    const ok = await copyText(issued.token);
    if (ok) {
      setCopied(true);
      toast('Token copied', 'success');
    } else {
      toast('Could not copy automatically. Select the token and copy it manually.', 'error');
    }
  }

  return (
    <section className="st-tab st-fade" aria-labelledby="st-agents-title">
      <header className="st-page-head">
        <div>
          <p className="st-eyebrow">Roster &amp; access</p>
          <h1 id="st-agents-title" className="st-h1">
            Agents
          </h1>
        </div>
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus size={16} aria-hidden="true" /> New agent
        </Button>
      </header>

      {agents.length > 0 ? (
        <div className="st-stats st-agent-stats">
          <div className="st-stat">
            <span className="st-stat-num">{agents.length}</span>
            <span className="st-stat-label">Agents on roster</span>
          </div>
          <div className="st-stat">
            <span className="st-stat-num">{activeCount}</span>
            <span className="st-stat-label">Active</span>
          </div>
          <div className={`st-stat${onlineCount > 0 ? ' is-gold' : ''}`}>
            <span className="st-stat-num">{onlineCount}</span>
            <span className="st-stat-label">Online now</span>
          </div>
        </div>
      ) : null}

      {agents.length === 0 ? (
        <div className="st-card">
          <EmptyState
            title="No agents yet."
            hint="Create an agent to mint a bearer token for /api/agent/*. Agents can submit work, request approvals and sync memory, but they can never approve or send anything themselves."
            action={
              <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
                <Plus size={14} aria-hidden="true" /> Add your first agent
              </Button>
            }
          />
        </div>
      ) : (
        <div className="st-agents-grid">
          {agents.map((agent) => (
            <AgentCard key={agent.id} agent={agent} onEdit={setEditing} onToken={revealToken} />
          ))}
        </div>
      )}

      <AgentFormModal open={creating} onClose={() => setCreating(false)} agent={null} onCreated={revealToken} />
      <AgentFormModal open={editing !== null} onClose={() => setEditing(null)} agent={editing} onCreated={revealToken} />

      <Modal
        open={issued !== null}
        onClose={() => setIssued(null)}
        title="Agent token"
        description={
          issued
            ? `Copy the bearer token for ${issued.name} now. It is stored hashed and will not be shown again.`
            : undefined
        }
        footer={
          <Button variant="primary" onClick={() => setIssued(null)}>
            Done
          </Button>
        }
      >
        {issued ? (
          <div className="st-token">
            <code className="st-token-value" aria-label={`Bearer token for ${issued.name}`}>
              {issued.token}
            </code>
            <Button variant="primary" size="sm" onClick={() => void copyToken()}>
              <Copy size={14} aria-hidden="true" /> {copied ? 'Copied' : 'Copy token'}
            </Button>
            <p className="st-hint">
              Send it as <code className="st-inline-code">Authorization: Bearer &lt;token&gt;</code> to{' '}
              <code className="st-inline-code">/api/agent/*</code>. If you lose it, rotate the token to mint a new one.
            </p>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
