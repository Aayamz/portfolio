import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GoalsTab, goalStatusTone } from '../Goals';
import {
  makeBootstrap,
  makeGoal,
  makeMilestone,
  makeStudioApi,
  renderWithStudio,
} from './test-utils';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function goalData() {
  return makeBootstrap({
    today: '2026-12-24',
    goals: [
      makeGoal({
        id: 'g1',
        title: 'Three retainer clients',
        description: 'Steady monthly revenue',
        target_date: '2026-12-26',
        status: 'active',
        progress: 50,
        milestones: [
          makeMilestone({ id: 'm1', title: 'Ten discovery calls', done: true, due_date: '2026-12-20' }),
          makeMilestone({ id: 'm2', title: 'Sign first client', done: false, due_date: '2026-12-22' }),
        ],
      }),
      makeGoal({
        id: 'g2',
        title: 'Ship course',
        description: '',
        target_date: null,
        status: 'active',
        progress: 20,
        milestones: [],
      }),
      makeGoal({
        id: 'g3',
        title: 'Old win',
        description: '',
        target_date: '2027-03-01',
        status: 'achieved',
        progress: 100,
        milestones: [],
      }),
      makeGoal({
        id: 'g4',
        title: 'Paused thing',
        description: '',
        target_date: '2027-02-01',
        status: 'paused',
        progress: 10,
        milestones: [],
      }),
      makeGoal({
        id: 'g5',
        title: 'Dropped idea',
        description: '',
        target_date: '2027-01-01',
        status: 'dropped',
        progress: 0,
        milestones: [],
      }),
    ],
  });
}

describe('GoalsTab', () => {
  it('maps goal statuses to badge tones', () => {
    expect(goalStatusTone('active')).toBe('gold');
    expect(goalStatusTone('achieved')).toBe('green');
    expect(goalStatusTone('paused')).toBe('blue');
    expect(goalStatusTone('dropped')).toBe('muted');
  });

  it('shows counts, filters goals and empty states for each filter', () => {
    const api = makeStudioApi({ data: goalData() });
    renderWithStudio(<GoalsTab />, api);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['In focus2', 'Achieved1', 'All5']);
    // In focus shows active + paused sorted by target date (g2 has no date, sorts last)
    let titles = Array.from(document.querySelectorAll('.st-goal-title')).map((el) => el.textContent);
    expect(titles).toEqual(['Three retainer clients', 'Paused thing', 'Ship course']);
    expect(screen.getByText(/1 of 2 milestones/)).toBeTruthy();
    expect(screen.getByText(/1 overdue/)).toBeTruthy();
    expect(screen.getAllByText('Manual progress').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/26 Dec · in 2d/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('tab', { name: /Achieved/ }));
    titles = Array.from(document.querySelectorAll('.st-goal-title')).map((el) => el.textContent);
    expect(titles).toEqual(['Old win']);

    fireEvent.click(screen.getByRole('tab', { name: /^All/ }));
    titles = Array.from(document.querySelectorAll('.st-goal-title')).map((el) => el.textContent);
    expect(titles).toEqual(['Three retainer clients', 'Dropped idea', 'Paused thing', 'Old win', 'Ship course']);

    cleanup();
    const emptyApi = makeStudioApi({ data: makeBootstrap({ goals: [] }) });
    renderWithStudio(<GoalsTab />, emptyApi);
    expect(screen.getByText('No goals here.')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Achieved/ }));
    expect(screen.getByText('Nothing achieved yet — yet.')).toBeTruthy();
  });

  it('toggles, deletes and adds milestones', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({ data: goalData(), mutate: mutate as never });
    renderWithStudio(<GoalsTab />, api);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Complete milestone Sign first client' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/milestones/m2', { method: 'PATCH', body: { done: true } }),
    );
    expect(api.toast).toHaveBeenCalledWith('Milestone reached', 'success');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Reopen milestone Ten discovery calls' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/milestones/m1', { method: 'PATCH', body: { done: false } }),
    );
    expect(api.toast).toHaveBeenCalledTimes(1);

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Delete milestone Ten discovery calls' }));
    expect(mutate).not.toHaveBeenCalledWith('/milestones/m1', { method: 'DELETE' });
    fireEvent.click(screen.getByRole('button', { name: 'Delete milestone Ten discovery calls' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith('/milestones/m1', { method: 'DELETE' }));

    // Add milestone on first card
    const addForms = screen.getAllByRole('button', { name: 'Add' }) as HTMLButtonElement[];
    expect(addForms[0].disabled).toBe(true);
    fireEvent.change(screen.getAllByLabelText('New milestone')[0], { target: { value: '  Close deal  ' } });
    fireEvent.change(screen.getAllByLabelText('Milestone due date (optional)')[0], { target: { value: '2027-01-10' } });
    expect(addForms[0].disabled).toBe(false);
    fireEvent.click(addForms[0]);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/goals/g1/milestones', {
        method: 'POST',
        body: { title: 'Close deal', due_date: '2027-01-10' },
      }),
    );
    await waitFor(() => expect((screen.getAllByLabelText('New milestone')[0] as HTMLInputElement).value).toBe(''));

    // Goal with no milestones links to plans
    fireEvent.click(screen.getAllByRole('button', { name: /Break it into steps in Plans/ })[0]);
    expect(api.navigate).toHaveBeenCalledWith('/studio/plans');
  });

  it('does not add empty milestones or toast when the mutation fails', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({ data: goalData(), mutate: mutate as never });
    renderWithStudio(<GoalsTab />, api);
    fireEvent.submit(screen.getAllByLabelText('New milestone')[0].closest('form') as HTMLFormElement);
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Complete milestone Sign first client' }));
    await waitFor(() => expect(mutate).toHaveBeenCalled());
    expect(api.toast).not.toHaveBeenCalled();
  });

  it('creates a goal with manual progress and closes on success', async () => {
    const mutate = vi.fn(async () => ({ id: 'g9' }));
    const api = makeStudioApi({ data: makeBootstrap(), mutate: mutate as never });
    renderWithStudio(<GoalsTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'New goal' }));
    const dialog = screen.getByRole('dialog', { name: 'New goal' });
    expect((screen.getByRole('button', { name: 'Add goal' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Goal'), { target: { value: '  Hit 10k MRR  ' } });
    fireEvent.change(within(dialog).getByLabelText('Status'), { target: { value: 'paused' } });
    fireEvent.change(within(dialog).getByLabelText(/^Target date/), { target: { value: '2027-06-01' } });
    fireEvent.change(within(dialog).getByLabelText(/^Progress/), { target: { value: '140' } });
    fireEvent.change(within(dialog).getByLabelText('Description'), { target: { value: 'Recurring' } });
    fireEvent.submit(dialog.querySelector('form') as HTMLFormElement);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/goals', {
        method: 'POST',
        body: {
          title: 'Hit 10k MRR',
          description: 'Recurring',
          target_date: '2027-06-01',
          status: 'paused',
          progress: 100,
        },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('edits and deletes goals; hides manual progress for milestone goals', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({ data: goalData(), mutate: mutate as never });
    renderWithStudio(<GoalsTab />, api);

    fireEvent.click(screen.getByRole('button', { name: 'Edit goal Three retainer clients' }));
    let dialog = screen.getByRole('dialog', { name: 'Edit goal' });
    expect((within(dialog).getByLabelText('Goal') as HTMLInputElement).value).toBe('Three retainer clients');
    expect(within(dialog).queryByLabelText(/^Progress/)).toBeNull();
    expect(within(dialog).getByText(/Progress is driven by the milestones/)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Goal'), { target: { value: 'Updated goal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/goals/g1',
        expect.objectContaining({ method: 'PATCH', body: expect.not.objectContaining({ progress: expect.anything() }) }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Edit manual goal with clamped progress
    fireEvent.click(screen.getByRole('button', { name: 'Edit goal Ship course' }));
    dialog = screen.getByRole('dialog', { name: 'Edit goal' });
    expect(within(dialog).getByLabelText(/^Progress/)).toBeTruthy();
    expect(within(dialog).getByText(/Goals with milestones track progress automatically/)).toBeTruthy();
    const form = dialog.querySelector('form') as HTMLFormElement;
    fireEvent.change(within(dialog).getByLabelText(/^Progress/), { target: { value: '-5' } });
    fireEvent.change(within(dialog).getByLabelText('Goal'), { target: { value: 'Ship course v2' } });
    fireEvent.submit(form);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/goals/g2',
        expect.objectContaining({ method: 'PATCH', body: expect.objectContaining({ progress: 0 }) }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Delete
    fireEvent.click(screen.getByRole('button', { name: 'Edit goal Ship course' }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Delete goal' }));
    expect(mutate).not.toHaveBeenCalledWith('/goals/g2', { method: 'DELETE' });
    fireEvent.click(screen.getByRole('button', { name: 'Delete goal' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith('/goals/g2', { method: 'DELETE' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps the modal open when saving fails', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({ data: makeBootstrap(), mutate: mutate as never });
    renderWithStudio(<GoalsTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'New goal' }));
    const dialog = screen.getByRole('dialog', { name: 'New goal' });
    fireEvent.change(within(dialog).getByLabelText('Goal'), { target: { value: 'Nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add goal' }));
    await waitFor(() => expect(mutate).toHaveBeenCalled());
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
