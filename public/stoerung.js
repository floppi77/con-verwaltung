// Abstürze der Seite melden (Verwaltung › Überblick bzw. Einstellungen › Störungen). Muss als erstes Skript geladen werden.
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
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t !== window && t.tagName === 'SCRIPT') return report('Script not loaded', '', t.src);
    if (e.message) report((e.error && e.error.name && e.message.indexOf(e.error.name) < 0 ? e.error.name + ': ' : '') + e.message, e.error && e.error.stack, e.filename + ':' + e.lineno + ':' + e.colno);
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason; if (!r || r.status) return; // Antworten des Servers mit verständlicher Meldung sind kein Absturz
    report((r.name && r.name !== 'Error' ? r.name + ': ' : '') + (r.message || r), r.stack);
  });
})();
