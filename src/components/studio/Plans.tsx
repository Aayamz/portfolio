// Plans tab: projects with inline steps plus linked tasks (tasks.plan_id).
// Linked tasks still live in Today whenever they have a due date.

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowLeft, CalendarDays, Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { daysLabel, formatDateShort, PLAN_STATUS_LABELS } from '../../lib/studio/format';
import type { Plan, PlanStatus } from '../../lib/studio/types';
import { useStudio } from './context';
import { TaskFormModal } from './TaskFormModal';
import { TaskMetaLine } from './TaskBits';
import { toggleTask } from './Tasks';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  ProgressBar,
  Select,
  Textarea,
  Tick,
  emptyToNull,
  type BadgeTone,
} from './ui';

export function planStatusTone(status: PlanStatus): BadgeTone {
  if (status === 'active') return 'gold';
  if (status === 'done') return 'green';
  if (status === 'on_hold') return 'blue';
  return 'muted';
}

function PlanFormModal({ open, onClose, plan, onCreated }: { open: boolean; onClose: () => void; plan: Plan | null; onCreated?: (id: string) => void }) {
  const { mutate } = useStudio();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<PlanStatus>('active');
  const [targetDate, setTargetDate] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(plan?.name ?? '');
    setDescription(plan?.description ?? '');
    setStatus(plan?.status ?? 'active');
    setTargetDate(plan?.target_date ?? '');
    setSaving(false);
  }, [open, plan]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    const body = { name: name.trim(), description, status, target_date: emptyToNull(targetDate) };
    const result = plan
      ? await mutate<Plan>(`/plans/${plan.id}`, { method: 'PATCH', body })
      : await mutate<Plan>('/plans', { method: 'POST', body });
    setSaving(false);
    if (result) {
      if (!plan && onCreated) onCreated(result.id);
      onClose();
    }
  }

  async function remove() {
    if (!plan) return;
    if (!window.confirm(`Delete plan “${plan.name}”? Its steps are removed; linked tasks stay and become unlinked.`)) return;
    setSaving(true);
    const result = await mutate(`/plans/${plan.id}`, { method: 'DELETE' });
    setSaving(false);
    if (result) onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={plan ? 'Edit plan' : 'New plan'}
      description="A plan is a project with steps. Link tasks to it when they need a date in Today."
      footer={
        <>
          {plan ? (
            <Button variant="danger" onClick={remove} disabled={saving}>
              Delete plan
            </Button>
          ) : (
            <Button onClick={onClose} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button variant="primary" type="submit" form="st-plan-form" disabled={saving || !name.trim()}>
            {saving ? 'Saving…' : plan ? 'Save plan' : 'Create plan'}
          </Button>
        </>
      }
    >
      <form id="st-plan-form" className="st-form" onSubmit={submit}>
        <Field label="Plan name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. First dashboard client" maxLength={200} required autoFocus />
        </Field>
        <div className="st-form-row">
          <Field label="Status">
            <Select value={status} onChange={(e) => setStatus(e.target.value as PlanStatus)}>
              {(Object.keys(PLAN_STATUS_LABELS) as PlanStatus[]).map((key) => (
                <option key={key} value={key}>
                  {PLAN_STATUS_LABELS[key]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Target date" hint="Optional">
            <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          </Field>
        </div>
        <Field label="Description">
          <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Outcome, scope, constraints…" maxLength={5000} />
        </Field>
      </form>
    </Modal>
  );
}

export function PlansTab() {
  const { data, mutate, toast } = useStudio();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Plan | null>(null);
  const [stepTitle, setStepTitle] = useState('');
  const [linkedTitle, setLinkedTitle] = useState('');
  const [linkedDue, setLinkedDue] = useState('');
  const [linkedTaskModal, setLinkedTaskModal] = useState(false);

  const plans = data.plans;
  const active = selectedId ? plans.find((p) => p.id === selectedId) ?? null : plans[0] ?? null;

  const linkedTasks = useMemo(
    () => (active ? data.tasks.filter((t) => t.plan_id === active.id) : []),
    [active, data.tasks],
  );

  async function addStep(event: FormEvent) {
    event.preventDefault();
    if (!active || !stepTitle.trim()) return;
    const title = stepTitle.trim();
    setStepTitle('');
    await mutate(`/plans/${active.id}/steps`, { method: 'POST', body: { title } });
  }

  async function addLinkedTask(event: FormEvent) {
    event.preventDefault();
    if (!active || !linkedTitle.trim()) return;
    const title = linkedTitle.trim();
    const body = { title, plan_id: active.id, due_date: emptyToNull(linkedDue) };
    setLinkedTitle('');
    setLinkedDue('');
    const result = await mutate('/tasks', { method: 'POST', body });
    if (result) toast('Linked task added', 'success');
  }

  async function changeStatus(plan: Plan, status: PlanStatus) {
    await mutate(`/plans/${plan.id}`, { method: 'PATCH', body: { status } });
  }

  const stepsDone = active ? active.steps.filter((s) => s.done).length : 0;
  const pct = active && active.steps.length > 0 ? (stepsDone / active.steps.length) * 100 : 0;

  return (
    <section className="st-tab st-fade" aria-labelledby="st-plans-title">
      <header className="st-page-head">
        <div>
          <p className="st-eyebrow">Projects with steps</p>
          <h1 id="st-plans-title" className="st-h1">
            Plans
          </h1>
        </div>
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus size={16} aria-hidden="true" /> New plan
        </Button>
      </header>

      {plans.length === 0 ? (
        <div className="st-card">
          <EmptyState
            title="No plans yet."
            hint="A plan is a project with steps — break a goal into inline steps, then link dated tasks to it so they show up in Today."
            action={
              <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
                <Plus size={14} aria-hidden="true" /> Create the first plan
              </Button>
            }
          />
        </div>
      ) : (
        <div className="st-plans-grid">
          <div className={`st-plan-list${selectedId ? ' has-selection' : ''}`}>
            {plans.map((plan) => {
              const done = plan.steps.filter((s) => s.done).length;
              const linked = data.tasks.filter((t) => t.plan_id === plan.id).length;
              const isActive = active?.id === plan.id;
              return (
                <button
                  key={plan.id}
                  type="button"
                  className={`st-plan-card${isActive ? ' is-active' : ''}`}
                  onClick={() => setSelectedId(plan.id)}
                >
                  <span className="st-plan-card-top">
                    <span className="st-plan-card-name">{plan.name}</span>
                    <Badge tone={planStatusTone(plan.status)}>{PLAN_STATUS_LABELS[plan.status]}</Badge>
                  </span>
                  <span className="st-plan-card-meta">
                    {done}/{plan.steps.length} steps
                    {linked > 0 ? ` · ${linked} linked task${linked === 1 ? '' : 's'}` : ''}
                    {plan.target_date ? ` · ${formatDateShort(plan.target_date, data.today)}` : ''}
                  </span>
                  <ProgressBar value={plan.steps.length ? (done / plan.steps.length) * 100 : 0} label={`${plan.name} steps`} />
                </button>
              );
            })}
          </div>

          {active ? (
            <div className={`st-plan-detail${selectedId ? ' is-open' : ''}`}>
              <div className="st-card st-plan-panel">
                <div className="st-plan-head">
                  <div className="st-plan-head-main">
                    <Button variant="ghost" size="sm" className="st-plan-back" onClick={() => setSelectedId(null)}>
                      <ArrowLeft size={14} aria-hidden="true" /> Plans
                    </Button>
                    <h2 className="st-plan-title">{active.name}</h2>
                    <div className="st-plan-meta">
                      <Badge tone={planStatusTone(active.status)}>{PLAN_STATUS_LABELS[active.status]}</Badge>
                      {active.target_date ? (
                        <span className="st-meta">
                          <CalendarDays size={12} aria-hidden="true" />
                          {formatDateShort(active.target_date, data.today)} · {daysLabel(active.target_date, data.today)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="st-plan-head-actions">
                    <Select
                      aria-label={`Change status of ${active.name}`}
                      value={active.status}
                      onChange={(e) => changeStatus(active, e.target.value as PlanStatus)}
                      className="st-select-compact"
                    >
                      {(Object.keys(PLAN_STATUS_LABELS) as PlanStatus[]).map((key) => (
                        <option key={key} value={key}>
                          {PLAN_STATUS_LABELS[key]}
                        </option>
                      ))}
                    </Select>
                    <IconButton label="Edit plan" onClick={() => setEditing(active)}>
                      <Pencil size={15} aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
                {active.description ? <p className="st-plan-desc">{active.description}</p> : null}

                <div className="st-plan-section">
                  <div className="st-plan-section-head">
                    <h3 className="st-subtitle">Steps</h3>
                    <span className="st-muted">
                      {stepsDone} of {active.steps.length} done
                    </span>
                  </div>
                  <ProgressBar value={pct} label="Plan steps progress" />
                  {active.steps.length === 0 ? (
                    <p className="st-muted st-plan-hint">No steps yet. Add the first step below.</p>
                  ) : (
                    <ul className="st-steps">
                      {active.steps.map((step) => (
                        <li key={step.id} className={`st-step${step.done ? ' is-done' : ''}`}>
                          <Tick
                            checked={step.done}
                            label={step.done ? `Reopen step ${step.title}` : `Complete step ${step.title}`}
                            onChange={() => mutate(`/plan-steps/${step.id}`, { method: 'PATCH', body: { done: !step.done } })}
                          />
                          <span className="st-step-title">{step.title}</span>
                          <IconButton
                            label={`Delete step ${step.title}`}
                            size="sm"
                            onClick={() => mutate(`/plan-steps/${step.id}`, { method: 'DELETE' })}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </IconButton>
                        </li>
                      ))}
                    </ul>
                  )}
                  <form className="st-inline-add" onSubmit={addStep}>
                    <Input
                      aria-label="New step"
                      placeholder="Add a step…"
                      value={stepTitle}
                      onChange={(e) => setStepTitle(e.target.value)}
                      maxLength={300}
                    />
                    <Button type="submit" variant="subtle" disabled={!stepTitle.trim()}>
                      <Plus size={14} aria-hidden="true" /> Step
                    </Button>
                  </form>
                </div>
              </div>

              <div className="st-card st-plan-panel">
                <div className="st-plan-section-head">
                  <h3 className="st-subtitle">Linked tasks</h3>
                  <div className="st-plan-links">
                    <Button variant="ghost" size="sm" onClick={() => setLinkedTaskModal(true)}>
                      <Plus size={14} aria-hidden="true" /> Detailed task
                    </Button>
                  </div>
                </div>
                <p className="st-muted st-plan-hint">
                  Tasks linked to this plan also appear in <strong>Today</strong> when they have a due date.
                </p>
                {linkedTasks.length === 0 ? (
                  <p className="st-muted st-plan-hint">No tasks linked yet. Add one below with or without a due date.</p>
                ) : (
                  <ul className="st-rows st-rows-inset">
                    {linkedTasks.map((task) => (
                      <li key={task.id} className={`st-row st-task-row${task.done ? ' is-done' : ''}`}>
                        <Tick
                          checked={task.done}
                          label={task.done ? `Reopen ${task.title}` : `Complete ${task.title}`}
                          onChange={() => toggleTask(mutate, toast, task, !task.done)}
                        />
                        <div className="st-row-main">
                          <span className="st-row-title">{task.title}</span>
                          <TaskMetaLine task={task} plans={data.plans} today={data.today} showDue />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <form className="st-inline-add" onSubmit={addLinkedTask}>
                  <Input
                    aria-label="New linked task"
                    placeholder="Add a linked task…"
                    value={linkedTitle}
                    onChange={(e) => setLinkedTitle(e.target.value)}
                    maxLength={300}
                  />
                  <Input
                    type="date"
                    aria-label="Linked task due date (optional)"
                    value={linkedDue}
                    onChange={(e) => setLinkedDue(e.target.value)}
                    className="st-input-date"
                  />
                  <Button type="submit" variant="subtle" disabled={!linkedTitle.trim()}>
                    <Check size={14} aria-hidden="true" /> Add
                  </Button>
                </form>
              </div>
            </div>
          ) : null}
        </div>
      )}

      <PlanFormModal
        open={creating}
        onClose={() => setCreating(false)}
        plan={null}
        onCreated={(id) => {
          setSelectedId(id);
          toast('Plan created', 'success');
        }}
      />
      <PlanFormModal open={editing !== null} onClose={() => setEditing(null)} plan={editing} />
      {active ? (
        <TaskFormModal
          open={linkedTaskModal}
          onClose={() => setLinkedTaskModal(false)}
          defaults={{ plan_id: active.id, due_date: active.target_date ?? '' }}
        />
      ) : null}
    </section>
  );
}
