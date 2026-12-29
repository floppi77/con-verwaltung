// Service Worker der Con-Verwaltung: hält die Pinnwand-Hülle für unterwegs ohne Netz bereit und zeigt Push-Benachrichtigungen („Du bist nachgerückt“, „Mitteilung der Orga“) und öffnet beim Antippen die passende Stelle.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('cv-') && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim())));

/* Offline (nur die Pinnwand): Seite, Skripte, Wörterbuch und Farbschema – immer zuerst aus dem Netz, der Speicher nur ohne Verbindung.
   Nie gespeichert: Daten der Schnittstelle (/api/…, außer Sprache und Wörterbuch), Kalender-Abos, Verwaltung und Anmeldung.
   Eigene Partien und Infos legt die Seite selbst ab (localStorage) – nicht hier. */
const SHELL = 'cv-shell-1';
const SHELL_PATHS = /^\/(c\/[a-z0-9-]{3,40}\/?|c\/[a-z0-9-]{3,40}\/(theme\.css|icon\.svg)|pinnwand(-[a-z]+)?\.js|con-api\.js|i18n\.js|stoerung\.js|anfasser\.(js|css)|leiste\.js|demo\.js|icon\.svg|icon-192\.png|apple-touch-icon\.png|api\/sprache\.js|api\/i18n-en\.js)$/;
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin || !SHELL_PATHS.test(u.pathname)) return;
  const key = u.origin + u.pathname; // ohne ?v=… und ?t=…: je Datei nur ein Stand
  e.respondWith(fetch(r).then(res => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); e.waitUntil(caches.open(SHELL).then(c => c.put(key, copy)).catch(() => {})); }
    return res;
  }).catch(() => caches.open(SHELL).then(c => c.match(key)).then(m => m || Response.error())));
});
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
