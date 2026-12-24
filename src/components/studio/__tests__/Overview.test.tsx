import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Bootstrap } from '../../../lib/studio/types';
import { OverviewTab, statusTone } from '../Overview';
import {
  makeActivity,
  makeApproval,
  makeBootstrap,
  makeGoal,
  makeMoneyTarget,
  makeStudioApi,
  makeSubmission,
  makeTask,
  renderWithStudio,
} from './test-utils';

afterEach(cleanup);

function renderOverview(
  overrides: Partial<Bootstrap> = {},
  apiOverrides: Parameters<typeof makeStudioApi>[0] = {},
) {
  const api = makeStudioApi({ data: makeBootstrap(overrides), ...apiOverrides });
  renderWithStudio(<OverviewTab />, api);
  return api;
}

describe('OverviewTab', () => {
  it('greets the owner and shows every empty state', () => {
    renderOverview();
    expect(screen.getByRole('heading', { level: 1, name: 'Good afternoon, Aayam' })).toBeTruthy();
    expect(screen.getByText(/· IST$/)).toBeTruthy();
    expect(screen.getByText('Nothing due today.')).toBeTruthy();
    expect(screen.getByText('Nothing waiting on your word.')).toBeTruthy();
    expect(screen.getByText('No active goals.')).toBeTruthy();
    expect(screen.getByText('No money targets yet.')).toBeTruthy();
    expect(screen.getByText('Activity will show up as you and your agents work.')).toBeTruthy();
  });

  it('greets morning, afternoon, and evening based on IST', () => {
    for (const [now, greeting] of [
      ['2026-12-24T00:30:00.000Z', 'Good morning, Aayam'],
      ['2026-12-24T06:30:00.000Z', 'Good afternoon, Aayam'],
      ['2026-12-24T12:30:00.000Z', 'Good evening, Aayam'],
    ] as const) {
      renderOverview({ now });
      expect(screen.getByRole('heading', { level: 1, name: greeting })).toBeTruthy();
      cleanup();
    }
  });

  it('falls back to the login when the owner has no name', () => {
    renderOverview({ me: { login: 'zoe', name: '', avatar_url: '' } });
    expect(screen.getByRole('heading', { level: 1, name: 'Good afternoon, zoe' })).toBeTruthy();
  });

  it('quick-adds a trimmed task for today and clears the input', async () => {
    const mutate = vi.fn(async () => ({ id: 't-new' }));
    const api = renderOverview({}, { mutate: mutate as never });
    const input = screen.getByLabelText('Add a task for today') as HTMLInputElement;
    const add = screen.getByRole('button', { name: 'Add' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);

    fireEvent.submit(input.closest('form')!);
    expect(mutate).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '   ' } });
    expect(add.disabled).toBe(true);

    fireEvent.change(input, { target: { value: '  Call Anna  ' } });
    expect(add.disabled).toBe(false);
    fireEvent.click(add);

    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/tasks', {
        method: 'POST',
        body: { title: 'Call Anna', due_date: '2026-12-24' },
      }),
    );
    await waitFor(() => expect(input.value).toBe(''));
    expect(api.toast).toHaveBeenCalledWith('Added to today', 'success');
  });

  it('restores the quick-add title when the save fails', async () => {
    const mutate = vi.fn(async () => null);
    const api = renderOverview({}, { mutate: mutate as never });
    const input = screen.getByLabelText('Add a task for today') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Keep me around' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/tasks', {
        method: 'POST',
        body: { title: 'Keep me around', due_date: '2026-12-24' },
      }),
    );
    await waitFor(() => expect(input.value).toBe('Keep me around'));
    expect(api.toast).not.toHaveBeenCalled();
  });

  it('opens the detailed task dialog with today as the default due date', async () => {
    const mutate = vi.fn(async () => ({ id: 't-new' }));
    renderOverview({}, { mutate: mutate as never });
    fireEvent.click(screen.getByRole('button', { name: 'Add task with details' }));
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    expect((within(dialog).getByLabelText('Due date') as HTMLInputElement).value).toBe('2026-12-24');

    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'Prepare proposal' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add task' }));

    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/tasks',
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({ title: 'Prepare proposal', due_date: '2026-12-24' }),
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New task' })).toBeNull());
  });

  it('counts open work and navigates from stats, panels, and the side rail', () => {
    const api = renderOverview({
      tasks: [
        makeTask({ id: 't1', title: 'Due now', due_date: '2026-12-24' }),
        makeTask({ id: 't2', title: 'Late one', due_date: '2026-12-22' }),
        makeTask({ id: 't3', title: 'Later', due_date: '2026-12-28' }),
        makeTask({ id: 't4', title: 'Done today', due_date: '2026-12-24', done: true }),
        makeTask({ id: 't5', title: 'No date', due_date: null }),
      ],
      approvals: [
        makeApproval({ id: 'a1', status: 'pending' }),
        makeApproval({ id: 'a2', title: 'Already approved', status: 'approved' }),
      ],
      submissions: [
        makeSubmission({ id: 's1', status: 'pending' }),
        makeSubmission({ id: 's2', title: 'Already accepted', status: 'accepted' }),
      ],
    });

    const dueStat = screen.getByRole('button', { name: /Due today/ });
    expect(dueStat.textContent).toContain('1');
    const stats = dueStat.parentElement!;
    const overdueStat = within(stats).getByRole('button', { name: /Overdue/ });
    const approvalsStat = within(stats).getByRole('button', { name: /Approvals/ });
    const inboxStat = within(stats).getByRole('button', { name: /New work/ });
    expect(overdueStat.textContent).toContain('1');
    expect(approvalsStat.textContent).toContain('1');
    expect(inboxStat.textContent).toContain('1');

    expect(screen.getByRole('checkbox', { name: 'Complete Due now' })).toBeTruthy();
    expect(screen.getByText('Late one')).toBeTruthy();
    expect(screen.getByText('Later')).toBeTruthy();
    expect(screen.getByText('28 Dec')).toBeTruthy();
    expect(screen.queryByText('Done today')).toBeNull();
    expect(screen.queryByText('No date')).toBeNull();
    expect(document.querySelector('.st-group-head.is-red')).toBeTruthy();
    expect(screen.getByText('Upcoming')).toBeTruthy();

    fireEvent.click(dueStat);
    fireEvent.click(overdueStat);
    fireEvent.click(approvalsStat);
    fireEvent.click(inboxStat);
    fireEvent.click(screen.getByRole('button', { name: /All tasks/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Approvals' }));
    fireEvent.click(screen.getByRole('button', { name: 'Inbox' }));
    fireEvent.click(screen.getByRole('button', { name: 'All goals' }));
    fireEvent.click(screen.getByRole('button', { name: 'Feed' }));

    expect(vi.mocked(api.navigate).mock.calls.map(([path]) => path)).toEqual([
      '/studio/tasks',
      '/studio/tasks',
      '/studio/approvals',
      '/studio/inbox',
      '/studio/tasks',
      '/studio/approvals',
      '/studio/inbox',
      '/studio/goals',
      '/studio/activity',
    ]);
    expect(within(stats).getByRole('button', { name: /Due today/ }).className).not.toContain('is-alert');
    expect(overdueStat.className).toContain('is-alert');
    expect(approvalsStat.className).toContain('is-gold');
    expect(inboxStat.className).toContain('is-gold');
  });

  it('hides the overdue and upcoming groups when nothing matches', () => {
    renderOverview({
      tasks: [
        makeTask({ id: 't1', title: 'Later', due_date: '2027-01-05' }),
        makeTask({ id: 't2', title: 'Done today', due_date: '2026-12-24', done: true }),
      ],
    });
    expect(screen.getByText('Nothing due today.')).toBeTruthy();
    expect(screen.getByText('Later')).toBeTruthy();
    expect(document.querySelector('.st-group-head.is-red')).toBeNull();
  });

  it('ticks today and overdue tasks with optimistic mutations', async () => {
    const mutate = vi.fn(async (..._args: unknown[]) => ({ ok: true }));
    const api = renderOverview(
      {
        tasks: [
          makeTask({ id: 't1', title: 'Ship it', due_date: '2026-12-24' }),
          makeTask({ id: 't2', title: 'Late', due_date: '2026-12-22', priority: 'high' }),
        ],
      },
      { mutate: mutate as never },
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Complete Ship it' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/tasks/t1',
        { method: 'PATCH', body: { done: true } },
        expect.objectContaining({ optimistic: expect.any(Function) }),
      ),
    );
    const options = mutate.mock.calls[0][2] as unknown as {
      optimistic: (data: Bootstrap) => Bootstrap;
    };
    const before = makeBootstrap({ tasks: [makeTask({ id: 't1', done: false })] });
    expect(options.optimistic(before).tasks[0].done).toBe(true);
    expect(api.toast).toHaveBeenCalledWith('Task completed', 'success');
  });

  it('approves and rejects pending approvals with confirmation', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = renderOverview(
      { approvals: [makeApproval({ id: 'a1' })] },
      { mutate: mutate as never },
    );
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const card = screen.getByText('Follow-up to Meera').closest('article')!;

    fireEvent.click(within(card).getByRole('button', { name: /Approve/ }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/approvals/a1/action', {
        method: 'POST',
        body: { action: 'approve' },
      }),
    );
    expect(api.toast).toHaveBeenCalledWith('Approved', 'success');

    confirm.mockReturnValueOnce(false);
    fireEvent.click(within(card).getByRole('button', { name: /Reject/ }));
    expect(mutate).toHaveBeenCalledTimes(1);

    fireEvent.click(within(card).getByRole('button', { name: /Reject/ }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/approvals/a1/action', {
        method: 'POST',
        body: { action: 'reject' },
      }),
    );
    expect(api.toast).toHaveBeenCalledWith('Rejected', 'info');
  });

  it('accepts and dismisses agent submissions', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = renderOverview(
      {
        submissions: [
          makeSubmission({ id: 's1', body: 'Please review this draft', source: '' }),
          makeSubmission({ id: 's2', title: 'No body note', kind: 'note', body: '', source: 'owner' }),
        ],
      },
      { mutate: mutate as never },
    );

    const first = screen.getByText('Draft outreach to five brands').closest('article')!;
    expect(within(first).getByText('Please review this draft')).toBeTruthy();
    expect(within(first).getByText('from agent')).toBeTruthy();

    const second = screen.getByText('No body note').closest('article')!;
    expect(second.querySelector('.st-wait-draft')).toBeNull();
    expect(within(second).getByText('from owner')).toBeTruthy();

    fireEvent.click(within(first).getByRole('button', { name: /Accept/ }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/submissions/s1/action', {
        method: 'POST',
        body: { action: 'accept' },
      }),
    );
    expect(api.toast).toHaveBeenCalledWith('Accepted', 'success');

    fireEvent.click(within(first).getByRole('button', { name: /Dismiss/ }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/submissions/s1/action', {
        method: 'POST',
        body: { action: 'dismiss' },
      }),
    );
    expect(api.toast).toHaveBeenCalledWith('Dismissed', 'info');
  });

  it('caps the waiting list at three of each kind and shows the overflow count', () => {
    renderOverview({
      approvals: [1, 2, 3, 4].map((n) =>
        makeApproval({ id: `a${n}`, title: `Approval ${n}`, channel: 'linkedin' }),
      ),
      submissions: [1, 2, 3, 4].map((n) =>
        makeSubmission({ id: `s${n}`, title: `Submission ${n}`, kind: 'draft' }),
      ),
    });

    for (const n of [1, 2, 3]) {
      expect(screen.getByText(`Approval ${n}`)).toBeTruthy();
      expect(screen.getByText(`Submission ${n}`)).toBeTruthy();
    }
    expect(screen.queryByText('Approval 4')).toBeNull();
    expect(screen.queryByText('Submission 4')).toBeNull();
    expect(screen.getByText('+ 2 more waiting in Approvals and Inbox.')).toBeTruthy();
  });

  it('renders goal, money, and activity snapshots with tones and limits', () => {
    renderOverview({
      goals: [
        makeGoal({ id: 'g1', title: 'Past goal', progress: 40, target_date: '2026-12-20' }),
        makeGoal({ id: 'g2', title: 'No date goal', progress: 10, target_date: null }),
        makeGoal({ id: 'g3', title: 'Soon goal', progress: 60, target_date: '2026-12-25' }),
        makeGoal({ id: 'g4', title: 'Inactive goal', progress: 100, status: 'achieved' }),
      ],
      money: [
        makeMoneyTarget({ id: 'm1', name: 'Zero target', target_amount: 0, collected_amount: 0, deadline: null }),
        makeMoneyTarget({
          id: 'm2',
          name: 'Past money',
          target_amount: 100000,
          collected_amount: 50000,
          deadline: '2026-12-20',
        }),
        makeMoneyTarget({
          id: 'm3',
          name: 'Soon money',
          target_amount: 50000,
          collected_amount: 60000,
          deadline: '2026-12-26',
        }),
      ],
      activity: Array.from({ length: 7 }, (_, index) =>
        makeActivity({
          id: `e${index + 1}`,
          summary: `Event ${index + 1}`,
          created_at: `2026-12-24T0${6 - index}:00:00.000Z`,
        }),
      ),
    });

    const past = screen.getByText('Past goal').closest('li')!;
    expect(past.querySelector('.st-mini-meta')!.className).toContain('is-red');
    expect(within(past).getByText('40%')).toBeTruthy();
    expect(within(past).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('40');

    const soon = screen.getByText('Soon goal').closest('li')!;
    expect(soon.querySelector('.st-mini-meta')!.className).toContain('is-gold');

    const noDate = screen.getByText('No date goal').closest('li')!;
    expect(noDate.querySelector('.st-mini-meta')).toBeNull();
    expect(screen.queryByText('Inactive goal')).toBeNull();

    const zero = screen.getByText('Zero target').closest('li')!;
    expect(within(zero).getByText('0%')).toBeTruthy();
    expect(within(zero).getByText(/₹0 of ₹0$/)).toBeTruthy();

    const pastMoney = screen.getByText('Past money').closest('li')!;
    expect(within(pastMoney).getByText('50%')).toBeTruthy();
    expect(within(pastMoney).getByText(/4d overdue$/)).toBeTruthy();
    expect(pastMoney.querySelector('.st-mini-meta')!.className).toContain('is-red');

    const soonMoney = screen.getByText('Soon money').closest('li')!;
    expect(within(soonMoney).getByText('100%')).toBeTruthy();
    expect(within(soonMoney).getByText(/in 2d$/)).toBeTruthy();
    expect(soonMoney.querySelector('.st-mini-meta')!.className).toContain('is-gold');

    const activityItems = document.querySelectorAll('.st-activity-mini li');
    expect(activityItems.length).toBe(6);
    expect(screen.getByText('Event 1')).toBeTruthy();
    expect(screen.getByText('Event 6')).toBeTruthy();
    expect(screen.queryByText('Event 7')).toBeNull();
  });

  it('maps statuses to badge tones', () => {
    expect(statusTone('pending')).toBe('gold');
    expect(statusTone('approved')).toBe('green');
    expect(statusTone('accepted')).toBe('green');
    expect(statusTone('active')).toBe('green');
    expect(statusTone('rejected')).toBe('red');
    expect(statusTone('dismissed')).toBe('red');
    expect(statusTone('dropped')).toBe('red');
    expect(statusTone('archived')).toBe('muted');
  });
});
