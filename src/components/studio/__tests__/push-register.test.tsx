import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PushProvider, usePushRegistration } from '../push-register';
import { makeStudioApi, renderWithStudio } from './test-utils';

const savedGlobals: Array<{ target: object; key: string; descriptor: PropertyDescriptor | undefined }> = [];

function setGlobal(target: object, key: string, value: unknown) {
  if (!savedGlobals.some((entry) => entry.target === target && entry.key === key)) {
    savedGlobals.push({ target, key, descriptor: Object.getOwnPropertyDescriptor(target, key) });
  }
  Object.defineProperty(target, key, { value, configurable: true, writable: true });
}

function restoreGlobals() {
  for (const { target, key, descriptor } of savedGlobals) {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else Reflect.deleteProperty(target, key);
  }
  savedGlobals.length = 0;
}

interface FakeSubscription {
  endpoint: string;
  toJSON: () => { endpoint: string; keys: { p256dh: string; auth: string } };
  unsubscribe: ReturnType<typeof vi.fn>;
}

function makePushEnv(
  permission: 'default' | 'granted' | 'denied' = 'default',
  promptResult: NotificationPermission = 'granted',
) {
  let current: FakeSubscription | null = null;
  const sub: FakeSubscription = {
    endpoint: 'https://push.example/sub',
    toJSON: () => ({ endpoint: sub.endpoint, keys: { p256dh: 'p256dh', auth: 'auth' } }),
    unsubscribe: vi.fn(async () => {
      current = null;
      return true;
    }),
  };
  const subscribe = vi.fn(async () => {
    current = sub;
    return sub;
  });
  const getSubscription = vi.fn(async () => current);
  const registration = { pushManager: { getSubscription, subscribe } };
  const register = vi.fn(async () => registration);
  const requestPermission = vi.fn(async () => promptResult);
  setGlobal(navigator, 'serviceWorker', {
    register,
    getRegistration: vi.fn(async () => registration),
    ready: Promise.resolve(registration),
  });
  setGlobal(window, 'PushManager', function PushManager() {});
  setGlobal(window, 'Notification', { permission, requestPermission });
  return {
    sub,
    register,
    registration,
    getSubscription,
    subscribe,
    requestPermission,
    setCurrent(value: FakeSubscription | null) {
      current = value;
    },
  };
}

let latest: ReturnType<typeof usePushRegistration> | null = null;

function Probe() {
  const push = usePushRegistration();
  latest = push;
  return (
    <div>
      <span data-testid="supported">{String(push.supported)}</span>
      <span data-testid="configured">{String(push.configured)}</span>
      <span data-testid="permission">{push.permission}</span>
      <span data-testid="subscribed">{String(push.subscribed)}</span>
      <span data-testid="busy">{String(push.busy)}</span>
      <button type="button" onClick={() => void push.enable()}>
        enable
      </button>
      <button type="button" onClick={() => void push.disable()}>
        disable
      </button>
    </div>
  );
}

function renderPush(api = makeStudioApi()) {
  return renderWithStudio(
    <PushProvider>
      <Probe />
    </PushProvider>,
    api,
  );
}

beforeEach(() => {
  latest = null;
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  restoreGlobals();
});

describe('PushProvider', () => {
  it('requires the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Probe />)).toThrow('usePushRegistration must be used inside PushProvider');
    spy.mockRestore();
  });

  it('reports unsupported browsers and toasts when enabling without configuration', async () => {
    const api = makeStudioApi();
    renderPush(api);
    expect(screen.getByTestId('supported').textContent).toBe('false');
    expect(screen.getByTestId('configured').textContent).toBe('false');

    await act(async () => {
      await latest!.enable();
    });
    expect(api.toast).toHaveBeenCalledWith('Push notifications are not configured on the server yet.', 'error');
  });

  it('enables and disables a configured subscription on a supported browser', async () => {
    const env = makePushEnv('default');
    const mutate = vi.fn(async () => ({}));
    const api = makeStudioApi({
      data: makeStudioData(),
      mutate: mutate as never,
    });
    renderPush(api);

    await waitFor(() => expect(screen.getByTestId('supported').textContent).toBe('true'));
    expect(screen.getByTestId('configured').textContent).toBe('true');
    expect(env.register).toHaveBeenCalledWith('/studio/sw.js', { scope: '/studio' });

    await act(async () => {
      await latest!.enable();
    });
    expect(env.requestPermission).toHaveBeenCalledTimes(1);
    expect(env.subscribe).toHaveBeenCalledTimes(1);
    expect(mutate).toHaveBeenCalledWith(
      '/push/subscribe',
      { method: 'POST', body: { endpoint: env.sub.endpoint, keys: { p256dh: 'p256dh', auth: 'auth' } } },
      { silent: true },
    );
    expect(api.toast).toHaveBeenCalledWith('Notifications enabled on this device', 'success');
    await waitFor(() => expect(screen.getByTestId('subscribed').textContent).toBe('true'));
    expect(screen.getByTestId('busy').textContent).toBe('false');

    await act(async () => {
      await latest!.disable();
    });
    expect(mutate).toHaveBeenCalledWith(
      '/push/unsubscribe',
      { method: 'POST', body: { endpoint: env.sub.endpoint } },
      { silent: true },
    );
    expect(env.sub.unsubscribe).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByTestId('subscribed').textContent).toBe('false'));
    expect(api.toast).toHaveBeenCalledWith('Notifications turned off on this device', 'info');
  });

  it('auto-refreshes an existing subscription when permission was already granted', async () => {
    const env = makePushEnv('granted');
    env.setCurrent(env.sub);
    const mutate = vi.fn(async () => ({}));
    const api = makeStudioApi({ data: makeStudioData(), mutate: mutate as never });
    renderPush(api);
    await waitFor(() =>
      expect(mutate).toHaveBeenCalledWith(
        '/push/subscribe',
        expect.objectContaining({ method: 'POST' }),
        { silent: true },
      ),
    );
    expect(env.subscribe).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId('subscribed').textContent).toBe('true'));
    expect(api.toast).not.toHaveBeenCalledWith('Notifications enabled on this device', 'success');
  });

  it('surfaces server errors from the mutation as a toast', async () => {
    makePushEnv('default');
    const mutate = vi.fn(async () => null);
    const api = makeStudioApi({ data: makeStudioData(), mutate: mutate as never });
    renderPush(api);
    await waitFor(() => expect(screen.getByTestId('supported').textContent).toBe('true'));
    await act(async () => {
      await latest!.enable();
    });
    expect(api.toast).toHaveBeenCalledWith('The server could not save this push subscription.', 'error');
    expect(screen.getByTestId('subscribed').textContent).toBe('false');
  });

  it('ignores re-entrant enable clicks while a request is in flight', async () => {
    const env = makePushEnv('default');
    let resolveSubscribe: (value: FakeSubscription) => void = () => undefined;
    env.subscribe.mockImplementation(
      () =>
        new Promise<FakeSubscription>((resolve) => {
          resolveSubscribe = resolve;
        }),
    );
    const mutate = vi.fn(async () => ({}));
    const api = makeStudioApi({ data: makeStudioData(), mutate: mutate as never });
    renderPush(api);
    await waitFor(() => expect(screen.getByTestId('supported').textContent).toBe('true'));

    fireEvent.click(screen.getByRole('button', { name: 'enable' }));
    await waitFor(() => expect(screen.getByTestId('busy').textContent).toBe('true'));
    fireEvent.click(screen.getByRole('button', { name: 'enable' }));
    expect(env.requestPermission).toHaveBeenCalledTimes(1);
    await act(async () => {
      env.setCurrent(env.sub);
      resolveSubscribe(env.sub);
    });
    await waitFor(() => expect(screen.getByTestId('subscribed').textContent).toBe('true'));
    expect(mutate).toHaveBeenCalledTimes(1);
  });
});

function makeStudioData() {
  return {
    ...makeStudioApi().data,
    push: { configured: true, publicKey: 'AQIDBAU', subscriptions: 0 },
  };
}
