import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentsTab } from '../Agents';
import { makeAgent, makeBootstrap, makeStudioApi, renderWithStudio } from './test-utils';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'clipboard');
  Reflect.deleteProperty(document, 'execCommand');
});

function agentData() {
  return makeBootstrap({
    agents: [
      makeAgent({
        id: 'ag1',
        slug: 'outreach-scout',
        name: 'Outreach Scout',
        role: 'Finds prospects and drafts outreach',
        description: 'Researches brands and drafts first-touch emails.',
        active: true,
        has_token: true,
        token_prefix: 'st_abc12',
        presence: 'online',
        heartbeat_summary: 'Scanned 12 prospects',
        last_seen_at: '2026-12-24T06:00:00.000Z',
      }),
      makeAgent({
        id: 'ag2',
        slug: 'analyst',
        name: 'Analyst',
        role: 'Reports on pipeline',
        description: '',
        active: false,
        has_token: true,
        token_prefix: '',
        presence: 'idle',
        heartbeat_summary: '',
        last_seen_at: '2026-12-24T05:00:00.000Z',
      }),
      makeAgent({
        id: 'ag3',
        slug: 'builder',
        name: 'Builder',
        role: 'Builds pages',
        description: 'Ships code.',
        active: true,
        has_token: false,
        token_prefix: '',
        presence: 'never',
        heartbeat_summary: '',
        last_seen_at: null,
      }),
    ],
  });
}

function cardFor(title: string): HTMLElement {
  return screen.getByRole('heading', { name: title }).closest('article') as HTMLElement;
}

describe('AgentsTab', () => {
  it('shows roster stats, sorted cards and agent details', () => {
    renderWithStudio(<AgentsTab />, makeStudioApi({ data: agentData() }));
    expect(document.querySelectorAll('.st-agent-card')).toHaveLength(3);
    // active agents first sorted by name: Builder then Outreach Scout, then paused Analyst
    const names = Array.from(document.querySelectorAll('.st-agent-name')).map((el) => el.textContent);
    expect(names).toEqual(['Builder', 'Outreach Scout', 'Analyst']);
    const stats = Array.from(document.querySelectorAll('.st-agent-stats .st-stat')).map((el) => el.textContent);
    expect(stats).toEqual(['3Agents on roster', '2Active', '1Online now']);
    expect(document.querySelector('.st-agent-stats .st-stat:last-child')?.className).toContain('is-gold');

    const scout = cardFor('Outreach Scout');
    expect(within(scout).getByText('Online')).toBeTruthy();
    expect(within(scout).getByText('Active')).toBeTruthy();
    expect(within(scout).getByText('Researches brands and drafts first-touch emails.')).toBeTruthy();
    expect(within(scout).getByText(/Scanned 12 prospects/)).toBeTruthy();
    expect(within(scout).getByText('st_abc12…')).toBeTruthy();
    expect(within(scout).getAllByText(/Last seen/).length).toBeGreaterThan(0);
    expect(within(scout).getByText('20 Dec')).toBeTruthy();

    const analyst = cardFor('Analyst');
    expect(analyst.className).toContain('is-paused');
    expect(within(analyst).getByText('Paused')).toBeTruthy();
    expect(within(analyst).getByText('Idle')).toBeTruthy();
    expect(within(analyst).getByText('issued')).toBeTruthy();
    expect(within(analyst).getByText('Enable')).toBeTruthy();

    const builder = cardFor('Builder');
    expect(within(builder).getByText('Never seen')).toBeTruthy();
    expect(within(builder).getByText('Never checked in')).toBeTruthy();
    expect(within(builder).getByText('none')).toBeTruthy();
  });

  it('shows the empty state and opens the create modal', () => {
    renderWithStudio(<AgentsTab />, makeStudioApi({ data: makeBootstrap() }));
    expect(screen.getByText('No agents yet.')).toBeTruthy();
    expect(document.querySelector('.st-agent-stats')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add your first agent' }));
    expect(screen.getByRole('dialog', { name: 'New agent' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'New agent' }));
    expect(screen.getByRole('dialog', { name: 'New agent' })).toBeTruthy();
  });

  it('creates an agent with a validated slug and reveals the token once', async () => {
    const mutate = vi.fn(async () => ({
      agent: makeAgent({ id: 'ag9', name: 'Growth Agent' }),
      token: 'st_secret_token',
    }));
    const api = makeStudioApi({ data: agentData(), mutate: mutate as never });
    renderWithStudio(<AgentsTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'New agent' }));
    const dialog = screen.getByRole('dialog', { name: 'New agent' });
    const create = screen.getByRole('button', { name: 'Create agent' }) as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/^Name/), { target: { value: '  Growth Agent  ' } });
    fireEvent.change(within(dialog).getByLabelText(/^Role/), { target: { value: '  Finds leads  ' } });
    fireEvent.change(within(dialog).getByLabelText(/^Slug \(optional\)/), { target: { value: 'Bad Slug!' } });
    expect((within(dialog).getByLabelText(/^Slug \(optional\)/) as HTMLInputElement).value).toBe('bad slug!');
    expect(within(dialog).getByText(/Use 2–31 lowercase letters/)).toBeTruthy();
    expect(create.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/^Slug \(optional\)/), { target: { value: 'growth-agent' } });
    expect(within(dialog).getByText(/Leave blank to derive/)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText(/^Description/), { target: { value: '  Handles outbound  ' } });
    expect(create.disabled).toBe(false);
    fireEvent.click(create);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/agents', {
        method: 'POST',
        body: { name: 'Growth Agent', role: 'Finds leads', description: 'Handles outbound', slug: 'growth-agent' },
      }),
    );
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Agent token' })).toBeTruthy());
    const tokenDialog = screen.getByRole('dialog', { name: 'Agent token' });
    expect(within(tokenDialog).getByText(/Copy the bearer token for Growth Agent now/)).toBeTruthy();
    expect(within(tokenDialog).getByLabelText('Bearer token for Growth Agent').textContent).toBe('st_secret_token');
    fireEvent.click(within(tokenDialog).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('omits slug when blank and keeps dialog open on failure', async () => {
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({ data: agentData(), mutate: mutate as never });
    renderWithStudio(<AgentsTab />, api);
    fireEvent.click(screen.getByRole('button', { name: 'New agent' }));
    const dialog = screen.getByRole('dialog', { name: 'New agent' });
    fireEvent.change(within(dialog).getByLabelText(/^Name/), { target: { value: 'No Slug' } });
    fireEvent.change(within(dialog).getByLabelText(/^Role/), { target: { value: 'Does things' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create agent' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/agents', {
        method: 'POST',
        body: { name: 'No Slug', role: 'Does things', description: '' },
      }),
    );
    expect(screen.getByRole('dialog', { name: 'New agent' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Agent token' })).toBeNull();
  });

  it('edits an existing agent with a read-only slug', async () => {
    const mutate = vi.fn(async () => ({ agent: makeAgent() }));
    const api = makeStudioApi({ data: agentData(), mutate: mutate as never });
    renderWithStudio(<AgentsTab />, api);
    const scout = cardFor('Outreach Scout');
    fireEvent.click(within(scout).getByRole('button', { name: /Edit/ }));
    const dialog = screen.getByRole('dialog', { name: 'Edit Outreach Scout' });
    expect(within(dialog).getByText(/Its token and status stay unchanged/)).toBeTruthy();
    const slug = within(dialog).getByLabelText('Agent slug (read only)') as HTMLInputElement;
    expect(slug.value).toBe('outreach-scout');
    expect(slug.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText(/^Name/), { target: { value: 'Outreach Pro' } });
    fireEvent.change(within(dialog).getByLabelText(/^Role/), { target: { value: 'Finds and drafts' } });
    fireEvent.change(within(dialog).getByLabelText(/^Description/), { target: { value: 'Updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/agents/ag1', {
        method: 'PATCH',
        body: { name: 'Outreach Pro', role: 'Finds and drafts', description: 'Updated' },
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('rotates tokens after confirmation and copies the revealed token', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const mutate = vi.fn(async () => ({ agent: makeAgent(), token: 'st_rotated_token' }));
    const api = makeStudioApi({ data: agentData(), mutate: mutate as never });
    renderWithStudio(<AgentsTab />, api);
    const scout = cardFor('Outreach Scout');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    confirm.mockReturnValueOnce(false);
    fireEvent.click(within(scout).getByRole('button', { name: /Rotate token/ }));
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.click(within(scout).getByRole('button', { name: /Rotate token/ }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/agents/ag1/token', { method: 'POST' }),
    );
    expect(api.toast).toHaveBeenCalledWith('Token rotated; previous token is now invalid', 'success');
    await act(async () => {});
    const tokenDialog = screen.getByRole('dialog', { name: 'Agent token' });
    expect(within(tokenDialog).getByLabelText('Bearer token for Outreach Scout').textContent).toBe('st_rotated_token');
    fireEvent.click(within(tokenDialog).getByRole('button', { name: /Copy token/ }));
    await waitFor(() => expect(api.toast).toHaveBeenCalledWith('Token copied', 'success'));
    expect(writeText).toHaveBeenCalledWith('st_rotated_token');
    await waitFor(() =>
      expect(within(screen.getByRole('dialog', { name: 'Agent token' })).getByRole('button', { name: /Copied/ })).toBeTruthy(),
    );
  });

  it('reports copy failures and ignores rotate failures', async () => {
    Object.defineProperty(document, 'execCommand', { value: vi.fn(() => false), configurable: true });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const mutate = vi.fn(async () => ({ agent: makeAgent(), token: 'st_rotated_token' }));
    const api = makeStudioApi({ data: agentData(), mutate: mutate as never });
    renderWithStudio(<AgentsTab />, api);
    fireEvent.click(within(cardFor('Outreach Scout')).getByRole('button', { name: /Rotate token/ }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Agent token' })).toBeTruthy());
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Copy token/ }));
    await waitFor(() =>
      expect(api.toast).toHaveBeenCalledWith(
        'Could not copy automatically. Select the token and copy it manually.',
        'error',
      ),
    );

    cleanup();
    const failing = vi.fn(async () => null);
    const failApi = makeStudioApi({ data: agentData(), mutate: failing as never });
    renderWithStudio(<AgentsTab />, failApi);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(within(cardFor('Outreach Scout')).getByRole('button', { name: /Rotate token/ }));
    await waitFor(() => expect(failing).toHaveBeenCalled());
    expect(failApi.toast).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Agent token' })).toBeNull();
  });

  it('pauses, enables and removes agents with toasts', async () => {
    const mutate = vi.fn(async () => ({ ok: true }));
    const api = makeStudioApi({ data: agentData(), mutate: mutate as never });
    renderWithStudio(<AgentsTab />, api);

    fireEvent.click(within(cardFor('Outreach Scout')).getByRole('button', { name: /Pause/ }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/agents/ag1', { method: 'PATCH', body: { active: false } }),
    );
    expect(api.toast).toHaveBeenCalledWith('Outreach Scout paused', 'info');

    fireEvent.click(within(cardFor('Analyst')).getByRole('button', { name: /Enable/ }));
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith('/agents/ag2', { method: 'PATCH', body: { active: true } }),
    );
    expect(api.toast).toHaveBeenCalledWith('Analyst enabled', 'success');

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    confirm.mockReturnValueOnce(false);
    fireEvent.click(within(cardFor('Outreach Scout')).getByRole('button', { name: /Remove/ }));
    expect(mutate).not.toHaveBeenCalledWith('/agents/ag1', { method: 'DELETE' });
    fireEvent.click(within(cardFor('Outreach Scout')).getByRole('button', { name: /Remove/ }));
    await waitFor(() => expect(mutate).toHaveBeenCalledWith('/agents/ag1', { method: 'DELETE' }));
    expect(api.toast).toHaveBeenCalledWith('Outreach Scout removed', 'info');
  });

  it('does not toast when pause fails and ignores double clicks while working', async () => {
    let resolveMutation: (value: unknown) => void = () => undefined;
    const mutate = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveMutation = resolve;
        }),
    );
    const api = makeStudioApi({ data: agentData(), mutate: mutate as never });
    renderWithStudio(<AgentsTab />, api);
    const scout = cardFor('Outreach Scout');
    fireEvent.click(within(scout).getByRole('button', { name: /Pause/ }));
    fireEvent.click(within(scout).getByRole('button', { name: /Pause/ }));
    expect(mutate).toHaveBeenCalledTimes(1);
    resolveMutation(null);
    await waitFor(() => expect(within(scout).getByRole('button', { name: /Pause/ })).toHaveProperty('disabled', false));
    expect(api.toast).not.toHaveBeenCalled();
  });
});
