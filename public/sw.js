// Service Worker der Con-Verwaltung: zeigt Push-Benachrichtigungen („Du bist nachgerückt“, „Mitteilung der Orga“) und öffnet beim Antippen die passende Stelle.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  // Jede Push-Nachricht muss sichtbar angezeigt werden (sonst beendet iOS das Abo).
  e.waitUntil(self.registration.showNotification(d.title || 'Spieltisch-Pinnwand', {
    body: d.body || '', icon: '/icon-192.png', badge: '/icon-192.png', tag: d.tag || undefined, data: { url: d.url || '/' },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const target = new URL(url, self.location.origin);
    for (const c of list) {
      if (new URL(c.url).pathname === target.pathname && 'focus' in c) { c.navigate(target.href); return c.focus(); }
    }
    return self.clients.openWindow(target.href);
  }));
});
