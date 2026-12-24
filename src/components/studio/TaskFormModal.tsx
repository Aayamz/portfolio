// Add / edit task dialog. Used from Tasks, Today's quick-add "details" and Plans.

import { useEffect, useState, type FormEvent } from 'react';
import type { Recurrence, Task, TaskPriority } from '../../lib/studio/types';
import { useStudio } from './context';
import { Button, Field, Input, Modal, Select, Textarea, emptyToNull } from './ui';

export interface TaskFormModalProps {
  open: boolean;
  onClose: () => void;
  /** Edit this task; omit to create a new one. */
  task?: Task | null;
  defaults?: { due_date?: string | null; plan_id?: string | null };
}

export function TaskFormModal({ open, onClose, task, defaults }: TaskFormModalProps) {
  const { data, mutate } = useStudio();
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [due, setDue] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [recurrence, setRecurrence] = useState<Recurrence>('none');
  const [interval, setInterval] = useState('1');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [planId, setPlanId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(task?.title ?? '');
    setNotes(task?.notes ?? '');
    setDue(task?.due_date ?? defaults?.due_date ?? '');
    setStart(task?.start_time ?? '');
    setEnd(task?.end_time ?? '');
    setRecurrence(task?.recurrence ?? 'none');
    setInterval(String(task?.recurrence_interval ?? 1));
    setPriority(task?.priority ?? 'medium');
    setPlanId(task?.plan_id ?? defaults?.plan_id ?? '');
    setSaving(false);
  }, [open, task, defaults?.due_date, defaults?.plan_id]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    const body = {
      title: title.trim(),
      notes,
      due_date: emptyToNull(due),
      start_time: emptyToNull(start),
      end_time: emptyToNull(end),
      recurrence,
      recurrence_interval: recurrence === 'none' ? 1 : Math.max(1, Math.min(365, Math.trunc(Number(interval) || 1))),
      priority,
      plan_id: planId || null,
    };
    const result = task
      ? await mutate(`/tasks/${task.id}`, { method: 'PATCH', body })
      : await mutate('/tasks', { method: 'POST', body });
    setSaving(false);
    if (result) {
      onClose();
    }
  }

  async function onDelete() {
    if (!task) return;
    if (!window.confirm(`Delete “${task.title}”? This cannot be undone.`)) return;
    setSaving(true);
    const result = await mutate(`/tasks/${task.id}`, { method: 'DELETE' });
    setSaving(false);
    if (result) onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={task ? 'Edit task' : 'New task'}
      footer={
        <>
          {task ? (
            <Button variant="danger" onClick={onDelete} disabled={saving}>
              Delete
            </Button>
          ) : (
            <Button onClick={onClose} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button variant="primary" type="submit" form="st-task-form" disabled={saving || !title.trim()}>
            {saving ? 'Saving…' : task ? 'Save task' : 'Add task'}
          </Button>
        </>
      }
    >
      <form id="st-task-form" className="st-form" onSubmit={onSubmit}>
        <Field label="Title">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing?" maxLength={300} required autoFocus />
        </Field>

        <div className="st-form-row">
          <Field label="Due date">
            <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          <Field label="Priority">
            <Select value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </Select>
          </Field>
        </div>

        <div className="st-form-row">
          <Field label="Start time" hint="Optional time block">
            <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="End time" hint="Optional">
            <Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>

        <div className="st-form-row">
          <Field label="Repeat">
            <Select value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence)}>
              <option value="none">Doesn’t repeat</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="every_n_days">Every N days</option>
            </Select>
          </Field>
          {recurrence === 'every_n_days' ? (
            <Field label="Every how many days?">
              <Input type="number" min={1} max={365} value={interval} onChange={(e) => setInterval(e.target.value)} />
            </Field>
          ) : recurrence === 'weekly' ? (
            <Field label="Every how many weeks?">
              <Input type="number" min={1} max={52} value={interval} onChange={(e) => setInterval(e.target.value)} />
            </Field>
          ) : recurrence === 'daily' ? (
            <Field label="Every how many days?">
              <Input type="number" min={1} max={365} value={interval} onChange={(e) => setInterval(e.target.value)} />
            </Field>
          ) : (
            <div className="st-field-spacer" aria-hidden="true" />
          )}
        </div>
        {recurrence !== 'none' ? (
          <p className="st-hint st-hint-block">
            Completing this task schedules the next one automatically. Overdue tasks jump to the next upcoming date.
          </p>
        ) : null}

        <Field label="Plan" hint="Link this task to a plan (linked tasks still appear in Today when due)">
          <Select value={planId} onChange={(e) => setPlanId(e.target.value)}>
            <option value="">No plan</option>
            {data.plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Notes">
          <Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Context, links, next steps…" maxLength={5000} />
        </Field>
      </form>
    </Modal>
  );
}
