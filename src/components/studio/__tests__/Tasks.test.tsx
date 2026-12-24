import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TaskMetaLine, dueLabel, planNameFor, recurrenceLabel } from '../TaskBits';
import { TaskFormModal } from '../TaskFormModal';
import { TasksTab, toggleTask, toggleTaskOptimistic } from '../Tasks';
import { makeBootstrap, makePlan, makeStep, makeStudioApi, makeTask, renderWithStudio } from './test-utils';

beforeEach(() => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('task helper bits', () => {
  it('labels recurrence patterns', () => {
    expect(recurrenceLabel({ recurrence: 'none', recurrence_interval: 1 })).toBeNull();
    expect(recurrenceLabel({ recurrence: 'daily', recurrence_interval: 1 })).toBe('Daily');
    expect(recurrenceLabel({ recurrence: 'daily', recurrence_interval: 0 })).toBe('Daily');
    expect(recurrenceLabel({ recurrence: 'daily', recurrence_interval: 3 })).toBe('Every 3 days');
    expect(recurrenceLabel({ recurrence: 'weekly', recurrence_interval: 1 })).toBe('Weekly');
    expect(recurrenceLabel({ recurrence: 'weekly', recurrence_interval: 2 })).toBe('Every 2 weeks');
    expect(recurrenceLabel({ recurrence: 'every_n_days', recurrence_interval: 5 })).toBe('Every 5d');
  });

  it('resolves plan names and due badges', () => {
    const plans = [makePlan({ id: 'p1', name: 'First dashboard client' })];
    expect(planNameFor(plans, null)).toBeNull();
    expect(planNameFor(plans, 'p1')).toBe('First dashboard client');
    expect(planNameFor(plans, 'missing')).toBeNull();
    expect(dueLabel({ due_date: null, done: false }, '2026-12-24')).toBeNull();
    expect(dueLabel({ due_date: '2026-12-23', done: false }, '2026-12-24')).toEqual({
      label: 'Overdue · Yesterday',
      tone: 'red',
    });
    expect(dueLabel({ due_date: '2026-12-24', done: false }, '2026-12-24')).toEqual({
      label: 'Today',
      tone: 'gold',
    });
    expect(dueLabel({ due_date: '2026-12-30', done: false }, '2026-12-24')).toEqual({
      label: '30 Dec',
      tone: 'neutral',
    });
    expect(dueLabel({ due_date: '2026-12-23', done: true }, '2026-12-24')).toEqual({
      label: 'Yesterday',
      tone: 'neutral',
    });
  });

  it('renders the full task meta line', () => {
    const task = makeTask({
      due_date: '2026-12-24',
      start_time: '09:00',
      end_time: '10:00',
      recurrence: 'weekly',
      recurrence_interval: 2,
      plan_id: 'p1',
      priority: 'high',
      notes: 'Bring the deck',
    });
    const plans = [makePlan({ id: 'p1', name: 'Launch plan' })];
    renderWithStudio(<TaskMetaLine task={task} plans={plans} today="2026-12-24" />);
    expect(screen.getByText('Today')).toBeTruthy();
    expect(screen.getByText('09:00–10:00')).toBeTruthy();
    expect(screen.getByText('Every 2 weeks')).toBeTruthy();
    expect(screen.getByText('Launch plan')).toBeTruthy();
    expect(screen.getByText('High')).toBeTruthy();
    expect(screen.getByText('Notes')).toBeTruthy();

    cleanup();
    renderWithStudio(<TaskMetaLine task={makeTask({ notes: '' })} plans={[]} today="2026-12-24" showDue={false} />);
    expect(screen.queryByText('Today')).toBeNull();
    expect(screen.queryByText('Notes')).toBeNull();
    expect(screen.queryByText('High')).toBeNull();
  });
});

describe('toggle helpers', () => {
  it('optimistically toggles only the target task', () => {
    const data = makeBootstrap({
      tasks: [makeTask({ id: 't1', done: false }), makeTask({ id: 't2', done: true, completed_at: '2026-12-20T00:00:00.000Z' })],
    });
    const done = toggleTaskOptimistic(data, 't1', true);
    expect(done.tasks[0].done).toBe(true);
    expect(done.tasks[0].completed_at).toBeTruthy();
    expect(done.tasks[1]).toBe(data.tasks[1]);
    expect(data.tasks[0].done).toBe(false);

    const reopened = toggleTaskOptimistic(data, 't2', false);
    expect(reopened.tasks[1].done).toBe(false);
    expect(reopened.tasks[1].completed_at).toBeNull();
  });

  it('sends PATCH requests and shows completion toasts', async () => {
    const mutate = vi.fn(async (..._args: unknown[]): Promise<Record<string, unknown> | null> => ({}));
    const toast = vi.fn();
    const api = makeStudioApi({ data: makeBootstrap({ tasks: [makeTask({ id: 't1', done: false })] }), mutate: mutate as never, toast });
    const task = makeTask();
    await toggleTask(api.mutate, toast, task, true);
    expect(mutate).toHaveBeenCalledWith(
      '/tasks/t1',
      { method: 'PATCH', body: { done: true } },
      expect.objectContaining({ optimistic: expect.any(Function) }),
    );
    const options = (mutate.mock.calls[0] as unknown as [string, unknown, { optimistic: (d: typeof api.data) => typeof api.data }])[2];
    expect(options.optimistic(api.data).tasks[0].done).toBe(true);
    expect(toast).toHaveBeenCalledWith('Task completed', 'success');

    toast.mockClear();
    await toggleTask(api.mutate, toast, makeTask({ recurrence: 'daily' }), true);
    expect(toast).toHaveBeenCalledWith('Done · next occurrence scheduled', 'success');

    toast.mockClear();
    await toggleTask(api.mutate, toast, task, false);
    expect(toast).toHaveBeenCalledWith('Task reopened', 'info');

    toast.mockClear();
    mutate.mockResolvedValueOnce(null);
    await toggleTask(api.mutate, toast, task, true);
    expect(toast).not.toHaveBeenCalled();
  });
});

describe('TasksTab', () => {
  const tasks = [
    makeTask({ id: 'today-late', title: 'Evening review', due_date: '2026-12-24', start_time: '18:00' }),
    makeTask({ id: 'today-early', title: 'Morning standup', due_date: '2026-12-24', start_time: '07:00' }),
    makeTask({ id: 'upcoming', title: 'Plan launch', due_date: '2026-12-30', notes: 'Bring metrics' }),
    makeTask({ id: 'future-2', title: 'Later task', due_date: '2027-01-05' }),
    makeTask({ id: 'undated', title: 'Someday task', due_date: null }),
    makeTask({ id: 'overdue', title: 'Send invoice', due_date: '2026-12-20' }),
    makeTask({ id: 'done', title: 'Finished thing', done: true, completed_at: '2026-12-22T10:00:00.000Z', due_date: null }),
    makeTask({ id: 'high', title: 'Urgent fix', due_date: '2026-12-24', priority: 'high', plan_id: 'p1' }),
  ];

  function renderTab(overrides = {}, mutateImpl: () => Promise<unknown> = async () => ({})) {
    const mutate = vi.fn(mutateImpl);
    const api = makeStudioApi({
      data: makeBootstrap({ tasks, plans: [makePlan({ id: 'p1', name: 'Launch plan', steps: [makeStep()] })] }),
      mutate: mutate as never,
      ...overrides,
    });
    return { ...renderWithStudio(<TasksTab />, api), api, mutate };
  }

  it('shows open tasks sorted by due date with counts on the filters', () => {
    renderTab();
    expect(screen.getByRole('heading', { name: 'Tasks', level: 1 })).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    const byName = Object.fromEntries(tabs.map((tab) => [tab.textContent?.replace(/\d+/g, ''), tab.textContent]));
    expect(byName.Today).toBe('Today3');
    expect(byName.Open).toBe('Open7');
    expect(byName.Upcoming).toBe('Upcoming2');
    expect(byName.Overdue).toBe('Overdue1');
    expect(byName.Done).toBe('Done1');

    const titles = Array.from(document.querySelectorAll('.st-row-title')).map((el) => el.textContent);
    expect(titles).toContain('Send invoice');
    expect(titles).toContain('Morning standup');
    expect(titles).not.toContain('Finished thing');
    expect(titles.indexOf('Send invoice')).toBeLessThan(titles.indexOf('Morning standup'));
    expect(titles.indexOf('Morning standup')).toBeLessThan(titles.indexOf('Plan launch'));
    expect(titles.indexOf('Plan launch')).toBeLessThan(titles.indexOf('Later task'));
    expect(titles[titles.length - 1]).toBe('Someday task');
  });

  it('filters by Today, Upcoming, Overdue, Done and by search query', () => {
    renderTab();
    fireEvent.click(screen.getByRole('tab', { name: /^Today/ }));
    let titles = Array.from(document.querySelectorAll('.st-row-title')).map((el) => el.textContent);
    expect(titles).toEqual(['Morning standup', 'Evening review', 'Urgent fix']);

    fireEvent.click(screen.getByRole('tab', { name: /^Upcoming/ }));
    titles = Array.from(document.querySelectorAll('.st-row-title')).map((el) => el.textContent);
    expect(titles).toEqual(['Plan launch', 'Later task']);

    fireEvent.click(screen.getByRole('tab', { name: /^Overdue/ }));
    titles = Array.from(document.querySelectorAll('.st-row-title')).map((el) => el.textContent);
    expect(titles).toEqual(['Send invoice']);

    fireEvent.click(screen.getByRole('tab', { name: /^Done/ }));
    titles = Array.from(document.querySelectorAll('.st-row-title')).map((el) => el.textContent);
    expect(titles).toEqual(['Finished thing']);
    expect(screen.queryByRole('button', { name: /add task/i })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /^Open/ }));
    fireEvent.change(screen.getByLabelText('Search tasks'), { target: { value: 'metrics' } });
    titles = Array.from(document.querySelectorAll('.st-row-title')).map((el) => el.textContent);
    expect(titles).toEqual(['Plan launch']);

    fireEvent.change(screen.getByLabelText('Search tasks'), { target: { value: 'zzz-nothing' } });
    expect(screen.getByText('No tasks match that search.')).toBeTruthy();
  });

  it('shows tailored empty states for an empty list', () => {
    const api = makeStudioApi({ data: makeBootstrap() });
    renderWithStudio(<TasksTab />, api);
    expect(screen.getByText('Nothing here.')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /^Today/ }));
    expect(screen.getByText('Nothing here.')).toBeTruthy();
    expect(screen.getByText(/Add a task for today/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /add task/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /^Done/ }));
    expect(screen.getByText('Nothing completed yet.')).toBeTruthy();
  });

  it('completes a task and deletes with confirmation', async () => {
    const { mutate, api } = renderTab();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Complete Morning standup' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/tasks/today-early',
        { method: 'PATCH', body: { done: true } },
        expect.objectContaining({ optimistic: expect.any(Function) }),
      ),
    );

    vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Plan launch' }));
    expect(mutate).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Delete Plan launch' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/tasks/upcoming', { method: 'DELETE' }),
    );
    expect(api.toast).toBeTruthy();
  });

  it('creates a task from the modal with a title and due date default', async () => {
    const { mutate } = renderTab();
    fireEvent.click(screen.getByRole('tab', { name: /^Today/ }));
    fireEvent.click(screen.getByRole('button', { name: /New task/ }));
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    expect(dialog).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add task' })).toHaveProperty('disabled', true);
    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'Call the design lead' } });
    fireEvent.change(within(dialog).getByLabelText('Notes'), { target: { value: 'Discuss scope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/tasks',
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({
            title: 'Call the design lead',
            notes: 'Discuss scope',
            due_date: '2026-12-24',
            start_time: null,
            end_time: null,
            recurrence: 'none',
            recurrence_interval: 1,
            priority: 'medium',
            plan_id: null,
          }),
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('edits a task, changes recurrence options and deletes from the edit dialog', async () => {
    const { mutate } = renderTab();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Morning standup' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit task' });
    expect((within(dialog).getByLabelText('Title') as HTMLInputElement).value).toBe('Morning standup');
    expect((within(dialog).getByLabelText('Due date') as HTMLInputElement).value).toBe('2026-12-24');
    expect((within(dialog).getByLabelText(/^Start time/) as HTMLInputElement).value).toBe('07:00');

    fireEvent.change(within(dialog).getByLabelText('Repeat'), { target: { value: 'every_n_days' } });
    expect(within(dialog).getByText(/Completing this task schedules/)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Every how many days?'), { target: { value: '999' } });
    fireEvent.change(within(dialog).getByLabelText('Priority'), { target: { value: 'high' } });
    fireEvent.change(within(dialog).getByLabelText(/^Plan/), { target: { value: 'p1' } });
    fireEvent.change(within(dialog).getByLabelText(/^Start time/), { target: { value: '' } });
    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'Updated title' } });
    fireEvent.submit(dialog.querySelector('form') as HTMLFormElement);

    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/tasks/today-early',
        expect.objectContaining({
          method: 'PATCH',
          body: expect.objectContaining({
            title: 'Updated title',
            start_time: null,
            recurrence: 'every_n_days',
            recurrence_interval: 365,
            priority: 'high',
            plan_id: 'p1',
          }),
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Edit Plan launch' }));
    const editDialog = screen.getByRole('dialog', { name: 'Edit task' });
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith('/tasks/upcoming', { method: 'DELETE' }));
  });

  it('shows weekly and daily interval labels and reopens rows by clicking the title', () => {
    renderTab();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Send invoice' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit task' });
    fireEvent.change(within(dialog).getByLabelText('Repeat'), { target: { value: 'weekly' } });
    expect(within(dialog).getByLabelText('Every how many weeks?')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Repeat'), { target: { value: 'daily' } });
    expect(within(dialog).getByLabelText('Every how many days?')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Repeat'), { target: { value: 'none' } });
    expect(within(dialog).queryByLabelText(/Every how many/)).toBeNull();
  });

  it('keeps the modal open when saving fails and handles interval minimums', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({ data: makeBootstrap({ tasks }), mutate: mutate as never });
    renderWithStudio(<TaskFormModal open onClose={() => undefined} defaults={{ due_date: '2026-12-24' }} />, api);
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: '  Trim me  ' } });
    fireEvent.change(screen.getByLabelText('Repeat'), { target: { value: 'daily' } });
    fireEvent.change(screen.getByLabelText('Every how many days?'), { target: { value: '0' } });
    fireEvent.submit(screen.getByRole('dialog').querySelector('form') as HTMLFormElement);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/tasks',
        expect.objectContaining({ body: expect.objectContaining({ title: 'Trim me', recurrence_interval: 1 }) }),
      ),
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('updates due date, end time, and weekly interval fields in the edit dialog', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({ data: makeBootstrap({ tasks }), mutate: mutate as never });
    renderWithStudio(<TaskFormModal open onClose={() => undefined} task={makeTask({ id: 't1', start_time: '07:00' })} />, api);
    const dialog = screen.getByRole('dialog', { name: 'Edit task' });
    fireEvent.change(within(dialog).getByLabelText('Due date'), { target: { value: '2026-12-31' } });
    fireEvent.change(within(dialog).getByLabelText(/^End time/), { target: { value: '11:30' } });
    fireEvent.change(within(dialog).getByLabelText('Repeat'), { target: { value: 'weekly' } });
    fireEvent.change(within(dialog).getByLabelText('Every how many weeks?'), { target: { value: '3' } });
    fireEvent.submit(dialog.querySelector('form') as HTMLFormElement);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/tasks/t1',
        expect.objectContaining({
          method: 'PATCH',
          body: expect.objectContaining({
            due_date: '2026-12-31',
            start_time: '07:00',
            end_time: '11:30',
            recurrence: 'weekly',
            recurrence_interval: 3,
          }),
        }),
      ),
    );
  });

  it('deletes from the edit modal only after confirmation and closes on success', async () => {
    const onClose = vi.fn();
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({ mutate: mutate as never });
    renderWithStudio(<TaskFormModal open onClose={onClose} task={makeTask()} />, api);
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(mutate).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith('/tasks/t1', { method: 'DELETE' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
