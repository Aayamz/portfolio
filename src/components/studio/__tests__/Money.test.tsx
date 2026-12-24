import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MoneyTarget } from '../../../lib/studio/types';
import { MoneyTab } from '../Money';
import { makeBootstrap, makeStudioApi, renderWithStudio } from './test-utils';

afterEach(cleanup);

function target(overrides: Partial<MoneyTarget> = {}): MoneyTarget {
  return {
    id: 'm1',
    name: 'Q1 retainers',
    target_amount: 100000,
    collected_amount: 25000,
    deadline: '2027-01-15',
    note: 'Two clients on monthly retainer',
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('MoneyTab', () => {
  it('renders the empty state when there are no targets', () => {
    renderWithStudio(<MoneyTab />);
    expect(screen.getByRole('heading', { name: 'Money' })).toBeTruthy();
    expect(screen.getByText('No money targets yet.')).toBeTruthy();
  });

  it('shows totals, targets left, and each target card', () => {
    const api = makeStudioApi({
      data: makeBootstrap({
        money: [
          target(),
          target({
            id: 'm2',
            name: 'Course launch',
            target_amount: 50000,
            collected_amount: 50000,
            deadline: null,
          }),
        ],
      }),
    });
    renderWithStudio(<MoneyTab />, api);

    expect(screen.getByText('Q1 retainers')).toBeTruthy();
    expect(screen.getByText('Course launch')).toBeTruthy();
    expect(screen.getAllByText('100%').length).toBeGreaterThan(0);
    expect(screen.getByRole('progressbar', { name: 'Overall money progress' })).toBeTruthy();
  });

  it('creates a new target through the modal', async () => {
    const mutate = vi.fn(async () => ({ id: 'm-new' }));
    const api = makeStudioApi({ mutate: mutate as never });
    renderWithStudio(<MoneyTab />, api);

    fireEvent.click(screen.getByRole('button', { name: /new target/i }));
    fireEvent.change(screen.getByLabelText(/target name/i), {
      target: { value: 'December pipeline' },
    });
    fireEvent.change(screen.getByLabelText(/target amount/i), { target: { value: '75000' } });
    fireEvent.click(screen.getByRole('button', { name: /add target/i }));

    await waitFor(() => {
      expect(mutate).toHaveBeenCalledWith(
        '/money',
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({ name: 'December pipeline', target_amount: 75000 }),
        }),
      );
    });
  });

  it('opens and closes the create dialog from the empty state action', () => {
    renderWithStudio(<MoneyTab />);
    fireEvent.click(screen.getByRole('button', { name: /Add a target/ }));
    const dialog = screen.getByRole('dialog', { name: 'New money target' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'New money target' })).toBeNull();
  });

  it('edits an existing target and sends a PATCH with trimmed values', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({
      data: makeBootstrap({
        money: [
          target({
            id: 'm1',
            name: 'Q1 retainers',
            target_amount: 100000,
            collected_amount: 25000,
            deadline: '2027-01-15',
            note: 'Two clients',
          }),
        ],
      }),
      mutate: mutate as never,
    });
    renderWithStudio(<MoneyTab />, api);

    fireEvent.click(screen.getByRole('button', { name: 'Edit money target Q1 retainers' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit money target' });
    expect((within(dialog).getByLabelText('Target name') as HTMLInputElement).value).toBe('Q1 retainers');
    expect((within(dialog).getByLabelText('Target amount (₹)') as HTMLInputElement).value).toBe('100000');
    expect((within(dialog).getByLabelText('Collected so far (₹)') as HTMLInputElement).value).toBe('25000');
    expect((within(dialog).getByLabelText(/^Deadline/) as HTMLInputElement).value).toBe('2027-01-15');
    expect((within(dialog).getByLabelText('Note') as HTMLTextAreaElement).value).toBe('Two clients');

    fireEvent.change(within(dialog).getByLabelText('Target name'), { target: { value: '  Updated target  ' } });
    fireEvent.change(within(dialog).getByLabelText('Target amount (₹)'), { target: { value: '120000' } });
    fireEvent.change(within(dialog).getByLabelText('Collected so far (₹)'), { target: { value: '30000' } });
    fireEvent.change(within(dialog).getByLabelText(/^Deadline/), { target: { value: '' } });
    fireEvent.change(within(dialog).getByLabelText('Note'), { target: { value: 'Revised note' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save target' }));

    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/money/m1', {
        method: 'PATCH',
        body: {
          name: 'Updated target',
          target_amount: 120000,
          collected_amount: 30000,
          deadline: null,
          note: 'Revised note',
        },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit money target' })).toBeNull());
  });

  it('validates target form values and keeps the dialog open when saving fails', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({
      data: makeBootstrap({ money: [target()] }),
      mutate: mutate as never,
    });
    renderWithStudio(<MoneyTab />, api);
    fireEvent.click(screen.getByRole('button', { name: /New target/ }));
    const dialog = screen.getByRole('dialog', { name: 'New money target' });
    const form = dialog.querySelector('form')!;
    const submit = within(dialog).getByRole('button', { name: 'Add target' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.change(within(dialog).getByLabelText('Target name'), { target: { value: '   ' } });
    fireEvent.change(within(dialog).getByLabelText('Target amount (₹)'), { target: { value: '-5' } });
    fireEvent.submit(form);
    expect(mutate).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText('Target name'), { target: { value: 'Valid' } });
    expect(submit.disabled).toBe(false);
    fireEvent.change(within(dialog).getByLabelText('Collected so far (₹)'), { target: { value: '-10' } });
    fireEvent.submit(form);
    expect(mutate).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText('Target amount (₹)'), { target: { value: '' } });
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Target amount (₹)'), { target: { value: '5000' } });
    fireEvent.change(within(dialog).getByLabelText('Collected so far (₹)'), { target: { value: '' } });
    fireEvent.click(submit);

    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/money', {
        method: 'POST',
        body: {
          name: 'Valid',
          target_amount: 5000,
          collected_amount: 0,
          deadline: null,
          note: '',
        },
      }),
    );
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'New money target' })).toBeTruthy());
    expect((within(dialog).getByRole('button', { name: 'Add target' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('asks for confirmation before deleting and honors cancel', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const api = makeStudioApi({
      data: makeBootstrap({ money: [target()] }),
      mutate: mutate as never,
    });
    renderWithStudio(<MoneyTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'Edit money target Q1 retainers' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit money target' });

    confirm.mockReturnValueOnce(false);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete target' }));
    expect(mutate).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete target' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/money/m1', { method: 'DELETE' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit money target' })).toBeNull());
  });

  it('logs positive, negative, and floored collections with success toasts', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({
      data: makeBootstrap({ money: [target({ id: 'm1', collected_amount: 25000 })] }),
      mutate: mutate as never,
    });
    renderWithStudio(<MoneyTab />, api);

    const input = screen.getByLabelText('Add amount collected for Q1 retainers') as HTMLInputElement;
    const log = screen.getByRole('button', { name: 'Log' }) as HTMLButtonElement;
    expect(log.disabled).toBe(true);

    fireEvent.change(input, { target: { value: '5000' } });
    expect(log.disabled).toBe(false);
    fireEvent.click(log);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/money/m1', {
        method: 'PATCH',
        body: { collected_amount: 30000 },
      }),
    );
    await waitFor(() => expect(input.value).toBe(''));
    expect(api.toast).toHaveBeenCalledWith('Logged ₹5,000', 'success');

    fireEvent.change(input, { target: { value: '-2000' } });
    fireEvent.click(log);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/money/m1', {
        method: 'PATCH',
        body: { collected_amount: 23000 },
      }),
    );
    await waitFor(() => expect(input.value).toBe(''));
    expect(api.toast).toHaveBeenCalledWith('Collection updated', 'success');

    fireEvent.change(input, { target: { value: '0' } });
    fireEvent.submit(input.closest('form')!);
    expect(mutate).toHaveBeenCalledTimes(2);

    fireEvent.change(input, { target: { value: '-99999' } });
    fireEvent.click(log);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/money/m1', {
        method: 'PATCH',
        body: { collected_amount: 0 },
      }),
    );
  });

  it('keeps the collection amount when logging fails', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({
      data: makeBootstrap({ money: [target()] }),
      mutate: mutate as never,
    });
    renderWithStudio(<MoneyTab />, api);
    const input = screen.getByLabelText('Add amount collected for Q1 retainers') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/money/m1', {
        method: 'PATCH',
        body: { collected_amount: 26000 },
      }),
    );
    expect(input.value).toBe('1000');
    expect(api.toast).not.toHaveBeenCalled();
  });

  it('renders complete, tone, missing deadline, and empty note branches', () => {
    renderWithStudio(
      <MoneyTab />,
      makeStudioApi({
        data: makeBootstrap({
          money: [
            target({
              id: 'm1',
              name: 'Zero target collected',
              target_amount: 0,
              collected_amount: 5000,
              deadline: null,
              note: '',
            }),
            target({
              id: 'm2',
              name: 'Complete target',
              target_amount: 50000,
              collected_amount: 50000,
              deadline: '2026-12-26',
            }),
            target({
              id: 'm3',
              name: 'Past target',
              target_amount: 100000,
              collected_amount: 25000,
              deadline: '2026-12-20',
            }),
            target({
              id: 'm4',
              name: 'Soon target',
              target_amount: 100000,
              collected_amount: 25000,
              deadline: '2026-12-25',
            }),
            target({
              id: 'm5',
              name: 'Later target',
              target_amount: 100000,
              collected_amount: 25000,
              deadline: '2027-02-15',
            }),
          ],
        }),
      }),
    );

    const cards = Array.from(document.querySelectorAll('article.st-money-card'));
    expect(cards.map((card) => card.querySelector('.st-money-name')!.textContent)).toEqual([
      'Past target',
      'Soon target',
      'Complete target',
      'Later target',
      'Zero target collected',
    ]);

    const zero = screen.getByRole('heading', { name: 'Zero target collected' }).closest('article')!;
    expect(zero.querySelector('.st-money-note')).toBeNull();
    expect(zero.className).not.toContain('is-complete');
    expect(within(zero).getByText('No deadline')).toBeTruthy();
    expect(within(zero).getByText('100%')).toBeTruthy();
    expect(within(zero).queryByText('Complete')).toBeNull();

    const complete = screen.getByRole('heading', { name: 'Complete target' }).closest('article')!;
    expect(complete.className).toContain('is-complete');
    expect(within(complete).getByText('Complete')).toBeTruthy();

    const past = screen.getByRole('heading', { name: 'Past target' }).closest('article')!;
    expect(past.querySelector('.st-goal-meta .st-meta')!.className).toContain('is-red');
    const soon = screen.getByRole('heading', { name: 'Soon target' }).closest('article')!;
    expect(soon.querySelector('.st-goal-meta .st-meta')!.className).toContain('is-gold');
    const later = screen.getByRole('heading', { name: 'Later target' }).closest('article')!;
    const laterMeta = later.querySelector('.st-goal-meta .st-meta')!;
    expect(laterMeta.className).not.toContain('is-red');
    expect(laterMeta.className).not.toContain('is-gold');
  });
});
