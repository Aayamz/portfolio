import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InboxTab } from '../Inbox';
import {
  makeAgent,
  makeBootstrap,
  makePlan,
  makeStudioApi,
  makeSubmission,
  makeTask,
  renderWithStudio,
} from './test-utils';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function inboxData() {
  return makeBootstrap({
    today: '2026-12-24',
    agents: [makeAgent({ id: 'ag1', name: 'Outreach Scout' })],
    plans: [makePlan({ id: 'p1', name: 'First dashboard client' })],
    tasks: [makeTask({ id: 't1', title: 'Ship the landing page' })],
    submissions: [
      makeSubmission({
        id: 'sub1',
        kind: 'task',
        title: 'Draft outreach to five brands',
        body: 'A short task the agent suggested.',
        payload: {
          due_date: '2026-12-26',
          plan_id: 'p1',
          count: 5,
          flag: true,
          tags: ['a', 'b'],
          meta: { x: 1 },
          empty: '   ',
          nil: null,
        },
        agent_id: 'ag1',
        status: 'pending',
        source: 'agent',
        created_at: '2026-12-24T05:30:00.000Z',
      }),
      makeSubmission({
        id: 'sub2',
        kind: 'draft',
        title: 'Write launch thread',
        body: '',
        payload: {},
        agent_id: null,
        status: 'pending',
        created_at: '2026-12-24T05:20:00.000Z',
      }),
      makeSubmission({
        id: 'sub3',
        kind: 'note',
        title: 'Idea note',
        body: 'Some body',
        payload: { count: 0, flag: false, empty: [] },
        agent_id: null,
        status: 'pending',
        created_at: '2026-12-24T05:10:00.000Z',
      }),
      makeSubmission({
        id: 'sub4',
        kind: 'task',
        title: 'Accepted task',
        body: '',
        payload: {},
        status: 'accepted',
        task_id: 't1',
        resolution_note: 'Looks great',
        resolved_at: '2026-12-24T04:45:00.000Z',
        created_at: '2026-12-24T04:30:00.000Z',
      }),
      makeSubmission({
        id: 'sub5',
        kind: 'draft',
        title: 'Dismissed draft',
        body: '',
        payload: {},
        status: 'dismissed',
        resolution_note: '',
        resolved_at: '2026-12-24T04:15:00.000Z',
        created_at: '2026-12-24T04:00:00.000Z',
      }),
    ],
  });
}

function cardFor(title: string): HTMLElement {
  return screen.getByRole('heading', { name: title }).closest('article') as HTMLElement;
}

describe('InboxTab', () => {
  it('shows counts, filters, orders pending first, and empty states', () => {
    renderWithStudio(<InboxTab />, makeStudioApi({ data: inboxData() }));
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Pending3', 'Resolved2', 'All5']);
    const pendingTitles = Array.from(document.querySelectorAll('.st-approval-title')).map((el) => el.textContent);
    expect(pendingTitles).toEqual(['Draft outreach to five brands', 'Write launch thread', 'Idea note']);

    fireEvent.click(screen.getByRole('tab', { name: /Resolved/ }));
    expect(Array.from(document.querySelectorAll('.st-approval-title')).map((el) => el.textContent)).toEqual([
      'Accepted task',
      'Dismissed draft',
    ]);
    expect(screen.getAllByText(/Accepted/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Dismissed').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('tab', { name: /^All/ }));
    expect(document.querySelectorAll('.st-submission-card')).toHaveLength(5);

    cleanup();
    renderWithStudio(<InboxTab />, makeStudioApi({ data: makeBootstrap() }));
    expect(screen.getByText('No new work waiting.')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Resolved/ }));
    expect(screen.getByText('No resolved submissions yet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back to pending' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^All/ }));
    expect(screen.getByText('The inbox is empty.')).toBeTruthy();

    cleanup();
    const onlyPending = makeBootstrap({ submissions: [makeSubmission({ id: 'only', title: 'Only pending', status: 'pending' })] });
    renderWithStudio(<InboxTab />, makeStudioApi({ data: onlyPending }));
    fireEvent.click(screen.getByRole('tab', { name: /Resolved/ }));
    expect(screen.getByText('No resolved submissions yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to pending' }));
    expect(screen.getByRole('heading', { name: 'Only pending' })).toBeTruthy();
  });

  it('refreshes and respects the busy flag', () => {
    const refresh = vi.fn(async () => undefined);
    renderWithStudio(<InboxTab />, makeStudioApi({ data: inboxData(), refresh }));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(refresh).toHaveBeenCalledTimes(1);
    cleanup();
    renderWithStudio(<InboxTab />, makeStudioApi({ data: inboxData(), busy: true }));
    expect((screen.getByRole('button', { name: 'Refresh' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('renders rich submission payloads, plan links, agents and due dates', () => {
    renderWithStudio(<InboxTab />, makeStudioApi({ data: inboxData() }));
    const card = cardFor('Draft outreach to five brands');
    expect(within(card).getByText('Task')).toBeTruthy();
    expect(within(card).getByText('Outreach Scout')).toBeTruthy();
    expect(within(card).getByText('A short task the agent suggested.')).toBeTruthy();
    expect(within(card).getByText('Plan')).toBeTruthy();
    expect(within(card).getByText('First dashboard client')).toBeTruthy();
    expect(within(card).getByText('due date')).toBeTruthy();
    expect(within(card).getByText('2026-12-26')).toBeTruthy();
    expect(within(card).queryByText('plan_id')).toBeNull();
    expect(within(card).getByText('count')).toBeTruthy();
    expect(within(card).getByText('5')).toBeTruthy();
    expect(within(card).getByText('flag')).toBeTruthy();
    expect(within(card).getByText('true')).toBeTruthy();
    expect(within(card).getByText('tags')).toBeTruthy();
    expect(within(card).getByText('a, b')).toBeTruthy();
    expect(within(card).getByText('meta')).toBeTruthy();
    expect(within(card).getByText('{"x":1}')).toBeTruthy();
    expect(within(card).queryByText('empty')).toBeNull();
    expect(within(card).queryByText('nil')).toBeNull();
    expect((within(card).getByLabelText(/^Due date when accepted/) as HTMLInputElement).value).toBe('2026-12-26');
    expect(within(card).getByText(/Agent suggested this date/)).toBeTruthy();

    const noteCard = cardFor('Idea note');
    expect(within(noteCard).getByText('0')).toBeTruthy();
    expect(within(noteCard).getByText('false')).toBeTruthy();
    expect(within(noteCard).queryByText('empty')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /Resolved/ }));
    const resolved = cardFor('Accepted task');
    expect(within(resolved).getByText(/Tracks as task: Ship the landing page/)).toBeTruthy();
    expect(within(resolved).getByText(/“Looks great”/)).toBeTruthy();
    expect(within(resolved).getAllByText(/Accepted/).length).toBeGreaterThan(0);
  });

  it('accepts a task submission with note and adjusted due date, then dismisses', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({ data: inboxData(), mutate: mutate as never });
    renderWithStudio(<InboxTab />, api);
    const card = cardFor('Draft outreach to five brands');
    fireEvent.change(within(card).getByLabelText('Optional note for the record'), { target: { value: '  Great find  ' } });
    fireEvent.change(within(card).getByLabelText(/^Due date when accepted/), { target: { value: '2026-12-28' } });
    fireEvent.click(within(card).getByRole('button', { name: /Accept — add task/ }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/submissions/sub1/action', {
        method: 'POST',
        body: { action: 'accept', note: 'Great find', due_date: '2026-12-28' },
      }),
    );
    expect(api.toast).toHaveBeenCalledWith('Accepted — task added to your list', 'success');

    fireEvent.click(within(card).getByRole('button', { name: 'Dismiss' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/submissions/sub1/action', {
        method: 'POST',
        body: { action: 'dismiss', note: 'Great find' },
      }),
    );
    expect(api.toast).toHaveBeenCalledWith('Dismissed', 'info');
  });

  it('accepts a non-task submission without due date and blank note', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({ data: inboxData(), mutate: mutate as never });
    renderWithStudio(<InboxTab />, api);
    const card = cardFor('Write launch thread');
    expect(within(card).queryByLabelText('Due date when accepted')).toBeNull();
    expect(within(card).getByText('Draft')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Accept' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/submissions/sub2/action', {
        method: 'POST',
        body: { action: 'accept' },
      }),
    );
    expect(api.toast).toHaveBeenCalledWith('Accepted', 'success');
  });

  it('does not toast on failed actions', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({ data: inboxData(), mutate: mutate as never });
    renderWithStudio(<InboxTab />, api);
    const card = cardFor('Idea note');
    fireEvent.click(within(card).getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(mutate).toHaveBeenCalled());
    expect(api.toast).not.toHaveBeenCalled();
  });

  it('deletes resolved submissions only after confirmation', async () => {
    const mutate = vi.fn(async (): Promise<{ ok: boolean } | null> => ({ ok: true }));
    const api = makeStudioApi({ data: inboxData(), mutate: mutate as never });
    renderWithStudio(<InboxTab />, api);
    fireEvent.click(screen.getByRole('tab', { name: /Resolved/ }));
    const card = cardFor('Accepted task');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    confirm.mockReturnValueOnce(false);
    fireEvent.click(within(card).getByRole('button', { name: 'Delete submission Accepted task' }));
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.click(within(card).getByRole('button', { name: 'Delete submission Accepted task' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith('/submissions/sub4', { method: 'DELETE' }));
    expect(api.toast).toHaveBeenCalledWith('Submission deleted', 'info');

    mutate.mockResolvedValueOnce(null);
    fireEvent.click(within(card).getByRole('button', { name: 'Delete submission Accepted task' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(2));
    expect(api.toast).toHaveBeenCalledTimes(1);
  });
});
