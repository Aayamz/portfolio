// Tasks tab: filterable list of every task with optimistic ticking.

import { useMemo, useState } from 'react';
import { Plus, Search, Trash2, Pencil } from 'lucide-react';
import { compareTasksByTime, minutesOfTime } from '../../lib/studio/dates';
import type { Bootstrap, Task } from '../../lib/studio/types';
import { useStudio } from './context';
import { TaskFormModal } from './TaskFormModal';
import { TaskMetaLine } from './TaskBits';
import { Button, EmptyState, IconButton, Input, Segmented, Tick, type SegmentedOption } from './ui';

type Filter = 'today' | 'upcoming' | 'overdue' | 'open' | 'done';

function sortByDue(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const ad = a.due_date ?? '9999-12-31';
    const bd = b.due_date ?? '9999-12-31';
    if (ad !== bd) return ad.localeCompare(bd);
    const at = minutesOfTime(a.start_time);
    const bt = minutesOfTime(b.start_time);
    if (at !== null && bt !== null && at !== bt) return at - bt;
    if (at !== null && bt === null) return -1;
    if (at === null && bt !== null) return 1;
    return a.created_at.localeCompare(b.created_at);
  });
}

export function toggleTaskOptimistic(data: Bootstrap, id: string, done: boolean): Bootstrap {
  return {
    ...data,
    tasks: data.tasks.map((task) =>
      task.id === id ? { ...task, done, completed_at: done ? new Date().toISOString() : null } : task,
    ),
  };
}

export async function toggleTask(
  mutate: ReturnType<typeof useStudio>['mutate'],
  toast: ReturnType<typeof useStudio>['toast'],
  task: Task,
  done: boolean,
) {
  const result = await mutate(
    `/tasks/${task.id}`,
    { method: 'PATCH', body: { done } },
    { optimistic: (data) => toggleTaskOptimistic(data, task.id, done) },
  );
  if (result) {
    if (done) toast(task.recurrence !== 'none' ? 'Done · next occurrence scheduled' : 'Task completed', 'success');
    else toast('Task reopened', 'info');
  }
}

export function TasksTab() {
  const { data, mutate, toast } = useStudio();
  const [filter, setFilter] = useState<Filter>('open');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const today = data.today;

  const counts = useMemo(() => {
    const open = data.tasks.filter((t) => !t.done);
    return {
      today: open.filter((t) => t.due_date === today).length,
      upcoming: open.filter((t) => t.due_date !== null && t.due_date > today).length,
      overdue: open.filter((t) => t.due_date !== null && t.due_date < today).length,
      open: open.length,
      done: data.tasks.filter((t) => t.done).length,
    };
  }, [data.tasks, today]);

  const visible = useMemo(() => {
    const open = data.tasks.filter((t) => !t.done);
    let list: Task[];
    switch (filter) {
      case 'today':
        list = open.filter((t) => t.due_date === today).sort(compareTasksByTime);
        break;
      case 'upcoming':
        list = sortByDue(open.filter((t) => t.due_date !== null && t.due_date > today));
        break;
      case 'overdue':
        list = sortByDue(open.filter((t) => t.due_date !== null && t.due_date < today));
        break;
      case 'done':
        list = [...data.tasks.filter((t) => t.done)].sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));
        break;
      default:
        list = sortByDue(open);
    }
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((t) => t.title.toLowerCase().includes(q) || t.notes.toLowerCase().includes(q));
    return list;
  }, [data.tasks, filter, query, today]);

  const options: SegmentedOption<Filter>[] = [
    { value: 'today', label: 'Today', count: counts.today },
    { value: 'open', label: 'Open', count: counts.open },
    { value: 'upcoming', label: 'Upcoming', count: counts.upcoming },
    { value: 'overdue', label: 'Overdue', count: counts.overdue },
    { value: 'done', label: 'Done', count: counts.done },
  ];

  async function remove(task: Task) {
    if (!window.confirm(`Delete “${task.title}”? This cannot be undone.`)) return;
    await mutate(`/tasks/${task.id}`, { method: 'DELETE' });
  }

  return (
    <section className="st-tab st-fade" aria-labelledby="st-tasks-title">
      <header className="st-page-head">
        <div>
          <p className="st-eyebrow">Capture &amp; finish</p>
          <h1 id="st-tasks-title" className="st-h1">
            Tasks
          </h1>
        </div>
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus size={16} aria-hidden="true" /> New task
        </Button>
      </header>

      <div className="st-toolbar">
        <div className="st-search">
          <Search size={15} aria-hidden="true" />
          <Input
            aria-label="Search tasks"
            placeholder="Search tasks…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      <div className="st-scroll-x">
        <Segmented options={options} value={filter} onChange={setFilter} label="Task filter" />
      </div>

      <div className="st-card st-list-card">
        {visible.length === 0 ? (
          <EmptyState
            title={query ? 'No tasks match that search.' : filter === 'done' ? 'Nothing completed yet.' : 'Nothing here.'}
            hint={filter === 'today' && !query ? 'Add a task for today — timed tasks show up in clock order.' : undefined}
            action={
              filter !== 'done' ? (
                <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
                  <Plus size={14} aria-hidden="true" /> Add task
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="st-rows">
            {visible.map((task) => (
              <li key={task.id} className={`st-row st-task-row${task.done ? ' is-done' : ''}`}>
                <Tick
                  checked={task.done}
                  label={task.done ? `Reopen ${task.title}` : `Complete ${task.title}`}
                  onChange={() => toggleTask(mutate, toast, task, !task.done)}
                />
                <button type="button" className="st-row-main" onClick={() => setEditing(task)}>
                  <span className="st-row-title">{task.title}</span>
                  <TaskMetaLine task={task} plans={data.plans} today={today} />
                </button>
                <span className="st-row-actions">
                  <IconButton label={`Edit ${task.title}`} size="sm" onClick={() => setEditing(task)}>
                    <Pencil size={14} aria-hidden="true" />
                  </IconButton>
                  <IconButton label={`Delete ${task.title}`} size="sm" onClick={() => remove(task)}>
                    <Trash2 size={14} aria-hidden="true" />
                  </IconButton>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <TaskFormModal
        open={creating}
        onClose={() => setCreating(false)}
        defaults={filter === 'today' ? { due_date: today } : undefined}
      />
      <TaskFormModal open={editing !== null} onClose={() => setEditing(null)} task={editing} />
    </section>
  );
}
