// Today tab — the phone-first quick-ops surface: add/tick tasks, approve or
// reject, accept or dismiss submissions, and see deadlines at a glance.

import { useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  ArrowRight,
  CalendarCheck,
  Check,
  Inbox,
  Plus,
  ShieldCheck,
  Target,
  TriangleAlert,
  Wallet,
  X,
} from 'lucide-react';
import { compareTasksByTime } from '../../lib/studio/dates';
import {
  daysLabel,
  deadlineTone,
  formatDateLong,
  formatDateShort,
  formatMoney,
  timeAgo,
  APPROVAL_CHANNEL_LABELS,
} from '../../lib/studio/format';
import type { Task } from '../../lib/studio/types';
import { useStudio } from './context';
import { TaskFormModal } from './TaskFormModal';
import { TaskMetaLine } from './TaskBits';
import { toggleTask } from './Tasks';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  ProgressBar,
  Tick,
  type BadgeTone,
} from './ui';

export function OverviewTab() {
  const { data, mutate, navigate, toast } = useStudio();
  const [quickTitle, setQuickTitle] = useState('');
  const [quickDetails, setQuickDetails] = useState(false);
  const today = data.today;

  const open = useMemo(() => data.tasks.filter((t) => !t.done), [data.tasks]);
  const dueToday = useMemo(() => open.filter((t) => t.due_date === today).sort(compareTasksByTime), [open, today]);
  const overdue = useMemo(
    () => open.filter((t) => t.due_date !== null && t.due_date < today).sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? '')),
    [open, today],
  );
  const upcoming = useMemo(
    () =>
      open
        .filter((t) => t.due_date !== null && t.due_date > today)
        .sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? ''))
        .slice(0, 4),
    [open, today],
  );
  const pendingApprovals = useMemo(() => data.approvals.filter((a) => a.status === 'pending'), [data.approvals]);
  const pendingSubs = useMemo(() => data.submissions.filter((s) => s.status === 'pending'), [data.submissions]);
  const activeGoals = useMemo(
    () => data.goals.filter((g) => g.status === 'active').sort((a, b) => (a.target_date ?? '9999').localeCompare(b.target_date ?? '9999')),
    [data.goals],
  );

  async function quickAdd(event: FormEvent) {
    event.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    setQuickTitle('');
    const result = await mutate('/tasks', { method: 'POST', body: { title, due_date: today } });
    if (result) toast('Added to today', 'success');
    else setQuickTitle(title);
  }

  async function approve(id: string) {
    const result = await mutate(`/approvals/${id}/action`, { method: 'POST', body: { action: 'approve' } });
    if (result) toast('Approved', 'success');
  }
  async function reject(id: string) {
    if (!window.confirm('Reject this draft?')) return;
    const result = await mutate(`/approvals/${id}/action`, { method: 'POST', body: { action: 'reject' } });
    if (result) toast('Rejected', 'info');
  }
  async function acceptSubmission(id: string) {
    const result = await mutate(`/submissions/${id}/action`, { method: 'POST', body: { action: 'accept' } });
    if (result) toast('Accepted', 'success');
  }
  async function dismissSubmission(id: string) {
    const result = await mutate(`/submissions/${id}/action`, { method: 'POST', body: { action: 'dismiss' } });
    if (result) toast('Dismissed', 'info');
  }

  const hour = new Date(data.now).getUTCHours();
  const istHour = (hour + 6) % 24 >= 12 ? ((hour + 6) % 24 < 17 ? 'afternoon' : 'evening') : 'morning';
  const firstName = (data.me.name || data.me.login).split(/\s+/)[0];

  return (
    <section className="st-tab st-fade" aria-labelledby="st-today-title">
      <header className="st-page-head">
        <div>
          <p className="st-eyebrow">{formatDateLong(today)} · IST</p>
          <h1 id="st-today-title" className="st-h1">
            Good {istHour}, {firstName}
          </h1>
        </div>
      </header>

      {/* Quick add — the one thing that must be effortless on a phone */}
      <form className="st-quick-add" onSubmit={quickAdd}>
        <Plus size={18} aria-hidden="true" className="st-quick-add-icon" />
        <Input
          aria-label="Add a task for today"
          placeholder="Add a task for today…"
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          maxLength={300}
          enterKeyHint="done"
        />
        <Button type="submit" variant="primary" disabled={!quickTitle.trim()}>
          Add
        </Button>
        <Button variant="ghost" onClick={() => setQuickDetails(true)} aria-label="Add task with details" className="st-quick-details">
          Details
        </Button>
      </form>

      <div className="st-stats">
        <button type="button" className="st-stat" onClick={() => navigate('/studio/tasks')}>
          <CalendarCheck size={16} aria-hidden="true" />
          <span className="st-stat-num">{dueToday.length}</span>
          <span className="st-stat-label">Due today</span>
        </button>
        <button type="button" className={`st-stat${overdue.length > 0 ? ' is-alert' : ''}`} onClick={() => navigate('/studio/tasks')}>
          <TriangleAlert size={16} aria-hidden="true" />
          <span className="st-stat-num">{overdue.length}</span>
          <span className="st-stat-label">Overdue</span>
        </button>
        <button type="button" className={`st-stat${pendingApprovals.length > 0 ? ' is-gold' : ''}`} onClick={() => navigate('/studio/approvals')}>
          <ShieldCheck size={16} aria-hidden="true" />
          <span className="st-stat-num">{pendingApprovals.length}</span>
          <span className="st-stat-label">Approvals</span>
        </button>
        <button type="button" className={`st-stat${pendingSubs.length > 0 ? ' is-gold' : ''}`} onClick={() => navigate('/studio/inbox')}>
          <Inbox size={16} aria-hidden="true" />
          <span className="st-stat-num">{pendingSubs.length}</span>
          <span className="st-stat-label">New work</span>
        </button>
      </div>

      <div className="st-overview-grid">
        <div className="st-overview-main">
          {/* Today's plan */}
          <div className="st-panel">
            <div className="st-panel-head">
              <h2 className="st-panel-title">Today</h2>
              <Button variant="ghost" size="sm" onClick={() => navigate('/studio/tasks')}>
                All tasks <ArrowRight size={14} aria-hidden="true" />
              </Button>
            </div>
            {dueToday.length === 0 && overdue.length === 0 ? (
              <EmptyState
                title="Nothing due today."
                hint="Add a task above, or pull something forward from Upcoming."
              />
            ) : (
              <ul className="st-rows">
                {dueToday.map((task) => (
                  <TodayTaskRow key={task.id} task={task} onToggle={() => toggleTask(mutate, toast, task, !task.done)} />
                ))}
              </ul>
            )}
            {overdue.length > 0 ? (
              <>
                <div className="st-group-head is-red">
                  <span>Overdue</span>
                  <span className="st-group-count">{overdue.length}</span>
                </div>
                <ul className="st-rows">
                  {overdue.map((task) => (
                    <TodayTaskRow key={task.id} task={task} onToggle={() => toggleTask(mutate, toast, task, !task.done)} showDue />
                  ))}
                </ul>
              </>
            ) : null}
            {upcoming.length > 0 ? (
              <>
                <div className="st-group-head">
                  <span>Upcoming</span>
                </div>
                <ul className="st-rows">
                  {upcoming.map((task) => (
                    <li key={task.id} className="st-row st-row-compact">
                      <span className="st-date-chip">{formatDateShort(task.due_date, today)}</span>
                      <div className="st-row-main">
                        <span className="st-row-title">{task.title}</span>
                        <TaskMetaLine task={task} plans={data.plans} today={today} showDue={false} />
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>

          {/* Waiting on you */}
          <div className="st-panel">
            <div className="st-panel-head">
              <h2 className="st-panel-title">Waiting on you</h2>
              <div className="st-panel-links">
                <Button variant="ghost" size="sm" onClick={() => navigate('/studio/approvals')}>
                  Approvals <ArrowRight size={14} aria-hidden="true" />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => navigate('/studio/inbox')}>
                  Inbox <ArrowRight size={14} aria-hidden="true" />
                </Button>
              </div>
            </div>
            {pendingApprovals.length === 0 && pendingSubs.length === 0 ? (
              <EmptyState title="Nothing waiting on your word." hint="Agent drafts and submissions land here for a quick yes or no." />
            ) : (
              <div className="st-wait-list">
                {pendingApprovals.slice(0, 3).map((approval) => (
                  <article key={approval.id} className="st-wait-item">
                    <div className="st-wait-top">
                      <Badge tone="gold">{APPROVAL_CHANNEL_LABELS[approval.channel]}</Badge>
                      <span className="st-wait-title">{approval.title}</span>
                    </div>
                    <p className="st-wait-draft">{approval.draft_text}</p>
                    <div className="st-wait-actions">
                      <Button variant="primary" size="sm" onClick={() => approve(approval.id)}>
                        <Check size={14} aria-hidden="true" /> Approve
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => reject(approval.id)}>
                        <X size={14} aria-hidden="true" /> Reject
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => navigate('/studio/approvals')}>
                        Review
                      </Button>
                    </div>
                  </article>
                ))}
                {pendingSubs.slice(0, 3).map((sub) => (
                  <article key={sub.id} className="st-wait-item">
                    <div className="st-wait-top">
                      <Badge tone="blue">{sub.kind}</Badge>
                      <span className="st-wait-title">{sub.title}</span>
                    </div>
                    {sub.body ? <p className="st-wait-draft is-clamp">{sub.body}</p> : null}
                    <div className="st-wait-actions">
                      <Button variant="primary" size="sm" onClick={() => acceptSubmission(sub.id)}>
                        <Check size={14} aria-hidden="true" /> Accept
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => dismissSubmission(sub.id)}>
                        <X size={14} aria-hidden="true" /> Dismiss
                      </Button>
                      <span className="st-wait-source">from {sub.source || 'agent'}</span>
                    </div>
                  </article>
                ))}
                {pendingApprovals.length + pendingSubs.length > 6 ? (
                  <p className="st-hint st-hint-block">+ {pendingApprovals.length + pendingSubs.length - 6} more waiting in Approvals and Inbox.</p>
                ) : null}
              </div>
            )}
          </div>
        </div>

        <aside className="st-overview-side">
          {/* Goals snapshot */}
          <div className="st-panel">
            <div className="st-panel-head">
              <h2 className="st-panel-title">
                <Target size={15} aria-hidden="true" /> Goals
              </h2>
              <Button variant="ghost" size="sm" onClick={() => navigate('/studio/goals')}>
                All goals
              </Button>
            </div>
            {activeGoals.length === 0 ? (
              <p className="st-muted st-pad">No active goals.</p>
            ) : (
              <ul className="st-mini-list">
                {activeGoals.slice(0, 3).map((goal) => {
                  const tone = deadlineTone(goal.target_date, today);
                  return (
                    <li key={goal.id} className="st-mini-item">
                      <div className="st-mini-top">
                        <span className="st-mini-title">{goal.title}</span>
                        <span className="st-mini-num">{goal.progress}%</span>
                      </div>
                      <ProgressBar value={goal.progress} label={goal.title} />
                      {goal.target_date ? (
                        <span className={`st-mini-meta${tone === 'past' ? ' is-red' : tone === 'soon' ? ' is-gold' : ''}`}>
                          {formatDateShort(goal.target_date, today)} · {daysLabel(goal.target_date, today)}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Money snapshot */}
          <div className="st-panel">
            <div className="st-panel-head">
              <h2 className="st-panel-title">
                <Wallet size={15} aria-hidden="true" /> Money targets
              </h2>
              <Button variant="ghost" size="sm" onClick={() => navigate('/studio/money')}>
                All
              </Button>
            </div>
            {data.money.length === 0 ? (
              <p className="st-muted st-pad">No money targets yet.</p>
            ) : (
              <ul className="st-mini-list">
                {data.money.map((target) => {
                  const pct = target.target_amount > 0 ? Math.min(100, Math.round((target.collected_amount / target.target_amount) * 100)) : 0;
                  const tone = deadlineTone(target.deadline, today);
                  return (
                    <li key={target.id} className="st-mini-item">
                      <div className="st-mini-top">
                        <span className="st-mini-title">{target.name}</span>
                        <span className="st-mini-num">{pct}%</span>
                      </div>
                      <ProgressBar value={pct} label={target.name} />
                      <span className={`st-mini-meta${tone === 'past' ? ' is-red' : tone === 'soon' ? ' is-gold' : ''}`}>
                        {formatMoney(target.collected_amount)} of {formatMoney(target.target_amount)}
                        {target.deadline ? ` · ${daysLabel(target.deadline, today)}` : ''}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Recent activity */}
          <div className="st-panel">
            <div className="st-panel-head">
              <h2 className="st-panel-title">
                <Activity size={15} aria-hidden="true" /> Recent activity
              </h2>
              <Button variant="ghost" size="sm" onClick={() => navigate('/studio/activity')}>
                Feed
              </Button>
            </div>
            {data.activity.length === 0 ? (
              <p className="st-muted st-pad">Activity will show up as you and your agents work.</p>
            ) : (
              <ul className="st-activity-mini">
                {data.activity.slice(0, 6).map((event) => (
                  <li key={event.id}>
                    <span className="st-activity-text">{event.summary}</span>
                    <span className="st-activity-time">{timeAgo(event.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      <TaskFormModal open={quickDetails} onClose={() => setQuickDetails(false)} defaults={{ due_date: today }} />
    </section>
  );
}

function TodayTaskRow({ task, onToggle, showDue = false }: { task: Task; onToggle: () => void; showDue?: boolean }) {
  const { data } = useStudio();
  return (
    <li className={`st-row st-task-row${task.done ? ' is-done' : ''}`}>
      <Tick checked={task.done} label={`Complete ${task.title}`} onChange={onToggle} />
      <div className="st-row-main">
        <span className="st-row-title">{task.title}</span>
        <TaskMetaLine task={task} plans={data.plans} today={data.today} showDue={showDue} />
      </div>
    </li>
  );
}

export function statusTone(status: string): BadgeTone {
  if (status === 'pending') return 'gold';
  if (status === 'approved' || status === 'accepted' || status === 'active') return 'green';
  if (status === 'rejected' || status === 'dismissed' || status === 'dropped') return 'red';
  return 'muted';
}
