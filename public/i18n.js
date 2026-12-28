// Zweite Sprache (Englisch) für alle Seiten. Lädt synchron im <head> nach /api/sprache.js.
// Übersetzt alles, was auf der Seite erscheint (Texte, placeholder, aria-label, title, alt, Dialoge), über das
// Wörterbuch Deutsch → Englisch (src/i18n/en.json, gleiche Logik wie src/i18n/i18n.ts). Ohne Eintrag bleibt ein Text deutsch.
// Nicht übersetzt: Eingabefelder, Textbereiche und alles in [translate="no"] (Namen, Chats, Texte der Orga).
(function () {
  'use strict';
  var currency = window.CV_CURRENCY || 'EUR';
  var currencySymbol = { USD: '$', GBP: '£', EUR: '€', CHF: 'CHF' }[currency] || currency;
  document.documentElement.style.setProperty('--currency', JSON.stringify(currencySymbol));
  var LANG = window.CV_LANG === 'en' ? 'en' : 'de';
  var EN = LANG === 'en' ? (window.CV_EN || {}) : {};
  // Zeitformat der Instanz (Admin › Sprache & Zeitformat): 12 Stunden zeigt Uhrzeiten mit AM/PM. Eingabefelder bleiben bei 24 Stunden.
  var TIME12 = window.CV_TIME === '12h';
  var EXAMPLE = /(z\.\s?B\.|e\.\s?g\.|[Zz]um Beispiel|[Ff]or example|\bwie|\blike)\s*[„"“(]?\s*$/;
  /** „21:00 Uhr“ → „9:00 PM“, „ab 18 Uhr“ → „ab 6 PM“; schon umgestellte Zeiten, Beispiele („z. B. 14:30“) und 24:00 bleiben. Gleiche Regel wie to12h in src/i18n/i18n.ts. */
  function to12(s) {
    if (!TIME12 || !s || !/\d/.test(s)) return s;
    var ap = function (h) { return h < 12 ? 'AM' : 'PM'; }, h12 = function (h) { return h % 12 || 12; };
    // Beispiele für Eingabefelder („z. B. 14:30“, „wie 14:30“) und „24:00“ (Eingaberegel) bleiben wie sie sind
    var ex = function (str, at) { return EXAMPLE.test(str.slice(Math.max(0, at - 18), at)); };
    return s.replace(/(^|[^\d:.])(\d{1,2}):(\d{2})(?![\d:])(?![\s\u00A0]*[AP]M\b)(?:\s*Uhr\b)?/g, function (m, pre, h, mi, at, str) {
      return +h > 23 || +mi > 59 || ex(str, at + pre.length) ? m : pre + h12(+h) + ':' + mi + '\u00A0' + ap(+h);
    }).replace(/(^|[^\d:.,])(\d{1,2})\s+Uhr\b/g, function (m, pre, h, at, str) { return +h > 23 || ex(str, at + pre.length) ? m : pre + h12(+h) + '\u00A0' + ap(+h); });
  }
  var pats = null;
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function patterns() {
    if (pats) return pats;
    // {*} = Teil wird mitübersetzt, {~} = Inhalt von Menschen (Name, Text der Orga) bleibt wie er ist
    pats = Object.keys(EN).filter(function (k) { return /\{[*~]\}/.test(k); })
      .sort(function (a, b) { return b.replace(/\{[*~]\}/g, '').length - a.replace(/\{[*~]\}/g, '').length; })
      .map(function (k) {
        var parts = k.split(/\{[*~]\}/), keep = (k.match(/\{[*~]\}/g) || []).map(function (x) { return x === '{~}'; }),
          lit = parts.reduce(function (a, b) { return b.length > a.length ? b : a; }, ''),
          soft = keep.map(function (x, j) { return x || (parts[j].slice(-1) === '„' && parts[j + 1].charAt(0) === '“'); }); // „Name“: kein deutscher Rest
        // Lücke ganz am Ende darf leer sein („Noch keine Partie gestartet{*}“ passt auch ohne Zusatz)
        var body = parts.map(esc).join('([\\s\\S]+?)'), tail = parts[parts.length - 1] === '' && parts.length > 1 ? body.replace(/\(\[\\s\\S\]\+\?\)$/, '([\\s\\S]*?)') : body;
        return { re: new RegExp('^' + tail + '$'), to: EN[k], lit: lit, keep: keep, soft: soft }; // lit: schneller Vortest
      });
    return pats;
  }
  var cache = new Map();
  // Unübersetzter deutscher Satzteil in einem Musterteil? Dann passt das Muster nicht (lieber ganz deutsch als halb). Gleiche Regel wie src/i18n/i18n.ts.
  var GERMAN = /(^|[\s(„"–-])(der|die|das|und|oder|nicht|ist|sind|ein|eine|einen|einem|dem|den|des|für|mit|von|vom|zu|zum|zur|bei|beim|auf|aus|nach|noch|nur|wird|werden|kann|bitte|hier|es|wir|du|dich|dir|ich|sie|er|dein|deine|wer|wie|wann|wo|als|auch|schon|gibt|fehlt|ab|bis|im|am|ohne|pro|jetzt|gerade|kein|keine|alle|neu|neue|offen|gesperrt|gelöscht|angemeldet|eingetragen|zugesagt|bezahlt|warten|wartet|z\. B\.)(?=$|[\s.,:;!?)“"–-])|(^|\s)[a-zäöüß]*[äöüß][a-zäöüß]*(?=$|[\s.,:;!?)“"])/;
  function residue(orig, out) { return out === orig && GERMAN.test(orig); }
  function core(s, depth) {
    if (Object.prototype.hasOwnProperty.call(EN, s)) return EN[s];
    if (depth > 7 || !/[A-Za-zÄÖÜäöüß]/.test(s)) return undefined;
    var ps = patterns();
    for (var i = 0; i < ps.length; i++) {
      if (ps[i].lit && s.indexOf(ps[i].lit) < 0) continue;
      var m = s.match(ps[i].re);
      if (!m) continue;
      var keep = ps[i].keep, caps = m.slice(1), parts = caps.map(function (x, j) { return keep[j] ? x : tr(x, depth + 1); }), n = 0, bad = false;
      for (var k = 0; k < caps.length; k++) if (!ps[i].soft[k] && residue(caps[k], parts[k])) { bad = true; break; }
      if (bad) continue;
      return ps[i].to.replace(/\{(\d+|\*)\}/g, function (_, k) { var v = parts[k === '*' ? n++ : Number(k) - 1]; return v == null ? '' : v; });
    }
    return undefined;
  }
  var EMOJI = /^((?:[\u2190-\u2BFF\uFE0F\u200D]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|\uD83E[\uDC00-\uDFFF])+\s+)([\s\S]+)$/;
  function tr(s, depth) {
    var m = s.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (!m[2]) return s;
    var hit = core(m[2], depth);
    if (hit !== undefined) return m[1] + hit + m[3];
    if (/\s\s|\n/.test(m[2])) { var flat = core(m[2].replace(/\s+/g, ' '), depth); if (flat !== undefined) return m[1] + flat + m[3]; } // Zeilenumbrüche aus dem HTML
    var ic = m[2].match(EMOJI); // „🥩 mit Fleisch“: Symbol vorne, Rest übersetzen
    if (ic) { var rest = tr(ic[2], depth); if (rest !== ic[2]) return m[1] + ic[1] + rest + m[3]; }
    if (m[2].indexOf('\n') >= 0) return m[1] + m[2].split(/(\n+)/).map(function (p) { return /^\n+$/.test(p) ? p : tr(p, depth); }).join('') + m[3];
    return s;
  }
  // Deutsche Substantive sind groß, im Wörterbuch stehen sie fürs Satzinnere klein („3 nights“). Steht so ein Wort als ganzer
  // Textknoten allein (Überschrift, Knopf, Filter: „Warteliste“ → „Waiting list“), beginnt es groß. Nur auf der Seite, nicht in t():
  // Teile wie ' Nächte' (mit Leerzeichen davor) und kurze Einheiten (h, min) bleiben klein.
  function cap(orig, out) { return /^\p{Lu}/u.test(orig) && /^\p{Ll}\p{L}{3}/u.test(out) ? out.charAt(0).toUpperCase() + out.slice(1) : out; }
  /** Deutschen Text übersetzen; {1}, {2} … im Ergebnis durch die weiteren Werte ersetzen. */
  // Zeitangaben, die der Server deutsch schreibt („Mo 14.06., 12:40 Uhr“), auf Englisch wie dort: „Mon 14/06, 12:40“
  var WD_EN = { So: 'Sun', Mo: 'Mon', Di: 'Tue', Mi: 'Wed', Do: 'Thu', Fr: 'Fri', Sa: 'Sat' };
  function dateEn(s) { return s.replace(/\b(So|Mo|Di|Mi|Do|Fr|Sa) (\d{2})\.(\d{2})\., (\d{1,2}:\d{2}) Uhr/g, function (m, w, d, mo, c) { return WD_EN[w] + ' ' + d + '/' + mo + ', ' + c; }); }
  function t(s) {
    var vars = Array.prototype.slice.call(arguments, 1);
    if (s == null) return s;
    s = String(s);
    var out = s;
    if (LANG === 'en' && s) {
      if (cache.has(s)) out = cache.get(s);
      else { out = tr(s, 0); if (out !== s) out = out.replace(/([^.])\.\.(?=\s|$)/g, '$1.'); out = dateEn(out); if (cache.size < 20000) cache.set(s, out); } // „… by Clara Fu..“ → ein Punkt
    }
    return vars.length ? out.replace(/\{(\d+)\}/g, function (x, k) { var v = vars[Number(k) - 1]; return v == null ? x : String(v); }) : out;
  }

  /* ---------- Übersetzen beim Zusammenbauen (Weg 1): Text der App geht durch T() / tf(), Eingaben nie ---------- */
  // Umgestellter Code setzt Text der App selbst zusammen: T('Knopf') bzw. tf('von {*}', name). Namen und Texte von Menschen werden erst
  // danach eingesetzt und können deshalb nicht mehr als Wörterbucheintrag missverstanden werden. Die Elemente solchen Codes tragen
  // translate="no"; der Seitenübersetzer lässt sie in Ruhe.
  var altKeys = null;
  function exactEntry(key) {
    if (Object.prototype.hasOwnProperty.call(EN, key)) return EN[key];
    if (!altKeys) { altKeys = {}; for (var k in EN) if (k.indexOf('{~}') >= 0) altKeys[k.replace(/\{~\}/g, '{*}')] = EN[k]; }
    return Object.prototype.hasOwnProperty.call(altKeys, key) ? altKeys[key] : undefined;
  }
  /** Text der App übersetzen (ganze Texte, auch mit festen Zahlen); Uhrzeiten folgen der Einstellung der Instanz. */
  function T(s) {
    s = String(s == null ? '' : s);
    if (LANG !== 'en') return to12(s);
    var out = t(s);
    return to12(cap(s, out));
  }
  /** Vorlage mit Lücken: tf('von {*}', name) – übersetzt wird die Vorlage, die Werte werden danach eingesetzt (Wörterbuch: „{*}“/„{~}“, Ergebnis mit {1}, {2} …). */
  function tf(tpl) {
    var args = Array.prototype.slice.call(arguments, 1), key = String(tpl), to = LANG === 'en' ? exactEntry(key) : undefined, i = 0, held = [];
    // Werte (Namen, Texte von Menschen) bleiben unangetastet; nur reine Uhrzeiten („20:00“, „14:00–16:00“) folgen der 12-/24-Stunden-Einstellung
    var TIMEARG = /^\d{1,2}:\d{2}(?:\s*[–-]\s*\d{1,2}:\d{2})?$/;
    var val = function (v) { v = v == null ? '' : String(v); if (TIMEARG.test(v)) return v; held.push(v); return '\uE000' + (held.length - 1) + '\uE001'; };
    var fill = function (str, numbered) { i = 0; return str.replace(numbered ? /\{(\d+|\*)\}/g : /\{[*~]\}/g, function (_, n) { return val(args[numbered && n !== '*' ? Number(n) - 1 : i++]); }); }; // {1} oder {*} (der Reihe nach) im Ergebnis
    var back = function (s) { return s.replace(/\uE000(\d+)\uE001(\.(?!\.))?/g, function (_, n, dot) { var v = held[Number(n)]; return dot && !/\.$/.test(v) ? v + dot : v; }); }; // „Cleo Cl.“ am Satzende: kein doppelter Punkt
    if (to !== undefined) return back(to12(cap(key, fill(to, true))));
    var de = fill(key, false); // kein Eintrag (oder Deutsch): Vorlage mit den Werten füllen; Englisch dann wie bisher über das Muster versuchen
    return back(LANG === 'en' ? to12(cap(de, t(de))) : to12(de));
  }

  /* ---------- Seite übersetzen ---------- */
  var ATTRS = ['placeholder', 'aria-label', 'title', 'alt', 'data-label', 'label']; // label: Gruppen in Auswahllisten (optgroup)
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, CODE: 1, PRE: 1, NOSCRIPT: 1 };
  function skipped(el) {
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      if (SKIP[e.tagName] || e.isContentEditable) return true;
      var tn = e.getAttribute('translate');
      if (tn === 'no') return true;
      if (tn === 'yes') return false;
    }
    return false;
  }
  // „5“ + <small>Partien</small> ist eine Zahl mit Einheit: dann bleibt es klein („5 games“)
  function afterNum(n) {
    var p = n.previousSibling || (n.parentElement && n.parentElement.previousSibling);
    return !!(p && /\d\s*$/.test(p.textContent || ''));
  }
  // Was wir selbst eingesetzt haben, nicht noch einmal übersetzen: „Mark as favourite: Krebstiere“ passt sonst auf das allgemeine
  // Muster „{*}: {*}“ und übersetzte den Namen im zweiten Durchgang (die Beobachtung der Änderung ruft doAttrs/doText erneut auf).
  var produced = new Set();
  function made(s) { if (produced.size < 20000) produced.add(s); return s; }
  function doText(n) {
    var v = n.nodeValue;
    if (!v || !n.parentElement || skipped(n.parentElement) || produced.has(v)) return;
    var x = v;
    if (LANG === 'en' && /[A-Za-zÄÖÜäöüß]/.test(v)) { x = t(v); if (!afterNum(n)) x = cap(v, x); }
    x = to12(x);
    if (x !== v) n.nodeValue = made(x);
  }
  function doAttrs(el) {
    if (el.tagName === 'TEXTAREA' ? skipped(el.parentElement) : skipped(el)) return; // Textfeld: Inhalt nie, Platzhalter schon
    for (var i = 0; i < ATTRS.length; i++) {
      var a = el.getAttribute(ATTRS[i]);
      if (a && !produced.has(a)) { var x = LANG === 'en' ? cap(a, t(a)) : a; if (ATTRS[i] !== 'placeholder') x = to12(x); if (x !== a) el.setAttribute(ATTRS[i], made(x)); } // Platzhalter zeigen das Eingabeformat (24 Std.)
    }
    // Knöpfe als <input type="submit|button" value="…">
    if (el.tagName === 'INPUT' && /^(submit|button|reset)$/.test(el.type) && el.value) { var y = t(el.value); if (y !== el.value) el.value = y; }
  }
  function walk(root) {
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) { if (SKIP[root.tagName]) { if (root.tagName === 'TEXTAREA') doAttrs(root); return; } doAttrs(root); }
    var it = (root.nodeType === 9 ? root : root.ownerDocument).createTreeWalker(root, 5 /* ELEMENT | TEXT */, null), n;
    while ((n = it.nextNode())) {
      if (n.nodeType === 3) doText(n);
      else doAttrs(n);
    }
  }
  function onMut(list) {
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (r.type === 'childList') for (var j = 0; j < r.addedNodes.length; j++) walk(r.addedNodes[j]);
      else if (r.type === 'characterData') doText(r.target);
      else if (r.type === 'attributes') doAttrs(r.target);
    }
  }
  /** Dokument übersetzen und beobachten (die Seite selbst, aber auch Druckfenster aus window.open). */
  function watch(doc, root) {
    new MutationObserver(onMut).observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    walk(root);
    if (doc.documentElement && LANG === 'en') doc.documentElement.lang = 'en';
  }
  if (LANG === 'en' || TIME12) {
    watch(document, document.documentElement);
    // Druckansichten (Aushang, Küche, Einkaufsliste, Namensschilder …) werden beim Zusammenbauen übersetzt (verwaltung-i18n.js: tH)
    // und gehen nicht mehr durch diesen Übersetzer – so bleiben Namen und andere Eingaben von Menschen unberührt.
    // Dialoge des Browsers
    var c = window.confirm, p = window.prompt, a = window.alert;
    window.confirm = function (m) { return c.call(window, to12(t(m))); };
    window.prompt = function (m, d) { return p.call(window, to12(t(m)), d); };
    window.alert = function (m) { return a.call(window, to12(t(m))); };
  }

  /* ---------- Umschalten (persönlich, Cookie; ohne Wahl gilt die Voreinstellung der Instanz) ---------- */
  function setLang(l) {
    try { window.dispatchEvent(new Event('cv:sprachwechsel')); } catch (e) { /* egal */ } // die Anmeldung nimmt ihre Eingaben mit
    try { document.cookie = 'cv_lang=' + (l === 'en' ? 'en' : 'de') + '; Path=/; Max-Age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); } catch (e) { /* egal */ }
    location.reload();
  }
  /** Flagge der Zielsprache als SVG (Emoji-Flaggen fehlen z. B. unter Windows): Deutschland bzw. diagonal geteilt USA/Großbritannien. */
  var flagN = 0;
  function flagSvg(lang) {
    var NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 30 20'); s.setAttribute('class', 'lang-flag'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    if (lang === 'de') {
      s.innerHTML = '<rect width="30" height="20" fill="#000"/><rect y="6.67" width="30" height="6.67" fill="#dd0000"/><rect y="13.33" width="30" height="6.67" fill="#ffce00"/>';
      return s;
    }
    var id = 'lf' + (++flagN), stripes = '';
    for (var i = 0; i < 13; i++) stripes += '<rect y="' + (i * 20 / 13).toFixed(3) + '" width="30" height="' + (20 / 13).toFixed(3) + '" fill="' + (i % 2 ? '#fff' : '#b22234') + '"/>';
    var stars = '';
    for (var r = 0; r < 4; r++) for (var c = 0; c < 5; c++) stars += '<circle cx="' + (1.3 + c * 2.4 + (r % 2) * 1.2).toFixed(2) + '" cy="' + (1.3 + r * 2.4).toFixed(2) + '" r="0.45" fill="#fff"/>';
    s.innerHTML = '<defs><clipPath id="' + id + 'a"><path d="M0 0H30L0 20Z"/></clipPath><clipPath id="' + id + 'b"><path d="M30 0V20H0Z"/></clipPath></defs>'
      // oben links: USA
      + '<g clip-path="url(#' + id + 'a)">' + stripes + '<rect width="12" height="10.77" fill="#3c3b6e"/>' + stars + '</g>'
      // unten rechts: Großbritannien
      + '<g clip-path="url(#' + id + 'b)"><rect width="30" height="20" fill="#012169"/>'
      + '<path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0L30 20M30 0L0 20" stroke="#c8102e" stroke-width="1.4"/>'
      + '<path d="M15 0V20M0 10H30" stroke="#fff" stroke-width="6"/><path d="M15 0V20M0 10H30" stroke="#c8102e" stroke-width="3.4"/></g>'
      + '<path d="M0 20L30 0" stroke="rgba(0,0,0,.25)" stroke-width="0.4"/>';
    return s;
  }
  /** Knopf zum Umschalten: Flagge der aktiven Sprache; Tippen schaltet auf die andere (Beschriftung für Vorleser und Tooltip). */
  function langButton(cls) {
    var other = LANG === 'en' ? 'de' : 'en';
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'lang-btn' + (cls ? ' ' + cls : '');
    b.setAttribute('translate', 'no');
    b.setAttribute('lang', other);
    b.setAttribute('aria-label', other === 'en' ? 'Switch to English' : 'Auf Deutsch umschalten');
    b.title = other === 'en' ? 'Deutsch · Switch to English' : 'English · Auf Deutsch umschalten';
    b.append(flagSvg(LANG === 'en' ? 'en' : 'de'));
    b.addEventListener('click', function () { setLang(other); });
    return b;
  }
  // Vor dem ersten Zeichnen anwenden. Ohne Attribut folgt die Seite dem System.
  var modes = ['auto', 'light', 'dark'];
  var labels = { auto: 'wie System', light: 'Hell', dark: 'Dunkel' };
  var icons = {
    auto: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17A8.5 8.5 0 0 0 12 3.5Z" fill="currentColor"/>',
    light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    dark: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>'
  };
  var mode, themeBtn;
  function applyMode(value) {
    mode = modes.includes(value) ? value : 'auto';
    if (mode === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', mode);
    if (!themeBtn) return;
    var next = modes[(modes.indexOf(mode) + 1) % modes.length];
    themeBtn.title = tf('Darstellung: {*}. Tippen für {*}', T(labels[mode]), T(labels[next]));
    themeBtn.setAttribute('aria-label', themeBtn.title);
    themeBtn.innerHTML = '<svg aria-hidden="true" class="i" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' + icons[mode] + '</svg>';
  }
  function readMode() {
    var saved;
    try { saved = localStorage.getItem('cv.theme'); } catch (_) {}
    applyMode(saved);
  }
  readMode();
  window.addEventListener('storage', function (e) {
    if (e.key === 'cv.theme' || e.key === null) readMode();
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted) readMode(); });

  function fill() {
    document.querySelectorAll('[data-lang-switch]:empty').forEach(function (s) {
      var cls = s.getAttribute('data-lang-switch');
      s.appendChild(langButton(cls));
      themeBtn = document.createElement('button');
      themeBtn.type = 'button';
      themeBtn.id = 'theme-btn';
      themeBtn.className = 'theme-btn ' + (s.getAttribute('data-theme-class') || cls);
      themeBtn.addEventListener('click', function () {
        applyMode(modes[(modes.indexOf(mode) + 1) % modes.length]);
        try { localStorage.setItem('cv.theme', mode); } catch (_) {}
        window.dispatchEvent(new CustomEvent('cv-theme-change', { detail: tf('Darstellung: {*}', T(labels[mode])) }));
      });
      applyMode(mode);
      s.appendChild(themeBtn);
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill); else fill();

  /* ---------- Rückmeldung bei jedem Knopf ---------- */
  // Gedrückt sieht man es an Farbe und Rahmen; danach leuchtet der Knopf kurz nach, damit man es auch bei schnellem Tippen sieht.
  // Gilt für alle Seiten, auch für Knöpfe, die erst später entstehen. Klasse und Stil ändern nichts am Platz auf der Seite.
  var TAP = 'button,.btn,summary,[role=button],[role=tab],[role=switch],input[type=button],input[type=submit],input[type=reset],.switch input';
  var tapCss = document.createElement('style');
  tapCss.id = 'cv-tipp-css';
  tapCss.textContent = 'html :is(' + TAP + '):not(:disabled):not([aria-disabled=true]):active{outline:2px solid var(--mark,var(--brand));outline-offset:1px;'
    + 'box-shadow:inset 0 0 0 999px color-mix(in srgb,var(--text,#000) 16%,transparent)}'
    + '.cv-tipp.cv-tipp.cv-tipp{outline:2px solid var(--mark,var(--brand));outline-offset:1px;box-shadow:inset 0 0 0 999px color-mix(in srgb,var(--mark,var(--brand)) 16%,transparent)}'
    + '.leiste .cv-tipp.cv-tipp{outline-color:var(--ls-hi)}' // dunkle Leiste: heller Rahmen
    + '@media (prefers-reduced-motion:no-preference){.cv-tipp.cv-tipp.cv-tipp{animation:cv-tipp .3s ease-out}@keyframes cv-tipp{0%,60%{outline-color:var(--mark,var(--brand))}100%{outline-color:transparent;box-shadow:inset 0 0 0 999px transparent}}}';
  (document.head || document.documentElement).appendChild(tapCss);
  function flash(n) {
    n.classList.add('cv-tipp');
    clearTimeout(n.cvTipp);
    n.cvTipp = setTimeout(function () { n.classList.remove('cv-tipp'); }, 300);
    // Zeichnet der Klick die Stelle neu, leuchtet der neue Knopf mit derselben Kennung
    if (n.id) setTimeout(function () { var m = !n.isConnected && document.getElementById(n.id); if (m) flash(m); }, 0);
  }
  // Tastatur (Enter, Leertaste) löst ebenfalls „click“ aus. Abfangen vor allen anderen, damit stopPropagation nichts verschluckt.
  document.addEventListener('click', function (e) { var n = e.target && e.target.closest && e.target.closest(TAP); if (n) flash(n); }, true);
  document.addEventListener('touchstart', function () {}, { passive: true }); // erst damit zeigt Safari am iPhone „:active“

  window.CV = window.CV || {};
  window.CV.scrollBehavior = function () {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
  };
  /** Text in die Zwischenablage, true bei Erfolg. Ohne HTTPS (Heimnetz) gibt es navigator.clipboard nicht; dann über ein unsichtbares Feld im offenen Fenster. */
  window.CV.copy = async function (txt) {
    try { await navigator.clipboard.writeText(txt); return true; } catch { /* zweiter Weg */ }
    const last = document.activeElement, ta = document.createElement('textarea'); ta.value = txt; ta.readOnly = true; ta.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px'; // i18n-ok: CSS
    ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(ta); // i18n-ok: CSS
    ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* nicht möglich */ } // i18n-ok: Befehl
    ta.remove(); if (last && last.focus) last.focus({ preventScroll: true });
    return ok;
  };
  /* Server überlastet oder Tageslimit erreicht: kurze Meldung oben auf jeder Seite, auch wenn eine Anfrage im Hintergrund betroffen ist.
     Verschwindet, sobald wieder etwas klappt, sonst nach ms (0 = bleibt). Steht der Satz schon auf der Seite, etwa im Formular, kommt er nicht doppelt. */
  let note = null, noteAt = 0, noteEnd = 0;
  function endNote(ms) { clearTimeout(noteEnd); noteEnd = setTimeout(() => { if (note) note.remove(); note = null; }, ms); }
  function showNote(text, ms) {
    if (note && note.textContent.startsWith(text)) { clearTimeout(noteEnd); if (ms) endNote(ms); return; }
    if (document.body.innerText.includes(text)) return;
    if (note) note.remove();
    note = document.createElement('div'); note.id = 'cv-voll'; note.setAttribute('role', 'status'); note.setAttribute('translate', 'no'); noteAt = Date.now();
    note.style.cssText = 'position:fixed;inset:max(10px,env(safe-area-inset-top)) 12px auto;margin:0 auto;width:auto;max-width:520px;z-index:9998;display:flex;gap:10px;align-items:center;box-sizing:border-box;border:0;padding:10px 8px 10px 16px;border-radius:12px;background:var(--text,#1b2430);color:var(--bg,#fff);font-size:14.5px;font-weight:600;line-height:1.4;box-shadow:0 8px 30px rgba(0,0,0,.35)'; // i18n-ok: CSS
    const x = document.createElement('button'), span = document.createElement('span'); span.textContent = text; span.style.flex = '1';
    x.type = 'button'; x.textContent = '✕'; x.setAttribute('aria-label', T('Schließen')); x.addEventListener('click', () => endNote(0));
    x.style.cssText = 'flex:none;min-width:40px;min-height:40px;border:0;border-radius:10px;background:transparent;color:inherit;font:inherit;cursor:pointer'; // i18n-ok: CSS
    note.append(span, x);
    if (note.showPopover) note.setAttribute('popover', 'manual'); // auch über offenen Fenstern
    document.body.append(note); if (note.showPopover) try { note.showPopover(); } catch { /* bleibt normal sichtbar */ }
    clearTimeout(noteEnd); if (ms) endNote(ms);
  }
  /** Antwort des Servers lesen. Bricht die Verbindung mitten in einer guten Antwort ab (schlechtes Netz, Seite verlassen), ist das ein Verbindungsfehler, keine leere Antwort. */
  window.CV.json = async function (res, quiet) {
    try {
      const data = await res.json();
      if (res.status === 503 && data && (data.busy || data.limit)) { if (!quiet && data.error) setTimeout(showNote, 400, data.error, data.limit ? 0 : 9000); }
      else if (res.ok && note) endNote(Math.max(0, noteAt + 4000 - Date.now())); // es geht wieder
      return data;
    } catch { if (!res.ok) return {}; }
    throw Object.assign(new Error(T('Keine Verbindung zum Server. Bitte gleich noch einmal versuchen.')), { offline: true });
  };
  window.CV.t = t;
  window.CV.T = T;
  window.CV.tf = tf;
  window.CV.clock = to12;
  window.CV.flag = flagSvg;
  window.CV.time12 = TIME12;
  window.CV.currency = currency;
  window.CV.currencySymbol = currencySymbol;
  window.CV.lang = LANG;
  window.CV.defaultLang = window.CV_DEFAULT_LANG === 'en' ? 'en' : 'de';
  // Land des Veranstalters: in den USA Monat vor Tag, in der Schweiz „CHF 42.00“
  window.CV.land = window.CV_LAND || 'DE';
  window.CV.locale = LANG === 'en' ? (window.CV.land === 'US' ? 'en-US' : 'en-GB') : 'de-DE';
  window.CV.moneyLocale = LANG === 'de' && currency === 'CHF' ? 'de-CH' : window.CV.locale;
  window.CV.setLang = setLang;
  window.CV.langButton = langButton;
  window.CV.fillLangSwitch = fill;
})();
