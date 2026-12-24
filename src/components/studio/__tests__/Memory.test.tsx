import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MEMORY_KEY_PATTERN, MemoryTab, parseMemoryTags } from '../Memory';
import {
  makeAgent,
  makeBootstrap,
  makeMemory,
  makeStudioApi,
  renderWithStudio,
} from './test-utils';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('memory helpers', () => {
  it('parses, trims, dedupes and limits tags', () => {
    expect(parseMemoryTags('')).toEqual([]);
    expect(parseMemoryTags(' pricing, objection ,, pricing ,  ')).toEqual(['pricing', 'objection']);
    expect(parseMemoryTags(`${'x'.repeat(50)}, ${'y'.repeat(45)}`)).toEqual(['x'.repeat(40), 'y'.repeat(40)]);
    const many = Array.from({ length: 25 }, (_, i) => `tag${i}`).join(',');
    const parsed = parseMemoryTags(many);
    expect(parsed).toHaveLength(20);
    expect(parsed[19]).toBe('tag19');
  });

  it('validates memory keys', () => {
    expect(MEMORY_KEY_PATTERN.test('selling.objection.price')).toBe(true);
    expect(MEMORY_KEY_PATTERN.test('a')).toBe(true);
    expect(MEMORY_KEY_PATTERN.test('Bad Key')).toBe(false);
    expect(MEMORY_KEY_PATTERN.test('')).toBe(false);
    expect(MEMORY_KEY_PATTERN.test(`a${'b'.repeat(120)}`)).toBe(false);
    expect(MEMORY_KEY_PATTERN.test('a'.repeat(120))).toBe(true);
  });
});

function memoryData() {
  return makeBootstrap({
    agents: [makeAgent({ id: 'ag1', name: 'Outreach Scout' })],
    memory: [
      makeMemory({
        id: 'mem1',
        key: 'selling.objection.price',
        title: 'Price objection',
        content: 'Lead with the outcome, then the price.',
        tags: ['pricing', 'objection'],
        scope: 'selling',
        trust: 'verified',
        status: 'active',
        updated_at: '2026-12-23T10:00:00.000Z',
      }),
      makeMemory({
        id: 'mem2',
        key: 'code.deploy.checklist',
        title: '',
        content: 'Run astro check before build.',
        tags: [],
        scope: 'code',
        trust: 'unreviewed',
        status: 'active',
        source: 'agent',
        agent_id: 'ag1',
        updated_at: '2026-12-22T10:00:00.000Z',
      }),
      makeMemory({
        id: 'mem3',
        key: 'video.hook.rules',
        title: 'Hook rules',
        content: 'First three seconds matter.',
        scope: 'video',
        trust: 'verified',
        status: 'archived',
        tags: ['video'],
        updated_at: '2026-12-21T10:00:00.000Z',
      }),
      makeMemory({
        id: 'mem4',
        key: 'project.scope.note',
        title: 'Old scope',
        content: 'Superseded note.',
        scope: 'project',
        status: 'superseded',
        trust: 'verified',
        updated_at: '2026-12-20T10:00:00.000Z',
      }),
      makeMemory({
        id: 'mem5',
        key: 'global.deleted.note',
        title: 'Deleted note',
        content: 'Soft deleted entry.',
        scope: 'global',
        status: 'active',
        trust: 'unreviewed',
        deleted_at: '2026-12-19T10:00:00.000Z',
        updated_at: '2026-12-19T10:00:00.000Z',
      }),
    ],
  });
}

function cardFor(title: string): HTMLElement {
  return screen.getByRole('heading', { name: title }).closest('article') as HTMLElement;
}

describe('MemoryTab', () => {
  it('counts, filters by status/scope/search, and clears filters', () => {
    renderWithStudio(<MemoryTab />, makeStudioApi({ data: memoryData() }));
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Active2', 'Archived3', 'All5']);
    // Memory tabs only show labels (no counts) since options omit count
    const resultLine = () => document.querySelector('.st-result-line')?.textContent ?? '';
    expect(resultLine()).toContain('Showing 2 of 5 entries');
    expect(screen.getByRole('heading', { name: 'Price objection' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'code.deploy.checklist' })).toBeTruthy();
    expect(screen.getByText('You')).toBeTruthy();
    expect(screen.getByText('Outreach Scout')).toBeTruthy();
    expect(screen.getByText('Verified')).toBeTruthy();
    expect(screen.getByText('Unreviewed')).toBeTruthy();
    expect(screen.getAllByText('Confidence 90%').length).toBeGreaterThan(0);
    expect(screen.getByText('#pricing')).toBeTruthy();
    expect(screen.getByText('#objection')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /^Archived/ }));
    expect(resultLine()).toContain('Showing 3 of 5 entries');
    expect(screen.getAllByText('Archived').length).toBeGreaterThan(0);
    expect(screen.getByText('Superseded')).toBeTruthy();
    expect(screen.getByText('Deleted note')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Filter by scope'), { target: { value: 'video' } });
    expect(resultLine()).toContain('Showing 1 of 5 entries');

    fireEvent.change(screen.getByLabelText('Filter by scope'), { target: { value: 'all' } });
    fireEvent.click(screen.getByRole('tab', { name: /^All/ }));
    expect(resultLine()).toContain('Showing 5 of 5 entries');

    fireEvent.change(screen.getByLabelText('Search memory'), { target: { value: 'agent' } });
    expect(resultLine()).toContain('Showing 1 of 5 entries');
    expect(screen.getByRole('heading', { name: 'code.deploy.checklist' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Search memory'), { target: { value: 'zzz' } });
    expect(screen.getByText('No entries match those filters.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(resultLine()).toContain('Showing 5 of 5 entries');
    expect((screen.getByLabelText('Search memory') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Filter by scope') as HTMLSelectElement).value).toBe('all');
  });

  it('shows empty state and opens the create modal', () => {
    renderWithStudio(<MemoryTab />, makeStudioApi({ data: makeBootstrap() }));
    expect(screen.getByText('No memory yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add memory' }));
    expect(screen.getByRole('dialog', { name: 'New memory' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'New entry' }));
    expect(screen.getByRole('dialog', { name: 'New memory' })).toBeTruthy();
    expect(screen.getByText(/Owner entries are stored/)).toBeTruthy();
  });

  it('toggles trust, archives with confirmation and restores', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({ data: memoryData(), mutate: mutate as never });
    renderWithStudio(<MemoryTab />, api);

    fireEvent.click(screen.getByRole('button', { name: 'Mark selling.objection.price unreviewed' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/memory/mem1', { method: 'PATCH', body: { trust: 'unreviewed' } }),
    );
    expect(api.toast).toHaveBeenCalledWith('Marked unreviewed', 'success');

    fireEvent.click(screen.getByRole('button', { name: 'Mark code.deploy.checklist verified' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/memory/mem2', { method: 'PATCH', body: { trust: 'verified' } }),
    );
    expect(api.toast).toHaveBeenCalledWith('Marked verified', 'success');

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Archive memory selling.objection.price' }));
    expect(mutate).not.toHaveBeenCalledWith('/memory/mem1', { method: 'DELETE' });
    fireEvent.click(screen.getByRole('button', { name: 'Archive memory selling.objection.price' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith('/memory/mem1', { method: 'DELETE' }));
    expect(api.toast).toHaveBeenCalledWith('Memory archived', 'info');

    fireEvent.click(screen.getByRole('tab', { name: /^Archived/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Restore memory video.hook.rules' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/memory/mem3', { method: 'PATCH', body: { status: 'active' } }),
    );
    expect(api.toast).toHaveBeenCalledWith('Memory restored', 'success');
  });

  it('does not toast when trust or archive mutations fail', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({ data: memoryData(), mutate: mutate as never });
    renderWithStudio(<MemoryTab />, api);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Mark selling.objection.price unreviewed' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: 'Archive memory selling.objection.price' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(2));
    expect(api.toast).not.toHaveBeenCalled();
  });

  it('creates a memory entry with parsed tags and clamped confidence', async () => {
    const mutate = vi.fn(async () => ({ id: 'mem9' }));
    const api = makeStudioApi({ data: makeBootstrap(), mutate: mutate as never });
    renderWithStudio(<MemoryTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'New entry' }));
    const dialog = screen.getByRole('dialog', { name: 'New memory' });
    const add = within(dialog).getByRole('button', { name: 'Add memory' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/^Key/), { target: { value: 'bad key!' } });
    expect(within(dialog).getByText(/Use 1–120 chars/)).toBeTruthy();
    expect(add.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/^Key/), { target: { value: '  selling.new.rule  ' } });
    fireEvent.change(within(dialog).getByLabelText(/^Title/), { target: { value: '  New rule  ' } });
    fireEvent.change(within(dialog).getByLabelText('Content'), { target: { value: 'Always ask for the referral.' } });
    fireEvent.change(within(dialog).getByLabelText('Scope'), { target: { value: 'selling' } });
    fireEvent.change(within(dialog).getByLabelText(/^Tags/), { target: { value: 'pricing, referral, pricing' } });
    fireEvent.change(within(dialog).getByLabelText('Confidence (%)'), { target: { value: '140' } });
    fireEvent.change(within(dialog).getByLabelText('Trust'), { target: { value: 'unreviewed' } });
    expect(add.disabled).toBe(false);
    fireEvent.submit(dialog.querySelector('form') as HTMLFormElement);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/memory', {
        method: 'POST',
        body: {
          scope: 'selling',
          key: 'selling.new.rule',
          title: 'New rule',
          content: 'Always ask for the referral.',
          tags: ['pricing', 'referral'],
          confidence: 1,
          trust: 'unreviewed',
        },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps create dialog open on failure and submits empty use defaults', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({ data: makeBootstrap(), mutate: mutate as never });
    renderWithStudio(<MemoryTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'New entry' }));
    const dialog = screen.getByRole('dialog', { name: 'New memory' });
    fireEvent.change(within(dialog).getByLabelText(/^Key/), { target: { value: 'valid.key' } });
    fireEvent.change(within(dialog).getByLabelText('Content'), { target: { value: 'Body' } });
    fireEvent.change(within(dialog).getByLabelText('Confidence (%)'), { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add memory' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/memory',
        expect.objectContaining({
          body: expect.objectContaining({
            scope: 'global',
            key: 'valid.key',
            title: '',
            tags: [],
            confidence: 0,
            trust: 'verified',
          }),
        }),
      ),
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('edits an entry with existing values and updates via PATCH', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({ data: memoryData(), mutate: mutate as never });
    renderWithStudio(<MemoryTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'Edit memory selling.objection.price' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit memory' });
    expect(within(dialog).getByText(/Source: owner/)).toBeTruthy();
    expect((within(dialog).getByLabelText(/^Key/) as HTMLInputElement).value).toBe('selling.objection.price');
    expect((within(dialog).getByLabelText(/^Tags/) as HTMLInputElement).value).toBe('pricing, objection');
    expect((within(dialog).getByLabelText('Confidence (%)') as HTMLInputElement).value).toBe('90');
    fireEvent.change(within(dialog).getByLabelText(/^Title/), { target: { value: 'Updated title' } });
    fireEvent.change(within(dialog).getByLabelText('Content'), { target: { value: 'Updated content' } });
    fireEvent.change(within(dialog).getByLabelText('Confidence (%)'), { target: { value: '-10' } });
    fireEvent.submit(dialog.querySelector('form') as HTMLFormElement);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/memory/mem1', {
        method: 'PATCH',
        body: {
          scope: 'selling',
          key: 'selling.objection.price',
          title: 'Updated title',
          content: 'Updated content',
          tags: ['pricing', 'objection'],
          confidence: 0,
          trust: 'verified',
        },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
