// Lädt die Seite neu, wenn sie beim Start auf alte und neue Dateien gemischt trifft (kurz nach einem Update), und meldet Abstürze (Verwaltung › Überblick bzw. Einstellungen › Störungen). Muss als erstes Skript geladen werden.
// Gesendet werden nur Bereich, Codestelle, Meldung und Version; der Server entfernt alles, was nach persönlichen Angaben aussieht (src/stoerungen.ts).
(function () {
  'use strict';
  var sent = {}, left = 5;
  // Kein Fehler der App: Netz weg, abgebrochene Anfragen, Erweiterungen, bekannte harmlose Browser-Meldungen
  var IGNORE = /Script error|ResizeObserver loop|AbortError|aborted|Failed to fetch|NetworkError|Load failed|network connection was lost|Keine Verbindung|No connection|The operation (was|is) (canceled|cancelled|insecure)|Importing a module script failed|error loading dynamically imported module/i;
  function area() {
    var p = location.pathname;
    return /\/verwaltung/.test(p) ? 'Verwaltung' : /\/anmeldung/.test(p) ? 'Anmeldung' : /^\/c\//.test(p) ? 'Pinnwand' : /^#\/einstellungen/.test(location.hash) ? 'Einstellungen' : 'Startseite';
  }
  function report(message, stack, file) {
    message = String(message || ''); stack = String(stack || '');
    if (!message || left < 1 || navigator.onLine === false || IGNORE.test(message) || /(chrome|moz|safari-web)-extension:/.test(stack + file)) return;
    var m = /([\w-]+\.js)(?:\?[^:\s)]*)?(:\d+(?::\d+)?)/.exec(stack) || /([\w-]+\.js)(?:\?[^:]*)?(:\d+(?::\d+)?)?/.exec(file || ''), at = m ? m[1] + (m[2] || '') : '';
    if (sent[message + at]) return;
    sent[message + at] = 1; left--;
    try {
      fetch('/api/stoerung', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ area: area(), at: at, message: message.slice(0, 600), version: window.CV_VERSION || '' }) }).catch(function () {});
    } catch (e) { /* nichts zu machen */ }
  }
  /* ---------- Start: Nach einem Update liefert der Server bis zu einer Minute alte und neue Dateien gemischt aus. Dann passt etwas nicht
     zusammen, und die Seite bliebe leer. Solange sie noch nicht steht, werden Fehler zurückgehalten und die Seite lädt sich selbst neu,
     mit wachsendem Abstand und höchstens fünfmal. Steht sie (window.CV_READY), ändert sich hier nichts mehr. ---------- */
  var KEY = 'cv.neuladen', WAIT = [2, 4, 8, 15, 25], ready = false, leaving = false, held = [], timer = 0, box = null;
  function attempts() { // null: Der Browser merkt sich nichts – dann nie von selbst neu laden (sonst endlos)
    try { sessionStorage.setItem(KEY + '.t', '1'); sessionStorage.removeItem(KEY + '.t'); var s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return s && Date.now() - s.t < 3e5 ? s.n : 0; } catch (e) { return null; }
  }
  function flush() { var l = held; held = []; for (var i = 0; i < l.length; i++) report(l[i][0], l[i][1], l[i][2]); }
  function notice(again) {
    var en = window.CV_LANG === 'en', b;
    if (box) box.remove();
    box = document.createElement('div'); box.setAttribute('role', 'status'); box.setAttribute('translate', 'no'); box.id = 'cv-neuladen';
    box.style.cssText = 'position:fixed;z-index:9999;left:16px;right:16px;top:40%;margin:0 auto;max-width:420px;padding:18px 20px;border-radius:16px;text-align:center;font:600 16px/1.45 system-ui,sans-serif;background:#fff;color:#1b2430;border:1px solid #c9d1db;box-shadow:0 12px 40px rgba(0,0,0,.25)';
    box.textContent = again ? (en ? 'This page is being updated and will reload by itself in a moment.' : 'Die Seite wird gerade aktualisiert und lädt sich gleich von selbst neu.')
      : (en ? 'The page could not be loaded. Please try again in a minute.' : 'Die Seite ließ sich nicht laden. Bitte versuch es in einer Minute noch einmal.');
    if (!again) {
      b = document.createElement('button'); b.type = 'button'; b.textContent = en ? 'Reload' : 'Neu laden';
      b.style.cssText = 'display:block;margin:14px auto 0;min-height:44px;padding:8px 20px;border:0;border-radius:12px;font:inherit;background:#1b2430;color:#fff;cursor:pointer';
      b.onclick = function () { try { sessionStorage.removeItem(KEY); } catch (e) { /* egal */ } leaving = true; location.reload(); };
      box.appendChild(b);
    }
    (document.body || document.documentElement).appendChild(box);
  }
  function check() {
    timer = 0; if (ready) return;
    if (navigator.onLine === false) { window.addEventListener('online', check, { once: true }); return; }
    var n = attempts();
    if (n === null || n >= WAIT.length) { flush(); notice(false); return; }
    notice(true);
    timer = setTimeout(function () {
      try { sessionStorage.setItem(KEY, JSON.stringify({ n: n + 1, t: Date.now() })); } catch (e) { return; }
      leaving = true; location.reload();
    }, WAIT[n] * 1000);
  }
  /* Firefox bricht beim Verlassen oder Neuladen laufende Downloads ab und meldet das als Fehler am Skript. Ob eine Datei wirklich fehlt, zeigt
     sich erst, wenn die Seite danach noch da ist: also kurz warten, und beim Weggehen verwerfen, was gerade erst kam. */
  var lost = [];
  function scriptLost(src) {
    if (!ready) { problem('Script not loaded', '', src); if (held.length) held[held.length - 1][3] = Date.now(); return; }
    lost.push(setTimeout(function () { report('Script not loaded', '', src); }, 1500));
  }
  function problem(message, stack, file) {
    if (ready) return report(message, stack, file);
    if (!message || IGNORE.test(message) || /(chrome|moz|safari-web)-extension:/.test(String(stack || '') + file)) return;
    held.push([message, stack, file]);
    if (!timer && !box) timer = setTimeout(check, 1200); // kurz warten: Vielleicht steht die Seite trotzdem gleich
  }
  /** Die Seite steht (Aufruf am Ende des Starts von app.js, verwaltung.js, anmeldung.js und Pinnwand). */
  window.CV_READY = function () {
    if (ready) return; ready = true; clearTimeout(timer); timer = 0; if (box) { box.remove(); box = null; }
    try { sessionStorage.removeItem(KEY); } catch (e) { /* egal */ }
    flush();
  };
  window.addEventListener('pagehide', function () {
    while (lost.length) clearTimeout(lost.pop());
    held = held.filter(function (h) { return !h[3] || Date.now() - h[3] > 1000; });
    if (!ready && !leaving) flush(); // jemand gibt auf: dann doch melden
  });
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t !== window && t.tagName === 'SCRIPT') return scriptLost(t.src);
    if (e.message) problem((e.error && e.error.name && e.message.indexOf(e.error.name) < 0 ? e.error.name + ': ' : '') + e.message, e.error && e.error.stack, e.filename + ':' + e.lineno + ':' + e.colno);
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason; if (!r || r.status) return; // Antworten des Servers mit verständlicher Meldung sind kein Absturz
    problem((r.name && r.name !== 'Error' ? r.name + ': ' : '') + (r.message || r), r.stack);
  });
})();
