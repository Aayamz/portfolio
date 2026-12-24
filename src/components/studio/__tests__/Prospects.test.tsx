import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProspectsTab } from '../Prospects';
import {
  makeBootstrap,
  makeProspect,
  makeStudioApi,
  renderWithStudio,
} from './test-utils';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function prospectData() {
  return makeBootstrap({
    today: '2026-12-24',
    prospects: [
      makeProspect({
        id: 'p1',
        name: 'Kama Ayurveda',
        segment: 'D2C skincare',
        score: 82,
        stage: 'contacted',
        priority: 'A',
        offer: 'dashboard',
        notes: 'Founder active on LinkedIn',
        next_follow_up: '2026-12-24',
        last_contacted_on: '2026-12-20',
      }),
      makeProspect({
        id: 'p2',
        name: 'Cult.fit',
        segment: 'Fitness app',
        score: 55,
        stage: 'call_booked',
        priority: 'B',
        offer: 'motion',
        notes: 'Warm intro',
        next_follow_up: '2026-12-20',
        last_contacted_on: '2026-12-18',
      }),
      makeProspect({
        id: 'p3',
        name: 'Won Co',
        segment: '',
        score: 99,
        stage: 'won',
        priority: 'C',
        offer: 'both',
        notes: '',
        next_follow_up: '2026-12-10',
        last_contacted_on: null,
      }),
      makeProspect({
        id: 'p4',
        name: 'Lost Co',
        segment: 'SaaS',
        score: 10,
        stage: 'lost',
        priority: 'B',
        offer: 'dashboard',
        notes: 'No budget',
        next_follow_up: null,
        last_contacted_on: null,
      }),
      makeProspect({
        id: 'p5',
        name: 'New Co',
        segment: 'D2C coffee',
        score: 40,
        stage: 'new',
        priority: 'C',
        offer: 'dashboard',
        notes: '',
        next_follow_up: '2027-01-05',
        last_contacted_on: '2026-12-24',
      }),
    ],
  });
}

describe('ProspectsTab', () => {
  it('shows counts, due follow-ups, and result lines', () => {
    const api = makeStudioApi({ data: prospectData() });
    renderWithStudio(<ProspectsTab />, api);
    expect(screen.getByRole('button', { name: /Follow-ups due \(2\)/ })).toBeTruthy();
    expect(document.querySelector('.st-result-line')?.textContent).toContain('Showing 5 of 5 prospects');
    expect(document.querySelector('.st-result-line')?.textContent).toContain('2 follow-ups due');
    // Due dates: p1 today (not late), p2 late, won shows plain date, lost shows dash
    const rows = Array.from(document.querySelectorAll('.st-table tbody tr'));
    expect(rows).toHaveLength(5);
    expect(rows[0].textContent).toContain('Today');
    expect(rows[1].textContent).toContain('20 Dec · late');
    expect(rows[2].textContent).toContain('10 Dec');
    expect(rows[3].textContent).toContain('—');
    expect(rows[4].textContent).toContain('5 Jan 2027');
    expect(rows[0].textContent).toContain('Dashboard');
    expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(0);
  });

  it('filters by search, stage, priority and follow-ups due, then clears filters', () => {
    renderWithStudio(<ProspectsTab />, makeStudioApi({ data: prospectData() }));

    fireEvent.change(screen.getByLabelText('Search prospects'), { target: { value: 'coffee' } });
    expect(document.querySelector('.st-result-line')?.textContent).toContain('Showing 1 of 5 prospects');
    expect(document.querySelectorAll('.st-table tbody tr')).toHaveLength(1);
    expect(document.querySelector('.st-table tbody tr')?.textContent).toContain('New Co');

    fireEvent.change(screen.getByLabelText('Search prospects'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Filter by stage'), { target: { value: 'contacted' } });
    expect(document.querySelectorAll('.st-table tbody tr')).toHaveLength(1);

    fireEvent.change(screen.getByLabelText('Filter by stage'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Filter by priority'), { target: { value: 'B' } });
    expect(document.querySelectorAll('.st-table tbody tr')).toHaveLength(2);

    fireEvent.change(screen.getByLabelText('Filter by priority'), { target: { value: 'all' } });
    fireEvent.click(screen.getByRole('button', { name: /Follow-ups due/ }));
    expect(screen.getByRole('button', { name: /Follow-ups due/ }).getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelectorAll('.st-table tbody tr')).toHaveLength(2);
    // Stage counts on options
    expect(screen.getByRole('option', { name: 'Contacted (1)' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Search prospects'), { target: { value: 'zzz' } });
    expect(screen.getByText('No prospects match those filters.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(document.querySelectorAll('.st-table tbody tr')).toHaveLength(5);
    expect(screen.getByLabelText('Search prospects')).toHaveProperty('value', '');
    expect(screen.getByLabelText('Filter by stage')).toHaveProperty('value', 'all');
    expect(screen.getByLabelText('Filter by priority')).toHaveProperty('value', 'all');
    expect(screen.getByRole('button', { name: /Follow-ups due/ }).getAttribute('aria-pressed')).toBe('false');
  });

  it('shows the empty state and opens the create form', () => {
    const api = makeStudioApi({ data: makeBootstrap() });
    renderWithStudio(<ProspectsTab />, api);
    expect(screen.getByText('No prospects yet.')).toBeTruthy();
    expect(document.querySelector('.st-result-line')?.textContent).toContain('Showing 0 of 0 prospects');
    fireEvent.click(screen.getByRole('button', { name: 'Add a prospect' }));
    expect(screen.getByRole('dialog', { name: 'New prospect' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'New prospect' }));
    expect(screen.getByRole('dialog', { name: 'New prospect' })).toBeTruthy();
  });

  it('creates a prospect with clamped score and clears the form', async () => {
    const mutate = vi.fn(async () => ({ id: 'p9' }));
    const api = makeStudioApi({ data: makeBootstrap(), mutate: mutate as never });
    renderWithStudio(<ProspectsTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'New prospect' }));
    const dialog = screen.getByRole('dialog', { name: 'New prospect' });
    expect((screen.getByRole('button', { name: 'Add prospect' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: '  Acme  ' } });
    fireEvent.change(within(dialog).getByLabelText('Segment'), { target: { value: 'SaaS' } });
    fireEvent.change(within(dialog).getByLabelText('Stage'), { target: { value: 'replied' } });
    fireEvent.change(within(dialog).getByLabelText('Priority'), { target: { value: 'A' } });
    fireEvent.change(within(dialog).getByLabelText(/^Score/), { target: { value: '140' } });
    fireEvent.change(within(dialog).getByLabelText('Offer'), { target: { value: 'both' } });
    fireEvent.change(within(dialog).getByLabelText('Next follow-up'), { target: { value: '2027-01-10' } });
    fireEvent.change(within(dialog).getByLabelText('Last contacted'), { target: { value: '' } });
    fireEvent.change(within(dialog).getByLabelText('Notes'), { target: { value: 'Met at expo' } });
    fireEvent.submit(dialog.querySelector('form') as HTMLFormElement);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/prospects', {
        method: 'POST',
        body: {
          name: 'Acme',
          segment: 'SaaS',
          score: 100,
          stage: 'replied',
          priority: 'A',
          offer: 'both',
          notes: 'Met at expo',
          next_follow_up: '2027-01-10',
          last_contacted_on: null,
        },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('moves route stage inline, ignores same-stage moves, and shows toasts', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({ data: prospectData(), mutate: mutate as never });
    renderWithStudio(<ProspectsTab />, api);
    const stageSelect = screen.getAllByLabelText('Stage for Kama Ayurveda')[0] as HTMLSelectElement;
    fireEvent.change(stageSelect, { target: { value: 'replied' } });
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/prospects/p1', { method: 'PATCH', body: { stage: 'replied' } }),
    );
    expect(api.toast).toHaveBeenCalledWith('Kama Ayurveda → Replied', 'success');
    mutate.mockClear();
    fireEvent.change(stageSelect, { target: { value: 'contacted' } });
    expect(mutate).not.toHaveBeenCalled();
  });

  it('does not toast if stage move fails', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({ data: prospectData(), mutate: mutate as never });
    renderWithStudio(<ProspectsTab />, api);
    fireEvent.change(screen.getAllByLabelText('Stage for Kama Ayurveda')[0], { target: { value: 'replied' } });
    await waitFor(() => expect(mutate).toHaveBeenCalled());
    expect(api.toast).not.toHaveBeenCalled();
  });

  it('edits, clamps score and deletes a prospect', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({ data: prospectData(), mutate: mutate as never });
    renderWithStudio(<ProspectsTab />, api);

    fireEvent.click(screen.getByRole('button', { name: 'Edit Kama Ayurveda' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit prospect' });
    expect((within(dialog).getByLabelText('Name') as HTMLInputElement).value).toBe('Kama Ayurveda');
    expect((within(dialog).getByLabelText('Notes') as HTMLTextAreaElement).value).toBe('Founder active on LinkedIn');
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Kama Ayurveda Ltd' } });
    fireEvent.change(within(dialog).getByLabelText(/^Score/), { target: { value: '-3' } });
    fireEvent.submit(dialog.querySelector('form') as HTMLFormElement);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/prospects/p1',
        expect.objectContaining({ method: 'PATCH', body: expect.objectContaining({ name: 'Kama Ayurveda Ltd', score: 0 }) }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Open via name button on table
    fireEvent.click(screen.getAllByRole('button', { name: 'Cult.fit' })[0]);
    const editDialog = screen.getByRole('dialog', { name: 'Edit prospect' });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    confirm.mockReturnValueOnce(false);
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Delete' }));
    expect(mutate).not.toHaveBeenCalledWith('/prospects/p2', { method: 'DELETE' });
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith('/prospects/p2', { method: 'DELETE' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps the edit dialog open when saving fails', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({ data: prospectData(), mutate: mutate as never });
    renderWithStudio(<ProspectsTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Kama Ayurveda' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit prospect' });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Will fail' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save prospect' }));
    await waitFor(() => expect(mutate).toHaveBeenCalled());
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
