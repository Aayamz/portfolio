import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApprovalsTab } from '../Approvals';
import {
  makeAgent,
  makeApproval,
  makeBootstrap,
  makeStudioApi,
  renderWithStudio,
} from './test-utils';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(document, 'execCommand');
});

const LONG_DRAFT = Array.from({ length: 10 }, (_, i) => `Line ${i + 1}: this is a long draft paragraph.`).join('\n');

function approvalData() {
  return makeBootstrap({
    agents: [makeAgent({ id: 'ag1', name: 'Outreach Scout' })],
    approvals: [
      makeApproval({
        id: 'a1',
        title: 'Follow-up to Meera',
        channel: 'email',
        target_ref: 'meera@example.com',
        status: 'pending',
        agent_id: 'ag1',
        draft_text: 'Hi Meera, following up.',
        created_at: '2026-12-24T05:00:00.000Z',
      }),
      makeApproval({
        id: 'a2',
        title: 'Launch post',
        channel: 'linkedin',
        target_ref: '',
        status: 'approved',
        agent_id: null,
        draft_text: 'Launch text',
        decided_at: '2026-12-24T04:00:00.000Z',
        sent_at: null,
        decision_note: 'Looks good',
        created_at: '2026-12-24T04:30:00.000Z',
      }),
      makeApproval({
        id: 'a3',
        title: 'Cold pitch',
        channel: 'youtube',
        status: 'rejected',
        draft_text: LONG_DRAFT,
        decided_at: '2026-12-24T03:00:00.000Z',
        sent_at: null,
        decision_note: 'Too pushy',
        created_at: '2026-12-24T03:30:00.000Z',
      }),
      makeApproval({
        id: 'a4',
        title: 'Sent note',
        channel: 'other',
        status: 'sent',
        draft_text: 'Already out',
        decided_at: '2026-12-24T02:00:00.000Z',
        sent_at: '2026-12-24T02:30:00.000Z',
        created_at: '2026-12-24T02:10:00.000Z',
      }),
      makeApproval({
        id: 'a5',
        title: 'Second pending',
        channel: 'agent',
        target_ref: '',
        status: 'pending',
        draft_text: 'Waiting',
        created_at: '2026-12-24T01:00:00.000Z',
      }),
    ],
  });
}

function cardFor(title: string): HTMLElement {
  return screen.getByRole('heading', { name: title }).closest('article') as HTMLElement;
}

describe('ApprovalsTab', () => {
  it('shows counts, filters and empty states', () => {
    renderWithStudio(<ApprovalsTab />, makeStudioApi({ data: approvalData() }));
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Pending2', 'Decided3', 'All5']);
    expect(document.querySelectorAll('.st-approval-card')).toHaveLength(2);
    expect(screen.getByRole('heading', { name: 'Follow-up to Meera' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Second pending' })).toBeTruthy();
    expect(screen.getByText('Outreach Scout')).toBeTruthy();
    expect(screen.getByText('To')).toBeTruthy();
    expect(screen.getByText('meera@example.com')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /Decided/ }));
    const decidedTitles = Array.from(document.querySelectorAll('.st-approval-title')).map((el) => el.textContent);
    expect(decidedTitles).toEqual(['Launch post', 'Cold pitch', 'Sent note']);
    expect(screen.getAllByText(/Decided 24 Dec, /).length).toBeGreaterThan(0);
    expect(screen.getByText(/“Looks good”/)).toBeTruthy();
    expect(screen.getByText(/sent /)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /^All/ }));
    const allTitles = Array.from(document.querySelectorAll('.st-approval-title')).map((el) => el.textContent);
    expect(allTitles.slice(0, 2)).toEqual(['Follow-up to Meera', 'Second pending']);
    expect(allTitles).toHaveLength(5);
    expect(screen.getAllByText('LinkedIn').length).toBeGreaterThan(0);
    expect(screen.getAllByText('YouTube').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Agent').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Other').length).toBeGreaterThan(0);

    cleanup();
    renderWithStudio(<ApprovalsTab />, makeStudioApi({ data: makeBootstrap() }));
    expect(screen.getByText('Nothing waiting on your approval.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Queue a draft' }));
    expect(screen.getByRole('dialog', { name: 'New approval' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('tab', { name: /Decided/ }));
    expect(screen.getByText('No decisions recorded yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /^All/ }));
    expect(screen.getByText('No approvals yet.')).toBeTruthy();
  });

  it('approves, rejects, marks sent, reopens and approves anyway with notes', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({ data: approvalData(), mutate: mutate as never });
    renderWithStudio(<ApprovalsTab />, api);

    const pending = cardFor('Follow-up to Meera');
    fireEvent.change(within(pending).getByLabelText('Optional decision note'), { target: { value: '  Ship it  ' } });
    fireEvent.click(within(pending).getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/approvals/a1/action', {
        method: 'POST',
        body: { action: 'approve', note: 'Ship it' },
      }),
    );
    expect(api.toast).toHaveBeenCalledWith('Approved — ready to send', 'success');
    expect((within(pending).getByLabelText('Optional decision note') as HTMLInputElement).value).toBe('');

    fireEvent.click(within(pending).getByRole('button', { name: 'Reject' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/approvals/a1/action', {
        method: 'POST',
        body: { action: 'reject' },
      }),
    );
    expect(api.toast).toHaveBeenCalledWith('Rejected', 'info');

    fireEvent.click(screen.getByRole('tab', { name: /Decided/ }));
    const approved = cardFor('Launch post');
    expect(within(approved).queryByRole('button', { name: 'Edit approval Launch post' })).toBeNull();
    fireEvent.click(within(approved).getByRole('button', { name: 'Mark sent' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/approvals/a2/action', {
        method: 'POST',
        body: { action: 'sent' },
      }),
    );
    expect(api.toast).toHaveBeenCalledWith('Marked as sent', 'success');

    const rejected = cardFor('Cold pitch');
    fireEvent.click(within(rejected).getByRole('button', { name: 'Approve anyway' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/approvals/a3/action', {
        method: 'POST',
        body: { action: 'approve' },
      }),
    );
    fireEvent.click(within(rejected).getByRole('button', { name: 'Reopen' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/approvals/a3/action', {
        method: 'POST',
        body: { action: 'reopen' },
      }),
    );
    expect(api.toast).toHaveBeenCalledWith('Reopened for review', 'info');

    const sent = cardFor('Sent note');
    fireEvent.click(within(sent).getByRole('button', { name: 'Reopen' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/approvals/a4/action', {
        method: 'POST',
        body: { action: 'reopen' },
      }),
    );
  });

  it('does not toast when a decision fails', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({ data: approvalData(), mutate: mutate as never });
    renderWithStudio(<ApprovalsTab />, api);
    fireEvent.click(within(cardFor('Follow-up to Meera')).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(mutate).toHaveBeenCalled());
    expect(api.toast).not.toHaveBeenCalled();
  });

  it('copies drafts, toggles long drafts, and handles copy failures', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const api = makeStudioApi({ data: approvalData() });
    renderWithStudio(<ApprovalsTab />, api);

    fireEvent.click(screen.getByRole('button', { name: 'Copy draft for Follow-up to Meera' }));
    await waitFor(() => expect(api.toast).toHaveBeenCalledWith('Draft copied', 'success'));
    expect(writeText).toHaveBeenCalledWith('Hi Meera, following up.');
    expect(screen.queryByRole('button', { name: 'Show full draft' })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /Decided/ }));
    const longCard = cardFor('Cold pitch');
    expect(longCard.querySelector('.st-draft-wrap')?.className).toContain('is-clamped');
    fireEvent.click(within(longCard).getByRole('button', { name: 'Show full draft' }));
    expect(longCard.querySelector('.st-draft-wrap')?.className).not.toContain('is-clamped');
    fireEvent.click(within(longCard).getByRole('button', { name: 'Show less' }));
    expect(longCard.querySelector('.st-draft-wrap')?.className).toContain('is-clamped');

    writeText.mockRejectedValueOnce(new Error('denied'));
    Object.defineProperty(document, 'execCommand', { value: vi.fn(() => false), configurable: true });
    fireEvent.click(screen.getByRole('tab', { name: /^Pending/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy draft for Second pending' }));
    await waitFor(() =>
      expect(api.toast).toHaveBeenCalledWith('Could not copy — select the text manually', 'error'),
    );
  });

  it('deletes a card approval only after confirmation', async () => {
    const mutate = vi.fn(async (): Promise<{ ok: boolean } | null> => ({ ok: true }));
    const api = makeStudioApi({ data: approvalData(), mutate: mutate as never });
    renderWithStudio(<ApprovalsTab />, api);
    const card = cardFor('Follow-up to Meera');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    confirm.mockReturnValueOnce(false);
    fireEvent.click(within(card).getByRole('button', { name: 'Delete approval Follow-up to Meera' }));
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.click(within(card).getByRole('button', { name: 'Delete approval Follow-up to Meera' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith('/approvals/a1', { method: 'DELETE' }));
    expect(api.toast).toHaveBeenCalledWith('Approval deleted', 'info');

    mutate.mockResolvedValueOnce(null);
    fireEvent.click(within(card).getByRole('button', { name: 'Delete approval Follow-up to Meera' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(2));
    expect(api.toast).toHaveBeenCalledTimes(1);
  });

  it('creates an approval queueing it for an agent and closes', async () => {
    const mutate = vi.fn(async () => ({ id: 'a9' }));
    const api = makeStudioApi({ data: approvalData(), mutate: mutate as never });
    renderWithStudio(<ApprovalsTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'New approval' }));
    const dialog = screen.getByRole('dialog', { name: 'New approval' });
    expect(within(dialog).getByText(/Write a draft yourself/)).toBeTruthy();
    const submit = screen.getByRole('button', { name: 'Queue for approval' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: '  New pitch  ' } });
    fireEvent.change(within(dialog).getByLabelText('Channel'), { target: { value: 'linkedin' } });
    fireEvent.change(within(dialog).getByLabelText(/^To \/ target/), { target: { value: 'linkedin.com/in/x' } });
    fireEvent.change(within(dialog).getByLabelText(/^Requested by agent/), { target: { value: 'ag1' } });
    fireEvent.change(within(dialog).getByLabelText('Draft'), { target: { value: 'Hello there' } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/approvals', {
        method: 'POST',
        body: {
          title: 'New pitch',
          channel: 'linkedin',
          target_ref: 'linkedin.com/in/x',
          draft_text: 'Hello there',
          agent_id: 'ag1',
        },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('omits agent_id when none selected and keeps dialog open on failure', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({ data: approvalData(), mutate: mutate as never });
    renderWithStudio(<ApprovalsTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'New approval' }));
    const dialog = screen.getByRole('dialog', { name: 'New approval' });
    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'Solo draft' } });
    fireEvent.change(within(dialog).getByLabelText('Draft'), { target: { value: 'Body' } });
    fireEvent.click(screen.getByRole('button', { name: 'Queue for approval' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/approvals',
        expect.objectContaining({
          method: 'POST',
          body: expect.not.objectContaining({ agent_id: expect.anything() }),
        }),
      ),
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('edits a pending approval and deletes it from the edit dialog', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({ data: approvalData(), mutate: mutate as never });
    renderWithStudio(<ApprovalsTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'Edit approval Follow-up to Meera' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit draft' });
    expect((within(dialog).getByLabelText('Title') as HTMLInputElement).value).toBe('Follow-up to Meera');
    expect((within(dialog).getByLabelText('Draft') as HTMLTextAreaElement).value).toBe('Hi Meera, following up.');
    fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'Updated pitch' } });
    fireEvent.change(within(dialog).getByLabelText('Draft'), { target: { value: 'Updated body' } });
    fireEvent.change(within(dialog).getByLabelText(/^To \/ target/), { target: { value: 'new@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/approvals/a1', {
        method: 'PATCH',
        body: {
          title: 'Updated pitch',
          channel: 'email',
          target_ref: 'new@example.com',
          draft_text: 'Updated body',
        },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Edit approval Second pending' }));
    const editDialog = screen.getByRole('dialog', { name: 'Edit draft' });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    confirm.mockReturnValueOnce(false);
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Delete' }));
    expect(mutate).not.toHaveBeenCalledWith('/approvals/a5', { method: 'DELETE' });
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith('/approvals/a5', { method: 'DELETE' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
