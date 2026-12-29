// ERZEUGT aus client/pinnwand/ mit tools/pinnwand-bauen.mjs – nicht von Hand ändern.
// Spieltisch-Pinnwand (Kern): Oberfläche /c/<kürzel>, spricht über die Brücke con-api.js mit der Schnittstelle.
(() => {
  'use strict';
  const PINNWAND_BUILD = 'cdfbfe96bee6';

  // ===== 00-kern.js =====
  const $ = id => document.getElementById(id);
  // Kürzel der Con aus der Adresse /c/<kürzel>; alle gespeicherten Werte gelten je Con.
  const SLUG = (location.pathname.match(/^\/c\/([a-z0-9-]{3,40})/) || [])[1] || '';
  const VW = '/c/' + SLUG + '/verwaltung'; // Verwaltungsseite (Einstellungen der Orga)
  const KP = 'cv.' + SLUG + '.';
  // PIN verdeckt (●●●●): per CSS -webkit-text-security, damit kein Passwort-Manager „Passwort speichern?“ fragt;
  // Browser ohne diese Eigenschaft bekommen type=password.
  const PIN_TYPE = (window.CSS && CSS.supports && CSS.supports('-webkit-text-security', 'disc')) ? 'text' : 'password';
  document.querySelectorAll('input.pin-input').forEach(i => { i.type = PIN_TYPE; });
  // Übersetzen beim Zusammenbauen: T('Text') bzw. tf('von {*}', name) (public/i18n.js). Eingaben von Menschen gehen nie hindurch.
  const T = s => window.CV ? window.CV.T(s) : String(s), tf = (t, ...a) => window.CV ? window.CV.tf(t, ...a) : a.reduce((s, v) => s.replace(/\{[*~]\}/, v), t);
  const WD_LONG = {mo:'Montag',di:'Dienstag',mi:'Mittwoch',do:'Donnerstag',fr:'Freitag',sa:'Samstag',so:'Sonntag'}; // i18n-ok: übersetzt über dayT
  const WD_SHORT = {mo:'Mo',di:'Di',mi:'Mi',do:'Do',fr:'Fr',sa:'Sa',so:'So'}; // i18n-ok: übersetzt über dayT
  const isDateKey = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
  const wdOf = d => ['so','mo','di','mi','do','fr','sa'][new Date(d + 'T12:00:00Z').getUTCDay()];
  // Cons über 7 Tage (bis 14): Wochentage kommen mehrfach vor, deshalb steht an jedem Tag das Datum – auch an denen, die es nur einmal gibt.
  const longCon = () => (typeof CON_DAYS !== 'undefined' ? CON_DAYS : []).length > 7;
  const dm = d => d.slice(8, 10) + '.' + d.slice(5, 7) + '.';
  // Namen der Wochentage kommen übersetzt heraus (Text der App)
  const dayT = v => typeof v === 'string' ? T(v) : v;
  const DAYS = new Proxy(WD_LONG, {get: (o, k) => isDateKey(k) ? dayT(o[wdOf(k)]) + (longCon() ? ' ' + dm(k) : '') : dayT(o[k])});
  const SHORT = new Proxy(WD_SHORT, {get: (o, k) => isDateKey(k) ? dayT(o[wdOf(k)]) + (longCon() ? ' ' + dm(k) : '') : dayT(o[k])});
  // Räume pflegt die Orga (Server: getEventInfo().rooms). [Wert, Anzeige]; zuletzt bekannte Liste aus dem Browser.
  const KEY_ROOMS = KP + 'rooms';
  const roomPairs = list => list.map(r => [r.name, r.hint ? r.name + ' (' + r.hint + ')' : r.name]);
  let ROOM_LIST = []; // Hat die Orga noch keine Räume angelegt, wird der Raum frei eingetippt.
  try { const c = JSON.parse(localStorage.getItem(KEY_ROOMS) || 'null'); if (Array.isArray(c) && c.length) ROOM_LIST = c; } catch (_) {}
  let ROOMS = roomPairs(ROOM_LIST);
  const QUICK = Array.from({length:17}, (_, i) => String(i + 8).padStart(2, '0') + ':00');
  const KEY_TOKEN = KP + 'browserToken', KEY_NAME = KP + 'lastName', KEY_LINK = KP + 'linkShown';
  // Adresse der Web-App für den persönlichen Verwaltungslink. Wird beim Start vom Server geholt (getAppUrl).
  let APP_URL = '';
  const MAX_NORMAL = 30, MAX_QUIZ = 100;
  const isQuizName = s => /kneipen\s*-?\s*quiz|pub\s*-?\s*quiz/i.test(String(s || ''));
  const BOTC = 'Blood on the Clocktower'; // i18n-ok: Name eines Spiels
  const isBotcName = s => /clock\s*-?\s*tower|\bbotc\b/i.test(String(s || ''));
  const hasMitleitung = s => isQuizName(s) || isBotcName(s);
  const ls = {get:k=>{try{return localStorage.getItem(k)}catch(_){return null}}, set:(k,v)=>{try{localStorage.setItem(k,v)}catch(_){}}};

  /* ---------- Gerätekennung (für „gelesen bis“ und den Zwischenspeicher; Personen haben eigene Tokens) ---------- */
  let token = ls.get(KEY_TOKEN);
  if (!token) {
    const r = new Uint8Array(24); crypto.getRandomValues(r);
    token = Array.from(r, x => x.toString(16).padStart(2,'0')).join('');
    ls.set(KEY_TOKEN, token);
  }

  /* ---------- Orga ---------- */
  // adminKey = Schlüssel aus dem Orga-Link (?admin=…) oder 'admin', wenn der Admin der Instanz angemeldet ist.
  const KEY_ADMIN = KP + 'orgaKey', KEY_CACHE = KP + 'cache', KEY_WAIT = KP + 'waiting', KEY_NEED = KP + 'rules', KEY_MINE = KP + 'mine', KEY_NEWS = KP + 'news';
  let adminKey = ls.get(KEY_ADMIN) || '';
  const auth = () => token;

  /* ---------- Backend: Brücke zur Schnittstelle ---------- */
  const live = true;
  let gateRetry = false; // Zugang kam, während die erste Anfrage noch ohne ihn unterwegs war: einmal nachsehen
  const backend = window.createConBackend(SLUG, { device: () => token, onRetry: busy => toast(T(busy ? 'Unsere Server sind gerade überlastet. Die Seite versucht es gleich von selbst noch einmal …' : 'Das Speichern dauert gerade länger. Die Seite versucht es gleich noch einmal …'), false, 4000, 'refresh'), onClosed: gate => { showGate(gate); if (!gateRetry && backend.myPeople().length) { gateRetry = true; setTimeout(() => refresh(), 0); } } });

  /* ---------- Module der Pinnwand: feste Schnittstelle ----------
   * Jedes Modul ist eine eigene Datei (public/pinnwand-<datei>.js, Quelle client/pinnwand/modul-<datei>.js) und meldet sich mit
   *   PinnwandModul.registrieren(id, ctx => ({ …Funktionen… }))
   * an. Es sieht nur ctx (Werkzeuge, Zugang zur Schnittstelle, lesender Zustand, Aktionen – siehe CTX in 90-start.js), der Kern
   * ruft es nur über die gemeldeten Funktionen auf (modCall). Fehlt ein Modul (aus oder noch nicht geladen), passiert dort nichts.
   * Geladen werden Module erst, wenn der Server den Zugang bestätigt hat, und nur die eingeschalteten (loadModules). */
  const MODS = {}, modWaiting = {};
  const mod = id => MODS[id] || null;
  function modCall(id, fn, ...args){ const m = MODS[id]; return m && typeof m[fn] === 'function' ? m[fn](...args) : undefined; }
  /** fn ausführen, sobald das Modul da ist (z. B. „Spiele & Flohmarkt“ öffnen über #spiele). */
  function whenModule(id, fn){ if (MODS[id]) fn(MODS[id]); else (modWaiting[id] = modWaiting[id] || []).push(fn); }
  window.PinnwandModul = Object.freeze({
    registrieren(id, factory){
      if (MODS[id] || typeof factory !== 'function') return;
      try { MODS[id] = factory(CTX) || {}; } catch (e) { console.error('Modul „' + id + '“ konnte nicht starten', e); /* i18n-ok: Entwicklerhinweis */ return; }
      (modWaiting[id] || []).splice(0).forEach(fn => { try { fn(MODS[id]); } catch (e) { console.error(e); } });
      if (loaded) { render(); modCall('spiele', 'syncDot'); } // neu zeichnen mit dem Modul (z. B. Essensabfrage, Chat-Knöpfe)
    },
  });
  if (!adminKey && backend.isAdminSession()) adminKey = 'admin';
  const asError = e => e instanceof Error ? e : new Error(String((e && e.message) || e));
  const call = async (fn, ...args) => {
    if (!backend[fn]) throw new Error(tf('Unbekannte Aktion: {*}', fn));
    try { return await backend[fn](...args); } catch (e) { throw asError(e); }
  };

  /* ---------- State ---------- */
  // Con-Tage legt die Orga fest (Server: getEventInfo().days = [{key:'do', date:'2026-11-26'}, …]); zuletzt bekannte im Browser.
  const KEY_DAYS = KP + 'days';
  // Alle Zeiten gelten in der Zeitzone der Con (mit Sommer-/Winterzeit) – unabhängig von der Zeitzone des Handys.
  const KEY_ZONE = KP + 'zone', zoneFmt = tz => new Intl.DateTimeFormat('en-CA', {timeZone:tz, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23', weekday:'short'});
  let conZone = 'Europe/Berlin', CON_FMT = zoneFmt(conZone);
  function setZone(tz){ if (!tz || tz === conZone) return; try { CON_FMT = zoneFmt(tz); conZone = tz; localStorage.setItem(KEY_ZONE, tz); } catch (_) { /* unbekannt oder kein Speicher */ } }
  try { setZone(localStorage.getItem(KEY_ZONE)); } catch (_) {}
  const conParts = ms => { const o = {}; CON_FMT.formatToParts(new Date(Number(ms))).forEach(p => { o[p.type] = p.value; }); return o; };
  const WD_KEY = {Mon:'mo', Tue:'di', Wed:'mi', Thu:'do', Fri:'fr', Sat:'sa', Sun:'so'};
  const localDate = (d = new Date()) => { const p = conParts(d.getTime()); return p.year + '-' + p.month + '-' + p.day; };
  /** Datum JJJJ-MM-TT + Uhrzeit HH:mm am Con-Ort → Zeitpunkt (ms). Wie zonedMs auf dem Server: Abstand schätzen und berichtigen. */
  const conMs = (date, time) => {
    const [y, mo, d] = date.split('-').map(Number), [h, mi] = String(time || '00:00').split(':').map(Number), want = Date.UTC(y, mo - 1, d, h, mi);
    let t = want;
    for (let i = 0; i < 3; i++) { const p = conParts(t), diff = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - want; if (!diff) return t; t -= diff; }
    return t;
  };
  let CON_DAYS = [];
  try { const c = JSON.parse(localStorage.getItem(KEY_DAYS) || 'null'); if (Array.isArray(c) && c.length && c.every(d => DAYS[d.key])) CON_DAYS = c; } catch (_) {}
  let dayKeys = CON_DAYS.length ? CON_DAYS.map(d => d.key) : ['do','fr','sa','so'];
  const todayOf = () => { const d = CON_DAYS.find(x => x.date === localDate()); return d ? d.key : (CON_DAYS.length ? undefined : ({do:'do',fr:'fr',sa:'sa',so:'so'})[WD_KEY[conParts(Date.now()).weekday]]); };
  let todayKey = todayOf();
  let active = todayKey || dayKeys[0], tables = [], lunch = null, loaded = false, lastJson = '', busy = false; // lunch = Mittagessen-Abfrage (oder null)
  let filterFree = false, filterMine = false, query = '';
  let editing = null, joining = null, commenting = null, managingPeople = null, userPickedDay = false;
  const expanded = new Set();

  /* ---------- Helpers ---------- */
  // Alle Elemente der Pinnwand sind „translate=no“: Der Text wurde beim Zusammenbauen schon übersetzt (T()/tf()), der Browser-Übersetzer fasst ihn nicht mehr an.
  const el = (tag, cls, txt) => { const n = document.createElement(tag); n.setAttribute('translate', 'no'); if (cls) n.className = cls; if (txt !== undefined && txt !== null) n.textContent = txt; return n; };
  const icon = name => { const s = document.createElementNS('http://www.w3.org/2000/svg','svg'); s.setAttribute('class','i'); s.setAttribute('aria-hidden','true'); const u = document.createElementNS('http://www.w3.org/2000/svg','use'); u.setAttribute('href','#i-'+name); s.append(u); return s; };
  const btn = (label, cls, onClick, ic) => { const b = el('button','btn '+cls); b.type = 'button'; if (ic) b.append(icon(ic)); b.append(label); b.addEventListener('click', onClick); return b; };
  const minutesUntil = ms => Math.ceil((Number(ms) - Date.now()) / 60000);
  const norm = s => String(s || '').toLocaleLowerCase('de').normalize('NFD').replace(/[̀-ͯ]/g,'');
  /** Für die Suche: „Mueller“ findet „Müller“, „Strasse“ findet „Straße“ (nicht für Namensvergleiche). */
  const such = s => norm(s).replace(/ß/g, 'ss').replace(/([aou])e/g, '$1');
  const free = t => Math.max(0, t.maxSpieler - t.anzahl);
  /** Dauerspiel (über mehrere Tage): steht an jedem Tag von seinem Beginn bis zu seinem Ende */
  const onDay = (t, k) => t.tag === k || (!!t.dauer && dayKeys.indexOf(t.tag) <= dayKeys.indexOf(k) && dayKeys.indexOf(k) <= dayKeys.indexOf(t.bisTag));
  const isMine = t => !!(t.own || t.teilnehmer.some(p => p.me) || (t.warteliste || []).some(p => p.me));
  const withLunch = () => lunch ? tables.concat([lunch]) : tables; // für Namen/Wiedererkennung: Mittagessen zählt mit
  const anyMine = () => withLunch().some(isMine);
  const findT = id => lunch && lunch.id === id ? lunch : tables.find(x => x.id === id);
  const withNick = (n, nick) => nick ? n + ' (' + nick + ')' : n;
  const roomLabel = r => { const x = ROOMS.find(p => p[0] === r); return x ? x[1] : r; };
  /* ---------- Felder beim Tisch eröffnen (Orga wählt) ---------- */
  /** Drei eigene Felder (Orga schaltet einzeln an, z. B. „Sprache“, „Level“, „Treffpunkt“) */
  const EXTRAS = ['extra', 'extra2', 'extra3'], OFF = { on: false, label: '', required: false };
  let FIELDS = { room: true, spot: false, duration: true, description: true, extra: OFF, extra2: OFF, extra3: OFF };
  /** Wo findet die Partie statt? Raum, Tisch und eigene Felder, z. B. „Saal · Tisch 5 · Sprache Englisch“. */
  const spotLabel = s => /^\d/.test(s) ? tf('Tisch {*}', s) : s;
  /** Eigenes Feld als „Beschriftung: Wert“; nur ein Strich („-“, „–“, „/“) heißt „nichts“ und bleibt weg. */
  const extraText = (t, k) => { const v = String(t[k] || '').trim(), l = (FIELDS[k] || OFF).label; return !v || /^[-–/]+$/.test(v) ? '' : l ? l + (/[:?]$/.test(l) ? ' ' : ': ') + v : v; };
  const whereOf = t => [t.raum ? roomLabel(t.raum) : '', t.tisch ? spotLabel(t.tisch) : '', ...EXTRAS.map(k => extraText(t, k))].filter(Boolean).join(' · ');
  /** Wie whereOf, aber als Element: Raum und eigene Felder sind Eingaben der Orga und bleiben unübersetzt (sonst wird ein Raum „Essen“ zu „Food“). */
  /** Titel „Spiel · Dienstag, 21:00 Uhr · Raum“ als Element: Spiel und Raum unübersetzt, Tag und Uhrzeit übersetzt. */
  const gameWhen = t => { const s = el('span'); s.append(noTr(el('span', null, t.spiel)), ' · ', el('span', null, tf('{*}, {*} Uhr', DAYS[t.tag], t.uhrzeit))); if (whereOf(t)) s.append(' · ', whereEl(t)); return s; };
  const whereEl = (t, cls) => {
    const s = el('span', cls), parts = [t.raum ? noTr(el('span', null, roomLabel(t.raum))) : null, t.tisch ? (/^\d/.test(t.tisch) ? el('span', null, spotLabel(t.tisch)) : noTr(el('span', null, t.tisch))) : null,
      ...EXTRAS.map(k => extraText(t, k)).map(x => (x ? noTr(el('span', null, x)) : null))].filter(Boolean);
    parts.forEach((p, i) => { if (i) s.append(' · '); s.append(p); });
    return s;
  };
  function applyFields(f){
    if (f && typeof f === 'object') FIELDS = { ...FIELDS, ...f };
    $('raum-f').hidden = !FIELDS.room; $('tisch-f').hidden = !FIELDS.spot; syncRoomsChip(); $('level-f').hidden = !FIELDS.level; $('explains-f').hidden = !FIELDS.explains; $('needs-f').hidden = !FIELDS.explainer; $('beschreibung-f').hidden = !FIELDS.description; syncMulti();
    EXTRAS.forEach(k => { const x = FIELDS[k] || OFF; $(k + '-f').hidden = !x.on; $(k + '-l').textContent = x.label || T('Feld'); $(k + '-opt').hidden = !!x.required; });
  }
  let conOver = false, eventInfo = null, statsAutoOpened = false;

  function rel(ms, endMs){
    const m = minutesUntil(ms);
    if (!Number.isFinite(m)) return {txt:'', cls:''};
    if (Number(endMs) ? Date.now() >= Number(endMs) : m <= -120) return {txt:T('beendet'), cls:''};
    if (m <= 0) return {txt:tf('läuft seit {*}', fmtDur(-m)), cls:'live'};
    if (m <= 60) return {txt:tf('in {*}', fmtDur(m)), cls:'soon'};
    if (m < 60*24) return {txt:tf('in {*}', fmtDur(m)), cls:''};
    return {txt:'', cls:''};
  }
  // Spieldauer: 30–300 Min., 300 = „5+ Std.“
  function durTxt(min){ min = Number(min) || 120; if (min >= 300) return T('5+ Std.'); const h = Math.floor(min/60), half = min % 60 ? '½' : ''; return tf('{*} Std.', h ? h + half : half); }
  const endOf = t => Number(t.endMs) || t.startMs + (Number(t.dauerMin) || 120) * 60000;
  /** Läuft gerade: begonnen und noch nicht vorbei (Dauerspiele haben ihre eigene Gruppe). */
  const isLive = t => !t.dauer && !t.mittag && t.startMs <= Date.now() && !isOver(t);
  const isOver = t => endOf(t) <= Date.now() ? 1 : 0; // beendete Partien stehen am Ende des Tages unter „Vorbei“
  /* ---------- Zeitkonflikte: echte Zeitspannen (Beginn + Dauer, auch über Mitternacht); Dauerspiele und Essensabfragen zählen nicht ---------- */
  const overlap = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;
  const KEY_CLASH_MEALS = KP + 'clashMeals';
  const mealClashOn = () => ls.get(KEY_CLASH_MEALS) !== '0';
  /** Eingetragene Essenszeiten („12:30“, „12:30–13:30 Uhr“) als Zeitspannen; ohne Ende eine Stunde. */
  function mealSpans(){
    const out = [];
    CON_DAYS.forEach(d => {
      if (!d.date) return;
      const vals = (INFOS.essen || {})[d.date] || {};
      MEALS.forEach(([k, label]) => {
        if (INFOS.plan && !(INFOS.plan[d.date] || []).includes(k)) return;
        const m = String(vals[k] || '').match(/(\d{1,2})[:.](\d{2})(?:\s*(?:–|-|bis)\s*(\d{1,2})[:.](\d{2}))?/);
        if (!m) return;
        const s = conMs(d.date, m[1].padStart(2, '0') + ':' + m[2]), e = m[3] ? conMs(d.date, m[3].padStart(2, '0') + ':' + m[4]) : 0;
        out.push({label, s, e: e > s ? e : s + 60 * 60000});
      });
    });
    return out;
  }
  /** Was überschneidet sich mit [s, e)? hard: eigene Plätze · soft: eigene Wartelistenplätze · meals: Essenszeiten (Schalter im Gerät). */
  function clashesAt(s, e, exceptId){
    const other = tables.filter(x => x.id !== exceptId && !x.dauer && !x.mittag && overlap(s, e, x.startMs, endOf(x)));
    return {
      hard: other.filter(x => x.teilnehmer.some(p => p.me)),
      soft: other.filter(x => !x.teilnehmer.some(p => p.me) && (x.warteliste || []).some(p => p.me)),
      meals: mealClashOn() ? [...mealSpans(), ...((INFOS && INFOS.programm) || []).map(p => ({label: p.title, s: p.startMs, e: p.endMs}))].filter(m => overlap(s, e, m.s, m.e)) : [],
    };
  }
  function clashText(c){
    return [
      ...c.hard.map(x => tf('Zu der Zeit spielst du schon „{*}“ ({*}–{*} Uhr).', x.spiel, x.uhrzeit, fmtClock(endOf(x)))),
      ...c.soft.map(x => tf('Du stehst um {*} Uhr auf der Warteliste bei „{*}“.', x.uhrzeit, x.spiel)),
      ...c.meals.map(m => tf('Um {*} Uhr ist {*}.', fmtClock(m.s), m.label)),
    ].join('\n');
  }
  /** Inhalte von Menschen (Spielname, Hinweise, Kommentare, Mitteilungen) nie automatisch übersetzen. */
  const noTr = n => { n.setAttribute('translate', 'no'); return n; };
  // Für umgestellte Dateien (Weg 1): Elemente, die ihren Text selbst übersetzen (T/tf) und vom Seitenübersetzer nie angefasst werden.
  const eln = (tag, cls, txt) => noTr(el(tag, cls, txt)), btnN = (label, cls, onClick, ic) => noTr(btn(label, cls, onClick, ic));
  /** Uhrzeit nach der Einstellung der Instanz (12 oder 24 Stunden). */
  const clk = s => window.CV ? window.CV.clock(s) : s;
  function fmtDur(m){ if (m < 1) return T('gerade eben'); if (m < 60) return tf('{*} Min.', m); const h = Math.floor(m/60), r = m%60; return tf('{*} Std.', h) + (r ? ' ' + tf('{*} Min.', r) : ''); }

  function activityText(e){
    const dt = new Date(Number(e.atMs));
    const day = dt.toLocaleDateString((window.CV?.locale || 'de-DE'), {timeZone:conZone,day:'2-digit',month:'2-digit',year:'numeric'});
    const time = dt.toLocaleTimeString((window.CV?.locale || 'de-DE'), {timeZone:conZone,hour:'2-digit',minute:'2-digit'});
    if (e.action === 'nachgerueckt') return tf('{*} ist am {*} um {*} Uhr von der Warteliste nachgerückt.', e.name, day, time);
    if (e.action === 'uebernommen') return tf('{*} hat den Eintrag am {*} um {*} Uhr auf das eigene Handy übernommen.', e.name, day, time);
    if (e.action === 'warteliste-entfernt') return tf('{*} wurde am {*} um {*} Uhr von {*} von der Warteliste entfernt.', e.name, day, time, e.actor);
    if (e.action === 'beigetreten') return tf('{*} hat sich am {*} um {*} Uhr eingetragen.', e.name, day, time);
    if (e.action === 'abgemeldet') return tf('{*} hat sich am {*} um {*} Uhr abgemeldet.', e.name, day, time);
    if (e.action === 'warteliste') return tf('{*} steht seit {*} um {*} Uhr auf der Warteliste.', e.name, day, time);
    if (e.action === 'erklaert') return tf('{*} erklärt die Regeln (eingetragen am {*} um {*} Uhr).', e.name, day, time);
    if (e.action === 'erklaert-nicht') return tf('{*} erklärt die Regeln doch nicht ({*} um {*} Uhr).', e.name, day, time);
    if (e.action === 'eroeffnet') return tf('Tisch am {*} um {*} Uhr von {*} eröffnet.', day, time, e.actor);
    if (e.action === 'bearbeitet') return tf('Tisch am {*} um {*} Uhr von {*} geändert.', day, time, e.actor);
    if (e.action === 'geschlossen') return tf('Anmeldung am {*} um {*} Uhr von {*} geschlossen.', day, time, e.actor);
    if (e.action === 'wieder-geoeffnet') return tf('Anmeldung am {*} um {*} Uhr von {*} wieder geöffnet.', day, time, e.actor);
    return tf(e.action === 'entfernt' ? 'Mitspieler {*} wurde am {*} um {*} Uhr von {*} entfernt.' : 'Mitspieler {*} wurde am {*} um {*} Uhr von {*} hinzugefügt.', e.name, day, time, e.actor);
  }

  function avatarColor(name){
    let h = 0; for (const c of String(name)) h = (h*31 + c.codePointAt(0)) >>> 0;
    const hues = [150, 28, 200, 340, 265, 95, 12, 185];
    return `hsl(${hues[h % hues.length]} 42% 35%)`;
  }
  function initials(name){ const p = String(name).replace(/[^\p{L}\p{N}\s]/gu,'').trim().split(/\s+/).filter(Boolean); if (!p.length) return '?'; return ((p[0]||'?')[0] + (p.length > 1 ? p[p.length-1][0] : (p[0][1]||''))).toUpperCase(); }

  /** Text mit antippbaren Links (nur http/https, sonst reiner Text – nie HTML). */
  function withLinks(node, text){
    let at = 0;
    for (const m of String(text).matchAll(/https?:\/\/[^\s<>"„“]+/g)) {
      const url = m[0].replace(/[.,;:!?)\]}']+$/, '');
      let ok; try { ok = new URL(url); } catch (_) { continue; }
      if (!/^https?:$/.test(ok.protocol)) continue;
      node.append(text.slice(at, m.index)); const a = document.createElement('a'); a.href = ok.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = url; node.append(a); at = m.index + url.length;
    }
    node.append(String(text).slice(at)); return node;
  }

  /* ---------- Toast ---------- */
  // Meldungen liegen als Popover in der obersten Ebene, damit sie auch über offenen Dialogen sichtbar sind.
  function toast(msg, bad, ms, ic){
    const host = $('toasts');
    if (host.showPopover) { try { if (host.matches(':popover-open')) host.hidePopover(); host.showPopover(); } catch (_) {} }
    else { const d = [...document.querySelectorAll('dialog[open]')].pop(); (d || document.body).append(host); }
    const n = el('div', 'toast'+(bad?' bad':'')); n.append(icon(ic || (bad?'x':'check')), msg);
    host.append(n); setTimeout(() => n.remove(), ms || 3400);
  }

  /* ---------- Dialog helpers ---------- */
  document.querySelectorAll('dialog').forEach(d => {
    // Klick daneben schließt – aber nur, wenn er auch daneben begann: Wer im Dialog Text markiert und die Maus
    // draußen loslässt, erzeugt einen „Klick“ auf den Hintergrund; der darf die Eingaben nicht verwerfen.
    let downOutside = false;
    d.addEventListener('pointerdown', e => { downOutside = e.target === d; });
    d.addEventListener('pointerup', e => { if (e.target !== d) downOutside = false; }); // daneben gedrückt, im Dialog losgelassen: bleibt auch offen
    d.addEventListener('click', e => { const out = downOutside; downOutside = false; if (out && e.target === d && !busy) d.close(); });
    d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => d.close()));
  });
  const anyOpen = () => [...document.querySelectorAll('dialog')].some(d => d.open);

  function confirmDialog(title, text, okLabel, danger, noLabel){
    return new Promise(resolve => {
      const d = $('confirmmodal'); $('confirm-h').textContent = title; $('confirm-text').textContent = text;
      const yes = $('confirm-yes'), no = $('confirm-no');
      no.hidden = noLabel === ''; /* nur ein Hinweis: ein Knopf reicht */ no.textContent = noLabel || T('Abbrechen'); yes.textContent = okLabel; yes.className = 'btn ' + (danger ? 'btn-danger' : 'btn-primary');
      const done = v => { yes.onclick = no.onclick = null; d.onclose = null; if (d.open) d.close(); resolve(v); };
      yes.onclick = () => done(true); no.onclick = () => done(false); d.onclose = () => done(false);
      d.showModal(); (no.hidden ? yes : no).focus();
    });
  }

  function setBusy(v, btnEl){
    busy = v;
    ['save','join-save','comment-save','people-save','refresh'].forEach(id => $(id).disabled = v);
    if (btnEl) btnEl.classList.toggle('loading', v);
  }

  /** Nur ein Durchlauf zugleich. busy greift erst beim Speichern; schon vorher fragt die Seite den Server nach dem Namen – ein zweites Tippen in der Zeit legte sonst einen zweiten Tisch an. */
  const single = run => { let on = false; return async ev => { ev.preventDefault(); if (on) return; on = true; try { await run(ev); } finally { on = false; } }; };

  /* ---------- Rendering ---------- */
  // Mit Suchbegriff wird über alle Tage gesucht; die Tabs zeigen dann die Treffer je Tag.
  const searching = () => query.trim() !== '';
  const allDays = () => searching() || filterMine; // Suche und „Meine“ zeigen alle Tage
  // Archiv: eigener Reiter mit allen vergangenen Partien (Ende + 1 Std. vorbei), neueste zuerst.
  let archiveMode = false, archive = null, archiveLoading = false;
  async function loadArchive(){
    archiveLoading = true;
    try { archive = await call('listArchive', auth()); }
    catch (e) { if (archiveMode) toast(T(e.message), true); }
    finally { archiveLoading = false; }
    if (archiveMode) render(); else renderDays();
  }
  // Passen nicht alle Tage nebeneinander, lässt sich die Leiste wischen; Pfeile am Rand zeigen, dass es weitergeht.
  let dayShown = null;
  function daysEdges(){
    const n = $('days'); if (!n) return; // Seite zeigt gerade nur einen Hinweis (Con vorbei oder unbekannt)
    const max = n.scrollWidth - n.clientWidth;
    $('days-l').hidden = max < 2 || n.scrollLeft < 4; $('days-r').hidden = max < 2 || n.scrollLeft > max - 4;
  }
  function showDay(smooth){
    const n = $('days'), b = n && n.querySelector('[aria-selected=true]'); // i18n-ok: CSS
    if (b) n.scrollTo({left: b.offsetLeft - (n.clientWidth - b.offsetWidth) / 2, behavior: smooth ? window.CV.scrollBehavior() : 'instant'});
  }
  $('days').addEventListener('scroll', daysEdges, {passive: true});
  [['days-l', -1], ['days-r', 1]].forEach(([id, dir]) => $(id).addEventListener('click', () => $('days').scrollBy({left: dir * $('days').clientWidth * .7, behavior: window.CV.scrollBehavior()})));
  new ResizeObserver(() => { showDay(false); daysEdges(); }).observe($('days'));
  function renderDays(){
    const nav = $('days'), at = nav.scrollLeft, many7 = longCon(); nav.replaceChildren(); nav.classList.toggle('viele', many7);
    const hits = allDays() && !archiveMode ? visibleTables() : null;
    dayKeys.forEach(k => {
      const n = (hits || tables).filter(t => onDay(t, k)).length;
      const b = el('button','day'); b.type = 'button'; b.setAttribute('role','tab'); b.setAttribute('aria-selected', String(!hits && !archiveMode && active === k));
      const name = el('span', 'wd'), wd = many7 ? wdOf(k) : null; name.append(el('span','long',wd ? DAYS[wd] : DAYS[k]), el('span','short',wd ? SHORT[wd] : SHORT[k]));
      const many = !loaded ? '…' : hits ? (n === 1 ? T('1 Treffer') : tf('{*} Treffer', n)) : (n === 1 ? T('1 Partie') : tf('{*} Partien', n)), sm = el('small');
      sm.append(el('span', 'long', many), el('span', 'short', loaded ? String(n) : '…')); b.append(name, ...(wd ? [el('span', 'dt', dm(k))] : []), sm); b.setAttribute('aria-label', DAYS[k] + ', ' + many);
      b.addEventListener('click', () => {
        active = k; userPickedDay = true; archiveMode = false;
        if (allDays()) { query = ''; $('q').value = ''; $('q-clear').hidden = true; setMine(false); }
        render(); window.scrollTo({top: Math.min(window.scrollY, $('bar').offsetTop), behavior: window.CV.scrollBehavior()});
      });
      nav.append(b);
    });
    const a = el('button','day arch'); a.type = 'button'; a.setAttribute('role','tab'); a.setAttribute('aria-selected', String(archiveMode));
    const an = el('span', null, T('Archiv'));
    a.append(an, el('small', 'long', archive == null ? T('vergangen') : archive.length === 1 ? T('1 Partie') : tf('{*} Partien', archive.length)));
    a.addEventListener('click', () => {
      archiveMode = true; render(); loadArchive();
      window.scrollTo({top: Math.min(window.scrollY, $('bar').offsetTop), behavior: window.CV.scrollBehavior()});
    });
    nav.append(a);
    // Beim Neuzeichnen bleibt die Leiste stehen; nur ein neu gewählter Tag rückt in die Mitte.
    if (nav.scrollLeft !== at) nav.scrollLeft = at;
    const sel = archiveMode ? 'archiv' : hits ? dayShown : active;
    if (sel !== dayShown) { showDay(dayShown !== null); dayShown = sel; }
    daysEdges();
  }

  function visibleTables(){
    const q = such(query.trim()), all = allDays() || archiveMode;
    return (archiveMode ? archive || [] : tables).filter(t => all || onDay(t, active))
      .filter(t => !filterFree || (t.status === 'offen' && free(t) > 0 && endOf(t) > Date.now() && (filterMine || !t.teilnehmer.some(p => p.me))))
      .filter(t => !filterMine || isMine(t))
      .filter(t => !q || such([t.spiel, t.raum, t.tisch || '', t.ersteller, t.mitleitung || '', t.beschreibung, ...t.teilnehmer.map(p => p.name)].join(' ')).includes(q))
      // Chronologisch: erst nach Tag (Do → So), dann Startzeit; 24:00 bleibt beim gewählten Tag.
      .sort(archiveMode ? (a,b) => b.startMs - a.startMs || a.spiel.localeCompare(b.spiel,'de')
                        : (a,b) => isOver(a) - isOver(b) || !!b.dauer - !!a.dauer || dayKeys.indexOf(a.tag) - dayKeys.indexOf(b.tag) || a.startMs - b.startMs || a.spiel.localeCompare(b.spiel,'de'));
  }

  /* ---------- Deine nächste Partie ---------- */
  /* Oben groß die nächste eigene Partie, darunter alles Weitere als eine wischbare Zeile kleiner Knöpfe (Mitteilungen, Nachrichten,
     Warteliste, PIN, Benachrichtigungen, wer angemeldet ist). Nur bei echten Änderungen neu zeichnen: Die Zeile behält so ihre
     Wischposition, und Vorleser sagen nicht alle 30 Sekunden dasselbe. */
  let nextSig = '';
  function renderNextUp(){
    const box = $('next-up'); if (!box) return;
    const quick = el('div', 'nu-quick'), parts = [], head = [];
    if (loaded) {
      const nx = nextCard(), known = phone() && myNames().length > 0 && !conOver;
      if (nx) parts.push(nx);
      if (known) {
        // Handy, schon angemeldet: Mitteilungen, Nachrichten und wer man ist stehen im Kopf, die Warteliste neben der nächsten Partie.
        // PIN und Benachrichtigungen stecken hinter dem eigenen Namen (roter Punkt) – die erste Runde ist so ohne Scrollen zu sehen.
        const waits = waitChips(); head.push(newsChip(), msgChip(), meChip(true));
        if (nx) { waits.forEach(w => w.classList.add('mini')); if (waits.length) { const line = el('div', 'nu-line eng'); line.append(nx, ...waits); parts.splice(0, 1, line); } }
        else quick.append(...waits, ...[pinChip()].filter(Boolean));
      } else quick.append(...[newsChip(), msgChip(), ...waitChips(), pinChip(), pushChip(), meChip()].filter(Boolean));
      quick.classList.toggle('eng', quick.childElementCount > 2); // viele Knöpfe: am Handy nur Symbol und Zahl, damit nichts abgeschnitten wird
      if (quick.childElementCount) parts.push(quick);
      const hint = modCall('spielpartner', 'hint'); // Modul „Spielpartner“: „Erste Con? Hier findest du eine Runde …“
      if (hint) { hint.id = 'seek-hint'; parts.push(hint); }
    }
    renderHead(head.filter(Boolean));
    const sig = parts.map(x => x.outerHTML).join('');
    if (sig === nextSig && box.childElementCount === parts.length) return;
    nextSig = sig; keepFocus(box, () => box.replaceChildren(...parts)); box.hidden = !parts.length;
  }
  /** Kleine Handys (gleiche Grenze wie die Gestaltung „MOBILE FIRST“ in con.html). */
  const PHONE = window.matchMedia('(max-width:760px), (max-width:960px) and (max-height:540px) and (pointer:coarse)'), phone = () => PHONE.matches; // i18n-ok
  PHONE.addEventListener('change', () => { if (loaded) render(); });
  let headSig = '';
  /** Kopf am Handy: Knöpfe rechts neben dem Con-Namen. Sprache und Darstellung ziehen solange in das Fenster hinter dem eigenen Namen um. */
  function renderHead(items){
    const box = $('hd-quick'), sw = document.querySelector('[data-lang-switch]'), slot = $('lang-slot'), on = items.length > 0; // i18n-ok
    document.body.classList.toggle('hd-on', on);
    if (sw && slot) { const to = on ? slot : document.querySelector('header.top'); if (sw.parentNode !== to) to.append(sw); $('lang-sec').hidden = !on; }
    const sig = items.map(x => x.outerHTML).join(''); if (sig === headSig) return;
    headSig = sig; keepFocus(box, () => box.replaceChildren(...items));
  }
  const renderMsgHint = renderNextUp; // Name in der Schnittstelle der Module
  function chip(ic, cls, onClick, ...kids){ const b = el('button', 'nu-more' + (cls ? ' ' + cls : '')); b.type = 'button'; if (ic) b.append(icon(ic)); b.append(...kids); b.addEventListener('click', onClick); return b; }
  /** Knopf, dessen Beschriftung am Handy wegfallen kann (.lbl; dafür .n): Name für Vorlesehilfen, Hinweis beim Darüberfahren. */
  function named(b, label, title){ b.setAttribute('aria-label', label); b.title = title || label; return b; }
  /* ---------- Push: „Benachrichtigen, wenn ich nachrücke“ ---------- */
  const KEY_PUSH = KP + 'push';
  const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const b64uBytes = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
  /** Hinweis auf Benachrichtigungen: nur an einem Tag und nur, solange noch nicht gefragt wurde (danach unter „Anmelden & Benachrichtigungen“). */
  function pushChip(){
    const state = ls.get(KEY_PUSH), today = new Date().toDateString(), shown = ls.get(KEY_PUSH + '.hint');
    if (conOver || !myNames().length || state === 'on' || state === 'off' || ls.get(KEY_PUSH + '.asked') || (shown && shown !== today)) return null;
    if (!pushSupported && !isIOS) return null;
    if (pushSupported && Notification.permission === 'denied') return null;
    if (!shown) ls.set(KEY_PUSH + '.hint', today);
    return named(chip('bell', 'bell', enablePush, el('span', 'lbl', T('Benachrichtigungen einschalten'))), T('Benachrichtigungen einschalten'), T('Benachrichtigen, wenn ich nachrücke oder die Orga etwas mitteilt'));
  }
  async function enablePush(){
    if (isIOS && !standalone()) {
      await confirmDialog(T('Erst zum Home-Bildschirm hinzufügen'), T('Auf dem iPhone gibt es Benachrichtigungen nur in der App auf dem Home-Bildschirm:\n\n1. Unten auf „Teilen“ tippen (Quadrat mit Pfeil).\n2. „Zum Home-Bildschirm“ wählen.\n3. Die Pinnwand über das neue Symbol öffnen, mit Name + PIN anmelden und hier noch einmal tippen.'), T('Verstanden'), false, T('Schließen'));
      return;
    }
    if (!pushSupported) { toast(isSecureContext ? T('Dieser Browser kann keine Benachrichtigungen.') : T('Benachrichtigungen gehen nur über eine sichere Adresse (https). Diese Seite ist gerade ohne geöffnet.'), true); return; }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { toast(T(perm === 'denied' ? 'Benachrichtigungen sind blockiert. Erlaube sie in den Einstellungen des Browsers.' : 'Keine Benachrichtigungen.'), true, 6000); renderNextUp(); return; }
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(await backend.pushKey()) });
      if (!(await backend.pushSubscribe(sub.toJSON()))) throw new Error(T('Der Server hat dieses Gerät nicht gespeichert. Bitte mit Name + PIN neu anmelden und noch einmal versuchen.'));
      ls.set(KEY_PUSH, 'on'); ls.set(KEY_PUSH + '.who', myNames().map(nameKey).sort().join(','));
      toast(T('Benachrichtigungen an: Du erfährst sofort, wenn du nachrückst, eine Partie verlegt oder abgesagt wird oder die Orga etwas mitteilt.'), false, 5000); renderNextUp();
    } catch (e) { toast(tf('Benachrichtigungen gingen nicht: {*}', T(e.message)), true, 6000); }
    if ($('devicemodal').open) renderPushSec();
  }
  /* Einmal aktiv fragen – im passenden Moment (nach dem Anmelden, beim Eintragen, auf der Warteliste). „Nicht jetzt“ fragt nicht wieder;
     ändern geht jederzeit unter „Anmelden & Benachrichtigungen“. Der Tipp auf „Einschalten“ ist die Nutzer-Geste, die iPhone und Browser verlangen. */
  async function offerPush(waiting){
    const state = ls.get(KEY_PUSH);
    if (conOver || state === 'on' || state === 'off' || ls.get(KEY_PUSH + '.asked')) return;
    if (!pushSupported && !isIOS) return;
    if (pushSupported && Notification.permission === 'denied') return;
    ls.set(KEY_PUSH + '.asked', '1');
    const why = T(waiting ? 'Dann meldet sich dein Handy, sobald du von der Warteliste nachrückst. Es meldet sich auch, wenn eine Partie verlegt oder abgesagt wird oder die Orga etwas mitteilt.' : 'Dann meldet sich dein Handy, wenn du von einer Warteliste nachrückst, eine deiner Partien verlegt oder abgesagt wird oder die Orga etwas mitteilt.');
    const iosTab = isIOS && !standalone();
    const yes = await confirmDialog(T('Benachrichtigungen einschalten?'), why + (iosTab ? '\n\n' + T('Auf dem iPhone geht das nur in der App auf dem Home-Bildschirm.') : '') + '\n\n' + T('Ändern kannst du das jederzeit unter „Anmelden & Benachrichtigungen“.'), iosTab ? T('Zeig mir, wie') : T('Einschalten'), false, T('Nicht jetzt'));
    if (yes) enablePush(); else if (!iosTab) { ls.set(KEY_PUSH, 'off'); renderNextUp(); }
  }
  /* ---------- Favoriten: Stern am Spielnamen (= „Will ich spielen“ bzw. Wunschspiel), Modul „Mitgebrachte Spiele“ ---------- */
  let favs = null, favLoading = null, favWho = '';
  const favsOn = () => modOn('spiele') && backend.myPeople().length > 0;
  async function loadFavs(force){
    const who = backend.myPeople().map(p => p.id).sort().join(',');
    if (!favsOn()) { favs = null; favWho = ''; return false; }
    if (favs && !force && who === favWho) return false;
    if (!favLoading) favLoading = backend.myGameInterest().then(m => { favs = m; favWho = who; }).catch(() => {}).finally(() => { favLoading = null; });
    await favLoading; return true;
  }
  window.addEventListener('cv-favs', () => { loadFavs(true).then(ch => { if (ch && !anyOpen()) render(); }); });
  function favStar(title){
    const k = gameKey(title), on = !!(favs && favs.keys.has(k));
    const b = el('button', 'fav-star'); b.type = 'button'; b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', tf(on ? 'Nicht mehr merken: {*}' : 'Als Favorit merken: {*}', title)); b.title = on ? T('Favorit: nicht mehr merken') : T('Als Favorit merken');
    b.textContent = on ? '★' : '☆';
    b.addEventListener('click', async e => {
      e.stopPropagation();
      if (!favs) await loadFavs(true);
      if (!favs || !favs.allowed) { toast(favs ? T(favs.why) : T('Bitte zuerst mit Name und PIN anmelden.'), true, 8000); return; }
      b.disabled = true;
      try {
        const r = await backend.setFavorite(favs.personId, title, !on);
        if (r.on) favs.keys.add(k); else favs.keys.delete(k);
        const first = r.on && !ls.get(KP + 'favHint'); if (first) ls.set(KP + 'favHint', '1');
        if (!r.on) toast(T('Nicht mehr gemerkt.'));
        else if (first) toast(T(r.wished ? '⭐ Gemerkt und als Wunschspiel eingetragen. Benachrichtigungen dazu unter „Anmelden & Benachrichtigungen“.' : '⭐ Gemerkt. Benachrichtigungen dazu unter „Anmelden & Benachrichtigungen“.'), false, 8000);
        else toast(T(r.wished ? '⭐ Gemerkt und als Wunschspiel eingetragen.' : '⭐ Gemerkt.'));
        render();
      } catch (err) { toast(T(err.message), true, 7000); b.disabled = false; }
    });
    return b;
  }

  /* Was soll außerdem kommen? Favoriten (neuer Tisch, Platz frei) und Erinnerung vor eigenen Partien – Standard aus. */
  async function renderPushPrefs(on){
    let box = $('push-prefs');
    if (!box) { box = el('div', 'np-box'); box.id = 'push-prefs'; $('push-actions').after(box); }
    box.replaceChildren(); if (!on) return;
    let p; try { p = await backend.notifyPrefs(); } catch (_) { return; }
    const save = async ch => {
      Object.assign(p, ch);
      try { await backend.setNotifyPrefs({ favNew: p.favNew, favFree: p.favFree, remindMin: p.remindMin }); toast(T('Gespeichert.')); }
      catch (e) { toast(T(e.message), true); }
    };
    box.append(el('p', 'np-h', T('Außerdem benachrichtigen:')));
    const chk = (key, label) => {
      const l = el('label', 'np-row'), c = el('input'); c.type = 'checkbox'; c.checked = !!p[key];
      c.addEventListener('change', () => save({ [key]: c.checked })); l.append(c, el('span', null, label)); box.append(l);
    };
    if (p.favorites) { chk('favNew', T('Neuer Tisch mit einem meiner Favoriten ★')); chk('favFree', T('Platz frei an einem Tisch mit Favorit')); }
    const row = el('label', 'np-row np-sel'), s = el('select');
    [['0', T('Keine Erinnerung')], ['30', T('30 Minuten vor eigenen Partien')], ['60', T('60 Minuten vor eigenen Partien')]].forEach(([v, t]) => { const o = el('option', null, t); o.value = v; s.append(o); });
    s.value = String(p.remindMin || 0); s.addEventListener('change', () => save({ remindMin: Number(s.value) }));
    row.append(el('span', null, T('Erinnerung')), s); box.append(row);
    box.append(el('p', 'help', T('Gilt für alle, die auf diesem Gerät angemeldet sind. Nachrücken, Mitteilungen der Orga und Rückfragen zum Essen kommen immer.')));
  }

  /* Benachrichtigungen im Dialog „Wiedererkennung & PIN“: Zustand, Einschalten, Test, Ausschalten – jederzeit erreichbar */
  async function renderPushSec(){
    const sec = $('push-sec'), st = $('push-state'), acts = $('push-actions');
    sec.hidden = !myNames().length; if (sec.hidden) return;
    acts.replaceChildren(); const say = t => { st.textContent = t; };
    if (isIOS && !standalone()) return say(T('Auf dem iPhone gibt es Benachrichtigungen nur in der App auf dem Home-Bildschirm: unten „Teilen“ › „Zum Home-Bildschirm“. Dann die Pinnwand über das neue Symbol öffnen, mit Name + PIN anmelden und hier einschalten.'));
    if (!pushSupported && !isSecureContext) return say(T('Benachrichtigungen gehen nur über eine sichere Adresse (https). Diese Seite ist gerade ohne geöffnet.'));
    if (!pushSupported) return say(T('Dieser Browser kann keine Benachrichtigungen. Tipp: Pinnwand in Chrome, Firefox, Edge oder (iPhone) als App auf dem Home-Bildschirm öffnen.'));
    if (Notification.permission === 'denied') return say(isIOS ? tf('Blockiert. Einschalten in den iPhone-Einstellungen › Mitteilungen › „{*}“ › Mitteilungen erlauben. Danach hier noch einmal öffnen.', document.title || T('Pinnwand')) : T('Im Browser blockiert. Beim Schloss-Symbol neben der Adresse „Benachrichtigungen“ erlauben, dann hier einschalten.'));
    let sub = null; try { sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); } catch (_) {}
    const on = sub && Notification.permission === 'granted';
    const b = (t, cls, fn) => { const x = el('button', 'btn btn-sm ' + cls, t); x.type = 'button'; x.addEventListener('click', () => fn(x)); acts.append(x); return x; };
    if (!on) { say(T('Aus. Einschalten, um zu erfahren, wenn du nachrückst, eine Partie verlegt oder abgesagt wird oder die Orga etwas mitteilt.')); b(T('Einschalten'), 'btn-primary', () => enablePush()); renderPushPrefs(false); return; }
    say(T('An auf diesem Gerät.')); renderPushPrefs(true);
    b(T('Test senden'), 'btn-soft', async x => {
      x.disabled = true;
      try {
        let r = await backend.pushTest(sub.endpoint);
        if (!r.registered) { // Gerät dem Server (neu) bekannt machen, dann gleich noch einmal
          if (!(await backend.pushSubscribe(sub.toJSON()))) throw new Error(T('Der Server kennt dieses Gerät nicht. Bitte mit Name + PIN neu anmelden.'));
          ls.set(KEY_PUSH, 'on'); say(T('Dieses Gerät war beim Server nicht angemeldet. Jetzt ist es das. Teste in 20 Sekunden noch einmal.')); return;
        }
        if (r.ok) { say(tf('Test gesendet. Die Benachrichtigung sollte gleich erscheinen. Kommt nichts: Fokus/„Nicht stören“ prüfen{*}', T(isIOS ? ' und in den iPhone-Einstellungen › Mitteilungen die Pinnwand-App.' : ' und die Benachrichtigungen des Systems für den Browser.'))); }
        else say(tf('Der Push-Dienst ({*}) hat abgelehnt: {*}{*}. Bitte „Ausschalten“ und neu einschalten; hilft das nicht, der Orga diese Meldung schicken.', r.service, r.status, r.detail ? ' – ' + r.detail : ''));
      } catch (e) { say(T(e.message)); }
      finally { x.disabled = false; }
    });
    b(T('Ausschalten'), 'btn-ghost', async () => {
      try { await backend.pushUnsubscribe(sub.endpoint); await sub.unsubscribe(); } catch (_) {}
      ls.set(KEY_PUSH, 'off'); renderNextUp(); renderPushSec(); toast(T('Benachrichtigungen auf diesem Gerät aus.'));
    });
  }
  // Neue Person auf diesem Gerät angemeldet: auch für sie das Abo hinterlegen (nur wenn sich die Personen geändert haben)
  async function syncPush(){
    if (ls.get(KEY_PUSH) !== 'on' || !pushSupported || Notification.permission !== 'granted') return;
    const who = myNames().map(nameKey).sort().join(','); if (!who || who === ls.get(KEY_PUSH + '.who')) return;
    try { const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription(); if (sub) { await backend.pushSubscribe(sub.toJSON()); ls.set(KEY_PUSH + '.who', who); } } catch (_) {}
  }
  // Neue Nachrichten (Direktnachrichten, Flohmarkt)
  function msgChip(){
    const n = backend.marketUnread(); if (!n) return null;
    const txt = n === 1 ? T('1 neue Nachricht') : tf('{*} neue Nachrichten', n);
    return named(chip('mail', 'hot', () => modCall('spiele', 'openGames', 'inbox'), el('span', 'lbl', txt), el('b', 'n', n)), txt);
  }
  // Neue Mitteilungen der Orga: mit den ersten Worten der neuesten
  function newsChip(){
    const u = unread(); if (!u.length) return null;
    const txt = u[0].text.replace(/\s+/g, ' '), head = u.length === 1 ? T('Neue Mitteilung der Orga') : tf('{*} neue Mitteilungen der Orga', u.length);
    const b = chip('megaphone', 'news', openInfos, el('b', 'lbl', u.length === 1 ? T('Mitteilung') : tf('{*} Mitteilungen', u.length)), el('b', 'n', u.length), noTr(el('span', 'pv', txt)));
    b.setAttribute('aria-label', tf('{*}: {*}. Öffnen', head, txt)); return b;
  }
  const waitChips = () => conOver ? [] : tables.filter(t => (t.warteliste || []).some(p => p.me)).map(t => {
    const n = t.warteliste.findIndex(p => p.me) + 1, when = T(SHORT[t.tag] + ' ' + t.uhrzeit);
    return named(chip('wait', '', () => focusTable(t.id), el('b', 'lbl', tf('Warteliste {*}.', n)), el('b', 'n', n + '.'), noTr(el('span', 'pv lbl', t.spiel + ' · ' + when))), tf('Warteliste · Platz {*}', n) + ': ' + t.spiel + ' · ' + when);
  });
  const pinChip = () => pinMissing.length && !conOver ? chip('lock', 'hot', () => openDevice(), tf('PIN festlegen für {*}', pinMissing.join(', '))) : null;
  /** Wer auf diesem Gerät angemeldet ist (Antippen: Konto, PIN, Benachrichtigungen) – oder „Schon dabei? Anmelden“. */
  function meChip(dot){
    if (conOver) return null;
    const who = myNames();
    if (!who.length) {
      if (anyMine() || adminKey) return null;
      const b = chip('leave', '', () => openDevice(), T('Schon dabei? Anmelden')); b.title = modOn('konten') ? T('Mit Benutzername oder Name + PIN') : T('Mit Name + PIN'); return b;
    }
    const a = el('span', 'ava', initials(who[0])); a.style.background = avatarColor(who[0]); a.setAttribute('aria-hidden', 'true');
    const b = chip('', 'who', () => openDevice(), a, noTr(el('span', 'lbl', who.length === 1 ? who[0] : who[0] + ' +' + (who.length - 1))), who.length > 1 ? el('b', 'n', '+' + (who.length - 1)) : '');
    b.title = who.join(', '); b.setAttribute('aria-label', tf(pinNames().length ? 'Angemeldet als {*}. PIN und Benachrichtigungen öffnen' : 'Angemeldet als {*}. Konto und Benachrichtigungen öffnen', who.join(', ')) + (dot && pinMissing.length ? ' ' + T('Die PIN fehlt noch.') : ''));
    if (dot && (pinMissing.length || pushChip())) b.append(el('span', 'dot'));
    return b;
  }
  /** Die nächste eigene Partie – mit „In den Kalender“ gleich daran. */
  function nextCard(){
    if (conOver) return null;
    const now = Date.now(), mine = tables.filter(t => !t.dauer && (t.teilnehmer.some(p => p.me) || t.own)).filter(t => t.startMs + 30*60000 > now).sort((a,b) => a.startMs - b.startMs);
    if (!mine.length) return null;
    const t = mine[0], m = minutesUntil(t.startMs), playing = t.teilnehmer.some(p => p.me);
    const wrap = el('div', 'nu' + (m <= 0 ? ' live' : m <= 15 ? ' soon' : '')), b = el('button', 'nu-main'); b.type = 'button';
    const ic = el('span', 'nu-ic'); ic.append(icon(m <= 0 ? 'star' : 'clock'));
    const txt = el('span', 'nu-txt');
    const when = m <= 0 ? tf('läuft seit {*}', fmtDur(-m)) : m < 12*60 ? tf('in {*}', fmtDur(m)) : '';
    const kind = m <= 0 ? T('Läuft gerade') : m <= 15 ? T('Gleich geht’s los') : playing ? T('Deine nächste Partie') : T('Dein nächster Tisch');
    txt.append(el('span', 'nu-k', kind),
      noTr(el('span', 'nu-t', t.spiel)), (() => { const s = el('span', 'nu-s'); s.append(el('span', 'long', tf('{*}, {*} Uhr', DAYS[t.tag], t.uhrzeit)), el('span', 'short', m <= 15 ? when : (t.tag === todayKey ? '' : SHORT[t.tag] + ' ') + t.uhrzeit)); if (whereOf(t)) s.append(' · ', whereEl(t)); if (when) s.append(el('span', 'long', ' · ' + when)); return s; })());
    b.append(ic, txt); b.setAttribute('aria-label', tf('{*}: {*}. Zur Partie springen', kind, t.spiel)); // übersetzbar: Art fest, Spiel bleibt
    b.addEventListener('click', () => focusTable(t.id)); wrap.append(b);
    if (m > 15 && !readJson(KEY_CAL, {})[t.id] && !calSubCovers(t)) {
      const cb = el('button', 'nu-cal'); cb.type = 'button'; cb.title = T('In den Kalender'); cb.setAttribute('aria-label', tf('{*} in den Kalender', t.spiel)); cb.append(icon('cal'));
      cb.addEventListener('click', () => { const x = findT(t.id); if (x) openCal(x); }); wrap.append(cb);
    } else { const go = icon('chev'); go.setAttribute('class', 'i nu-go'); b.append(go); }
    return wrap;
  }

  /* ---------- Zu einer Partie springen (Teilen-Link, „Nächste Partie“) ---------- */
  function focusTable(id){
    const t = tables.find(x => x.id === id);
    if (!t) { toast(T('Diese Partie ist nicht mehr auf der Pinnwand. Sie ist vorbei oder gelöscht.'), true); return; }
    query = ''; $('q').value = ''; $('q-clear').hidden = true; filterFree = false; $('f-free').setAttribute('aria-pressed', 'false'); setMine(false);
    active = t.tag; userPickedDay = true; setCardOpen(id, true); render();
    const c = document.querySelector('.card[data-id="' + CSS.escape(id) + '"]');
    if (c) { c.scrollIntoView({block: 'center', behavior: window.CV.scrollBehavior()}); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); }
  }

  /* ---------- Kalender (A) ---------- */
  const KEY_CAL = KP + 'calendar', KEY_REM = KP + 'reminded';
  /** Am PC schickt die Eingabetaste ab (Umschalt + Eingabe = neue Zeile). Am Handy bleibt sie eine neue Zeile. */
  function enterSends(ta, send){
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover:hover) and (pointer:fine)').matches) { e.preventDefault(); if (!send.disabled) send.click(); } }); // i18n-ok: Medienabfrage
  }
  const readJson = (k, d) => { try { return JSON.parse(ls.get(k) || '') || d; } catch (_) { return d; } };
  const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const gDate = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  /* Kalender-Abo: Hat der Kalender einer Person ihr Abo in den letzten 8 Tagen abgerufen, stehen ihre Partien dort von selbst
     (und bleiben aktuell) – dann entfallen „In den Kalender“ und „Kalender aktualisieren“. Stand je Person auf dem Gerät gemerkt. */
  const KEY_CALSUB = KP + 'calsub', CALSUB_FRESH = 8 * 864e5;
  function noteCalSub(personId, cal){
    const m = readJson(KEY_CALSUB, {}), before = JSON.stringify(m);
    if (cal && cal.fetchedMs) m[personId] = Number(cal.fetchedMs); else delete m[personId];
    if (JSON.stringify(m) !== before) { ls.set(KEY_CALSUB, JSON.stringify(m)); return true; }
    return false;
  }
  /** Alle angemeldeten Personen dieser Partie haben ein laufendes Abo. */
  function calSubCovers(t){
    if (!modOn('meinplan')) return false;
    const mineIds = new Set(backend.myPeople().map(p => p.id)), m = readJson(KEY_CALSUB, {});
    const ids = [...t.teilnehmer.filter(p => p.me).map(p => p.personId), ...t.warteliste.filter(p => p.me).map(p => p.personId), ...(t.hostId && mineIds.has(t.hostId) ? [t.hostId] : [])];
    return ids.length > 0 && ids.every(id => m[id] && Date.now() - m[id] < CALSUB_FRESH);
  }
  let calSubChecked = 0;
  /** Stand der Abos vom Server holen (höchstens stündlich; beim Öffnen von „Mein Plan“ kommt er ohnehin mit). */
  async function checkCalSubs(){
    if (!modOn('meinplan') || Date.now() - calSubChecked < 3600e3) return;
    calSubChecked = Date.now();
    let changed = false;
    for (const p of backend.myPeople()) { try { changed = noteCalSub(p.id, (await backend.calendarStatus(p.id)).calendar) || changed; } catch (_) { /* offline: alter Stand bleibt */ } }
    if (changed) calSubRender();
  }
  /** Pinnwand neu zeichnen, sobald kein Fenster mehr offen ist. */
  function calSubRender(){ if (!anyOpen()) render(); else pendingRender = true; }
  function calChanged(t){ const c = readJson(KEY_CAL, {})[t.id]; return !!c && (c.s !== t.startMs || c.r !== t.raum || (c.p || '') !== (t.tisch || '')); }
  function markCal(t){ const c = readJson(KEY_CAL, {}); c[t.id] = {s: t.startMs, r: t.raum, p: t.tisch || ''}; ls.set(KEY_CAL, JSON.stringify(c)); }
  async function openCal(t){
    if (live && !APP_URL) { try { APP_URL = await call('getAppUrl'); } catch (_) {} }
    $('cal-title').replaceChildren(gameWhen(t));
    const link = shareUrl(t);
    const google = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(t.spiel + ' (' + conName + ')') +
      '&dates=' + gDate(t.startMs) + '/' + gDate(endOf(t)) + '&location=' + encodeURIComponent(whereOf(t)) +
      '&details=' + encodeURIComponent(tf('Spieltisch: {*}', conName) + (APP_URL || !live ? '\n' + tf('Zur Partie: {*}', link) : ''));
    const opt = (href, ic, title, sub, download) => {
      const a = el('a', 'cal-opt'); a.href = href; a.target = '_blank'; a.rel = 'noopener';
      if (download) a.setAttribute('download', 'partie.ics');
      const tx = el('span'); tx.append(title, el('small', null, sub)); a.append(icon(ic), tx);
      a.addEventListener('click', () => { markCal(t); setTimeout(() => { if ($('calmodal').open) $('calmodal').close(); render(); toast(T('Kalender wird geöffnet …')); }, 300); });
      return a;
    };
    const ics = opt(backend.icsUrl(t.id), 'cal', isApple ? T('iPhone / Apple-Kalender') : T('Kalender-Datei (.ics)'),
      isApple ? T('Mit Erinnerung 15 Min. vorher') : T('Samsung, Outlook, Apple … · mit Erinnerung 15 Min. vorher'), true);
    const g = opt(google, 'cal', T('Google Kalender'), T('Erinnerung nach deinen Google-Einstellungen'));
    const list = isApple ? [ics, g] : [g, ics]; list[0].classList.add('first');
    $('cal-opts').replaceChildren(...list);
    $('calmodal').showModal();
  }

  /* ---------- Erinnerung auf der Seite (B) ---------- */
  function checkReminders(){
    if (!loaded || conOver) return;
    const done = readJson(KEY_REM, []), now = Date.now();
    tables.filter(t => t.teilnehmer.some(p => p.me) || t.own).forEach(t => {
      const m = minutesUntil(t.startMs);
      if (m > 15 || m < -5 || done.includes(t.id)) return;
      done.push(t.id);
      // Spiel und Raum unübersetzt, nur „In 10 Min.“/„Jetzt“ übersetzt
      const msg = el('span'); msg.append(el('span', null, m > 0 ? tf('⏰ In {*} Min.:', m) : T('⏰ Jetzt:')), ' ', noTr(el('span', null, t.spiel)));
      if (whereOf(t)) msg.append(' · ', whereEl(t));
      toast(msg, false, 12000);
      try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate([200, 100, 200]); } catch (_) {}
    });
    ls.set(KEY_REM, JSON.stringify(done.slice(-50)));
  }
  // Partie verlegt, nachdem sie im Kalender gelandet ist: einmal deutlich melden.
  function checkCalChanges(){
    const c = readJson(KEY_CAL, {});
    tables.forEach(t => { const e = c[t.id]; if (e && calChanged(t) && !e.n && !calSubCovers(t)) { e.n = 1; toast(tf('📅 „{*}“ wurde verlegt. Bitte aktualisiere den Kalendereintrag.', t.spiel), true, 9000); } });
    ls.set(KEY_CAL, JSON.stringify(c));
  }

  /* ---------- Teilen ---------- */
  const shareUrl = t => location.origin + '/c/' + SLUG + '?t=' + encodeURIComponent(t.id);
  async function shareTable(t){
    if (live && !APP_URL) { try { APP_URL = await call('getAppUrl'); } catch (_) {} }
    if (live && !APP_URL) { toast(T('Link gerade nicht verfügbar. Bitte gleich noch einmal versuchen.'), true); return; }
    const f = free(t), url = shareUrl(t); // nie den persönlichen Link (k=) teilen
    const text = t.spiel + ' – ' + tf('{*}, {*} Uhr', DAYS[t.tag], t.uhrzeit) + (whereOf(t) ? ' · ' + whereOf(t) : '') + (t.status === 'offen' && f > 0 ? ' · ' + (f === 1 ? T('noch 1 Platz frei') : tf('noch {*} Plätze frei', f)) : '');
    if (navigator.share) {
      try { await navigator.share({title: t.spiel, text, url}); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const ok = await copyText(text + '\n' + url);
    toast(ok ? T('Link kopiert. Füge ihn z. B. in WhatsApp ein.') : T('Kopieren nicht möglich'), !ok);
  }

  /**
   * Neu zeichnen, ohne dass die Seite springt: Die Liste behält während des Neuaufbaus ihre Höhe, und die oberste
   * sichtbare Karte steht danach wieder an derselben Stelle (auch wenn darüber etwas dazukam oder wegfiel).
   */
  /** Neuaufbau eines Bereichs, ohne dass ein wiederverwendetes Eingabefeld den Fokus (am Handy: die Tastatur) verliert. */
  function keepFocus(box, draw){
    const act = document.activeElement, inside = !!act && box.contains(act);
    draw();
    if (inside && act.isConnected && document.activeElement !== act) act.focus({preventScroll: true});
  }
  function render(){
    const list = $('list'), barBottom = $('bar').getBoundingClientRect().bottom;
    let anchor = null;
    if (window.scrollY > 0) {
      const c = [...list.querySelectorAll('.card[data-id],.dauer[data-id]')].find(x => x.getBoundingClientRect().bottom > barBottom + 8);
      if (c) anchor = {id: c.dataset.id, top: c.getBoundingClientRect().top};
    }
    list.style.minHeight = list.offsetHeight + 'px';
    try { keepFocus(list, renderNow); } finally { list.style.minHeight = ''; }
    if (anchor) {
      const c = [...list.querySelectorAll('.card[data-id],.dauer[data-id]')].find(x => x.dataset.id === anchor.id);
      if (c) { const d = c.getBoundingClientRect().top - anchor.top; if (Math.abs(d) > 1) window.scrollBy(0, d); }
    }
  }
  function renderNow(){
    renderDays();
    // Am Handy: Suche bleibt offen, solange etwas darin steht; Zähler nur oben, wenn gesucht oder gefiltert wird
    $('q').parentNode.classList.toggle('has-q', !!$('q').value);
    $('counts').parentNode.classList.toggle('low', !allDays() && !archiveMode && !filterFree);
    const list = $('list'); list.replaceChildren();
    if (!loaded) { list.append(skeleton()); $('counts').textContent = ''; return; }
    renderNextUp();
    if (archiveMode) return renderArchive(list);
    const all = allDays();
    const dayAll = all ? tables : tables.filter(t => onDay(t, active));
    const seats = dayAll.filter(t => t.status === 'offen' && !isOver(t)).reduce((s,t) => s + free(t), 0);
    const data = visibleTables();
    const filtered = data.length !== dayAll.length;
    $('counts').replaceChildren();
    const c = $('counts');
    if (all) { c.append(el('b', null, data.length), T(searching() ? ' Treffer' : data.length === 1 ? ' eigene Partie' : ' eigene Partien') + T(' an allen Tagen') + (filterFree ? ' · ' + T('nur freie Plätze') : '')); }
    else if (filtered) { c.append(el('b', null, data.length), dayAll.length === 1 ? T(' von 1 Partie') : tf(' von {*} Partien', dayAll.length)); }
    else { c.append(el('b', null, dayAll.length), T(dayAll.length === 1 ? ' Partie' : ' Partien'), ' · ', el('b', null, seats), T(seats === 1 ? ' freier Platz' : ' freie Plätze')); }

    list.append(...tableNews());
    if (lunch && !all && active === lunch.tag) list.append(lunchCard(lunch)); // angepinnt, unabhängig von Filtern
    // Essensabfrage: nur bis jemand von diesem Gerät geantwortet hat (danach unter Infos › „Mein Essen“)
    (modCall('essen', 'cards') || []).forEach(c => list.append(c)); // Modul „Essen“: Essensabfragen
    if (!data.length) { if (!conOver) list.append(emptyState(dayAll.length > 0)); return; }

    // Je volle Stunde eine Gruppe: 17:00 und 17:30 stehen unter „ab 17:00 Uhr“ (jede Karte zeigt ihre eigene Startzeit)
    const groups = new Map();
    // Dauerspiele stehen gesammelt oben („Über mehrere Tage“)
    data.forEach(t => { const k = isLive(t) ? 'live' : (isOver(t) ? 'x ' : '') + (t.dauer ? 'dauer' : (all ? t.tag+' ' : '')+hourOf(t)); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
    let pastShown = false;
    // Programmpunkte des Tages als kleine Banner vor der passenden Stundengruppe (nur in der normalen Tagesansicht ohne Filter)
    const progs = !all && !filtered ? ((INFOS && INFOS.programm) || []).filter(p => p.day === active && p.endMs > Date.now()).sort((a, b) => a.startMs - b.startMs) : [];
    const progsBefore = ms => { const out = []; while (progs.length && progs[0].startMs < ms) out.push(progBanner(progs.shift())); return out; };
    // Alle Uhrzeiten laufen in einem Raster nebeneinander; die Uhrzeit steht über der ersten Karte jeder Gruppe
    const flow = el('div', 'flow'); list.append(flow);
    groups.forEach(items => {
      // Gruppe „ab 17:00“: Programm bis 17:59 davor; vor „Vorbei“ alle übrigen
      if (isOver(items[0])) flow.append(...progsBefore(Infinity));
      else if (!items[0].dauer) flow.append(...progsBefore(items[0].startMs - (items[0].startMs % 3600e3) + 3600e3));
      if (!pastShown && isOver(items[0])) {
        pastShown = true;
        const n = data.filter(isOver).length;
        flow.append(el('div', 'past-h', n === 1 ? T('Vorbei · 1 Partie') : tf('Vorbei · {*} Partien', n)));
      }
      const t0 = items[0];
      // Dauerspiele laufen über mehrere Tage: schmale Zeile, damit die Tische des Tages oben stehen (Antippen öffnet die ganze Karte)
      if (t0.dauer && !isOver(t0)) { const g = el('section', 'dauer-g'); g.setAttribute('aria-label', T('Über mehrere Tage')); items.forEach(t => g.append(cardOpen(t) ? card(t) : dauerRow(t))); flow.append(g); return; }
      // Laufende Partien ebenso: Wer jetzt sucht, braucht die Tische, die noch beginnen
      if (isLive(t0)) {
        const g = el('section', 'dauer-g live-g'); g.setAttribute('aria-label', T('Läuft gerade'));
        items.forEach(t => g.append(cardOpen(t) ? card(t) : dauerRow(t))); flow.append(g); return;
      }
      const h = el('h2','group-h'); h.append(el('span','t', t0.dauer ? T('Über mehrere Tage') : (all ? DAYS[t0.tag]+', ' : '')+tf('ab {*} Uhr', hourOf(t0))));
      const end = Math.max(...items.map(endOf)); // Gruppe gilt als beendet, wenn alle ihre Partien vorbei sind
      const r = rel(items[0].startMs, end); const rs = el('span','rel '+r.cls, r.txt); rs.dataset.ms = items[0].startMs; rs.dataset.end = end; if (!t0.dauer) h.append(rs);
      flow.append(timeGroup(h, items));
    });
    flow.append(...progsBefore(Infinity));
  }
  /** Dauerspiel oder laufende Partie als eine Zeile: Stand, Titel, Zeit, Raum, Belegung und der wichtigste Knopf. */
  function dauerRow(t){
    const f = free(t), closed = t.status === 'geschlossen', me = t.teilnehmer.some(p => p.me), waitPos = (t.warteliste || []).findIndex(p => p.me) + 1, live = minutesUntil(t.startMs) <= 0;
    const row = el('div', 'dauer' + (me || t.own || waitPos ? ' mine' : '')), b = el('button', 'dauer-m'); b.type = 'button'; row.dataset.id = t.id;
    const top = el('span', 'dauer-t');
    top.append(noTr(el('b', 'dauer-n', t.spiel)), el('span', 'badge ' + (live ? 'live' : 'open'), live ? T('Läuft') : T('Mehrtägig')));
    if (me) top.append(el('span', 'badge me', T('Du bist dabei')));
    if (waitPos) top.append(el('span', 'badge wait', tf('Warteliste · Platz {*}', waitPos)));
    if (t.dauer && t.erklaererFehlt && !conOver) top.append(el('span', 'badge need', T('Regelerklärer benötigt')));
    if (t.dauer && closed) top.append(el('span', 'badge closed', T('Anmeldung geschlossen')));
    const sub = el('span', 'dauer-s'), bit = x => { if (sub.childNodes.length) sub.append(' · '); sub.append(x); };
    const span = el('span');
    if (!t.dauer) span.append(tf('{*}–{*} Uhr', (allDays() ? SHORT[t.tag] + ' ' : '') + t.uhrzeit, hm(endOf(t))));
    else span.append(el('span', 'long', tf('{*} {*} bis {*} {*} Uhr', SHORT[t.tag], t.uhrzeit, SHORT[t.bisTag] || '', t.bisUhrzeit)), el('span', 'short', live ? tf('bis {*} {*}', SHORT[t.bisTag] || '', t.bisUhrzeit) : tf('ab {*} {*}', SHORT[t.tag], t.uhrzeit)));
    bit(span); if (whereOf(t)) bit(whereEl(t)); const seats = el('span'); if (!t.dauer) seats.append(tf('{*}/{*} Spieler', t.anzahl, t.maxSpieler)); else seats.append(el('span', 'long', t.anzahl + ' / ' + tf('{*} belegt', t.maxSpieler)), el('span', 'short', t.anzahl + '/' + t.maxSpieler)); bit(seats);
    const go = icon('chev'); go.setAttribute('class', 'i dauer-i'); b.append(top, sub, go);
    b.setAttribute('aria-expanded', 'false'); b.title = T('Details anzeigen');
    b.addEventListener('click', () => { setCardOpen(t.id, true); render(); document.querySelector('.card[data-id="' + CSS.escape(t.id) + '"] .card-toggle')?.focus({preventScroll: true}); });
    row.append(b);
    // Laufende Partie: nur das Nötigste, Mitspielen steht auf der ganzen Karte (Antippen)
    if (t.dauer && !me && !waitPos && !closed && !conOver && !signupLater()) {
      if (f > 0) row.append(btn(T('Mitspielen'), 'btn-primary btn-sm', () => openJoin(t), 'plus'));
      else if ((t.warteliste || []).length < 20) { const w = btn(T('Warteliste'), 'btn-soft btn-sm', () => openJoin(t, true), 'clock'); w.setAttribute('aria-label', T('Auf die Warteliste')); w.title = T('Auf die Warteliste'); row.append(w); }
    }
    return row;
  }
  /** Eine Uhrzeit: Überschrift und Karten, jede in einer Zelle des gemeinsamen Rasters (Überschrift nur in der ersten). */
  function timeGroup(h, items){
    const g = el('section', t0Multi(items) ? 'group multi' : 'group');
    items.forEach((t, i) => { const c = el('div', 'cell'); if (!i) c.append(h); c.append(card(t)); g.append(c); });
    return g;
  }

  /** Programmpunkt als Banner in der Partienliste; antippen zeigt Zeit, Raum und Hinweis. */
  function progBanner(p){
    const b = el('button', 'prog-banner' + (p.startMs <= Date.now() ? ' now' : '')); b.type = 'button';
    b.append(el('span', null, '📅'), el('b', null, p.point ? hm(p.startMs) : hm(p.startMs) + '–' + hm(p.endMs)), noTr(el('span', 'pt', p.title)));
    if (p.room) b.append(noTr(el('small', null, p.room)));
    b.addEventListener('click', () => {
      $('prog-h').replaceChildren(noTr(el('span', null, p.title)));
      const body = $('prog-b'); body.replaceChildren();
      const w = el('p'); w.append(el('span', null, DAYS[p.day]), ', ' + fmtDate(p.day) + ' · ' + (p.point ? hm(p.startMs) : hm(p.startMs) + '–' + hm(p.endMs))); body.append(w);
      if (p.room) { const r = el('p'); r.append(T('Ort: '), noTr(el('span', null, p.room))); body.append(r); }
      if (p.note) body.append(noTr(el('p', null, p.note)));
      $('prog-close').onclick = () => $('progmodal').close();
      $('progmodal').showModal();
    });
    return b;
  }

  const t0Multi = items => !!items[0].dauer;
  /** Volle Stunde des Beginns („17:30“ → „17:00“) – Überschrift einer Gruppe. */
  function hourOf(t){ return String(t.uhrzeit || '').slice(0, 2) + ':00'; }

  function renderArchive(list){
    const c = $('counts'); c.replaceChildren();
    if (archive == null) { list.append(skeleton()); c.textContent = T('Archiv wird geladen …'); return; }
    const data = visibleTables();
    c.append(el('b', null, data.length), T(data.length === 1 ? ' vergangene Partie' : ' vergangene Partien') + (data.length !== archive.length ? ' ' + tf('von {*}', archive.length) : '') + ' ' + T('· neueste zuerst'));
    if (!data.length) {
      const e = el('div','empty'); e.append(el('div','big','🗂️'), el('h2', null, archive.length ? T('Keine passenden Partien im Archiv') : T('Noch nichts im Archiv')),
        el('p', null, archive.length ? T('Probier eine andere Suche oder entferne die Filter.') : T('Eine Partie kommt eine Stunde nach ihrem geplanten Ende hierher.')));
      list.append(e); return;
    }
    const groups = new Map(), flow = el('div', 'flow'); list.append(flow);
    data.forEach(t => { const k = t.tag + ' ' + hourOf(t); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
    groups.forEach(items => {
      const t0 = items[0], h = el('h2','group-h'); h.append(el('span','t', tf('{*}, {*} Uhr', DAYS[t0.tag], hourOf(t0))));
      flow.append(timeGroup(h, items));
    });
  }

  function skeleton(){
    const g = el('div','cards'); g.style.marginTop = '22px';
    for (let i = 0; i < 3; i++) {
      const c = el('div','card');
      [['40%',22],['75%',24],['55%',16],['100%',14],['100%',44]].forEach(([w,h]) => { const s = el('div','sk'); s.style.width = w; s.style.height = h+'px'; c.append(s); });
      g.append(c);
    }
    return g;
  }

  function emptyState(hasOthers){
    const e = el('div','empty');
    if (hasOthers) {
      const noOwn = filterMine && !filterFree && !searching(); // mit „Freie Plätze“ gibt es eigene Partien, nur keine mit freiem Platz
      e.append(el('div','big','🔍'), el('h2', null, noOwn ? T('Noch keine eigenen Partien') : T('Keine passenden Partien')), el('p', null, noOwn ? T('Eröffne einen Tisch oder melde dich irgendwo an. Dann erscheint es hier.') : searching() ? T('Gesucht wurde an allen Tagen. Probier einen anderen Begriff oder entferne die Filter.') : T('Probier eine andere Suche oder entferne die Filter.')));
      e.append(btn(T('Filter zurücksetzen'),'btn-soft', resetFilters));
    } else {
      e.append(el('div','big','🎲'), el('h2', null, tf('Noch nichts geplant am {*}', DAYS[active])), el('p', null, T('Eröffne den ersten Spieltisch, dann können sich andere dazusetzen.')));
      e.append(btn(T('Tisch eröffnen'),'btn-primary', openNew, 'plus'));
    }
    return e;
  }

  function resetFilters(){ query = ''; $('q').value = ''; $('q-clear').hidden = true; filterFree = filterMine = false; $('f-free').setAttribute('aria-pressed','false'); $('f-mine').setAttribute('aria-pressed','false'); $('mobile-mine').setAttribute('aria-pressed','false'); render(); }

  // Aufgeklappte Karten (pro Tab gemerkt). Bei Suche sind alle offen, damit Treffer in Namen/Kommentaren sichtbar sind.
  const KEY_OPEN = KP + 'openCards';
  const openCards = new Set((() => { try { return JSON.parse(sessionStorage.getItem(KEY_OPEN) || '[]'); } catch (_) { return []; } })());
  // Bei einer Suche öffnen sich nur Karten, deren Treffer in den Details steckt (Mitspieler, Kommentare, Hinweise) –
  // nicht mehr alle (Android füllte das Suchfeld teils automatisch, dann waren alle Karten offen).
  const headMatch = t => such([t.spiel, t.raum, t.tisch || '', t.ersteller, t.mitleitung || ''].join(' ')).includes(such(query.trim()));
  const cardOpen = t => openCards.has(t.id) || (searching() && !headMatch(t));
  // Lange „Hinweise zur Partie“ (z. B. Rollenspielrunden): erst ein paar Zeilen, dann „Ganzen Text zeigen“ – bleibt beim Neuzeichnen offen
  const notesOpen = new Set();
  function noteEl(t){
    const n = noTr(el('div','note', t.beschreibung)), long = t.beschreibung.length > 280 || t.beschreibung.split('\n').length > 5;
    if (!long) return n;
    const wrap = el('div','note-wrap'), open = notesOpen.has(t.id);
    // Eingeklappt wird der Text innen (sonst schaut die nächste Zeile durchs Innenpolster)
    n.replaceChildren(el('div', open ? null : 'clamped', t.beschreibung));
    const b = el('button','note-more', open ? T('Weniger zeigen') : T('Ganzen Text zeigen')); b.type = 'button'; b.setAttribute('aria-expanded', String(open));
    b.addEventListener('click', e => { e.stopPropagation(); open ? notesOpen.delete(t.id) : notesOpen.add(t.id); const x = noteEl(t); wrap.replaceWith(x); x.querySelector('.note-more').focus(); });
    wrap.append(n, b); return wrap;
  }
  function setCardOpen(id, on){ on ? openCards.add(id) : openCards.delete(id); try { sessionStorage.setItem(KEY_OPEN, JSON.stringify([...openCards])); } catch (_) {} }
  /** Zeile auf der Karte: „Regelerklärer benötigt“ mit Knopf zum Eintragen bzw. „Du erklärst hier die Regeln“ mit Zurückziehen. */
  function rulesBox(t){
    const mine = !t.erklaererFehlt, box = el('div', 'calwarn rulebox' + (mine ? ' mine' : '')), txt = el('span', 't');
    txt.append(icon('book'), mine ? T('Du erklärst hier die Regeln') : T('Kennst du die Regeln?'));
    const b = el('button', null, mine ? T('Zurückziehen') : T('Ich erkläre die Regeln')); b.type = 'button';
    if (!mine) b.setAttribute('aria-label', tf('Bei „{*}“ die Regeln erklären', t.spiel));
    b.addEventListener('click', mine ? () => stopExplaining(t) : () => openExplain(t));
    box.append(txt, b); return box;
  }
  async function stopExplaining(t){
    const me = t.erklaerer.me;
    if (await confirmDialog(me ? T('Regelerklärung zurückziehen?') : tf('{*} als Regelerklärer austragen?', t.erklaerer.name), T('Auf der Karte steht dann wieder „Regelerklärer benötigt“.'), me ? T('Zurückziehen') : T('Entfernen'), true))
      change('stopExplaining', me ? T('Du erklärst hier nicht mehr die Regeln') : T('Regelerklärer ausgetragen'), t.id, t.erklaerer.personId);
  }
  function card(t){
    const f = free(t), closed = t.status === 'geschlossen', me = t.teilnehmer.find(p => p.me), m = minutesUntil(t.startMs);
    const arch = !!t.archiv, ended = arch || Date.now() >= endOf(t);
    const wl = t.warteliste || [], waitPos = wl.findIndex(p => p.me) + 1;
    const c = el('article','card'+(me || t.own || waitPos ? ' mine' : '')+(arch ? ' archived' : (closed || (f === 0 && !me && !waitPos)) ? ' dim' : '')); c.dataset.id = t.id;
    const sh = el('button', 'share'); if (arch) sh.hidden = true; sh.type = 'button'; sh.title = T('Partie teilen'); sh.setAttribute('aria-label', tf('Partie „{*}“ teilen', t.spiel)); sh.append(icon('share'));
    sh.addEventListener('click', () => shareTable(t)); c.append(sh);

    const top = el('div','card-top');
    if (me) { const b = el('span','badge me'); b.append(icon('check'), T('Du bist dabei')); b.querySelector('svg').style.cssText='width:13px;height:13px'; top.append(b); }
    if (arch) { top.append(el('span','badge done', T('Gespielt') + (t.anzahl ? ' · ' + pluralT(t.anzahl, 'Person', 'Personen') : ''))); }
    else if (ended) top.append(el('span','badge done',T('Beendet')));
    else if (closed) top.append(el('span','badge closed',T('Anmeldung geschlossen')));
    else if (m <= 0) top.append(el('span','badge live',T('Läuft')));
    else if (f === 0) top.append(el('span','badge full',T('Voll')));
    else if (m <= 60) top.append(el('span','badge soon',T('Startet bald')));
    if (!closed && !ended && f > 0) top.append(el('span','badge open', f === 1 ? T('1 Platz frei') : tf('{*} Plätze frei', f)));
    // Regelerklärung: gleiches Kennzeichen, egal ob die eröffnende Person erklärt oder sich jemand dafür eingetragen hat
    // Gesuch: kräftig gefülltes Kennzeichen und goldener Rahmen – „Regeln werden erklärt“ bleibt ruhig
    if (t.erklaererFehlt && !ended && !conOver) { const b = el('span', 'badge need'); b.append(icon('book'), T('Regelerklärer benötigt')); top.append(b); c.classList.add('seeks'); }
    if (t.erklaert) { const b = el('span', 'badge rules'); b.append(icon('book'), T('Regeln werden erklärt')); top.append(b); }
    if (waitPos && !arch) top.append(el('span','badge wait', tf('Warteliste · Platz {*}', waitPos)));
    if (t.own && !me) top.append(el('span','badge',T('Dein Tisch')));
    if (isQuizName(t.spiel)) top.append(el('span','badge quiz',T('🍻 Quiz')));
    if (isBotcName(t.spiel)) top.append(el('span','badge botc',T('🩸 Clocktower')));

    const title = el('div', 'game-row'); title.append(noTr(el('h3','game', t.spiel)));
    if (!arch && favsOn()) title.append(favStar(t.spiel));
    const meta = el('div','meta');
    // Startzeit hervorgehoben (Farbschema, fett), Dauer normal dahinter
    const s1 = el('span', 'start');
    if (t.dauer) s1.append(icon('clock'), el('b', 'when', tf('{*} {*} bis {*} {*} Uhr', SHORT[t.tag], t.uhrzeit, SHORT[t.bisTag] || '', t.bisUhrzeit)));
    else s1.append(icon('clock'), el('b', 'when', allDays() || arch ? tf('{*}, {*} Uhr', SHORT[t.tag], t.uhrzeit) : tf('{*} Uhr', t.uhrzeit)), FIELDS.duration ? ' · ' + tf('ca. {*}', durTxt(t.dauerMin)) : '');
    const s2 = el('span'); s2.append(icon('pin'), whereEl(t));
    meta.append(s1); if (whereOf(t)) meta.append(s2);
    if (t.level) { const lv = el('span', 'lv'); lv.title = tf('Schwierigkeit: {*}', T(t.level)); lv.append(icon('level'), el('span', null, T(t.level))); meta.append(lv); }

    // Kartenkopf (immer sichtbar, antippen = Details auf/zu) und ausklappbare Details.
    const open = cardOpen(t), head = el('div','card-head'), det = el('div','card-details'); det.id = 'det-' + t.id; det.hidden = !open;
    head.setAttribute('role', 'button'); head.tabIndex = 0; head.setAttribute('aria-expanded', String(open)); head.setAttribute('aria-controls', det.id);
    head.append(top, title, meta);
    if (t.beschreibung) det.append(noteEl(t));

    const seats = el('div','seats');
    if (t.maxSpieler <= 12) {
      const row = el('div','seat-row'); row.setAttribute('aria-hidden','true');
      const meIdx = t.teilnehmer.findIndex(p => p.me);
      for (let i = 0; i < t.maxSpieler; i++) row.append(el('span','seat'+(i < t.anzahl ? ' taken' : '')+(i === meIdx ? ' me' : '')));
      seats.append(row);
    } else {
      const mt = el('div','meter'); mt.setAttribute('aria-hidden','true'); const fill = el('div'); fill.style.width = Math.min(100, 100*t.anzahl/t.maxSpieler)+'%'; mt.append(fill); seats.append(mt);
    }
    const st = el('span','seat-txt'); st.append(el('b', null, t.anzahl), ' / ' + tf('{*} belegt', t.maxSpieler));
    seats.append(st); head.append(seats); c.append(head);

    if (t.teilnehmer.length) {
      const ul = el('ul','people');
      const LIMIT = window.matchMedia('(max-width:760px)').matches ? 3 : 6, many = t.teilnehmer.length > LIMIT + 1, isOpen = expanded.has(t.id);
      const shown = many && !isOpen ? [...t.teilnehmer.filter(p => p.me), ...t.teilnehmer.filter(p => !p.me)].slice(0, LIMIT) : t.teilnehmer;
      shown.forEach(p => {
        const li = el('li','person'); const a = el('span','ava', initials(p.name)); a.style.background = avatarColor(p.name); a.setAttribute('aria-hidden','true');
        const body = el('div','p-body'); const nm = el('div'); const pn = el('span','p-name', withNick(p.name, p.nick)); pn.title = withNick(p.name, p.nick); nm.append(pn);
        if (p.me) nm.append(el('span','p-tag','DU'));
        else if (p.name === t.ersteller) nm.append(el('span','p-tag','GASTGEBER'));
        body.append(nm); if (p.kommentar) body.append(noTr(el('div','p-comment', p.kommentar)));
        li.append(a, body); ul.append(li);
      });
      det.append(ul);
      if (many) {
        const mb = el('button','more', isOpen ? T('Weniger anzeigen') : tf('Alle {*} anzeigen', t.teilnehmer.length)); mb.type = 'button';
        mb.setAttribute('aria-expanded', String(isOpen));
        mb.addEventListener('click', () => { isOpen ? expanded.delete(t.id) : expanded.add(t.id); render(); });
        det.append(mb);
      }
    } else det.append(el('div','empty-people', T('Noch niemand eingetragen. Sei die erste Person am Tisch!')));
    if (wl.length) {
      const w = el('div', 'waitline'); w.append(el('b', null, tf('Warteliste ({*}): ', wl.length)), wl.map(p => p.me ? T('du') : withNick(p.name, p.nick)).join(', '));
      det.append(w);
    }
    if (t.mitleitung) det.append(el('div','host', tf('Leitung: {*} & {*}', withNick(t.ersteller, t.erstellerNick), t.mitleitung)));
    else if (!t.teilnehmer.some(p => p.name === t.ersteller)) det.append(el('div','host', tf('Eröffnet von {*}', withNick(t.ersteller, t.erstellerNick))));

    if (t.erklaert) det.append(el('div', 'host', tf('Die Regeln erklärt {*}.', t.erklaerer ? withNick(t.erklaerer.name, t.erklaerer.nick) : withNick(t.ersteller, t.erstellerNick))));

    // Ausgeloste Gruppen sind für alle sichtbar: eigene Gruppe hervorgehoben, alle Gruppen per Antippen.
    if (t.gruppen && t.gruppen.length) {
      const gi = myGroupIndex(t), box = el('div','mygroup');
      if (gi >= 0) {
        box.append(el('div','mg-h', tf('Deine Gruppe: Gruppe {*}', gi + 1)));
        box.append(el('div','mg-names', t.gruppen[gi].map(p => p.me ? T('du') : withNick(p.name, p.nick)).join(' · ')));
      } else {
        box.append(el('div','mg-h', (t.gruppen.length === 1 ? T('1 Gruppe') : tf('{*} Gruppen', t.gruppen.length)) + ' ' + T('ausgelost')));
        if (me) box.append(el('div','mg-names',T('Du bist erst nach der Auslosung dazugekommen und noch in keiner Gruppe.')));
        else if (t.owner && !t.gruppenAktuell) box.append(el('div','mg-names',T('Die Anmeldungen haben sich seit der Auslosung geändert.')));
      }
      const all = el('button','more mg-all', t.gruppen.length === 1 ? T('Gruppe ansehen') : tf('Alle {*} Gruppen ansehen', t.gruppen.length)); all.type = 'button';
      all.addEventListener('click', () => openGroups(t));
      box.append(all);
      c.append(box); // eigene Gruppe bleibt immer sichtbar
    }
    // Der jüngste Logeintrag bleibt sofort sichtbar, die weiteren neun sind aufklappbar.
    if (t.aktivitaeten && t.aktivitaeten.length) {
      const history = el('section','history');
      history.setAttribute('aria-label', T('Aktivitäten'));
      history.append(el('div','history-h',T('Aktivitäten')), el('div','history-line',activityText(t.aktivitaeten[0])));
      if (t.aktivitaeten.length > 1) {
        const d = el('details');
        d.append(el('summary',null, tf('Weitere Aktivitäten ({*})', t.aktivitaeten.length - 1)));
        const old = el('div','history-old');
        t.aktivitaeten.slice(1,10).forEach(e => old.append(el('div','history-line',activityText(e))));
        d.append(old); history.append(d);
      }
      det.append(history);
    }
    // Aufklapp-Zeile mit kurzer Vorschau, was in den Details steht
    const bits = [];
    if (t.teilnehmer.length) bits.push(t.teilnehmer.length === 1 ? T('1 Person') : tf('{*} Personen', t.teilnehmer.length));
    if (t.beschreibung) bits.push(T('Hinweise'));
    const nCom = t.teilnehmer.filter(p => p.kommentar).length; if (nCom) bits.push(nCom === 1 ? T('1 Kommentar') : tf('{*} Kommentare', nCom));
    if (wl.length) bits.push(T('Warteliste'));
    const tg = el('button', 'card-toggle'); tg.type = 'button'; tg.setAttribute('aria-expanded', String(open)); tg.setAttribute('aria-controls', det.id);
    tg.append(el('span', 'ct-l', open ? T('Weniger anzeigen') : T('Details anzeigen')), el('span', 'ct-s', open || !bits.length ? '' : bits.join(' · ')));
    const chev = icon('chev'); chev.setAttribute('class', 'i ct-i'); tg.append(chev);
    const toggle = () => { setCardOpen(t.id, !cardOpen(t)); render(); };
    tg.addEventListener('click', toggle);
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    c.append(tg, det);
    if (arch) return c;
    if (!ended && !conOver && (t.erklaererFehlt || (t.erklaerer && t.erklaerer.me))) c.append(rulesBox(t));
    const inAbo = (me || t.own) && calSubCovers(t); // Kalender-Abo läuft: Knöpfe entfallen
    if ((me || t.own) && calChanged(t) && !inAbo) {
      const cw = el('div', 'calwarn'); cw.append(el('span', null, T('📅 Zeit oder Raum geändert: Kalender aktualisieren')));
      const ub = el('button', null, T('Aktualisieren')); ub.type = 'button'; ub.addEventListener('click', () => openCal(t)); cw.append(ub);
      c.append(cw);
    }
    // Knopfzeile: auf jeder Karte gleich aufgebaut. Der Hauptknopf (Mitspielen, Warteliste) füllt die Breite, daneben stehen nur Symbole.
    // Ohne Hauptknopf (eigene Tische, geschlossen) tragen die Knöpfe ihren Text. Alles Seltenere liegt hinter „⋯“.
    const row = el('div', 'cact'), more = []; let main = null; const side = [];
    /** Knopf mit Symbol und Text; der Text ist neben einem Hauptknopf ausgeblendet (con.html, .cact) und bleibt als Name für Vorlesehilfen. */
    const act = (label, cls, fn, ic) => { const b = el('button', 'btn ' + cls); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.append(icon(ic), el('span', 'l', label)); b.addEventListener('click', fn); return b; };
    if ((me || t.own) && !conOver && !ended && !inAbo) more.push(btn(T('In den Kalender'),'btn-ghost btn-sm', () => openCal(t), 'cal'));
    if (me) {
      const seated = t.teilnehmer.filter(p => p.me);
      more.push(btn(T('Kommentar'),'btn-ghost btn-sm', () => openComment(t, me), 'edit'));
      const leave = p => async () => {
        if (await confirmDialog(seated.length > 1 ? tf('{*} von „{*}“ abmelden?', p.name, t.spiel) : tf('Von „{*}“ abmelden?', t.spiel), T('Der Platz wird wieder für andere frei.'), T('Abmelden'), true)) change('leaveTable', seated.length > 1 ? tf('{*} ist abgemeldet', p.name) : T('Du bist abgemeldet'), t.id, p.name);
      };
      // Mehrere eigene Personen am Tisch (z. B. Familie auf einem Handy): je Person abmelden, dann unter „⋯“
      if (seated.length === 1) side.push(act(T('Abmelden'), 'btn-ghost', leave(seated[0]), 'leave'));
      else seated.forEach(p => more.push(btn(tf('{*} abmelden', p.name), 'btn-ghost btn-sm', leave(p), 'leave')));
      // Weitere Person von diesem Gerät dazu (z. B. Partner oder Kind)
      if (!closed && !ended && !conOver && f > 0 && !signupLater()) more.push(btn(T('Weitere Person'),'btn-ghost btn-sm', () => {
        openJoin(t); prefillWho('joinname', ''); $('join-h').textContent = T('Weitere Person'); $('join-warn').hidden = true; $('join-save-txt').textContent = T('Mitspielen'); syncPinField('joinname', 'join-pin-f'); $('joinname').focus();
      }, 'plus'));
    } else if (waitPos) {
      main = btn(T('Warteliste verlassen'),'btn-ghost main', async () => {
        if (await confirmDialog(T('Warteliste verlassen?'), tf('Du rückst dann bei „{*}“ nicht mehr automatisch nach.', t.spiel), T('Verlassen'), true)) change('leaveWaitlist', T('Du stehst nicht mehr auf der Warteliste'), t.id);
      }, 'leave');
    } else if (!closed && !ended && !conOver && signupLater()) {
      main = el('div', 'signup-later main'); main.append(icon('clock'), tf('Anmeldung ab {*}', whenTxt(eventInfo.startMs)));
    } else if (!closed && !ended && f > 0 && !conOver) {
      main = btn(T('Mitspielen'),'btn-primary main', () => openJoin(t), 'plus');
    } else if (!closed && !ended && !conOver && wl.length < 20) {
      main = btn(T('Auf die Warteliste'),'btn-soft main', () => openJoin(t, true), 'clock');
    }
    // Tisch-Chat für Ersteller und Mitspieler; alle anderen können dem Ersteller schreiben (wenn er ein Handy eingetragen hat)
    if (me || t.own || (t.erklaerer && t.erklaerer.me)) { // auch, wer hier nur die Regeln erklärt
      if (modOn('chat') && mod('chat')) { // Modul „Tisch-Chat“ (geladen)
        const n = backend.chatUnreadOf(t.id), tot = backend.chatTotalOf(t.id), cb = act('Chat' /* i18n-ok */ + (tot ? ' (' + tot + ')' : ''), 'btn-ghost', () => modCall('chat', 'openChat', t), 'chat');
        if (n) { cb.append(el('span', 'chat-n', String(n))); cb.querySelector('.l').textContent = 'Chat'; // i18n-ok
          const l = tf(n === 1 ? 'Chat, {*} neue Nachricht' : 'Chat, {*} neue Nachrichten', n); cb.title = l; cb.setAttribute('aria-label', l); }
        side.unshift(cb);
      }
    } else if (t.hostId && !t.hostManual && !conOver && mod('spiele')) {
      // Briefumschlag statt Sprechblase: Das ist eine Nachricht an die eröffnende Person, nicht der Tisch-Chat. Admins und Orga haben daneben schon „Verwalten“, dort liegt sie unter „⋯“.
      const lab = tf('Nachricht an {*}', t.ersteller), go = () => modCall('spiele', 'openHostMsg', t);
      if (t.owner) more.push(btn(lab, 'btn-ghost btn-sm', go, 'mail')); else side.push(act(lab, 'btn-ghost', go, 'mail'));
    }
    if (me && isQuizName(t.spiel) && t.owner && !t.gruppen) more.push(btn(T('Gruppen auslosen'),'btn-ghost btn-sm', () => ownerGroups(t), 'seat'));
    if (t.owner) { // Mitspieler, Bearbeiten, Gruppen auslosen, Schließen, Löschen: alles in „Verwalten“
      if (me) more.push(btn(T('Verwalten'), 'btn-ghost btn-sm', () => openManage(t), 'cog')); else side.push(act(T('Verwalten'), 'btn-ghost', () => openManage(t), 'cog'));
    }
    if (!t.own) more.push(btn(T('Melden'), 'btn-ghost btn-sm', () => openReport('table', t.id, t.spiel), 'flag'));
    const sp = (t.own || t.owner) && !closed && !ended && !conOver ? modCall('spielpartner', 'cardHint', t) : null; // Modul „Spielpartner“: Suchende einladen
    if (sp) c.append(sp);
    if (main) row.append(main);
    row.append(...side);
    if (more.length) {
      const on = moreOpen.has(t.id), box = el('div', 'cact-more'); box.id = 'more-' + t.id; box.hidden = !on; box.append(...more);
      const mb = act(on ? T('Weniger') : T('Mehr'), 'btn-ghost dots', () => { on ? moreOpen.delete(t.id) : moreOpen.add(t.id); render(); document.querySelector('.card[data-id="' + CSS.escape(t.id) + '"] .dots')?.focus({preventScroll: true}); }, 'dots');
      mb.setAttribute('aria-expanded', String(on)); mb.setAttribute('aria-controls', box.id); row.append(mb); c.append(row, box); return c;
    }
    if (row.childElementCount) c.append(row);
    return c;
  }
  /** Beitrag melden bzw. Regeln ansehen (public/melden.js, erst beim Öffnen geladen). token: Schlüssel der Person, bei privaten Nachrichten nötig. */
  async function openReport(kind, targetId, quote, token){
    try { (await import('/melden.js')).openReport({ slug: SLUG, kind, targetId, quote, headers: backend.reportHeaders(token) }); }
    catch (_) { toast(T('Keine Verbindung zum Server. Bitte gleich noch einmal versuchen.')); }
  }
  $('open-rules').addEventListener('click', () => openReport('rules'));
  const moreOpen = new Set(); // Karten mit aufgeklapptem „Mehr“ (bleibt beim Neuzeichnen offen)

  /* ---------- Mittagessen-Abfrage (Orga schaltet sie ein; am letzten Con-Tag oben angepinnt) ---------- */
  const lunchTitle = t => tf('Mittagessen am {*}', DAYS[t.tag] || T('Sonntag'));
  const lunchTime = t => ((INFOS.essen || {})[t.datum] || {}).mittag || '';
  function lunchCard(t){
    const me = t.teilnehmer.find(p => p.me), done = t.status !== 'offen' || Date.now() >= Number(t.bisMs), full = free(t) === 0;
    const c = el('article', 'card lunch' + (me ? ' mine' : '')); c.dataset.id = t.id;
    // Schmale Zeile: Titel und Frist links, Knöpfe rechts; „Wer bleibt?“ klappt darunter auf
    const ic = el('span', 'lunch-ic'); ic.append(icon('meal'));
    const txt = el('div', 'lunch-t'), sub = el('p', 'lunch-s');
    const title = el('h3', 'game', me ? tf('Du isst am {*} mit', DAYS[t.tag] || T('Sonntag')) : lunchTitle(t));
    sub.append([lunchTime(t) ? tf('Essen: {*}', lunchTime(t)) : '', tf(done ? 'Ein- und Austragen ging bis {*}' : 'Ein- und Austragen geht bis {*}', whenTxt(t.bisMs)),
      tf(t.anzahl === 1 ? '{*} Person isst mit' : '{*} Personen essen mit', t.anzahl), full && !me && !done ? T('Liste voll') : ''].filter(Boolean).join(' · '));
    txt.append(title, sub);
    if (!me && !done) txt.append(el('p', 'lunch-q', T('Bleibst du zum Mittagessen? Kurz eintragen, damit die Küche planen kann.')));
    else if (done) txt.append(el('p', 'lunch-q', T('Änderungen bitte bei der Orga.')));
    c.append(ic, txt);
    let foot = [];
    if (t.teilnehmer.length) {
      const open = cardOpen(t), det = el('div', 'card-details'); det.id = 'det-' + t.id; det.hidden = !open;
      const ul = el('ul', 'lunch-names');
      [...t.teilnehmer.filter(p => p.me), ...t.teilnehmer.filter(p => !p.me)].forEach(p => {
        const li = el('li', p.me ? 'me' : '', p.me ? T('Du') : p.name); if (p.kommentar) li.append(noTr(el('small', null, ' · ' + p.kommentar))); ul.append(li);
      });
      det.append(ul);
      const tg = el('button', 'card-toggle'); tg.type = 'button'; tg.setAttribute('aria-expanded', String(open)); tg.setAttribute('aria-controls', det.id);
      tg.append(el('span', 'ct-l', open ? T('Weniger anzeigen') : T('Wer bleibt?')), el('span', 'ct-s'));
      const chev = icon('chev'); chev.setAttribute('class', 'i ct-i'); tg.append(chev);
      tg.addEventListener('click', () => { setCardOpen(t.id, !cardOpen(t)); render(); });
      foot = [tg, det];
    }
    const actions = el('div', 'actions');
    if (me) {
      actions.append(btn(T('Hinweis'), 'btn-ghost btn-sm', () => openComment(t, me), 'chat'));
      if (!done) actions.append(btn(T('Austragen'), 'btn-ghost btn-sm', async () => {
        if (await confirmDialog(T('Vom Mittagessen austragen?'), T('Du stehst dann nicht mehr auf der Liste.'), T('Austragen'), true)) change('leaveTable', T('Du bist ausgetragen'), t.id);
      }, 'leave'));
    } else if (!done && signupLater()) {
      const s = el('div', 'signup-later'); s.append(icon('clock'), tf('Eintragen ab {*}', whenTxt(eventInfo.startMs))); actions.append(s);
    } else if (!done && !full) actions.append(btn(T('Ich bleibe zum Essen'), 'btn-primary grow', () => openJoin(t), 'plus'));
    if (t.owner) actions.append(btn(T('Liste verwalten'), 'btn-soft btn-sm', () => openPeople(t), 'seat'));
    if (actions.childElementCount) c.append(actions);
    c.append(...foot);
    return c;
  }

  let lastSignupLater = null, lastPhase = '';
  /** Welche Partien gerade laufen oder vorbei sind: Ändert sich das, wird neu gezeichnet (Karte wird zur Zeile und umgekehrt). */
  const phaseKey = () => tables.map(t => isOver(t) ? 'x' : t.startMs <= Date.now() ? 'l' : '-').join('');
  function tick(){
    const sl = signupLater(); if (lastSignupLater !== null && sl !== lastSignupLater && loaded && !anyOpen()) render(); lastSignupLater = sl;
    const ph = phaseKey(); if (loaded && !archiveMode && ph !== lastPhase && !anyOpen()) { if (lastPhase.length === ph.length) render(); lastPhase = ph; }
    // Kurz vor Anmeldestart sekundengenau umschalten (tick läuft nur alle 30 s).
    const left = sl ? Number(eventInfo.startMs) - Date.now() : -1; if (left > 0 && left < 35000) setTimeout(tick, left + 300);
    document.querySelectorAll('.group-h .rel').forEach(n => { const r = rel(n.dataset.ms, n.dataset.end); n.textContent = r.txt; n.className = 'rel '+r.cls; });
    if (eventInfo && !conOver && Date.now() >= overAt(eventInfo)) applyEventInfo(eventInfo); else renderNextUp();
    checkReminders();
  }

  /* ---------- Data ---------- */
  async function refresh(manual, given, givenLunch){
    const rb = $('refresh'); if (!rb) return; // Seite ist schon durch einen Hinweis ersetzt („gibt es nicht“, „vorbei“)
    rb.classList.add('loading');
    try {
      let data, lun;
      if (Array.isArray(given)) { data = given; lun = givenLunch || null; }
      else { const b = await call('getBoard', auth()); data = b.tables; lun = b.mittag || null; applyInfos(b.infos, b.seenAt); offlineSaved(b.infos); }
      if (gateShown) await liftGate(); // inzwischen angemeldet
      const json = JSON.stringify([data, lun, backend.mealPolls()]);
      const first = !gotServer; loaded = true; gotServer = true;
      document.body.classList.remove('pending'); // Zugang bestätigt
      saveCache(data); checkPromotions(data); checkExplainers(data); checkMoves(data);
      setTimeout(() => { checkReminders(); checkCalChanges(); checkCalSubs(); }, 0);
      $('status').classList.remove('stale');
      if (first && !userPickedDay && !todayKey) { const k = dayKeys.find(k => data.some(t => t.tag === k)); if (k) active = k; }
      if (json !== lastJson || first) { if (!first) planBoardChanged(); lastJson = json; tables = data; lunch = lun; updateGameList(); roomsBoardChanged(); if (!anyOpen()) render(); else { pendingRender = true; if ($('groupmodal').open) renderGroups(); } }
      if (archiveMode && !archiveLoading) loadArchive();
      if (paramsDone) syncAddress(); // erst nach Übernahme der neuen Daten
      syncOffBar(null); syncPins(); syncPush(); loadFavs().then(ch => { if (ch && !anyOpen()) render(); });
      $('status').classList.remove('err');
      $('status-txt').textContent = tf('Aktualisiert {*}', fmtClock(Date.now()));
      loadModules(); // Zugang bestätigt: eingeschaltete Module nachladen
      modCall('spiele', 'onBoard');
      modCall('spielpartner', 'onBoard');
      if (manual) toast(T('Auf dem neuesten Stand'));
    } catch (e) {
      if (gateShown || (e && e.data && e.data.closed)) return; // Zugangsseite statt Fehlermeldung
      if (e && e.status === 404 && !adminKey && /[?&]admin=/.test(location.search)) return; // Orga-Link zu einem Entwurf: wird gleich angemeldet
      if (!$('status')) return; // Seite ist durch einen Hinweis ersetzt („gibt es nicht“, „vorbei“) – nichts mehr anzuzeigen
      // Keine Verbindung bei geschlossener Pinnwand: Zwischenspeicher nur, wenn dieses Gerät eine Anmeldung oder Orga-Zugang hat
      if (document.body.classList.contains('pending')) {
        if (backend.myPeople().length || adminKey) loadCache(); else clearCache();
        document.body.classList.remove('pending');
      }
      if (!gotServer && backend.myPeople().length) offlineInfos();
      syncOffBar(e);
      $('status').classList.add('err'); $('status-txt').textContent = cachedAt && !gotServer ? tf('Offline · Stand {*} Uhr', fmtClock(cachedAt)) : T('Aktualisierung fehlgeschlagen');
      if (manual || !loaded) toast(e.data && (e.data.busy || e.data.limit) ? T(e.message) : tf('Keine Verbindung: {*}', T(e.message)), true);
      if (!loaded) { loaded = true; render(); }
    } finally { rb.classList.remove('loading'); }
  }
  let pendingRender = false, gotServer = false, cachedAt = 0, lastInboxJson = '';
  const fmtClock = ms => new Date(ms).toLocaleTimeString((window.CV?.locale || 'de-DE'), {timeZone:conZone, hour:'2-digit', minute:'2-digit'});

  /* ---------- Sofort-Anzeige: letzter Stand aus dem Browser ---------- */
  const cacheWho = () => token + (adminKey ? '|orga' : '');
  function saveCache(data){ try { localStorage.setItem(KEY_CACHE, JSON.stringify({who: cacheWho(), at: Date.now(), data})); } catch (_) {} }
  function clearCache(){ try { localStorage.removeItem(KEY_CACHE); } catch (_) {} }
  function loadCache(){
    try {
      const c = JSON.parse(localStorage.getItem(KEY_CACHE) || 'null');
      if (!c || c.who !== cacheWho() || Date.now() - c.at > 12*3600000 || !Array.isArray(c.data)) return;
      tables = c.data.filter(t => (t.endMs || t.startMs + 120*60000) > Date.now()); loaded = true; cachedAt = c.at;
      if (!userPickedDay && !todayKey) { const k = dayKeys.find(k => tables.some(t => t.tag === k)); if (k) active = k; }
      $('status').classList.add('stale'); $('status-txt').textContent = tf('Stand {*} Uhr · wird aktualisiert …', fmtClock(c.at));
      updateGameList();
    } catch (_) {}
  }

  /* ---------- Warteliste: Nachrücken melden ---------- */
  function checkPromotions(data){
    let prev = []; try { prev = JSON.parse(ls.get(KEY_WAIT) || '[]'); } catch (_) {}
    prev.forEach(id => { const t = data.find(x => x.id === id); if (t && t.teilnehmer.some(p => p.me)) toast(tf('🎉 Du bist bei „{*}“ ({*} {*}) nachgerückt!', t.spiel, SHORT[t.tag], t.uhrzeit), false, 7000); });
    ls.set(KEY_WAIT, JSON.stringify(data.filter(t => (t.warteliste || []).some(p => p.me)).map(t => t.id)));
  }
  /** Regelerklärer gefunden: Hinweis in der offenen Pinnwand für alle am Tisch (die Push-Nachricht bekommt nur, wer sie eingeschaltet hat). */
  function checkExplainers(data){
    const mine = t => t.own || t.teilnehmer.some(p => p.me);
    readJson(KEY_NEED, []).forEach(id => { const t = data.find(x => x.id === id);
      if (t && t.erklaert && mine(t) && !(t.erklaerer ? t.erklaerer.me : t.own)) toast(tf('📖 Für „{*}“ ({*} {*}) ist ein Regelerklärer gefunden: {*}', t.spiel, SHORT[t.tag], t.uhrzeit, t.erklaerer ? t.erklaerer.name : t.ersteller), false, 7000); });
    ls.set(KEY_NEED, JSON.stringify(data.filter(t => t.erklaererFehlt && mine(t)).map(t => t.id)));
  }
  /* ---------- Eigene Tische verlegt oder gelöscht ---------- */
  const touched = new Map(); // Tisch → wann dieses Gerät ihn zuletzt selbst geändert hat (dann kein Hinweis)
  /** Vergleicht mit dem letzten Stand auf diesem Gerät: Partie weg oder Zeit/Ort anders → Hinweis oben in der Liste, bis er weggetippt wird oder die Partie vorbei wäre.
   *  Klappt auch, wenn die Pinnwand dazwischen zu war (Push siehe changePush auf dem Server). */
  function checkMoves(data){
    const now = Date.now(), at = t => T(SHORT[t.tag] + ' ' + t.uhrzeit) + (whereOf(t) ? ' · ' + whereOf(t) : ''), key = t => [t.startMs, t.raum, t.tisch || ''].join('|'),
      idOf = (list, n) => { const x = n && (list || []).find(y => y.name === n); return x && x.id || n || ''; }, ids2 = t => [t.startMs, idOf(ROOM_LIST, t.raum), idOf(SPOTS, t.tisch)].join('|'); // Raum oder Tisch nur umbenannt: kein Umzug
    const news = readJson(KEY_NEWS, []).filter(n => n.end > now), add = n => { const i = news.findIndex(x => x.id === n.id); if (i >= 0) news.splice(i, 1); news.unshift(n); if (scrollY > 160 || anyOpen()) toast(newsText(n), false, 8000); };
    // Nur vergleichen, solange dieselben Personen auf diesem Gerät angemeldet sind: Abmelden ist keine Absage
    const ids = backend.myPeople().map(p => p.id), old = readJson(KEY_MINE, {}), same = Array.isArray(old.who) && old.who.every(id => ids.includes(id));
    if (Array.isArray(old.who) && !same) news.length = 0;
    (same ? old.list || [] : []).forEach(m => {
      if (m.end <= now || now - (touched.get(m.id) || 0) < 15000) return;
      const t = data.find(x => x.id === m.id);
      if (!t) add({ id: m.id, gone: true, game: m.game, at: m.at, end: m.end });
      else if (!concernsMe(t)) add({ id: m.id, out: true, game: t.spiel, at: at(t), end: endOf(t) });
      else if (key(t) !== m.key && !(m.ids && m.ids === ids2(t))) add({ id: m.id, game: t.spiel, at: at(t), end: endOf(t) });
      else if (!m.need && t.erklaererFehlt) toast(tf('📖 Für „{*}“ ({*} {*}) wird wieder jemand gesucht, der die Regeln erklärt.', t.spiel, SHORT[t.tag], t.uhrzeit), false, 7000);
    });
    ls.set(KEY_NEWS, JSON.stringify(news.slice(0, 5)));
    ls.set(KEY_MINE, JSON.stringify({ who: ids, list: data.filter(concernsMe).map(t => ({ id: t.id, game: t.spiel, at: at(t), key: key(t), ids: ids2(t), end: endOf(t), need: !!t.erklaererFehlt })) }));
  }
  const concernsMe = t => t.own || t.teilnehmer.some(p => p.me) || (t.warteliste || []).some(p => p.me) || !!(t.erklaerer && t.erklaerer.me);
  const newsText = n => n.out ? tf('Bei „{*}“ ({*}) bist du nicht mehr eingetragen.', n.game, n.at) : n.gone ? tf('„{*}“ ({*}) findet nicht statt. Der Tisch wurde gelöscht.', n.game, n.at) : tf('„{*}“ wurde verlegt. Jetzt: {*}.', n.game, n.at);
  function tableNews(){
    return readJson(KEY_NEWS, []).filter(n => n.end > Date.now()).map(n => {
      const row = el('div', 'tnews' + (n.gone || n.out ? ' gone' : '')); row.setAttribute('role', 'status');
      const ok = btn(T('Verstanden'), 'btn-ghost btn-sm', () => { ls.set(KEY_NEWS, JSON.stringify(readJson(KEY_NEWS, []).filter(x => x.id !== n.id))); row.remove(); });
      row.append(icon(n.gone ? 'trash' : n.out ? 'leave' : 'clock'), el('span', null, newsText(n)), ok); return noTr(row);
    });
  }
  document.querySelectorAll('dialog').forEach(d => d.addEventListener('close', () => { if (pendingRender && !anyOpen()) { pendingRender = false; render(); } }));

  // Schreiben + neue Liste in einem Server-Aufruf. Liefert {result, tables}; die Liste übernimmt danach applyList().
  const write = (fn, ...args) => { if (typeof args[0] === 'string') touched.set(args[0], Date.now()); if (!navigator.onLine) return Promise.reject(new Error(T('Offline. Ändern geht erst wieder mit Verbindung.'))); return call('writeAndList', fn, args, auth()); };
  const applyList = r => refresh(false, r && r.tables, r && r.mittag);
  // Sofort-Anzeige: Änderung erst lokal zeigen, dann speichern; bei Fehler zurück auf den Server-Stand.
  function optimistic(id, mutate){
    const t = findT(id); if (!t) return;
    const copy = JSON.parse(JSON.stringify(t)); mutate(copy);
    if (t === lunch) lunch = copy; else tables = tables.map(x => x.id === id ? copy : x);
    lastJson = ''; if (!anyOpen()) render(); else pendingRender = true;
  }
  async function change(fn, okMsg, ...args){
    if (busy) return; setBusy(true);
    const id = args[0];
    if (fn === 'leaveTable') optimistic(id, t => { const who = args[1]; t.teilnehmer = t.teilnehmer.filter(p => !p.me || (who && nameKey(p.name) !== nameKey(who))); t.anzahl = t.teilnehmer.length; });
    if (fn === 'leaveWaitlist') optimistic(id, t => { t.warteliste = (t.warteliste || []).filter(p => !p.me); });
    try { await applyList(await write(fn, ...args, auth())); toast(okMsg); }
    catch (e) { toast(T(e.message), true); lastJson = ''; refresh(); }
    finally { setBusy(false); }
  }

  /* ---------- Formulare ---------- */
  // Tag
  function buildTagSeg(){
    const cur = document.querySelector('input[name=tag]:checked'), keep = cur ? cur.value : '';
    $('tag-seg').replaceChildren(); $('tag-seg').style.gridTemplateColumns = 'repeat(' + Math.min(dayKeys.length, 7) + ',minmax(0,1fr))'; // i18n-ok: CSS
    // Lange Con: Wochen untereinander wie im Kalender, Wochentag über dem Datum
    const face = k => { const s = el('span'); if (longCon()) s.append(el('b', null, SHORT[wdOf(k)]), el('small', null, dm(k))); else s.textContent = SHORT[k]; return s; };
    dayKeys.forEach(k => { const l = el('label'); const i = el('input'); i.type = 'radio'; i.name = 'tag'; i.value = k; l.append(i, face(k)); l.title = DAYS[k]; $('tag-seg').append(l); });
    // Tage haben sich geändert (z. B. erst nach dem Laden bekannt): gewählten Tag behalten, wenn es ihn noch gibt, sonst einen gültigen wählen
    if (keep) setRadio('tag', dayKeys.includes(keep) ? keep : dayKeys.includes(active) ? active : dayKeys[0]);
    const bis = $('bis-tag'), keepBis = bis.value;
    bis.replaceChildren(...dayKeys.map(k => { const o = el('option', null, DAYS[k]); o.value = k; return o; }));
    bis.value = dayKeys.includes(keepBis) ? keepBis : dayKeys[dayKeys.length - 1];
  }
  /** Dauerspiel: „Läuft bis“ statt Spieldauer. Anbieten nur der Orga – oder allen, wenn die Orga das freigibt (bestehende Dauerspiele bleiben bearbeitbar). */
  function syncMulti(){
    const own = editing && tables.find(x => x.id === editing), may = !!adminKey || !!FIELDS.multiDayAll || !!(own && own.dauer);
    if (!may) $('multi').checked = false;
    $('multi-f').hidden = !may;
    const on = $('multi').checked;
    $('multi-until').hidden = !on; $('dauer-f').hidden = on || !FIELDS.duration;
  }
  function setDays(days){
    if (!Array.isArray(days) || !days.length) return;
    const same = JSON.stringify(days) === JSON.stringify(CON_DAYS);
    CON_DAYS = days; dayKeys = days.map(d => d.key); todayKey = todayOf();
    try { localStorage.setItem(KEY_DAYS, JSON.stringify(days)); } catch (_) {}
    if (same) return;
    if (!dayKeys.includes(active)) active = todayKey || dayKeys[0];
    buildTagSeg();
  }
  buildTagSeg();
  // Räume
  function renderRoomRadios(){
    const keep = roomValue(); $('rooms').replaceChildren(); $('rooms').hidden = !ROOMS.length; $('raum-txt').hidden = !!ROOMS.length;
    ROOMS.forEach(([v,label]) => { const l = el('label'); const i = el('input'); i.type = 'radio'; i.name = 'raum'; i.value = v; l.append(i, noTr(el('span', null, label))); $('rooms').append(l); });
    if (keep) setRoom(keep);
  }
  /** Raum im Fenster „Tisch eröffnen“: aus der Liste der Orga, ohne Liste frei eingetippt */
  function roomValue(){ return document.querySelector('input[name=raum]') ? radio('raum') || '' : $('raum-txt').value.trim(); } // i18n-ok: CSS
  function setRoom(v){ $('raum-txt').value = v || ''; if (ROOMS.length) ensureRoom(v); setRadio('raum', v || ''); }
  function setRooms(list){
    if (!Array.isArray(list) || JSON.stringify(list) === JSON.stringify(ROOM_LIST)) return;
    ROOM_LIST = list; ROOMS = roomPairs(list); ls.set(KEY_ROOMS, JSON.stringify(list));
    renderRoomRadios(); if (loaded) render();
  }
  renderRoomRadios();
  // Schnellauswahl 08:00–24:00, in zwei horizontal scrollbaren Zeilen.
  function syncQuick(){
    $('quick-times').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === $('uhrzeit').value))); // Beschriftung kann 12-Stunden-Format sein
  }
  QUICK.forEach(t => {
    const b = el('button', null, t); b.type = 'button'; b.dataset.t = t; b.setAttribute('aria-pressed','false');
    b.addEventListener('click', () => { $('uhrzeit').value = t; syncQuick(); });
    $('quick-times').append(b);
  });
  $('uhrzeit').addEventListener('input', syncQuick);
  $('uhrzeit').addEventListener('change', () => { try { $('uhrzeit').value = normalizedTime($('uhrzeit').value); syncQuick(); centerSelectedQuick(); } catch (_) {} });
  function centerSelectedQuick(){
    // Zeit zwischen den vollen Stunden (21:30): zur Stunde davor blättern
    const q = $('quick-times'), v = $('uhrzeit').value, selected = q.querySelector('[aria-pressed=true]') || [...q.children].filter(b => b.dataset.t <= v).pop();
    if (!selected) return;
    q.scrollLeft = Math.max(0, selected.offsetLeft - q.offsetLeft - (q.clientWidth - selected.offsetWidth) / 2);
  }
  // Akzeptiert auch 1430, 930, 14, 14.30, 14,30, 14h30, „14 Uhr“ (iPhone-Zifferntastatur hat keinen Doppelpunkt).
  function normalizedTime(value) {
    const v = String(value || '').trim().replace(/\s*uhr$/i, '').replace(/\s+/g, '').replace(/[.,hH]/, ':');
    let m = v.match(/^(\d{1,2}):(\d{2})$/);
    const d = !m && v.match(/^\d{1,4}$/);
    if (d) m = v.length <= 2 ? [v, v, '00'] : [v, v.slice(0, -2), v.slice(-2)];
    if (!m) throw new Error(T('Bitte eine Uhrzeit wie 14:30 oder 1430 eingeben.'));
    const h = Number(m[1]), min = Number(m[2]);
    if (h > 24 || min > 59 || (h === 24 && min !== 0)) throw new Error(T('Ungültige Uhrzeit. 24:00 ist erlaubt, 24:01 nicht.'));
    return String(h).padStart(2,'0') + ':' + String(min).padStart(2,'0');
  }
  syncQuick();
  // Stepper
  let maxSp = 4;
  // Kneipenquiz und eigene Spiele aus der Schnellauswahl dieser Con: bis 100 Plätze
  const BUILTIN_PICKS = ['quiz', 'botc', 'filler', 'werwolf'];
  const isCustomPick = g => { // PRESETS steht weiter unten – erst zur Laufzeit lesen
    const k = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    try { return !!k(g) && PRESETS.some(p => !BUILTIN_PICKS.includes(p.key) && k(p.title) === k(g)); } catch { return false; }
  };
  const maxLimit = () => isQuizName($('spiel').value) || isCustomPick($('spiel').value) ? MAX_QUIZ : MAX_NORMAL;
  const setMax = v => {
    const lim = maxLimit(); maxSp = Math.min(lim, Math.max(1, Math.round(Number(v)) || 1));
    $('maxSpieler').value = maxSp; $('maxSpieler').max = lim;
    $('max-minus').disabled = maxSp <= 1; $('max-plus').disabled = maxSp >= lim;
    // ganze Sätze je Fall, damit die Übersetzung greift
    $('max-help').textContent = lim !== MAX_QUIZ ? tf('Höchstens {*} Plätze. Für mehr bitte „Kneipenquiz“ wählen.', lim)
      : isQuizName($('spiel').value) ? tf('Höchstens {*} Plätze beim Kneipenquiz.', lim) : tf('Höchstens {*} Plätze.', lim);
  };
  $('max-minus').addEventListener('click', () => setMax(maxSp - 1)); $('max-plus').addEventListener('click', () => setMax(maxSp + 1));
  $('maxSpieler').addEventListener('change', () => setMax($('maxSpieler').value));
  /* Schnellauswahl (je Con in der Verwaltung: Kneipenquiz, Clocktower, Fillergames, Werwölfe und eigene Titel mit Standardwerten) */
  let PRESETS = [{ key: 'quiz', title: 'Kneipenquiz', label: 'Quiz', icon: '🍻' }, { key: 'botc', title: BOTC, label: 'BotC', icon: '🩸' }]; // i18n-ok: Namen/Datenwerte
  const pk = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const presetOn = p => p.key === 'quiz' ? isQuizName($('spiel').value) : p.key === 'botc' ? isBotcName($('spiel').value) : pk($('spiel').value) === pk(p.title);
  function renderPresets(list){
    if (Array.isArray(list)) PRESETS = list;
    const box = $('presets'); box.replaceChildren(T('Schnellauswahl: '));
    for (const p of PRESETS) { const own = !BUILTIN_PICKS.includes(p.key), b = el('button', 'preset', p.icon + ' ' + (own ? p.title : T(p.label || p.title))); b.type = 'button'; noTr(b); // eigene Schnellauswahl der Orga: Titel bleibt wie eingegeben
       b.dataset.key = p.key; if (p.label) b.title = p.title; b.setAttribute('aria-pressed', String(presetOn(p))); box.append(b); }
    box.hidden = !PRESETS.length;
  }
  let presetDesc = '', presetDur = 0;
  function applyPreset(p){
    // vorher automatisch eingesetzte, unveränderte Beschreibung wieder entfernen
    if (presetDesc && $('beschreibung').value === presetDesc && !p.description) { $('beschreibung').value = ''; presetDesc = ''; }
    // ebenso die Dauer eines vorher gewählten Spiels (z. B. 1 Std. bei Werwölfen) – sonst bliebe sie beim Kneipenquiz stehen
    if (presetDur && !p.durationMin && Number($('dauer').value) === presetDur) { $('dauer').value = '120'; syncDauer(); }
    presetDur = p.durationMin || 0;
    if (p.key === 'quiz') {
      $('spiel').value = 'Kneipenquiz'; /* i18n-ok: Datenwert */ if (maxSp <= MAX_NORMAL) maxSp = MAX_QUIZ;
      if (!editing) { $('mitspielen').checked = false; $('creator-comment').hidden = true; }
    } else if (p.key === 'botc') {
      $('spiel').value = BOTC; if (maxSp < 5 || maxSp > 15) maxSp = 15; // 5–15 Spielende (+ Erzähler/in)
    } else {
      // eigene Titel, Fillergames und Werwölfe: Standardwerte übernehmen (Beschreibung nur, wenn noch nichts Eigenes drinsteht)
      $('spiel').value = p.title;
      if (p.maxPlayers) maxSp = p.maxPlayers;
      if (p.durationMin && !$('dauer-f').hidden) { $('dauer').value = String(p.durationMin); syncDauer(); }
      const d = $('beschreibung');
      if (!$('beschreibung-f').hidden && (!d.value.trim() || d.value === presetDesc)) { d.value = BUILTIN_PICKS.includes(p.key) ? T(p.description || '') : p.description || ''; presetDesc = d.value; growDesc(); }
      if (!editing && typeof p.hostPlays === 'boolean') { $('mitspielen').checked = p.hostPlays; $('creator-comment').hidden = !p.hostPlays; }
    }
    syncQuiz();
  }
  function syncQuiz(){
    const q = isQuizName($('spiel').value);
    $('presets').querySelectorAll('.preset').forEach(b => { const p = PRESETS.find(x => x.key === b.dataset.key); b.setAttribute('aria-pressed', String(!!p && presetOn(p))); });
    $('quiz-info').hidden = !q; $('mitleitung-f').hidden = !hasMitleitung($('spiel').value); setMax(maxSp);
  }
  $('spiel').addEventListener('input', syncQuiz);
  $('presets').addEventListener('click', e => { const b = e.target.closest('.preset'); const p = b && PRESETS.find(x => x.key === b.dataset.key); if (p) applyPreset(p); });
  $('mitspielen').addEventListener('change', () => $('creator-comment').hidden = !$('mitspielen').checked);

  const radio = name => (document.querySelector(`input[name=${name}]:checked`) || {}).value;
  const setRadio = (name, v) => document.querySelectorAll(`input[name=${name}]`).forEach(i => i.checked = i.value === v);

  // Zeitkonflikt beim Eröffnen/Bearbeiten (nur Hinweis, blockiert nicht).
  const toMin = hhmm => { const [h, m] = String(hhmm).split(':').map(Number); return h*60 + m; };
  function syncClash(){
    let txt = '';
    try {
      const own = editing && tables.find(x => x.id === editing);
      const playing = editing ? !!(own && own.teilnehmer.some(p => p.me)) : $('mitspielen').checked;
      const tag = radio('tag'), day = CON_DAYS.find(d => d.key === tag), time = normalizedTime($('uhrzeit').value);
      if (tag && day && day.date && time && !$('multi').checked) {
        const s = conMs(day.date, time), c = clashesAt(s, s + (Number($('dauer').value) || 120) * 60000, editing);
        if (!playing) c.hard = [];
        txt = clashText(c);
      }
    } catch (_) {}
    txt = [copyNote, txt].filter(Boolean).join('\n');
    $('modal-warn').textContent = txt; $('modal-warn').hidden = !txt;
  }
  $('tag-seg').addEventListener('change', syncClash);
  $('multi').addEventListener('change', () => { syncMulti(); syncClash(); });
  $('uhrzeit').addEventListener('input', syncClash);
  $('dauer').addEventListener('input', syncClash);
  $('quick-times').addEventListener('click', syncClash);
  $('mitspielen').addEventListener('change', syncClash);

  function syncDauer(){ $('dauer-val').textContent = tf('ca. {*}', durTxt($('dauer').value)); }
  $('dauer').addEventListener('input', syncDauer);
  // „Hinweise zur Partie“ wächst mit dem Text (bis zur halben Bildschirmhöhe, danach scrollt das Feld)
  const growDesc = () => { const d = $('beschreibung'); d.style.height = 'auto'; d.style.height = Math.min(d.scrollHeight + 2, Math.round(innerHeight * 0.5)) + 'px'; };
  $('beschreibung').addEventListener('input', growDesc);
  // Vor Con-Beginn: Tische ansehen/eröffnen ja, anmelden nein (Orga ausgenommen).
  const signupLater = () => !adminKey && !!eventInfo && eventInfo.nurCon !== false && Number(eventInfo.startMs) > Date.now();
  const whenTxt = ms => { const p = conParts(ms); return T(SHORT[WD_KEY[p.weekday]] + ' ' + p.day + '.' + p.month + '., ' + p.hour + ':' + p.minute + ' Uhr'); };
  /** Vorschlag für die Startzeit: 14:00, am laufenden Tag ab dem Nachmittag die nächste halbe Stunde (nie eine Zeit, die schon vorbei ist). */
  function startSuggestion(day){
    if (day !== todayOf()) return '14:00';
    const p = conParts(Date.now()), next = Math.max(14 * 60, Math.ceil((+p.hour * 60 + +p.minute + 1) / 30) * 30);
    return next >= 24 * 60 ? '24:00' : String(Math.floor(next / 60)).padStart(2, '0') + ':' + String(next % 60).padStart(2, '0');
  }
  /** Vorgabe für „läuft bis“ am letzten Tag: nie nach dem Ende der Con. */
  const lastClock = t => { const e = eventInfo && eventInfo.endTime; return e && /^\d{2}:\d{2}$/.test(e) && e < t ? e : t; };
  function openNew(fromCopy){
    if (!loaded) { toast(T('Die Pinnwand lädt noch. Einen Moment, dann geht es.'), true); return; } // sonst stimmen Tage und Räume noch nicht
    if (needLogin()) return;
    if (!adminKey && eventInfo && Number(eventInfo.tablesFromMs) > Date.now()) { toast(tf('Tische können ab {*} eröffnet werden.', whenTxt(eventInfo.tablesFromMs)), true, 6000); return; }
    if (conOver) { toast(T('Die Con ist vorbei. Neue Tische gibt es beim nächsten Mal.'), true); return; }
    editing = null; copyFrom = null; copyNote = ''; $('editform').reset();
    setRadio('tag', active); setRoom(ROOMS.length === 1 ? ROOMS[0][0] : ''); $('uhrzeit').value = startSuggestion(active); syncQuick(); maxSp = 4; syncQuiz();
    $('dauer').value = 120; syncDauer();
    $('multi').checked = false; $('bis-tag').value = dayKeys[dayKeys.length - 1]; $('bis-uhrzeit').value = lastClock('18:00'); syncMulti(); fillSpots('');
    applyNameMode(); prefillWho('ersteller', defaultName()); $('creator-fields').hidden = false; $('erstellerpin').value = ''; $('erstellernick').value = ''; syncPinField('ersteller', 'ersteller-pin-f'); $('creator-comment').hidden = false;
    $('modal-title').textContent = T('Spieltisch eröffnen'); $('save').textContent = T('Tisch eröffnen'); errAt('modal-error', null, '');
    if (fromCopy !== true) restoreDraft();
    syncClash(); showTableModal(); growDesc(); centerSelectedQuick(); $('spiel').focus({preventScroll:true});
  }
  // Neuer Tisch mit den Mitspielern eines bestehenden Tisches (z. B. „noch eine Runde, anderes Spiel“)
  let copyFrom = null, copyNote = '';
  function openCopy(t){
    openNew(true); if (!$('modal').open) return;
    copyFrom = t.id;
    // Direkt im Anschluss, nie in der Vergangenheit: Endet die Partie nach Mitternacht, ist es der nächste Tag; ein Dauerspiel läuft nebenher
    const from = t.dauer ? Date.now() : Math.max(endOf(t), Date.now()), end = conParts(from), mins = +end.hour * 60 + +end.minute, next = Math.ceil(mins / 30) * 30;
    const day = CON_DAYS.find(d => d.date === localDate(new Date(from)));
    const clock = next >= 24 * 60 ? '24:00' : String(Math.floor(next / 60)).padStart(2, '0') + ':' + String(next % 60).padStart(2, '0');
    setRadio('tag', day ? day.key : t.tag); $('uhrzeit').value = clock; syncQuick(); setRoom(t.raum); fillSpots(t.tisch || ''); // gleicher Tisch, wenn er frei ist
    maxSp = Math.max(t.maxSpieler, t.anzahl); syncQuiz();
    if (t.own) { prefillWho('ersteller', t.ersteller); syncPinField('ersteller', 'ersteller-pin-f'); }
    $('mitspielen').checked = t.teilnehmer.some(p => nameKey(p.name) === nameKey($('ersteller').value));
    $('modal-title').textContent = T('Neuer Tisch mit diesen Mitspielern');
    copyNote = tf('Übernommen werden {*} (vom Tisch „{*}“). Sie sehen den neuen Tisch auf ihrem Handy und können sich selbst wieder abmelden.', t.teilnehmer.map(p => p.name).join(', '), t.spiel);
    syncClash();
  }
  function openEdit(t){
    copyFrom = null; copyNote = '';
    editing = t.id; $('editform').reset();
    $('spiel').value = t.spiel; setRadio('tag', t.tag); $('uhrzeit').value = String(t.uhrzeit).slice(0,5); syncQuick(); setRoom(t.raum); maxSp = t.maxSpieler; syncQuiz();
    $('dauer').value = t.dauer ? 120 : Number(t.dauerMin) || 120; syncDauer();
    $('multi').checked = !!t.dauer; if (t.dauer) { $('bis-tag').value = t.bisTag; $('bis-uhrzeit').value = t.bisUhrzeit; } syncMulti();
    fillSpots(t.tisch || ''); $('level').value = t.level || ''; $('explains').checked = !!t.erklaertSelbst; $('needs').checked = !!t.erklaererNoetig; $('beschreibung').value = t.beschreibung || ''; EXTRAS.forEach(k => { $(k).value = t[k] || ''; }); $('mitleitung').value = t.mitleitung || ''; $('ersteller').value = t.ersteller; $('creator-fields').hidden = true;
    $('modal-title').textContent = T('Spieltisch bearbeiten'); $('save').textContent = T('Änderungen speichern'); errAt('modal-error', null, '');
    syncClash(); showTableModal(); growDesc(); centerSelectedQuick();
  }
  // Entwurf eines neuen Tisches: bleibt in diesem Tab erhalten (Schließen, Browser-Zurück, Neuladen), bis der Tisch eröffnet ist.
  const KEY_DRAFT = KP + 'tableDraft', DRAFT_FIELDS = ['spiel', 'beschreibung', 'kommentar', ...EXTRAS];
  function saveDraft(){
    if (editing || copyFrom) return;
    const d = {}; DRAFT_FIELDS.forEach(k => { const v = $(k).value; if (v && v.trim()) d[k] = v; });
    try { Object.keys(d).length ? sessionStorage.setItem(KEY_DRAFT, JSON.stringify({ at: Date.now(), d })) : sessionStorage.removeItem(KEY_DRAFT); } catch (_) {}
  }
  function restoreDraft(){
    let x = null; try { x = JSON.parse(sessionStorage.getItem(KEY_DRAFT) || 'null'); } catch (_) {}
    if (!x || !x.d || Date.now() - Number(x.at) > 12 * 3600e3) return;
    DRAFT_FIELDS.forEach(k => { if (typeof x.d[k] === 'string') $(k).value = x.d[k]; });
  }
  const dropDraft = () => { try { sessionStorage.removeItem(KEY_DRAFT); } catch (_) {} };
  $('editform').addEventListener('input', saveDraft);
  // Browser-Zurück (auch die Zurück-Taste am Handy) schließt das Formular, statt die Pinnwand zu verlassen.
  // Ein eigener Verlaufseintrag je geöffnetem Formular; schließt es anders (✕, Esc, Speichern), wird er wieder entfernt.
  function showTableModal(){
    $('modal').showModal();
    try { if (!(history.state && history.state.cvDlg)) history.pushState({ cvDlg: 'modal' }, ''); } catch (_) {}
  }
  addEventListener('popstate', () => { if ($('modal').open) $('modal').close(); });
  $('modal').addEventListener('close', () => {
    saveDraft();
    if (history.state && history.state.cvDlg) try { history.back(); } catch (_) {}
  });
  // Entweder erklärt die eröffnende Person selbst oder es wird jemand gesucht
  $('explains').addEventListener('change', e => { if (e.target.checked) $('needs').checked = false; });
  $('needs').addEventListener('change', e => { if (e.target.checked) $('explains').checked = false; });
  let joinWait = false, joinExplain = false;
  function setJoinMode(wait, t){
    joinExplain = false; $('joincomment').closest('.f').hidden = false;
    joinWait = wait; const m = !!(t && t.mittag);
    $('join-h').textContent = m ? T('Zum Mittagessen eintragen') : wait ? T('Auf die Warteliste') : T('Mitspielen');
    $('join-save-txt').textContent = m ? T('Eintragen') : wait ? T('Auf die Warteliste') : T('Mitspielen');
    $('join-info').hidden = !wait && !m;
    $('joincomment-l').firstChild.textContent = m ? T('Hinweis') + ' ' : T('Kommentar') + ' ';
    $('joincomment').placeholder = m ? T('z. B. vegetarisch, komme etwas später.') : T('z. B. Kenne die Regeln, bringe das Spiel mit.');
    if (m) $('join-info').textContent = tf('Damit die Küche weiß, wie viele zum Essen bleiben. Ein- und Austragen geht bis {*} hier auf der Pinnwand.', whenTxt(t.bisMs));
    else if (wait && t) $('join-info').textContent = tf('Der Tisch ist voll. Du wärst Platz {*} auf der Warteliste. Wird ein Platz frei, rückst du automatisch nach und siehst es hier auf der Pinnwand.', (t.warteliste || []).length + 1);
  }
  function openJoin(t, wait){
    if (needLogin()) return;
    setJoinMode(!!wait, t);
    setTimeout(() => syncPinField('joinname', 'join-pin-f'), 0); $('joinpin').value = ''; $('joinnick').value = '';
    joining = t.id; if (t.mittag) $('join-title').textContent = lunchTitle(t) + (lunchTime(t) ? ' · ' + tf('Essen: {*}', lunchTime(t)) : ''); else $('join-title').replaceChildren(gameWhen(t)); $('join-error').textContent = '';
    applyNameMode(); prefillWho('joinname', defaultName()); $('joincomment').value = '';
    // Überschneidung: Hinweis; bei eigenem Platz zur selben Zeit heißt der Knopf „Trotzdem mitspielen“ (kein Verbot)
    const c = t.mittag || t.dauer ? {hard: [], soft: [], meals: []} : clashesAt(t.startMs, endOf(t), t.id), txt = clashText(c);
    $('join-warn').hidden = !txt; $('join-warn').textContent = txt;
    if (c.hard.length && !wait) $('join-save-txt').textContent = T('Trotzdem mitspielen');
    $('joinmodal').showModal(); ($('joinname').value ? $('joincomment') : $('joinname')).focus();
  }
  /** Zum Regelerklären eintragen: gleicher Dialog wie „Mitspielen“ (Name, PIN), aber ohne Platz am Tisch und ohne Kommentar. */
  function openExplain(t){
    if (needLogin()) return;
    openJoin(t); joinExplain = true;
    $('join-h').textContent = T('Regeln erklären'); $('join-save-txt').textContent = T('Ich erkläre die Regeln');
    $('join-info').hidden = false; $('join-info').textContent = T('Du musst dafür nicht mitspielen. Alle am Tisch bekommen Bescheid, dass jemand die Regeln erklärt.');
    $('joincomment').closest('.f').hidden = true; if ($('joinname').value) $('join-save').focus();
  }
  function openComment(t, me){ commenting = t.id; $('comment-title').textContent = t.spiel; $('mycomment').value = me.kommentar || ''; $('comment-error').textContent = ''; $('commentmodal').showModal(); $('mycomment').focus(); }
  function openManage(t){
    const closed = t.status === 'geschlossen', menu = $('manage-menu'); menu.replaceChildren(); $('manage-title').textContent = t.spiel + ' · ' + tf('{*}, {*} Uhr', DAYS[t.tag], t.uhrzeit);
    const item = (label, ic, fn, cls) => { const b = el('button', cls||''); b.type = 'button'; b.append(icon(ic), label); b.addEventListener('click', () => { $('managemodal').close(); fn(); }); menu.append(b); };
    item(T('Bearbeiten'), 'edit', () => openEdit(t));
    item(T('Mitspieler verwalten'), 'seat', () => openPeople(t));
    if (t.erklaerer && !t.erklaerer.me) item(T('Regelerklärer austragen'), 'book', () => stopExplaining(t));
    if (t.teilnehmer.length && (t.own || backend.myPeople().length)) item(T('Neuer Tisch mit diesen Mitspielern'), 'plus', () => openCopy(t));
    if (isQuizName(t.spiel)) item(T(t.gruppen ? 'Gruppen ansehen / neu auslosen' : 'Gruppen auslosen'), 'seat', () => ownerGroups(t));
    if (!closed) item(T('Anmeldung schließen'), 'lock', async () => { if (await confirmDialog(T('Anmeldung schließen?'), T('Niemand Neues kann sich mehr eintragen. Du kannst sie später wieder öffnen.'), T('Schließen'))) change('setTableStatus', T('Anmeldung geschlossen'), t.id, 'geschlossen'); });
    else item(T('Anmeldung wieder öffnen'), 'unlock', () => change('setTableStatus', T('Anmeldung wieder offen'), t.id, 'offen' /* i18n-ok: Statuswert */));
    item(T('Tisch löschen'), 'trash', async () => { if (await confirmDialog(tf('„{*}“ löschen?', t.spiel), t.anzahl > (t.teilnehmer.some(p => p.me) ? 1 : 0) || (t.warteliste || []).length ? T('Der Spieltisch verschwindet für alle aus der Übersicht. Wer dabei war, bekommt Bescheid. Das lässt sich nicht rückgängig machen.') : T('Der Spieltisch verschwindet für alle aus der Übersicht. Das lässt sich nicht rückgängig machen.'), T('Endgültig löschen'), true)) change('setTableStatus', T('Spieltisch gelöscht'), t.id, 'geloescht'); }, 'danger');
    $('managemodal').showModal();
  }

  /* ---------- Mitspieler: Verwaltung ausschließlich durch Ersteller ---------- */
  function peopleTable(){ return findT(managingPeople); }
  function renderPeople(){
    const t = peopleTable();
    if (!t || !t.owner) { if ($('peoplemodal').open) $('peoplemodal').close(); return; }
    $('people-title').textContent = t.mittag ? lunchTitle(t) : t.spiel + ' · ' + tf('{*}, {*} Uhr', DAYS[t.tag], t.uhrzeit);
    $('people-count').textContent = tf(t.mittag ? '{*} von {*} eingetragen' : t.maxSpieler === 1 ? '{*} von {*} Platz belegt' : '{*} von {*} Plätzen belegt', t.anzahl, t.maxSpieler);
    const full = t.anzahl >= t.maxSpieler; $('people-full').hidden = !full;
    $('people-full').textContent = T('Alle Plätze sind belegt. Zum Hinzufügen erst jemanden entfernen oder den Tisch auf mehr Plätze ändern.');
    $('people-save').disabled = busy || t.anzahl >= t.maxSpieler;
    $('people-name').disabled = t.anzahl >= t.maxSpieler;
    $('people-comment').disabled = t.anzahl >= t.maxSpieler;
    const list = $('people-list'); list.replaceChildren();
    if (!t.teilnehmer.length) list.append(el('div','help', T('Noch keine Mitspieler eingetragen.')));
    const wl = t.warteliste || [];
    t.teilnehmer.concat(wl).forEach((p, idx) => {
      const waiting = idx >= t.teilnehmer.length;
      if (waiting && idx === t.teilnehmer.length) list.append(el('div','people-manage-h', tf('Warteliste ({*}), rückt automatisch nach', wl.length)));
      const row = el('div','people-manage-row');
      const info = el('div');
      info.append(el('div','people-manage-name',(waiting ? (idx - t.teilnehmer.length + 1) + '. ' : '') + p.name));
      info.append(el('div','people-manage-sub', waiting ? T('Wartet auf einen freien Platz') : T(p.manuell ? 'Ohne Handy eingetragen' : p.vomErsteller ? 'Von jemand anderem eingetragen · sieht es auf dem eigenen Handy' : 'Selbst angemeldet') + (p.kommentar ? ' · ' + p.kommentar : '')));
      const remove = btn(T('Entfernen'),'btn-ghost btn-sm',async () => {
        if (busy || !(await confirmDialog(T(waiting ? 'Von der Warteliste entfernen?' : 'Mitspieler entfernen?'), (waiting ? tf('„{*}“ wird von der Warteliste entfernt. Das bleibt im Protokoll sichtbar.', p.name) : tf('„{*}“ wird von „{*}“ entfernt. Das bleibt im Protokoll sichtbar.', p.name, t.spiel)) + (!waiting && wl.length ? ' ' + tf('{*} rückt dann von der Warteliste nach.', wl[0].name) : ''), T('Entfernen'), true))) return;
        if (busy) return;
        setBusy(true);
        try {
          await applyList(await write('removeParticipant', t.id, p.id, auth()));
          renderPeople(); toast(tf('{*} entfernt', p.name));
        } catch(e) { $('people-error').textContent = T(e.message); }
        finally { setBusy(false); renderPeople(); }
      },'trash');
      remove.disabled = busy;
      row.append(info,remove); list.append(row);
    });
  }
  /* Personen dieser Con zum Auswählen: beim Tippen grenzt die Liste sich ein (bei geschlossener Pinnwand nur diese) */
  let peopleOptions = null, peopleOptionsAt = 0;
  async function loadPeopleOptions(){
    if (peopleOptions && Date.now() - peopleOptionsAt < 30000) return peopleOptions;
    try { const r = await backend.peopleList(); peopleOptions = r.people; peopleOptionsAt = Date.now(); } catch (_) { peopleOptions = peopleOptions || []; }
    const dl = $('people-options'); dl.replaceChildren(...peopleOptions.map(p => { const o = document.createElement('option'); o.value = p.name; o.setAttribute('translate', 'no'); if (p.nickname) o.label = p.name + ' (' + p.nickname + ')'; return o; }));
    return peopleOptions;
  }
  const closedBoard = () => !!(eventInfo && eventInfo.boardClosed);
  /** Nur Angemeldete – auch auf der Zugangsseite, auf der die Con-Daten noch fehlen. */
  const onlyAccounts = () => closedBoard() || gateShown;
  /** Geschlossene Pinnwand ohne eigene Person auf diesem Gerät: erst anmelden. */
  function needLogin(){
    if (!closedBoard() || adminKey || myNames().length) return false;
    openDevice(T('Diese Pinnwand ist nur für angemeldete Teilnehmende. Öffne den Link aus deiner Zugangs-Mail oder lass dir hier einen neuen schicken.'));
    return true;
  }
  function openPeople(t) {
    if (!t.owner) return;
    managingPeople = t.id;
    $('people-hint').hidden = !closedBoard(); $('people-hint').textContent = T('Nur angemeldete Teilnehmende: Namen tippen und aus der Liste wählen.');
    loadPeopleOptions();
    $('people-error').textContent = '';
    $('people-name').value = ''; $('people-last').value = '';
    $('people-comment').value = '';
    applyNameMode();
    renderPeople();
    $('peoplemodal').showModal();
  }
  $('peopleform').addEventListener('submit', single(async ev => {
    ev.preventDefault(); if (busy) return;
    $('people-error').textContent = '';
    const t = peopleTable(); if (!t || !t.owner) return;
    let name;
    try {
      need('people-name', T('Bitte gib den Namen des Mitspielers ein.'));
      // Aus der Liste: Pinnwand-Name; sonst (Vor- + Nachname) eine neue Person ohne Handy
      const typed = $('people-name').value.trim(), inList = (await loadPeopleOptions()).some(p => nameKey(p.name) === nameKey(typed));
      let disp = typed;
      if (!inList && nameMode() === 'voll' && !closedBoard()) { // i18n-ok: Datenwert
        const last = $('people-last').value.trim();
        if (!last) { $('people-last').focus(); throw new Error(tf('„{*}“ steht noch nicht in der Liste. Für eine neue Person bitte auch den Nachnamen eintragen (oben Vorname).', typed)); }
        disp = await backend.resolveName(typed, last);
      }
      name = checkName('people-name', t, true, disp);
    }
    catch(e) { $('people-error').textContent = T(e.message); return; }
    setBusy(true, $('people-save'));
    let listed = null;
    try {
      // Aus der Liste gewählt: das ist genau diese Person – keine Rückfrage „gibt es schon“
      const picked = (await loadPeopleOptions()).find(p => nameKey(p.name) === nameKey(name));
      try { listed = await write('addParticipant', t.id, picked ? picked.name : name, $('people-comment').value, auth(), !!picked); if (picked) name = picked.name; }
      catch (e) {
        if (!e.data || !e.data.name) throw e;
        // Name existiert schon: bestätigen lassen, dass es dieselbe Person ist (sonst anderer Name).
        const d = e.data, list = d.where.map(w => '• ' + SHORT[w.tag] + ' ' + clk(w.uhrzeit) + ' · ' + w.spiel + (w.host ? ' ' + T('(eröffnet)') : '')).join('\n') + (d.more ? '\n' + tf('• … und {*} weitere', d.more) : '');
        setBusy(false, $('people-save'));
        const same = await confirmDialog(tf('„{*}“ gibt es schon', d.name), T('Bereits eingetragen bei:') + '\n' + list + '\n\n' + T('Ist das dieselbe Person? Dann wird sie mit genau diesem Namen eingetragen und in der Statistik zusammengezählt.'), T('Ja, dieselbe Person'), false, T('Nein, anderer Name'));
        if (!same) { $('people-error').textContent = tf('Bitte einen eindeutigen Namen eintragen, z. B. „{*} P.“.', d.name); $('people-name').focus(); $('people-name').select(); return; }
        setBusy(true, $('people-save'));
        listed = await write('addParticipant', t.id, name, $('people-comment').value, auth(), true);
        name = d.name;
      }
      $('people-name').value = ''; $('people-last').value = ''; $('people-comment').value = '';
      await applyList(listed); toast(tf('{*} hinzugefügt', name));
    } catch(e) { $('people-error').textContent = T(e.message); }
    finally { setBusy(false, $('people-save')); renderPeople(); }
  }));

  /* ---------- Kneipenquiz: Gruppen (auslosen nur Ersteller, sehen alle) ---------- */
  let groupId = null;
  const groupTable = () => tables.find(x => x.id === groupId);
  const myGroupIndex = t => (t.gruppen || []).findIndex(g => g.some(p => p.me));

  async function ownerGroups(t){
    if (!t.owner) return;
    if (t.gruppen) { openGroups(t); return; }
    if (t.anzahl < 2) { toast(T('Für Gruppen müssen mindestens 2 Personen angemeldet sein.'), true); return; }
    if (!(await confirmDialog(T('Gruppen jetzt auslosen?'), tf('Alle {*} Angemeldeten werden zufällig verteilt. Danach sieht jede Person ihre Gruppe auf der Pinnwand.', t.anzahl), T('Auslosen')))) return;
    groupId = t.id;
    if (await drawGroups()) openGroups(groupTable());
  }
  function openGroups(t){
    groupId = t.id;
    $('group-h').textContent = T('Gruppen'); $('group-title').textContent = t.spiel + ' · ' + tf('{*}, {*} Uhr', DAYS[t.tag], t.uhrzeit);
    $('group-again').hidden = !t.owner;
    renderGroups();
    if (!$('groupmodal').open) $('groupmodal').showModal();
  }
  async function drawGroups(){
    if (busy) return false; setBusy(true, $('group-again'));
    try { await applyList(await write('drawGroups', groupId, auth())); toast(T('Gruppen ausgelost. Alle sehen jetzt ihre Gruppe.')); return true; }
    catch (e) { toast(T(e.message), true); return false; }
    finally { setBusy(false, $('group-again')); }
  }
  function groupSummary(t){
    const g = t.gruppen || [], n = g.reduce((s,x) => s + x.length, 0);
    const f = g.filter(x => x.length === 4).length, d = g.filter(x => x.length === 3).length;
    if (!g.length) return T('Noch nicht ausgelost.');
    if (g.length === 1) return tf('{*} Personen bilden eine Gruppe.', n);
    const parts = [f && (f === 1 ? T('1 Vierergruppe') : tf('{*} Vierergruppen', f)), d && (d === 1 ? T('1 Dreiergruppe') : tf('{*} Dreiergruppen', d))].filter(Boolean);
    const other = g.length - f - d;
    if (other) parts.push(other === 1 ? T('1 weitere Gruppe') : tf('{*} weitere Gruppen', other));
    return tf('{*} Personen → {*}.', n, parts.join(' ' + T('und') + ' '));
  }
  function renderGroups(){
    const t = groupTable(); if (!t) { $('groupmodal').close(); return; }
    const grid = $('group-grid'); grid.replaceChildren();
    let s = groupSummary(t);
    if (t.gruppen && !t.gruppenAktuell) {
      s += ' ' + (t.ohneGruppe.length ? tf('Noch ohne Gruppe: {*}.', t.ohneGruppe.join(', ')) : T('Seit der Auslosung hat sich jemand abgemeldet.'));
      if (t.owner) s += ' ' + T('Du kannst neu auslosen.');
    }
    $('group-summary').textContent = s;
    (t.gruppen || []).forEach((g, i) => {
      const c = el('div','g-card'+(g.length === 3 ? ' three' : '')); c.style.animationDelay = (i*25)+'ms';
      const h = el('h3', null, tf('Gruppe {*}', i + 1)); h.append(el('span', null, tf('{*} Pers.', g.length)));
      const ol = el('ol'); g.forEach(p => ol.append(el('li', p.me ? 'me' : '', p.name + (p.me ? ' ' + T('(du)') : ''))));
      c.append(h, ol); grid.append(c);
    });
    grid.classList.remove('anim'); void grid.offsetWidth; grid.classList.add('anim');
    $('group-again').disabled = t.anzahl < 2; $('group-copy').disabled = !t.gruppen;
  }
  $('group-again').addEventListener('click', async () => {
    const t = groupTable(); if (!t) return;
    if (t.gruppen && !(await confirmDialog(T('Neu auslosen?'), T('Die bisherigen Gruppen werden für alle ersetzt.'), T('Neu auslosen')))) return;
    if (await drawGroups()) renderGroups();
  });
  $('group-copy').addEventListener('click', () => {
    const t = groupTable(); if (!t || !t.gruppen) return;
    const txt = tf('{*} ({*}, {*} Uhr): Gruppen', t.spiel, DAYS[t.tag], t.uhrzeit) + '\n\n' + t.gruppen.map((g,i) => tf('Gruppe {*}: {*}', i + 1, g.map(p => p.name).join(', '))).join('\n');
    copyText(txt).then(ok => toast(ok ? T('Gruppen kopiert') : T('Kopieren nicht möglich'), !ok));
  });

  async function copyText(txt){
    return window.CV.copy(txt);
  }

  /* ---------- Spielnamen-Vorschläge (einheitliche Namen = saubere Statistik) ---------- */
  function updateGameList(){
    const seen = new Map();
    [...tables.map(t => t.spiel), ...(modCall('statistik', 'gameNames') || [])].forEach(n => {
      const k = gameKey(n); if (k && !seen.has(k)) seen.set(k, n);
    });
    $('game-list').replaceChildren(...[...seen.values()].sort((a, b) => a.localeCompare(b, 'de')).map(n => { const o = el('option'); o.value = n; return o; }));
  }


  /* ---------- Infos: Orga-Mitteilungen + Essenszeiten ---------- */
  // Gelesen: lokal (Liste + Zeitstempel) UND auf dem Server je Gerät („gesehen bis“), damit es die iPhone-Home-App übersteht.
  const KEY_READ = KP + 'readMsgs', KEY_SEEN = KP + 'seenAt';
  let INFOS = {meldungen: [], essen: {}, plan: null}, serverSeen = 0, boardSeen = false;
  const readIds = () => readJson(KEY_READ, []);
  const seenAt = () => Math.max(serverSeen, Number(ls.get(KEY_SEEN)) || 0);
  const unread = () => INFOS.meldungen.filter(m => m.atMs > seenAt() && !readIds().includes(m.id));
  function markSeenNow(){
    const top = Math.max(0, ...INFOS.meldungen.map(m => Number(m.atMs) || 0)); if (!top || top <= seenAt()) return;
    ls.set(KEY_SEEN, String(top)); serverSeen = Math.max(serverSeen, top);
    call('markSeen', top, auth()).catch(() => {});
  }
  let planSig = ''; // Programm und Essensplan beim letzten Abruf: ändern sie sich, lädt ein offener „Mein Plan“ neu
  function applyInfos(i, seen){
    if (!i || !Array.isArray(i.meldungen)) return;
    if (seen !== undefined) { serverSeen = Math.max(serverSeen, Number(seen) || 0); boardSeen = true; }
    INFOS = {meldungen: i.meldungen, essen: i.essen || {}, plan: i.plan || null, menu: i.menu || {}, cooking: i.cooking || null, programm: i.programm || []};
    const sig = JSON.stringify([INFOS.programm, INFOS.plan, INFOS.essen]); if (planSig && sig !== planSig) planBoardChanged(); planSig = sig;
    // Gelesen-Liste auf vorhandene Mitteilungen kürzen
    const ids = INFOS.meldungen.map(m => m.id), r = readIds().filter(x => ids.includes(x)); ls.set(KEY_READ, JSON.stringify(r));
    renderNews();
    if ($('infosmodal').open) renderInfos();
  }
  function renderNews(){
    const u = unread(); document.querySelectorAll('.has-dot .dot').forEach(d => { d.hidden = !u.length; });
    renderNextUp(); // Mitteilungen stehen in der Zeile unter der nächsten Partie
  }
  /* ---------- Zugangsseite: Pinnwand nur für Angemeldete ---------- */
  // Ohne Anmeldung zeigt der Server keine Inhalte. Hier: Einloggen (Benutzername bzw. Name + PIN) oder Teilnehmen
  // (Anmeldeseite, nur wenn die Anmeldung offen ist), sonst der Hinweis, ab wann sie öffnet.
  let gateShown = false;
  function showGate(g){
    if (gateShown) return; gateShown = true;
    try { localStorage.removeItem(KEY_CACHE); } catch (_) {}
    document.body.classList.add('gated'); document.body.classList.remove('pending');
    // Auch unsichtbar nichts stehen lassen: Liste leeren, Zwischenspeicher weg
    tables = []; try { $('list').replaceChildren(); } catch (_) {}
    if (g.name) { $('con-name').textContent = g.name; document.title = g.name + ' · ' + T('Spieltisch-Pinnwand'); }
    const box = el('section', 'gate card'); box.id = 'gate';
    const p = (t, cls) => el('p', cls || null, t);
    const login = el('button', 'btn btn-primary', T('Einloggen')); login.type = 'button'; login.addEventListener('click', () => openDevice());
    const acts = el('div', 'gate-acts'); acts.append(login);
    const notes = [];
    if (g.registration) {
      if (g.regState === 'open') {
        const join = el('a', 'btn btn-soft', T('Teilnehmen')); join.href = '/c/' + SLUG + '/anmeldung'; acts.append(join);
        if (g.inviteOnly) notes.push(p(T('Die Anmeldung ist zurzeit nur mit Einladung möglich. Bitte verwende den Link aus deiner Einladung.') + (g.publicFromText ? ' ' + tf('Für alle offen ab {*}.', g.publicFromText) : ''), 'help'));
      } else if (g.regState === 'closed') notes.push(p(T('Die Anmeldung ist geschlossen.'), 'help'));
      else notes.push(p(T('Die Anmeldung ist noch nicht geöffnet.') + (g.opensText ? ' ' + tf('Sie öffnet am {*}.', g.opensText) : ''), 'help'));
    }
    const home = el('a', 'gate-home', T('‹ Zur Übersicht aller Cons')); home.href = '/';
    const adm = el('button', 'gate-home', T('Admin-Anmeldung')); adm.type = 'button'; adm.addEventListener('click', () => $('open-admin').click()); // die Zeile ganz unten ist hier ausgeblendet
    // Melden muss auch ohne Zugang gehen: Betroffen sein kann jemand, der gar nicht mitfährt
    const rep = el('button', 'gate-home', T('Beitrag oder Bild melden')); rep.type = 'button'; rep.addEventListener('click', () => openReport('rules'));
    box.append(el('div', 'gate-ic', '🔒'), el('h2', null, T('Nur für Teilnehmende')),
      p(g.name ? tf('Die Pinnwand von „{*}“ sehen nur angemeldete Teilnehmende, die Orga und Admins.', g.name) : T('Die Pinnwand sehen nur angemeldete Teilnehmende, die Orga und Admins.')),
      p(T(g.accounts ? 'Öffne den Link aus deiner Zugangs-Mail, sie kommt, sobald deine Anmeldung bestätigt und bezahlt ist. Link weg oder abgelaufen? Unter „Einloggen“ schickst du dir einen neuen.' : 'Einloggen mit Name und PIN, wenn die Orga dich eingetragen hat.'), 'help'),
      acts, ...notes, home, rep, adm);
    document.querySelector('main').prepend(box);
  }
  // Nach dem Einloggen auf der Zugangsseite: Pinnwand holen. Klappt das, nimmt refresh die Sperrseite weg (liftGate).
  $('devicemodal').addEventListener('close', () => { if (gateShown && backend.myPeople().length) refresh(); });
  /** Der Server hat die Pinnwand geliefert: Sperrseite weg, dann läuft alles wie nach einem normalen Start. */
  async function liftGate(){
    gateShown = false; document.body.classList.remove('gated', 'pending');
    const g = $('gate'); if (g) g.remove();
    try { applyEventInfo(await call('getEventInfo')); } catch (_) { /* Rahmendaten kommen mit der nächsten Abfrage */ }
    goLive();
  }

  /* ---------- Gemeinsame Helfer (auch für Module): Namensfelder, Wer handelt?, Meldungen ---------- */
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  /** Mehrzahl für umgestellten Code: Zahl + übersetztes Wort (ohne Großschreibung, es steht mitten im Satz). */
  const pluralT = (n, one, many) => { const w = n === 1 ? one : many, e = window.CV ? window.CV.t(w) : w; return n + ' ' + (window.CV?.lang === 'en' && /^[A-Z][a-z]/.test(e) && /^[A-ZÄÖÜ]/.test(w) ? e.charAt(0).toLowerCase() + e.slice(1) : e); }; // „Spiele“ → „games“ mitten im Satz
  /** Namensfelder für kleine Formulare (Spiele, Flohmarkt) – je nach Namensregel der Con. */
  function nameInputs(){
    const m = nameMode(), mk = (ph, max, label, ac) => { const i = el('input'); i.type = 'text'; i.maxLength = max; i.placeholder = ph; i.autocomplete = ac || 'off'; i.setAttribute('aria-label', label); return i; };
    if (m === 'voll') return { nm: mk(T('Vorname'), 20, T('Vorname')), nl: mk(T('Nachname'), 30, T('Nachname')), nick: mk(T('Nickname (optional)'), 8, T('Nickname')) };
    if (m === 'nick') return { nm: mk(T('Dein Nickname (max. 12 Zeichen)'), 12, T('Nickname')), nl: null, nick: null };
    return { nm: mk(T('Dein Name (max. 12 Zeichen)'), 12, T('Dein Name')), nl: null, nick: mk(T('Nickname (optional)'), 8, T('Nickname')) };
  }
  async function nameFromInputs(nm, nl){
    const first = nm.value.trim();
    if (!first) { nm.focus(); throw new Error(nameMode() === 'nick' ? T('Bitte deinen Nickname eingeben.') : T('Bitte deinen Namen eingeben.')); }
    if (!nl) return first;
    const last = nl.value.trim();
    if (!last) { nl.focus(); throw new Error(T('Bitte gib auch deinen Nachnamen ein. Auf der Pinnwand steht dann z. B. „Anna Al.“.')); }
    return backend.resolveName(first, last);
  }
  /* Wer handelt? Auswahl bei mehreren Personen, sonst Name + PIN direkt im Formular. */
  function personPicker(box){
    const mine = backend.myPeople();
    let who = null, nm = null, nl = null, nick = null, pin = null;
    if (mine.length > 1) { who = el('select'); who.setAttribute('aria-label', T('Als wer?')); mine.forEach(p => who.append(new Option(withNick(p.name, p.nickname), p.name))); box.append(who); }
    else if (!mine.length && closedBoard()) { loginPrompt(box, T('Das')); return async () => { throw new Error(T('Bitte zuerst anmelden (unten „Anmelden“).')); }; }
    else if (!mine.length) {
      box.append(el('p', 'help', T('Melde dich kurz mit Name und PIN an, wie beim Mitspielen. Neu hier? Dann wählst du jetzt deinen Namen und deine PIN.')));
      ({ nm, nl, nick } = nameInputs()); pin = pinInput(T('Deine PIN'), '····');
      const g = el('div', 'gm-tools'); g.append(...[nm, nl, nick].filter(Boolean), pin); box.append(g);
    } else box.append(el('p', 'help', tf('als {*}', withNick(mine[0].name, mine[0].nickname))));
    return async () => {
      if (who) return who.value;
      if (mine.length) return mine[0].name;
      const name = await nameFromInputs(nm, nl);
      if (!/^\d{4}$/.test(pin.value.trim())) { pin.focus(); throw new Error(T('Bitte deine PIN (4 Ziffern) eingeben.')); }
      await backend.ensurePerson(name, pin.value.trim(), nick ? nick.value.trim() : '');
      lastJson = ''; refresh();
      return name;
    };
  }
  /** Fehler anzeigen. Gehört der Name zu Einträgen „ohne Handy“, öffnet „Wiedererkennung & PIN“ in der Meldung gleich das Übernehmen;
   *  danach läuft die ursprüngliche Aktion weiter (action = ihr Knopf, sofern er noch auf der Seite steht). */
  function claimErr(box, e, action){
    const name = e.data && e.data.claimName;
    if (!name) { box.textContent = T(e.message); return; }
    const label = T('Wiedererkennung & PIN'), msg = tf('„{*}“ wurde ohne Handy eingetragen. Bitte zuerst über „{*}“ übernehmen.', name, label), at = msg.lastIndexOf(label);
    const b = noTr(el('button', 'err-link', label)); b.type = 'button';
    b.addEventListener('click', () => askTakeOver(name, () => { box.textContent = ''; if (action && action.isConnected) action.click(); }));
    box.replaceChildren(msg.slice(0, at), b, msg.slice(at + label.length));
  }

  /* ---------- Module der Con: Reiter und Knöpfe ausgeschalteter Module ausblenden ---------- */
  function modOn(id){ const m = backend.modules(); return !m || m[id] !== false; }
  function applyModules(){
    const sp = modOn('spiele'), fm = modOn('flohmarkt'), st = modOn('statistik');
    $('tab-brought').hidden = !sp; $('tab-market').hidden = !fm; $('tab-wish').hidden = !sp || !modOn('wunschspiele');
    const label = { 'open-games': T(sp && fm ? 'Spiele & Flohmarkt' : sp ? 'Spiele' : fm ? 'Flohmarkt' : 'Nachrichten'), 'mobile-games': T(sp ? 'Spiele' : fm ? 'Flohmarkt' : 'Nachrichten') };
    for (const id of Object.keys(label)) { const t = [...$(id).childNodes].find(n => n.nodeType === 3 && n.textContent.trim()); if (t) t.textContent = label[id]; }
    for (const id of ['open-stats', 'mobile-stats', 'over-stats']) $(id).hidden = !st;
    $('acct-login').hidden = !modOn('konten');
    $('f-plan').hidden = !modOn('meinplan'); // Modul „Mein Plan & Kalender“
  }
  function openInfos(){
    const fresh = unread().map(m => m.id);
    renderInfos(fresh); $('infosmodal').showModal(); $('infos-body').scrollTop = 0;
    // als gelesen merken – im Browser und auf dem Server (die Karten bleiben in dieser Ansicht hervorgehoben)
    ls.set(KEY_READ, JSON.stringify([...new Set([...readIds(), ...INFOS.meldungen.map(m => m.id)])])); markSeenNow(); renderNews();
  }
  $('open-infos').addEventListener('click', openInfos);
  $('mobile-infos').addEventListener('click', openInfos);
  const fmtDate = d => d.slice(8, 10) + '.' + d.slice(5, 7) + '.';
  const MEALS = [['fruehstueck', 'Frühstück'], ['mittag', 'Mittagessen'], ['abend', 'Abendessen']]; // i18n-ok: übersetzt bei der Anzeige
  function renderInfos(highlight){
    const body = $('infos-body'), hl = highlight || [];
    body.replaceChildren();
    // Mitteilungen
    const s1 = el('section', 'inf-sec'); s1.append(el('h3', null, T('Mitteilungen der Orga')));
    if (!INFOS.meldungen.length) s1.append(el('p', 'help', T('Zurzeit keine Mitteilungen.')));
    INFOS.meldungen.forEach(m => {
      const c = el('div', 'msg' + (hl.includes(m.id) ? ' unread' : ''));
      c.append(noTr(withLinks(el('p'), m.text)), el('small', null, tf('{*} Uhr', fmtWhen(m.atMs))));
      s1.append(c);
    });
    if (adminKey) { const a = el('a', 'btn btn-soft btn-sm', T('Mitteilungen bearbeiten')); a.href = VW + '#infos'; s1.append(a); }
    body.append(s1);
    // Programm der Con (Pinnwand › Programm)
    const sp = programmeSection();
    if (sp) { if (adminKey) { const a = el('a', 'btn btn-soft btn-sm', T('Programm bearbeiten')); a.href = VW + '#programm'; sp.append(a); } body.append(sp); }
    // Essenszeiten je Con-Tag
    const s2 = el('section', 'inf-sec'), head = el('div'); head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px';
    const h3 = el('h3', null, T('Essenszeiten')); h3.style.margin = '0'; head.append(h3);
    s2.append(head);
    // Vergangene Tage fallen weg (Zeit am Con-Ort); ohne bekannte Daten alle zeigen.
    // Nur Mahlzeiten, die die Orga anbietet (Essensplan); ohne Plan alle. Tage ohne Essen fallen weg.
    const offered = d => MEALS.filter(([k]) => !INFOS.plan || !d.date || (INFOS.plan[d.date] || []).includes(k));
    const today = localDate(), days = (CON_DAYS.length ? CON_DAYS : dayKeys.map(k => ({key: k, date: ''}))).filter(d => (!d.date || d.date >= today) && offered(d).length), grid = el('div', 'meals');
    if (!days.length) s2.append(el('p', 'help', T(INFOS.plan ? 'Ab heute gibt es kein Essen mehr.' : 'Alle Con-Tage sind vorbei.')));
    days.forEach(d => {
      const c = el('div', 'meal-day'), vals = (d.date && INFOS.essen[d.date]) || {};
      c.append(el('h4', null, DAYS[d.key] + (d.date ? ', ' + fmtDate(d.date) : '')));
      offered(d).forEach(([k, label]) => {
        const r = el('div', 'meal-row'); r.append(el('span', null, T(label)), vals[k] ? noTr(el('span', null, clk(vals[k]))) : el('span', 'open', T('noch offen'))); c.append(r);
        // Was es gibt (nur wenn eingetragen), je Ernährungsform
        const mn = ((INFOS.menu || {})[d.date] || {})[k] || {}, items = [['normal', ''], ['veg', 'vegetarisch'], ['vegan', 'vegan']].filter(([x]) => mn[x]); // i18n-ok: Werte, Anzeige über T()
        if (items.length) { const ul = el('div', 'meal-menu'); items.forEach(([x, t]) => { const li = el('div'); if (t || items.length > 1) li.append(el('b', null, T(t || 'normal') + ': ')); li.append(noTr(el('span', null, mn[x]))); ul.append(li); }); c.append(ul); }
        // Selbstversorger: gemeinsam kochen (wer kocht was), bestellen (Hinweis, Zahl der Wünsche) oder jeder für sich
        const ck = INFOS.cooking && INFOS.cooking.selfCater ? INFOS.cooking : null;
        if (ck && d.date) {
          const mode = ((ck.modes || {})[d.date] || {})[k] || 'kochen', note = ((ck.notes || {})[d.date] || {})[k] || '', box = el('div', 'meal-menu');
          if (mode === 'selbst') box.append(el('div', null, T('🍽️ Jeder für sich')));
          else if (mode === 'bestellen') { const n = ((ck.orders || []).find(o => o.day === d.date && o.meal === k) || {}).n || 0; box.append(el('div', null, T('📦 Wird bestellt') + (n ? ' · ' + (n === 1 ? T('1 Wunsch') : tf('{*} Wünsche', n)) : ''))); }
          else { const cooks = (ck.cooks || []).filter(x => x.day === d.date && x.meal === k); const li = el('div'); li.append(el('b', null, T('🧑‍🍳 Es kochen: '))); li.append(cooks.length ? noTr(el('span', null, cooks.map(x => (x.team ? '👥 ' : '') + x.name + (x.text ? ' (' + x.text + ')' : '')).join(', '))) : T('noch offen, bitte in der Essensabfrage eintragen')); box.append(li);
            // Gerichte aus Kochen & Einkaufen mit Allergenen
            (ck.recipes || []).filter(x => x.day === d.date && x.meal === k).forEach(x => { const g = el('div'); g.append(noTr(el('b', null, '🍲 ' + x.title)));
              const al = [(x.allergens || []).map(T).join(', '), (x.maybe || []).length ? tf('kann enthalten: {*}', x.maybe.map(T).join(', ')) : ''].filter(Boolean).join(' · ');
              g.append(' · ' + (al ? tf('Allergene: {*}', al) : T('keine Allergene erkannt'))); box.append(g); }); }
          if (note) box.append(noTr(el('div', 'help', note)));
          c.append(box);
        }
      });
      grid.append(c);
    });
    // Noch gar nichts eingetragen (keine Zeit, kein Gericht, keine Selbstversorgung): eine Zeile statt lauter „noch offen“
    const anyInfo = (INFOS.cooking && INFOS.cooking.selfCater) || days.some(d => d.date && (Object.values(INFOS.essen[d.date] || {}).some(Boolean) || Object.keys((INFOS.menu || {})[d.date] || {}).length));
    if (days.length && !anyInfo) s2.append(el('p', 'help', T('Die Essenszeiten stehen hier, sobald die Orga sie eingetragen hat.')));
    else if (days.length) { s2.append(grid); s2.append(el('p', 'help', T('Zeiten können sich noch ändern. Hier steht immer der aktuelle Stand.'))); }
    if (adminKey) { const a = el('a', 'btn btn-soft btn-sm', T('Essensplan bearbeiten')); a.href = VW + '#essensplan'; s2.append(a); }
    if (INFOS.cooking && INFOS.cooking.selfCater && (INFOS.cooking.recipes || []).length) s2.append(el('p', 'help', T('Allergene sind aus den Zutaten abgeleitet. Bei einer Allergie bitte vor dem Essen beim Kochteam nachfragen.')));
    // Mein Essen: laut Anmeldung und eigene Auswahl in den Essensabfragen – vor den Zeiten aller Tage, damit man es zum Ändern gleich findet
    const mineMeal = loaded ? modCall('essen', 'mine') : null;
    if (mineMeal) body.append(mineMeal);
    if (modOn('essen')) body.append(s2); // Modul „Essen“
    // Impressum der Software: unauffällig ganz unten
    const ft = el('p', 'inf-foot'), link = (href, t) => { const a = el('a', null, t); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
    ft.append('Con-Verwaltung', T(' · © 2026 Joachim Pfaffl · Lizenz: '), link('https://github.com/floppi77/con-verwaltung/blob/main/LICENSE.md', 'PolyForm Noncommercial 1.0.0'), ' · ', link('https://github.com/floppi77/con-verwaltung', T('Quellcode auf GitHub'))); // i18n-ok: Eigenname
    if (document.documentElement.dataset.impressum) { const a = el('a', null, T(window.CV_PAGE || 'Impressum')); a.href = '/impressum'; ft.append(' · ', a); } // Impressum der Instanz
    body.append(ft);
  }

  /* ---------- Persönlicher Verwaltungslink ---------- */
  /* ---------- Event-Info: Adresse der App, „Nach der Con“ ---------- */
  // Ab wann „Die Con ist vorbei“ gilt (Server: overMs; ältere Antwort: Mo 00:00 + 2 Std.)
  const overAt = info => Number(info.overMs) || Number(info.toMs) + 120*60000;
  // Name, Untertitel, Logo der Con (Orga › Con). Der Server schreibt sie schon ins HTML; hier nur Änderungen nachziehen.
  let conName = 'Spieltisch-Pinnwand'; // i18n-ok: Vorgabe bis der Name da ist
  /* ---------- Farbschema der Con ---------- */
  const themeIcon = t => '/c/' + SLUG + '/icon.svg?t=' + encodeURIComponent(t || 'gruen');
  let savedTheme = (document.getElementById('con-theme') || {}).dataset?.themeKey || 'gruen', themeReq = 0;
  async function applyScheme(t){
    t = t || 'gruen'; const st = document.getElementById('con-theme'); if (!st || st.dataset.themeKey === t) return;
    const n = ++themeReq;
    try {
      const css = await (await fetch('/c/' + SLUG + '/theme.css?t=' + encodeURIComponent(t), { cache: 'no-cache' })).text();
      if (n !== themeReq) return;
      st.textContent = css; st.dataset.themeKey = t;
      const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || meta.content;
      const img = $('con-logo'); if (!img.classList.contains('logo-custom')) img.src = themeIcon(t);
      const fav = document.querySelector('link[rel="icon"]'); if (fav && !(lastLook && lastLook.faviconUrl)) fav.setAttribute('href', themeIcon(t));
    } catch (_) { /* bleibt beim bisherigen Schema */ }
  }
  let lastLook = null;
  function applyLook(look){
    if (!look || !look.name) return;
    conName = look.name;
    applyModules();
    $('con-name').textContent = look.name; $('con-tagline').textContent = look.untertitel || ''; $('con-tagline').hidden = !look.untertitel;
    $('con-over-h').textContent = tf('Die {*} ist vorbei', look.name); $('stats-sub').textContent = look.name;
    document.title = look.name + ' · ' + T('Spieltische');
    lastLook = look; applyFields(look.felder); if (look.quick) renderPresets(look.quick);
    if (look.theme) { savedTheme = look.theme; applyScheme(look.theme); }
    const img = $('con-logo');
    if (look.logoUrl) { if (img.getAttribute('src') !== look.logoUrl) img.src = look.logoUrl; img.classList.add('logo-custom'); img.alt = look.name; }
    else if (img.classList.contains('logo-custom')) { img.classList.remove('logo-custom'); img.src = themeIcon(look.theme || savedTheme); }
    // Favicon der Con (Verwaltung › Con › Name & Aussehen); leer = Standardsymbol
    const fav = document.querySelector('link[rel="icon"]'), want = look.faviconUrl || themeIcon(look.theme || savedTheme);
    if (fav && fav.getAttribute('href') !== want) { fav.setAttribute('href', want); if (look.faviconUrl) fav.removeAttribute('type'); else fav.setAttribute('type', 'image/svg+xml'); }
  }
  $('stats-sub').textContent = conName;
  function applyEventInfo(info){
    if (!info) return;
    eventInfo = info;
    // Wie man wieder reinkommt, hängt am Zugang – bis er feststeht, bleibt die Stelle leer (kein falscher Text beim Laden)
    $('foot-relogin').textContent = T(info.boardClosed ? 'Klappt das nicht (neues Handy, privater Tab, im WhatsApp-Browser geöffnet), meldest du dich über den Link aus deiner Zugangs-Mail oder mit Benutzername und Passwort wieder an.' : 'Klappt das nicht (neues Handy, privater Tab, im WhatsApp-Browser geöffnet), meldest du dich mit Name und PIN wieder an.');
    setZone(info.timeZone); setRooms(info.rooms); setSpots(info.spots); setDays(info.days); applyLook(info.look); if (info.infos && !boardSeen) INFOS = {meldungen: info.infos.meldungen || [], essen: info.infos.essen || {}, plan: info.infos.plan || null, menu: info.infos.menu || {}, cooking: info.infos.cooking || null, programm: info.infos.programm || []};
    if (info.url) APP_URL = info.url;
    conOver = Date.now() >= overAt(info); // Sonntag eine Stunde nach Con-Ende (So 13:00)
    document.body.classList.toggle('over', conOver);
    $('con-over').hidden = !conOver;
    if (loaded) render();
    if (conOver && modOn('statistik') && !statsAutoOpened) { statsAutoOpened = true; whenModule('statistik', m => { if (!anyOpen()) m.open(); }); } // einmal pro Seitenaufruf
  }
  call('getEventInfo').then(applyEventInfo).catch(() => {});
  $('over-stats').addEventListener('click', () => modCall('statistik', 'open'));

  /* ---------- Orga-Modus ---------- */
  // Die Leiste oben (leiste.js) zeigt Verwaltung, Anmeldungen, Pinnwand und „Beenden“; hier nur der Knopf „Admin-Anmeldung“ unten.
  function renderOrgaBar(){ $('open-admin').hidden = !!adminKey; window.cvLeiste?.sync(); }
  /* ---------- Admin-Anmeldung auf der Pinnwand ---------- */
  $('open-admin').addEventListener('click', () => { $('admin-error').textContent = ''; $('admin-pw').value = ''; $('admin-code').value = ''; $('admin-code-f').hidden = true;
    let u = ''; try { u = localStorage.getItem('cv.adminUser') || ''; } catch (_) {}
    $('admin-user').value = u; $('adminmodal').showModal(); (u ? $('admin-pw') : $('admin-user')).focus(); });
  $('adminform').addEventListener('submit', async ev => {
    ev.preventDefault(); const b = $('admin-go'); $('admin-error').textContent = '';
    if (!$('admin-pw').value) { $('admin-error').textContent = T('Bitte das Passwort eingeben.'); return $('admin-pw').focus(); }
    b.disabled = true;
    try {
      const r = await backend.adminLogin($('admin-pw').value, $('admin-code').value.trim(), $('admin-user').value.trim());
      if (r === 'need2fa') { $('admin-code-f').hidden = false; $('admin-code').focus(); return; }
      adminKey = 'admin'; ls.set(KEY_ADMIN, ''); $('adminmodal').close(); clearCache(); lastJson = ''; if (gateShown) { location.reload(); return; } renderOrgaBar(); syncAddress(true);
      await refresh(); toast(T(r === 'recovered' ? 'Angemeldet mit dem Wiederherstellungscode. Die Zwei-Faktor-Anmeldung ist jetzt aus. Bitte richte sie auf der Startseite unter Einstellungen › Zugang & Konten › Dein Admin-Zugang neu ein.' : 'Als Admin angemeldet. Oben in der Leiste geht es zur Verwaltung.'), false, r === 'recovered' ? 9000 : 5000);
    } catch (e) { $('admin-error').textContent = T(e.message); }
    finally { b.disabled = false; }
  });
  async function enableAdmin(key){
    let ok = false;
    try { ok = await call('checkAdmin', key); } catch (_) {}
    if (!ok) { toast(T('Dieser Orga-Link ist ungültig.'), true); return; }
    adminKey = key; ls.set(KEY_ADMIN, key); clearCache(); lastJson = '';
    // Entwurf: Ohne Zugang kamen weder Name noch Tage der Con mit – mit Zugang einmal neu laden
    if (!gotServer && ls.get(KEY_ADMIN) === key) { location.reload(); return; }
    renderOrgaBar(); syncAddress(true);
    await refresh(); toast(T('Orga-Modus aktiv: Du kannst alle Tische verwalten.'), false, 5000);
  }
  addEventListener('cv-leiste-ende', async ev => { // „Abmelden“ bzw. „Beenden“ in der Leiste
    ev.preventDefault(); const isAdmin = backend.isAdminSession();
    if (!(await confirmDialog(T(isAdmin ? 'Admin-Modus beenden?' : 'Orga-Modus beenden?'), T(isAdmin ? 'Danach bist du auf diesem Gerät nicht mehr als Admin angemeldet, auch nicht auf der Startseite.' : 'Auf diesem Gerät kannst du danach nur noch deine eigenen Tische verwalten. Mit dem Orga-Link lässt sich der Modus jederzeit wieder einschalten.'), T('Beenden')))) return;
    if (isAdmin) await backend.adminLogout();
    adminKey = ''; ls.set(KEY_ADMIN, ''); backend.orgaExit(); clearCache(); lastJson = ''; renderOrgaBar(); syncAddress(true); await refresh(); toast(T(isAdmin ? 'Als Admin abgemeldet' : 'Orga-Modus beendet'));
  });
  /* ---------- Hell / Dunkel ---------- */
  window.addEventListener('cv-theme-change', e => toast(e.detail));

  function fmtWhen(ms){
    if (!ms) return '';
    const p = conParts(ms);
    return (window.CV ? window.CV.clock : s => s)(SHORT[WD_KEY[p.weekday]] + ' ' + p.day + '.' + p.month + '. ' + p.hour + ':' + p.minute);
  }
  function pinInput(label, ph){
    const i = el('input', 'pin-input'); i.type = PIN_TYPE; i.inputMode = 'numeric'; i.maxLength = 4; i.placeholder = ph || 'PIN'; if (ph) i.classList.add('pin-ph'); i.autocomplete = 'off'; i.setAttribute('aria-label', label); return i;
  }
  if (adminKey) call('checkAdmin', adminKey).then(ok => { if (!ok) { adminKey = ''; ls.set(KEY_ADMIN, ''); clearCache(); renderOrgaBar(); lastJson = ''; if (paramsDone) syncAddress(true); refresh(); } }).catch(() => {});
  renderOrgaBar();
  /* ---------- Wiedererkennung per Name + PIN ---------- */
  const KEY_PINS = KP + 'pinNames';
  let pinMissing = [], afterRecover = null, takeOver = ''; // takeOver: Name, dessen Einträge „ohne Handy“ der Dialog gerade übernimmt
  const pinKnown = name => backend.knowsName(name);
  const rememberPin = name => { const l = readJson(KEY_PINS, []); if (!l.includes(nameKey(name))) { l.push(nameKey(name)); ls.set(KEY_PINS, JSON.stringify(l)); } };
  const myNames = () => backend.myPeople().map(p => p.name);
  /** Eigene Namen, die sich mit PIN anmelden. Wer ein Konto hat, braucht keine: Der Server nimmt dann nur Link oder Passwort. */
  const pinNames = () => myNames().filter(n => backend.usesPin(n));
  /** Name zum Vorbelegen: der zuletzt benutzte, wenn er zu diesem Gerät gehört – sonst die angemeldete Person (mit Konto zuerst). */
  function defaultName(){
    const mine = backend.myPeople(), last = ls.get(KEY_NAME) || '';
    if (!mine.length) return closedBoard() ? '' : last;
    if (last && mine.some(p => nameKey(p.name) === nameKey(last))) return mine.find(p => nameKey(p.name) === nameKey(last)).name;
    return mine[0].name;
  }
  /** Geschlossene Pinnwand, niemand angemeldet: statt Name + PIN ein Knopf zum Anmelden. */
  function loginPrompt(box, what){
    const b = el('button', 'btn btn-soft btn-sm', T('Anmelden')); b.type = 'button';
    b.addEventListener('click', () => { const d = box.closest('dialog'); if (d && d.open) d.close(); openDevice(T('Diese Pinnwand ist nur für angemeldete Teilnehmende. Öffne den Link aus deiner Zugangs-Mail oder lass dir hier einen neuen schicken.')); });
    box.append(el('p', 'help', tf('{*} geht mit deinem Konto: bitte zuerst anmelden.', what)), b);
  }
  // Welche eigenen Namen haben schon eine PIN? (nach jedem Laden einmal abgleichen)
  let pinSyncedFor = '';
  async function syncPins(){
    const names = pinNames(), sig = token + '|' + names.map(nameKey).sort().join(',');
    if (!names.length || sig === pinSyncedFor) { if (!names.length) pinMissing = []; return; }
    pinSyncedFor = sig;
    try {
      const withPin = await call('myPinNames', names, auth());
      withPin.forEach(rememberPin);
      pinMissing = names.filter(n => !withPin.some(w => nameKey(w) === nameKey(n)));
      renderNextUp();
    } catch (_) {}
  }
  /* ---------- Namen: Vor- + Nachname („Anna Al.“), nur Nicknamen oder frei – je nach Einstellung der Con ---------- */
  const nameMode = () => backend.nameMode();
  /** Beschriftungen der Namensfelder an die Regel der Con anpassen. */
  function applyNameMode(){
    const m = nameMode();
    for (const id of ['ersteller', 'joinname']) {
      const lab = $(id + '-l'), inp = $(id), lastF = $(id + '-last-f'), help = $(id + '-help'), nickL = $(id === 'ersteller' ? 'erstellernick' : 'joinnick');
      lastF.hidden = m !== 'voll';
      lab.textContent = T(m === 'voll' ? 'Vorname' : m === 'nick' ? 'Dein Nickname' : 'Dein Name');
      inp.maxLength = m === 'voll' ? 20 : 12;
      inp.placeholder = T(m === 'voll' ? 'z. B. Anna' : m === 'nick' ? 'z. B. Hobbit (max. 12 Zeichen)' : 'z. B. Chris S. (max. 12 Zeichen)');
      help.hidden = m !== 'voll'; help.textContent = T('Auf der Pinnwand steht dann z. B. „Anna Al.“: Vorname und die ersten Buchstaben des Nachnamens.');
      // Nur Nicknamen: der Nickname ist schon der Name – kein zweites Feld
      nickL.hidden = m === 'nick'; nickL.previousElementSibling.hidden = m === 'nick';
    }
    $('rec-name').placeholder = T(m === 'voll' ? 'Vorname' : m === 'nick' ? 'Dein Nickname' : 'Dein Name');
    $('rec-name').setAttribute('aria-label', $('rec-name').placeholder);
    $('rec-name-last').hidden = m !== 'voll'; $('rec-name').parentElement.classList.toggle('full', m === 'voll');
    $('people-last-f').hidden = m !== 'voll' || closedBoard();
  }
  /** Eigene Person (auf diesem Gerät) mit Vor- und Nachnamen in die Felder schreiben – sonst den Pinnwand-Namen. */
  function prefillWho(id, name){
    const p = name ? backend.myPeople().find(x => nameKey(x.name) === nameKey(name)) : null, last = $(id + '-last');
    if (nameMode() === 'voll' && p && p.firstName) { $(id).value = p.firstName; if (last) last.value = p.lastName; }
    else { $(id).value = name || ''; if (last) last.value = ''; }
  }
  /**
   * Pinnwand-Name aus den Feldern: Vor- + Nachname → „Anna Al.“ (der Server kennt vorhandene Personen und Gleichstände),
   * sonst der eingegebene Name. Ohne Nachnamen geht nur ein schon bekannter Pinnwand-Name (z. B. vorbelegt).
   */
  async function whoName(id, anyKnown){
    const first = $(id).value.trim().replace(/\s+/g, ' '), lastEl = $(id + '-last'), last = lastEl ? lastEl.value.trim().replace(/\s+/g, ' ') : '';
    if (nameMode() !== 'voll') return first;
    if (!first) { $(id).focus(); throw new Error(T('Bitte deinen Vornamen eingeben.')); }
    if (!last) {
      if (myNames().some(n => nameKey(n) === nameKey(first)) || anyKnown) return first;
      if (lastEl) lastEl.focus();
      throw new Error(T('Bitte gib auch deinen Nachnamen ein. Auf der Pinnwand steht dann dein Vorname mit den ersten Buchstaben des Nachnamens, z. B. „Anna Al.“.'));
    }
    return backend.resolveName(first, last);
  }
  /** Gehört der eingetragene Name schon zu diesem Gerät (dann keine PIN-Abfrage)? */
  function knownWho(id){
    const first = $(id).value.trim(), lastEl = $(id + '-last'), last = lastEl && !lastEl.closest('[hidden]') ? lastEl.value.trim() : '';
    if (!first) return false;
    if (last) return backend.myPeople().some(p => p.firstName && nameKey(p.firstName) === nameKey(first) && nameKey(p.lastName) === nameKey(last));
    return pinKnown(first);
  }
  function syncPinField(inputId, fieldId){ $(fieldId).hidden = knownWho(inputId); }
  for (const [id, f] of [['joinname', 'join-pin-f'], ['ersteller', 'ersteller-pin-f']]) {
    $(id).addEventListener('input', () => syncPinField(id, f));
    $(id + '-last').addEventListener('input', () => syncPinField(id, f));
  }
  const WEAK = ['2580', '0852', '1004', '2000', '6969', '1122', '2026', '1230', '0007', '4321'];
  function weakPin(p){
    const d = p.split('').map(Number);
    return d.every(x => x === d[0]) || d.every((x, i) => !i || x === d[i-1] + 1) || d.every((x, i) => !i || x === d[i-1] - 1) || (d[0] === d[2] && d[1] === d[3]) || WEAK.includes(p);
  }
  const WEAK_MSG = 'Diese PIN ist zu leicht zu erraten (z. B. 1234, 0000, 1212). Bitte eine andere wählen.'; // i18n-ok: wird bei der Anzeige mit T() übersetzt
  const pinValue = (inputId, fieldId) => {
    if ($(fieldId).hidden) return '';
    const v = $(inputId).value.trim();
    if (!/^\d{4}$/.test(v)) { $(inputId).focus(); throw new Error(T('Bitte wähle eine PIN aus genau 4 Ziffern. Damit erkennt dich die Pinnwand auf jedem Gerät wieder.')); }
    if (weakPin(v)) { $(inputId).focus(); $(inputId).select(); throw new Error(WEAK_MSG); }
    return v;
  };

  function renderPinList(withPin){
    const names = pinNames(), list = $('pin-list'); list.replaceChildren();
    $('pin-mine').hidden = !names.length;
    names.forEach(n => {
      const has = withPin.some(w => nameKey(w) === nameKey(n)), row = el('div', 'pin-row');
      const info = el('div'); info.append(el('b', null, n), el('small', has ? 'ok' : 'miss', T(has ? '✓ PIN festgelegt' : 'Noch keine PIN. Bitte lege eine fest.')));
      const tg = btn(T(has ? 'Ändern' : 'Festlegen'), has ? 'btn-ghost btn-sm' : 'btn-primary btn-sm', () => { ed.hidden = !ed.hidden; if (!ed.hidden) inp.focus(); });
      const ed = el('div', 'pin-edit'); ed.hidden = has;
      const inp = el('input', 'pin-input'); inp.type = PIN_TYPE; inp.inputMode = 'numeric'; inp.maxLength = 4; inp.placeholder = '····'; inp.autocomplete = 'off'; inp.setAttribute('aria-label', tf('Neue PIN für {*}', n));
      const save = btn(T('PIN speichern'), 'btn-soft btn-sm', async () => {
        $('rec-error').textContent = '';
        try { await call('changePin', n, inp.value.trim(), auth()); rememberPin(n); pinMissing = pinMissing.filter(x => nameKey(x) !== nameKey(n)); toast(tf('PIN für „{*}“ gespeichert. Merk sie dir gut!', n)); renderNextUp(); renderPinList(withPin.concat([n])); }
        catch (e) { $('rec-error').textContent = T(e.message); }
      });
      ed.append(inp, save); row.append(info, tg, ed);
      // Freiwillige E-Mail nur für „PIN vergessen“ (sieht niemand, auch nicht die Orga)
      const mail = el('div', 'pin-edit'); const mi = el('input'); mi.type = 'email'; mi.placeholder = T('E-Mail für „PIN vergessen“ (optional)'); mi.autocomplete = 'email'; mi.setAttribute('aria-label', tf('E-Mail für {*}', n));
      mi.style.cssText = 'flex:1;min-width:0;min-height:42px;border-radius:10px;border:1px solid var(--border-strong);background:var(--field);color:var(--text);padding:6px 10px;font-size:16px';
      const ms = btn(T('Speichern'), 'btn-ghost btn-sm', async () => {
        $('rec-error').textContent = '';
        try { const r = await backend.setEmail(n, mi.value.trim()); toast(T(r.hasEmail ? (r.mailReady ? 'E-Mail gespeichert. Damit kannst du eine vergessene PIN selbst zurücksetzen.' : 'E-Mail gespeichert. Der Versand ist noch nicht eingerichtet; bis dahin hilft die Orga.') : 'E-Mail entfernt.'), false, 6000); }
        catch (e) { $('rec-error').textContent = T(e.message); }
      });
      mail.append(mi, ms); row.append(mail); list.append(row);
    });
  }
  async function openDevice(intro, prefillName, claim){
    const has = anyMine() || myNames().length > 0, acc = !!backend.account(); // has: auf diesem Gerät ist jemand angemeldet (auch ohne Partie)
    takeOver = claim ? prefillName : ''; $('devicemodal').classList.toggle('claiming', !!claim);
    $('rec-go').textContent = T(claim ? 'PIN festlegen und übernehmen' : 'Wiedererkennen'); $('rec-forgot').hidden = !!claim;
    $('device-h').textContent = prefillName ? tf('Bist du {*}?', prefillName) : T(acc ? 'Konto & Benachrichtigungen' : pinNames().length ? 'PIN & Benachrichtigungen' : has ? 'Benachrichtigungen' : 'Schon eingetragen?');
    $('device-sub').textContent = intro || (prefillName ? tf('Dann gib deine PIN ein. Danach bist du auf diesem Gerät wieder {*}.', prefillName)
      : [has && myNames().length ? tf('Angemeldet als {*}.', myNames().join(', ')).replace(/\.\.$/, '.') : '', acc ? T('Dein Zugang gilt auf allen Geräten und für alle Cons.') : has ? '' : onlyAccounts() ? T('Diese Pinnwand ist nur für angemeldete Teilnehmende.') : T('Mit deinem Konto, oder ohne Konto mit Name und PIN.')].filter(Boolean).join(' '));
    applyNameMode(); $('rec-error').textContent = ''; $('rec-name').value = prefillName || ''; $('rec-name-last').value = ''; $('rec-pin').value = '';
    $('pin-recover').hidden = (has || acc) && !prefillName; $('rec-closed').hidden = !!prefillName || !onlyAccounts(); $('pin-orga').hidden = !adminKey; $('pin-mine').hidden = true;
    if (!$('devicemodal').open) $('devicemodal').showModal();
    renderPushSec(); renderAccountSec();
    if (!$('pin-recover').hidden) (prefillName ? $('rec-pin') : onlyAccounts() && !$('acct-login').hidden ? $('acct-user') : $('rec-name')).focus();
    if (has && !prefillName) { renderPinList([]); try { renderPinList(await call('myPinNames', myNames(), auth())); } catch (_) {} }
  }
  // Namen gehört einem anderen Gerät → „Bist du …?“ anbieten; nach Erfolg wird die Aktion wiederholt.
  // „Ohne Handy eingetragen“ → mit eigener PIN übernehmen. getPin liefert die PIN aus dem jeweiligen Formular.
  async function askClaim(name, getPin, retry, showErr){
    if (!(await confirmDialog(tf('Bist du {*}?', name), tf('„{*}“ wurde ohne Handy eingetragen, z. B. vom Ersteller eines Tisches.\n\nBist du das? Dann übernimmst du diese Einträge auf dein Handy und legst dabei deine PIN fest.', name), T('Ja, das bin ich'), false, T('Nein, anderer Name')))) {
      showErr(tf('Bitte wähle einen anderen Namen, z. B. „{*} P.“.', name)); return;
    }
    let pin = '';
    try { pin = getPin(); } catch (e) { showErr(T(e.message)); return; }
    if (!/^\d{4}$/.test(pin)) { showErr(T('Bitte gib zuerst deine neue PIN (4 Ziffern) ein und tippe dann noch einmal.')); return; }
    if (weakPin(pin)) { showErr(WEAK_MSG); return; }
    try { await claimEntries(name, pin); if (retry) retry(); } catch (e) { showErr(T(e.message)); }
  }
  /** Einträge „ohne Handy“ übernehmen und dabei die PIN festlegen. */
  async function claimEntries(name, pin){
    const r = await call('claimManualEntries', name, pin, auth());
    rememberPin(r.name); ls.set(KEY_NAME, r.name); lastJson = ''; await refresh();
    toast(r.count === 1 ? tf('Willkommen, {*}! Dein Eintrag ist jetzt auf diesem Handy.', r.name) : tf('Willkommen, {*}! Deine {*} Einträge sind jetzt auf diesem Handy.', r.name, r.count), false, 6000);
    $('joinpin').value = ''; $('erstellerpin').value = ''; syncPinField('joinname', 'join-pin-f'); syncPinField('ersteller', 'ersteller-pin-f');
  }
  /** „Wiedererkennung & PIN“ gleich zum Übernehmen öffnen: Name steht schon drin, es fehlt nur die neue PIN. */
  function askTakeOver(name, retry){
    afterRecover = retry || null;
    openDevice(tf('„{*}“ wurde ohne Handy eingetragen. Bist du das? Dann lege jetzt deine PIN fest (4 Ziffern), danach gehören die Einträge dir.', name), name, true);
  }
  function askPin(name, retry, intro){ afterRecover = retry || null; openDevice(intro || null, name); }
  $('devicemodal').addEventListener('close', () => { if (!recovering) afterRecover = null; });
  let recovering = false;
  $('rec-pin').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('rec-go').click(); } });
  $('rec-go').addEventListener('click', single(async () => {
    document.querySelector('#pin-recover .recrow').before($('rec-error')); $('rec-error').textContent = '';
    const pin = $('rec-pin').value.trim();
    let name;
    { const f = $('rec-name'), l = $('rec-name-last'), w = f.value.trim().split(/\s+/); // Vor- und Nachname zusammen im ersten Feld: aufteilen
      if (l && !l.hidden && !l.value.trim() && w.length > 1 && !myNames().some(n => nameKey(n) === nameKey(f.value))) { l.value = w.pop(); f.value = w.join(' '); } }
    try { name = await whoName('rec-name', true); } catch (e) { $('rec-error').textContent = T(e.message); return; }
    if (!name) { $('rec-error').textContent = T('Bitte deinen Namen eingeben.'); $('rec-name').focus(); return; }
    if (!/^\d{4}$/.test(pin)) { $('rec-error').textContent = T('Die PIN hat genau 4 Ziffern.'); $('rec-pin').focus(); return; }
    const claim = takeOver && nameKey(name) === nameKey(takeOver);
    if (claim && weakPin(pin)) { $('rec-error').textContent = T(WEAK_MSG); $('rec-pin').select(); return; }
    const b = $('rec-go'); b.disabled = true; b.classList.add('loading');
    try {
      if (claim) {
        await claimEntries(name, pin);
        recovering = true; const again = afterRecover; afterRecover = null; $('devicemodal').close(); recovering = false;
        if (again) again();
        return;
      }
      const res = await call('recoverByPin', name, pin);
      recovering = true; const retry = afterRecover; afterRecover = null;
      $('devicemodal').close(); recovering = false;
      rememberPin(res.name); ls.set(KEY_NAME, res.name);
      lastJson = ''; clearCache(); await refresh(); toast(tf('Willkommen, {*}! Du bist auf diesem Gerät angemeldet.', res.name), false, 5000);
      if (!retry) offerPush(false);
      // Die PIN ist bekannt: PIN-Felder ausblenden und leeren, dann die ursprüngliche Aktion wiederholen.
      $('joinpin').value = ''; $('erstellerpin').value = '';
      syncPinField('joinname', 'join-pin-f'); syncPinField('ersteller', 'ersteller-pin-f');
      if (retry) retry();
    } catch (e) {
      if (e.data && e.data.claimName) {
        const retry = afterRecover; afterRecover = null; recovering = true; $('devicemodal').close(); recovering = false;
        askClaim(e.data.claimName, () => pin, retry, m => toast(m, true));
      } else { $('rec-error').textContent = T(e.message); $('rec-pin').select(); }
    }
    finally { b.disabled = false; b.classList.remove('loading'); }
  }));
  $('orga-pin-go').addEventListener('click', () => { location.href = VW + '#personen'; });
  /* ---------- PIN vergessen: Link per E-Mail ---------- */
  $('rec-forgot').addEventListener('click', single(async () => {
    let name = '';
    try { name = await whoName('rec-name', true); } catch (_) { /* unten */ }
    if (!name) { $('rec-error').textContent = T('Bitte zuerst deinen Namen eintragen, dann noch einmal auf „PIN vergessen?“ tippen.'); $('rec-name').focus(); return; }
    try { const r = await backend.requestReset(name); $('rec-error').textContent = ''; await confirmDialog(T('PIN vergessen'), T(r.message), T('OK'), false, ''); }
    catch (e) { $('rec-error').textContent = T(e.message); }
  }));
  // Alte Lesezeichen …#einstellungen führen zur Verwaltungsseite; …#spiele öffnet Spiele & Flohmarkt
  if (location.hash === '#einstellungen') {
    if (adminKey) location.replace(VW);
    else try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
  }
  /** …#anmelden (Link aus „Meine Anmeldung“): Fenster zum Einloggen öffnen, sobald die Pinnwand bzw. die Zugangsseite steht. */
  function loginFromHash(){
    if (location.hash !== '#anmelden') return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    if (!backend.account()) openDevice();
  }
  // Aus der Push-Nachricht „Mitteilung der Orga“: Infos öffnen
  const infosFromHash = () => { if (location.hash !== '#infos') return; try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {} setTimeout(() => openInfos(), 400); };
  infosFromHash(); window.addEventListener('hashchange', infosFromHash); // auch bei schon offener Pinnwand
  if (location.hash === '#spiele') {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    whenModule('spiele', m => setTimeout(() => m.openGames(), 300));
  }
  // Link aus der Mail: …/c/<kürzel>#reset=<token> → neue PIN festlegen
  (async () => {
    const m = location.hash.match(/^#reset=([\w-]{20,})$/); if (!m) return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    const d = el('dialog'); d.setAttribute('aria-label', T('Neue PIN'));
    const f = el('form'); f.noValidate = true; f.style.cssText = 'display:grid;gap:12px;padding:18px';
    const err = el('div', 'err'); const inp = pinInput(T('Neue PIN'), T('Neue PIN'));
    inp.style.cssText = 'min-height:46px;border-radius:12px;border:1px solid var(--border-strong);background:var(--field);color:var(--text);padding:10px 12px;font-size:20px';
    const ok = el('button', 'btn btn-primary', T('PIN speichern')); ok.type = 'submit';
    f.append(el('h2', null, T('Neue PIN festlegen')), el('p', 'help', T('4 Ziffern, nicht zu leicht zu erraten. Danach bist du auf diesem Gerät angemeldet; andere Geräte melden sich mit der neuen PIN neu an.')), err, inp, ok);
    f.addEventListener('submit', async ev => {
      ev.preventDefault(); err.textContent = ''; ok.disabled = true;
      try { const p = await backend.confirmReset(m[1], inp.value.trim()); d.close(); lastJson = ''; clearCache(); await refresh(); toast(tf('Neue PIN gespeichert. Willkommen zurück, {*}!', p.name), false, 6000); }
      catch (e) { err.textContent = T(e.message); } finally { ok.disabled = false; }
    });
    d.append(f); document.body.append(d); d.showModal(); inp.focus();
  })();

  /* ---------- Konto: Benutzername + Passwort (gilt für alle Cons dieses Geräts) ---------- */
  let notHereMsg = '';
  const acctErr = m => { $('rec-error').textContent = m || ''; };
  async function accountDone(r, how){
    // Neues Passwort bei eingeschalteter Zwei-Faktor-Anmeldung: jetzt normal anmelden, mit Code
    if (r.need2fa) {
      lastJson = ''; clearCache(); await refresh(); openDevice();
      if (backend.account()) { toast(T('Passwort gespeichert. Zum Anmelden erst das andere Konto auf diesem Gerät abmelden.'), false, 9000); return; }
      $('acct-user').value = r.username; $('acct-code').hidden = false;
      acctErr(T('Passwort gespeichert. Jetzt mit dem neuen Passwort und dem Code aus deiner Authenticator-App anmelden.')); $('acct-pw').focus(); return;
    }
    if (r.recovered) toast(T('Mit dem Wiederherstellungscode angemeldet. Die Zwei-Faktor-Anmeldung ist jetzt aus. Bitte richte sie unter „Dein Konto“ neu ein.'), false, 9000);
    if (r.account && r.account.pending) { if ($('devicemodal').open) $('devicemodal').close(); return accountTfaRequired(); }
    notHereMsg = r.notHere || '';
    if ($('devicemodal').open) $('devicemodal').close();
    lastJson = ''; clearCache(); await refresh();
    if (r.person) { const n = r.person.person.name; ls.set(KEY_NAME, n); toast(tf('{*}, {*}! Du bist auf diesem Gerät angemeldet.', how || T('Willkommen'), n), false, 5000); offerPush(false); }
    else if (notHereMsg) await confirmDialog(T('Angemeldet'), T(notHereMsg), T('OK'), false, '');
  }
  $('acct-pw').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('acct-go').click(); } });
  $('acct-code').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('acct-go').click(); } });
  $('acct-via-out').addEventListener('click', async () => {
    if (!(await confirmDialog(T('Auf diesem Gerät abmelden?'), T('Wieder rein geht es über „Meine Anmeldung“ oder mit einem Anmelde-Link per Mail.'), T('Abmelden')))) return;
    await backend.accountLogout(); lastJson = ''; clearCache(); await refresh(); if ($('devicemodal').open) openDevice(); toast(T('Abgemeldet.'));
  });
  $('acct-go').addEventListener('click', async () => {
    acctErr(''); const b = $('acct-go'), u = $('acct-user').value.trim(), pw = $('acct-pw').value;
    if (!u) { acctErr(T('Bitte den Benutzernamen oder deine E-Mail-Adresse eingeben.')); $('acct-user').focus(); return; }
    const pasted = u.match(/#konto=([\w-]{20,})/); if (pasted) { $('acct-user').value = ''; await openLink(pasted[1]); return; } // Link eingefügt (App auf dem Startbildschirm)
    if (!pw) { acctErr(T('Bitte das Passwort eingeben. Kein Passwort? Dann lass dir unten einen Anmelde-Link schicken.')); $('acct-pw').focus(); return; }
    b.disabled = true; b.classList.add('loading');
    try {
      const r = await backend.accountLogin(u, pw, $('acct-code').hidden ? '' : $('acct-code').value.trim());
      if (r.need2fa) { $('acct-code').hidden = false; $('acct-code').focus(); acctErr(T('Bitte noch den Code aus deiner Authenticator-App eingeben.')); return; }
      $('acct-pw').value = ''; $('acct-code').value = ''; $('acct-code').hidden = true;
      await accountDone(r);
    } catch (e) { acctErr(T(e.message)); }
    finally { b.disabled = false; b.classList.remove('loading'); }
  });
  $('acct-forgot').addEventListener('click', async () => {
    const u = $('acct-user').value.trim();
    if (!u) { acctErr(T('Bitte zuerst oben deine E-Mail-Adresse oder deinen Benutzernamen eintragen.')); $('acct-user').focus(); return; }
    try { const r = await backend.accountForgot(u); acctErr(''); await confirmDialog(T('Anmelde-Link'), T(r.message) + ' ' + T('Kommt nichts an? Dann bei der Orga melden, sie kann dir einen neuen Zugang geben.'), T('OK'), false, ''); }
    catch (e) { acctErr(T(e.message)); }
  });
  /** Eigener Dialog für Passwort festlegen / Zwei-Faktor. */
  function acctDialog(title, ...kids){
    const d = el('dialog'); d.setAttribute('aria-label', title);
    const box = el('div'); box.style.cssText = 'display:grid;gap:12px;padding:18px;max-width:520px';
    const x = el('button', 'x'); x.type = 'button'; x.setAttribute('aria-label', T('Schließen')); x.append(icon('x')); x.addEventListener('click', () => d.close());
    const head = el('div', 'dlg-h'), hw = el('div'); hw.style.flex = '1'; hw.append(el('h2', null, title)); head.append(hw, x);
    box.append(...kids); d.append(head, box); document.body.append(d); d.addEventListener('close', () => d.remove()); d.showModal();
    return d;
  }
  async function accountTfaRequired(){
    const { tfaSetup } = await import('/zwei-faktor.js');
    let d;
    const post = (path, body) => backend.accountApi(path.replace(/^admin\//, ''), body);
    d = acctDialog(T('Zwei-Faktor einrichten'),
      el('p', 'help', T('Auf dieser Seite ist die Zwei-Faktor-Anmeldung Pflicht. Richte sie einmal ein. Danach fragt die Anmeldung zusätzlich nach dem Code aus deiner Authenticator-App.')),
      tfaSetup({ post, toast: m => toast(m), instance: (backend.board && backend.board.con && backend.board.con.name) || '', onDone: async () => {
        const a = backend.account(); if (a) { a.pending = false; ls.set('cv.account', JSON.stringify(a)); }
        d.close(); notHereMsg = (await backend.accountSync()) || ''; lastJson = ''; clearCache(); await refresh();
        toast(notHereMsg ? T(notHereMsg) : T('Zwei-Faktor ist eingerichtet. Du bist angemeldet.'), !!notHereMsg, 6000);
      } }));
  }
  /** „Dein Konto“ im Dialog PIN & Benachrichtigungen */
  async function renderAccountSec(){
    const a = backend.account();
    const via = !a && backend.myPeople().some(p => p.account); // über „Meine Anmeldung“ hereingekommen: angemeldet, nur ohne eigene Konto-Sitzung
    $('acct-login').hidden = !!a || via; $('acct-via').hidden = !via; $('acct-sec').hidden = !a; $('acct-app').hidden = !standalone();
    if (!a) return;
    const body = $('acct-body'); body.replaceChildren(el('p', 'help', T('Lädt …')));
    let info;
    try { info = await backend.accountApi(''); } catch (e) { body.replaceChildren(el('p', 'help', T(e.message))); renderAccountSecLoggedOut(); return; }
    const btn2 = (t, cls, fn) => { const b = el('button', 'btn btn-sm ' + cls, t); b.type = 'button'; b.addEventListener('click', () => fn(b)); return b; };
    const row = el('div'); row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap';
    const pwBox = el('div'); pwBox.hidden = true; pwBox.style.cssText = 'display:grid;gap:8px';
    const cur = el('input', 'acct-in'), n1 = el('input', 'acct-in');
    cur.type = n1.type = 'password'; cur.placeholder = T('Bisheriges Passwort'); n1.placeholder = T('Neues Passwort (mind. 8 Zeichen)'); cur.autocomplete = 'current-password'; n1.autocomplete = 'new-password';
    const hasPw = info.password !== false; cur.hidden = !hasPw;
    pwBox.append(el('div', 'acct-row'), btn2(T('Neues Passwort speichern'), 'btn-primary', async b => {
      b.disabled = true; try { await backend.accountApi('passwort', { current: cur.value, password: n1.value }); cur.value = n1.value = ''; pwBox.hidden = true; toast(hasPw ? T('Passwort geändert. Andere Geräte melden sich neu an.') : tf('Passwort festgelegt. Anmelden geht jetzt auch mit „{*}“ und Passwort.', info.username), false, 6000); if (!hasPw) renderAccountSec(); } catch (e) { toast(T(e.message), true, 6000); } finally { b.disabled = false; }
    }));
    pwBox.firstChild.append(cur, n1);
    row.append(btn2(hasPw ? T('Passwort ändern') : T('Passwort festlegen'), 'btn-soft', () => { pwBox.hidden = !pwBox.hidden; if (!pwBox.hidden) (hasPw ? cur : n1).focus(); }));
    row.append(btn2(T('Meine Daten anfordern'), 'btn-soft', async () => {
      if (!(await confirmDialog(T('Meine Daten anfordern'), tf('Du bekommst eine Mail mit allem, was zu dir gespeichert ist: Anmeldungen, Pinnwand und Konto. Sie geht nur an {*}.', info.email), T('Anfordern')))) return;
      try { toast(T((await backend.accountApi('auskunft', {})).message), false, 9000); } catch (e) { toast(T(e.message), true, 8000); }
    }));
    // Benutzername ändern – nur zum Einloggen; auf der Pinnwand bleibt der Name (Nickname in Klammern)
    const unBox = el('div'); unBox.hidden = true; unBox.style.cssText = 'display:grid;gap:8px';
    const un = el('input', 'acct-in'), unPw = el('input', 'acct-in');
    un.type = 'text'; un.value = a.username || info.username || ''; un.maxLength = 32; un.autocomplete = 'username'; un.setAttribute('autocapitalize', 'none'); un.spellcheck = false; un.setAttribute('aria-label', T('Neuer Benutzername'));
    unPw.hidden = !hasPw; unPw.type = 'password'; unPw.placeholder = T('Dein Passwort (zur Bestätigung)'); unPw.autocomplete = 'current-password'; unPw.setAttribute('aria-label', T('Passwort zur Bestätigung'));
    unBox.append(el('p', 'help', T('Nur zum Einloggen. Auf der Pinnwand stehst du weiter mit deinem Namen.')), (() => { const r2 = el('div', 'acct-row'); r2.append(un, unPw); return r2; })(), btn2(T('Benutzernamen speichern'), 'btn-primary', async b => {
      b.disabled = true;
      try {
        const r = await backend.accountApi('benutzername', { username: un.value.trim(), password: unPw.value });
        const acc = backend.account(); if (acc) { acc.username = r.username; ls.set('cv.account', JSON.stringify(acc)); }
        unPw.value = ''; unBox.hidden = true; toast(tf('Benutzername geändert: {*}', r.username)); renderAccountSec();
      } catch (e) { toast(T(e.message), true, 6000); } finally { b.disabled = false; }
    }));
    row.append(btn2(T('Benutzername ändern'), 'btn-soft', () => { unBox.hidden = !unBox.hidden; if (!unBox.hidden) un.focus(); }));
    if (hasPw && info.tfa.mode !== 'off' && !info.tfa.enabled) row.append(btn2(T('Zwei-Faktor einrichten'), 'btn-soft', async () => {
      const { tfaSetup } = await import('/zwei-faktor.js'); let d;
      d = acctDialog(T('Zwei-Faktor einrichten'), tfaSetup({ post: (path, b) => backend.accountApi(path.replace(/^admin\//, ''), b), toast: m => toast(m), instance: '', onDone: () => { d.close(); toast(T('Zwei-Faktor ist eingeschaltet.'), false, 5000); renderAccountSec(); }, onCancel: () => d.close() }));
    }));
    if (info.tfa.enabled && info.tfa.mode !== 'required') row.append(btn2(T('Zwei-Faktor ausschalten'), 'btn-ghost', async () => {
      const pw = prompt(T('Zum Ausschalten: dein Passwort')); if (pw == null) return; const code = prompt(T('Und der aktuelle Code aus der Authenticator-App')); if (code == null) return;
      try { await backend.accountApi('2fa/disable', { password: pw, code: code.trim() }); toast(T('Zwei-Faktor ist aus.')); renderAccountSec(); } catch (e) { toast(T(e.message), true, 6000); }
    }));
    row.append(btn2(T('Abmelden'), 'btn-ghost', async () => {
      if (!(await confirmDialog(T('Auf diesem Gerät abmelden?'), hasPw ? T('Für alle Cons auf diesem Gerät. Wieder rein geht es mit Benutzername und Passwort oder mit einem Anmelde-Link per Mail.') : T('Für alle Cons auf diesem Gerät. Wieder rein geht es mit einem Anmelde-Link per Mail.'), T('Abmelden')))) return;
      await backend.accountLogout(); lastJson = ''; clearCache(); await refresh(); if ($('devicemodal').open) openDevice(); toast(T('Abgemeldet.'));
    }));
    row.append(btn2(T('Konto löschen'), 'btn-ghost danger-link', async () => {
      if (!(await confirmDialog(T('Konto löschen?'), T('Benutzername, Passwort und Anmeldung verschwinden für alle Cons. Deine Einträge auf den Pinnwänden bleiben als Name stehen, bis die Orga die Daten der Con löscht. Für künftige Cons bekommst du nach der Zahlung einen neuen Zugang.'), T('Weiter'), true))) return;
      const pw = hasPw ? prompt(T('Zur Bestätigung: dein Passwort')) : ''; if (pw == null) return;
      try { await backend.accountApi('loeschen', { password: pw }); backend.clearAccountLocal(); lastJson = ''; clearCache(); await refresh(); if ($('devicemodal').open) openDevice(); toast(T('Dein Konto ist gelöscht.'), false, 6000); }
      catch (e) { toast(T(e.message), true, 6000); }
    }));
    const tfaTxt = info.tfa.enabled ? T('Zwei-Faktor: an') : info.tfa.mode === 'off' ? '' : T('Zwei-Faktor: aus');
    const who = el('div', 'pin-row'), wl = el('div');
    wl.append(el('b', null, info.username), el('small', null, [info.firstName + ' ' + info.lastName, tfaTxt].filter(Boolean).join(' · ')));
    who.append(wl);
    const noPw = hasPw ? null : el('p', 'help', T('Du bist über den Link aus der Mail angemeldet. Ein Passwort ist freiwillig, zum Beispiel für die App auf dem Startbildschirm.'));
    body.replaceChildren(...[who, noPw, notHereMsg ? el('p', 'help', T(notHereMsg)) : null, row, pwBox, unBox].filter(Boolean));
  }
  function renderAccountSecLoggedOut(){ backend.clearAccountLocal(); $('acct-login').hidden = false; $('acct-sec').hidden = true; }
  /** Link aus der Mail: meldet direkt an. Mit Passwort oder Pflicht zu Zwei-Faktor legt er ein (neues) Passwort fest. */
  /** Link gilt nicht: abgelaufen → ein Tipp schickt einen neuen; ersetzt oder unbekannt → Anmeldefenster mit „Anmelde-Link per Mail schicken“. */
  async function deadLink(link, e){
    if (e.data && e.data.expired) {
      if (!(await confirmDialog(T('Link abgelaufen'), T(e.message) + ' ' + T('Sollen wir dir einen neuen an deine hinterlegte E-Mail-Adresse schicken?'), T('Neuen Link schicken'), false, T('Schließen')))) return;
      try { const r = await backend.accountLinkAgain(link); await confirmDialog(T('Anmelde-Link'), T(r.message) + ' ' + T('Kommt nichts an? Dann bei der Orga melden, sie kann dir einen neuen Zugang geben.'), T('OK'), false, ''); }
      catch (x) { toast(T(x.message), true, 8000); }
    } else if (e.status === 404) {
      if (await confirmDialog(T('Link gilt nicht mehr'), T(e.message), T('Neuen Link anfordern'), false, T('Schließen'))) { openDevice(); setTimeout(() => $('acct-user').focus(), 60); }
    } else await confirmDialog(T('Link gilt nicht mehr'), T(e.message), T('OK'), false, '');
  }
  async function openLink(link){
    let info; try { info = await backend.accountSetupCheck(link); } catch (e) { await deadLink(link, e); return; }
    if (info.direct) {
      const a = backend.account(), same = a && a.username === info.username;
      if (same && backend.myPeople().some(p => p.account)) { if ($('devicemodal').open) $('devicemodal').close(); toast(tf('Du bist schon angemeldet, {*}.', info.firstName)); return; }
      if (a && !same && !(await confirmDialog(tf('{*} zusätzlich anmelden?', info.firstName), tf('Auf diesem Gerät ist schon „{*}“ angemeldet. Danach sind beide hier angemeldet, z. B. auf einem gemeinsamen Handy.', a.username), tf('{*} anmelden', info.firstName)))) return;
      try { await accountDone(await backend.accountLink(link)); } catch (e) { toast(T(e.message), true, 8000); }
      return;
    }
    const err = el('div', 'err'), user = el('input', 'acct-in'), p1 = el('input', 'acct-in'), p2 = el('input', 'acct-in');
    user.value = info.username; user.autocomplete = 'username'; user.maxLength = 32; user.setAttribute('autocapitalize', 'none');
    p1.type = p2.type = 'password'; p1.autocomplete = p2.autocomplete = 'new-password'; p1.placeholder = T('Passwort (mind. 8 Zeichen)'); p2.placeholder = T('Passwort wiederholen');
    const ok = el('button', 'btn btn-primary', T('Passwort speichern und anmelden')); ok.type = 'button';
    const d = acctDialog(T('Zugang einrichten'),
      el('p', 'help', tf('Hallo {*}! Lege dein Passwort für die Pinnwand fest. Den Benutzernamen kannst du jetzt noch ändern.', info.firstName)),
      err, el('label', 'help', T('Benutzername')), user, el('label', 'help', T('Passwort')), p1, p2, ok);
    ok.addEventListener('click', async () => {
      err.textContent = '';
      if (p1.value.length < 8) { err.textContent = T('Das Passwort braucht mindestens 8 Zeichen.'); p1.focus(); return; }
      if (p1.value !== p2.value) { err.textContent = T('Die beiden Passwörter sind verschieden.'); p2.focus(); return; }
      ok.disabled = true;
      try { const r = await backend.accountSetup(link, p1.value, user.value.trim()); d.close(); await accountDone(r, T('Willkommen')); }
      catch (e) { err.textContent = T(e.message); } finally { ok.disabled = false; }
    });
    p1.focus();
  }
  // …/c/<kürzel>#konto=<link>
  (async () => {
    const m = location.hash.match(/^#konto=([\w-]{20,})$/); if (!m) return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    await openLink(m[1]);
  })();
  // Gerät ist schon mit Konto angemeldet (z. B. von einer anderen Con): Person dieser Con still dazuholen
  (async () => {
    const before = backend.myPeople().some(p => p.account);
    notHereMsg = (await backend.accountSync()) || '';
    if (!before && backend.myPeople().some(p => p.account)) { lastJson = ''; clearCache(); await refresh(); }
  })();
  $('open-device').addEventListener('click', () => openDevice());
  async function adoptToken(t, who){
    if (!/^[0-9a-f]{64}$/.test(t) || t === token) return;
    if (anyMine() && !(await confirmDialog(who ? tf('Als {*} weitermachen?', who) : T('Mit diesem Link verbinden?'), (who ? tf('Danach siehst und bearbeitest du hier die Einträge von {*}. Was du bisher auf diesem Gerät eingetragen hast, ist hier dann nicht mehr bearbeitbar.', who) : T('Danach siehst und bearbeitest du hier die Einträge des Links. Was du bisher auf diesem Gerät eingetragen hast, ist hier dann nicht mehr bearbeitbar.')), T('Weiter')))) return;
    token = t; ls.set(KEY_TOKEN, t); ls.set(KEY_LINK, '1'); lastJson = ''; clearCache(); ls.set(KEY_WAIT, '[]');
    await refresh(); toast(who ? tf('Willkommen zurück, {*}!', who) : T(anyMine() ? 'Willkommen zurück! Deine Partien und Tische sind wieder da.' : 'Verbunden.'), false, 5000);
  }
  // Link-Parameter: k = persönlicher Link, t = geteilte Partie, admin = Orga-Link.
  function readParams(){
    return new Promise(res => {
      try {
        res(Object.fromEntries(new URLSearchParams(location.search)));
      } catch (_) { res({}); }
    });
  }
  // Adresszeile: Teilen-Ziel (t) wird entfernt. Im Orga-Modus bleibt der Orga-Schlüssel (admin) auf DIESEM Gerät in der
  // Adresse, damit „Zum Home-Bildschirm“ (eigener Speicher!) den Orga-Modus mitnimmt; „Beenden“ entfernt ihn. Wer irgendwo eingetragen ist, bekommt die
  // eigene Gerätekennung (k) in die Adresse – so erkennt die Pinnwand ihn beim Neuladen oder vom Home-Bildschirm
  // wieder, auch wenn der Browser den Speicher vergisst (z. B. Safari im eingebetteten Rahmen). Zum Weitergeben
  // gibt es den Teilen-Button, der nie die Kennung enthält.
  let addressK = null;
  // Eigene Adresse (kein Google-Rahmen mehr): Der Browser merkt sich die Anmeldung selbst. Nur der Orga-Schlüssel bleibt
  // im Orga-Modus in der Adresse, damit „Zum Home-Bildschirm“ (eigener Speicher auf dem iPhone) den Orga-Modus mitnimmt.
  // Tische (Liste der Orga; ohne Liste freier Text). Belegt = gleicher Tag, Zeiten überschneiden sich.
  let SPOTS = [];
  function setSpots(list){ if (Array.isArray(list)) { SPOTS = list; fillSpots(); roomsBoardChanged(); } }
  function fillSpots(keep){
    const sel = $('tisch'), txt = $('tisch-txt'), cur0 = keep !== undefined ? keep : (SPOTS.length ? sel.value : txt.value);
    sel.hidden = !SPOTS.length; txt.hidden = !!SPOTS.length; $('tisch-help').hidden = !SPOTS.length;
    if (!SPOTS.length) { txt.value = cur0 || ''; return; }
    let tag = radio('tag'), mins = null; try { mins = toMin(normalizedTime($('uhrzeit').value)); } catch (_) {}
    const dur = Number($('dauer').value) || 120, multi = $('multi').checked;
    const busy = name => multi || !tag || mins === null ? null : tables.find(x => x.id !== editing && !x.dauer && x.tisch === name && x.tag === tag
      && toMin(x.uhrzeit) < mins + dur && mins < toMin(x.uhrzeit) + (Number(x.dauerMin) || 120));
    // Tische mit festem Raum nur in diesem Raum (leer = in jedem Raum; ohne Feld „Raum“ alle)
    const room = FIELDS.room !== false ? roomValue() : '';
    // gewählter Tisch steht in einem anderen Raum: Auswahl zurücksetzen (beim Bearbeiten bleibt der bisherige Tisch)
    const cs = SPOTS.find(x => x.name === cur0), cur = keep === undefined && cs && cs.room && room && cs.room !== room ? '' : cur0;
    const names = SPOTS.filter(s => !room || !s.room || s.room === room).map(s => s.name); if (cur && !names.includes(cur)) names.push(cur);
    sel.replaceChildren(el('option', null, T('– noch offen –')), ...names.map(n => {
      const s = SPOTS.find(x => x.name === n), b = busy(n), o = noTr(el('option', null, spotLabel(n) + (s && s.hint ? ' (' + s.hint + ')' : '') + (b ? ' – ' + tf('belegt: {*} ab {*}', b.spiel, b.uhrzeit) : ''))); // Name und Zusatz sind Eingaben der Orga
      o.value = n; return o;
    }));
    sel.firstChild.value = ''; sel.value = cur || '';
  }
  const spotValue = () => (SPOTS.length ? $('tisch').value : $('tisch-txt').value).trim();
  ['tag-seg', 'quick-times', 'rooms', 'raum-txt'].forEach(id => $(id).addEventListener('change', () => fillSpots()));
  $('quick-times').addEventListener('click', () => fillSpots());
  ['uhrzeit', 'dauer'].forEach(id => $(id).addEventListener('input', () => fillSpots()));
  $('multi').addEventListener('change', () => fillSpots());
  function syncAddress(force){
    const key = adminKey && adminKey !== 'admin' ? adminKey : '', want = key;
    if (!force && want === addressK) return;
    addressK = want;
    try { history.replaceState(null, '', location.pathname + (key ? '?admin=' + encodeURIComponent(key) : '')); } catch (_) {}
  }

  function ensureRoom(v){
    if (!v || ROOMS.some(r => r[0] === v) || document.querySelector(`input[name=raum][value="${CSS.escape(v)}"]`)) return;
    const l = el('label'); const i = el('input'); i.type = 'radio'; i.name = 'raum'; i.value = v; l.append(i, el('span', null, v)); $('rooms').append(l);
  }

  /** Fehler, der zu einem Feld gehört (errAt zeigt ihn dann dort). */
  const badField = (id, msg) => Object.assign(new Error(msg), { at: id });
  function need(id, msg){ const v = $(id).value.trim(); if (!v) { $(id).focus(); throw badField(id, msg); } return v; }
  /** Meldung direkt über das betroffene Feld setzen und hinscrollen; ohne Feld ganz oben im Dialog. */
  function errAt(boxId, fieldId, msg){
    const box = $(boxId), top = box.closest('.dlg-b'), f = fieldId && $(fieldId).closest('.f');
    if (f && top.contains(f)) f.before(box); else top.prepend(box);
    box.textContent = msg; if (msg) box.scrollIntoView({block: f ? 'center' : 'nearest'});
  }
  // Pro Tisch jeder Name nur einmal (gleiche Regel wie auf dem Server: Groß-/Kleinschreibung, Leer- und Satzzeichen egal).
  const nameKey = s => { const n = norm(String(s).trim().replace(/\s+/g, ' ')); return n.replace(/[^\p{L}\p{N}]+/gu, '') || n; };
  // Spieletitel wie auf dem Server (gameKey): dazu „Löwe“ = „Loewe“, ß = ss = s
  const gameKey = s => nameKey(s).replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u').replace(/ß/g, 'ss').replace(/ss/g, 's');
  // Namen sind auf der ganzen Pinnwand eindeutig (Server prüft verbindlich, hier nur sofortige Rückmeldung).
  const takenMsg = (n, otherDevice) => tf('Der Name „{*}“ ist schon vergeben. Bitte wähle einen eindeutigen Namen, z. B. „{*} P.“.', n, n) + (otherDevice ? ' ' + T('Bist du das selbst? Dann mit deiner PIN wiedererkennen lassen.') : '');
  const sameTableMsg = n => tf('„{*}“ ist an diesem Tisch schon eingetragen. Bitte einen anderen Namen verwenden, z. B. mit Initial des Nachnamens.', n);
  function checkName(inputId, t, manual, value){
    const v = (value === undefined ? $(inputId).value : value).trim().replace(/\s+/g, ' '), k = nameKey(v);
    const fail = (msg, pinName, claimName) => { $(inputId).focus(); $(inputId).select(); const e = new Error(msg); if (pinName) e.pinName = pinName; if (claimName) e.claimName = claimName; throw e; };
    const same = t && t.teilnehmer.concat(t.warteliste || []).find(p => nameKey(p.name) === k);
    if (same) fail(sameTableMsg(same.name));
    if (manual) return v; // vorhandene Namen: Server fragt „dieselbe Person?“
    let mine = false, manualOnly = null;
    for (const x of withLunch()) {
      if (x.ersteller && nameKey(x.ersteller) === k) { if (x.own) mine = true; else fail(takenMsg(x.ersteller, true), x.ersteller); }
      for (const p of x.teilnehmer.concat(x.warteliste || [])) {
        if (nameKey(p.name) !== k) continue;
        if (p.me) mine = true; else if (p.manuell) manualOnly = manualOnly || p.name; else fail(takenMsg(p.name, true), p.name);
      }
    }
    if (manualOnly && !mine) fail(takenMsg(manualOnly, false), null, manualOnly);
    return v;
  }

  $('editform').addEventListener('submit', single(async ev => {
    ev.preventDefault(); if (busy) return; errAt('modal-error', null, '');
    let data;
    try {
      const spiel = need('spiel', T('Bitte gib den Namen des Spiels ein.'));
      if (!radio('tag')) throw new Error(T('Bitte wähle einen Tag.'));
      const timeOf = (id, msg) => { const v = need(id, msg); try { return normalizedTime(v); } catch (e) { throw badField(id, e.message); } };
      const uhrzeit = timeOf('uhrzeit', T('Bitte gib eine Startzeit an.'));
      if (FIELDS.room && !roomValue()) throw badField('rooms', ROOMS.length ? T('Bitte wähle einen Raum.') : T('Bitte gib einen Raum an.'));
      for (const k of EXTRAS) { const x = FIELDS[k] || OFF; if (x.on && x.required && !$(k).value.trim()) throw badField(k, tf('Bitte „{*}“ angeben.', x.label)); }
      const ersteller = editing ? $('ersteller').value : (need('ersteller', T('Bitte gib deinen Namen ein.')), checkName('ersteller', null, false, await whoName('ersteller')));
      const pin = editing ? '' : pinValue('erstellerpin', 'ersteller-pin-f');
      const multi = !$('multi-f').hidden && $('multi').checked;
      const bisUhrzeit = multi ? timeOf('bis-uhrzeit', T('Bitte angeben, bis wann das Dauerspiel läuft.')) : '';
      if (multi && dayKeys.indexOf($('bis-tag').value) < dayKeys.indexOf(radio('tag'))) throw badField('bis-tag', T('Das Dauerspiel kann nicht vor seinem Beginn enden. Bitte wähle einen späteren Tag.'));
      data = { dauer: multi, bisTag: multi ? $('bis-tag').value : '', bisUhrzeit,spiel, tag:radio('tag'), uhrzeit, raum: roomValue(), tisch: FIELDS.spot ? spotValue() : undefined, extra:$('extra').value.trim(), extra2:$('extra2').value.trim(), extra3:$('extra3').value.trim(), level: FIELDS.level ? $('level').value : undefined, erklaert: FIELDS.explains ? $('explains').checked : undefined, erklaererNoetig: FIELDS.explainer ? $('needs').checked : undefined, maxSpieler:maxSp, dauerMin:Number($('dauer').value), ersteller, pin, nickname: pin ? $('erstellernick').value.trim() : '', mitspielen:$('mitspielen').checked, beschreibung:$('beschreibung').value, mitleitung:hasMitleitung(spiel) ? $('mitleitung').value.trim().replace(/\s+/g, ' ') : '', kommentar:$('kommentar').value, copyFrom};
    } catch (e) {
      if (e.pinName) { askPin(e.pinName, () => $('editform').requestSubmit()); return; }
      if (e.claimName) { askClaim(e.claimName, () => $('erstellerpin').value.trim(), () => $('editform').requestSubmit(), m => { $('modal-error').textContent = m; }); return; }
      errAt('modal-error', e.at, T(e.message)); return;
    }
    setBusy(true, $('save'));
    try {
      let listed;
      if (editing) listed = await write('editTable', editing, data, auth());
      else { listed = await write('createTable', data, auth()); ls.set(KEY_NAME, data.ersteller.trim()); rememberPin(data.ersteller); $('editform').reset(); if (!copyFrom) dropDraft(); } // geleertes Formular: beim Schließen bleibt kein Entwurf
      const wasNew = !editing;
      active = data.tag; $('modal').close(); await applyList(listed); toast(T(wasNew ? 'Spieltisch eröffnet' : 'Änderungen gespeichert'));
    } catch (e) {
      if (e.data && e.data.pinName) { askPin(e.data.pinName, () => $('editform').requestSubmit()); return; }
      if (e.data && e.data.claimName) { askClaim(e.data.claimName, () => $('erstellerpin').value.trim(), () => $('editform').requestSubmit(), m => { $('modal-error').textContent = m; }); return; }
      $('modal-error').textContent = T(e.message); $('modal-error').scrollIntoView({block:'nearest'});
    }
    finally { setBusy(false, $('save')); }
  }));

  // Gerät: Essenszeiten bei Überschneidungen mit prüfen (Standard an)
  $('clash-meals').checked = mealClashOn();
  $('clash-meals').addEventListener('change', e => ls.set(KEY_CLASH_MEALS, e.target.checked ? '1' : '0'));

  const joinedMsg = t => T(t && t.mittag ? 'Eingetragen. Guten Appetit!' : 'Du bist dabei. Viel Spaß!');
  $('joinform').addEventListener('submit', single(async ev => {
    ev.preventDefault(); if (busy) return; $('join-error').textContent = '';
    let name, pin;
    try { need('joinname', T('Bitte gib deinen Namen ein.')); name = checkName('joinname', joinExplain ? null : findT(joining), false, await whoName('joinname')); pin = pinValue('joinpin', 'join-pin-f'); }
    catch (e) {
      if (e.pinName) { askPin(e.pinName, () => $('joinform').requestSubmit()); return; }
      if (e.claimName) { askClaim(e.claimName, () => $('joinpin').value.trim(), () => $('joinform').requestSubmit(), m => { $('join-error').textContent = m; }); return; }
      $('join-error').textContent = T(e.message); return;
    }
    const own = myNames().some(n => nameKey(n) === nameKey(name)), tj = findT(joining);
    if (!joinWait && !joinExplain && own && tj && free(tj) > 0) {
      // Eigener, schon bekannter Name: sofort als „dabei“ zeigen, im Hintergrund speichern.
      const id = joining, kommentar = $('joincomment').value, nick = pin ? $('joinnick').value.trim() : '';
      $('joinmodal').close();
      optimistic(id, t => { t.teilnehmer.push({id: null, name, kommentar: kommentar.trim(), me: true}); t.anzahl = t.teilnehmer.length; });
      toast(joinedMsg(tj)); setBusy(true);
      try { await applyList(await write('joinTable', id, name, kommentar, auth(), pin, nick)); ls.set(KEY_NAME, name); rememberPin(name); }
      catch (e) {
        lastJson = ''; await refresh();
        if (e.data && e.data.pinName) { // Server will doch die PIN: Dialog wieder öffnen und PIN abfragen
          openJoin(findT(id) || tj); prefillWho('joinname', name); $('joincomment').value = kommentar;
          askPin(e.data.pinName, () => $('joinform').requestSubmit());
        } else toast(T(/Warteliste/.test(e.message) ? 'Gerade ist der letzte Platz weggegangen, du bist nicht eingetragen. Du kannst dich auf die Warteliste setzen.' : e.message), true, 7000);
      }
      finally { setBusy(false); }
      return;
    }
    setBusy(true, $('join-save'));
    try {
      const listed = await write(joinExplain ? 'explainRules' : joinWait ? 'joinWaitlist' : 'joinTable', joining, name, $('joincomment').value, auth(), pin, pin ? $('joinnick').value.trim() : ''), res = listed.result;
      ls.set(KEY_NAME, name); rememberPin(name); $('joinmodal').close(); await applyList(listed);
      if (joinExplain) { toast(T('Danke! Auf der Karte steht jetzt „Regeln werden erklärt“, alle am Tisch bekommen Bescheid.'), false, 6000); return; }
      toast(joinWait ? tf('Du stehst auf der Warteliste (Platz {*}). Du rückst automatisch nach.', (res && res.platz) || 1) : joinedMsg(findT(joining)), false, joinWait ? 5000 : 0);
      offerPush(joinWait);
    }
    catch (e) {
      if (e.data && e.data.pinName) { askPin(e.data.pinName, () => $('joinform').requestSubmit()); }
      else if (e.data && e.data.claimName) { askClaim(e.data.claimName, () => $('joinpin').value.trim(), () => $('joinform').requestSubmit(), m => { $('join-error').textContent = m; }); }
      else if (!joinWait && /Warteliste/.test(e.message)) {
        refresh(); setJoinMode(true, findT(joining));
        $('join-error').textContent = T('Gerade ist der letzte Platz weggegangen. Du kannst dich auf die Warteliste setzen und rückst automatisch nach.');
      } else $('join-error').textContent = T(e.message);
    }
    finally { setBusy(false, $('join-save')); }
  }));

  $('commentform').addEventListener('submit', async ev => {
    ev.preventDefault(); if (busy) return; $('comment-error').textContent = ''; setBusy(true, $('comment-save'));
    try { const listed = await write('updateMyComment', commenting, $('mycomment').value, auth()); $('commentmodal').close(); await applyList(listed); toast(T('Kommentar gespeichert')); }
    catch (e) { $('comment-error').textContent = T(e.message); }
    finally { setBusy(false, $('comment-save')); }
  });

  /* ---------- Filter & Toolbar ---------- */
  $('create').addEventListener('click', openNew); $('fab').addEventListener('click', openNew);
  $('refresh').addEventListener('click', () => refresh(true));
  $('q').addEventListener('input', () => { query = $('q').value; $('q-clear').hidden = !query; render(); });
  $('q-clear').addEventListener('click', () => { $('q').value = ''; query = ''; $('q-clear').hidden = true; render(); $('q').focus(); });
  $('f-free').addEventListener('click', () => { filterFree = !filterFree; $('f-free').setAttribute('aria-pressed', String(filterFree)); render(); });
  function setMine(v){
    filterMine = v;
    $('f-mine').setAttribute('aria-pressed', String(v));
    $('mobile-mine').setAttribute('aria-pressed', String(v));
  }
  function toggleMine(){ setMine(!filterMine); render(); }
  $('f-mine').addEventListener('click', toggleMine);
  $('mobile-mine').addEventListener('click', toggleMine);
  const bar = $('bar'), leiste = document.getElementById('leiste'); new IntersectionObserver(([e]) => bar.classList.toggle('stuck', e.intersectionRatio < 1), {threshold:[1], rootMargin:'-' + (1 + (leiste ? leiste.offsetHeight : 0)) + 'px 0px 0px 0px'}).observe(bar); // i18n-ok: Maß

  // ===== 50-plan.js =====
  // Eigene Termine liegen nur auf diesem Gerät (localStorage), nie auf dem Server – und stehen daher nicht im Kalender-Abo.
  const KEY_OWN = KP + 'ownEvents', KEY_PLAN_OPTS = KP + 'planOpts', KEY_PLAN_WHO = KP + 'planWho', calFeedKey = id => KP + 'calFeed.' + id;
  let planData = {}, planErr = '', planLoading = false, planTick = 0, planAdd = null, planReload = 0, planOffAt = 0;
  const planOpts = () => Object.assign({meal: true, prog: true, past: false}, readJson(KEY_PLAN_OPTS, {}));
  const hm = ms => { const p = conParts(ms); return p.hour + ':' + p.minute; };
  const dateOfMs = ms => { const p = conParts(ms); return p.year + '-' + p.month + '-' + p.day; };
  const ownEvents = () => (Array.isArray(readJson(KEY_OWN, [])) ? readJson(KEY_OWN, []) : []).filter(e => e && e.id && e.title && Number(e.startMs));
  const saveOwn = list => ls.set(KEY_OWN, JSON.stringify(list));
  const KIND = {host: T('Du leitest'), player: T('Du spielst mit'), explain: T('Du erklärst die Regeln'), wait: T('Warteliste'), meal: T('Essen'), programm: T('Programm'), own: T('Eigener Termin')};
  const KIND_IC = {host: '🎲', player: '🎲', explain: '📖', wait: '⏳', meal: '🍽️', programm: '📅', own: '📝'};

  /** Wer ist ausgewählt? Eine Person-ID oder 'all' (alle Personen dieses Geräts). */
  function planWho(){ const mine = backend.myPeople(), w = ls.get(KEY_PLAN_WHO) || 'all'; return w === 'all' || mine.some(p => p.id === w) ? w : 'all'; }

  async function loadPlan(){
    if (planLoading) return; planLoading = true; planErr = '';
    try {
      const out = {};
      for (const p of backend.myPeople()) out[p.id] = await backend.myPlan(p.id);
      if (Object.entries(out).map(([id, d]) => noteCalSub(id, d.calendar)).some(Boolean)) calSubRender(); // Abo-Stand für die Knöpfe
      planData = out; planOffAt = 0; saveOffline('plan', out);
    } catch (e) {
      // Ohne Netz: zuletzt gespeicherter Stand (nur Personen, die noch auf dem Gerät angemeldet sind)
      const c = offline().plan, ids = backend.myPeople().map(p => p.id);
      if (c && c.data && isOffline(e)) { planData = Object.fromEntries(Object.entries(c.data).filter(([id]) => ids.includes(id))); planOffAt = c.at; }
      else planErr = T(e.message || 'Der Plan ließ sich nicht laden.');
    }
    finally { planLoading = false; if ($('planmodal').open) renderPlan(); }
  }
  /** Termine der Auswahl, zusammengeführt (gleiche Partie bei zwei Personen nur einmal, mit beiden Namen). */
  function planItems(){
    const mine = backend.myPeople(), who = planWho(), o = planOpts(), map = new Map();
    for (const p of mine) {
      if (who !== 'all' && who !== p.id) continue;
      for (const i of ((planData[p.id] || {}).items || [])) {
        if (i.kind === 'meal' && !o.meal) continue;
        if (i.kind === 'programm' && !o.prog) continue;
        const prev = map.get(i.uid);
        if (prev) { if (mine.length > 1 && !prev.names.includes(p.name)) prev.names.push(p.name); continue; }
        map.set(i.uid, {...i, names: i.kind === 'programm' ? [] : [p.name]});
      }
    }
    // Programm auch ohne angemeldete Person (aus den Infos)
    if (!mine.length && o.prog) ((INFOS && INFOS.programm) || []).forEach(p => map.set('p-' + p.id, {uid: 'p-' + p.id, kind: 'programm', title: p.title, startMs: p.startMs, endMs: p.endMs, room: p.room, note: p.note, point: !!p.point, names: []}));
    ownEvents().forEach(e => map.set('o-' + e.id, {uid: 'o-' + e.id, kind: 'own', ownId: e.id, title: e.title, startMs: Number(e.startMs), endMs: Number(e.endMs) || Number(e.startMs) + 30 * 60e3, point: !!e.point || !Number(e.endMs), room: e.room || '', note: '', names: []}));
    return [...map.values()].sort((a, b) => a.startMs - b.startMs || a.title.localeCompare(b.title));
  }

  function openPlan(){
    planAdd = null; $('planmodal').showModal(); renderPlan(); $('plan-body').scrollTop = 0;
    loadPlan();
    clearInterval(planTick); planTick = setInterval(() => { if ($('planmodal').open) renderNextOnly(); else clearInterval(planTick); }, 30000);
  }
  $('f-plan').addEventListener('click', openPlan);
  /** Die Pinnwand hat sich geändert (Live-Verbindung): offenen Plan kurz danach neu laden. */
  function planBoardChanged(){ if (!$('planmodal').open) return; clearTimeout(planReload); planReload = setTimeout(() => planLoading ? planBoardChanged() : loadPlan(), 1200); }

  /** Kalendertage bis zu einem Termin (Zeitzone der Con). */
  const daysTo = ms => Math.round((Date.parse(dateOfMs(ms)) - Date.parse(localDate())) / 864e5);
  function nextBox(items){
    // Lange Dauerspiele (über mehrere Tage) überspringen – sonst stünde tagelang dasselbe oben
    const now = Date.now(), soon = items.filter(i => i.endMs > now && !i.multiDay && i.endMs - i.startMs <= 12 * 3600e3);
    const n = soon.find(i => i.kind !== 'meal') || soon[0];
    const box = eln('div', 'pl-next'); box.id = 'pl-next';
    if (!n) { box.append(eln('b', null, T('Keine Termine mehr'))); box.append(eln('span', 'help', T('Neue Partien und Programmpunkte erscheinen hier automatisch.'))); return box; }
    const m = Math.round((n.startMs - now) / 60000);
    box.append(eln('span', 'help', T('Als Nächstes')));
    const b = eln('b'); b.append(KIND_IC[n.kind] + ' ', n.kind === 'meal' ? eln('span', null, n.title) : noTr(eln('span', null, n.title))); box.append(b);
    const line = eln('div');
    line.append(eln('span', 'cd', m <= 0 ? tf('läuft seit {*}', fmtDur(-m)) : m >= 48 * 60 ? tf('in {*} Tagen', daysTo(n.startMs)) : tf('in {*}', fmtDur(m))), ' · ', eln('span', null, DAYS[dateOfMs(n.startMs)]), ', ', eln('span', null, tf('{*} Uhr', hm(n.startMs))));
    if (placeOf(n)) line.append(' · ', noTr(eln('span', null, placeOf(n))));
    box.append(line);
    return box;
  }
  /** Ort eines Termins: „Großer Saal · Tisch 3“ wie auf der Karte. */
  const placeOf = i => [i.room, i.spot && spotLabel(i.spot)].filter(Boolean).join(' · ');
  function renderNextOnly(){ const old = document.getElementById('pl-next'); if (old) old.replaceWith(nextBox(planItems())); }

  function itemRow(i){
    const now = Date.now(), r = eln('div', 'pl-item' + (i.kind === 'wait' ? ' wait' : '') + (i.endMs <= now ? ' past' : ''));
    const multi = i.multiDay || dateOfMs(i.endMs - 1) !== dateOfMs(i.startMs);
    // Mahlzeit zu einer Uhrzeit (Essensplan „zu einer Uhrzeit“): nur der Beginn, kein erfundenes Ende
    const t = eln('span', 't', clk(i.point ? hm(i.startMs) : hm(i.startMs) + '–' + hm(i.endMs)));
    if (multi) { t.append(eln('br'), eln('small', null, tf('bis {*}', DAYS[dateOfMs(i.endMs)]))); }
    r.append(t);
    const w = eln('div', 'w'), tag = eln('span', 'pl-tag' + (i.kind === 'wait' ? ' wait' : i.kind === 'programm' ? ' programm' : ''), KIND[i.kind]);
    let title;
    if (i.tableId && tables.some(t => t.id === i.tableId)) { title = eln('button', 'link'); title.type = 'button'; title.append(noTr(eln('span', null, i.title))); title.addEventListener('click', () => { $('planmodal').close(); focusTable(i.tableId); }); }
    else title = i.kind === 'meal' ? eln('b', null, i.title) : noTr(eln('b', null, i.title)); // Mahlzeiten sind feste Begriffe (übersetzen), alles andere Eingaben
    r.append(tag); w.append(KIND_IC[i.kind] + ' ', title);
    const sub = [];
    if (placeOf(i)) sub.push(noTr(eln('span', null, placeOf(i))));
    if (i.names && i.names.length && backend.myPeople().length > 1) sub.push(noTr(eln('span', null, i.names.join(', '))));
    if (i.note) sub.push(noTr(eln('span', null, i.note)));
    if (sub.length) { const s = eln('small'); sub.forEach((x, k) => { if (k) s.append(' · '); s.append(x); }); w.append(s); }
    r.append(w);
    if (i.kind === 'own') {
      const x = eln('button', 'x'); x.type = 'button'; x.setAttribute('aria-label', T('Eigenen Termin löschen')); x.append(icon('x'));
      x.addEventListener('click', () => { saveOwn(ownEvents().filter(e => e.id !== i.ownId)); renderPlan(); toast(T('Termin gelöscht.')); });
      r.append(x);
    } else r.append(eln('span'));
    return r;
  }

  function ownForm(){
    const sec = eln('section', 'inf-sec');
    sec.append(eln('h3', null, T('Eigener Termin')));
    if (!planAdd) {
      sec.append(eln('p', 'help', T('Zum Beispiel Abreise, Treffen oder Pause. Eigene Termine bleiben nur auf diesem Gerät und stehen nicht im Kalender-Abo.')));
      sec.append(btnN(T('Termin hinzufügen'), 'btn-soft btn-sm', () => { planAdd = {}; renderPlan(); const f = document.getElementById('pl-own-t'); if (f) f.focus(); }, 'plus'));
      return sec;
    }
    if (planAdd.node) return planAdd.node; // angefangene Eingaben bei Live-Updates behalten
    const f = eln('div', 'pl-form'), err = eln('div', 'err');
    const t = eln('input'); t.id = 'pl-own-t'; t.maxLength = 80; t.placeholder = T('Was? (z. B. Abreise)'); t.setAttribute('aria-label', T('Was?'));
    const days = CON_DAYS.filter(d => d.date).map(d => d.date), day = eln('select'); day.setAttribute('aria-label', T('Tag'));
    days.forEach(d => day.append(new Option(DAYS[d] + ', ' + fmtDate(d), d))); if (days.includes(localDate())) day.value = localDate();
    const from = eln('input'); from.type = 'time'; from.setAttribute('aria-label', T('Von'));
    const to = eln('input'); to.type = 'time'; to.setAttribute('aria-label', T('Bis (optional)'));
    const room = eln('input'); room.maxLength = 60; room.placeholder = T('Wo? (optional)'); room.setAttribute('aria-label', T('Wo?'));
    f.append(t, day, from, to, room);
    const save = btnN(T('Speichern'), 'btn-primary btn-sm', () => {
      err.textContent = '';
      if (!t.value.trim()) { err.textContent = T('Bitte eingeben, was ansteht.'); t.focus(); return; }
      if (!day.value || !/^\d{2}:\d{2}$/.test(from.value)) { err.textContent = T('Bitte Tag und Uhrzeit wählen.'); from.focus(); return; }
      const s = conMs(day.value, from.value);
      const point = !/^\d{2}:\d{2}$/.test(to.value); // ohne „bis“: Zeitpunkt (intern 30 Minuten)
      let e = point ? s + 30 * 60e3 : conMs(day.value, to.value);
      if (e <= s) e += 24 * 3600e3; // über Mitternacht
      const list = ownEvents(); if (list.length >= 50) { err.textContent = T('Es sind schon 50 eigene Termine gespeichert. Bitte zuerst alte löschen.'); return; }
      list.push({id: Math.random().toString(36).slice(2, 10), title: t.value.trim().slice(0, 80), startMs: s, endMs: e, room: room.value.trim().slice(0, 60), ...(point ? {point: true} : {})});
      saveOwn(list); planAdd = null; renderPlan(); toast(T('Termin gespeichert (nur auf diesem Gerät).'));
    }, 'check');
    const cancel = btnN(T('Abbrechen'), 'btn-ghost btn-sm', () => { planAdd = null; renderPlan(); });
    const row = eln('div', 'pl-cal'); const rr = eln('div', 'row'); rr.append(save, cancel); row.append(rr);
    sec.append(f, err, row);
    planAdd.node = sec;
    return sec;
  }

  let howOpen = !isApple; // auf Apple-Geräten genügt der Knopf; sonst steht die Anleitung gleich offen da
  /** Wie der Link in die verbreiteten Kalender kommt. Google: laut Hilfe nur im Browser am Computer, nicht in der App. */
  function calendarHow(){
    const d = eln('details', 'pl-how'), dl = eln('dl'), add = (t, ...x) => { const dd = eln('dd'); dd.append(...x); dl.append(eln('dt', null, t), dd); };
    const link = (href, t) => { const a = eln('a', null, t); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
    d.open = howOpen; d.addEventListener('toggle', () => { howOpen = d.open; });
    d.append(eln('summary', null, T('So kommt der Link in deinen Kalender')), dl);
    if (isApple) add(T('iPhone, iPad und Mac'), T('„Im Kalender öffnen“ antippen und das Abo bestätigen. Fertig.'));
    add(T('Google Kalender'), T('Google nimmt Abos nur im Browser am Computer an, nicht in der Handy-App. Einmal genügt: die Seite unten öffnen, den Link bei „Per URL“ einfügen und „Kalender hinzufügen“ wählen. Danach erscheint er auch in der App auf deinem Handy. Fehlt er dort, schalte ihn in den Einstellungen der App ein.'), ' ', link('https://calendar.google.com/calendar/u/0/r/settings/addbyurl', T('Google Kalender öffnen')));
    if (!isApple) add(T('Android ohne Computer'), T('Mit der App „ICSx⁵“: dort „+“ antippen und den Link einfügen. Die Termine erscheinen dann in deiner Kalender-App.'));
    add('Outlook' /* i18n-ok */, T('Im Browser unter outlook.com: im Kalender „Kalender hinzufügen“ wählen, dann das Abonnieren aus dem Web, und den Link einfügen.'));
    add(T('Gut zu wissen'), T('Manche Kalender holen Änderungen erst nach Stunden. Auf der Pinnwand steht immer der aktuelle Stand. Eine einzelne Partie kannst du auf jedem Handy direkt übernehmen: an der Partie über „In den Kalender“.'));
    return d;
  }
  function calendarSection(){
    const sec = eln('section', 'inf-sec pl-cal'), mine = backend.myPeople(), who = planWho();
    sec.append(eln('h3', null, T('Im Kalender abonnieren')));
    if (!mine.length) { sec.append(eln('p', 'help', T('Melde dich auf der Pinnwand an (Name und PIN bzw. Konto). Dann kannst du deinen Plan als Kalender abonnieren.'))); return sec; }
    sec.append(eln('p', 'help', T('Dein Kalender holt sich Partien, Warteliste, Essen und Programm selbst und bleibt aktuell. Das geht mit Apple, Google, Outlook und jedem anderen Kalender, der Abos per Link kennt. Der Link ist geheim, gib ihn nicht weiter. Eigene Termine stehen nicht darin.')));
    let links = 0;
    for (const p of mine) {
      if (who !== 'all' && who !== p.id) continue;
      const box = eln('div', 'pl-calbox');
      if (mine.length > 1) box.append(noTr(eln('b', null, p.name)));
      const saved = ls.get(calFeedKey(p.id)), has = !!((planData[p.id] || {}).calendar);
      const url = saved ? location.origin + saved : '';
      const row = eln('div', 'row');
      if (has && url) {
        const inp = eln('input'); inp.readOnly = true; inp.value = url; inp.setAttribute('aria-label', T('Kalender-Link')); inp.addEventListener('focus', () => inp.select());
        box.append(inp);
        if (isApple) { const open = eln('a', 'btn btn-primary btn-sm'); open.href = url.replace(/^https?:/, 'webcal:'); open.append(icon('cal'), T('Im Kalender öffnen')); row.append(open); }
        row.append(btnN(T('Link kopieren'), isApple ? 'btn-soft btn-sm' : 'btn-primary btn-sm', async () => { if (await window.CV.copy(url)) { toast(T('Link kopiert. Füge ihn im Kalender als Abo hinzu.')); } else { inp.select(); toast(T('Kopieren ging nicht. Bitte markiere es von Hand.'), true); } }));
        // Manche Kalender (Google) nehmen Abos nur am Computer an: Link über das Teilen-Menü des Handys dorthin schicken
        if (navigator.share && matchMedia('(pointer: coarse)' /* i18n-ok */).matches) row.append(btnN(T('An mich schicken'), 'btn-soft btn-sm', () => navigator.share({title: T('Kalender-Link'), url}).catch(() => {}), 'share'));
        links++;
      }
      if (has) { // Rückmeldung: hat der Kalender schon abgeholt? (Daran hängt auch, ob die Knöpfe „In den Kalender“ verschwinden.)
        const got = (planData[p.id].calendar || {}).fetchedMs;
        const ago = Date.now() - got, min = Math.max(1, Math.round(ago / 60e3)), hrs = Math.round(ago / 3600e3), days = Math.round(ago / 864e5);
        // ganze Sätze je Fall (so übersetzbar)
        const when = min < 60 ? (min === 1 ? T('vor einer Minute') : tf('vor {*} Minuten', min)) : hrs < 36 ? (hrs === 1 ? T('vor einer Stunde') : tf('vor {*} Stunden', hrs)) : tf('vor {*} Tagen', days);
        box.append(eln('p', 'help', !got ? T('Dein Kalender hat das Abo noch nicht abgeholt. Kalender holen neue Abos meist innerhalb weniger Minuten bis Stunden ab.')
          : ago >= CALSUB_FRESH ? tf('Dein Kalender hat das Abo zuletzt {*} abgeholt. Ist es dort noch eingerichtet?', when)
          : tf('✓ Dein Kalender hat das Abo zuletzt {*} abgeholt. Die Knöpfe „In den Kalender“ an deinen Partien entfallen deshalb.', when)));
      }
      if (has && !url) box.append(eln('p', 'help', T('Für diese Person gibt es schon ein Abo (von einem anderen Gerät). Den Link kennt nur das Gerät, das ihn erzeugt hat. Wenn du hier einen neuen erzeugst, wird der alte ungültig.')));
      const make = btnN(has ? T('Neuen Link erzeugen') : T('Kalender-Link erzeugen'), has ? 'btn-ghost btn-sm' : 'btn-primary btn-sm', async () => {
        if (has && !(await confirmDialog(T('Neuen Link erzeugen?'), T('Der bisherige Link hört auf zu funktionieren, auch in Kalendern, die ihn schon abonniert haben.'), T('Neuen Link erzeugen')))) return;
        make.disabled = true;
        try { const r = await backend.calendarKey(p.id); ls.set(calFeedKey(p.id), r.path); (planData[p.id] = planData[p.id] || {items: []}).calendar = {createdMs: Date.now()}; renderPlan(); toast(T('Kalender-Link ist bereit.')); }
        catch (e) { toast(T(e.message), true); } finally { make.disabled = false; }
      }, has ? 'refresh' : 'cal');
      row.append(make);
      if (has) {
        const off = btnN(T('Abo beenden'), 'btn-ghost btn-sm', async () => {
          if (!(await confirmDialog(T('Kalender-Abo beenden?'), T('Der Link hört auf zu funktionieren; der Kalender zeigt die Termine nicht mehr.'), T('Abo beenden'), true))) return;
          off.disabled = true;
          try { await backend.calendarOff(p.id); localStorage.removeItem(calFeedKey(p.id)); planData[p.id].calendar = null; renderPlan(); toast(T('Abo beendet.')); }
          catch (e) { toast(T(e.message), true); } finally { off.disabled = false; }
        });
        row.append(off);
      }
      box.append(row); sec.append(box);
    }
    if (links) sec.append(calendarHow());
    return sec;
  }

  function renderPlan(){ keepFocus($('plan-body'), drawPlan); }
  function drawPlan(){
    const body = $('plan-body'), mine = backend.myPeople(), o = planOpts();
    body.replaceChildren();
    if (planOffAt) body.append(offNote(planOffAt, 'pl-off'));
    // Wer: Anna / Ben / alle
    if (mine.length > 1) {
      const w = eln('div', 'pl-who'), who = planWho();
      [...mine.map(p => [p.id, p.name, true]), ['all', T('Alle'), false]].forEach(([id, label, name]) => {
        const b = eln('button', 'chip'); b.type = 'button'; b.setAttribute('aria-pressed', String(who === id)); b.append(name ? noTr(eln('span', null, label)) : label);
        b.addEventListener('click', () => { ls.set(KEY_PLAN_WHO, id); renderPlan(); }); w.append(b);
      });
      body.append(w);
    }
    if (!mine.length) body.append(eln('p', 'help', T('Deine Partien siehst du hier, sobald du dich auf der Pinnwand angemeldet hast (z. B. beim Mitspielen). Programm und eigene Termine gehen schon jetzt.')));
    if (planErr) { const e = eln('div', 'warn'); e.setAttribute('role', 'alert'); e.append(eln('p', null, planErr)); e.append(btnN(T('Neu laden'), 'btn-soft btn-sm', loadPlan, 'refresh')); body.append(e); }
    const items = planItems();
    body.append(nextBox(items));
    // Was zeigen (gilt für dieses Gerät)
    const opts = eln('div', 'pl-opts');
    [['meal', T('Essen'), modOn('essen')], ['prog', T('Programm'), true], ['past', T('Vergangenes'), true]].forEach(([k, label, on]) => {
      if (!on) return;
      const l = eln('label'), c = eln('input'); c.type = 'checkbox'; c.checked = !!o[k];
      c.addEventListener('change', () => { ls.set(KEY_PLAN_OPTS, JSON.stringify({...planOpts(), [k]: c.checked})); renderPlan(); });
      l.append(c, label); opts.append(l);
    });
    body.append(opts);
    // Zeitleiste je Tag
    const today = localDate(), byDay = new Map();
    items.forEach(i => { const d = dateOfMs(i.startMs); if (!o.past && d < today && i.endMs <= Date.now()) return; if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(i); });
    if (planLoading && !Object.keys(planData).length && mine.length) body.append(eln('p', 'help', T('Lädt …')));
    else if (!byDay.size) body.append(eln('p', 'help', T('Noch keine Termine. Spiel irgendwo mit oder eröffne einen Tisch, dann steht er hier.')));
    [...byDay.keys()].sort().forEach(d => {
      const sec = eln('section', 'pl-day');
      const h = eln('h4'); if (d === today) h.append(eln('span', null, T('Heute')), ' · '); h.append(eln('span', null, DAYS[d] + ', ' + fmtDate(d))); sec.append(h);
      byDay.get(d).forEach(i => sec.append(itemRow(i)));
      body.append(sec);
    });
    body.append(ownForm(), calendarSection());
    alignTags(body);
  }
  /** Art-Spalte („Du spielst mit“ …) überall gleich breit, damit die Titel untereinander beginnen – in jeder Sprache.
   *  Erst danach messen: Die Übersetzung tauscht die Texte nach dem Einfügen aus (Mikrotask, also vor diesem Zeitgeber). */
  function alignTags(body){
    setTimeout(() => {
      body.style.removeProperty('--pl-tag-w'); // natürliche Breite messen, sonst wächst die Spalte nie mit
      const tw = Math.max(0, ...[...body.querySelectorAll('.pl-item .pl-tag')].map(x => x.getBoundingClientRect().width));
      if (tw) body.style.setProperty('--pl-tag-w', Math.ceil(tw) + 'px');
    }, 0);
  }

  /** Infos: Programm der Con je Tag (ab heute). */
  function programmeSection(){
    const items = (INFOS && INFOS.programm) || [], today = localDate(), now = Date.now();
    const list = items.filter(p => p.endMs > now || p.day >= today);
    if (!items.length) return null;
    const s = eln('section', 'inf-sec'); s.append(eln('h3', null, T('Programm')));
    if (!list.length) { s.append(eln('p', 'help', T('Das Programm ist vorbei.'))); return s; }
    let last = '';
    list.forEach(p => {
      if (p.day !== last) { last = p.day; const h = eln('h4'); if (p.day === today) h.append(eln('span', null, T('Heute')), ' · '); h.append(eln('span', null, DAYS[p.day] + ', ' + fmtDate(p.day))); s.append(h); }
      const r = eln('div', 'prog-row');
      r.append(eln('b', null, clk(p.point ? hm(p.startMs) : hm(p.startMs) + '–' + hm(p.endMs))));
      const t = eln('span'); t.append(noTr(eln('span', null, p.title))); if (p.room) t.append(' · ', noTr(eln('span', null, p.room))); r.append(t);
      if (p.note) r.append(noTr(eln('small', null, p.note)));
      s.append(r);
    });
    return s;
  }

  /* ---------- Offline: eigener Plan und Infos bleiben auf dem Gerät ----------
   * Gespeichert wird nur, was die Pinnwand ohnehin zeigt (eigene Partien mit Mitspielenden, Mitteilungen, Essenszeiten, Programm) –
   * und nur, solange hier jemand angemeldet ist. Weg beim Abmelden der letzten Person und spätestens 14 Tage nach dem Ende der Con.
   * Die Seite selbst hält der Service Worker bereit (sw.js); die Verwaltung gibt es nie offline. */
  const KEY_OFF = KP + 'offline', OFF_KEEP_MS = 14 * 864e5;
  const offUntil = () => { const last = CON_DAYS.length ? CON_DAYS[CON_DAYS.length - 1].date : ''; return (last ? conMs(last, '23:59') : Date.now()) + OFF_KEEP_MS; };
  function offline(){
    const o = readJson(KEY_OFF, null);
    if (!o || typeof o !== 'object' || !(o.until > Date.now())) { if (o) clearOffline(); return {}; }
    return o;
  }
  function clearOffline(){ try { localStorage.removeItem(KEY_OFF); } catch (_) {} }
  /** Nur Personen behalten, die noch auf dem Gerät angemeldet sind; ohne Person alles weg. */
  function pruneOffline(){
    const ids = backend.myPeople().map(p => p.id);
    if (!ids.length) { clearOffline(); return null; }
    const o = offline();
    if (o.plan && o.plan.data) o.plan.data = Object.fromEntries(Object.entries(o.plan.data).filter(([id]) => ids.includes(id)));
    return o;
  }
  function saveOffline(part, data){
    const o = pruneOffline(); if (!o) return;
    o[part] = {at: Date.now(), data}; o.until = offUntil();
    try { ls.set(KEY_OFF, JSON.stringify(o)); } catch (_) { /* Speicher voll: dann eben nicht */ }
  }
  /** Fehler wegen fehlender Verbindung (nicht: Server sagt nein)? */
  const isOffline = e => !navigator.onLine || !(e && e.status);
  let netDown = false; // letzter Abruf ging mangels Verbindung nicht (auch wenn der Browser „online“ meint)
  /** „Offline · Stand Sa 13:23“ (in Teilen, damit die Übersetzung greift). */
  function offNote(at, cls){
    const d = dateOfMs(at), n = eln('p', 'off-note' + (cls ? ' ' + cls : ''));
    n.append(eln('span', null, T('Offline · Stand')), ' ', eln('span', null, SHORT[d] || ''), ' ' + clk(hm(at)));
    return n;
  }
  /** Nach erfolgreichem Abruf: Infos sichern; ohne angemeldete Person alles vergessen. */
  function offlineSaved(infos){ if (!backend.myPeople().length) { clearOffline(); return; } if (infos) saveOffline('infos', infos); }
  /** Erster Abruf ging nicht: gesicherte Infos zeigen (Mitteilungen, Essen, Programm). */
  function offlineInfos(){ const c = offline().infos; if (c && c.data && !INFOS.meldungen.length) { applyInfos(c.data); return c.at; } return 0; }
  /** Leiste oben, solange das Gerät offline ist; mit Verbindung sofort neu laden. */
  function syncOffBar(err){
    if (err !== undefined) netDown = !!err && isOffline(err);
    let bar = $('offbar');
    if (navigator.onLine && !netDown) { if (bar) bar.remove(); return; }
    if (!bar) { bar = eln('div', 'offbar'); bar.id = 'offbar'; bar.setAttribute('role', 'status'); document.body.prepend(bar); }
    const o = offline(), at = Math.max(o.infos ? o.infos.at : 0, o.plan ? o.plan.at : 0, cachedAt || 0);
    bar.replaceChildren();
    if (at) bar.append(offNote(at)); else bar.append(eln('p', 'off-note', T('Offline')));
    bar.append(eln('span', 'off-sub', T('Ändern geht erst wieder mit Verbindung.')));
  }
  window.addEventListener('offline', () => syncOffBar());
  window.addEventListener('cv-people', () => { const o = pruneOffline(); if (o) { try { ls.set(KEY_OFF, JSON.stringify(o)); } catch (_) {} } planData = Object.fromEntries(Object.entries(planData).filter(([id]) => backend.myPeople().some(p => p.id === id))); });
  window.addEventListener('cv-gone', clearOffline); // Con archiviert oder gelöscht
  window.addEventListener('online', () => { syncOffBar(); if (!busy) { lastJson = ''; refresh(); } if ($('planmodal').open) loadPlan(); });

  // ===== 60-raeume.js =====
  // Nur mit Tischliste (Spielräume & Tische › Tische) und eingeschaltetem Feld „Tisch“.
  function roomsUsable(){ return FIELDS.spot === true && SPOTS.length > 0; } // Funktion: wird schon beim Start aus dem Kern aufgerufen
  let roDay = '', roMin = 0, roSpot = '';
  // Raumplan (für Fortgeschrittene): Plan oder Kacheln – gemerkt auf diesem Gerät
  let roView = ls.get(KP + 'roView') === 'tiles' ? 'tiles' : 'plan';
  // Pläne, deren Bild nicht lädt (Plan inzwischen ersetzt oder entfernt, Seite schon lange offen): dann stehen die Tische als Kacheln da statt auf leerem Grund
  const planBad = new Set(), planKey = p => p.id + '.' + p.planRev;
  const roDate = k => (CON_DAYS.find(d => d.key === k) || {}).date || localDate();
  const clockOf = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const roMs = () => conMs(roDate(roDay), clockOf(roMin));
  /** Partien an einem Tisch (ohne Dauerspiele), zeitlich sortiert. */
  const spotGames = name => tables.filter(t => t.tisch === name && !t.dauer && !t.mittag).sort((a, b) => a.startMs - b.startMs);
  /** Zustand einer Kachel zur gewählten Zeit: läuft (Partie zu dieser Zeit), bald (beginnt in den nächsten 30 Min.), frei. */
  function spotState(name, at){
    const list = spotGames(name);
    const cur = list.find(t => t.startMs <= at && at < endOf(t)) || list.find(t => at <= t.startMs && t.startMs < at + 30 * 60000);
    const next = list.find(t => t.startMs >= at + (cur ? 0 : 30 * 60000) && t !== cur);
    return { cur, next, full: !!cur && cur.anzahl >= cur.maxSpieler };
  }
  const freeTxt = t => { const n = t.maxSpieler - t.anzahl; return n > 0 ? (n === 1 ? T('1 Platz frei') : tf('{*} Plätze frei', n)) : T('voll'); };
  const nowSlot = () => { const p = conParts(Date.now()); return Math.floor((+p.hour * 60 + +p.minute) / 30) * 30; };
  function syncRoomsChip(){ const c = $('f-rooms'); if (c) c.hidden = !roomsUsable(); }

  function openRooms(){
    if (!roomsUsable()) return;
    if (!roDay || !dayKeys.includes(roDay)) {
      const today = dayKeys.includes(todayKey) ? todayKey : '';
      roDay = today || (dayKeys.includes(active) ? active : dayKeys[0]); roMin = today ? nowSlot() : 14 * 60;
    }
    planBad.clear(); renderRooms(); $('roomsmodal').showModal(); $('ro-body').scrollTop = 0;
  }
  $('f-rooms').addEventListener('click', openRooms);
  function stepRooms(d){ roMin = Math.max(0, Math.min(23 * 60 + 30, roMin + d)); renderRooms(); }
  $('ro-prev').addEventListener('click', () => stepRooms(-30));
  $('ro-next').addEventListener('click', () => stepRooms(30));
  $('ro-now').addEventListener('click', () => { if (dayKeys.includes(todayKey)) roDay = todayKey; roMin = nowSlot(); renderRooms(); });

  // Auf Fotos liegen hintere Tische oft sehr dicht beieinander. Nur das Schild
  // anheben, nicht die gespeicherte Tischposition. Eine Linie zeigt auf das Ziel.
  const planSize = new ResizeObserver(entries => {
    for (const { target: box } of entries) {
      const pins = [...box.querySelectorAll('.ro-pin')].map(pin => ({
        pin, x: pin.offsetLeft, y: pin.offsetTop, w: pin.offsetWidth, h: pin.offsetHeight
      })).sort((a, b) => b.y - a.y);
      const placed = [];
      for (const item of pins) {
        const { pin, x, y, w, h } = item;
        let top = y;
        for (const other of placed) {
          if (Math.abs(x - other.x) < (w + other.w) / 2 + 3 && Math.abs(top - other.y) < (h + other.h) / 2 + 3)
            top = other.y - (h + other.h) / 2 - 3;
        }
        if (top < h / 2) top = y;
        pin.classList.toggle('raised', top < y);
        pin.style.setProperty('--y', (y - top) + 'px');
        placed.push({ x, y: top, w, h });
      }
    }
  });

  function renderRooms(){
    planSize.disconnect();
    $('ro-days').replaceChildren(...dayKeys.map(k => {
      const b = eln('button', null, SHORT[k]); b.type = 'button'; b.setAttribute('aria-pressed', String(k === roDay));
      b.addEventListener('click', () => { roDay = k; renderRooms(); }); return b;
    }));
    $('ro-time').textContent = clk(clockOf(roMin));
    $('ro-now').hidden = !dayKeys.includes(todayKey);
    const at = roMs(), now = Date.now(), body = $('ro-body');
    // Gruppen: je Raum (Reihenfolge der Raumliste), dann Tische ohne festen Raum; ohne Feld „Raum“ alle zusammen
    const roomsOn = FIELDS.room !== false && ROOMS.length > 0, known = new Set(ROOMS.map(([v]) => v));
    const groups = roomsOn
      ? [...ROOMS.map(([v]) => [v, SPOTS.filter(s => s.room === v)]), ['', SPOTS.filter(s => !s.room || !known.has(s.room))]]
      : [['', SPOTS.slice()]];
    const out = [];
    const tileOf = s => {
      const st = spotState(s.name, at), cur = st.cur, kind = cur ? (st.full ? 'full' : 'open') : 'free';
      const tile = eln('button', 'ro-tile ' + kind); tile.type = 'button';
      const name = eln('b', null); name.append(symOf(kind), noTr(eln('span', null, spotLabel(s.name)))); tile.append(name);
      if (cur) {
        const running = cur.startMs <= now && now < endOf(cur);
        const when = cur.startMs > at ? tf('ab {*}', cur.uhrzeit) : running ? T('läuft gerade') : tf('bis {*}', hm(endOf(cur)));
        tile.append(noTr(eln('span', 'ro-game', cur.spiel)), eln('small', null, tf('{*} · {*}', when, freeTxt(cur))));
      } else {
        const nx = st.next && st.next.tag === roDay ? tf('frei bis {*}', st.next.uhrzeit) : T('frei');
        tile.append(eln('span', 'ro-game', nx));
      }
      const say = cur ? tf('{*}, {*}', cur.spiel, freeTxt(cur)) : T('frei');
      tile.setAttribute('aria-label', tf('{*}: {*}', spotLabel(s.name), say));
      tile.addEventListener('click', () => openSpot(s.id));
      return tile;
    };
    // Raumplan: Bild des Raums, darauf die platzierten Tische als Punkte in den Farben der Kacheln
    const planOf = room => FIELDS.roomPlan === true && roomsOn && room ? ROOM_LIST.find(r => r.name === room && r.id && r.planRev && !planBad.has(planKey(r))) : null;
    const anyPlan = groups.some(([room, spots]) => spots.length && planOf(room));
    if (anyPlan) {
      const seg = eln('div', 'segbtn small ro-view'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', T('Ansicht'));
      [['plan', T('Plan')], ['tiles', T('Kacheln')]].forEach(([v, t]) => {
        const b = eln('button', null, t); b.type = 'button'; b.setAttribute('aria-pressed', String(roView === v));
        b.addEventListener('click', () => { roView = v; ls.set(KP + 'roView', v); renderRooms(); }); seg.append(b);
      });
      out.push(seg);
    }
    const noPlan = []; // Plan-Ansicht: Räume ohne Plan nicht als Kacheln dazwischen, sondern unten als kurze Liste zum Antippen
    for (const [room, spots] of groups) {
      if (!spots.length) continue;
      if (anyPlan && roView === 'plan' && !planOf(room)) { noPlan.push([roomsOn ? (room || T('Ohne festen Raum')) : T('Tische'), spots]); continue; }
      const h = roomsOn ? (room || T('Ohne festen Raum')) : T('Tische');
      const p = roView === 'plan' ? planOf(room) : null, placed = p ? spots.filter(s => s.x != null && s.y != null) : [];
      // je Raum ein Abschnitt: der Raumname läuft beim Scrollen mit, solange man in diesem Raum ist
      const sec = eln('section', 'ro-room'); out.push(sec);
      sec.append(roomsOn && room ? noTr(eln('h3', 'ro-h', h)) : eln('h3', 'ro-h', h)); // Raumname der Orga: nicht übersetzen
      if (p && placed.length) {
        const box = eln('div', 'ro-plan'); box.style.aspectRatio = p.planW + ' / ' + p.planH;
        const img = eln('img'); img.src = '/api/c/' + SLUG + '/raumplan/' + p.id + '?v=' + p.planRev; img.alt = tf('Raumplan {*}', room); img.loading = 'lazy'; img.decoding = 'async';
        img.addEventListener('error', () => { planBad.add(planKey(p)); call('getEventInfo').then(applyEventInfo).catch(() => {}).then(() => { if ($('roomsmodal').open) renderRooms(); }); });
        box.append(img);
        for (const s of placed) {
          const t = tileOf(s), kind = t.className.replace('ro-tile ', ''), pin = eln('button', 'ro-pin ' + kind); pin.type = 'button';
          pin.append(symOf(kind), noTr(eln('b', null, s.name)));
          pin.style.left = s.x * 100 + '%'; pin.style.top = s.y * 100 + '%';
          pin.setAttribute('aria-label', t.getAttribute('aria-label')); pin.title = t.getAttribute('aria-label');
          pin.addEventListener('click', () => openSpot(s.id));
          box.append(pin);
        }
        planSize.observe(box);
        sec.append(box);
      }
      const rest = p && placed.length ? spots.filter(s => !placed.includes(s)) : spots;
      if (rest.length) { const grid = eln('div', 'ro-grid'); rest.forEach(s => grid.append(tileOf(s))); sec.append(grid); }
    }
    for (const [h, spots] of noPlan) {
      const sec = eln('section', 'ro-room'); out.push(sec);
      const head = eln('h3', 'ro-h'); head.append(noTr(eln('span', null, h)), eln('small', 'muted', T(' · ohne Raumplan'))); sec.append(head);
      const row = eln('div', 'ro-chips');
      for (const s of spots) {
        const t = tileOf(s), kind = t.className.replace('ro-tile ', ''), c = eln('button', 'ro-chip ' + kind); c.type = 'button';
        const st = spotState(s.name, at);
        c.append(symOf(kind), noTr(eln('b', null, spotLabel(s.name))), st.cur ? noTr(eln('span', null, st.cur.spiel)) : eln('span', null, T('frei')));
        c.setAttribute('aria-label', t.getAttribute('aria-label'));
        c.addEventListener('click', () => openSpot(s.id));
        row.append(c);
      }
      sec.append(row);
    }
    if (noPlan.length) {
      const sw = eln('button', 'link', T('Alle als Kacheln zeigen')); sw.type = 'button';
      sw.addEventListener('click', () => { roView = 'tiles'; ls.set(KP + 'roView', 'tiles'); renderRooms(); });
      const np = eln('p', 'ro-noplan'); np.append(sw); out.push(np);
    }
    const leg = eln('p', 'ro-legend');
    leg.append(symOf('free'), T(' Grün: frei · '), symOf('open'), T(' Gelb: Partie mit freien Plätzen · '), symOf('full'), T(' Grau: voll. Antippen zeigt den Tisch.'));
    out.push(leg);
    body.replaceChildren(...out);
  }

  /** Zustand auch ohne Farbe erkennbar (Farbfehlsichtigkeit): leerer, halber, voller Kreis. */
  function symOf(kind){ const s = eln('span', 'ro-sym', {free: '○', open: '◐', full: '●'}[kind] || ''); s.setAttribute('aria-hidden', 'true'); return s; }

  /** Tischansicht: läuft gerade, als Nächstes, später – mit „Ansehen“ und „Tisch hier eröffnen“. */
  function openSpot(id){
    const s = SPOTS.find(x => x.id === id);
    if (!s) { toast(T('Diesen Tisch gibt es nicht mehr.'), true); return; }
    roSpot = id; renderSpot(); if (!$('spotmodal').open) $('spotmodal').showModal();
  }
  function renderSpot(){
    const s = SPOTS.find(x => x.id === roSpot); if (!s) { $('spotmodal').close(); return; }
    $('spot-h').textContent = spotLabel(s.name);
    const sub = [FIELDS.room !== false ? s.room : '', s.hint].filter(Boolean).join(' · ');
    $('spot-sub').textContent = sub; $('spot-sub').hidden = !sub;
    const now = Date.now(), list = spotGames(s.name).filter(t => endOf(t) > now);
    const body = $('spot-body'), out = [];
    if (!list.length) out.push(eln('p', 'muted', T('Hier ist gerade nichts geplant, der Tisch ist frei.')));
    list.slice(0, 6).forEach((t, i) => {
      const running = t.startMs <= now;
      const lbl = running ? T('Läuft gerade') : i === 0 || (i === 1 && list[0].startMs <= now) ? T('Als Nächstes') : T('Später');
      const row = eln('div', 'spot-row');
      const info = eln('div', 'grow');
      const when = eln('small', 'muted'); when.append(eln('span', null, lbl), ' · ', eln('span', null, SHORT[t.tag]), ' ' + clk(t.uhrzeit + '–' + hm(endOf(t))));
      info.append(when, noTr(eln('b', null, t.spiel)), eln('div', 'muted', freeTxt(t)));
      // „Mitspielen“ gleich hier – derselbe Dialog wie auf der Karte (Name, PIN, Überschneidungen); danach zeichnet die Tischansicht neu
      const canJoin = t.status !== 'geschlossen' && !conOver && !signupLater() && free(t) > 0 && !t.teilnehmer.some(p => p.me) && !(t.warteliste || []).some(p => p.me);
      const acts = eln('div', 'spot-acts');
      if (canJoin) acts.append(btnN(T('Mitspielen'), 'btn-primary btn-sm', () => openJoin(t), 'plus'));
      acts.append(btnN(T('Ansehen'), 'btn-sm', () => { $('spotmodal').close(); if ($('roomsmodal').open) $('roomsmodal').close(); focusTable(t.id); }));
      row.append(info, acts);
      out.push(row);
    });
    body.replaceChildren(...out);
  }
  $('spot-open').addEventListener('click', () => {
    const s = SPOTS.find(x => x.id === roSpot); if (!s) return;
    // Zeit: die gewählte Zeit der Raumübersicht, sonst die nächste halbe Stunde
    const fromRooms = $('roomsmodal').open, day = fromRooms ? roDay : (dayKeys.includes(todayKey) ? todayKey : active);
    const min = fromRooms ? roMin : Math.min(23 * 60 + 30, nowSlot() + 30);
    $('spotmodal').close(); if (fromRooms) $('roomsmodal').close();
    openNew(); if (!$('modal').open) return;
    setRadio('tag', day); $('uhrzeit').value = clockOf(min); syncQuick();
    if (FIELDS.room !== false && s.room) setRoom(s.room);
    fillSpots(s.name); syncClash();
  });
  $('spot-link').addEventListener('click', async () => {
    const s = SPOTS.find(x => x.id === roSpot); if (!s) return;
    const url = location.origin + location.pathname + '?tisch=' + encodeURIComponent(s.id);
    if (await window.CV.copy(url)) { toast(T('Link zum Tisch kopiert.')); } else { toast(url, false, 8000); }
  });
  /** Tischlink (?tisch=): Die Adresse wird gleich bereinigt, darum merkt sich der Tab den Tisch – bei einer Pinnwand nur für
   *  Angemeldete öffnet die Tischansicht dann nach dem Anmelden, sobald die Tischliste da ist. */
  const KEY_SPOT_LINK = KP + 'spotLink';
  function openSpotLater(id){ try { sessionStorage.setItem(KEY_SPOT_LINK, id); } catch (_) {} pendingSpotLink(); }
  function pendingSpotLink(){
    let id = ''; try { id = sessionStorage.getItem(KEY_SPOT_LINK) || ''; } catch (_) {}
    if (!id || !SPOTS.length || document.body.classList.contains('pending')) return; // Tischliste noch nicht geladen
    try { sessionStorage.removeItem(KEY_SPOT_LINK); } catch (_) {}
    openSpot(id);
  }
  /** Pinnwand neu geladen: offene Übersicht bzw. Tischansicht mitziehen. */
  function roomsBoardChanged(){ syncRoomsChip(); if ($('roomsmodal').open) renderRooms(); if ($('spotmodal').open) renderSpot(); pendingSpotLink(); }

  // ===== 90-start.js =====
  // Fußzeile neben „Impressum“: Name und Version der Software, führt zur Website
  if (window.CV_VERSION) $('app-link').textContent = 'Con-Verwaltung ' + window.CV_VERSION; // i18n-ok: Eigenname
  /* ---------- Kontext für die Module (feste Schnittstelle, siehe PinnwandModul in 00-kern.js) ----------
   * Werkzeuge und Aktionen als Funktionen; was sich zur Laufzeit ändert (Tische, Infos, Con vorbei, Admin), nur lesend über Getter. */
  const CTX = Object.freeze({
    // Werkzeuge
    $, el, btn, icon, toast, confirmDialog, openReport, pinInput, loginPrompt, personPicker, nameInputs, nameFromInputs, claimErr, keepFocus, enterSends, withLinks,
    nameKey, gameKey, norm, withNick, fmtWhen, whenTxt, plural, isQuizName, DAYS, SHORT, T, tf, pluralT,
    // Schnittstelle zum Server
    backend, call, auth,
    // Zustand (nur lesen)
    get tables(){ return tables; }, get INFOS(){ return INFOS; }, get conOver(){ return conOver; }, get adminKey(){ return adminKey; }, get conZone(){ return conZone; },
    get dayKeys(){ return dayKeys; }, // Con-Tage kommen erst mit dem ersten Abruf (vorher Do–So)
    closedBoard, nameMode, modOn, free, endOf, whereOf, whereEl, noTr, anyOpen,
    // Aktionen des Kerns
    render, refresh, forceRefresh: () => { lastJson = ''; return refresh(); }, focusTable, openNew, startSuggestion, openMsg: (...a) => modCall('spiele', 'openMsg', ...a), renderMsgHint, updateGameList,
  });
  /** Dateien der Module und welches Modul sie einschaltet („Spiele & Flohmarkt“ enthält die Nachrichten, daher mit der Pinnwand). */
  const MODULE_FILES = [['chat', 'chat'], ['statistik', 'statistik'], ['essen', 'essen'], ['spiele', 'pinnwand'], ['spielpartner', 'spielpartner']];
  const modRequested = new Set();
  /** Eingeschaltete Module nachladen – erst nach bestätigtem Zugang (Aufruf nach dem ersten erfolgreichen Abruf). */
  function loadModules(){
    for (const [file, need] of MODULE_FILES) {
      if (modRequested.has(file) || !modOn(need)) continue;
      modRequested.add(file);
      const s = document.createElement('script'); s.src = '/pinnwand-' + file + '.js?v=' + PINNWAND_BUILD; s.async = true;
      s.onerror = () => { modRequested.delete(file); };
      document.head.append(s);
    }
  }

// Start der Pinnwand: Zwischenspeicher, erster Abruf, Live-Verbindung; Nachricht an den Ersteller; kleine Handys.
// Teil der Pinnwand – zusammengefügt von tools/pinnwand-bauen.mjs zu public/pinnwand.js (ein Block, gemeinsamer Gültigkeitsbereich).
  // Geschlossene Pinnwand (Server setzt body.pending): nichts aus dem Zwischenspeicher zeigen, bevor der Server den Zugang bestätigt
  // Vorgabetexte im HTML (translate=no, damit nichts nachträglich übersetzt wird) einmal in die gewählte Sprache bringen
  for (const id of ['status-txt', 'con-over-h', 'device-h', 'device-sub', 'dauer-val', 'max-help', 'modal-title', 'save', 'join-h', 'join-save-txt', 'con-name']) { const n = $(id); if (n && !n.firstElementChild && n.textContent.trim()) n.textContent = T(n.textContent.trim()); }
  const pendingAccess = document.body.classList.contains('pending');
  if (!pendingAccess) loadCache();
  render();
  let paramsDone = false;
  refresh().then(readParams).then(async p => {
    loginFromHash();
    if (p.admin && String(p.admin) !== adminKey) await enableAdmin(String(p.admin)); // schon aktiv (z. B. Home-Bildschirm-App) → kein erneuter Hinweis
    paramsDone = true; syncAddress(true);
    if (p.t) focusTable(String(p.t));
    else if (p.tisch) openSpotLater(String(p.tisch)); // Tischaufsteller mit QR-Code (auch erst nach dem Anmelden)
  });

  /* ---------- Kleine Handys: Filterzeile beim Herunterscrollen einklappen; quer verschwindet die ganze Zeile mit Tagen und Filtern ---------- */
  // Das Ein-/Ausklappen verschiebt den Inhalt; der Browser gleicht das per Scroll-Anker aus. Diese Ausgleichs-
  // Bewegung darf nicht als „Hochscrollen“ zählen, sonst klappt die Zeile im Wechsel auf und zu.
  // Ganz oben neu geladen heißt: wieder ganz oben anfangen. Chrome merkt sich sonst das oberste Element und läuft ihm beim Aufbau der Liste
  // hinterher – die Seite landete dann weit unten, mit eingeklappter Filterzeile. Weiter unten stellt der Browser die Stelle wie gewohnt wieder her.
  window.addEventListener('pagehide', () => { try { history.scrollRestoration = window.scrollY > 0 ? 'auto' : 'manual'; } catch (_) { /* egal */ } });
  let lastY = window.scrollY, quietUntil = 0;
  const setMin = on => { if (document.body.classList.contains('bar-min') === on) return; document.body.classList.toggle('bar-min', on); quietUntil = performance.now() + 300; };
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (performance.now() < quietUntil) { lastY = y; return; }
    const narrow = window.matchMedia('(max-width:760px), (max-width:960px) and (max-height:540px) and (orientation:landscape) and (pointer:coarse)').matches; // i18n-ok
    const past = y > $('list').offsetTop - 120, keep = !narrow || query.trim() || document.activeElement === $('q');
    if (keep || !past) setMin(false);
    else if (y < lastY - 12) setMin(false);
    else if (y > lastY + 6) setMin(true);
    lastY = y;
  }, {passive: true});

  // Die Ersatzabfrage läuft nur im Vordergrund. Uhr und Terminhinweise behalten ihren eigenen Takt.
  function goLive(){ backend.startLive(() => { if (!busy) refresh(); }, () => { modCall('spiele', 'onInbox'); if (!modCall('chat', 'onInbox') && !anyOpen()) render(); }); }
  if (!gateShown) goLive(); // mit Sperrseite erst nach der Anmeldung (liftGate)
  setInterval(tick, 30000);
  let lastPoll = Date.now();
  setInterval(() => {
    if (gateShown) return; // gesperrt: nicht weiterfragen – nach dem Einloggen und beim Zurückkehren in den Reiter wird neu geladen
    const due = backend.pollMs ? backend.pollMs() : (backend.liveOk() ? 300e3 : 60e3);
    if (!busy && document.visibilityState === 'visible' && Date.now() - lastPoll >= due - 1000) { lastPoll = Date.now(); refresh(); }
  }, 10000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !busy && (!anyOpen() || $('planmodal').open || $('infosmodal').open)) refresh(); }); // „Mein Plan“ und „Infos“ nur zum Lesen: auch offen auffrischen
  window.CV_READY?.(); // die Seite steht (stoerung.js)

})();
