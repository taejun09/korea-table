self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
// No offline page cache: meal data and notification preferences must stay fresh.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data?.json() || {}; } catch {}
  const target = new URL(data.url || '/', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil(self.registration.showNotification(data.title || '한국 밥상', {
    body: data.body || '오늘의 급식을 확인해 보세요.',
    icon: '/img/android-chrome-192x192.png',
    badge: '/img/android-chrome-192x192.png',
    tag: data.tag || 'meal',
    data: {url},
    timestamp: Date.now()
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = event.notification.data?.url || self.location.origin;
    const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) { await client.navigate(url); return client.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});
