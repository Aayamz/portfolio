// Approvals tab: the single place where a draft gets a yes or a no. Agents can
// only request approvals through /api/agent/approvals; every decision here is
// final until reopened.

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Copy, Pencil, Plus, RotateCcw, Send, ShieldCheck, X } from 'lucide-react';
import { APPROVAL_CHANNELS } from '../../lib/studio/types';
import type {
  Agent,
  Approval,
  ApprovalChannel,
  ApprovalStatus,
} from '../../lib/studio/types';
import {
  APPROVAL_CHANNEL_LABELS,
  APPROVAL_STATUS_LABELS,
  formatDateTimeIst,
  timeAgo,
} from '../../lib/studio/format';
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
  copyText,
  type BadgeTone,
  type SegmentedOption,
} from './ui';

function approvalStatusTone(status: ApprovalStatus): BadgeTone {
  if (status === 'pending') return 'gold';
  if (status === 'approved') return 'green';
  if (status === 'rejected') return 'red';
  return 'blue';
}

type ApprovalFilter = 'pending' | 'decided' | 'all';

function ApprovalFormModal({
  open,
  onClose,
  approval,
}: {
  open: boolean;
  onClose: () => void;
  approval: Approval | null;
}) {
  const { data, mutate } = useStudio();
  const [title, setTitle] = useState('');
  const [channel, setChannel] = useState<ApprovalChannel>('email');
  const [targetRef, setTargetRef] = useState('');
  const [draftText, setDraftText] = useState('');
  const [agentId, setAgentId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(approval?.title ?? '');
    setChannel(approval?.channel ?? 'email');
    setTargetRef(approval?.target_ref ?? '');
    setDraftText(approval?.draft_text ?? '');
    setAgentId(approval?.agent_id ?? '');
    setSaving(false);
  }, [open, approval]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !draftText.trim() || saving) return;
    setSaving(true);
    let result: unknown;
    if (approval) {
      result = await mutate(`/approvals/${approval.id}`, {
        method: 'PATCH',
        body: { title: title.trim(), channel, target_ref: targetRef, draft_text: draftText },
      });
    } else {
      result = await mutate('/approvals', {
        method: 'POST',
        body: {
          title: title.trim(),
          channel,
          target_ref: targetRef,
          draft_text: draftText,
          ...(agentId ? { agent_id: agentId } : {}),
        },
      });
    }
    setSaving(false);
    if (result) onClose();
  }

  async function remove() {
    if (!approval) return;
    if (!window.confirm(`Delete approval “${approval.title}”? This cannot be undone.`)) return;
    setSaving(true);
    const result = await mutate(`/approvals/${approval.id}`, { method: 'DELETE' });
    setSaving(false);
    if (result) onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={approval ? 'Edit draft' : 'New approval'}
      description={
        approval
          ? undefined
          : 'Write a draft yourself or queue one for your own review. Agent-requested approvals arrive here automatically.'
      }
      footer={
        <>
          {approval ? (
            <Button variant="danger" onClick={remove} disabled={saving}>
              Delete
            </Button>
          ) : (
            <Button onClick={onClose} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button
            variant="primary"
            type="submit"
            form="st-approval-form"
            disabled={saving || !title.trim() || !draftText.trim()}
          >
            {saving ? 'Saving…' : approval ? 'Save draft' : 'Queue for approval'}
          </Button>
        </>
      }
    >
      <form id="st-approval-form" className="st-form" onSubmit={submit}>
        <Field label="Title">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Follow-up to Meera at Kama Ayurveda"
            maxLength={300}
            required
            autoFocus
          />
        </Field>
        <div className="st-form-row">
          <Field label="Channel">
            <Select value={channel} onChange={(e) => setChannel(e.target.value as ApprovalChannel)}>
              {APPROVAL_CHANNELS.map((key) => (
                <option key={key} value={key}>
                  {APPROVAL_CHANNEL_LABELS[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="To / target" hint="Email, profile URL, or anything that tells you where this goes.">
            <Input
              value={targetRef}
              onChange={(e) => setTargetRef(e.target.value)}
              placeholder="name@company.com or linkedin.com/in/…"
              maxLength={300}
            />
          </Field>
        </div>
        {!approval && data.agents.length > 0 ? (
          <Field label="Requested by agent" hint="Optional — credit an agent so it can read back the decision.">
            <Select value={agentId} onChange={(e) => setAgentId(e.target.value)}>
              <option value="">No agent (mine)</option>
              {data.agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label="Draft">
          <Textarea
            rows={9}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder="Paste the exact message that will go out…"
            maxLength={50_000}
            required
          />
        </Field>
      </form>
    </Modal>
  );
}

function ApprovalCard({
  approval,
  agents,
  onEdit,
}: {
  approval: Approval;
  agents: Agent[];
  onEdit: (approval: Approval) => void;
}) {
  const { mutate, toast } = useStudio();
  const [note, setNote] = useState('');
  const [working, setWorking] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const agent = approval.agent_id ? agents.find((a) => a.id === approval.agent_id) : null;
  const isPending = approval.status === 'pending';
  const longDraft = approval.draft_text.length > 420 || approval.draft_text.split('\n').length > 8;

  async function act(action: 'approve' | 'reject' | 'sent' | 'reopen') {
    if (working) return;
    setWorking(true);
    const body: Record<string, unknown> = { action };
    if (note.trim() && (action === 'approve' || action === 'reject' || action === 'reopen')) {
      body.note = note.trim();
    }
    const result = await mutate(`/approvals/${approval.id}/action`, { method: 'POST', body });
    setWorking(false);
    if (result) {
      if (action === 'approve') toast('Approved — ready to send', 'success');
      else if (action === 'reject') toast('Rejected', 'info');
      else if (action === 'sent') toast('Marked as sent', 'success');
      else toast('Reopened for review', 'info');
      if (action === 'approve') setNote('');
    }
  }

  async function copyDraft() {
    const ok = await copyText(approval.draft_text);
    toast(ok ? 'Draft copied' : 'Could not copy — select the text manually', ok ? 'success' : 'error');
  }

  async function remove() {
    if (!window.confirm(`Delete approval “${approval.title}”? This cannot be undone.`)) return;
    setWorking(true);
    const result = await mutate(`/approvals/${approval.id}`, { method: 'DELETE' });
    setWorking(false);
    if (result) toast('Approval deleted', 'info');
  }

  return (
    <article className={`st-card st-approval-card st-approval-${approval.status}`}>
      <div className="st-approval-head">
        <div className="st-approval-head-main">
          <div className="st-approval-tags">
            <Badge tone={approvalStatusTone(approval.status)}>{APPROVAL_STATUS_LABELS[approval.status]}</Badge>
            <Badge tone="neutral">{APPROVAL_CHANNEL_LABELS[approval.channel]}</Badge>
            {agent ? <Badge tone="blue">{agent.name}</Badge> : null}
            <span className="st-approval-age">{timeAgo(approval.created_at)}</span>
          </div>
          <h2 className="st-approval-title">{approval.title}</h2>
          {approval.target_ref ? (
            <p className="st-approval-target">
              <span className="st-muted">To</span> {approval.target_ref}
            </p>
          ) : null}
        </div>
        <div className="st-approval-tools">
          <IconButton label={`Copy draft for ${approval.title}`} size="sm" onClick={copyDraft}>
            <Copy size={14} aria-hidden="true" />
          </IconButton>
          {isPending ? (
            <IconButton label={`Edit approval ${approval.title}`} size="sm" onClick={() => onEdit(approval)}>
              <Pencil size={14} aria-hidden="true" />
            </IconButton>
          ) : null}
          <IconButton label={`Delete approval ${approval.title}`} size="sm" onClick={remove} disabled={working}>
            <X size={14} aria-hidden="true" />
          </IconButton>
        </div>
      </div>

      <div className={`st-draft-wrap${longDraft && !expanded ? ' is-clamped' : ''}`}>
        <pre className="st-draft">{approval.draft_text}</pre>
        {longDraft ? (
          <button type="button" className="st-link-btn st-draft-toggle" onClick={() => setExpanded((v) => !v)}>
            {expanded ? 'Show less' : 'Show full draft'}
          </button>
        ) : null}
      </div>

      {isPending ? (
        <div className="st-approval-decision">
          <Input
            aria-label="Optional decision note"
            placeholder="Optional note for the record…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={2000}
          />
          <div className="st-approval-buttons">
            <Button variant="primary" onClick={() => act('approve')} disabled={working}>
              <Check size={15} aria-hidden="true" /> Approve
            </Button>
            <Button variant="danger" onClick={() => act('reject')} disabled={working}>
              <X size={15} aria-hidden="true" /> Reject
            </Button>
            <span className="st-hint">Approve, send it yourself, then mark it sent.</span>
          </div>
        </div>
      ) : (
        <div className="st-approval-resolved">
          <div className="st-approval-record">
            {approval.decided_at ? (
              <span>
                Decided {formatDateTimeIst(approval.decided_at)} IST
                {approval.sent_at ? ` · sent ${timeAgo(approval.sent_at)}` : ''}
              </span>
            ) : null}
            {approval.decision_note ? (
              <span className="st-approval-note">“{approval.decision_note}”</span>
            ) : null}
          </div>
          <div className="st-approval-buttons">
            {approval.status === 'approved' ? (
              <Button variant="primary" size="sm" onClick={() => act('sent')} disabled={working}>
                <Send size={14} aria-hidden="true" /> Mark sent
              </Button>
            ) : null}
            {approval.status === 'rejected' ? (
              <Button variant="subtle" size="sm" onClick={() => act('approve')} disabled={working}>
                <Check size={14} aria-hidden="true" /> Approve anyway
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" onClick={() => act('reopen')} disabled={working}>
              <RotateCcw size={14} aria-hidden="true" /> Reopen
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}

export function ApprovalsTab() {
  const { data } = useStudio();
  const [filter, setFilter] = useState<ApprovalFilter>('pending');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Approval | null>(null);

  const counts = useMemo(
    () => ({
      pending: data.approvals.filter((a) => a.status === 'pending').length,
      decided: data.approvals.filter((a) => a.status !== 'pending').length,
      all: data.approvals.length,
    }),
    [data.approvals],
  );

  const visible = useMemo(() => {
    const list = data.approvals.filter((approval) => {
      if (filter === 'pending') return approval.status === 'pending';
      if (filter === 'decided') return approval.status !== 'pending';
      return true;
    });
    return [...list].sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (b.status === 'pending' && a.status !== 'pending') return 1;
      return b.created_at.localeCompare(a.created_at);
    });
  }, [data.approvals, filter]);

  const options: SegmentedOption<ApprovalFilter>[] = [
    { value: 'pending', label: 'Pending', count: counts.pending },
    { value: 'decided', label: 'Decided', count: counts.decided },
    { value: 'all', label: 'All', count: counts.all },
  ];

  return (
    <section className="st-tab st-fade" aria-labelledby="st-approvals-title">
      <header className="st-page-head">
        <div>
          <p className="st-eyebrow">Yes or no, nothing in between</p>
          <h1 id="st-approvals-title" className="st-h1">
            Approvals
          </h1>
        </div>
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus size={16} aria-hidden="true" /> New approval
        </Button>
      </header>

      <div className="st-scroll-x">
        <Segmented options={options} value={filter} onChange={setFilter} label="Approval filter" />
      </div>

      {visible.length === 0 ? (
        <div className="st-card">
          <EmptyState
            title={
              filter === 'pending'
                ? 'Nothing waiting on your approval.'
                : filter === 'decided'
                  ? 'No decisions recorded yet.'
                  : 'No approvals yet.'
            }
            hint={
              filter === 'pending'
                ? 'When an agent requests approval (POST /api/agent/approvals) or you queue a draft, it lands here — and pings your phone.'
                : undefined
            }
            action={
              filter === 'pending' ? (
                <Button variant="subtle" size="sm" onClick={() => setCreating(true)}>
                  <ShieldCheck size={14} aria-hidden="true" /> Queue a draft
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="st-approval-list">
          {visible.map((approval) => (
            <ApprovalCard key={approval.id} approval={approval} agents={data.agents} onEdit={setEditing} />
          ))}
        </div>
      )}

      <ApprovalFormModal open={creating} onClose={() => setCreating(false)} approval={null} />
      <ApprovalFormModal open={editing !== null} onClose={() => setEditing(null)} approval={editing} />
    </section>
  );
}
