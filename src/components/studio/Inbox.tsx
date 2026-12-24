// Inbox tab: work submitted by agents through POST /api/agent/submissions.
// Accepting a `task` submission creates a real task; drafts and notes are just
// acknowledged. Resolved submissions stay here for the record.

import { useMemo, useState, type FormEvent } from 'react';
import { Check, Inbox, Trash2, X } from 'lucide-react';
import { SUBMISSION_KIND_LABELS, SUBMISSION_STATUS_LABELS, timeAgo } from '../../lib/studio/format';
import type { WorkSubmission } from '../../lib/studio/types';
import { useStudio } from './context';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  IconButton,
  Input,
  Segmented,
  type BadgeTone,
  type SegmentedOption,
} from './ui';

function kindTone(kind: WorkSubmission['kind']): BadgeTone {
  if (kind === 'task') return 'gold';
  if (kind === 'draft') return 'blue';
  return 'neutral';
}

function statusTone(status: WorkSubmission['status']): BadgeTone {
  if (status === 'pending') return 'gold';
  if (status === 'accepted') return 'green';
  return 'muted';
}

function payloadString(payload: Record<string, unknown>, key: string): string | null {
  const value = payload[key];
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

function formatPayloadValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.trim() ? value : null;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.length ? value.map((v) => formatPayloadValue(v) ?? '').join(', ') : null;
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

type InboxFilter = 'pending' | 'resolved' | 'all';

function SubmissionCard({ submission }: { submission: WorkSubmission }) {
  const { data, mutate, toast } = useStudio();
  const [note, setNote] = useState('');
  const [dueDate, setDueDate] = useState(() => payloadString(submission.payload, 'due_date') ?? '');
  const [working, setWorking] = useState(false);

  const agent = submission.agent_id ? data.agents.find((a) => a.id === submission.agent_id) : null;
  const isPending = submission.status === 'pending';
  const plannedDue = payloadString(submission.payload, 'due_date');
  const payloadPlanId = payloadString(submission.payload, 'plan_id');
  const linkedPlan = payloadPlanId ? data.plans.find((p) => p.id === payloadPlanId) : null;
  const linkedTask = submission.task_id ? data.tasks.find((t) => t.id === submission.task_id) : null;

  const payloadEntries = useMemo(
    () =>
      Object.entries(submission.payload)
        .map(([key, value]) => ({ key, label: formatPayloadValue(value) }))
        .filter((entry): entry is { key: string; label: string } => entry.label !== null),
    [submission.payload],
  );

  async function resolve(action: 'accept' | 'dismiss', event?: FormEvent) {
    event?.preventDefault();
    if (working) return;
    setWorking(true);
    const body: Record<string, unknown> = { action };
    if (note.trim()) body.note = note.trim();
    if (action === 'accept' && submission.kind === 'task' && dueDate.trim()) body.due_date = dueDate.trim();
    const result = await mutate(`/submissions/${submission.id}/action`, { method: 'POST', body });
    setWorking(false);
    if (result) {
      if (action === 'accept') {
        toast(submission.kind === 'task' ? 'Accepted — task added to your list' : 'Accepted', 'success');
      } else {
        toast('Dismissed', 'info');
      }
    }
  }

  async function remove() {
    if (working) return;
    if (!window.confirm(`Delete “${submission.title}” from the inbox? This cannot be undone.`)) return;
    setWorking(true);
    const result = await mutate(`/submissions/${submission.id}`, { method: 'DELETE' });
    setWorking(false);
    if (result) toast('Submission deleted', 'info');
  }

  return (
    <article className={`st-card st-submission-card st-submission-${submission.status}`}>
      <div className="st-submission-head">
        <div className="st-submission-head-main">
          <div className="st-approval-tags">
            <Badge tone={kindTone(submission.kind)}>{SUBMISSION_KIND_LABELS[submission.kind]}</Badge>
            {!isPending ? (
              <Badge tone={statusTone(submission.status)}>{SUBMISSION_STATUS_LABELS[submission.status]}</Badge>
            ) : null}
            {agent ? <Badge tone="blue">{agent.name}</Badge> : null}
            <span className="st-approval-age">{timeAgo(submission.created_at)}</span>
          </div>
          <h2 className="st-approval-title">{submission.title}</h2>
        </div>
        {!isPending ? (
          <div className="st-approval-tools">
            <IconButton
              label={`Delete submission ${submission.title}`}
              size="sm"
              onClick={remove}
              disabled={working}
            >
              <Trash2 size={14} aria-hidden="true" />
            </IconButton>
          </div>
        ) : null}
      </div>

      {submission.body ? <p className="st-submission-body">{submission.body}</p> : null}

      {payloadEntries.length > 0 || linkedPlan ? (
        <dl className="st-submission-meta">
          {linkedPlan ? (
            <div>
              <dt>Plan</dt>
              <dd>{linkedPlan.name}</dd>
            </div>
          ) : null}
          {payloadEntries
            .filter((entry) => entry.key !== 'plan_id' || !linkedPlan)
            .map((entry) => (
              <div key={entry.key}>
                <dt>{entry.key.replace(/_/g, ' ')}</dt>
                <dd>{entry.label}</dd>
              </div>
            ))}
        </dl>
      ) : null}

      {isPending ? (
        <form className="st-approval-decision" onSubmit={(event) => resolve('accept', event)}>
          {submission.kind === 'task' ? (
            <div className="st-submission-due">
              <Field label="Due date when accepted" hint={plannedDue ? 'Agent suggested this date; adjust if needed.' : 'Optional'}>
                <Input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="st-input-date"
                />
              </Field>
            </div>
          ) : null}
          <Input
            aria-label="Optional note for the record"
            placeholder="Optional note for the record…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={2000}
          />
          <div className="st-approval-buttons">
            <Button variant="primary" type="submit" disabled={working}>
              <Check size={15} aria-hidden="true" />
              {submission.kind === 'task' ? 'Accept — add task' : 'Accept'}
            </Button>
            <Button variant="ghost" onClick={() => resolve('dismiss')} disabled={working}>
              <X size={15} aria-hidden="true" /> Dismiss
            </Button>
          </div>
        </form>
      ) : (
        <div className="st-approval-resolved">
          <div className="st-approval-record">
            {submission.resolved_at ? (
              <span>
                {SUBMISSION_STATUS_LABELS[submission.status]} {timeAgo(submission.resolved_at)}
              </span>
            ) : null}
            {submission.resolution_note ? (
              <span className="st-approval-note">“{submission.resolution_note}”</span>
            ) : null}
            {linkedTask ? <span>Tracks as task: {linkedTask.title}</span> : null}
          </div>
        </div>
      )}
    </article>
  );
}

export function InboxTab() {
  const { data, refresh, busy } = useStudio();
  const [filter, setFilter] = useState<InboxFilter>('pending');

  const counts = useMemo(
    () => ({
      pending: data.submissions.filter((s) => s.status === 'pending').length,
      resolved: data.submissions.filter((s) => s.status !== 'pending').length,
      all: data.submissions.length,
    }),
    [data.submissions],
  );

  const visible = useMemo(() => {
    const list = data.submissions.filter((submission) => {
      if (filter === 'pending') return submission.status === 'pending';
      if (filter === 'resolved') return submission.status !== 'pending';
      return true;
    });
    return [...list].sort((a, b) => {
      if (a.status === 'pending' && b.status !== 'pending') return -1;
      if (b.status === 'pending' && a.status !== 'pending') return 1;
      return b.created_at.localeCompare(a.created_at);
    });
  }, [data.submissions, filter]);

  const options: SegmentedOption<InboxFilter>[] = [
    { value: 'pending', label: 'Pending', count: counts.pending },
    { value: 'resolved', label: 'Resolved', count: counts.resolved },
    { value: 'all', label: 'All', count: counts.all },
  ];

  return (
    <section className="st-tab st-fade" aria-labelledby="st-inbox-title">
      <header className="st-page-head">
        <div>
          <p className="st-eyebrow">Work handed up by agents</p>
          <h1 id="st-inbox-title" className="st-h1">
            Inbox
          </h1>
        </div>
        <Button variant="ghost" onClick={() => void refresh()} disabled={busy}>
          Refresh
        </Button>
      </header>

      <div className="st-scroll-x">
        <Segmented options={options} value={filter} onChange={setFilter} label="Submission filter" />
      </div>

      {visible.length === 0 ? (
        <div className="st-card">
          <EmptyState
            title={
              filter === 'pending'
                ? 'No new work waiting.'
                : filter === 'resolved'
                  ? 'No resolved submissions yet.'
                  : 'The inbox is empty.'
            }
            hint={
              filter === 'pending'
                ? 'Agents post finished work with POST /api/agent/submissions. Tasks, drafts and notes land here for a yes, a no, or a due date.'
                : undefined
            }
            action={
              filter === 'resolved' && counts.all > 0 ? (
                <Button variant="subtle" size="sm" onClick={() => setFilter('pending')}>
                  <Inbox size={14} aria-hidden="true" /> Back to pending
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="st-approval-list">
          {visible.map((submission) => (
            <SubmissionCard key={submission.id} submission={submission} />
          ))}
        </div>
      )}
    </section>
  );
}
