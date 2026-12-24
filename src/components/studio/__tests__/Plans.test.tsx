import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlansTab, planStatusTone } from '../Plans';
import { makeBootstrap, makePlan, makeStep, makeStudioApi, makeTask, renderWithStudio } from './test-utils';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(overrides: Parameters<typeof makeStudioApi>[0] = {}) {
  const api = makeStudioApi({
    data: makeBootstrap({
      today: '2026-12-24',
      plans: [
        makePlan({
          id: 'p1',
          name: 'First dashboard client',
          description: 'Land one retainer',
          target_date: '2027-01-15',
          status: 'active',
          steps: [
            makeStep({ id: 's1', title: 'Research the niche', done: true }),
            makeStep({ id: 's2', title: 'Send outreach', done: false }),
          ],
        }),
        makePlan({ id: 'p2', name: 'Motion reel', description: '', target_date: null, status: 'on_hold', steps: [] }),
        makePlan({ id: 'p3', name: 'Empty plan', description: '', target_date: null, status: 'archived', steps: [] }),
      ],
      tasks: [
        makeTask({ id: 't1', title: 'Linked one', plan_id: 'p1', due_date: '2026-12-30' }),
        makeTask({ id: 't2', title: 'Linked two', plan_id: 'p2', due_date: null }),
      ],
    }),
    ...overrides,
  });
  return { ...renderWithStudio(<PlansTab />, api), api };
}

describe('PlansTab', () => {
  it('maps plan statuses to badge tones', () => {
    expect(planStatusTone('active')).toBe('gold');
    expect(planStatusTone('done')).toBe('green');
    expect(planStatusTone('on_hold')).toBe('blue');
    expect(planStatusTone('archived')).toBe('muted');
  });

  it('shows the empty state and creates the first plan', async () => {
    const mutate = vi.fn(async () => ({ id: 'p1' }));
    const api = makeStudioApi({
      data: makeBootstrap({ plans: [], tasks: [] }),
      mutate: mutate as never,
    });
    renderWithStudio(<PlansTab />, api);
    expect(screen.getByText('No plans yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Create the first plan' }));
    const dialog = screen.getByRole('dialog', { name: 'New plan' });
    expect((screen.getByRole('button', { name: 'Create plan' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Plan name'), { target: { value: '  Launch  ' } });
    fireEvent.change(within(dialog).getByLabelText('Status'), { target: { value: 'done' } });
    fireEvent.change(within(dialog).getByLabelText(/^Target date/), { target: { value: '2027-02-01' } });
    fireEvent.change(within(dialog).getByLabelText('Description'), { target: { value: 'Ship it' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create plan' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/plans',
        expect.objectContaining({
          method: 'POST',
          body: { name: 'Launch', description: 'Ship it', status: 'done', target_date: '2027-02-01' },
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.toast).toHaveBeenCalledWith('Plan created', 'success');
  });

  it('closes the create dialog on cancel and on failure', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({ data: makeBootstrap(), mutate: mutate as never });
    renderWithStudio(<PlansTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'New plan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'New plan' }));
    const dialog = screen.getByRole('dialog', { name: 'New plan' });
    fireEvent.change(within(dialog).getByLabelText('Plan name'), { target: { value: 'Will fail' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create plan' }));
    await waitFor(() => expect(mutate).toHaveBeenCalled());
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('lists plans, selects detail, switches status, and edits a plan', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const { api } = setup({ mutate: mutate as never });
    expect(api.toast).toBeTruthy();
    expect(screen.getByText(/1\/2 steps/).textContent).toContain('1 linked task');
    expect(screen.getAllByText(/15 Jan 2027/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/0\/0 steps/).length).toBeGreaterThan(0);

    // First plan selected by default
    expect(screen.getByRole('heading', { name: 'First dashboard client' })).toBeTruthy();
    expect(screen.getByText('1 of 2 done')).toBeTruthy();
    expect(screen.getByText('Land one retainer')).toBeTruthy();
    expect(screen.getByText('Linked one')).toBeTruthy();

    // Switch selection
    const planCards = document.querySelectorAll('.st-plan-card');
    fireEvent.click(planCards[1]);
    expect(screen.getByRole('heading', { name: 'Motion reel' })).toBeTruthy();
    expect(screen.getByText('No steps yet. Add the first step below.')).toBeTruthy();
    expect(screen.getByText('Linked two')).toBeTruthy();
    expect(screen.getByText('0 of 0 done')).toBeTruthy();

    fireEvent.click(planCards[2]);
    expect(screen.getByRole('heading', { name: 'Empty plan' })).toBeTruthy();
    expect(screen.getByText('No tasks linked yet. Add one below with or without a due date.')).toBeTruthy();

    // Back resets selection
    fireEvent.click(screen.getByRole('button', { name: 'Plans' }));
    expect(screen.getByRole('heading', { name: 'First dashboard client' })).toBeTruthy();

    // Change status
    fireEvent.change(screen.getByLabelText('Change status of First dashboard client'), { target: { value: 'done' } });
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/plans/p1', { method: 'PATCH', body: { status: 'done' } }),
    );

    // Edit plan
    fireEvent.click(screen.getByRole('button', { name: 'Edit plan' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit plan' });
    expect((within(dialog).getByLabelText('Plan name') as HTMLInputElement).value).toBe('First dashboard client');
    expect((within(dialog).getByLabelText(/^Target date/) as HTMLInputElement).value).toBe('2027-01-15');
    fireEvent.change(within(dialog).getByLabelText('Plan name'), { target: { value: 'Renamed plan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/plans/p1',
        expect.objectContaining({ method: 'PATCH', body: expect.objectContaining({ name: 'Renamed plan' }) }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('deletes a plan only after confirmation', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    setup({ mutate: mutate as never });
    fireEvent.click(screen.getByRole('button', { name: 'Edit plan' }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Delete plan' }));
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete plan' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith('/plans/p1', { method: 'DELETE' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('adds, toggles and deletes steps', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    setup({ mutate: mutate as never });
    const addButton = screen.getByRole('button', { name: 'Step' }) as HTMLButtonElement;
    expect(addButton.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('New step'), { target: { value: '  Draft pitch  ' } });
    expect(addButton.disabled).toBe(false);
    fireEvent.click(addButton);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/plans/p1/steps', { method: 'POST', body: { title: 'Draft pitch' } }),
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Complete step Send outreach' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/plan-steps/s2', { method: 'PATCH', body: { done: true } }),
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Reopen step Research the niche' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/plan-steps/s1', { method: 'PATCH', body: { done: false } }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete step Research the niche' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith('/plan-steps/s1', { method: 'DELETE' }));
  });

  it('adds linked tasks with optional due date and toggles linked tasks', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const { api } = setup({ mutate: mutate as never });
    const addButton = screen.getByRole('button', { name: 'Add' }) as HTMLButtonElement;
    expect(addButton.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('New linked task'), { target: { value: '  Follow up  ' } });
    fireEvent.change(screen.getByLabelText('Linked task due date (optional)'), { target: { value: '2027-01-02' } });
    fireEvent.click(addButton);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/tasks', {
        method: 'POST',
        body: { title: 'Follow up', plan_id: 'p1', due_date: '2027-01-02' },
      }),
    );
    expect(api.toast).toHaveBeenCalledWith('Linked task added', 'success');
    expect((screen.getByLabelText('New linked task') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Linked task due date (optional)') as HTMLInputElement).value).toBe('');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Complete Linked one' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/tasks/t1',
        { method: 'PATCH', body: { done: true } },
        expect.objectContaining({ optimistic: expect.any(Function) }),
      ),
    );
  });

  it('opens the detailed task modal with plan defaults', async () => {
    const mutate = vi.fn(async () => ({ id: 't9' }));
    setup({ mutate: mutate as never });
    fireEvent.click(screen.getByRole('button', { name: 'Detailed task' }));
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'Deep work' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/tasks',
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({ title: 'Deep work', plan_id: 'p1', due_date: '2027-01-15' }),
        }),
      ),
    );
  });
});
