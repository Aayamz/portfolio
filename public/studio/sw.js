// public/studio/sw.js
// Plain JavaScript service worker (no TypeScript annotations). The studio is
// online-only: this worker only shows push notifications and handles clicks.

const NOTIFICATION_ICON = '/studio/icons/icon-192.png';
const NOTIFICATION_BADGE = '/studio/icons/badge-192.png';
const DEFAULT_URL = '/studio';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }
  const title = payload.title || 'Studio';
  const body = payload.body || '';
  const url = payload.url || DEFAULT_URL;

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: NOTIFICATION_ICON,
      badge: NOTIFICATION_BADGE,
      tag: payload.tag,
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = event.notification.data && event.notification.data.url;
  let target;
  try {
    target = new URL(rawUrl || DEFAULT_URL, self.location.origin).href;
  } catch {
    target = new URL(DEFAULT_URL, self.location.origin).href;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url === target && 'focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
      return undefined;
    }),
  );
});
