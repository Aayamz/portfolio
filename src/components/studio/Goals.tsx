// Goals tab: goals with milestones. Milestones drive goal progress
// automatically (the server recomputes it); goals without milestones keep a
// manual percentage you can edit.

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, Flag, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import {
  GOAL_STATUS_LABELS,
  daysLabel,
  deadlineTone,
  formatDateShort,
} from '../../lib/studio/format';
import type { Goal, GoalStatus, Milestone } from '../../lib/studio/types';
import { useStudio } from './context';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  ProgressBar,
  Segmented,
  Select,
  Textarea,
  Tick,
  emptyToNull,
  type BadgeTone,
  type SegmentedOption,
} from './ui';

export function goalStatusTone(status: GoalStatus): BadgeTone {
  if (status === 'active') return 'gold';
  if (status === 'achieved') return 'green';
  if (status === 'paused') return 'blue';
  return 'muted';
}

type GoalFilter = 'active' | 'all' | 'achieved';

function GoalFormModal({
  open,
  onClose,
  goal,
}: {
  open: boolean;
  onClose: () => void;
  goal: Goal | null;
}) {
  const { mutate } = useStudio();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [status, setStatus] = useState<GoalStatus>('active');
  const [progress, setProgress] = useState('0');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(goal?.title ?? '');
    setDescription(goal?.description ?? '');
    setTargetDate(goal?.target_date ?? '');
    setStatus(goal?.status ?? 'active');
    setProgress(String(goal?.progress ?? 0));
    setSaving(false);
  }, [open, goal]);

  const manualProgress = !goal || goal.milestones.length === 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    const body: Record<string, unknown> = {
      title: title.trim(),
      description,
      target_date: emptyToNull(targetDate),
      status,
    };
    if (manualProgress) {
      body.progress = Math.max(0, Math.min(100, Math.round(Number(progress) || 0)));
    }
    const result = goal
      ? await mutate(`/goals/${goal.id}`, { method: 'PATCH', body })
      : await mutate('/goals', { method: 'POST', body });
    setSaving(false);
    if (result) onClose();
  }

  async function remove() {
    if (!goal) return;
    if (!window.confirm(`Delete goal “${goal.title}” and its milestones? This cannot be undone.`)) return;
    setSaving(true);
    const result = await mutate(`/goals/${goal.id}`, { method: 'DELETE' });
    setSaving(false);
    if (result) onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={goal ? 'Edit goal' : 'New goal'}
      footer={
        <>
          {goal ? (
            <Button variant="danger" onClick={remove} disabled={saving}>
              Delete goal
            </Button>
          ) : (
            <Button onClick={onClose} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button variant="primary" type="submit" form="st-goal-form" disabled={saving || !title.trim()}>
            {saving ? 'Saving…' : goal ? 'Save goal' : 'Add goal'}
          </Button>
        </>
      }
    >
      <form id="st-goal-form" className="st-form" onSubmit={submit}>
        <Field label="Goal">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Land 3 retainer clients"
            maxLength={300}
            required
            autoFocus
          />
        </Field>
        <div className="st-form-row">
          <Field label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value as GoalStatus)}>
              {(Object.keys(GOAL_STATUS_LABELS) as GoalStatus[]).map((key) => (
                <option key={key} value={key}>
                  {GOAL_STATUS_LABELS[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Target date" hint="Optional">
            <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </Field>
        </div>
        {manualProgress ? (
          <Field
            label="Progress (%)"
            hint={
              goal && goal.milestones.length > 0
                ? undefined
                : 'Goals with milestones track progress automatically instead.'
            }
          >
            <Input
              type="number"
              min={0}
              max={100}
              value={progress}
              onChange={(e) => setProgress(e.target.value)}
            />
          </Field>
        ) : (
          <p className="st-hint st-hint-block">
            Progress is driven by the milestones below and recomputed whenever one changes.
          </p>
        )}
        <Field label="Description">
          <Textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Why this matters, the definition of done…"
            maxLength={5000}
          />
        </Field>
      </form>
    </Modal>
  );
}

function MilestoneRow({ milestone, today }: { milestone: Milestone; today: string }) {
  const { mutate, toast } = useStudio();
  const overdue = !milestone.done && milestone.due_date !== null && milestone.due_date < today;

  async function toggle(done: boolean) {
    const result = await mutate(`/milestones/${milestone.id}`, { method: 'PATCH', body: { done } });
    if (result) {
      if (done) toast('Milestone reached', 'success');
    }
  }

  async function remove() {
    if (!window.confirm(`Delete milestone “${milestone.title}”?`)) return;
    await mutate(`/milestones/${milestone.id}`, { method: 'DELETE' });
  }

  return (
    <li className={`st-step st-milestone${milestone.done ? ' is-done' : ''}`}>
      <Tick
        checked={milestone.done}
        label={milestone.done ? `Reopen milestone ${milestone.title}` : `Complete milestone ${milestone.title}`}
        onChange={() => toggle(!milestone.done)}
      />
      <span className="st-step-title">{milestone.title}</span>
      {milestone.due_date ? (
        <span className={`st-milestone-date${overdue ? ' is-red' : ''}`}>
          <CalendarDays size={12} aria-hidden="true" />
          {formatDateShort(milestone.due_date, today)}
          {overdue ? ' · overdue' : ''}
        </span>
      ) : null}
      <IconButton label={`Delete milestone ${milestone.title}`} size="sm" onClick={remove}>
        <Trash2 size={13} aria-hidden="true" />
      </IconButton>
    </li>
  );
}

function MilestoneAddForm({ goalId }: { goalId: string }) {
  const { mutate } = useStudio();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    const result = await mutate(`/goals/${goalId}/milestones`, {
      method: 'POST',
      body: { title: title.trim(), due_date: emptyToNull(due) },
    });
    setSaving(false);
    if (result) {
      setTitle('');
      setDue('');
    }
  }

  return (
    <form className="st-inline-add st-milestone-add" onSubmit={submit}>
      <Input
        aria-label="New milestone"
        placeholder="Add a milestone…"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={300}
      />
      <Input
        type="date"
        aria-label="Milestone due date (optional)"
        value={due}
        onChange={(e) => setDue(e.target.value)}
        className="st-input-date"
      />
      <Button type="submit" variant="subtle" size="sm" disabled={!title.trim() || saving}>
        <Plus size={14} aria-hidden="true" /> Add
      </Button>
    </form>
  );
}

export function GoalsTab() {
  const { data, navigate } = useStudio();
  const [filter, setFilter] = useState<GoalFilter>('active');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const today = data.today;

  const counts = useMemo(
    () => ({
      active: data.goals.filter((g) => g.status === 'active').length,
      achieved: data.goals.filter((g) => g.status === 'achieved').length,
      all: data.goals.length,
    }),
    [data.goals],
  );

  const visible = useMemo(() => {
    const list = data.goals.filter((goal) => {
      if (filter === 'active') return goal.status === 'active' || goal.status === 'paused';
      if (filter === 'achieved') return goal.status === 'achieved';
      return true;
    });
    return [...list].sort((a, b) => {
      const ad = a.target_date ?? '9999-12-31';
      const bd = b.target_date ?? '9999-12-31';
      return ad.localeCompare(bd) || a.created_at.localeCompare(b.created_at);
    });
  }, [data.goals, filter]);

  const options: SegmentedOption<GoalFilter>[] = [
    { value: 'active', label: 'In focus', count: counts.active },
    { value: 'achieved', label: 'Achieved', count: counts.achieved },
    { value: 'all', label: 'All', count: counts.all },
  ];

  return (
    <section className="st-tab st-fade" aria-labelledby="st-goals-title">
      <header className="st-page-head">
        <div>
          <p className="st-eyebrow">Direction &amp; milestones</p>
          <h1 id="st-goals-title" className="st-h1">
            Goals
          </h1>
        </div>
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus size={16} aria-hidden="true" /> New goal
        </Button>
      </header>

      <div className="st-scroll-x">
        <Segmented options={options} value={filter} onChange={setFilter} label="Goal filter" />
      </div>

      {visible.length === 0 ? (
        <div className="st-card">
          <EmptyState
            title={filter === 'achieved' ? 'Nothing achieved yet — yet.' : 'No goals here.'}
            hint="Set a goal, break it into milestones, and tick them off as you reach them. Progress updates itself."
            action={
              <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
                <Plus size={14} aria-hidden="true" /> Add a goal
              </Button>
            }
          />
        </div>
      ) : (
        <div className="st-goals-grid">
          {visible.map((goal) => {
            const tone = deadlineTone(goal.target_date, today);
            const doneCount = goal.milestones.filter((m) => m.done).length;
            const overdueMilestones = goal.milestones.filter(
              (m) => !m.done && m.due_date !== null && m.due_date < today,
            ).length;
            return (
              <article key={goal.id} className={`st-card st-goal-card${goal.status === 'achieved' ? ' is-achieved' : ''}`}>
                <div className="st-goal-head">
                  <div className="st-goal-head-main">
                    <span className="st-goal-icon" aria-hidden="true">
                      <Target size={16} />
                    </span>
                    <div>
                      <h2 className="st-goal-title">{goal.title}</h2>
                      <div className="st-goal-meta">
                        <Badge tone={goalStatusTone(goal.status)}>{GOAL_STATUS_LABELS[goal.status]}</Badge>
                        {goal.target_date ? (
                          <span
                            className={`st-meta${tone === 'past' ? ' is-red' : tone === 'soon' ? ' is-gold' : ''}`}
                          >
                            <Flag size={12} aria-hidden="true" />
                            {formatDateShort(goal.target_date, today)} · {daysLabel(goal.target_date, today)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="st-goal-actions">
                    <IconButton label={`Edit goal ${goal.title}`} size="sm" onClick={() => setEditing(goal)}>
                      <Pencil size={14} aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>

                {goal.description ? <p className="st-goal-desc">{goal.description}</p> : null}

                <div className="st-goal-progress">
                  <div className="st-goal-progress-top">
                    <span className="st-goal-pct">{goal.progress}%</span>
                    <span className="st-muted">
                      {goal.milestones.length > 0
                        ? `${doneCount} of ${goal.milestones.length} milestones`
                        : 'Manual progress'}
                      {overdueMilestones > 0 ? ` · ${overdueMilestones} overdue` : ''}
                    </span>
                  </div>
                  <ProgressBar value={goal.progress} label={`${goal.title} progress`} />
                </div>

                {goal.milestones.length > 0 ? (
                  <ul className="st-steps st-milestones">
                    {goal.milestones.map((milestone) => (
                      <MilestoneRow key={milestone.id} milestone={milestone} today={today} />
                    ))}
                  </ul>
                ) : null}

                <MilestoneAddForm goalId={goal.id} />

                {goal.milestones.length === 0 ? (
                  <button
                    type="button"
                    className="st-link-btn"
                    onClick={() => navigate('/studio/plans')}
                  >
                    Break it into steps in Plans →
                  </button>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <GoalFormModal open={creating} onClose={() => setCreating(false)} goal={null} />
      <GoalFormModal open={editing !== null} onClose={() => setEditing(null)} goal={editing} />
    </section>
  );
}
