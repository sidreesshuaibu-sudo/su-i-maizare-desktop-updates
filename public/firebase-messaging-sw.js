// Firebase Cloud Messaging Service Worker for background push notifications
// This service worker handles background push events when SU & I MAIZARE is closed.

importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

// Initialize Firebase in Service Worker if configuration is available
try {
  firebase.initializeApp({
    apiKey: "AIzaSyDummyKeyForPwaBackgroundPush",
    projectId: "ai-studio-5e8de769-5054-4b50-a01e-3a3d087448ef",
    messagingSenderId: "627722367969",
    appId: "1:627722367969:web:5e8de76950544b50a01e3a",
  });

  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    console.log('[firebase-messaging-sw.js] Received background message: ', payload);
    const notificationTitle = payload.notification?.title || 'SU & I MAIZARE Shop Alert';
    const notificationOptions = {
      body: payload.notification?.body || 'New update in shop inventory or sales.',
      icon: '/pwa-192x192.png',
      badge: '/favicon.ico',
      data: {
        targetPath: payload.data?.targetPath || '/dashboard',
      },
    };

    self.registration.showNotification(notificationTitle, notificationOptions);
  });
} catch (err) {
  console.warn('Firebase Messaging SW init notice:', err);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetPath = event.notification.data?.targetPath || '/dashboard';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(targetPath);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetPath);
      }
    })
  );
});

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
