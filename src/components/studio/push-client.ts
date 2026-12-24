// Browser-side Web Push helpers. The studio is online-only; the service worker
// only handles push display + notification clicks and never caches requests.

export const SW_URL = '/studio/sw.js';
export const SW_SCOPE = '/studio';

export type NotificationPermissionState = NotificationPermission | 'unsupported';

export interface PushUiState {
  supported: boolean;
  permission: NotificationPermissionState;
  subscribed: boolean;
  endpoint: string | null;
}

export interface SerializedPushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export type PushPoster = (path: string, body: unknown) => Promise<unknown>;

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** VAPID public keys arrive base64url-encoded; PushManager wants raw bytes. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export function serializeSubscription(subscription: PushSubscription): SerializedPushSubscription | null {
  try {
    const json = subscription.toJSON();
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!json.endpoint || !p256dh || !auth) return null;
    return { endpoint: json.endpoint, keys: { p256dh, auth } };
  } catch {
    return null;
  }
}

export async function registerStudioServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
  } catch (error) {
    console.warn('[studio] service worker registration failed:', error);
    return null;
  }
}

async function findStudioRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return (await navigator.serviceWorker.getRegistration(SW_SCOPE)) ?? null;
  } catch {
    return null;
  }
}

export async function getPushUiState(): Promise<PushUiState> {
  if (!pushSupported()) {
    return { supported: false, permission: 'unsupported', subscribed: false, endpoint: null };
  }
  const permission = Notification.permission;
  const registration = await findStudioRegistration();
  let subscribed = false;
  let endpoint: string | null = null;
  if (registration) {
    try {
      const existing = await registration.pushManager.getSubscription();
      subscribed = Boolean(existing);
      endpoint = existing?.endpoint ?? null;
    } catch {
      subscribed = false;
    }
  }
  return { supported: true, permission, subscribed, endpoint };
}

/**
 * Ask for notification permission, subscribe this browser to Web Push and save
 * the subscription through the studio API. Returns an error message on failure.
 */
export async function enablePushNotifications(
  publicKey: string,
  post: PushPoster,
): Promise<{ ok: true; endpoint: string } | { ok: false; error: string }> {
  if (!pushSupported()) {
    return {
      ok: false,
      error: "Push isn't supported in this browser. On iPhone, add Studio to your Home Screen first (iOS 16.4+).",
    };
  }
  if (!publicKey) return { ok: false, error: 'Push is not configured on the server yet.' };

  let permission: NotificationPermission;
  try {
    permission = await Notification.requestPermission();
  } catch {
    return { ok: false, error: 'Could not ask for notification permission.' };
  }
  if (permission !== 'granted') {
    return { ok: false, error: 'Notifications are blocked. Allow them in your browser settings and try again.' };
  }

  const registration = await registerStudioServiceWorker();
  if (!registration) return { ok: false, error: 'The studio service worker could not be registered.' };

  try {
    await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      }));
    const payload = serializeSubscription(subscription);
    if (!payload) return { ok: false, error: 'Could not read the push subscription keys from this browser.' };
    await post('/push/subscribe', payload);
    return { ok: true, endpoint: subscription.endpoint };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not enable push on this device.' };
  }
}

export async function disablePushNotifications(post: PushPoster): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!pushSupported()) return { ok: true };
  const registration = await findStudioRegistration();
  if (!registration) return { ok: true };
  try {
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return { ok: true };
    await post('/push/unsubscribe', { endpoint: subscription.endpoint });
    await subscription.unsubscribe();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Could not turn off push on this device.' };
  }
}
