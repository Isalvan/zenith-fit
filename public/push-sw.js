self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data?.json() || {}; } catch { /* Payload vacío o antiguo. */ }
  event.waitUntil(self.registration.showNotification(payload.title || 'Hora de entrenar', {
    body: payload.body || 'Tu sesión programada empieza ahora.',
    icon: '/pwa-192.png', badge: '/pwa-192.png',
    tag: payload.tag || 'zenith-reminder', data: { url: payload.url || '/' },
    ...(payload.tag === 'zenith-rest' ? { renotify: true, vibrate: [200, 100, 200] } : {})
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL(event.notification.data?.url || '/', self.location.origin);
    if (target.origin !== self.location.origin) return;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === target.origin) {
        await client.navigate(target.href);
        return client.focus();
      }
    }
    return self.clients.openWindow(target.href);
  })());
});
