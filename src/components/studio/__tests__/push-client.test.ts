import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SW_SCOPE,
  SW_URL,
  disablePushNotifications,
  enablePushNotifications,
  getPushUiState,
  pushSupported,
  registerStudioServiceWorker,
  serializeSubscription,
  urlBase64ToUint8Array,
} from '../push-client';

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

function makeSubscription(endpoint = 'https://push.example/abc') {
  return {
    endpoint,
    toJSON: () => ({ endpoint, keys: { p256dh: 'p256dh-key', auth: 'auth-key' } }),
    unsubscribe: vi.fn(async () => true),
  };
}

function makeRegistration(subscription: ReturnType<typeof makeSubscription> | null, subscribe = vi.fn()) {
  const getSubscription = vi.fn(async () => subscription);
  return {
    pushManager: { getSubscription, subscribe },
    getSubscription,
  };
}

beforeEach(() => {
  savedGlobals.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
  restoreGlobals();
});

describe('push helpers', () => {
  it('decodes base64url VAPID keys to raw bytes', () => {
    expect(Array.from(urlBase64ToUint8Array('AQIDBAU'))).toEqual([1, 2, 3, 4, 5]);
    expect(Array.from(urlBase64ToUint8Array('u__-'))).toEqual([187, 255, 254]);
  });

  it('serializes push subscriptions and rejects incomplete ones', () => {
    expect(serializeSubscription(makeSubscription() as never)).toEqual({
      endpoint: 'https://push.example/abc',
      keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
    });
    expect(serializeSubscription({ toJSON: () => ({ endpoint: 'x' }) } as never)).toBeNull();
    expect(serializeSubscription({ toJSON: () => ({ endpoint: 'x', keys: { p256dh: 'p' } }) } as never)).toBeNull();
    expect(
      serializeSubscription({
        toJSON: () => {
          throw new Error('broken');
        },
      } as never),
    ).toBeNull();
  });

  it('reports unsupported when browser APIs are missing', () => {
    expect(pushSupported()).toBe(false);
  });

  it('detects support when service worker, PushManager and Notification exist', () => {
    setGlobal(navigator, 'serviceWorker', {});
    setGlobal(window, 'PushManager', function PushManager() {});
    setGlobal(window, 'Notification', function Notification() {});
    expect(pushSupported()).toBe(true);
  });

  it('registers the studio service worker under /studio', async () => {
    const registration = makeRegistration(null);
    const register = vi.fn(async () => registration);
    setGlobal(navigator, 'serviceWorker', { register, getRegistration: vi.fn() });
    await expect(registerStudioServiceWorker()).resolves.toBe(registration);
    expect(register).toHaveBeenCalledWith(SW_URL, { scope: SW_SCOPE });
    expect(SW_URL).toBe('/studio/sw.js');
    expect(SW_SCOPE).toBe('/studio');
  });

  it('returns null when service worker registration fails or is unavailable', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(registerStudioServiceWorker()).resolves.toBeNull();
    setGlobal(navigator, 'serviceWorker', {
      register: vi.fn(async () => {
        throw new Error('blocked');
      }),
    });
    await expect(registerStudioServiceWorker()).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();
  });

  it('reports unsupported push UI state when unsupported', async () => {
    await expect(getPushUiState()).resolves.toEqual({
      supported: false,
      permission: 'unsupported',
      subscribed: false,
      endpoint: null,
    });
  });

  it('reads permission and existing subscription from the studio registration', async () => {
    const subscription = makeSubscription('https://push.example/existing');
    const registration = makeRegistration(subscription);
    const getRegistration = vi.fn(async () => registration);
    setGlobal(navigator, 'serviceWorker', { getRegistration, register: vi.fn() });
    setGlobal(window, 'PushManager', function PushManager() {});
    setGlobal(window, 'Notification', { permission: 'granted' });
    await expect(getPushUiState()).resolves.toEqual({
      supported: true,
      permission: 'granted',
      subscribed: true,
      endpoint: 'https://push.example/existing',
    });
    expect(getRegistration).toHaveBeenCalledWith('/studio');

    const emptyReg = makeRegistration(null);
    setGlobal(navigator, 'serviceWorker', { getRegistration: vi.fn(async () => emptyReg), register: vi.fn() });
    await expect(getPushUiState()).resolves.toEqual({
      supported: true,
      permission: 'granted',
      subscribed: false,
      endpoint: null,
    });

    setGlobal(navigator, 'serviceWorker', { getRegistration: vi.fn(async () => undefined), register: vi.fn() });
    await expect(getPushUiState()).resolves.toMatchObject({ subscribed: false, endpoint: null });

    setGlobal(navigator, 'serviceWorker', {
      getRegistration: vi.fn(async () => {
        throw new Error('no sw');
      }),
      register: vi.fn(),
    });
    await expect(getPushUiState()).resolves.toMatchObject({ subscribed: false, endpoint: null });

    const failingReg = makeRegistration(null);
    failingReg.getSubscription.mockRejectedValueOnce(new Error('boom'));
    setGlobal(navigator, 'serviceWorker', { getRegistration: vi.fn(async () => failingReg), register: vi.fn() });
    await expect(getPushUiState()).resolves.toEqual({
      supported: true,
      permission: 'granted',
      subscribed: false,
      endpoint: null,
    });
  });
});

describe('enabling push notifications', () => {
  it('explains when push is unsupported or not configured', async () => {
    const post = vi.fn();
    await expect(enablePushNotifications('key', post)).resolves.toMatchObject({ ok: false });
    const unsupported = await enablePushNotifications('key', post);
    expect(unsupported.ok === false && unsupported.error).toContain("Push isn't supported");

    setGlobal(navigator, 'serviceWorker', { register: vi.fn() });
    setGlobal(window, 'PushManager', function PushManager() {});
    setGlobal(window, 'Notification', { permission: 'default', requestPermission: vi.fn() });
    const missingKey = await enablePushNotifications('', post);
    expect(missingKey.ok === false && missingKey.error).toBe('Push is not configured on the server yet.');
  });

  it('handles permission request failures and denied permission', async () => {
    const post = vi.fn();
    const prompt = vi.fn(async (): Promise<NotificationPermission> => {
      throw new Error('no prompt');
    });
    setGlobal(navigator, 'serviceWorker', { register: vi.fn() });
    setGlobal(window, 'PushManager', function PushManager() {});
    setGlobal(window, 'Notification', { permission: 'default', requestPermission: prompt });
    const failed = await enablePushNotifications('key', post);
    expect(failed).toEqual({ ok: false, error: 'Could not ask for notification permission.' });

    prompt.mockResolvedValue('denied');
    const denied = await enablePushNotifications('key', post);
    expect(denied.ok === false && denied.error).toContain('Notifications are blocked');
    expect(post).not.toHaveBeenCalled();
  });

  it('fails when the service worker cannot be registered', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    setGlobal(navigator, 'serviceWorker', {
      register: vi.fn(async () => {
        throw new Error('nope');
      }),
    });
    setGlobal(window, 'PushManager', function PushManager() {});
    setGlobal(window, 'Notification', { permission: 'default', requestPermission: vi.fn(async () => 'granted') });
    const result = await enablePushNotifications('key', vi.fn());
    expect(result).toEqual({ ok: false, error: 'The studio service worker could not be registered.' });
    expect(warn).toHaveBeenCalled();
  });

  it('subscribes, saves the subscription and returns the endpoint', async () => {
    const subscription = makeSubscription();
    const subscribe = vi.fn(async () => subscription);
    const registration = makeRegistration(null, subscribe);
    const requestPermission = vi.fn(async () => 'granted');
    setGlobal(navigator, 'serviceWorker', {
      register: vi.fn(async () => registration),
      ready: Promise.resolve(undefined),
    });
    setGlobal(window, 'PushManager', function PushManager() {});
    setGlobal(window, 'Notification', { permission: 'default', requestPermission });
    const post = vi.fn(async () => ({}));

    const result = await enablePushNotifications('AQIDBAU', post);
    expect(result).toEqual({ ok: true, endpoint: 'https://push.example/abc' });
    expect(subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: expect.any(Uint8Array),
    });
    const key = (subscribe.mock.calls[0] as unknown as [{ applicationServerKey: Uint8Array }])[0].applicationServerKey;
    expect(Array.from(key)).toEqual([1, 2, 3, 4, 5]);
    expect(post).toHaveBeenCalledWith('/push/subscribe', {
      endpoint: 'https://push.example/abc',
      keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
    });
  });

  it('reuses an existing subscription instead of subscribing again', async () => {
    const subscription = makeSubscription('https://push.example/existing');
    const subscribe = vi.fn();
    const registration = makeRegistration(subscription, subscribe);
    setGlobal(navigator, 'serviceWorker', {
      register: vi.fn(async () => registration),
      ready: Promise.resolve(undefined),
    });
    setGlobal(window, 'PushManager', function PushManager() {});
    setGlobal(window, 'Notification', { permission: 'granted', requestPermission: vi.fn(async () => 'granted') });
    const post = vi.fn(async () => ({}));
    const result = await enablePushNotifications('AQIDBAU', post);
    expect(result).toEqual({ ok: true, endpoint: 'https://push.example/existing' });
    expect(subscribe).not.toHaveBeenCalled();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('reports incomplete subscription payloads and errors', async () => {
    const brokenSub = { endpoint: 'https://push.example/x', toJSON: () => ({ endpoint: 'https://push.example/x' }) };
    const registration = makeRegistration(brokenSub as never);
    setGlobal(navigator, 'serviceWorker', {
      register: vi.fn(async () => registration),
      ready: Promise.resolve(undefined),
    });
    setGlobal(window, 'PushManager', function PushManager() {});
    setGlobal(window, 'Notification', { permission: 'default', requestPermission: vi.fn(async () => 'granted') });
    const incomplete = await enablePushNotifications('AQIDBAU', vi.fn());
    expect(incomplete).toEqual({ ok: false, error: 'Could not read the push subscription keys from this browser.' });

    const sub = makeSubscription();
    const throwing = makeRegistration(null, vi.fn(async () => sub));
    setGlobal(navigator, 'serviceWorker', {
      register: vi.fn(async () => throwing),
      ready: Promise.resolve(undefined),
    });
    const rejectingPost = vi.fn(async () => {
      throw new Error('server said no');
    });
    await expect(enablePushNotifications('AQIDBAU', rejectingPost)).resolves.toEqual({
      ok: false,
      error: 'server said no',
    });
    rejectingPost.mockRejectedValueOnce('plain string');
    await expect(enablePushNotifications('AQIDBAU', rejectingPost)).resolves.toEqual({
      ok: false,
      error: 'Could not enable push on this device.',
    });
  });
});

describe('disabling push notifications', () => {
  it('is a no-op when unsupported or there is nothing to unsubscribe', async () => {
    const post = vi.fn();
    await expect(disablePushNotifications(post)).resolves.toEqual({ ok: true });
    expect(post).not.toHaveBeenCalled();

    setGlobal(navigator, 'serviceWorker', { register: vi.fn(), getRegistration: vi.fn(async () => ({ pushManager: { getSubscription: vi.fn(async () => null) } })) });
    setGlobal(window, 'PushManager', function PushManager() {});
    setGlobal(window, 'Notification', { permission: 'default' });
    await expect(disablePushNotifications(post)).resolves.toEqual({ ok: true });
    expect(post).not.toHaveBeenCalled();

    setGlobal(navigator, 'serviceWorker', { register: vi.fn(), getRegistration: vi.fn(async () => undefined) });
    await expect(disablePushNotifications(post)).resolves.toEqual({ ok: true });
  });

  it('unsubscribes on the server and in the browser', async () => {
    const subscription = makeSubscription('https://push.example/abc');
    const registration = makeRegistration(subscription);
    setGlobal(navigator, 'serviceWorker', { register: vi.fn(), getRegistration: vi.fn(async () => registration) });
    setGlobal(window, 'PushManager', function PushManager() {});
    setGlobal(window, 'Notification', { permission: 'granted' });
    const post = vi.fn(async () => ({}));
    await expect(disablePushNotifications(post)).resolves.toEqual({ ok: true });
    expect(post).toHaveBeenCalledWith('/push/unsubscribe', { endpoint: 'https://push.example/abc' });
    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('returns the failure message when unsubscribe fails', async () => {
    const subscription = makeSubscription();
    const registration = makeRegistration(subscription);
    setGlobal(navigator, 'serviceWorker', { register: vi.fn(), getRegistration: vi.fn(async () => registration) });
    setGlobal(window, 'PushManager', function PushManager() {});
    setGlobal(window, 'Notification', { permission: 'granted' });
    const post = vi.fn(async () => {
      throw new Error('offline');
    });
    await expect(disablePushNotifications(post)).resolves.toEqual({ ok: false, error: 'offline' });
    post.mockRejectedValueOnce('nope');
    await expect(disablePushNotifications(post)).resolves.toEqual({
      ok: false,
      error: 'Could not turn off push on this device.',
    });
  });
});
