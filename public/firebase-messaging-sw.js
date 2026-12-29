/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/12.12.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.12.1/firebase-messaging-compat.js');

// Initialize Firebase app inside Service Worker using public project config from firebase-applet-config.json
// Allow dynamic config override via query params or fallback defaults
const urlParams = new URL(self.location.href).searchParams;
const firebaseConfig = {
  apiKey: urlParams.get('apiKey') || '',
  authDomain: urlParams.get('authDomain') || '',
  projectId: urlParams.get('projectId') || '',
  storageBucket: urlParams.get('storageBucket') || '',
  messagingSenderId: urlParams.get('messagingSenderId') || '',
  appId: urlParams.get('appId') || ''
};

if (firebaseConfig.apiKey && firebaseConfig.projectId && !firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const title = payload?.notification?.title || payload?.data?.title || 'MKS CLEANING REMINDER';
    const body = payload?.notification?.body || payload?.data?.body || 'You have an operational action due.';
    const targetRoute = payload?.data?.route || '/reminders';
    const tag = payload?.data?.dedupeKey || payload?.data?.reminderId || `mks-rem-${Date.now()}`;

    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      renotify: false,
      data: {
        route: targetRoute,
        recordId: payload?.data?.recordId || '',
        reminderId: payload?.data?.reminderId || ''
      }
    });
  });
}

// Handle standard Web Push events directly as well
self.addEventListener('push', (event) => {
  if (!event.data) return;
  try {
    const raw = event.data.json();
    // If Firebase messaging SDK already handled notification payload, skip duplicate
    if (raw && raw.notification && firebase.apps.length) return;

    const title = raw?.title || raw?.data?.title || 'MKS CLEANING REMINDER';
    const body = raw?.body || raw?.data?.body || 'Operational reminder due.';
    const route = raw?.route || raw?.data?.route || '/reminders';

    event.waitUntil(
      self.registration.showNotification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: raw?.dedupeKey || `mks-push-${Date.now()}`,
        data: { route }
      })
    );
  } catch {
    // non-json push payload
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetRoute = event.notification?.data?.route || '/reminders';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'MKS_NAVIGATE', route: targetRoute });
          return;
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(`/?route=${encodeURIComponent(targetRoute)}`);
      }
    })
  );
});
