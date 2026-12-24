import { cleanup, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bootstrap } from '../../../lib/studio/types';
import { App } from '../App';
import type { StudioTab } from '../context';
import {
  makeApproval,
  makeBootstrap,
  makeStudioApi,
  makeSubmission,
  renderWithStudio,
} from './test-utils';

const pushMocks = vi.hoisted(() => ({
  supported: vi.fn(),
  register: vi.fn(),
  getState: vi.fn(),
  enable: vi.fn(),
  disable: vi.fn(),
}));

vi.mock('../push-client', () => ({
  pushSupported: () => pushMocks.supported(),
  registerStudioServiceWorker: () => pushMocks.register(),
  getPushUiState: () => pushMocks.getState(),
  enablePushNotifications: (key: string, post: unknown) => pushMocks.enable(key, post),
  disablePushNotifications: (post: unknown) => pushMocks.disable(post),
}));

const unsupportedState = {
  supported: false,
  permission: 'unsupported',
  subscribed: false,
  endpoint: null,
};

const unsubscribedState = {
  supported: true,
  permission: 'default',
  subscribed: false,
  endpoint: null,
};

const subscribedState = {
  supported: true,
  permission: 'granted',
  subscribed: true,
  endpoint: 'https://push.example/sub',
};

function resetPushMocks() {
  for (const fn of Object.values(pushMocks)) fn.mockReset();
  pushMocks.supported.mockReturnValue(false);
  pushMocks.register.mockResolvedValue(undefined);
  pushMocks.getState.mockResolvedValue(unsupportedState);
  pushMocks.enable.mockResolvedValue({ ok: true });
  pushMocks.disable.mockResolvedValue({ ok: true });
}

function renderApp(
  overrides: Partial<Bootstrap> = {},
  apiOverrides: Parameters<typeof makeStudioApi>[0] = {},
) {
  const api = makeStudioApi({ data: makeBootstrap(overrides), ...apiOverrides });
  const result = renderWithStudio(<App />, api);
  return { ...result, api };
}

function stubLocation() {
  const assign = vi.fn();
  vi.stubGlobal('location', {
    assign,
    pathname: '/studio',
    href: 'http://localhost:4321/studio',
  });
  return assign;
}

beforeEach(() => {
  resetPushMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('App shell', () => {
  it('renders navigation, active tab, badges, identity, skip link, and footer', () => {
    renderApp({
      me: { login: 'Aayamz', name: 'Aayam Soni', avatar_url: '' },
      approvals: [
        makeApproval({ id: 'a1', status: 'pending' }),
        makeApproval({ id: 'a2', title: 'Second', status: 'pending' }),
        makeApproval({ id: 'a3', title: 'Done', status: 'approved' }),
      ],
      submissions: [
        makeSubmission({ id: 's1', status: 'pending' }),
        makeSubmission({ id: 's2', title: 'Resolved', status: 'accepted' }),
      ],
    });

    expect(screen.getByRole('link', { name: 'Skip to content' }).getAttribute('href')).toBe('#studio-main');
    expect(screen.getByRole('main').getAttribute('id')).toBe('studio-main');
    expect(screen.getByRole('link', { name: 'Studio home' }).getAttribute('href')).toBe('/studio');
    expect(screen.getByText('Studio')).toBeTruthy();
    expect(screen.getByText('Command Center')).toBeTruthy();

    const nav = screen.getByRole('navigation', { name: 'Studio modules' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/studio',
      '/studio/tasks',
      '/studio/plans',
      '/studio/goals',
      '/studio/money',
      '/studio/prospects',
      '/studio/approvals',
      '/studio/inbox',
      '/studio/agents',
      '/studio/memory',
      '/studio/activity',
    ]);
    expect(within(nav).getByRole('link', { name: /Today/ }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: /Tasks/ }).getAttribute('aria-current')).toBeNull();
    expect(within(nav).getByRole('link', { name: /Approvals/ }).textContent).toBe('Approvals2');
    expect(within(nav).getByRole('link', { name: /Inbox/ }).textContent).toBe('Inbox1');

    expect(document.querySelector('.st-owner-initial')!.textContent).toBe('A');
    expect(screen.getByText('Aayam Soni')).toBeTruthy();
    expect(screen.getByTitle('Signed in as @Aayamz')).toBeTruthy();
    expect(screen.getByText('Private to @Aayamz')).toBeTruthy();
    expect(screen.getByText('2026-12-24 · IST')).toBeTruthy();
  });

  it('caps the approvals badge at 99+', () => {
    renderApp(
      {},
      {
        tab: 'activity',
        data: makeBootstrap({
          approvals: Array.from({ length: 100 }, (_, index) =>
            makeApproval({ id: `a${index}`, title: `Approval ${index}`, status: 'pending' }),
          ),
        }),
      },
    );
    const nav = screen.getByRole('navigation', { name: 'Studio modules' });
    expect(within(nav).getByRole('link', { name: /Approvals/ }).textContent).toBe('Approvals99+');
  });

  it('uses the login and avatar URL when available', () => {
    renderApp({
      me: { login: 'zoe', name: '', avatar_url: 'https://avatars.example/zoe.png' },
    });
    const avatar = document.querySelector('.st-owner-avatar') as HTMLImageElement;
    expect(avatar.tagName).toBe('IMG');
    expect(avatar.getAttribute('src')).toBe('https://avatars.example/zoe.png');
    expect(avatar.getAttribute('alt')).toBe('');
    expect(document.querySelector('.st-owner-initial')).toBeNull();
    expect(screen.getAllByText('zoe').length).toBeGreaterThan(0);
  });

  it('falls back to an initial from the login when no name or avatar exists', () => {
    renderApp({ me: { login: 'zoe', name: '', avatar_url: '' } });
    expect(document.querySelector('.st-owner-initial')!.textContent).toBe('Z');
  });

  it('navigates on plain left clicks and ignores modified clicks', () => {
    const { api } = renderApp();
    const nav = screen.getByRole('navigation', { name: 'Studio modules' });
    const tasks = within(nav).getByRole('link', { name: /Tasks/ });

    const plain = createEvent.click(tasks);
    fireEvent(tasks, plain);
    expect(plain.defaultPrevented).toBe(true);
    expect(api.navigate).toHaveBeenCalledWith('/studio/tasks');

    vi.mocked(api.navigate).mockClear();
    fireEvent.click(tasks, { button: 1 });
    fireEvent.click(tasks, { ctrlKey: true });
    fireEvent.click(tasks, { metaKey: true });
    fireEvent.click(tasks, { shiftKey: true });
    fireEvent.click(tasks, { altKey: true });
    expect(api.navigate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('link', { name: 'Studio home' }));
    expect(api.navigate).toHaveBeenCalledWith('/studio');
  });

  it('renders every tab from the tab prop', () => {
    const tabs: Array<[StudioTab, string | RegExp]> = [
      ['overview', /Good afternoon, Aayam/],
      ['tasks', 'Tasks'],
      ['plans', 'Plans'],
      ['goals', 'Goals'],
      ['money', 'Money'],
      ['prospects', 'Prospects'],
      ['approvals', 'Approvals'],
      ['inbox', 'Inbox'],
      ['agents', 'Agents'],
      ['memory', 'Memory'],
      ['activity', 'Activity'],
    ];
    for (const [tab, heading] of tabs) {
      const { unmount } = renderApp({}, { tab });
      expect(screen.getByRole('heading', { level: 1, name: heading })).toBeTruthy();
      const nav = screen.getByRole('navigation', { name: 'Studio modules' });
      const link = nav.querySelector('a[aria-current="page"]');
      expect(link).toBeTruthy();
      unmount();
    }
  });

  it('marks the active tab link for non-default tabs', () => {
    renderApp({}, { tab: 'money' });
    const nav = screen.getByRole('navigation', { name: 'Studio modules' });
    expect(within(nav).getByRole('link', { name: /Money/ }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: /Today/ }).getAttribute('aria-current')).toBeNull();
  });

  it('shows the unsupported push state', () => {
    renderApp();
    const chip = screen.getByRole('button', { name: /Alerts unavailable/ }) as HTMLButtonElement;
    expect(chip.disabled).toBe(true);
    expect(chip.getAttribute('aria-pressed')).toBe('false');
    expect(chip.getAttribute('title')).toBe("Push notifications aren't supported in this browser");
    expect(pushMocks.register).not.toHaveBeenCalled();
  });

  it('shows Alerts off when push is supported but not configured', async () => {
    pushMocks.supported.mockReturnValue(true);
    pushMocks.getState.mockResolvedValue(unsubscribedState);
    const { api } = renderApp({ push: { configured: false, publicKey: null, subscriptions: 0 } });

    const chip = await screen.findByRole('button', { name: /Alerts off/ });
    expect(chip.getAttribute('title')).toBe('Push notifications need VAPID keys on the server');
    expect(pushMocks.register).toHaveBeenCalledTimes(1);

    fireEvent.click(chip);
    await waitFor(() =>
      expect(api.toast).toHaveBeenCalledWith(
        'Push notifications are not configured on the server yet.',
        'error',
      ),
    );
    expect(pushMocks.enable).not.toHaveBeenCalled();
  });

  it('enables, shows busy state, turns alerts on, and disables again', async () => {
    pushMocks.supported.mockReturnValue(true);
    pushMocks.getState
      .mockResolvedValueOnce(unsubscribedState)
      .mockResolvedValueOnce(subscribedState)
      .mockResolvedValue(unsubscribedState);
    let resolveEnable!: (value: { ok: boolean }) => void;
    pushMocks.enable.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveEnable = resolve;
        }),
    );
    let resolveDisable!: (value: { ok: boolean }) => void;
    pushMocks.disable.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDisable = resolve;
        }),
    );

    const { api } = renderApp({ push: { configured: true, publicKey: 'BEnkey', subscriptions: 0 } });
    const chip = await screen.findByRole('button', { name: /Enable alerts/ });
    expect(chip.getAttribute('title')).toBe('Enable push notifications on this device');
    expect(chip.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(chip);
    await waitFor(() => {
      const working = screen.getByRole('button', { name: /Working…/ }) as HTMLButtonElement;
      expect(working.disabled).toBe(true);
    });
    expect(pushMocks.enable).toHaveBeenCalledWith('BEnkey', expect.any(Function));
    resolveEnable({ ok: true });

    await waitFor(() => {
      const on = screen.getByRole('button', { name: /Alerts on/ });
      expect(on.getAttribute('aria-pressed')).toBe('true');
      expect(on.getAttribute('title')).toBe('Turn off push notifications on this device');
    });
    expect(api.toast).toHaveBeenCalledWith('Notifications enabled on this device', 'success');

    fireEvent.click(screen.getByRole('button', { name: /Alerts on/ }));
    await waitFor(() => expect(pushMocks.disable).toHaveBeenCalledWith(expect.any(Function)));
    expect((screen.getByRole('button', { name: /Working…/ }) as HTMLButtonElement).disabled).toBe(true);
    resolveDisable({ ok: true });

    await waitFor(() => expect(screen.getByRole('button', { name: /Enable alerts/ })).toBeTruthy());
    expect(api.toast).toHaveBeenCalledWith('Notifications turned off on this device', 'info');
  });

  it('shows Alerts on for an existing subscription and surfaces enable failures', async () => {
    pushMocks.supported.mockReturnValue(true);
    pushMocks.getState.mockResolvedValue(subscribedState);
    pushMocks.disable.mockResolvedValue({ ok: false, error: 'Could not unsubscribe' });
    const { api } = renderApp({ push: { configured: true, publicKey: 'BEnkey', subscriptions: 1 } });

    const chip = await screen.findByRole('button', { name: /Alerts on/ });
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(chip);
    await waitFor(() => expect(api.toast).toHaveBeenCalledWith('Could not unsubscribe', 'error'));

    cleanup();
    pushMocks.getState.mockResolvedValue(unsubscribedState);
    pushMocks.enable.mockResolvedValue({ ok: false, error: 'Permission denied' });
    const second = renderApp({ push: { configured: true, publicKey: 'BEnkey', subscriptions: 0 } });
    const enableChip = await screen.findByRole('button', { name: /Enable alerts/ });
    fireEvent.click(enableChip);
    await waitFor(() => expect(second.api.toast).toHaveBeenCalledWith('Permission denied', 'error'));
  });

  it('signs out, waits for logout, and redirects to login', async () => {
    const assign = stubLocation();
    let resolveFetch!: (value: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderApp();

    const button = screen.getByRole('button', { name: 'Sign out of Studio' }) as HTMLButtonElement;
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByText('Signing out…')).toBeTruthy());
    expect((screen.getByRole('button', { name: 'Sign out of Studio' }) as HTMLButtonElement).disabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith('/api/studio/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Sign out of Studio' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch(new Response(null, { status: 204 }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/studio/login'));
  });

  it('redirects to login even when the logout request fails', async () => {
    const assign = stubLocation();
    const fetchMock = vi.fn(async () => {
      throw new Error('offline');
    });
    vi.stubGlobal('fetch', fetchMock);
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out of Studio' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/studio/login'));
  });
});
