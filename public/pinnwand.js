// ERZEUGT aus client/pinnwand/*.js mit tools/pinnwand-bauen.mjs – nicht von Hand ändern.
// Spieltisch-Pinnwand: Oberfläche (/c/<kürzel>), spricht über die Brücke con-api.js mit der Schnittstelle.
(() => {
  'use strict';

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
  const WD_LONG = {mo:'Montag',di:'Dienstag',mi:'Mittwoch',do:'Donnerstag',fr:'Freitag',sa:'Samstag',so:'Sonntag'};
  const WD_SHORT = {mo:'Mo',di:'Di',mi:'Mi',do:'Do',fr:'Fr',sa:'Sa',so:'So'};
  const isDateKey = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
  const wdOf = d => ['so','mo','di','mi','do','fr','sa'][new Date(d + 'T12:00:00Z').getUTCDay()];
  // Kommt ein Wochentag in der Con mehrfach vor (Cons bis 14 Tage), steht das Datum dabei.
  const dupWd = d => (typeof CON_DAYS !== 'undefined' ? CON_DAYS : []).filter(x => wdOf(x.date) === wdOf(d)).length > 1;
  const dm = d => d.slice(8, 10) + '.' + d.slice(5, 7) + '.';
  const DAYS = new Proxy(WD_LONG, {get: (o, k) => isDateKey(k) ? o[wdOf(k)] + (dupWd(k) ? ' ' + dm(k) : '') : o[k]});
  const SHORT = new Proxy(WD_SHORT, {get: (o, k) => isDateKey(k) ? o[wdOf(k)] + (dupWd(k) ? ' ' + dm(k) : '') : o[k]});
  // Räume pflegt die Orga (Server: getEventInfo().rooms). [Wert, Anzeige]; zuletzt bekannte Liste aus dem Browser.
  const KEY_ROOMS = KP + 'rooms';
  const roomPairs = list => list.map(r => [r.name, r.hint ? r.name + ' (' + r.hint + ')' : r.name]);
  let ROOM_LIST = [{name:'Birmingham',hint:''},{name:'Essen',hint:''},{name:'Kapelle oben',hint:''},{name:'Kapelle unten',hint:''},{name:'Treffpunkt Kapelle',hint:'Raum noch offen'}];
  try { const c = JSON.parse(localStorage.getItem(KEY_ROOMS) || 'null'); if (Array.isArray(c) && c.length) ROOM_LIST = c; } catch (_) {}
  let ROOMS = roomPairs(ROOM_LIST);
  const QUICK = Array.from({length:17}, (_, i) => String(i + 8).padStart(2, '0') + ':00');
  const KEY_TOKEN = KP + 'browserToken', KEY_NAME = KP + 'lastName', KEY_LINK = KP + 'linkShown';
  // Adresse der Web-App für den persönlichen Verwaltungslink. Wird beim Start vom Server geholt (getAppUrl).
  let APP_URL = '';
  const MAX_NORMAL = 30, MAX_QUIZ = 100;
  const isQuizName = s => /kneipen\s*-?\s*quiz|pub\s*-?\s*quiz/i.test(String(s || ''));
  const BOTC = 'Blood on the Clocktower';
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
  const KEY_ADMIN = KP + 'orgaKey', KEY_CACHE = KP + 'cache', KEY_WAIT = KP + 'waiting';
  let adminKey = ls.get(KEY_ADMIN) || '';
  const auth = () => token;

  /* ---------- Backend: Brücke zur Schnittstelle ---------- */
  const live = true;
  const backend = window.createConBackend(SLUG, { device: () => token, onClosed: gate => showGate(gate) });
  if (!adminKey && backend.isAdminSession()) adminKey = 'admin';
  const asError = e => e instanceof Error ? e : new Error(String((e && e.message) || e));
  const call = async (fn, ...args) => {
    if (!backend[fn]) throw new Error('Unbekannte Aktion: ' + fn);
    try { return await backend[fn](...args); } catch (e) { throw asError(e); }
  };

  /* ---------- State ---------- */
  // Con-Tage legt die Orga fest (Server: getEventInfo().days = [{key:'do', date:'2026-11-26'}, …]); zuletzt bekannte im Browser.
  const KEY_DAYS = KP + 'days';
  // Alle Zeiten der Con gelten in deutscher Zeit (Europe/Berlin, inkl. Sommer-/Winterzeit) – unabhängig von der Zeitzone des Handys.
  const BERLIN_FMT = new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Berlin', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23', weekday:'short'});
  const berlinParts = ms => { const o = {}; BERLIN_FMT.formatToParts(new Date(Number(ms))).forEach(p => { o[p.type] = p.value; }); return o; };
  const WD_KEY = {Mon:'mo', Tue:'di', Wed:'mi', Thu:'do', Fri:'fr', Sat:'sa', Sun:'so'};
  const localDate = (d = new Date()) => { const p = berlinParts(d.getTime()); return p.year + '-' + p.month + '-' + p.day; };
  /** Datum JJJJ-MM-TT + Uhrzeit HH:mm in deutscher Zeit → Zeitpunkt (ms). */
  const berlinMs = (date, time) => {
    const [y, mo, d] = date.split('-').map(Number), [h, mi] = String(time || '00:00').split(':').map(Number), guess = Date.UTC(y, mo - 1, d, h, mi);
    for (const off of [60, 120]) { const t = guess - off * 6e4, p = berlinParts(t); if (+p.year === y && +p.month === mo && +p.day === d && +p.hour === h && +p.minute === mi) return t; }
    return guess - 60 * 6e4;
  };
  let CON_DAYS = [];
  try { const c = JSON.parse(localStorage.getItem(KEY_DAYS) || 'null'); if (Array.isArray(c) && c.length && c.every(d => DAYS[d.key])) CON_DAYS = c; } catch (_) {}
  let dayKeys = CON_DAYS.length ? CON_DAYS.map(d => d.key) : ['do','fr','sa','so'];
  const todayOf = () => { const d = CON_DAYS.find(x => x.date === localDate()); return d ? d.key : (CON_DAYS.length ? undefined : ({do:'do',fr:'fr',sa:'sa',so:'so'})[WD_KEY[berlinParts(Date.now()).weekday]]); };
  let todayKey = todayOf();
  let active = todayKey || dayKeys[0], tables = [], lunch = null, loaded = false, lastJson = '', busy = false; // lunch = Mittagessen-Abfrage (oder null)
  let filterFree = false, filterMine = false, query = '';
  let mealOpen = '', mealMine = {}; const mealShow = new Set(); // Essensabfrage (vor dem ersten Zeichnen anlegen)
  let editing = null, joining = null, commenting = null, managingPeople = null, userPickedDay = false;
  const expanded = new Set();

  /* ---------- Helpers ---------- */
  const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined && txt !== null) n.textContent = txt; return n; };
  const icon = name => { const s = document.createElementNS('http://www.w3.org/2000/svg','svg'); s.setAttribute('class','i'); s.setAttribute('aria-hidden','true'); const u = document.createElementNS('http://www.w3.org/2000/svg','use'); u.setAttribute('href','#i-'+name); s.append(u); return s; };
  const btn = (label, cls, onClick, ic) => { const b = el('button','btn '+cls); b.type = 'button'; if (ic) b.append(icon(ic)); b.append(label); b.addEventListener('click', onClick); return b; };
  const minutesUntil = ms => Math.ceil((Number(ms) - Date.now()) / 60000);
  const norm = s => String(s || '').toLocaleLowerCase('de').normalize('NFD').replace(/[̀-ͯ]/g,'');
  const free = t => Math.max(0, t.maxSpieler - t.anzahl);
  const isMine = t => !!(t.own || t.teilnehmer.some(p => p.me) || (t.warteliste || []).some(p => p.me));
  const withLunch = () => lunch ? tables.concat([lunch]) : tables; // für Namen/Wiedererkennung: Mittagessen zählt mit
  const anyMine = () => withLunch().some(isMine);
  const findT = id => lunch && lunch.id === id ? lunch : tables.find(x => x.id === id);
  const withNick = (n, nick) => nick ? n + ' (' + nick + ')' : n;
  const roomLabel = r => { const x = ROOMS.find(p => p[0] === r); return x ? x[1] : r; };
  /* ---------- Felder beim Tisch eröffnen (Orga wählt) ---------- */
  let FIELDS = { room: true, duration: true, description: true, extra: { on: false, label: '', required: false } };
  /** Wo findet die Partie statt? Raum und/oder eigenes Feld, z. B. „Saal · Tisch-Nr. 5“. */
  const whereOf = t => [t.raum ? roomLabel(t.raum) : '', t.extra ? (FIELDS.extra.label ? FIELDS.extra.label + ' ' : '') + t.extra : ''].filter(Boolean).join(' · ');
  function applyFields(f){
    if (f && typeof f === 'object') FIELDS = f;
    $('raum-f').hidden = !FIELDS.room; $('dauer-f').hidden = !FIELDS.duration; $('beschreibung-f').hidden = !FIELDS.description;
    $('extra-f').hidden = !FIELDS.extra.on; $('extra-l').textContent = FIELDS.extra.label || 'Feld'; $('extra-opt').hidden = !!FIELDS.extra.required;
  }
  let conOver = false, eventInfo = null, statsAutoOpened = false;

  function rel(ms, endMs){
    const m = minutesUntil(ms);
    if (!Number.isFinite(m)) return {txt:'', cls:''};
    if (Number(endMs) ? Date.now() >= Number(endMs) : m <= -120) return {txt:'beendet', cls:''};
    if (m <= 0) return {txt:'läuft seit '+fmtDur(-m), cls:'live'};
    if (m <= 60) return {txt:'in '+fmtDur(m), cls:'soon'};
    if (m < 60*24) return {txt:'in '+fmtDur(m), cls:''};
    return {txt:'', cls:''};
  }
  // Spieldauer: 30–300 Min., 300 = „5+ Std.“
  function durTxt(min){ min = Number(min) || 120; if (min >= 300) return '5+ Std.'; const h = Math.floor(min/60), half = min % 60 ? '½' : ''; return (h ? h + half : half) + ' Std.'; }
  const endOf = t => Number(t.endMs) || t.startMs + (Number(t.dauerMin) || 120) * 60000;
  const isOver = t => endOf(t) <= Date.now() ? 1 : 0; // beendete Partien stehen am Ende des Tages unter „Vorbei“
  function fmtDur(m){ if (m < 1) return 'gerade eben'; if (m < 60) return m+' Min.'; const h = Math.floor(m/60), r = m%60; return h+' Std.'+(r ? ' '+r+' Min.' : ''); }

  function activityText(e){
    const dt = new Date(Number(e.atMs));
    const day = dt.toLocaleDateString('de-DE', {timeZone:'Europe/Berlin',day:'2-digit',month:'2-digit',year:'numeric'});
    const time = dt.toLocaleTimeString('de-DE', {timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'});
    const when = ' am ' + day + ' um ' + time + ' Uhr';
    if (e.action === 'nachgerueckt') return e.name + ' ist' + when + ' von der Warteliste nachgerückt.';
    if (e.action === 'uebernommen') return e.name + ' hat den Eintrag' + when + ' auf das eigene Handy übernommen.';
    if (e.action === 'warteliste-entfernt') return e.name + ' wurde' + when + ' von ' + e.actor + ' von der Warteliste entfernt.';
    if (e.action === 'beigetreten') return e.name + ' hat sich' + when + ' eingetragen.';
    if (e.action === 'abgemeldet') return e.name + ' hat sich' + when + ' abgemeldet.';
    if (e.action === 'warteliste') return e.name + ' steht seit' + when.replace(' am ', ' ') + ' auf der Warteliste.';
    if (e.action === 'eroeffnet') return 'Tisch' + when + ' von ' + e.actor + ' eröffnet.';
    if (e.action === 'bearbeitet') return 'Tisch' + when + ' von ' + e.actor + ' geändert.';
    if (e.action === 'geschlossen') return 'Anmeldung' + when + ' von ' + e.actor + ' geschlossen.';
    if (e.action === 'wieder-geoeffnet') return 'Anmeldung' + when + ' von ' + e.actor + ' wieder geöffnet.';
    return 'Mitspieler ' + e.name + ' wurde' + when + ' von ' + e.actor + ' ' + (e.action === 'entfernt' ? 'entfernt' : 'hinzugefügt') + '.';
  }

  function avatarColor(name){
    let h = 0; for (const c of String(name)) h = (h*31 + c.codePointAt(0)) >>> 0;
    const hues = [150, 28, 200, 340, 265, 95, 12, 185];
    return `hsl(${hues[h % hues.length]} 42% 42%)`;
  }
  function initials(name){ const p = String(name).replace(/[^\p{L}\p{N}\s]/gu,'').trim().split(/\s+/).filter(Boolean); if (!p.length) return '?'; return ((p[0]||'?')[0] + (p.length > 1 ? p[p.length-1][0] : (p[0][1]||''))).toUpperCase(); }

  /* ---------- Toast ---------- */
  // Meldungen liegen als Popover in der obersten Ebene, damit sie auch über offenen Dialogen sichtbar sind.
  function toast(msg, bad, ms){
    const host = $('toasts');
    if (host.showPopover) { try { if (host.matches(':popover-open')) host.hidePopover(); host.showPopover(); } catch (_) {} }
    else { const d = [...document.querySelectorAll('dialog[open]')].pop(); (d || document.body).append(host); }
    const n = el('div', 'toast'+(bad?' bad':'')); n.append(icon(bad?'x':'check'), msg);
    host.append(n); setTimeout(() => n.remove(), ms || 3400);
  }

  /* ---------- Dialog helpers ---------- */
  document.querySelectorAll('dialog').forEach(d => {
    d.addEventListener('click', e => { if (e.target === d && !busy) d.close(); });
    d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => d.close()));
  });
  const anyOpen = () => [...document.querySelectorAll('dialog')].some(d => d.open);

  function confirmDialog(title, text, okLabel, danger, noLabel){
    return new Promise(resolve => {
      const d = $('confirmmodal'); $('confirm-h').textContent = title; $('confirm-text').textContent = text;
      const yes = $('confirm-yes'), no = $('confirm-no');
      no.textContent = noLabel || 'Abbrechen'; yes.textContent = okLabel; yes.className = 'btn ' + (danger ? 'btn-danger' : 'btn-primary');
      const done = v => { yes.onclick = no.onclick = null; d.onclose = null; if (d.open) d.close(); resolve(v); };
      yes.onclick = () => done(true); no.onclick = () => done(false); d.onclose = () => done(false);
      d.showModal(); no.focus();
    });
  }

  function setBusy(v, btnEl){
    busy = v;
    ['save','join-save','comment-save','people-save','refresh'].forEach(id => $(id).disabled = v);
    if (btnEl) btnEl.classList.toggle('loading', v);
  }

  /* ---------- Rendering ---------- */
  // Mit Suchbegriff wird über alle Tage gesucht; die Tabs zeigen dann die Treffer je Tag.
  const searching = () => query.trim() !== '';
  const allDays = () => searching() || filterMine; // Suche und „Meine“ zeigen alle Tage
  // Archiv: eigener Reiter mit allen vergangenen Partien (Ende + 1 Std. vorbei), neueste zuerst.
  let archiveMode = false, archive = null, archiveLoading = false;
  async function loadArchive(){
    archiveLoading = true;
    try { archive = await call('listArchive', auth()); }
    catch (e) { if (archiveMode) toast(e.message, true); }
    finally { archiveLoading = false; }
    if (archiveMode) render(); else renderDays();
  }
  function renderDays(){
    const nav = $('days'); nav.replaceChildren();
    const hits = allDays() && !archiveMode ? visibleTables() : null;
    dayKeys.forEach(k => {
      const n = (hits || tables).filter(t => t.tag === k).length;
      const b = el('button','day'); b.type = 'button'; b.setAttribute('role','tab'); b.setAttribute('aria-selected', String(!hits && !archiveMode && active === k));
      const name = el('span'); name.append(el('span','long',DAYS[k]), el('span','short',SHORT[k]));
      b.append(name, el('small', null, !loaded ? '…' : hits ? (n === 1 ? '1 Treffer' : n+' Treffer') : (n === 1 ? '1 Partie' : n+' Partien')));
      b.addEventListener('click', () => {
        active = k; userPickedDay = true; archiveMode = false;
        if (allDays()) { query = ''; $('q').value = ''; $('q-clear').hidden = true; setMine(false); }
        render(); window.scrollTo({top: Math.min(window.scrollY, $('bar').offsetTop), behavior:'smooth'});
      });
      nav.append(b);
    });
    const a = el('button','day arch'); a.type = 'button'; a.setAttribute('role','tab'); a.setAttribute('aria-selected', String(archiveMode));
    const an = el('span', null, 'Archiv');
    a.append(an, el('small', null, archive == null ? 'vergangen' : archive.length === 1 ? '1 Partie' : archive.length + ' Partien'));
    a.addEventListener('click', () => {
      archiveMode = true; render(); loadArchive();
      window.scrollTo({top: Math.min(window.scrollY, $('bar').offsetTop), behavior:'smooth'});
    });
    nav.append(a);
  }

  function visibleTables(){
    const q = norm(query.trim()), all = allDays() || archiveMode;
    return (archiveMode ? archive || [] : tables).filter(t => all || t.tag === active)
      .filter(t => !filterFree || (t.status === 'offen' && free(t) > 0 && endOf(t) > Date.now() && !t.teilnehmer.some(p => p.me)))
      .filter(t => !filterMine || isMine(t))
      .filter(t => !q || norm([t.spiel, t.raum, t.ersteller, t.mitleitung || '', t.beschreibung, ...t.teilnehmer.map(p => p.name)].join(' ')).includes(q))
      // Chronologisch: erst nach Tag (Do → So), dann Startzeit; 24:00 bleibt beim gewählten Tag.
      .sort(archiveMode ? (a,b) => b.startMs - a.startMs || a.spiel.localeCompare(b.spiel,'de')
                        : (a,b) => isOver(a) - isOver(b) || dayKeys.indexOf(a.tag) - dayKeys.indexOf(b.tag) || a.startMs - b.startMs || a.spiel.localeCompare(b.spiel,'de'));
  }

  /* ---------- Deine nächste Partie ---------- */
  function renderNextUp(){ renderNextUpInner(); renderMsgHint(); renderPushHint(); renderMealHint(); }
  function renderMealHint(){
    const old = $('meal-hint'); if (old) old.remove();
    const done = backend.mealPolls().filter(p => backend.mealAnswered(p.id) && !mealShow.has(p.id)), reg = backend.mealRegistrations();
    if (!loaded || (!done.length && !reg.length)) return;
    const row = el('div', 'nu-row'); row.id = 'meal-hint';
    // Essen aus der Anmeldung: nur anzeigen, nicht noch einmal abfragen
    reg.forEach(r => {
      const n = r.days.length, what = !r.meals ? 'ohne Essen'
        : r.stay === 'night' ? 'Übernachtung mit Essen (' + n + (n === 1 ? ' Nacht)' : ' Nächte)')
        : 'Tagesgast mit Essen (' + r.days.map(d => SHORT[d] || d.slice(8, 10) + '.' + d.slice(5, 7) + '.').join(', ') + ')';
      const diet = r.meals && r.diet === 'veg' ? ' · vegetarisch' : r.meals && r.diet === 'vegan' ? ' · vegan' : '';
      const s = el('span', 'nu-more meal-reg'); s.setAttribute('role', 'note');
      s.append('🍽️ ' + (reg.length > 1 ? r.name + ' – ' : '') + 'Laut Anmeldung: ' + what + diet);
      row.append(s);
    });
    done.forEach(p => { const b = el('button', 'nu-more'); b.type = 'button'; b.append('🍽️ Essen: meine Auswahl' + (done.length > 1 ? ' (' + p.title + ')' : ''));
      b.addEventListener('click', () => { mealShow.add(p.id); mealOpen = p.id; render(); const c = document.querySelector('.card[data-meal="' + CSS.escape(p.id) + '"]'); if (c) c.scrollIntoView({block: 'center', behavior: 'smooth'}); }); row.append(b); });
    const box = $('next-up'); box.hidden = false; box.append(row);
  }
  /* ---------- Push: „Benachrichtigen, wenn ich nachrücke“ ---------- */
  const KEY_PUSH = KP + 'push';
  const pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const b64uBytes = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
  function renderPushHint(){
    const old = $('push-hint'); if (old) old.remove();
    const state = ls.get(KEY_PUSH);
    if (!loaded || conOver || !myNames().length || state === 'on' || state === 'off') return;
    if (!pushSupported && !isIOS) return;
    if (pushSupported && Notification.permission === 'denied') return;
    const row = el('div', 'nu-row'); row.id = 'push-hint';
    const b = el('button', 'nu-more'); b.type = 'button'; b.append(icon('star'), 'Benachrichtigen, wenn ich nachrücke oder die Orga etwas mitteilt');
    b.addEventListener('click', enablePush);
    const no = el('button', 'nu-more'); no.type = 'button'; no.append('Nicht jetzt'); no.addEventListener('click', () => { ls.set(KEY_PUSH, 'off'); renderPushHint(); });
    row.append(b, no); const box = $('next-up'); box.hidden = false; box.append(row);
  }
  async function enablePush(){
    if (isIOS && !standalone()) {
      await confirmDialog('Erst zum Home-Bildschirm hinzufügen', 'Auf dem iPhone gibt es Benachrichtigungen nur in der App auf dem Home-Bildschirm:\n\n1. Unten auf „Teilen“ tippen (Quadrat mit Pfeil).\n2. „Zum Home-Bildschirm“ wählen.\n3. Die Pinnwand über das neue Symbol öffnen, mit Name + PIN anmelden und hier noch einmal tippen.', 'Verstanden', false, 'Schließen');
      return;
    }
    if (!pushSupported) { toast('Dieser Browser kann keine Benachrichtigungen.', true); return; }
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { toast(perm === 'denied' ? 'Benachrichtigungen sind blockiert – in den Einstellungen des Browsers erlauben.' : 'Keine Benachrichtigungen.', true, 6000); renderPushHint(); return; }
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(await backend.pushKey()) });
      if (!(await backend.pushSubscribe(sub.toJSON()))) throw new Error('Der Server hat dieses Gerät nicht gespeichert. Bitte mit Name + PIN neu anmelden und noch einmal versuchen.');
      ls.set(KEY_PUSH, 'on'); ls.set(KEY_PUSH + '.who', myNames().map(nameKey).sort().join(','));
      toast('Benachrichtigungen an – du erfährst sofort, wenn du nachrückst oder die Orga etwas mitteilt.', false, 5000); renderPushHint();
    } catch (e) { toast('Benachrichtigungen gingen nicht: ' + e.message, true, 6000); }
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
    const why = waiting ? 'Dann meldet sich dein Handy, sobald du von der Warteliste nachrückst – und wenn die Orga etwas mitteilt.' : 'Dann meldet sich dein Handy, wenn du von einer Warteliste nachrückst oder die Orga etwas mitteilt.';
    const iosTab = isIOS && !standalone();
    const yes = await confirmDialog('Benachrichtigungen einschalten?', why + (iosTab ? '\n\nAuf dem iPhone geht das nur in der App auf dem Home-Bildschirm.' : '') + '\n\nÄndern kannst du das jederzeit unter „Anmelden & Benachrichtigungen“.', iosTab ? 'Zeig mir, wie' : 'Einschalten', false, 'Nicht jetzt');
    if (yes) enablePush(); else if (!iosTab) { ls.set(KEY_PUSH, 'off'); renderPushHint(); }
  }
  /* Benachrichtigungen im Dialog „Wiedererkennung & PIN“: Zustand, Einschalten, Test, Ausschalten – jederzeit erreichbar */
  async function renderPushSec(){
    const sec = $('push-sec'), st = $('push-state'), acts = $('push-actions');
    sec.hidden = !myNames().length; if (sec.hidden) return;
    acts.replaceChildren(); const say = t => { st.textContent = t; };
    if (isIOS && !standalone()) return say('Auf dem iPhone gibt es Benachrichtigungen nur in der App auf dem Home-Bildschirm: unten „Teilen“ › „Zum Home-Bildschirm“. Dann die Pinnwand über das neue Symbol öffnen, mit Name + PIN anmelden und hier einschalten.');
    if (!pushSupported) return say('Dieser Browser kann keine Benachrichtigungen. Tipp: Pinnwand in Chrome, Firefox, Edge oder (iPhone) als App auf dem Home-Bildschirm öffnen.');
    if (Notification.permission === 'denied') return say(isIOS ? 'Blockiert. Einschalten in den iPhone-Einstellungen › Mitteilungen › „' + (document.title || 'Pinnwand') + '“ › Mitteilungen erlauben. Danach hier noch einmal öffnen.' : 'Im Browser blockiert. Beim Schloss-Symbol neben der Adresse „Benachrichtigungen“ erlauben, dann hier einschalten.');
    let sub = null; try { sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); } catch (_) {}
    const on = sub && Notification.permission === 'granted';
    const b = (t, cls, fn) => { const x = el('button', 'btn btn-sm ' + cls, t); x.type = 'button'; x.addEventListener('click', () => fn(x)); acts.append(x); return x; };
    if (!on) { say('Aus. Einschalten, um zu erfahren, wenn du nachrückst oder die Orga etwas mitteilt.'); b('Einschalten', 'btn-primary', () => enablePush()); return; }
    say('An auf diesem Gerät.');
    b('Test senden', 'btn-soft', async x => {
      x.disabled = true;
      try {
        let r = await backend.pushTest(sub.endpoint);
        if (!r.registered) { // Gerät dem Server (neu) bekannt machen, dann gleich noch einmal
          if (!(await backend.pushSubscribe(sub.toJSON()))) throw new Error('Der Server kennt dieses Gerät nicht. Bitte mit Name + PIN neu anmelden.');
          ls.set(KEY_PUSH, 'on'); say('Dieses Gerät war beim Server nicht angemeldet – jetzt ist es das. In 20 Sekunden noch einmal testen.'); return;
        }
        if (r.ok) { say('Test gesendet – die Benachrichtigung sollte gleich erscheinen. Kommt nichts: Fokus/„Nicht stören“ prüfen' + (isIOS ? ' und in den iPhone-Einstellungen › Mitteilungen die Pinnwand-App.' : ' und die Benachrichtigungen des Systems für den Browser.')); }
        else say('Der Push-Dienst (' + r.service + ') hat abgelehnt: ' + r.status + (r.detail ? ' – ' + r.detail : '') + '. Bitte „Ausschalten“ und neu einschalten; hilft das nicht, der Orga diese Meldung schicken.');
      } catch (e) { say(e.message); }
      finally { x.disabled = false; }
    });
    b('Ausschalten', 'btn-ghost', async () => {
      try { await backend.pushUnsubscribe(sub.endpoint); await sub.unsubscribe(); } catch (_) {}
      ls.set(KEY_PUSH, 'off'); renderPushHint(); renderPushSec(); toast('Benachrichtigungen auf diesem Gerät aus.');
    });
  }
  // Neue Person auf diesem Gerät angemeldet: auch für sie das Abo hinterlegen (nur wenn sich die Personen geändert haben)
  async function syncPush(){
    if (ls.get(KEY_PUSH) !== 'on' || !pushSupported || Notification.permission !== 'granted') return;
    const who = myNames().map(nameKey).sort().join(','); if (!who || who === ls.get(KEY_PUSH + '.who')) return;
    try { const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription(); if (sub) { await backend.pushSubscribe(sub.toJSON()); ls.set(KEY_PUSH + '.who', who); } } catch (_) {}
  }
  // Neue Nachrichten (Direktnachrichten, Flohmarkt) gut sichtbar oben anzeigen
  function renderMsgHint(){
    const n = backend.marketUnread(), box = $('next-up'), old = $('msg-hint'); if (old) old.remove();
    if (!n || !loaded) return;
    const row = el('div', 'nu-row'); row.id = 'msg-hint';
    const b = el('button', 'nu-more'); b.type = 'button'; b.append(icon('chat'), (n === 1 ? '1 neue Nachricht' : n + ' neue Nachrichten'));
    b.addEventListener('click', () => openGames('inbox')); row.append(b);
    box.hidden = false; box.prepend(row);
  }
  function renderNextUpInner(){
    const box = $('next-up'), now = Date.now();
    const mine = tables.filter(t => t.teilnehmer.some(p => p.me) || t.own).filter(t => t.startMs + 30*60000 > now).sort((a,b) => a.startMs - b.startMs);
    const waiting = tables.filter(t => (t.warteliste || []).some(p => p.me));
    if (loaded && !conOver && !anyMine() && !myNames().length) {
      box.hidden = false; const row = el('div', 'nu-row'), b = el('button', 'nu-more'); b.type = 'button';
      b.append(icon('leave'), 'Schon dabei? Hier anmelden (' + (modOn('konten') ? 'Benutzername oder ' : '') + 'Name + PIN)'); b.addEventListener('click', () => openDevice());
      row.append(b); box.replaceChildren(row); return;
    }
    // Erkannt (Einträge gehören diesem Gerät): klein „Angemeldet als …“ – Antippen öffnet Wiedererkennung & PIN.
    const who = loaded && !conOver ? myNames() : [];
    const whoRow = () => { const w = el('button', 'nu-who'); w.type = 'button'; w.append(icon('seat'), 'Angemeldet als: ', el('b', null, who.join(', '))); w.setAttribute('aria-label', 'Angemeldet als ' + who.join(', ') + '. PIN und Benachrichtigungen öffnen'); w.addEventListener('click', () => openDevice()); return w; };
    if (!loaded || conOver || (!mine.length && !waiting.length)) {
      if (who.length) { box.hidden = false; box.replaceChildren(whoRow()); } else { box.hidden = true; box.replaceChildren(); }
      return;
    }
    box.hidden = false; box.replaceChildren();
    if (who.length) box.append(whoRow());
    if (mine.length) {
      const t = mine[0], m = minutesUntil(t.startMs), playing = t.teilnehmer.some(p => p.me);
      const b = el('button', 'nu' + (m <= 0 ? ' live' : m <= 15 ? ' soon' : '')); b.type = 'button';
      const ic = el('span', 'nu-ic'); ic.append(icon(m <= 0 ? 'star' : 'clock'));
      const txt = el('span', 'nu-txt');
      const when = m <= 0 ? 'läuft seit ' + fmtDur(-m) : m < 12*60 ? 'in ' + fmtDur(m) : '';
      txt.append(el('span', 'nu-k', m <= 0 ? 'Läuft gerade' : m <= 15 ? 'Gleich geht’s los' : playing ? 'Deine nächste Partie' : 'Dein nächster Tisch'),
        el('span', 'nu-t', t.spiel), el('span', 'nu-s', [DAYS[t.tag] + ', ' + t.uhrzeit + ' Uhr', whereOf(t), when].filter(Boolean).join(' · ')));
      const go = icon('chev'); go.setAttribute('class', 'i nu-go');
      b.append(ic, txt, go); b.setAttribute('aria-label', txt.textContent + '. Zur Partie springen');
      b.addEventListener('click', () => focusTable(t.id));
      box.append(b);
    }
    if (pinMissing.length) { const pr = el('div', 'nu-row'), pb = el('button', 'nu-more'); pb.type = 'button'; pb.append(icon('lock'), 'PIN festlegen für ' + pinMissing.join(', ')); pb.addEventListener('click', () => openDevice()); pr.append(pb); box.append(pr); }
    const nextCal = mine.length && minutesUntil(mine[0].startMs) > 15 && !readJson(KEY_CAL, {})[mine[0].id] ? mine[0] : null;
    if (mine.length > 1 || waiting.length || nextCal) {
      const row = el('div', 'nu-row');
      if (nextCal) { const cb = el('button', 'nu-more'); cb.type = 'button'; cb.append(icon('cal'), 'In den Kalender'); cb.addEventListener('click', () => openCal(nextCal)); row.append(cb); }
      if (mine.length > 1) { const more = el('button', 'nu-more'); more.type = 'button'; more.append(icon('star'), 'Alle ' + mine.length + ' eigenen Partien'); more.addEventListener('click', () => { setMine(true); render(); window.scrollTo({top: $('bar').offsetTop, behavior: 'smooth'}); }); row.append(more); }
      waiting.forEach(t => {
        const pos = t.warteliste.findIndex(p => p.me) + 1, w = el('button', 'nu-wait'); w.type = 'button';
        w.append(el('span', 'badge wait', 'Warteliste ' + pos + '.'), el('span', null, t.spiel + ' · ' + SHORT[t.tag] + ' ' + t.uhrzeit));
        w.addEventListener('click', () => focusTable(t.id)); row.append(w);
      });
      box.append(row);
    }
  }

  /* ---------- Zu einer Partie springen (Teilen-Link, „Nächste Partie“) ---------- */
  function focusTable(id){
    const t = tables.find(x => x.id === id);
    if (!t) { toast('Diese Partie ist nicht mehr auf der Pinnwand – vorbei oder gelöscht.', true); return; }
    query = ''; $('q').value = ''; $('q-clear').hidden = true; filterFree = false; $('f-free').setAttribute('aria-pressed', 'false'); setMine(false);
    active = t.tag; userPickedDay = true; setCardOpen(id, true); render();
    const c = document.querySelector('.card[data-id="' + CSS.escape(id) + '"]');
    if (c) { c.scrollIntoView({block: 'center', behavior: 'smooth'}); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); }
  }

  /* ---------- Kalender (A) ---------- */
  const KEY_CAL = KP + 'calendar', KEY_REM = KP + 'reminded';
  const readJson = (k, d) => { try { return JSON.parse(ls.get(k) || '') || d; } catch (_) { return d; } };
  const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
  const gDate = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  function calChanged(t){ const c = readJson(KEY_CAL, {})[t.id]; return !!c && (c.s !== t.startMs || c.r !== t.raum); }
  function markCal(t){ const c = readJson(KEY_CAL, {}); c[t.id] = {s: t.startMs, r: t.raum}; ls.set(KEY_CAL, JSON.stringify(c)); }
  async function openCal(t){
    if (live && !APP_URL) { try { APP_URL = await call('getAppUrl'); } catch (_) {} }
    $('cal-title').textContent = [t.spiel, DAYS[t.tag] + ', ' + t.uhrzeit + ' Uhr', whereOf(t)].filter(Boolean).join(' · ');
    const link = shareUrl(t);
    const google = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(t.spiel + ' (' + conName + ')') +
      '&dates=' + gDate(t.startMs) + '/' + gDate(endOf(t)) + '&location=' + encodeURIComponent(whereOf(t)) +
      '&details=' + encodeURIComponent('Spieltisch: ' + conName + (APP_URL || !live ? '\nZur Partie: ' + link : ''));
    const opt = (href, ic, title, sub, download) => {
      const a = el('a', 'cal-opt'); a.href = href; a.target = '_blank'; a.rel = 'noopener';
      if (download) a.setAttribute('download', 'partie.ics');
      const tx = el('span'); tx.append(title, el('small', null, sub)); a.append(icon(ic), tx);
      a.addEventListener('click', () => { markCal(t); setTimeout(() => { if ($('calmodal').open) $('calmodal').close(); render(); toast('Kalender wird geöffnet …'); }, 300); });
      return a;
    };
    const ics = opt(backend.icsUrl(t.id), 'cal', isApple ? 'iPhone / Apple-Kalender' : 'Kalender-Datei (.ics)',
      isApple ? 'Mit Erinnerung 15 Min. vorher' : 'Samsung, Outlook, Apple … · mit Erinnerung 15 Min. vorher', true);
    const g = opt(google, 'cal', 'Google Kalender', 'Erinnerung nach deinen Google-Einstellungen');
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
      toast('⏰ ' + (m > 0 ? 'In ' + fmtDur(m) : 'Jetzt') + ': ' + [t.spiel, whereOf(t)].filter(Boolean).join(' · '), false, 12000);
      try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate([200, 100, 200]); } catch (_) {}
    });
    ls.set(KEY_REM, JSON.stringify(done.slice(-50)));
  }
  // Partie verlegt, nachdem sie im Kalender gelandet ist: einmal deutlich melden.
  function checkCalChanges(){
    const c = readJson(KEY_CAL, {});
    tables.forEach(t => { const e = c[t.id]; if (e && calChanged(t) && !e.n) { e.n = 1; toast('📅 „' + t.spiel + '“ wurde verlegt – bitte Kalendereintrag aktualisieren.', true, 9000); } });
    ls.set(KEY_CAL, JSON.stringify(c));
  }

  /* ---------- Teilen ---------- */
  const shareUrl = t => location.origin + '/c/' + SLUG + '?t=' + encodeURIComponent(t.id);
  async function shareTable(t){
    if (live && !APP_URL) { try { APP_URL = await call('getAppUrl'); } catch (_) {} }
    if (live && !APP_URL) { toast('Link gerade nicht verfügbar. Bitte gleich noch einmal versuchen.', true); return; }
    const f = free(t), url = shareUrl(t); // nie den persönlichen Link (k=) teilen
    const text = t.spiel + ' – ' + DAYS[t.tag] + ', ' + t.uhrzeit + ' Uhr' + (whereOf(t) ? ' · ' + whereOf(t) : '') + (t.status === 'offen' && f > 0 ? ' · noch ' + (f === 1 ? '1 Platz' : f + ' Plätze') + ' frei' : '');
    if (navigator.share) {
      try { await navigator.share({title: t.spiel, text, url}); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const ok = await copyText(text + '\n' + url);
    toast(ok ? 'Link kopiert – z. B. in WhatsApp einfügen' : 'Kopieren nicht möglich', !ok);
  }

  /**
   * Neu zeichnen, ohne dass die Seite springt: Die Liste behält während des Neuaufbaus ihre Höhe, und die oberste
   * sichtbare Karte steht danach wieder an derselben Stelle (auch wenn darüber etwas dazukam oder wegfiel).
   */
  function render(){
    const list = $('list'), barBottom = $('bar').getBoundingClientRect().bottom;
    let anchor = null;
    if (window.scrollY > 0) {
      const c = [...list.querySelectorAll('.card[data-id]')].find(x => x.getBoundingClientRect().bottom > barBottom + 8);
      if (c) anchor = {id: c.dataset.id, top: c.getBoundingClientRect().top};
    }
    list.style.minHeight = list.offsetHeight + 'px';
    try { renderNow(); } finally { list.style.minHeight = ''; }
    if (anchor) {
      const c = list.querySelector('.card[data-id="' + CSS.escape(anchor.id) + '"]');
      if (c) { const d = c.getBoundingClientRect().top - anchor.top; if (Math.abs(d) > 1) window.scrollBy(0, d); }
    }
  }
  function renderNow(){
    renderDays();
    const list = $('list'); list.replaceChildren();
    if (!loaded) { list.append(skeleton()); $('counts').textContent = ''; return; }
    renderNextUp();
    if (archiveMode) return renderArchive(list);
    const all = allDays();
    const dayAll = all ? tables : tables.filter(t => t.tag === active);
    const seats = dayAll.filter(t => t.status === 'offen' && !isOver(t)).reduce((s,t) => s + free(t), 0);
    const data = visibleTables();
    const filtered = data.length !== dayAll.length;
    $('counts').replaceChildren();
    const c = $('counts');
    if (all) { c.append(el('b', null, data.length), (searching() ? ' Treffer' : data.length === 1 ? ' eigene Partie' : ' eigene Partien') + ' an allen Tagen'); }
    else if (filtered) { c.append(el('b', null, data.length), ' von '+dayAll.length+' Partien'); }
    else { c.append(el('b', null, dayAll.length), dayAll.length === 1 ? ' Partie' : ' Partien', ' · ', el('b', null, seats), seats === 1 ? ' freier Platz' : ' freie Plätze'); }

    if (lunch && !all && active === lunch.tag) list.append(lunchCard(lunch)); // angepinnt, unabhängig von Filtern
    // Essensabfrage: einmal zeigen, bis jemand von diesem Gerät abgeschickt hat (danach über „Essen: meine Auswahl“)
    backend.mealPolls().filter(p => mealShow.has(p.id) || !backend.mealAnswered(p.id)).forEach(p => list.append(mealCard(p)));
    if (!data.length) { if (!conOver) list.append(emptyState(dayAll.length > 0)); return; }

    // Je volle Stunde eine Gruppe: 17:00 und 17:30 stehen unter „17:00 Uhr“ (jede Karte zeigt ihre eigene Startzeit)
    const groups = new Map();
    data.forEach(t => { const k = (isOver(t) ? 'x ' : '') + (all ? t.tag+' ' : '')+hourOf(t); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
    let pastShown = false;
    groups.forEach(items => {
      if (!pastShown && isOver(items[0])) {
        pastShown = true;
        const n = data.filter(isOver).length;
        list.append(el('div', 'past-h', n === 1 ? 'Vorbei · 1 Partie' : 'Vorbei · ' + n + ' Partien'));
      }
      const g = el('section','group'), t0 = items[0];
      const h = el('h2','group-h'); h.append(el('span','t', (all ? DAYS[t0.tag]+', ' : '')+hourOf(t0)+' Uhr'));
      const end = Math.max(...items.map(endOf)); // Gruppe gilt als beendet, wenn alle ihre Partien vorbei sind
      const r = rel(items[0].startMs, end); const rs = el('span','rel '+r.cls, r.txt); rs.dataset.ms = items[0].startMs; rs.dataset.end = end; h.append(rs);
      const grid = el('div','cards'); items.forEach(t => grid.append(card(t)));
      g.append(h, grid); list.append(g);
    });
  }

  /** Volle Stunde des Beginns („17:30“ → „17:00“) – Überschrift einer Gruppe. */
  function hourOf(t){ return String(t.uhrzeit || '').slice(0, 2) + ':00'; }

  function renderArchive(list){
    const c = $('counts'); c.replaceChildren();
    if (archive == null) { list.append(skeleton()); c.textContent = 'Archiv wird geladen …'; return; }
    const data = visibleTables();
    c.append(el('b', null, data.length), (data.length === 1 ? ' vergangene Partie' : ' vergangene Partien') + (data.length !== archive.length ? ' von ' + archive.length : '') + ' · neueste zuerst');
    if (!data.length) {
      const e = el('div','empty'); e.append(el('div','big','🗂️'), el('h2', null, archive.length ? 'Keine passenden Partien im Archiv' : 'Noch nichts im Archiv'),
        el('p', null, archive.length ? 'Probier eine andere Suche oder entferne die Filter.' : 'Eine Partie kommt eine Stunde nach ihrem geplanten Ende hierher.'));
      list.append(e); return;
    }
    const groups = new Map();
    data.forEach(t => { const k = t.tag + ' ' + hourOf(t); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
    groups.forEach(items => {
      const g = el('section','group'), t0 = items[0];
      const h = el('h2','group-h'); h.append(el('span','t', DAYS[t0.tag] + ', ' + hourOf(t0) + ' Uhr'));
      const grid = el('div','cards'); items.forEach(t => grid.append(card(t)));
      g.append(h, grid); list.append(g);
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
      e.append(el('div','big','🔍'), el('h2', null, filterMine && !searching() ? 'Noch keine eigenen Partien' : 'Keine passenden Partien'), el('p', null, filterMine && !searching() ? 'Eröffne einen Tisch oder melde dich irgendwo an – dann erscheint es hier.' : searching() ? 'Gesucht wurde an allen Tagen. Probier einen anderen Begriff oder entferne die Filter.' : 'Probier eine andere Suche oder entferne die Filter.'));
      e.append(btn('Filter zurücksetzen','btn-soft', resetFilters));
    } else {
      e.append(el('div','big','🎲'), el('h2', null, 'Noch nichts geplant am '+DAYS[active]), el('p', null, 'Eröffne den ersten Spieltisch, dann können sich andere dazusetzen.'));
      e.append(btn('Tisch eröffnen','btn-primary', openNew, 'plus'));
    }
    return e;
  }

  function resetFilters(){ query = ''; $('q').value = ''; $('q-clear').hidden = true; filterFree = filterMine = false; $('f-free').setAttribute('aria-pressed','false'); $('f-mine').setAttribute('aria-pressed','false'); $('mobile-mine').setAttribute('aria-pressed','false'); render(); }

  // Aufgeklappte Karten (pro Tab gemerkt). Bei Suche sind alle offen, damit Treffer in Namen/Kommentaren sichtbar sind.
  const KEY_OPEN = KP + 'openCards';
  const openCards = new Set((() => { try { return JSON.parse(sessionStorage.getItem(KEY_OPEN) || '[]'); } catch (_) { return []; } })());
  // Bei einer Suche öffnen sich nur Karten, deren Treffer in den Details steckt (Mitspieler, Kommentare, Hinweise) –
  // nicht mehr alle (Android füllte das Suchfeld teils automatisch, dann waren alle Karten offen).
  const headMatch = t => norm([t.spiel, t.raum, t.ersteller, t.mitleitung || ''].join(' ')).includes(norm(query.trim()));
  const cardOpen = t => openCards.has(t.id) || (searching() && !headMatch(t));
  function setCardOpen(id, on){ on ? openCards.add(id) : openCards.delete(id); try { sessionStorage.setItem(KEY_OPEN, JSON.stringify([...openCards])); } catch (_) {} }
  function card(t){
    const f = free(t), closed = t.status === 'geschlossen', me = t.teilnehmer.find(p => p.me), m = minutesUntil(t.startMs);
    const arch = !!t.archiv, ended = arch || Date.now() >= endOf(t);
    const wl = t.warteliste || [], waitPos = wl.findIndex(p => p.me) + 1;
    const c = el('article','card'+(me || t.own || waitPos ? ' mine' : '')+(arch ? ' archived' : (closed || (f === 0 && !me && !waitPos)) ? ' dim' : '')); c.dataset.id = t.id;
    const sh = el('button', 'share'); if (arch) sh.hidden = true; sh.type = 'button'; sh.title = 'Partie teilen'; sh.setAttribute('aria-label', 'Partie „' + t.spiel + '“ teilen'); sh.append(icon('share'), 'Teilen');
    sh.addEventListener('click', () => shareTable(t)); c.append(sh);

    const top = el('div','card-top');
    if (me) { const b = el('span','badge me'); b.append(icon('check'), 'Du bist dabei'); b.querySelector('svg').style.cssText='width:13px;height:13px'; top.append(b); }
    if (arch) { top.append(el('span','badge done', 'Gespielt' + (t.anzahl ? ' · ' + t.anzahl + (t.anzahl === 1 ? ' Person' : ' Personen') : ''))); }
    else if (ended) top.append(el('span','badge done','Beendet'));
    else if (closed) top.append(el('span','badge closed','Anmeldung geschlossen'));
    else if (m <= 0) top.append(el('span','badge live','Läuft'));
    else if (f === 0) top.append(el('span','badge full','Voll'));
    else if (m <= 60) top.append(el('span','badge soon','Startet bald'));
    if (!closed && !ended && f > 0) top.append(el('span','badge open', f === 1 ? '1 Platz frei' : f+' Plätze frei'));
    if (waitPos && !arch) top.append(el('span','badge wait','Warteliste · Platz ' + waitPos));
    if (t.own && !me) top.append(el('span','badge','Dein Tisch'));
    if (isQuizName(t.spiel)) top.append(el('span','badge quiz','🍻 Quiz'));
    if (isBotcName(t.spiel)) top.append(el('span','badge botc','🩸 Clocktower'));

    const title = el('h3','game', t.spiel);
    const meta = el('div','meta');
    const s1 = el('span'); s1.append(icon('clock'), (allDays() || arch ? SHORT[t.tag]+', ' : '')+t.uhrzeit+' Uhr' + (FIELDS.duration ? ' · ca. ' + durTxt(t.dauerMin) : ''));
    const s2 = el('span'); s2.append(icon('pin'), whereOf(t));
    meta.append(s1); if (whereOf(t)) meta.append(s2);

    // Kartenkopf (immer sichtbar, antippen = Details auf/zu) und ausklappbare Details.
    const open = cardOpen(t), head = el('div','card-head'), det = el('div','card-details'); det.id = 'det-' + t.id; det.hidden = !open;
    head.setAttribute('role', 'button'); head.tabIndex = 0; head.setAttribute('aria-expanded', String(open)); head.setAttribute('aria-controls', det.id);
    head.append(top, title, meta);
    if (t.beschreibung) det.append(el('div','note', t.beschreibung));

    const seats = el('div','seats');
    if (t.maxSpieler <= 12) {
      const row = el('div','seat-row'); row.setAttribute('aria-hidden','true');
      const meIdx = t.teilnehmer.findIndex(p => p.me);
      for (let i = 0; i < t.maxSpieler; i++) row.append(el('span','seat'+(i < t.anzahl ? ' taken' : '')+(i === meIdx ? ' me' : '')));
      seats.append(row);
    } else {
      const mt = el('div','meter'); mt.setAttribute('aria-hidden','true'); const fill = el('div'); fill.style.width = Math.min(100, 100*t.anzahl/t.maxSpieler)+'%'; mt.append(fill); seats.append(mt);
    }
    const st = el('span','seat-txt'); st.append(el('b', null, t.anzahl), ' / '+t.maxSpieler+' belegt');
    seats.append(st); head.append(seats); c.append(head);

    if (t.teilnehmer.length) {
      const ul = el('ul','people');
      const LIMIT = window.matchMedia('(max-width:760px)').matches ? 3 : 6, many = t.teilnehmer.length > LIMIT, isOpen = expanded.has(t.id);
      const shown = many && !isOpen ? [...t.teilnehmer.filter(p => p.me), ...t.teilnehmer.filter(p => !p.me)].slice(0, LIMIT) : t.teilnehmer;
      shown.forEach(p => {
        const li = el('li','person'); const a = el('span','ava', initials(p.name)); a.style.background = avatarColor(p.name); a.setAttribute('aria-hidden','true');
        const body = el('div','p-body'); const nm = el('div'); const pn = el('span','p-name', withNick(p.name, p.nick)); pn.title = withNick(p.name, p.nick); nm.append(pn);
        if (p.me) nm.append(el('span','p-tag','DU'));
        else if (p.name === t.ersteller) nm.append(el('span','p-tag','GASTGEBER'));
        body.append(nm); if (p.kommentar) body.append(el('div','p-comment', p.kommentar));
        li.append(a, body); ul.append(li);
      });
      det.append(ul);
      if (many) {
        const mb = el('button','more', isOpen ? 'Weniger anzeigen' : 'Alle '+t.teilnehmer.length+' anzeigen'); mb.type = 'button';
        mb.setAttribute('aria-expanded', String(isOpen));
        mb.addEventListener('click', () => { isOpen ? expanded.delete(t.id) : expanded.add(t.id); render(); });
        det.append(mb);
      }
    } else det.append(el('div','empty-people','Noch niemand eingetragen. Sei die erste Person am Tisch!'));
    if (wl.length) {
      const w = el('div', 'waitline'); w.append(el('b', null, 'Warteliste (' + wl.length + '): '), wl.map(p => p.me ? 'du' : withNick(p.name, p.nick)).join(', '));
      det.append(w);
    }
    if (t.mitleitung) det.append(el('div','host','Leitung: ' + withNick(t.ersteller, t.erstellerNick) + ' & ' + t.mitleitung));
    else if (!t.teilnehmer.some(p => p.name === t.ersteller)) det.append(el('div','host','Eröffnet von '+withNick(t.ersteller, t.erstellerNick)));

    // Ausgeloste Gruppen sind für alle sichtbar: eigene Gruppe hervorgehoben, alle Gruppen per Antippen.
    if (t.gruppen && t.gruppen.length) {
      const gi = myGroupIndex(t), box = el('div','mygroup');
      if (gi >= 0) {
        box.append(el('div','mg-h','Deine Gruppe: Gruppe '+(gi+1)));
        box.append(el('div','mg-names', t.gruppen[gi].map(p => p.me ? 'du' : withNick(p.name, p.nick)).join(' · ')));
      } else {
        box.append(el('div','mg-h', (t.gruppen.length === 1 ? '1 Gruppe' : t.gruppen.length+' Gruppen')+' ausgelost'));
        if (me) box.append(el('div','mg-names','Du bist erst nach der Auslosung dazugekommen und noch in keiner Gruppe.'));
        else if (t.owner && !t.gruppenAktuell) box.append(el('div','mg-names','Die Anmeldungen haben sich seit der Auslosung geändert.'));
      }
      const all = el('button','more mg-all', t.gruppen.length === 1 ? 'Gruppe ansehen' : 'Alle '+t.gruppen.length+' Gruppen ansehen'); all.type = 'button';
      all.addEventListener('click', () => openGroups(t));
      box.append(all);
      c.append(box); // eigene Gruppe bleibt immer sichtbar
    }
    // Der jüngste Logeintrag bleibt sofort sichtbar, die weiteren neun sind aufklappbar.
    if (t.aktivitaeten && t.aktivitaeten.length) {
      const history = el('section','history');
      history.setAttribute('aria-label', 'Aktivitäten');
      history.append(el('div','history-h','Aktivitäten'), el('div','history-line',activityText(t.aktivitaeten[0])));
      if (t.aktivitaeten.length > 1) {
        const d = el('details');
        d.append(el('summary',null,'Weitere Aktivitäten ('+(t.aktivitaeten.length-1)+')'));
        const old = el('div','history-old');
        t.aktivitaeten.slice(1,10).forEach(e => old.append(el('div','history-line',activityText(e))));
        d.append(old); history.append(d);
      }
      det.append(history);
    }
    // Aufklapp-Zeile mit kurzer Vorschau, was in den Details steht
    const bits = [];
    if (t.teilnehmer.length) bits.push(t.teilnehmer.length === 1 ? '1 Person' : t.teilnehmer.length + ' Personen');
    if (t.beschreibung) bits.push('Hinweise');
    const nCom = t.teilnehmer.filter(p => p.kommentar).length; if (nCom) bits.push(nCom === 1 ? '1 Kommentar' : nCom + ' Kommentare');
    if (wl.length) bits.push('Warteliste');
    const tg = el('button', 'card-toggle'); tg.type = 'button'; tg.setAttribute('aria-expanded', String(open)); tg.setAttribute('aria-controls', det.id);
    tg.append(el('span', 'ct-l', open ? 'Weniger anzeigen' : 'Details anzeigen'), el('span', 'ct-s', open || !bits.length ? '' : bits.join(' · ')));
    const chev = icon('chev'); chev.setAttribute('class', 'i ct-i'); tg.append(chev);
    const toggle = () => { setCardOpen(t.id, !cardOpen(t)); render(); };
    tg.addEventListener('click', toggle);
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    c.append(tg, det);
    if (arch) return c;
    if ((me || t.own) && calChanged(t)) {
      const cw = el('div', 'calwarn'); cw.append(el('span', null, '📅 Zeit oder Raum geändert – Kalender aktualisieren'));
      const ub = el('button', null, 'Aktualisieren'); ub.type = 'button'; ub.addEventListener('click', () => openCal(t)); cw.append(ub);
      c.append(cw);
    }
    const actions = el('div','actions');
    if ((me || t.own) && !conOver && !ended) actions.append(btn('In den Kalender','btn-soft btn-sm grow', () => openCal(t), 'cal'));
    if (me) {
      const seated = t.teilnehmer.filter(p => p.me);
      actions.append(btn('Kommentar','btn-ghost btn-sm', () => openComment(t, me), 'chat'));
      // Mehrere eigene Personen am Tisch (z. B. Familie auf einem Handy): je Person abmelden
      seated.forEach(p => actions.append(btn(seated.length > 1 ? p.name + ' abmelden' : 'Abmelden','btn-ghost btn-sm', async () => {
        if (await confirmDialog((seated.length > 1 ? p.name + ' von „' : 'Von „') + t.spiel + '“ abmelden?', 'Der Platz wird wieder für andere frei.', 'Abmelden', true)) change('leaveTable', seated.length > 1 ? p.name + ' ist abgemeldet' : 'Du bist abgemeldet', t.id, p.name);
      }, 'leave')));
      // Weitere Person von diesem Gerät dazu (z. B. Partner oder Kind)
      if (!closed && !ended && !conOver && f > 0 && !signupLater()) actions.append(btn('Weitere Person','btn-ghost btn-sm', () => {
        openJoin(t); prefillWho('joinname', ''); $('join-h').textContent = 'Weitere Person'; syncPinField('joinname', 'join-pin-f'); $('joinname').focus();
      }, 'plus'));
    } else if (waitPos) {
      actions.append(btn('Warteliste verlassen','btn-ghost btn-sm grow', async () => {
        if (await confirmDialog('Warteliste verlassen?', 'Du rückst dann bei „' + t.spiel + '“ nicht mehr automatisch nach.', 'Verlassen', true)) change('leaveWaitlist', 'Du stehst nicht mehr auf der Warteliste', t.id);
      }, 'leave'));
    } else if (!closed && !ended && !conOver && signupLater()) {
      const n = el('div', 'signup-later'); n.append(icon('clock'), 'Anmeldung ab ' + whenTxt(eventInfo.startMs)); actions.append(n);
    } else if (!closed && !ended && f > 0 && !conOver) {
      const b = btn('Mitspielen','btn-primary grow', () => openJoin(t), 'plus'); actions.append(b);
    } else if (!closed && !ended && !conOver && wl.length < 20) {
      actions.append(btn('Auf die Warteliste','btn-soft grow', () => openJoin(t, true), 'clock'));
    }
    // Tisch-Chat für Ersteller und Mitspieler; alle anderen können dem Ersteller schreiben (wenn er ein Handy eingetragen hat)
    if (me || t.own) {
      if (modOn('chat')) { // Modul „Tisch-Chat“
        const n = backend.chatUnreadOf(t.id), tot = backend.chatTotalOf(t.id), cb = btn('Chat' + (tot && !n ? ' (' + tot + ')' : ''), 'btn-ghost btn-sm', () => openChat(t), 'chat');
        if (n) cb.append(el('span', 'chat-n', String(n)));
        actions.append(cb);
      }
    } else if (t.hostId && !t.hostManual && !conOver) {
      actions.append(btn('Nachricht an ' + t.ersteller, 'btn-ghost btn-sm', () => openHostMsg(t), 'chat'));
    }
    if (isQuizName(t.spiel) && t.owner && !t.gruppen) actions.append(btn('Gruppen auslosen','btn-soft btn-sm', () => ownerGroups(t), 'seat'));
    if (t.owner) {
      const quickManage = btn('Mitspieler','btn-soft btn-sm mobile-manage', () => openPeople(t), 'seat');
      actions.append(quickManage);
      actions.append(btn('Verwalten','btn-soft btn-sm', () => openManage(t), 'cog'));
    }
    if (actions.childElementCount) c.append(actions);
    return c;
  }

  /* ---------- Mittagessen-Abfrage (Orga schaltet sie ein; am letzten Con-Tag oben angepinnt) ---------- */
  const lunchTitle = t => 'Mittagessen am ' + (DAYS[t.tag] || 'Sonntag');
  const lunchTime = t => ((INFOS.essen || {})[t.datum] || {}).mittag || '';
  function lunchCard(t){
    const me = t.teilnehmer.find(p => p.me), done = t.status !== 'offen' || Date.now() >= Number(t.bisMs), full = free(t) === 0;
    const c = el('article', 'card lunch' + (me ? ' mine' : '')); c.dataset.id = t.id;
    const top = el('div', 'card-top'); top.append(el('span', 'badge pinned', '📌 Angepinnt'));
    if (me) { const b = el('span','badge me'); b.append(icon('check'), 'Du isst mit'); b.querySelector('svg').style.cssText = 'width:13px;height:13px'; top.append(b); }
    if (done) top.append(el('span', 'badge closed', 'Abfrage beendet'));
    else if (full && !me) top.append(el('span', 'badge full', 'Liste voll'));
    c.append(top, el('h3', 'game', '🍽️ ' + lunchTitle(t)));
    if (lunchTime(t)) { const meta = el('div', 'meta'), s1 = el('span'); s1.append(icon('clock'), 'Essen: ' + lunchTime(t)); meta.append(s1); c.append(meta); }
    c.append(el('p', 'lunch-q', done ? 'Änderungen bitte bei der Orga.' : me ? 'Danke, du stehst auf der Liste.' : 'Bleibst du zum Mittagessen? Kurz eintragen, damit die Küche planen kann.'));
    const bis = el('div', 'lunch-bis' + (done ? ' done' : '')); bis.append(icon('lock'), (done ? 'Ein- und Austragen ging bis ' : 'Ein- und Austragen geht bis ') + whenTxt(t.bisMs)); c.append(bis);
    const n = el('div', 'lunch-n'); n.append(el('b', null, t.anzahl), t.anzahl === 1 ? 'Person bleibt zum Essen' : 'Personen bleiben zum Essen'); c.append(n);
    if (t.teilnehmer.length) {
      const open = cardOpen(t), det = el('div', 'card-details'); det.id = 'det-' + t.id; det.hidden = !open;
      const ul = el('ul', 'lunch-names');
      [...t.teilnehmer.filter(p => p.me), ...t.teilnehmer.filter(p => !p.me)].forEach(p => {
        const li = el('li', p.me ? 'me' : '', p.me ? 'Du' : p.name); if (p.kommentar) li.append(el('small', null, ' · ' + p.kommentar)); ul.append(li);
      });
      det.append(ul);
      const tg = el('button', 'card-toggle'); tg.type = 'button'; tg.setAttribute('aria-expanded', String(open)); tg.setAttribute('aria-controls', det.id);
      tg.append(el('span', 'ct-l', open ? 'Weniger anzeigen' : 'Wer bleibt?'), el('span', 'ct-s', open ? '' : t.anzahl === 1 ? '1 Name' : t.anzahl + ' Namen'));
      const chev = icon('chev'); chev.setAttribute('class', 'i ct-i'); tg.append(chev);
      tg.addEventListener('click', () => { setCardOpen(t.id, !cardOpen(t)); render(); });
      c.append(tg, det);
    }
    const actions = el('div', 'actions');
    if (me) {
      actions.append(btn('Hinweis', 'btn-ghost btn-sm', () => openComment(t, me), 'chat'));
      if (!done) actions.append(btn('Austragen', 'btn-ghost btn-sm', async () => {
        if (await confirmDialog('Vom Mittagessen austragen?', 'Du stehst dann nicht mehr auf der Liste.', 'Austragen', true)) change('leaveTable', 'Du bist ausgetragen', t.id);
      }, 'leave'));
    } else if (!done && signupLater()) {
      const s = el('div', 'signup-later'); s.append(icon('clock'), 'Eintragen ab ' + whenTxt(eventInfo.startMs)); actions.append(s);
    } else if (!done && !full) actions.append(btn('Ich bleibe zum Essen', 'btn-primary grow', () => openJoin(t), 'plus'));
    if (t.owner) actions.append(btn('Liste verwalten', 'btn-soft btn-sm', () => openPeople(t), 'seat'));
    if (actions.childElementCount) c.append(actions);
    return c;
  }

  let lastSignupLater = null;
  function tick(){
    const sl = signupLater(); if (lastSignupLater !== null && sl !== lastSignupLater && loaded && !anyOpen()) render(); lastSignupLater = sl;
    // Kurz vor Anmeldestart sekundengenau umschalten (tick läuft nur alle 30 s).
    const left = sl ? Number(eventInfo.startMs) - Date.now() : -1; if (left > 0 && left < 35000) setTimeout(tick, left + 300);
    document.querySelectorAll('.group-h .rel').forEach(n => { const r = rel(n.dataset.ms, n.dataset.end); n.textContent = r.txt; n.className = 'rel '+r.cls; });
    if (eventInfo && !conOver && Date.now() >= overAt(eventInfo)) applyEventInfo(eventInfo); else renderNextUp();
    checkReminders();
  }

  /* ---------- Data ---------- */
  async function refresh(manual, given, givenLunch){
    const rb = $('refresh'); rb.classList.add('loading');
    try {
      let data, lun;
      if (Array.isArray(given)) { data = given; lun = givenLunch || null; }
      else { const b = await call('getBoard', auth()); data = b.tables; lun = b.mittag || null; applyInfos(b.infos, b.seenAt); }
      const json = JSON.stringify([data, lun, backend.mealPolls()]);
      const first = !gotServer; loaded = true; gotServer = true;
      document.body.classList.remove('pending'); // Zugang bestätigt
      saveCache(data); checkPromotions(data);
      setTimeout(() => { checkReminders(); checkCalChanges(); }, 0);
      $('status').classList.remove('stale');
      if (first && !userPickedDay && !todayKey) { const k = dayKeys.find(k => data.some(t => t.tag === k)); if (k) active = k; }
      if (json !== lastJson || first) { lastJson = json; tables = data; lunch = lun; updateGameList(); if (!anyOpen()) render(); else { pendingRender = true; if ($('groupmodal').open) renderGroups(); } }
      if (archiveMode && !archiveLoading) loadArchive();
      if (paramsDone) syncAddress(); // erst nach Übernahme der neuen Daten
      syncPins(); syncPush();
      $('status').classList.remove('err');
      $('status-txt').textContent = 'Aktualisiert '+fmtClock(Date.now());
      syncMarketDot();
      if ($('gamesmodal').open && gTab === 'inbox' && String(backend.marketUnread()) !== lastInboxJson) { lastInboxJson = String(backend.marketUnread()); loadInbox(); }
      if (manual) toast('Auf dem neuesten Stand');
    } catch (e) {
      if (gateShown || (e && e.data && e.data.closed)) return; // Zugangsseite statt Fehlermeldung
      // Keine Verbindung bei geschlossener Pinnwand: Zwischenspeicher nur, wenn dieses Gerät eine Anmeldung oder Orga-Zugang hat
      if (document.body.classList.contains('pending')) {
        if (backend.myPeople().length || adminKey) loadCache(); else clearCache();
        document.body.classList.remove('pending');
      }
      $('status').classList.add('err'); $('status-txt').textContent = cachedAt && !gotServer ? 'Offline · Stand ' + fmtClock(cachedAt) + ' Uhr' : 'Aktualisierung fehlgeschlagen';
      if (manual || !loaded) toast('Keine Verbindung: '+e.message, true);
      if (!loaded) { loaded = true; render(); }
    } finally { rb.classList.remove('loading'); }
  }
  let pendingRender = false, gotServer = false, cachedAt = 0, lastInboxJson = '';
  const fmtClock = ms => new Date(ms).toLocaleTimeString('de-DE', {timeZone:'Europe/Berlin', hour:'2-digit', minute:'2-digit'});

  /* ---------- Sofort-Anzeige: letzter Stand aus dem Browser ---------- */
  const cacheWho = () => token + (adminKey ? '|orga' : '');
  function saveCache(data){ try { localStorage.setItem(KEY_CACHE, JSON.stringify({who: cacheWho(), at: Date.now(), data})); } catch (_) {} }
  function clearCache(){ try { localStorage.removeItem(KEY_CACHE); } catch (_) {} }
  function loadCache(){
    try {
      const c = JSON.parse(localStorage.getItem(KEY_CACHE) || 'null');
      if (!c || c.who !== cacheWho() || Date.now() - c.at > 12*3600000 || !Array.isArray(c.data)) return;
      tables = c.data.filter(t => t.startMs + 120*60000 > Date.now()); loaded = true; cachedAt = c.at;
      if (!userPickedDay && !todayKey) { const k = dayKeys.find(k => tables.some(t => t.tag === k)); if (k) active = k; }
      $('status').classList.add('stale'); $('status-txt').textContent = 'Stand ' + fmtClock(c.at) + ' Uhr · wird aktualisiert …';
      updateGameList();
    } catch (_) {}
  }

  /* ---------- Warteliste: Nachrücken melden ---------- */
  function checkPromotions(data){
    let prev = []; try { prev = JSON.parse(ls.get(KEY_WAIT) || '[]'); } catch (_) {}
    prev.forEach(id => { const t = data.find(x => x.id === id); if (t && t.teilnehmer.some(p => p.me)) toast('🎉 Du bist bei „' + t.spiel + '“ (' + SHORT[t.tag] + ' ' + t.uhrzeit + ') nachgerückt!', false, 7000); });
    ls.set(KEY_WAIT, JSON.stringify(data.filter(t => (t.warteliste || []).some(p => p.me)).map(t => t.id)));
  }
  document.querySelectorAll('dialog').forEach(d => d.addEventListener('close', () => { if (pendingRender && !anyOpen()) { pendingRender = false; render(); } }));

  // Schreiben + neue Liste in einem Server-Aufruf. Liefert {result, tables}; die Liste übernimmt danach applyList().
  const write = (fn, ...args) => call('writeAndList', fn, args, auth());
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
    catch (e) { toast(e.message, true); lastJson = ''; refresh(); }
    finally { setBusy(false); }
  }

  /* ---------- Formulare ---------- */
  // Tag
  function buildTagSeg(){
    const cur = document.querySelector('input[name=tag]:checked'), keep = cur ? cur.value : '';
    $('tag-seg').replaceChildren(); $('tag-seg').style.gridTemplateColumns = 'repeat(' + dayKeys.length + ',1fr)';
    dayKeys.forEach(k => { const l = el('label'); const i = el('input'); i.type = 'radio'; i.name = 'tag'; i.value = k; l.append(i, el('span', null, SHORT[k])); l.title = DAYS[k]; $('tag-seg').append(l); });
    if (keep) setRadio('tag', keep);
  }
  function setDays(days){
    if (!Array.isArray(days) || !days.length) return;
    const same = JSON.stringify(days) === JSON.stringify(CON_DAYS);
    CON_DAYS = days; dayKeys = days.map(d => d.key); todayKey = todayOf();
    try { localStorage.setItem(KEY_DAYS, JSON.stringify(days)); } catch (_) {}
    if (same) return;
    if (!dayKeys.includes(active)) active = todayKey || dayKeys[0];
    buildTagSeg(); $('days').style.gridTemplateColumns = 'repeat(' + (dayKeys.length + 1) + ',1fr)';
  }
  buildTagSeg(); $('days').style.gridTemplateColumns = 'repeat(' + (dayKeys.length + 1) + ',1fr)';
  // Räume
  function renderRoomRadios(){
    const cur = document.querySelector('input[name=raum]:checked'), keep = cur ? cur.value : '';
    $('rooms').replaceChildren();
    ROOMS.forEach(([v,label]) => { const l = el('label'); const i = el('input'); i.type = 'radio'; i.name = 'raum'; i.value = v; l.append(i, el('span', null, label)); $('rooms').append(l); });
    if (keep) { ensureRoom(keep); setRadio('raum', keep); }
  }
  function setRooms(list){
    if (!Array.isArray(list) || !list.length || JSON.stringify(list) === JSON.stringify(ROOM_LIST)) return;
    ROOM_LIST = list; ROOMS = roomPairs(list); ls.set(KEY_ROOMS, JSON.stringify(list));
    renderRoomRadios(); if (loaded) render();
  }
  renderRoomRadios();
  // Schnellauswahl 08:00–24:00, in zwei horizontal scrollbaren Zeilen.
  function syncQuick(){
    $('quick-times').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.textContent === $('uhrzeit').value)));
  }
  QUICK.forEach(t => {
    const b = el('button', null, t); b.type = 'button'; b.setAttribute('aria-pressed','false');
    b.addEventListener('click', () => { $('uhrzeit').value = t; syncQuick(); });
    $('quick-times').append(b);
  });
  $('uhrzeit').addEventListener('input', syncQuick);
  $('uhrzeit').addEventListener('change', () => { try { $('uhrzeit').value = normalizedTime($('uhrzeit').value); syncQuick(); centerSelectedQuick(); } catch (_) {} });
  function centerSelectedQuick(){
    const q = $('quick-times'), selected = q.querySelector('[aria-pressed=true]');
    if (!selected) return;
    q.scrollLeft = Math.max(0, selected.offsetLeft - q.offsetLeft - (q.clientWidth - selected.offsetWidth) / 2);
  }
  // Akzeptiert auch 1430, 930, 14, 14.30, 14,30, 14h30, „14 Uhr“ (iPhone-Zifferntastatur hat keinen Doppelpunkt).
  function normalizedTime(value) {
    const v = String(value || '').trim().replace(/\s*uhr$/i, '').replace(/\s+/g, '').replace(/[.,hH]/, ':');
    let m = v.match(/^(\d{1,2}):(\d{2})$/);
    const d = !m && v.match(/^\d{1,4}$/);
    if (d) m = v.length <= 2 ? [v, v, '00'] : [v, v.slice(0, -2), v.slice(-2)];
    if (!m) throw new Error('Bitte eine Uhrzeit wie 14:30 oder 1430 eingeben.');
    const h = Number(m[1]), min = Number(m[2]);
    if (h > 24 || min > 59 || (h === 24 && min !== 0)) throw new Error('Ungültige Uhrzeit. 24:00 ist erlaubt, 24:01 nicht.');
    return String(h).padStart(2,'0') + ':' + String(min).padStart(2,'0');
  }
  syncQuick();
  // Stepper
  let maxSp = 4;
  // Kneipenquiz und eigene Spiele aus der Schnellauswahl dieser Con: bis 100 Plätze
  const isCustomPick = g => { // PRESETS steht weiter unten – erst zur Laufzeit lesen
    const k = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    try { return !!k(g) && PRESETS.some(p => !['quiz', 'botc', 'filler'].includes(p.key) && k(p.title) === k(g)); } catch { return false; }
  };
  const maxLimit = () => isQuizName($('spiel').value) || isCustomPick($('spiel').value) ? MAX_QUIZ : MAX_NORMAL;
  const setMax = v => {
    const lim = maxLimit(); maxSp = Math.min(lim, Math.max(1, Math.round(Number(v)) || 1));
    $('maxSpieler').value = maxSp; $('maxSpieler').max = lim;
    $('max-minus').disabled = maxSp <= 1; $('max-plus').disabled = maxSp >= lim;
    $('max-help').textContent = 'Höchstens '+lim+' Plätze'+(lim === MAX_QUIZ ? (isQuizName($('spiel').value) ? ' beim Kneipenquiz.' : '.') : '. Für mehr bitte „Quiz“ wählen.');
  };
  $('max-minus').addEventListener('click', () => setMax(maxSp - 1)); $('max-plus').addEventListener('click', () => setMax(maxSp + 1));
  $('maxSpieler').addEventListener('change', () => setMax($('maxSpieler').value));
  /* Schnellauswahl (je Con in der Verwaltung: Kneipenquiz, Clocktower, Fillergames und eigene Titel mit Standardwerten) */
  let PRESETS = [{ key: 'quiz', title: 'Kneipenquiz', label: 'Quiz', icon: '🍻' }, { key: 'botc', title: BOTC, label: 'BotC', icon: '🩸' }];
  const pk = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const presetOn = p => p.key === 'quiz' ? isQuizName($('spiel').value) : p.key === 'botc' ? isBotcName($('spiel').value) : pk($('spiel').value) === pk(p.title);
  function renderPresets(list){
    if (Array.isArray(list)) PRESETS = list;
    const box = $('presets'); box.replaceChildren('Schnellauswahl: ');
    for (const p of PRESETS) { const b = el('button', 'preset', p.icon + ' ' + (p.label || p.title)); b.type = 'button'; b.dataset.key = p.key; if (p.label) b.title = p.title; b.setAttribute('aria-pressed', String(presetOn(p))); box.append(b); }
    box.hidden = !PRESETS.length;
  }
  let presetDesc = '';
  function applyPreset(p){
    // vorher automatisch eingesetzte, unveränderte Beschreibung wieder entfernen
    if (presetDesc && $('beschreibung').value === presetDesc && !p.description) { $('beschreibung').value = ''; presetDesc = ''; }
    if (p.key === 'quiz') {
      $('spiel').value = 'Kneipenquiz'; if (maxSp <= MAX_NORMAL) maxSp = MAX_QUIZ;
      if (!editing) { $('mitspielen').checked = false; $('creator-comment').hidden = true; }
    } else if (p.key === 'botc') {
      $('spiel').value = BOTC; if (maxSp < 5 || maxSp > MAX_NORMAL) maxSp = 15; // 5–15 Spielende (+ Erzähler/in)
    } else {
      // eigene Titel und Fillergames: Standardwerte übernehmen (Beschreibung nur, wenn noch nichts Eigenes drinsteht)
      $('spiel').value = p.title;
      if (p.maxPlayers) maxSp = p.maxPlayers;
      if (p.durationMin && !$('dauer-f').hidden) { $('dauer').value = String(p.durationMin); syncDauer(); }
      const d = $('beschreibung');
      if (!$('beschreibung-f').hidden && (!d.value.trim() || d.value === presetDesc)) { d.value = p.description || ''; presetDesc = d.value; }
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
      const tag = radio('tag'), mins = toMin(normalizedTime($('uhrzeit').value));
      if (playing && tag) {
        const clash = tables.filter(x => x.id !== editing && x.tag === tag && x.teilnehmer.some(p => p.me) && Math.abs(toMin(x.uhrzeit) - mins) < 120);
        if (clash.length) txt = 'Achtung: Du bist um ' + clash.map(x => x.uhrzeit + ' Uhr schon bei „' + x.spiel + '“').join(' und ') + ' eingetragen.';
      }
    } catch (_) {}
    txt = [copyNote, txt].filter(Boolean).join('\n');
    $('modal-warn').textContent = txt; $('modal-warn').hidden = !txt;
  }
  $('tag-seg').addEventListener('change', syncClash);
  $('uhrzeit').addEventListener('input', syncClash);
  $('quick-times').addEventListener('click', syncClash);
  $('mitspielen').addEventListener('change', syncClash);

  function syncDauer(){ $('dauer-val').textContent = 'ca. ' + durTxt($('dauer').value); }
  $('dauer').addEventListener('input', syncDauer);
  // Vor Con-Beginn: Tische ansehen/eröffnen ja, anmelden nein (Orga ausgenommen).
  const signupLater = () => !adminKey && !!eventInfo && eventInfo.nurCon !== false && Number(eventInfo.startMs) > Date.now();
  const whenTxt = ms => { const p = berlinParts(ms); return SHORT[WD_KEY[p.weekday]] + ' ' + p.day + '.' + p.month + '., ' + p.hour + ':' + p.minute + ' Uhr'; };
  function openNew(){
    if (needLogin()) return;
    if (!adminKey && eventInfo && Number(eventInfo.tablesFromMs) > Date.now()) { toast('Tische können ab ' + whenTxt(eventInfo.tablesFromMs) + ' eröffnet werden.', true, 6000); return; }
    if (conOver) { toast('Die Con ist vorbei – neue Tische gibt es beim nächsten Mal.', true); return; }
    editing = null; copyFrom = null; copyNote = ''; $('editform').reset();
    setRadio('tag', active); setRadio('raum', ''); $('uhrzeit').value = '14:00'; syncQuick(); maxSp = 4; syncQuiz();
    $('dauer').value = 120; syncDauer();
    applyNameMode(); prefillWho('ersteller', defaultName()); $('creator-fields').hidden = false; $('erstellerpin').value = ''; $('erstellernick').value = ''; syncPinField('ersteller', 'ersteller-pin-f'); $('creator-comment').hidden = false;
    $('modal-title').textContent = 'Spieltisch eröffnen'; $('save').textContent = 'Tisch eröffnen'; $('modal-error').textContent = '';
    syncClash(); $('modal').showModal(); centerSelectedQuick(); $('spiel').focus({preventScroll:true});
  }
  // Neuer Tisch mit den Mitspielern eines bestehenden Tisches (z. B. „noch eine Runde, anderes Spiel“)
  let copyFrom = null, copyNote = '';
  function openCopy(t){
    openNew(); if (!$('modal').open) return;
    copyFrom = t.id;
    const end = berlinParts(endOf(t)), mins = +end.hour * 60 + +end.minute, next = Math.ceil(mins / 30) * 30;
    const clock = next >= 24 * 60 ? '24:00' : String(Math.floor(next / 60)).padStart(2, '0') + ':' + String(next % 60).padStart(2, '0');
    setRadio('tag', t.tag); $('uhrzeit').value = clock; syncQuick(); ensureRoom(t.raum); setRadio('raum', t.raum);
    maxSp = Math.max(t.maxSpieler, t.anzahl); syncQuiz();
    if (t.own) { prefillWho('ersteller', t.ersteller); syncPinField('ersteller', 'ersteller-pin-f'); }
    $('mitspielen').checked = t.teilnehmer.some(p => nameKey(p.name) === nameKey($('ersteller').value));
    $('modal-title').textContent = 'Neuer Tisch mit diesen Mitspielern';
    copyNote = 'Übernommen werden ' + t.teilnehmer.map(p => p.name).join(', ') + ' (vom Tisch „' + t.spiel + '“). Sie sehen den neuen Tisch auf ihrem Handy und können sich selbst wieder abmelden.';
    syncClash();
  }
  function openEdit(t){
    copyFrom = null; copyNote = '';
    editing = t.id; $('editform').reset();
    $('spiel').value = t.spiel; setRadio('tag', t.tag); $('uhrzeit').value = String(t.uhrzeit).slice(0,5); syncQuick(); ensureRoom(t.raum); setRadio('raum', t.raum); maxSp = t.maxSpieler; syncQuiz();
    $('dauer').value = Number(t.dauerMin) || 120; syncDauer();
    $('beschreibung').value = t.beschreibung || ''; $('extra').value = t.extra || ''; $('mitleitung').value = t.mitleitung || ''; $('ersteller').value = t.ersteller; $('creator-fields').hidden = true;
    $('modal-title').textContent = 'Spieltisch bearbeiten'; $('save').textContent = 'Änderungen speichern'; $('modal-error').textContent = '';
    syncClash(); $('modal').showModal(); centerSelectedQuick();
  }
  let joinWait = false;
  function setJoinMode(wait, t){
    joinWait = wait; const m = !!(t && t.mittag);
    $('join-h').textContent = m ? 'Zum Mittagessen eintragen' : wait ? 'Auf die Warteliste' : 'Mitspielen';
    $('join-save-txt').textContent = m ? 'Eintragen' : wait ? 'Auf die Warteliste' : 'Mitspielen';
    $('join-info').hidden = !wait && !m;
    $('joincomment-l').firstChild.textContent = m ? 'Hinweis ' : 'Kommentar ';
    $('joincomment').placeholder = m ? 'z. B. vegetarisch, komme etwas später.' : 'z. B. Kenne die Regeln, bringe das Spiel mit.';
    if (m) $('join-info').textContent = 'Damit die Küche weiß, wie viele zum Essen bleiben. Ein- und Austragen geht bis ' + whenTxt(t.bisMs) + ' hier auf der Pinnwand.';
    else if (wait && t) $('join-info').textContent = 'Der Tisch ist voll. Du wärst Platz ' + ((t.warteliste || []).length + 1) + ' auf der Warteliste. Wird ein Platz frei, rückst du automatisch nach und siehst es hier auf der Pinnwand.';
  }
  function openJoin(t, wait){
    if (needLogin()) return;
    setJoinMode(!!wait, t);
    setTimeout(() => syncPinField('joinname', 'join-pin-f'), 0); $('joinpin').value = ''; $('joinnick').value = '';
    joining = t.id; $('join-title').textContent = t.mittag ? lunchTitle(t) + (lunchTime(t) ? ' · Essen: ' + lunchTime(t) : '') : t.spiel+' · '+DAYS[t.tag]+', '+t.uhrzeit+' Uhr · '+t.raum; $('join-error').textContent = '';
    applyNameMode(); prefillWho('joinname', defaultName()); $('joincomment').value = '';
    const clash = t.mittag ? [] : tables.filter(x => x.id !== t.id && x.tag === t.tag && x.teilnehmer.some(p => p.me) && Math.abs(x.startMs - t.startMs) < 120*60000);
    $('join-warn').hidden = !clash.length;
    if (clash.length) $('join-warn').textContent = 'Achtung: Du bist um '+clash.map(x => x.uhrzeit+' Uhr schon bei „'+x.spiel+'“').join(' und ')+' eingetragen.';
    $('joinmodal').showModal(); ($('joinname').value ? $('joincomment') : $('joinname')).focus();
  }
  function openComment(t, me){ commenting = t.id; $('comment-title').textContent = t.spiel; $('mycomment').value = me.kommentar || ''; $('comment-error').textContent = ''; $('commentmodal').showModal(); $('mycomment').focus(); }
  function openManage(t){
    const closed = t.status === 'geschlossen', menu = $('manage-menu'); menu.replaceChildren(); $('manage-title').textContent = t.spiel+' · '+DAYS[t.tag]+', '+t.uhrzeit+' Uhr';
    const item = (label, ic, fn, cls) => { const b = el('button', cls||''); b.type = 'button'; b.append(icon(ic), label); b.addEventListener('click', () => { $('managemodal').close(); fn(); }); menu.append(b); };
    item('Bearbeiten', 'edit', () => openEdit(t));
    item('Mitspieler verwalten', 'seat', () => openPeople(t));
    if (t.teilnehmer.length && (t.own || backend.myPeople().length)) item('Neuer Tisch mit diesen Mitspielern', 'plus', () => openCopy(t));
    if (isQuizName(t.spiel)) item(t.gruppen ? 'Gruppen ansehen / neu auslosen' : 'Gruppen auslosen', 'seat', () => ownerGroups(t));
    if (!closed) item('Anmeldung schließen', 'lock', async () => { if (await confirmDialog('Anmeldung schließen?', 'Niemand Neues kann sich mehr eintragen. Du kannst sie später wieder öffnen.', 'Schließen')) change('setTableStatus','Anmeldung geschlossen', t.id, 'geschlossen'); });
    else item('Anmeldung wieder öffnen', 'unlock', () => change('setTableStatus','Anmeldung wieder offen', t.id, 'offen'));
    item('Anmelden & Benachrichtigungen', 'leave', () => openDevice());
    item('Tisch löschen', 'trash', async () => { if (await confirmDialog('„'+t.spiel+'“ löschen?', 'Der Spieltisch verschwindet für alle aus der Übersicht. Das lässt sich nicht rückgängig machen.', 'Endgültig löschen', true)) change('setTableStatus','Spieltisch gelöscht', t.id, 'geloescht'); }, 'danger');
    $('managemodal').showModal();
  }

  /* ---------- Mitspieler: Verwaltung ausschließlich durch Ersteller ---------- */
  function peopleTable(){ return findT(managingPeople); }
  function renderPeople(){
    const t = peopleTable();
    if (!t || !t.owner) { if ($('peoplemodal').open) $('peoplemodal').close(); return; }
    $('people-title').textContent = t.mittag ? lunchTitle(t) : t.spiel + ' · ' + DAYS[t.tag] + ', ' + t.uhrzeit + ' Uhr';
    $('people-count').textContent = t.anzahl + ' von ' + t.maxSpieler + (t.mittag ? ' eingetragen' : ' Plätzen belegt');
    $('people-save').disabled = busy || t.anzahl >= t.maxSpieler;
    $('people-name').disabled = t.anzahl >= t.maxSpieler;
    $('people-comment').disabled = t.anzahl >= t.maxSpieler;
    const list = $('people-list'); list.replaceChildren();
    if (!t.teilnehmer.length) list.append(el('div','help','Noch keine Mitspieler eingetragen.'));
    const wl = t.warteliste || [];
    t.teilnehmer.concat(wl).forEach((p, idx) => {
      const waiting = idx >= t.teilnehmer.length;
      if (waiting && idx === t.teilnehmer.length) list.append(el('div','people-manage-h','Warteliste (' + wl.length + ') – rückt automatisch nach'));
      const row = el('div','people-manage-row');
      const info = el('div');
      info.append(el('div','people-manage-name',(waiting ? (idx - t.teilnehmer.length + 1) + '. ' : '') + p.name));
      info.append(el('div','people-manage-sub', waiting ? 'Wartet auf einen freien Platz' : (p.manuell ? 'Ohne Handy eingetragen' : p.vomErsteller ? 'Vom Ersteller eingetragen · sieht es auf dem eigenen Handy' : 'Selbst angemeldet') + (p.kommentar ? ' · ' + p.kommentar : '')));
      const remove = btn('Entfernen','btn-ghost btn-sm',async () => {
        if (busy || !(await confirmDialog(waiting ? 'Von der Warteliste entfernen?' : 'Mitspieler entfernen?', '„'+p.name+'“ wird ' + (waiting ? 'von der Warteliste' : 'von „'+t.spiel+'“') + ' entfernt. Das bleibt im Protokoll sichtbar.' + (!waiting && wl.length ? ' ' + wl[0].name + ' rückt dann von der Warteliste nach.' : ''), 'Entfernen', true))) return;
        if (busy) return;
        setBusy(true);
        try {
          await applyList(await write('removeParticipant', t.id, p.id, auth()));
          renderPeople(); toast(p.name+' entfernt');
        } catch(e) { $('people-error').textContent = e.message; }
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
    const dl = $('people-options'); dl.replaceChildren(...peopleOptions.map(p => { const o = document.createElement('option'); o.value = p.name; if (p.nickname) o.label = p.name + ' (' + p.nickname + ')'; return o; }));
    return peopleOptions;
  }
  const closedBoard = () => !!(eventInfo && eventInfo.boardClosed);
  /** Geschlossene Pinnwand ohne eigene Person auf diesem Gerät: erst anmelden. */
  function needLogin(){
    if (!closedBoard() || adminKey || myNames().length) return false;
    openDevice('Diese Pinnwand ist nur für angemeldete Teilnehmende. Melde dich mit Benutzername und Passwort an – die Zugangsdaten kommen per Mail, sobald deine Anmeldung bezahlt ist.');
    return true;
  }
  function openPeople(t) {
    if (!t.owner) return;
    managingPeople = t.id;
    $('people-hint').hidden = !closedBoard(); $('people-hint').textContent = 'Nur angemeldete Teilnehmende: Namen tippen und aus der Liste wählen.';
    loadPeopleOptions();
    $('people-error').textContent = '';
    $('people-name').value = ''; $('people-last').value = '';
    $('people-comment').value = '';
    applyNameMode();
    renderPeople();
    $('peoplemodal').showModal();
  }
  $('peopleform').addEventListener('submit', async ev => {
    ev.preventDefault(); if (busy) return;
    $('people-error').textContent = '';
    const t = peopleTable(); if (!t || !t.owner) return;
    let name;
    try {
      need('people-name','Bitte gib den Namen des Mitspielers ein.');
      // Aus der Liste: Pinnwand-Name; sonst (Vor- + Nachname) eine neue Person ohne Handy
      const typed = $('people-name').value.trim(), inList = (await loadPeopleOptions()).some(p => nameKey(p.name) === nameKey(typed));
      let disp = typed;
      if (!inList && nameMode() === 'voll' && !closedBoard()) {
        const last = $('people-last').value.trim();
        if (!last) { $('people-last').focus(); throw new Error('„' + typed + '“ steht noch nicht in der Liste. Für eine neue Person bitte auch den Nachnamen eintragen (oben Vorname).'); }
        disp = await backend.resolveName(typed, last);
      }
      name = checkName('people-name', t, true, disp);
    }
    catch(e) { $('people-error').textContent = e.message; return; }
    setBusy(true, $('people-save'));
    let listed = null;
    try {
      // Aus der Liste gewählt: das ist genau diese Person – keine Rückfrage „gibt es schon“
      const picked = (await loadPeopleOptions()).find(p => nameKey(p.name) === nameKey(name));
      try { listed = await write('addParticipant', t.id, picked ? picked.name : name, $('people-comment').value, auth(), !!picked); if (picked) name = picked.name; }
      catch (e) {
        if (!e.data || !e.data.name) throw e;
        // Name existiert schon: bestätigen lassen, dass es dieselbe Person ist (sonst anderer Name).
        const d = e.data, list = d.where.map(w => '• ' + SHORT[w.tag] + ' ' + w.uhrzeit + ' · ' + w.spiel + (w.host ? ' (eröffnet)' : '')).join('\n') + (d.more ? '\n• … und ' + d.more + ' weitere' : '');
        setBusy(false, $('people-save'));
        const same = await confirmDialog('„' + d.name + '“ gibt es schon', 'Bereits eingetragen bei:\n' + list + '\n\nIst das dieselbe Person? Dann wird sie mit genau diesem Namen eingetragen und in der Statistik zusammengezählt.', 'Ja, dieselbe Person', false, 'Nein, anderer Name');
        if (!same) { $('people-error').textContent = 'Bitte einen eindeutigen Namen eintragen, z. B. „' + d.name + ' P.“.'; $('people-name').focus(); $('people-name').select(); return; }
        setBusy(true, $('people-save'));
        listed = await write('addParticipant', t.id, name, $('people-comment').value, auth(), true);
        name = d.name;
      }
      $('people-name').value = ''; $('people-last').value = ''; $('people-comment').value = '';
      await applyList(listed); toast(name+' hinzugefügt');
    } catch(e) { $('people-error').textContent = e.message; }
    finally { setBusy(false, $('people-save')); renderPeople(); }
  });

  /* ---------- Kneipenquiz: Gruppen (auslosen nur Ersteller, sehen alle) ---------- */
  let groupId = null;
  const groupTable = () => tables.find(x => x.id === groupId);
  const myGroupIndex = t => (t.gruppen || []).findIndex(g => g.some(p => p.me));

  async function ownerGroups(t){
    if (!t.owner) return;
    if (t.gruppen) { openGroups(t); return; }
    if (t.anzahl < 2) { toast('Für Gruppen müssen mindestens 2 Personen angemeldet sein.', true); return; }
    if (!(await confirmDialog('Gruppen jetzt auslosen?', 'Alle '+t.anzahl+' Angemeldeten werden zufällig verteilt. Danach sieht jede Person ihre Gruppe auf der Pinnwand.', 'Auslosen'))) return;
    groupId = t.id;
    if (await drawGroups()) openGroups(groupTable());
  }
  function openGroups(t){
    groupId = t.id;
    $('group-h').textContent = 'Gruppen'; $('group-title').textContent = t.spiel+' · '+DAYS[t.tag]+', '+t.uhrzeit+' Uhr';
    $('group-again').hidden = !t.owner;
    renderGroups();
    if (!$('groupmodal').open) $('groupmodal').showModal();
  }
  async function drawGroups(){
    if (busy) return false; setBusy(true, $('group-again'));
    try { await applyList(await write('drawGroups', groupId, auth())); toast('Gruppen ausgelost. Alle sehen jetzt ihre Gruppe.'); return true; }
    catch (e) { toast(e.message, true); return false; }
    finally { setBusy(false, $('group-again')); }
  }
  function groupSummary(t){
    const g = t.gruppen || [], n = g.reduce((s,x) => s + x.length, 0);
    const f = g.filter(x => x.length === 4).length, d = g.filter(x => x.length === 3).length;
    if (!g.length) return 'Noch nicht ausgelost.';
    if (g.length === 1) return n+' Personen bilden eine Gruppe.';
    const parts = [f && (f+(f === 1 ? ' Vierergruppe' : ' Vierergruppen')), d && (d+(d === 1 ? ' Dreiergruppe' : ' Dreiergruppen'))].filter(Boolean);
    const other = g.length - f - d;
    if (other) parts.push(other+(other === 1 ? ' weitere Gruppe' : ' weitere Gruppen'));
    return n+' Personen → '+parts.join(' und ')+'.';
  }
  function renderGroups(){
    const t = groupTable(); if (!t) { $('groupmodal').close(); return; }
    const grid = $('group-grid'); grid.replaceChildren();
    let s = groupSummary(t);
    if (t.gruppen && !t.gruppenAktuell) {
      s += t.ohneGruppe.length ? ' Noch ohne Gruppe: '+t.ohneGruppe.join(', ')+'.' : ' Seit der Auslosung hat sich jemand abgemeldet.';
      if (t.owner) s += ' Du kannst neu auslosen.';
    }
    $('group-summary').textContent = s;
    (t.gruppen || []).forEach((g, i) => {
      const c = el('div','g-card'+(g.length === 3 ? ' three' : '')); c.style.animationDelay = (i*25)+'ms';
      const h = el('h3', null, 'Gruppe '+(i+1)); h.append(el('span', null, g.length+' Pers.'));
      const ol = el('ol'); g.forEach(p => ol.append(el('li', p.me ? 'me' : '', p.name + (p.me ? ' (du)' : ''))));
      c.append(h, ol); grid.append(c);
    });
    grid.classList.remove('anim'); void grid.offsetWidth; grid.classList.add('anim');
    $('group-again').disabled = t.anzahl < 2; $('group-copy').disabled = !t.gruppen;
  }
  $('group-again').addEventListener('click', async () => {
    const t = groupTable(); if (!t) return;
    if (t.gruppen && !(await confirmDialog('Neu auslosen?', 'Die bisherigen Gruppen werden für alle ersetzt.', 'Neu auslosen'))) return;
    if (await drawGroups()) renderGroups();
  });
  $('group-copy').addEventListener('click', () => {
    const t = groupTable(); if (!t || !t.gruppen) return;
    const txt = t.spiel+' ('+DAYS[t.tag]+', '+t.uhrzeit+' Uhr): Gruppen\n\n'+t.gruppen.map((g,i) => 'Gruppe '+(i+1)+': '+g.map(p => p.name).join(', ')).join('\n');
    copyText(txt).then(ok => toast(ok ? 'Gruppen kopiert' : 'Kopieren nicht möglich', !ok));
  });

  async function copyText(txt){
    try { await navigator.clipboard.writeText(txt); return true; } catch (_) {}
    try { const ta = el('textarea'); ta.value = txt; ta.style.cssText = 'position:fixed;opacity:0'; document.body.append(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch (_) { return false; }
  }

  /* ---------- Spielnamen-Vorschläge (einheitliche Namen = saubere Statistik) ---------- */
  function updateGameList(){
    const seen = new Map();
    [...tables.map(t => t.spiel), ...(stats ? stats.games.map(g => g.name) : [])].forEach(n => {
      const k = norm(n).replace(/[^\p{L}\p{N}]+/gu, ''); if (k && !seen.has(k)) seen.set(k, n);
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
  function applyInfos(i, seen){
    if (!i || !Array.isArray(i.meldungen)) return;
    if (seen !== undefined) { serverSeen = Math.max(serverSeen, Number(seen) || 0); boardSeen = true; }
    INFOS = {meldungen: i.meldungen, essen: i.essen || {}, plan: i.plan || null, menu: i.menu || {}, cooking: i.cooking || null};
    // Gelesen-Liste auf vorhandene Mitteilungen kürzen
    const ids = INFOS.meldungen.map(m => m.id), r = readIds().filter(x => ids.includes(x)); ls.set(KEY_READ, JSON.stringify(r));
    renderNews();
    if ($('infosmodal').open) renderInfos();
  }
  function renderNews(){
    const u = unread(), box = $('news');
    document.querySelectorAll('.has-dot .dot').forEach(d => { d.hidden = !u.length; });
    if (!u.length) { box.hidden = true; box.replaceChildren(); return; }
    const b = el('button', 'news-btn'); b.type = 'button';
    const tx = el('span', 'tx'); tx.append(el('b', null, u.length === 1 ? 'Neue Mitteilung der Orga' : u.length + ' neue Mitteilungen der Orga'), el('span', 'pv', u[0].text.replace(/\s+/g, ' ')));
    const go = icon('chev'); go.setAttribute('class', 'i nu-go');
    b.append(icon('megaphone'), tx, go); b.setAttribute('aria-label', tx.textContent + '. Öffnen');
    b.addEventListener('click', openInfos);
    box.replaceChildren(b); box.hidden = false;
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
    if (g.name) { $('con-name').textContent = g.name; document.title = g.name + ' · Spieltisch-Pinnwand'; }
    const box = el('section', 'gate card'); box.id = 'gate';
    const p = (t, cls) => el('p', cls || null, t);
    const login = el('button', 'btn btn-primary', 'Einloggen'); login.type = 'button'; login.addEventListener('click', () => openDevice());
    const acts = el('div', 'gate-acts'); acts.append(login);
    const notes = [];
    if (g.registration) {
      if (g.regState === 'open') {
        const join = el('a', 'btn btn-soft', 'Teilnehmen'); join.href = '/c/' + SLUG + '/anmeldung'; acts.append(join);
        if (g.inviteOnly) notes.push(p('Die Anmeldung ist zurzeit nur mit Einladung möglich – bitte den Link aus deiner Einladung verwenden.' + (g.publicFromText ? ' Für alle offen ab ' + g.publicFromText + '.' : ''), 'help'));
      } else if (g.regState === 'closed') notes.push(p('Die Anmeldung ist geschlossen.', 'help'));
      else notes.push(p('Die Anmeldung ist noch nicht geöffnet.' + (g.opensText ? ' Sie öffnet am ' + g.opensText + '.' : ''), 'help'));
    }
    const home = el('a', 'gate-home', '‹ Zur Übersicht aller Cons'); home.href = '/';
    box.append(el('div', 'gate-ic', '🔒'), el('h2', null, 'Nur für Teilnehmende'),
      p('Die Pinnwand' + (g.name ? ' von „' + g.name + '“' : '') + ' sehen nur angemeldete Teilnehmende, die Orga und Admins.'),
      p(g.accounts ? 'Einloggen mit Benutzername und Passwort (kommt per Mail, sobald deine Anmeldung bezahlt ist) – oder mit Name und PIN, wenn die Orga dich eingetragen hat.' : 'Einloggen mit Name und PIN, wenn die Orga dich eingetragen hat.', 'help'),
      acts, ...notes, home);
    document.querySelector('main').prepend(box);
    // Nach dem Einloggen: Seite neu laden (dann mit Anmeldung)
    $('devicemodal').addEventListener('close', () => { if (backend.myPeople().length) location.reload(); });
  }

  /* ---------- Module der Con: Reiter und Knöpfe ausgeschalteter Module ausblenden ---------- */
  function modOn(id){ const m = backend.modules(); return !m || m[id] !== false; }
  function applyModules(){
    const sp = modOn('spiele'), fm = modOn('flohmarkt'), st = modOn('statistik');
    $('tab-brought').hidden = !sp; $('tab-market').hidden = !fm;
    const label = { 'open-games': sp && fm ? 'Spiele & Flohmarkt' : sp ? 'Spiele' : fm ? 'Flohmarkt' : 'Nachrichten', 'mobile-games': sp ? 'Spiele' : fm ? 'Flohmarkt' : 'Nachrichten' };
    for (const id of Object.keys(label)) { const t = [...$(id).childNodes].find(n => n.nodeType === 3 && n.textContent.trim()); if (t) t.textContent = label[id]; }
    for (const id of ['open-stats', 'mobile-stats', 'over-stats']) $(id).hidden = !st;
    $('acct-login').hidden = !modOn('konten');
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
  const MEALS = [['fruehstueck', 'Frühstück'], ['mittag', 'Mittagessen'], ['abend', 'Abendessen']];
  function renderInfos(highlight){
    const body = $('infos-body'), hl = highlight || [];
    body.replaceChildren();
    // Mitteilungen
    const s1 = el('section', 'inf-sec'); s1.append(el('h3', null, 'Mitteilungen der Orga'));
    if (!INFOS.meldungen.length) s1.append(el('p', 'help', 'Zurzeit keine Mitteilungen.'));
    INFOS.meldungen.forEach(m => {
      const c = el('div', 'msg' + (hl.includes(m.id) ? ' unread' : ''));
      c.append(el('p', null, m.text), el('small', null, fmtWhen(m.atMs) + ' Uhr'));
      s1.append(c);
    });
    if (adminKey) { const a = el('a', 'btn btn-soft btn-sm', 'Mitteilungen bearbeiten'); a.href = VW + '#infos'; s1.append(a); }
    body.append(s1);
    // Essenszeiten je Con-Tag
    const s2 = el('section', 'inf-sec'), head = el('div'); head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px';
    const h3 = el('h3', null, 'Essenszeiten'); h3.style.margin = '0'; head.append(h3);
    s2.append(head);
    // Vergangene Tage fallen weg (deutsche Zeit); ohne bekannte Daten alle zeigen.
    // Nur Mahlzeiten, die die Orga anbietet (Essensplan); ohne Plan alle. Tage ohne Essen fallen weg.
    const offered = d => MEALS.filter(([k]) => !INFOS.plan || !d.date || (INFOS.plan[d.date] || []).includes(k));
    const today = localDate(), days = (CON_DAYS.length ? CON_DAYS : dayKeys.map(k => ({key: k, date: ''}))).filter(d => (!d.date || d.date >= today) && offered(d).length), grid = el('div', 'meals');
    if (!days.length) s2.append(el('p', 'help', INFOS.plan ? 'Ab heute gibt es kein Essen mehr.' : 'Alle Con-Tage sind vorbei.'));
    days.forEach(d => {
      const c = el('div', 'meal-day'), vals = (d.date && INFOS.essen[d.date]) || {};
      c.append(el('h4', null, DAYS[d.key] + (d.date ? ', ' + fmtDate(d.date) : '')));
      offered(d).forEach(([k, label]) => {
        const r = el('div', 'meal-row'); r.append(el('span', null, label), vals[k] ? el('span', null, vals[k]) : el('span', 'open', 'noch offen')); c.append(r);
        // Was es gibt (nur wenn eingetragen), je Ernährungsform
        const mn = ((INFOS.menu || {})[d.date] || {})[k] || {}, items = [['normal', ''], ['veg', 'vegetarisch'], ['vegan', 'vegan']].filter(([x]) => mn[x]);
        if (items.length) { const ul = el('div', 'meal-menu'); items.forEach(([x, t]) => { const li = el('div'); if (t || items.length > 1) li.append(el('b', null, (t || 'normal') + ': ')); li.append(mn[x]); ul.append(li); }); c.append(ul); }
        // Selbstversorger: gemeinsam kochen (wer kocht was), bestellen (Hinweis, Zahl der Wünsche) oder jeder für sich
        const ck = INFOS.cooking && INFOS.cooking.selfCater ? INFOS.cooking : null;
        if (ck && d.date) {
          const mode = ((ck.modes || {})[d.date] || {})[k] || 'kochen', note = ((ck.notes || {})[d.date] || {})[k] || '', box = el('div', 'meal-menu');
          if (mode === 'selbst') box.append(el('div', null, '🍽️ Jeder für sich'));
          else if (mode === 'bestellen') { const n = ((ck.orders || []).find(o => o.day === d.date && o.meal === k) || {}).n || 0; box.append(el('div', null, '📦 Wird bestellt' + (n ? ' · ' + n + (n === 1 ? ' Wunsch' : ' Wünsche') : ''))); }
          else { const cooks = (ck.cooks || []).filter(x => x.day === d.date && x.meal === k); const li = el('div'); li.append(el('b', null, '🧑‍🍳 Es kochen: ')); li.append(cooks.length ? cooks.map(x => (x.team ? '👥 ' : '') + x.name + (x.text ? ' (' + x.text + ')' : '')).join(', ') : 'noch offen – in der Essensabfrage eintragen'); box.append(li);
            // Gerichte aus Kochen & Einkaufen mit Allergenen
            (ck.recipes || []).filter(x => x.day === d.date && x.meal === k).forEach(x => { const g = el('div'); g.append(el('b', null, '🍲 ' + x.title));
              const al = [(x.allergens || []).join(', '), (x.maybe || []).length ? 'kann enthalten: ' + x.maybe.join(', ') : ''].filter(Boolean).join(' · ');
              g.append(' – ' + (al ? 'Allergene: ' + al : 'ohne Hauptallergene')); box.append(g); }); }
          if (note) box.append(el('div', 'help', note));
          c.append(box);
        }
      });
      grid.append(c);
    });
    s2.append(grid);
    s2.append(el('p', 'help', 'Zeiten können sich noch ändern – hier steht immer der aktuelle Stand.'));
    if (adminKey) { const a = el('a', 'btn btn-soft btn-sm', 'Essensplan bearbeiten'); a.href = VW + '#essensplan'; s2.append(a); }
    if (INFOS.cooking && INFOS.cooking.selfCater && (INFOS.cooking.recipes || []).length) s2.append(el('p', 'help', 'Allergene sind aus den Zutaten abgeleitet. Bei einer Allergie bitte vor dem Essen beim Kochteam nachfragen.'));
    if (modOn('essen')) body.append(s2); // Modul „Essen“
    // Impressum der Software: unauffällig ganz unten
    const ft = el('p', 'inf-foot'), link = (href, t) => { const a = el('a', null, t); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
    ft.append('Con-Verwaltung · © 2026 Joachim Pfaffl · Lizenz: ', link('https://github.com/floppi77/con-verwaltung/blob/main/LICENSE.md', 'PolyForm Noncommercial 1.0.0'), ' · ', link('https://github.com/floppi77/con-verwaltung', 'Quellcode auf GitHub'));
    body.append(ft);
  }

  /* ---------- Persönlicher Verwaltungslink ---------- */
  /* ---------- Event-Info: Adresse der App, „Nach der Con“ ---------- */
  // Ab wann „Die Con ist vorbei“ gilt (Server: overMs; ältere Antwort: Mo 00:00 + 2 Std.)
  const overAt = info => Number(info.overMs) || Number(info.toMs) + 120*60000;
  // Name, Untertitel, Logo der Con (Orga › Con). Der Server schreibt sie schon ins HTML; hier nur Änderungen nachziehen.
  let conName = 'Spieltisch-Pinnwand';
  /* ---------- Farbschema der Con ---------- */
  const themeIcon = t => '/c/' + SLUG + '/icon.svg?t=' + encodeURIComponent(t || 'gruen');
  let savedTheme = (document.getElementById('con-theme') || {}).dataset?.themeKey || 'gruen', themeReq = 0;
  async function applyScheme(t){
    t = t || 'gruen'; const st = document.getElementById('con-theme'); if (!st || st.dataset.themeKey === t) return;
    const n = ++themeReq;
    try {
      const css = await (await fetch('/c/' + SLUG + '/theme.css?t=' + encodeURIComponent(t))).text();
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
    $('con-over-h').textContent = 'Die ' + look.name + ' ist vorbei'; $('stats-sub').textContent = look.name;
    document.title = look.name + ' · Spieltische';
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
    setRooms(info.rooms); setDays(info.days); applyLook(info.look); if (info.infos && !boardSeen) INFOS = {meldungen: info.infos.meldungen || [], essen: info.infos.essen || {}, plan: info.infos.plan || null, menu: info.infos.menu || {}, cooking: info.infos.cooking || null};
    if (info.url) APP_URL = info.url;
    conOver = Date.now() >= overAt(info); // Sonntag eine Stunde nach Con-Ende (So 13:00)
    document.body.classList.toggle('over', conOver);
    $('con-over').hidden = !conOver;
    if (loaded) render();
    if (conOver && modOn('statistik') && !statsAutoOpened && !anyOpen()) { statsAutoOpened = true; openStats(); } // einmal pro Seitenaufruf
  }
  call('getEventInfo').then(applyEventInfo).catch(() => {});
  $('over-stats').addEventListener('click', () => openStats());

  /* ---------- Orga-Modus ---------- */
  function renderOrgaBar(){
    $('orga-bar').hidden = !adminKey; $('open-admin').hidden = !!adminKey;
    const isAdmin = adminKey === 'admin';
    $('orga-txt').textContent = isAdmin ? '🛡️ Admin' : '🛡️ Orga';
    $('orga-home').hidden = !isAdmin;
    $('orga-exit').textContent = isAdmin ? 'Admin-Modus beenden' : 'Orga-Modus beenden';
  }
  /* ---------- Einstellungen: eigene Verwaltungsseite (Anmeldung, Con, Räume, Personen, Infos, Essen, Orga-Links) ---------- */
  $('orga-hub').addEventListener('click', () => { location.href = VW; });
  /* ---------- Admin-Anmeldung auf der Pinnwand ---------- */
  $('open-admin').addEventListener('click', () => { $('admin-error').textContent = ''; $('admin-pw').value = ''; $('admin-code').value = ''; $('admin-code-f').hidden = true;
    let u = ''; try { u = localStorage.getItem('cv.adminUser') || ''; } catch (_) {}
    $('admin-user').value = u; $('adminmodal').showModal(); (u ? $('admin-pw') : $('admin-user')).focus(); });
  $('adminform').addEventListener('submit', async ev => {
    ev.preventDefault(); const b = $('admin-go'); b.disabled = true; $('admin-error').textContent = '';
    try {
      const r = await backend.adminLogin($('admin-pw').value, $('admin-code').value.trim(), $('admin-user').value.trim());
      if (r === 'need2fa') { $('admin-code-f').hidden = false; $('admin-code').focus(); return; }
      adminKey = 'admin'; ls.set(KEY_ADMIN, ''); $('adminmodal').close(); clearCache(); lastJson = ''; renderOrgaBar(); syncAddress(true);
      await refresh(); toast(r === 'recovered' ? 'Angemeldet mit dem Wiederherstellungscode. Die Zwei-Faktor-Anmeldung ist jetzt aus – bitte in der Verwaltung neu einrichten.' : 'Als Admin angemeldet. Alle Einstellungen: ⚙️ oben.', false, r === 'recovered' ? 9000 : 5000);
    } catch (e) { $('admin-error').textContent = e.message; }
    finally { b.disabled = false; }
  });
  async function enableAdmin(key){
    let ok = false;
    try { ok = await call('checkAdmin', key); } catch (_) {}
    if (!ok) { toast('Dieser Orga-Link ist ungültig.', true); return; }
    adminKey = key; ls.set(KEY_ADMIN, key); clearCache(); lastJson = ''; renderOrgaBar(); syncAddress(true);
    await refresh(); toast('Orga-Modus aktiv: Du kannst alle Tische verwalten.', false, 5000);
  }
  $('orga-exit').addEventListener('click', async () => {
    const isAdmin = adminKey === 'admin';
    if (!(await confirmDialog(isAdmin ? 'Admin-Modus beenden?' : 'Orga-Modus beenden?', isAdmin ? 'Auf diesem Gerät bist du danach nicht mehr als Admin angemeldet – auch nicht auf der Startseite.' : 'Auf diesem Gerät kannst du danach nur noch deine eigenen Tische verwalten. Mit dem Orga-Link lässt sich der Modus jederzeit wieder einschalten.', 'Beenden'))) return;
    if (isAdmin) await backend.adminLogout();
    adminKey = ''; ls.set(KEY_ADMIN, ''); backend.orgaExit(); clearCache(); lastJson = ''; renderOrgaBar(); syncAddress(true); await refresh(); toast(isAdmin ? 'Als Admin abgemeldet' : 'Orga-Modus beendet');
  });
  /* ---------- Hell / Dunkel ---------- */
  const KEY_THEME = 'cv.theme', THEMES = ['auto', 'light', 'dark'];
  const THEME_TXT = {auto: 'wie System', light: 'Hell', dark: 'Dunkel'}, THEME_ICON = {auto: 'auto', light: 'sun', dark: 'moon'};
  function applyTheme(t, announce){
    if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
    const b = $('theme-btn'); b.querySelector('use').setAttribute('href', '#i-' + THEME_ICON[t]);
    const next = THEMES[(THEMES.indexOf(t) + 1) % 3];
    b.title = 'Darstellung: ' + THEME_TXT[t] + ' – tippen für ' + THEME_TXT[next];
    b.setAttribute('aria-label', b.title);
    if (announce) toast('Darstellung: ' + THEME_TXT[t]);
  }
  let theme = ls.get(KEY_THEME); if (!THEMES.includes(theme)) theme = 'auto';
  applyTheme(theme);
  $('theme-btn').addEventListener('click', () => { theme = THEMES[(THEMES.indexOf(theme) + 1) % 3]; ls.set(KEY_THEME, theme); applyTheme(theme, true); });

  function fmtWhen(ms){
    if (!ms) return '';
    const p = berlinParts(ms);
    return SHORT[WD_KEY[p.weekday]] + ' ' + p.day + '.' + p.month + '. ' + p.hour + ':' + p.minute;
  }
  function pinInput(label, ph){
    const i = el('input', 'pin-input'); i.type = PIN_TYPE; i.inputMode = 'numeric'; i.maxLength = 4; i.placeholder = ph || 'PIN'; if (ph) i.classList.add('pin-ph'); i.autocomplete = 'off'; i.setAttribute('aria-label', label); return i;
  }
  if (adminKey) call('checkAdmin', adminKey).then(ok => { if (!ok) { adminKey = ''; ls.set(KEY_ADMIN, ''); clearCache(); renderOrgaBar(); lastJson = ''; if (paramsDone) syncAddress(true); refresh(); } }).catch(() => {});
  renderOrgaBar();
  /* ---------- Wiedererkennung per Name + PIN ---------- */
  const KEY_PINS = KP + 'pinNames';
  let pinMissing = [], afterRecover = null;
  const pinKnown = name => backend.knowsName(name);
  const rememberPin = name => { const l = readJson(KEY_PINS, []); if (!l.includes(nameKey(name))) { l.push(nameKey(name)); ls.set(KEY_PINS, JSON.stringify(l)); } };
  const myNames = () => backend.myPeople().map(p => p.name);
  /** Name zum Vorbelegen: der zuletzt benutzte, wenn er zu diesem Gerät gehört – sonst die angemeldete Person (mit Konto zuerst). */
  function defaultName(){
    const mine = backend.myPeople(), last = ls.get(KEY_NAME) || '';
    if (!mine.length) return closedBoard() ? '' : last;
    if (last && mine.some(p => nameKey(p.name) === nameKey(last))) return mine.find(p => nameKey(p.name) === nameKey(last)).name;
    return mine[0].name;
  }
  /** Geschlossene Pinnwand, niemand angemeldet: statt Name + PIN ein Knopf zum Anmelden. */
  function loginPrompt(box, what){
    const b = el('button', 'btn btn-soft btn-sm', 'Anmelden'); b.type = 'button';
    b.addEventListener('click', () => { const d = box.closest('dialog'); if (d && d.open) d.close(); openDevice('Diese Pinnwand ist nur für angemeldete Teilnehmende. Melde dich mit Benutzername und Passwort an.'); });
    box.append(el('p', 'help', what + ' geht mit deinem Konto: bitte zuerst anmelden.'), b);
  }
  // Welche eigenen Namen haben schon eine PIN? (nach jedem Laden einmal abgleichen)
  let pinSyncedFor = '';
  async function syncPins(){
    const names = myNames(), sig = token + '|' + names.map(nameKey).sort().join(',');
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
      lab.textContent = m === 'voll' ? 'Vorname' : m === 'nick' ? 'Dein Nickname' : 'Dein Name';
      inp.maxLength = m === 'voll' ? 20 : 12;
      inp.placeholder = m === 'voll' ? 'z. B. Anna' : m === 'nick' ? 'z. B. Hobbit (max. 12 Zeichen)' : 'z. B. Chris S. (max. 12 Zeichen)';
      help.hidden = m !== 'voll'; help.textContent = 'Auf der Pinnwand steht dann z. B. „Anna Al.“ – Vorname und die ersten Buchstaben des Nachnamens.';
      // Nur Nicknamen: der Nickname ist schon der Name – kein zweites Feld
      nickL.hidden = m === 'nick'; nickL.previousElementSibling.hidden = m === 'nick';
    }
    $('rec-name').placeholder = m === 'voll' ? 'Vorname' : m === 'nick' ? 'Dein Nickname' : 'Dein Name';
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
    if (!first) { $(id).focus(); throw new Error('Bitte deinen Vornamen eingeben.'); }
    if (!last) {
      if (myNames().some(n => nameKey(n) === nameKey(first)) || anyKnown) return first;
      if (lastEl) lastEl.focus();
      throw new Error('Bitte auch deinen Nachnamen eingeben – auf der Pinnwand steht dann dein Vorname mit den ersten Buchstaben des Nachnamens, z. B. „Anna Al.“.');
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
  const WEAK_MSG = 'Diese PIN ist zu leicht zu erraten (z. B. 1234, 0000, 1212). Bitte eine andere wählen.';
  const pinValue = (inputId, fieldId) => {
    if ($(fieldId).hidden) return '';
    const v = $(inputId).value.trim();
    if (!/^\d{4}$/.test(v)) { $(inputId).focus(); throw new Error('Bitte wähle eine PIN aus genau 4 Ziffern – damit erkennt dich die Pinnwand auf jedem Gerät wieder.'); }
    if (weakPin(v)) { $(inputId).focus(); $(inputId).select(); throw new Error(WEAK_MSG); }
    return v;
  };

  function renderPinList(withPin){
    const names = myNames(), list = $('pin-list'); list.replaceChildren();
    $('pin-mine').hidden = !names.length;
    names.forEach(n => {
      const has = withPin.some(w => nameKey(w) === nameKey(n)), row = el('div', 'pin-row');
      const info = el('div'); info.append(el('b', null, n), el('small', has ? 'ok' : 'miss', has ? '✓ PIN festgelegt' : 'Noch keine PIN – bitte festlegen'));
      const tg = btn(has ? 'Ändern' : 'Festlegen', has ? 'btn-ghost btn-sm' : 'btn-primary btn-sm', () => { ed.hidden = !ed.hidden; if (!ed.hidden) inp.focus(); });
      const ed = el('div', 'pin-edit'); ed.hidden = has;
      const inp = el('input', 'pin-input'); inp.type = PIN_TYPE; inp.inputMode = 'numeric'; inp.maxLength = 4; inp.placeholder = '····'; inp.autocomplete = 'off'; inp.setAttribute('aria-label', 'Neue PIN für ' + n);
      const save = btn('PIN speichern', 'btn-soft btn-sm', async () => {
        $('rec-error').textContent = '';
        try { await call('changePin', n, inp.value.trim(), auth()); rememberPin(n); pinMissing = pinMissing.filter(x => nameKey(x) !== nameKey(n)); toast('PIN für „' + n + '“ gespeichert – gut merken!'); renderNextUp(); renderPinList(withPin.concat([n])); }
        catch (e) { $('rec-error').textContent = e.message; }
      });
      ed.append(inp, save); row.append(info, tg, ed);
      // Freiwillige E-Mail nur für „PIN vergessen“ (sieht niemand, auch nicht die Orga)
      const mail = el('div', 'pin-edit'); const mi = el('input'); mi.type = 'email'; mi.placeholder = 'E-Mail für „PIN vergessen“ (optional)'; mi.autocomplete = 'email'; mi.setAttribute('aria-label', 'E-Mail für ' + n);
      mi.style.cssText = 'flex:1;min-width:0;min-height:42px;border-radius:10px;border:1px solid var(--border-strong);background:var(--bg);color:var(--text);padding:6px 10px;font-size:16px';
      const ms = btn('Speichern', 'btn-ghost btn-sm', async () => {
        $('rec-error').textContent = '';
        try { const r = await backend.setEmail(n, mi.value.trim()); toast(r.hasEmail ? (r.mailReady ? 'E-Mail gespeichert – damit kannst du eine vergessene PIN selbst zurücksetzen.' : 'E-Mail gespeichert. Der Versand ist noch nicht eingerichtet; bis dahin hilft die Orga.') : 'E-Mail entfernt.', false, 6000); }
        catch (e) { $('rec-error').textContent = e.message; }
      });
      mail.append(mi, ms); row.append(mail); list.append(row);
    });
  }
  async function openDevice(intro, prefillName){
    const has = anyMine(), acc = !!backend.account();
    $('device-h').textContent = prefillName ? 'Bist du ' + prefillName + '?' : acc ? 'Konto & Benachrichtigungen' : has ? 'PIN & Benachrichtigungen' : 'Schon eingetragen?';
    $('device-sub').textContent = intro || (prefillName ? 'Dann gib deine PIN ein – danach bist du auf diesem Gerät wieder ' + prefillName + '.' : acc ? 'Dein Zugang gilt auf allen Geräten und für alle Cons.' : 'Mit Benutzername und Passwort – oder ohne Konto mit Name und PIN.');
    applyNameMode(); $('rec-error').textContent = ''; $('rec-name').value = prefillName || ''; $('rec-name-last').value = ''; $('rec-pin').value = '';
    $('pin-recover').hidden = (has || acc) && !prefillName; $('pin-orga').hidden = !adminKey; $('pin-mine').hidden = true;
    if (!$('devicemodal').open) $('devicemodal').showModal();
    renderPushSec(); renderAccountSec();
    if (!$('pin-recover').hidden) (prefillName ? $('rec-pin') : $('rec-name')).focus();
    if (has && !prefillName) { renderPinList([]); try { renderPinList(await call('myPinNames', myNames(), auth())); } catch (_) {} }
  }
  // Namen gehört einem anderen Gerät → „Bist du …?“ anbieten; nach Erfolg wird die Aktion wiederholt.
  // „Ohne Handy eingetragen“ → mit eigener PIN übernehmen. getPin liefert die PIN aus dem jeweiligen Formular.
  async function askClaim(name, getPin, retry, showErr){
    if (!(await confirmDialog('Bist du ' + name + '?', '„' + name + '“ wurde ohne Handy eingetragen, z. B. vom Ersteller eines Tisches.\n\nBist du das? Dann übernimmst du diese Einträge auf dein Handy und legst dabei deine PIN fest.', 'Ja, das bin ich', false, 'Nein, anderer Name'))) {
      showErr('Bitte wähle einen anderen Namen, z. B. „' + name + ' P.“.'); return;
    }
    let pin = '';
    try { pin = getPin(); } catch (e) { showErr(e.message); return; }
    if (!/^\d{4}$/.test(pin)) { showErr('Bitte gib zuerst deine neue PIN (4 Ziffern) ein und tippe dann noch einmal.'); return; }
    if (weakPin(pin)) { showErr(WEAK_MSG); return; }
    try {
      const r = await call('claimManualEntries', name, pin, auth());
      rememberPin(r.name); ls.set(KEY_NAME, r.name); lastJson = ''; await refresh();
      toast('Willkommen, ' + r.name + '! ' + (r.count === 1 ? 'Dein Eintrag ist' : 'Deine ' + r.count + ' Einträge sind') + ' jetzt auf diesem Handy.', false, 6000);
      $('joinpin').value = ''; $('erstellerpin').value = ''; syncPinField('joinname', 'join-pin-f'); syncPinField('ersteller', 'ersteller-pin-f');
      if (retry) retry();
    } catch (e) { showErr(e.message); }
  }
  function askPin(name, retry, intro){ afterRecover = retry || null; openDevice(intro || null, name); }
  $('devicemodal').addEventListener('close', () => { if (!recovering) afterRecover = null; });
  let recovering = false;
  $('rec-pin').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('rec-go').click(); } });
  $('rec-go').addEventListener('click', async () => {
    $('rec-error').textContent = '';
    const pin = $('rec-pin').value.trim();
    let name;
    try { name = await whoName('rec-name', true); } catch (e) { $('rec-error').textContent = e.message; return; }
    if (!name) { $('rec-error').textContent = 'Bitte deinen Namen eingeben.'; $('rec-name').focus(); return; }
    if (!/^\d{4}$/.test(pin)) { $('rec-error').textContent = 'Die PIN hat genau 4 Ziffern.'; $('rec-pin').focus(); return; }
    const b = $('rec-go'); b.disabled = true; b.classList.add('loading');
    try {
      const res = await call('recoverByPin', name, pin);
      recovering = true; const retry = afterRecover; afterRecover = null;
      $('devicemodal').close(); recovering = false;
      rememberPin(res.name); ls.set(KEY_NAME, res.name);
      lastJson = ''; clearCache(); await refresh(); toast('Willkommen, ' + res.name + '! Du bist auf diesem Gerät angemeldet.', false, 5000);
      if (!retry) offerPush(false);
      // Die PIN ist bekannt: PIN-Felder ausblenden und leeren, dann die ursprüngliche Aktion wiederholen.
      $('joinpin').value = ''; $('erstellerpin').value = '';
      syncPinField('joinname', 'join-pin-f'); syncPinField('ersteller', 'ersteller-pin-f');
      if (retry) retry();
    } catch (e) {
      if (e.data && e.data.claimName) {
        const retry = afterRecover; afterRecover = null; recovering = true; $('devicemodal').close(); recovering = false;
        askClaim(e.data.claimName, () => pin, retry, m => toast(m, true));
      } else { $('rec-error').textContent = e.message; $('rec-pin').select(); }
    }
    finally { b.disabled = false; b.classList.remove('loading'); }
  });
  $('orga-pin-go').addEventListener('click', () => { location.href = VW + '#personen'; });
  /* ---------- PIN vergessen: Link per E-Mail ---------- */
  $('rec-forgot').addEventListener('click', async () => {
    let name = '';
    try { name = await whoName('rec-name', true); } catch (_) { /* unten */ }
    if (!name) { $('rec-error').textContent = 'Bitte zuerst deinen Namen eintragen, dann noch einmal auf „PIN vergessen?“ tippen.'; $('rec-name').focus(); return; }
    try { const r = await backend.requestReset(name); $('rec-error').textContent = ''; await confirmDialog('PIN vergessen', r.message, 'OK', false, 'Schließen'); }
    catch (e) { $('rec-error').textContent = e.message; }
  });
  // Alte Lesezeichen …#einstellungen führen zur Verwaltungsseite; …#spiele (aus der Verwaltung) öffnet Spiele & Flohmarkt
  if (location.hash === '#einstellungen') {
    if (adminKey) location.replace(VW);
    else try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
  }
  // Aus der Push-Nachricht „Mitteilung der Orga“: Infos öffnen
  const infosFromHash = () => { if (location.hash !== '#infos') return; try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {} setTimeout(() => openInfos(), 400); };
  infosFromHash(); window.addEventListener('hashchange', infosFromHash); // auch bei schon offener Pinnwand
  if (location.hash === '#spiele') {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    // Aus der Verwaltung gekommen: nach dem Schließen wieder dorthin zurück
    setTimeout(() => { openGames('market'); if (adminKey) $('gamesmodal').addEventListener('close', () => setTimeout(() => { if (!anyOpen()) location.href = VW; }, 0), { once: true }); }, 300);
  }
  // Link aus der Mail: …/c/<kürzel>#reset=<token> → neue PIN festlegen
  (async () => {
    const m = location.hash.match(/^#reset=([\w-]{20,})$/); if (!m) return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    const d = el('dialog'); d.setAttribute('aria-label', 'Neue PIN');
    const f = el('form'); f.noValidate = true; f.style.cssText = 'display:grid;gap:12px;padding:18px';
    const err = el('div', 'err'); const inp = pinInput('Neue PIN', 'Neue PIN');
    inp.style.cssText = 'min-height:46px;border-radius:12px;border:1px solid var(--border-strong);background:var(--bg);color:var(--text);padding:10px 12px;font-size:20px';
    const ok = el('button', 'btn btn-primary', 'PIN speichern'); ok.type = 'submit';
    f.append(el('h2', null, 'Neue PIN festlegen'), el('p', 'help', '4 Ziffern, nicht zu leicht zu erraten. Danach bist du auf diesem Gerät angemeldet; andere Geräte melden sich mit der neuen PIN neu an.'), err, inp, ok);
    f.addEventListener('submit', async ev => {
      ev.preventDefault(); err.textContent = ''; ok.disabled = true;
      try { const p = await backend.confirmReset(m[1], inp.value.trim()); d.close(); lastJson = ''; clearCache(); await refresh(); toast('Neue PIN gespeichert. Willkommen zurück, ' + p.name + '!', false, 6000); }
      catch (e) { err.textContent = e.message; } finally { ok.disabled = false; }
    });
    d.append(f); document.body.append(d); d.showModal(); inp.focus();
  })();

  /* ---------- Konto: Benutzername + Passwort (gilt für alle Cons dieses Geräts) ---------- */
  let notHereMsg = '';
  const acctErr = m => { $('rec-error').textContent = m || ''; };
  async function accountDone(r, how){
    if (r.recovered) toast('Mit dem Wiederherstellungscode angemeldet – die Zwei-Faktor-Anmeldung ist jetzt aus. Bitte unter „Dein Konto“ neu einrichten.', false, 9000);
    if (r.account && r.account.pending) { if ($('devicemodal').open) $('devicemodal').close(); return accountTfaRequired(); }
    notHereMsg = r.notHere || '';
    if ($('devicemodal').open) $('devicemodal').close();
    lastJson = ''; clearCache(); await refresh();
    if (r.person) { const n = r.person.person.name; ls.set(KEY_NAME, n); toast((how || 'Willkommen') + ', ' + n + '! Du bist auf diesem Gerät angemeldet.', false, 5000); offerPush(false); }
    else if (notHereMsg) await confirmDialog('Angemeldet', notHereMsg, 'OK', false, 'Schließen');
  }
  $('acct-pw').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('acct-go').click(); } });
  $('acct-code').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('acct-go').click(); } });
  $('acct-go').addEventListener('click', async () => {
    acctErr(''); const b = $('acct-go'), u = $('acct-user').value.trim(), pw = $('acct-pw').value;
    if (!u) { acctErr('Bitte den Benutzernamen eingeben.'); $('acct-user').focus(); return; }
    if (!pw) { acctErr('Bitte das Passwort eingeben.'); $('acct-pw').focus(); return; }
    b.disabled = true; b.classList.add('loading');
    try {
      const r = await backend.accountLogin(u, pw, $('acct-code').hidden ? '' : $('acct-code').value.trim());
      if (r.need2fa) { $('acct-code').hidden = false; $('acct-code').focus(); acctErr('Bitte noch den Code aus deiner Authenticator-App eingeben.'); return; }
      $('acct-pw').value = ''; $('acct-code').value = ''; $('acct-code').hidden = true;
      await accountDone(r);
    } catch (e) { acctErr(e.message); }
    finally { b.disabled = false; b.classList.remove('loading'); }
  });
  $('acct-forgot').addEventListener('click', async () => {
    const u = $('acct-user').value.trim();
    if (!u) { acctErr('Bitte zuerst deinen Benutzernamen eintragen, dann noch einmal auf „Passwort vergessen?“ tippen.'); $('acct-user').focus(); return; }
    try { const r = await backend.accountForgot(u); acctErr(''); await confirmDialog('Passwort vergessen', r.message + ' Den Benutzernamen weißt du nicht mehr? Die Orga kann deinen Zugang zurücksetzen.', 'OK', false, 'Schließen'); }
    catch (e) { acctErr(e.message); }
  });
  /** Eigener Dialog für Passwort festlegen / Zwei-Faktor. */
  function acctDialog(title, ...kids){
    const d = el('dialog'); d.setAttribute('aria-label', title);
    const box = el('div'); box.style.cssText = 'display:grid;gap:12px;padding:18px;max-width:520px';
    const x = el('button', 'x'); x.type = 'button'; x.setAttribute('aria-label', 'Schließen'); x.append(icon('x')); x.addEventListener('click', () => d.close());
    const head = el('div', 'dlg-h'), hw = el('div'); hw.style.flex = '1'; hw.append(el('h2', null, title)); head.append(hw, x);
    box.append(...kids); d.append(head, box); document.body.append(d); d.addEventListener('close', () => d.remove()); d.showModal();
    return d;
  }
  async function accountTfaRequired(){
    const { tfaSetup } = await import('/zwei-faktor.js');
    let d;
    const post = (path, body) => backend.accountApi(path.replace(/^admin\//, ''), body);
    d = acctDialog('Zwei-Faktor einrichten',
      el('p', 'help', 'Auf dieser Con-Verwaltung ist die Zwei-Faktor-Anmeldung Pflicht. Einmal einrichten – danach fragt die Anmeldung zusätzlich nach dem Code aus deiner Authenticator-App.'),
      tfaSetup({ post, toast: m => toast(m), instance: (backend.board && backend.board.con && backend.board.con.name) || '', onDone: async () => {
        const a = backend.account(); if (a) { a.pending = false; ls.set('cv.account', JSON.stringify(a)); }
        d.close(); notHereMsg = (await backend.accountSync()) || ''; lastJson = ''; clearCache(); await refresh();
        toast(notHereMsg || 'Zwei-Faktor ist eingerichtet – du bist angemeldet.', !!notHereMsg, 6000);
      } }));
  }
  /** „Dein Konto“ im Dialog PIN & Benachrichtigungen */
  async function renderAccountSec(){
    const a = backend.account();
    $('acct-login').hidden = !!a; $('acct-sec').hidden = !a;
    if (!a) return;
    const body = $('acct-body'); body.replaceChildren(el('p', 'help', 'Lädt …'));
    let info;
    try { info = await backend.accountApi(''); } catch (e) { body.replaceChildren(el('p', 'help', e.message)); renderAccountSecLoggedOut(); return; }
    const btn2 = (t, cls, fn) => { const b = el('button', 'btn btn-sm ' + cls, t); b.type = 'button'; b.addEventListener('click', () => fn(b)); return b; };
    const row = el('div'); row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap';
    const pwBox = el('div'); pwBox.hidden = true; pwBox.style.cssText = 'display:grid;gap:8px';
    const cur = el('input', 'acct-in'), n1 = el('input', 'acct-in');
    cur.type = n1.type = 'password'; cur.placeholder = 'Bisheriges Passwort'; n1.placeholder = 'Neues Passwort (mind. 8 Zeichen)'; cur.autocomplete = 'current-password'; n1.autocomplete = 'new-password';
    pwBox.append(el('div', 'acct-row'), btn2('Neues Passwort speichern', 'btn-primary', async b => {
      b.disabled = true; try { await backend.accountApi('passwort', { current: cur.value, password: n1.value }); cur.value = n1.value = ''; pwBox.hidden = true; toast('Passwort geändert. Andere Geräte melden sich neu an.', false, 5000); } catch (e) { toast(e.message, true, 6000); } finally { b.disabled = false; }
    }));
    pwBox.firstChild.append(cur, n1);
    row.append(btn2('Passwort ändern', 'btn-soft', () => { pwBox.hidden = !pwBox.hidden; if (!pwBox.hidden) cur.focus(); }));
    if (info.tfa.mode !== 'off' && !info.tfa.enabled) row.append(btn2('Zwei-Faktor einrichten', 'btn-soft', async () => {
      const { tfaSetup } = await import('/zwei-faktor.js'); let d;
      d = acctDialog('Zwei-Faktor einrichten', tfaSetup({ post: (path, b) => backend.accountApi(path.replace(/^admin\//, ''), b), toast: m => toast(m), instance: '', onDone: () => { d.close(); toast('Zwei-Faktor ist eingeschaltet.', false, 5000); renderAccountSec(); }, onCancel: () => d.close() }));
    }));
    if (info.tfa.enabled && info.tfa.mode !== 'required') row.append(btn2('Zwei-Faktor ausschalten', 'btn-ghost', async () => {
      const pw = prompt('Zum Ausschalten: dein Passwort'); if (pw == null) return; const code = prompt('Und der aktuelle Code aus der Authenticator-App'); if (code == null) return;
      try { await backend.accountApi('2fa/disable', { password: pw, code: code.trim() }); toast('Zwei-Faktor ist aus.'); renderAccountSec(); } catch (e) { toast(e.message, true, 6000); }
    }));
    row.append(btn2('Abmelden', 'btn-ghost', async () => {
      if (!(await confirmDialog('Auf diesem Gerät abmelden?', 'Für alle Cons auf diesem Gerät. Wieder rein geht es mit Benutzername und Passwort.', 'Abmelden'))) return;
      await backend.accountLogout(); lastJson = ''; clearCache(); await refresh(); if ($('devicemodal').open) openDevice(); toast('Abgemeldet.');
    }));
    row.append(btn2('Konto löschen', 'btn-ghost danger-link', async () => {
      if (!(await confirmDialog('Konto löschen?', 'Benutzername, Passwort und Anmeldung verschwinden – für alle Cons. Deine Einträge auf den Pinnwänden bleiben als Name stehen, bis die Orga die Daten der Con löscht. Für künftige Cons bekommst du nach der Zahlung einen neuen Zugang.', 'Weiter', true))) return;
      const pw = prompt('Zur Bestätigung: dein Passwort'); if (pw == null) return;
      try { await backend.accountApi('loeschen', { password: pw }); backend.clearAccountLocal(); lastJson = ''; clearCache(); await refresh(); if ($('devicemodal').open) openDevice(); toast('Dein Konto ist gelöscht.', false, 6000); }
      catch (e) { toast(e.message, true, 6000); }
    }));
    const tfaTxt = info.tfa.enabled ? 'Zwei-Faktor: an' : info.tfa.mode === 'off' ? '' : 'Zwei-Faktor: aus';
    const who = el('div', 'pin-row'), wl = el('div');
    wl.append(el('b', null, info.username), el('small', null, [info.firstName + ' ' + info.lastName, tfaTxt].filter(Boolean).join(' · ')));
    who.append(wl);
    body.replaceChildren(...[who, notHereMsg ? el('p', 'help', notHereMsg) : null, row, pwBox].filter(Boolean));
  }
  function renderAccountSecLoggedOut(){ backend.clearAccountLocal(); $('acct-login').hidden = false; $('acct-sec').hidden = true; }
  // Link aus der Zugangs-Mail: …/c/<kürzel>#konto=<token> → Passwort festlegen
  (async () => {
    const m = location.hash.match(/^#konto=([\w-]{20,})$/); if (!m) return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    let info; try { info = await backend.accountSetupCheck(m[1]); } catch (e) { await confirmDialog('Link gilt nicht mehr', e.message, 'OK', false, 'Schließen'); return; }
    const err = el('div', 'err'), user = el('input', 'acct-in'), p1 = el('input', 'acct-in'), p2 = el('input', 'acct-in');
    user.value = info.username; user.autocomplete = 'username'; user.maxLength = 32; user.setAttribute('autocapitalize', 'none');
    p1.type = p2.type = 'password'; p1.autocomplete = p2.autocomplete = 'new-password'; p1.placeholder = 'Passwort (mind. 8 Zeichen)'; p2.placeholder = 'Passwort wiederholen';
    const ok = el('button', 'btn btn-primary', 'Passwort speichern und anmelden'); ok.type = 'button';
    const d = acctDialog('Zugang einrichten',
      el('p', 'help', 'Hallo ' + info.firstName + '! Lege dein Passwort für die Pinnwand fest. Den Benutzernamen kannst du jetzt noch ändern.'),
      err, el('label', 'help', 'Benutzername'), user, el('label', 'help', 'Passwort'), p1, p2, ok);
    ok.addEventListener('click', async () => {
      err.textContent = '';
      if (p1.value.length < 8) { err.textContent = 'Das Passwort braucht mindestens 8 Zeichen.'; p1.focus(); return; }
      if (p1.value !== p2.value) { err.textContent = 'Die beiden Passwörter sind verschieden.'; p2.focus(); return; }
      ok.disabled = true;
      try { const r = await backend.accountSetup(m[1], p1.value, user.value.trim()); d.close(); await accountDone(r, 'Willkommen'); }
      catch (e) { err.textContent = e.message; } finally { ok.disabled = false; }
    });
    p1.focus();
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
    if (anyMine() && !(await confirmDialog(who ? 'Als ' + who + ' weitermachen?' : 'Mit diesem Link verbinden?', 'Danach siehst und bearbeitest du hier die Einträge ' + (who ? 'von ' + who : 'des Links') + '. Was du bisher auf diesem Gerät eingetragen hast, ist hier dann nicht mehr bearbeitbar.', 'Weiter'))) return;
    token = t; ls.set(KEY_TOKEN, t); ls.set(KEY_LINK, '1'); lastJson = ''; clearCache(); ls.set(KEY_WAIT, '[]');
    await refresh(); toast(who ? 'Willkommen zurück, ' + who + '!' : anyMine() ? 'Willkommen zurück! Deine Partien und Tische sind wieder da.' : 'Verbunden.', false, 5000);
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

  function need(id, msg){ const v = $(id).value.trim(); if (!v) { $(id).focus(); throw new Error(msg); } return v; }
  // Pro Tisch jeder Name nur einmal (gleiche Regel wie auf dem Server: Groß-/Kleinschreibung, Leer- und Satzzeichen egal).
  const nameKey = s => { const n = norm(String(s).trim().replace(/\s+/g, ' ')); return n.replace(/[^\p{L}\p{N}]+/gu, '') || n; };
  // Namen sind auf der ganzen Pinnwand eindeutig (Server prüft verbindlich, hier nur sofortige Rückmeldung).
  const takenMsg = (n, otherDevice) => 'Der Name „' + n + '“ ist schon vergeben. Bitte wähle einen eindeutigen Namen, z. B. „' + n + ' P.“.' + (otherDevice ? ' Bist du das selbst? Dann mit deiner PIN wiedererkennen lassen.' : '');
  const sameTableMsg = n => '„' + n + '“ ist an diesem Tisch schon eingetragen. Bitte einen anderen Namen verwenden, z. B. mit Initial des Nachnamens.';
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

  $('editform').addEventListener('submit', async ev => {
    ev.preventDefault(); if (busy) return; $('modal-error').textContent = '';
    let data;
    try {
      const spiel = need('spiel','Bitte gib den Namen des Spiels ein.');
      if (!radio('tag')) throw new Error('Bitte wähle einen Tag.');
      const uhrzeit = normalizedTime(need('uhrzeit', 'Bitte gib eine Startzeit an.'));
      if (FIELDS.room && !radio('raum')) throw new Error('Bitte wähle einen Raum.');
      if (FIELDS.extra.on && FIELDS.extra.required && !$('extra').value.trim()) throw new Error('Bitte „' + FIELDS.extra.label + '“ angeben.');
      const ersteller = editing ? $('ersteller').value : (need('ersteller','Bitte gib deinen Namen ein.'), checkName('ersteller', null, false, await whoName('ersteller')));
      const pin = editing ? '' : pinValue('erstellerpin', 'ersteller-pin-f');
      data = {spiel, tag:radio('tag'), uhrzeit, raum:radio('raum') || '', extra:$('extra').value.trim(), maxSpieler:maxSp, dauerMin:Number($('dauer').value), ersteller, pin, nickname: pin ? $('erstellernick').value.trim() : '', mitspielen:$('mitspielen').checked, beschreibung:$('beschreibung').value, mitleitung:hasMitleitung(spiel) ? $('mitleitung').value.trim().replace(/\s+/g, ' ') : '', kommentar:$('kommentar').value, copyFrom};
    } catch (e) {
      if (e.pinName) { askPin(e.pinName, () => $('editform').requestSubmit()); return; }
      if (e.claimName) { askClaim(e.claimName, () => $('erstellerpin').value.trim(), () => $('editform').requestSubmit(), m => { $('modal-error').textContent = m; }); return; }
      $('modal-error').textContent = e.message; $('modal-error').scrollIntoView({block:'nearest'}); return;
    }
    setBusy(true, $('save'));
    try {
      let listed;
      if (editing) listed = await write('editTable', editing, data, auth());
      else { listed = await write('createTable', data, auth()); ls.set(KEY_NAME, data.ersteller.trim()); rememberPin(data.ersteller); }
      const wasNew = !editing;
      active = data.tag; $('modal').close(); await applyList(listed); toast(wasNew ? 'Spieltisch eröffnet' : 'Änderungen gespeichert');
    } catch (e) {
      if (e.data && e.data.pinName) { askPin(e.data.pinName, () => $('editform').requestSubmit()); return; }
      if (e.data && e.data.claimName) { askClaim(e.data.claimName, () => $('erstellerpin').value.trim(), () => $('editform').requestSubmit(), m => { $('modal-error').textContent = m; }); return; }
      $('modal-error').textContent = e.message; $('modal-error').scrollIntoView({block:'nearest'});
    }
    finally { setBusy(false, $('save')); }
  });

  const joinedMsg = t => t && t.mittag ? 'Eingetragen – guten Appetit!' : 'Du bist dabei. Viel Spaß!';
  $('joinform').addEventListener('submit', async ev => {
    ev.preventDefault(); if (busy) return; $('join-error').textContent = '';
    let name, pin;
    try { need('joinname','Bitte gib deinen Namen ein.'); name = checkName('joinname', findT(joining), false, await whoName('joinname')); pin = pinValue('joinpin', 'join-pin-f'); }
    catch (e) {
      if (e.pinName) { askPin(e.pinName, () => $('joinform').requestSubmit()); return; }
      if (e.claimName) { askClaim(e.claimName, () => $('joinpin').value.trim(), () => $('joinform').requestSubmit(), m => { $('join-error').textContent = m; }); return; }
      $('join-error').textContent = e.message; return;
    }
    const own = myNames().some(n => nameKey(n) === nameKey(name)), tj = findT(joining);
    if (!joinWait && own && tj && free(tj) > 0) {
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
        } else toast(/Warteliste/.test(e.message) ? 'Gerade ist der letzte Platz weggegangen – du bist nicht eingetragen. Du kannst dich auf die Warteliste setzen.' : e.message, true, 7000);
      }
      finally { setBusy(false); }
      return;
    }
    setBusy(true, $('join-save'));
    try {
      const listed = await write(joinWait ? 'joinWaitlist' : 'joinTable', joining, name, $('joincomment').value, auth(), pin, pin ? $('joinnick').value.trim() : ''), res = listed.result;
      ls.set(KEY_NAME, name); rememberPin(name); $('joinmodal').close(); await applyList(listed);
      toast(joinWait ? 'Du stehst auf der Warteliste (Platz ' + ((res && res.platz) || 1) + '). Du rückst automatisch nach.' : joinedMsg(findT(joining)), false, joinWait ? 5000 : 0);
      offerPush(joinWait);
    }
    catch (e) {
      if (e.data && e.data.pinName) { askPin(e.data.pinName, () => $('joinform').requestSubmit()); }
      else if (e.data && e.data.claimName) { askClaim(e.data.claimName, () => $('joinpin').value.trim(), () => $('joinform').requestSubmit(), m => { $('join-error').textContent = m; }); }
      else if (!joinWait && /Warteliste/.test(e.message)) {
        refresh(); setJoinMode(true, findT(joining));
        $('join-error').textContent = 'Gerade ist der letzte Platz weggegangen. Du kannst dich auf die Warteliste setzen und rückst automatisch nach.';
      } else $('join-error').textContent = e.message;
    }
    finally { setBusy(false, $('join-save')); }
  });

  $('commentform').addEventListener('submit', async ev => {
    ev.preventDefault(); if (busy) return; $('comment-error').textContent = ''; setBusy(true, $('comment-save'));
    try { const listed = await write('updateMyComment', commenting, $('mycomment').value, auth()); $('commentmodal').close(); await applyList(listed); toast('Kommentar gespeichert'); }
    catch (e) { $('comment-error').textContent = e.message; }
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
  const bar = $('bar'); new IntersectionObserver(([e]) => bar.classList.toggle('stuck', e.intersectionRatio < 1), {threshold:[1], rootMargin:'-1px 0px 0px 0px'}).observe(bar);

  // ===== 10-statistik.js =====
  /* ---------- Statistik ---------- */
  const ST_VIEWS = [['overview','Überblick'], ['games','Spiele'], ['people','Personen']];
  let stAgg = null, stats = null, statsLoading = false, stView = 'overview', stDay = 'all', stPlanned = false, stQuery = '';
  const stOpen = new Set();
  const fmtDay = ms => { const d = new Date(ms); return ['So','Mo','Di','Mi','Do','Fr','Sa'][new Date(d.toLocaleString('en-US', {timeZone:'Europe/Berlin'})).getDay()] + ' ' + d.toLocaleDateString('de-DE', {timeZone:'Europe/Berlin', day:'2-digit', month:'2-digit'}); };
  const fmtTime = ms => new Date(ms).toLocaleTimeString('de-DE', {timeZone:'Europe/Berlin', hour:'2-digit', minute:'2-digit'});
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const inc = (map, k, n = 1) => map.set(k, (map.get(k) || 0) + n);
  const pName = i => stats.people[i].name;

  function openStats(){
    $('statsmodal').showModal(); renderStats(); loadStats(false);
  }
  async function loadStats(manual){
    if (statsLoading) return;
    statsLoading = true; $('stats-refresh').classList.add('loading');
    if (!stats) renderStats();
    try { stats = await call('getStats', auth()); updateGameList(); if (manual) toast('Statistik aktualisiert'); }
    catch (e) { toast('Statistik konnte nicht geladen werden: ' + e.message, true); }
    finally { statsLoading = false; $('stats-refresh').classList.remove('loading'); if ($('statsmodal').open) renderStats(); }
  }
  $('open-stats').addEventListener('click', openStats);

  $('mobile-stats').addEventListener('click', openStats);
  $('stats-refresh').addEventListener('click', () => loadStats(true));

  function segButtons(box, items, current, onPick){
    box.replaceChildren(...items.map(([k, label]) => {
      const b = el('button', null, label); b.type = 'button'; b.setAttribute('aria-pressed', String(k === current));
      b.addEventListener('click', () => onPick(k)); return b;
    }));
  }

  function aggregate(){
    const now = Date.now();
    const inDay = stats.matches.filter(m => m.n > 0 && (stDay === 'all' || m.tag === stDay)).map(m => Object.assign({}, m, {planned: m.startMs > now}));
    const M = inDay.filter(m => stPlanned || !m.planned);
    const games = new Map(), people = new Map(), days = new Map(), rooms = new Map(), hours = new Map(), hosts = new Map();
    const G = i => { if (!games.has(i)) games.set(i, {i, name: stats.games[i].name, count:0, seats:0, players:new Map(), matches:[]}); return games.get(i); };
    const P = i => { if (!people.has(i)) people.set(i, {i, name: pName(i), me: stats.people[i].me, count:0, hosted:0, games:new Map(), matches:[]}); return people.get(i); };
    M.forEach(m => {
      const g = G(m.g); g.count++; g.seats += m.n; g.matches.push(m);
      m.p.forEach(pi => { const p = P(pi); p.count++; p.matches.push(m); inc(p.games, m.g); inc(g.players, pi); });
      inc(days, m.tag); inc(rooms, m.raum || '–'); inc(hours, m.uhrzeit === '24:00' ? '24' : m.uhrzeit.slice(0, 2));
      if (m.host >= 0) inc(hosts, m.host);
    });
    hosts.forEach((n, pi) => { if (people.has(pi)) people.get(pi).hosted = n; });
    // Spielpaare: wer saß wie oft zusammen am Tisch (ohne Kneipenquiz und Runden über 12 Personen).
    const pairs = new Map();
    M.forEach(m => {
      if (m.p.length < 2 || m.n > 12 || isQuizName(stats.games[m.g].name)) return;
      for (let a = 0; a < m.p.length; a++) for (let b = a + 1; b < m.p.length; b++) {
        const x = Math.min(m.p[a], m.p[b]), y = Math.max(m.p[a], m.p[b]);
        inc(pairs, x + '|' + y);
      }
    });
    const ranked = (arr, val, sec) => {
      arr.sort((a, b) => val(b) - val(a) || sec(b) - sec(a) || a.name.localeCompare(b.name, 'de'));
      arr.forEach((x, i) => { x.rank = i && val(arr[i-1]) === val(x) ? arr[i-1].rank : i + 1; });
      return arr;
    };
    return {
      M, plannedCount: inDay.filter(m => m.planned).length,
      games: ranked([...games.values()], x => x.count, x => x.seats),
      people: ranked([...people.values()], x => x.count, x => x.games.size),
      days, rooms, hours, hosts, pairs, seats: M.reduce((s, m) => s + m.n, 0)
    };
  }

  function stEmpty(emoji, title, text, action){
    const e = el('div', 'st-empty'); e.append(el('div', 'big', emoji), el('h3', null, title), el('p', null, text));
    if (action) e.append(action);
    return e;
  }
  function section(title, ...children){ const s = el('section', 'st-sec'); s.append(el('h3', 'st-h', title), ...children); return s; }
  function hbars(entries){
    const max = Math.max(1, ...entries.map(e => e[1])), box = el('div', 'hbars');
    entries.forEach(([label, v]) => {
      const r = el('div', 'hbar'); const tr = el('div', 'track'); const f = el('div'); f.style.width = (100 * v / max) + '%'; tr.append(f);
      r.append(el('span', 'lab', label), tr, el('span', 'v', v)); box.append(r);
    });
    return box;
  }
  const topOf = (arr, val) => { if (!arr.length) return null; const best = val(arr[0]); const all = arr.filter(x => val(x) === best); return {best, names: all.slice(0, 3).map(x => x.name).join(', ') + (all.length > 3 ? ' +' + (all.length - 3) : '')}; };
  function hl(emoji, label, main, sub){
    const d = el('div', 'hl-item'); const t = el('div', 'hl-txt');
    t.append(el('small', null, label), el('b', null, main)); if (sub) t.append(' · ' + sub);
    d.append(el('span', 'hl-emoji', emoji), t); return d;
  }

  function renderStats(){
    segButtons($('st-views'), ST_VIEWS, stView, k => { stView = k; stQuery = ''; renderStats(); $('st-body').scrollTop = 0; });
    segButtons($('st-days'), [['all', 'Alle'], ...dayKeys.map(k => [k, SHORT[k]])], stDay, k => { stDay = k; renderStats(); });
    const body = $('st-body'); body.replaceChildren();
    if (!stats) {
      if (statsLoading) { const sk = el('div', 'st-sec'); [['100%', 70], ['100%', 120], ['70%', 18], ['100%', 160]].forEach(([w, h]) => { const s = el('div', 'sk'); s.style.width = w; s.style.height = h + 'px'; sk.append(s); }); body.append(sk); }
      else body.append(stEmpty('📊', 'Statistik nicht geladen', 'Bitte prüfe die Verbindung und versuche es erneut.', btn('Erneut laden', 'btn-soft', () => loadStats(true), 'refresh')));
      return;
    }
    $('stats-sub').textContent = fmtDay(stats.fromMs) + ' – ' + fmtDay(stats.toMs - 1) + ' · Stand ' + fmtTime(stats.now);
    const a = aggregate(); stAgg = a;

    // Geplante Partien zählen erst ab Startzeit – optional zuschaltbar.
    if (a.plannedCount || stPlanned) {
      const top = el('div', 'st-top');
      const chip = el('button', 'chip'); chip.type = 'button'; chip.setAttribute('aria-pressed', String(stPlanned));
      chip.append(icon(stPlanned ? 'check' : 'clock'), stPlanned ? 'Geplante Partien mitgezählt' : 'Geplante mitzählen (' + a.plannedCount + ')');
      chip.addEventListener('click', () => { stPlanned = !stPlanned; renderStats(); });
      top.append(chip); body.append(top);
    }
    if (!a.M.length) {
      const dayTxt = stDay === 'all' ? '' : ' am ' + DAYS[stDay];
      body.append(a.plannedCount && !stPlanned
        ? stEmpty('⏳', 'Noch keine Partie gestartet' + dayTxt, 'Gezählt wird ab der Startzeit. ' + plural(a.plannedCount, 'Partie ist', 'Partien sind') + ' schon geplant.', btn('Geplante anzeigen', 'btn-soft', () => { stPlanned = true; renderStats(); }, 'clock'))
        : stEmpty('🎲', 'Noch keine Partien' + dayTxt, 'Sobald Spieltische eröffnet und gespielt werden, erscheint hier die Auswertung.'));
      return;
    }
    if (stView === 'overview') renderOverview(body, a); else renderRanking(body, a, stView);
  }

  function renderOverview(body, a){
    const me = a.people.find(p => p.me);
    if (me) {
      const b = el('button', 'st-me'); b.type = 'button';
      const t = el('span'); t.append('Deine Con: ', el('b', null, plural(me.count, 'Partie', 'Partien')), ', ', el('b', null, plural(me.games.size, 'Spiel', 'Spiele')), ' · Platz ' + me.rank + ' von ' + a.people.length + (me.hosted ? ' · ' + plural(me.hosted, 'Tisch', 'Tische') + ' eröffnet' : ''));
      b.append(el('span', 'big', '🎉'), t);
      b.addEventListener('click', () => { stView = 'people'; stQuery = ''; stOpen.add('p' + me.i); renderStats(); const n = $('st-body').querySelector('.rk.me'); if (n) n.scrollIntoView({block:'center'}); });
      body.append(b);
    }
    const kpis = el('div', 'kpis');
    [[a.M.length, a.M.length === 1 ? 'Partie' : 'Partien'], [a.games.length, a.games.length === 1 ? 'Spiel' : 'Spiele'], [a.people.length, a.people.length === 1 ? 'Person' : 'Personen'], [a.seats, 'Plätze belegt']]
      .forEach(([v, l]) => { const k = el('div', 'kpi'); k.append(el('b', null, v), el('span', null, l)); kpis.append(k); });
    body.append(kpis);

    const h = el('div', 'hl');
    const tg = topOf(a.games, x => x.count); if (tg) h.append(hl('🏆', 'Meistgespielt', tg.names, plural(tg.best, 'Partie', 'Partien')));
    const tp = topOf(a.people, x => x.count); if (tp) h.append(hl('🎲', 'Meiste Partien', tp.names, plural(tp.best, 'Partie', 'Partien')));
    const variety = topOf(a.people.slice().sort((x, y) => y.games.size - x.games.size || x.name.localeCompare(y.name, 'de')), x => x.games.size);
    if (variety && variety.best > 1) h.append(hl('🧭', 'Meiste verschiedene Spiele', variety.names, plural(variety.best, 'Spiel', 'Spiele')));
    const big = a.M.reduce((m, x) => x.n > m.n ? x : m, a.M[0]);
    h.append(hl('👥', 'Größte Runde', stats.games[big.g].name, plural(big.n, 'Person', 'Personen') + ', ' + SHORT[big.tag] + ' ' + big.uhrzeit));
    const hosts = [...a.hosts].map(([i, n]) => ({name: pName(i), n})).sort((x, y) => y.n - x.n || x.name.localeCompare(y.name, 'de'));
    const th = topOf(hosts, x => x.n); if (th) h.append(hl('🎩', 'Meiste Tische eröffnet', th.names, plural(th.best, 'Tisch', 'Tische')));
    const duos = [...a.pairs].filter(([, n]) => n >= 2).sort((x, y) => y[1] - x[1]).map(([k, n]) => { const [i, j] = k.split('|').map(Number); return {name: pName(i) + ' & ' + pName(j), n}; });
    const duo = topOf(duos, x => x.n); if (duo) h.append(hl('🤝', 'Bestes Duo', duo.names, plural(duo.best, 'Partie', 'Partien') + ' zusammen'));
    const hour = [...a.hours].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0];
    if (hour) h.append(hl('🕗', 'Beliebteste Startzeit', Number(hour[0]) + ' Uhr', plural(hour[1], 'Partie', 'Partien')));
    const room = [...a.rooms].sort((x, y) => y[1] - x[1])[0];
    if (room && a.rooms.size > 1) h.append(hl('📍', 'Beliebtester Raum', room[0], plural(room[1], 'Partie', 'Partien')));
    body.append(section('Highlights', h));

    if (stDay === 'all') body.append(section('Partien pro Tag', hbars(dayKeys.map(k => [DAYS[k], a.days.get(k) || 0]))));
    body.append(section('Startzeiten', hbars([...a.hours].sort((x, y) => x[0].localeCompare(y[0])).map(([k, v]) => [Number(k) + ' Uhr', v]))));
    if (a.rooms.size > 1) body.append(section('Räume', hbars([...a.rooms].sort((x, y) => y[1] - x[1]))));
    body.append(section('Top 5 Spiele', hbars(a.games.slice(0, 5).map(g => [g.name, g.count]))));
    if (duos.length) body.append(section('Häufigste Spielpaare', hbars(duos.slice(0, 5).map(d => [d.name, d.n]))));
    body.append(el('p', 'st-note', 'Gezählt werden Partien ab ihrer Startzeit mit mindestens einer angemeldeten Person; gelöschte Tische zählen nicht. Spiele und Personen werden über den Namen zusammengefasst, Groß-/Kleinschreibung und Satzzeichen spielen keine Rolle.'));
  }

  function renderRanking(body, a, view){
    const isGames = view === 'games', items = isGames ? a.games : a.people;
    const s = el('div', 'search');
    const inp = el('input'); inp.type = 'search'; inp.placeholder = isGames ? 'Spiel suchen' : 'Name suchen'; inp.value = stQuery;
    inp.setAttribute('aria-label', inp.placeholder); inp.autocomplete = 'off'; inp.setAttribute('enterkeyhint', 'search');
    s.append(icon('search'), inp);
    const list = el('ul', 'rank');
    const draw = () => {
      const q = norm(stQuery), max = Math.max(1, ...items.map(x => x.count));
      const shown = items.filter(x => !q || norm(x.name).includes(q));
      list.replaceChildren(...shown.map(x => rankRow(x, max, isGames)));
      if (!shown.length) list.append(el('li', 'st-note', 'Nichts gefunden.'));
    };
    inp.addEventListener('input', () => { stQuery = inp.value; draw(); });
    draw();
    body.append(s, el('p', 'st-note', isGames
      ? plural(items.length, 'Spiel', 'Spiele') + ' · antippen zeigt, wer wie oft mitgespielt hat.'
      : plural(items.length, 'Person', 'Personen') + ' · antippen zeigt, wer welche Spiele gespielt hat.'), list);
  }

  function matchLine(m, isGames, selfIdx){
    const li = el('li'); li.append(el('b', null, SHORT[m.tag] + ' ' + m.uhrzeit), ' · ');
    if (isGames) {
      const names = m.p.map(pName), more = names.length > 8 ? ' +' + (names.length - 8) : '';
      li.append(names.slice(0, 8).join(', ') + more);
    } else {
      li.append(stats.games[m.g].name + (m.host === selfIdx ? ' (eröffnet)' : ''));
    }
    if (m.raum) li.append(' · ' + m.raum);
    if (m.planned) li.append(el('span', 'plan', 'geplant'));
    return li;
  }

  function rankRow(x, max, isGames){
    const key = (isGames ? 'g' : 'p') + x.i, open = stOpen.has(key);
    const li = el('li', 'rk' + (x.me ? ' me' : ''));
    const b = el('button', 'rk-btn'); b.type = 'button'; b.setAttribute('aria-expanded', String(open));
    const medal = ['🥇', '🥈', '🥉'][x.rank - 1];
    const nm = el('span', 'rk-name', x.name); if (x.me) nm.append(el('span', 'p-tag', 'DU'));
    const val = el('span', 'rk-val'); val.append(String(x.count), el('small', null, isGames ? '×' : (x.count === 1 ? 'Partie' : 'Partien')));
    const chev = icon('chev'); chev.setAttribute('class', 'i rk-chev');
    const sub = isGames
      ? plural(x.players.size, 'Person', 'Personen') + ' · ' + plural(x.seats, 'Platz', 'Plätze') + ' belegt'
      : plural(x.games.size, 'Spiel', 'verschiedene Spiele') + (x.hosted ? ' · ' + plural(x.hosted, 'Tisch', 'Tische') + ' eröffnet' : '');
    const bar = el('span', 'rk-bar'); const f = el('span'); f.style.width = (100 * x.count / max) + '%'; bar.append(f);
    b.append(el('span', 'rk-n' + (medal ? ' top' : ''), medal || x.rank + '.'), nm, val, chev, el('span', 'rk-sub', sub), bar);
    b.addEventListener('click', () => {
      open ? stOpen.delete(key) : stOpen.add(key);
      const n = rankRow(x, max, isGames); li.replaceWith(n); n.querySelector('.rk-btn').focus({preventScroll:true});
    });
    li.append(b);
    if (open) {
      const more = el('div', 'rk-more');
      const chips = el('div', 'tchips');
      const counts = [...(isGames ? x.players : x.games)].sort((p, q) => q[1] - p[1] || (isGames ? pName(p[0]) : stats.games[p[0]].name).localeCompare(isGames ? pName(q[0]) : stats.games[q[0]].name, 'de'));
      counts.forEach(([i, n]) => {
        const c = el('span', 'tchip' + (isGames && stats.people[i].me ? ' me' : ''), isGames ? pName(i) : stats.games[i].name);
        if (n > 1) c.append(el('em', null, n + '×'));
        chips.append(c);
      });
      const ml = el('ul', 'mlist'); x.matches.forEach(m => ml.append(matchLine(m, isGames, x.i)));
      more.append(el('h4', null, isGames ? 'Gespielt von' : 'Gespielte Spiele'), chips);
      if (!isGames) {
        const mates = [...stAgg.pairs].map(([k, n]) => { const [i, j] = k.split('|').map(Number); return i === x.i ? [j, n] : j === x.i ? [i, n] : null; })
          .filter(Boolean).sort((p, q) => q[1] - p[1] || pName(p[0]).localeCompare(pName(q[0]), 'de')).slice(0, 6);
        if (mates.length) {
          const mc = el('div', 'tchips');
          mates.forEach(([i, n]) => { const c = el('span', 'tchip' + (stats.people[i].me ? ' me' : ''), pName(i)); if (n > 1) c.append(el('em', null, n + '×')); mc.append(c); });
          more.append(el('h4', null, 'Am häufigsten zusammen mit'), mc);
        }
      }
      more.append(el('h4', null, 'Partien'), ml);
      li.append(more);
    }
    return li;
  }

  // ===== 20-essen.js =====
  /* ---------- Essensabfragen ---------- */
  const MEAL = {ganztag: 'Ganzer Tag', fruehstueck: 'Frühstück', mittag: 'Mittagessen', abend: 'Abendessen'};
  const DIET = {normal: 'normal', veg: 'vegetarisch', vegan: 'vegan'};
  const mealCount = c => c.total + (c.total === 1 ? ' Person' : ' Personen') + (c.veg || c.vegan ? ' (' + [c.veg ? c.veg + ' veg.' : '', c.vegan ? c.vegan + ' vegan' : ''].filter(Boolean).join(', ') + ')' : '');
  function mealCard(p){
    const now = Date.now(), notYet = p.openFromMs > now, open = mealOpen === p.id;
    const c = el('article', 'card lunch'); c.dataset.meal = p.id;
    const top = el('div', 'card-top'); top.append(el('span', 'badge pinned', '🍽️ Essensabfrage'));
    const myCount = (mealMine[p.id] || {slots: []}).slots.length || (backend.mealAnswered(p.id) ? 1 : 0); if (myCount) { const b = el('span', 'badge me'); b.append(icon('check'), 'Du bist eingetragen'); top.append(b); }
    c.append(top, el('h3', 'game', '🍽️ ' + p.title));
    if (p.note) c.append(el('p', 'lunch-q', p.note));
    const list = el('div', 'meal-list');
    p.slots.forEach(s => {
      const r = el('div', 'meal-row' + (now >= s.deadlineMs ? ' done' : ''));
      r.append(el('b', null, DAYS[s.day] + ' · ' + MEAL[s.meal]), el('span', 'meal-n', s.counts ? mealCount(s.counts) : ''),
        el('small', null, now >= s.deadlineMs ? 'Schluss war ' + whenTxt(s.deadlineMs) : 'eintragen bis ' + whenTxt(s.deadlineMs)));
      list.append(r);
    });
    c.append(list);
    if (notYet) { const n = el('div', 'lunch-bis'); n.append(icon('lock'), 'Eintragen ab ' + whenTxt(p.openFromMs)); c.append(n); return c; }
    if (!open) { c.append(btn(myCount ? 'Meine Auswahl ändern' : 'Ich esse mit – eintragen', myCount ? 'btn-soft' : 'btn-primary', () => { mealOpen = p.id; render(); }, 'plus')); return c; }
    // Formular: als wer, welche Mahlzeiten, Ernährungsform, Hinweis
    const f = el('div', 'gm-add'), err = el('div', 'err');
    const mine = backend.myPeople(); let who = mine[0] ? mine[0].id : null, getName = null;
    if (mine.length > 1) { const sel = el('select'); sel.setAttribute('aria-label', 'Für wen?'); mine.forEach(x => sel.append(new Option(withNick(x.name, x.nickname), x.id))); sel.addEventListener('change', () => { who = sel.value; fill(); }); f.append(sel); }
    else if (!mine.length) getName = personPicker(f);
    const boxes = p.slots.map(s => { const l = el('label', 'gm-check'), i = el('input'); i.type = 'checkbox'; i.value = s.id; i.disabled = now >= s.deadlineMs; l.append(i, el('span', null, DAYS[s.day] + ' · ' + MEAL[s.meal] + (i.disabled ? ' (Schluss vorbei)' : ''))); f.append(l); return i; });
    // Selbstversorger: je Mahlzeit „Ich koche mit – was?“ bzw. „Ich bestelle mit – was?“
    const ck = INFOS.cooking && INFOS.cooking.selfCater ? INFOS.cooking : null;
    const modeOfSlot = s => !ck || !['fruehstueck', 'mittag', 'abend'].includes(s.meal) ? null : (((ck.modes || {})[s.date || s.day] || {})[s.meal] || 'kochen');
    const extras = p.slots.map((s, i) => {
      const mode = modeOfSlot(s); if (mode !== 'kochen' && mode !== 'bestellen') return null;
      const wrap = el('div', 'gm-add'), txt = el('input'); txt.type = 'text'; txt.maxLength = 120; txt.disabled = boxes[i].disabled;
      let on = null;
      if (mode === 'kochen') {
        const l = el('label', 'gm-check'); on = el('input'); on.type = 'checkbox'; on.disabled = boxes[i].disabled; l.append(on, el('span', null, '🧑‍🍳 Ich koche mit' + (boxes.length > 1 ? ' (' + DAYS[s.day] + ' · ' + MEAL[s.meal] + ')' : '')));
        txt.placeholder = 'Was kochst du? (optional, z. B. Chili, vegan)'; txt.setAttribute('aria-label', 'Was kochst du?');
        const sync = () => { txt.hidden = !on.checked; }; on.addEventListener('change', sync); wrap.append(l, txt); wrap._sync = sync; sync();
      } else {
        txt.placeholder = '📦 Ich bestelle mit – was? (z. B. Pizza Salami; leer = nichts)'; txt.setAttribute('aria-label', 'Was möchtest du bestellen?'); wrap.append(txt);
        const n = ((ck.notes || {})[s.date || s.day] || {})[s.meal]; if (n) wrap.append(el('small', 'help', n));
      }
      f.append(wrap);
      return { s, mode, on, txt, wrap };
    }).filter(Boolean);
    // Nur eine Mahlzeit (z. B. Mittag am letzten Tag): kein extra Häkchen – „Ich esse mit“ heißt genau diese
    const single = boxes.length === 1;
    if (single) boxes[0].closest('label').hidden = true;
    let hadEntry = false;
    let diet = null;
    if (p.diets.length) {
      const g = el('div', 'seg'); g.setAttribute('role', 'radiogroup'); g.style.gridTemplateColumns = 'repeat(' + (p.diets.length + 1) + ',1fr)';
      diet = ['normal', ...p.diets].map(d => { const l = el('label'), i = el('input'); i.type = 'radio'; i.name = 'diet-' + p.id; i.value = d; if (d === 'normal') i.checked = true; l.append(i, el('span', null, DIET[d])); g.append(l); return i; });
      f.append(el('span', 'lbl', 'Ernährung'), g);
    }
    const note = el('input'); note.type = 'text'; note.maxLength = 120; note.placeholder = 'Hinweis (optional), z. B. Nussallergie'; note.setAttribute('aria-label', 'Hinweis');
    f.append(note, err);
    async function fill(){
      // Wer neu „Ich esse mit“ wählt: alle noch offenen Mahlzeiten vorab angehakt (abwählen geht)
      boxes.forEach(b => { b.checked = !b.disabled; }); note.value = ''; if (diet) diet.forEach(d => { d.checked = d.value === 'normal'; });
      hadEntry = false; nope.hidden = true;
      if (!who) return;
      try {
        const m = await backend.myMeals(who), e = m.entries.find(x => x.poll_id === p.id);
        if (e) { hadEntry = true; boxes.forEach(b => { b.checked = m.slots.includes(b.value); }); nope.hidden = !single || !boxes[0].checked || boxes[0].disabled; }
        if (e) { note.value = e.note; if (diet) diet.forEach(d => { d.checked = d.value === e.diet; }); }
        else if (diet && m.registration && diet.some(d => d.value === m.registration.diet)) diet.forEach(d => { d.checked = d.value === m.registration.diet; }); // wie in der Anmeldung
        extras.forEach(x => { const c2 = (m.cook || []).find(c => c.day === (x.s.date || x.s.day) && c.meal === x.s.meal && c.kind === x.mode); if (x.on) { x.on.checked = !!c2; x.wrap._sync(); } x.txt.value = c2 ? c2.text : ''; });
        mealMine[p.id] = {slots: m.slots.filter(id => p.slots.some(s => s.id === id))};
      } catch (_) {}
    }
    const save = btn('Speichern', 'btn-primary', async () => {
      err.textContent = ''; save.disabled = true;
      try {
        if (!who) { const name = await getName(); who = backend.myPeople().find(x => nameKey(x.name) === nameKey(name)).id; }
        const slots = single ? (boxes[0].disabled ? [] : [boxes[0].value]) : boxes.filter(b => b.checked).map(b => b.value), d = diet ? diet.find(x => x.checked).value : 'normal';
        const cook = {}, order = {};
        extras.forEach(x => { if (x.txt.disabled) return; if (x.mode === 'kochen') cook[x.s.id] = x.on.checked ? x.txt.value.trim() : null; else order[x.s.id] = x.txt.value.trim() || null; });
        await backend.answerMeal(p.id, who, {slots, diet: d, note: note.value.trim(), cook, order});
        mealMine[p.id] = {slots}; mealOpen = ''; backend.markMealAnswered(p.id, true); mealShow.delete(p.id);
        toast(slots.length ? 'Eingetragen – danke! Ändern kannst du es oben über „Essen: meine Auswahl“.' : 'Gespeichert: Du isst nicht mit.', false, 5000); lastJson = ''; refresh();
      } catch (e) { err.textContent = claimMsg(e); } finally { save.disabled = false; }
    }, 'check');
    // Bei nur einer Mahlzeit: wieder austragen per eigenem Knopf
    const nope = btn('Ich esse doch nicht mit', 'btn-ghost btn-sm', async () => {
      err.textContent = ''; nope.disabled = true;
      try {
        const d = diet ? diet.find(x => x.checked).value : 'normal';
        await backend.answerMeal(p.id, who, {slots: [], diet: d, note: note.value.trim()});
        mealMine[p.id] = {slots: []}; mealOpen = ''; backend.markMealAnswered(p.id, true); mealShow.delete(p.id);
        toast('Ausgetragen: Du isst nicht mit.', false, 4000); lastJson = ''; refresh();
      } catch (e) { err.textContent = claimMsg(e); } finally { nope.disabled = false; }
    });
    nope.hidden = true;
    if (single && !boxes[0].disabled) save.lastChild.textContent = 'Ich esse mit';
    const row = el('div', 'row2'); row.append(btn('Abbrechen', 'btn-ghost', () => { mealOpen = ''; mealShow.delete(p.id); render(); }), save); f.append(row, nope);
    c.append(f); fill();
    return c;
  }

  // ===== 30-chat.js =====
  /* ---------- Tisch-Chat ---------- */
  let chatTable = null;
  async function loadChat(){
    const list = $('chat-list');
    try {
      const r = await backend.chatGet(chatTable.id); list.replaceChildren();
      if (!r.messages.length) list.append(el('p', 'help', 'Noch keine Nachrichten. Schreib als Erstes etwas – z. B. wer das Spiel mitbringt oder ob ihr später startet.'));
      r.messages.forEach(m => { const b = el('div', 'bubble' + (m.mine ? ' mine' : '') + (m.host ? ' host' : '')); if (!m.mine) b.append(el('b', null, withNick(m.name, m.nickname) + (m.host ? ' · Gastgeber' : ''))); b.append(m.text); b.append(el('small', null, fmtWhen(m.atMs))); list.append(b); });
      list.lastElementChild && list.lastElementChild.scrollIntoView({block: 'nearest'});
      render();
    } catch (e) { $('chat-error').textContent = e.message; }
  }
  function openChat(t){
    chatTable = t; $('chat-error').textContent = ''; $('chat-text').value = '';
    $('chat-sub').textContent = t.spiel + ' · ' + DAYS[t.tag] + ', ' + t.uhrzeit + ' Uhr';
    $('chat-help').textContent = 'Sehen nur ' + (t.own ? 'du und deine Mitspieler' : t.ersteller + ' und alle Mitspieler') + '. Wer sich abmeldet, sieht den Chat nicht mehr.';
    $('chat-list').replaceChildren(el('p', 'help', 'Lädt …')); $('chatmodal').showModal(); loadChat();
  }
  $('chat-send').addEventListener('click', async () => {
    const v = $('chat-text').value.trim(); if (!v) { $('chat-text').focus(); return; }
    const b = $('chat-send'); b.disabled = true; $('chat-error').textContent = '';
    try { await backend.chatSend(chatTable.id, v); $('chat-text').value = ''; await loadChat(); } catch (e) { $('chat-error').textContent = e.message; }
    finally { b.disabled = false; }
  });

  // ===== 40-spiele.js =====
  /* ---------- Mitgebrachte Spiele ---------- */
  let games = [], gmLend = false, gmHot = false, gmEdit = '', myInt = null;
  const gErr = m => { $('games-error').textContent = m || ''; };
  async function loadGames(){
    try { const [g, m] = await Promise.all([backend.listGames(), backend.myGameInterest().catch(() => null)]); games = g; myInt = m; gErr(''); } catch (e) { gErr(e.message); }
    renderGames();
  }
  let gTab = 'brought';
  function openGames(tab){
    gmEdit = ''; renderGameAdd(); setGTab(typeof tab === 'string' ? tab : gTab);
    if (!$('gamesmodal').open) $('gamesmodal').showModal();
  }
  function setGTab(t){
    // Mitgebrachte Spiele bzw. Flohmarkt aus: auf einen vorhandenen Reiter ausweichen
    if (t === 'brought' && !modOn('spiele')) t = modOn('flohmarkt') ? 'market' : 'inbox';
    if (t === 'market' && !modOn('flohmarkt')) t = modOn('spiele') ? 'brought' : 'inbox';
    gTab = t; gErr('');
    ['brought', 'market', 'inbox'].forEach(k => { $('tab-' + k).setAttribute('aria-selected', String(k === t)); $('sec-' + k).hidden = k !== t; });
    $('games-sub').textContent = t === 'brought' ? 'Wer bringt was mit – und was darf auch ohne die Person gespielt werden?' : t === 'market' ? 'Con-Flohmarkt: Spiele verkaufen und kaufen' : 'Deine Gespräche im Flohmarkt';
    if (t === 'brought') loadGames(); else if (t === 'market') { renderMarketAdd(); loadMarket(); } else loadInbox();
  }
  ['brought', 'market', 'inbox'].forEach(k => $('tab-' + k).addEventListener('click', () => setGTab(k)));

  /** Namensfelder für kleine Formulare (Spiele, Flohmarkt) – je nach Namensregel der Con. */
  function nameInputs(){
    const m = nameMode(), mk = (ph, max, label, ac) => { const i = el('input'); i.type = 'text'; i.maxLength = max; i.placeholder = ph; i.autocomplete = ac || 'off'; i.setAttribute('aria-label', label); return i; };
    if (m === 'voll') return { nm: mk('Vorname', 20, 'Vorname'), nl: mk('Nachname', 30, 'Nachname'), nick: mk('Nickname (optional)', 8, 'Nickname') };
    if (m === 'nick') return { nm: mk('Dein Nickname (max. 12 Zeichen)', 12, 'Nickname'), nl: null, nick: null };
    return { nm: mk('Dein Name (max. 12 Zeichen)', 12, 'Dein Name'), nl: null, nick: mk('Nickname (optional)', 8, 'Nickname') };
  }
  async function nameFromInputs(nm, nl){
    const first = nm.value.trim();
    if (!first) { nm.focus(); throw new Error(nameMode() === 'nick' ? 'Bitte deinen Nickname eingeben.' : 'Bitte deinen Namen eingeben.'); }
    if (!nl) return first;
    const last = nl.value.trim();
    if (!last) { nl.focus(); throw new Error('Bitte auch deinen Nachnamen eingeben – auf der Pinnwand steht dann z. B. „Anna Al.“.'); }
    return backend.resolveName(first, last);
  }
  /* Wer handelt? Auswahl bei mehreren Personen, sonst Name + PIN direkt im Formular. */
  function personPicker(box){
    const mine = backend.myPeople();
    let who = null, nm = null, nl = null, nick = null, pin = null;
    if (mine.length > 1) { who = el('select'); who.setAttribute('aria-label', 'Als wer?'); mine.forEach(p => who.append(new Option(withNick(p.name, p.nickname), p.name))); box.append(who); }
    else if (!mine.length && closedBoard()) { loginPrompt(box, 'Das'); return async () => { throw new Error('Bitte zuerst anmelden (unten „Anmelden“).'); }; }
    else if (!mine.length) {
      box.append(el('p', 'help', 'Kurz mit Name und PIN anmelden – wie beim Mitspielen. Neu hier? Dann wählst du jetzt deinen Namen und deine PIN.'));
      ({ nm, nl, nick } = nameInputs()); pin = pinInput('Deine PIN', '····');
      const g = el('div', 'gm-tools'); g.append(...[nm, nl, nick].filter(Boolean), pin); box.append(g);
    } else box.append(el('p', 'help', 'als ' + withNick(mine[0].name, mine[0].nickname)));
    return async () => {
      if (who) return who.value;
      if (mine.length) return mine[0].name;
      const name = await nameFromInputs(nm, nl);
      if (!/^\d{4}$/.test(pin.value.trim())) { pin.focus(); throw new Error('Bitte deine PIN (4 Ziffern) eingeben.'); }
      await backend.ensurePerson(name, pin.value.trim(), nick ? nick.value.trim() : '');
      lastJson = ''; refresh();
      return name;
    };
  }
  const claimMsg = e => e.data && e.data.claimName ? '„' + e.data.claimName + '“ wurde ohne Handy eingetragen. Bitte zuerst über „Wiedererkennung & PIN“ übernehmen.' : e.message;

  /* ---------- Flohmarkt ---------- */
  let market = {items: [], conditions: []}, mkFree = false, mkCompose = '';
  const MK_STATUS = {available: ['', 'Verfügbar'], reserved: ['reserved', 'Reserviert'], sold: ['sold', 'Verkauft']};
  async function loadMarket(){ try { market = await backend.listMarket(); } catch (e) { gErr(e.message); } renderMarket(); }
  function renderMarketAdd(){
    const box = $('mk-add'); box.replaceChildren(el('b', null, 'Ich verkaufe'));
    const getName = personPicker(box);
    const title = el('input'); title.type = 'text'; title.maxLength = 100; title.placeholder = 'Welches Spiel?'; title.autocomplete = 'off'; title.setAttribute('aria-label', 'Spiel');
    const price = el('input'); price.type = 'text'; price.maxLength = 20; price.placeholder = 'Preis, z. B. 15 €'; price.autocomplete = 'off'; price.setAttribute('aria-label', 'Preis');
    const cond = el('select'); cond.setAttribute('aria-label', 'Zustand'); cond.append(new Option('Zustand', '')); (market.conditions.length ? market.conditions : ['neu', 'wie neu', 'gut', 'bespielt', 'unvollständig']).forEach(c => cond.append(new Option(c, c)));
    const note = el('input'); note.type = 'text'; note.maxLength = 300; note.placeholder = 'Notiz (optional), z. B. mit Erweiterung, Sleeves'; note.autocomplete = 'off'; note.setAttribute('aria-label', 'Notiz');
    const add = btn('Anbieten', 'btn-primary', async () => {
      gErr(''); add.disabled = true;
      try {
        if (!title.value.trim()) { title.focus(); throw new Error('Bitte den Namen des Spiels eingeben.'); }
        const name = await getName();
        await backend.addItem(name, {title: title.value.trim(), price: price.value.trim(), condition: cond.value, note: note.value.trim()});
        toast('„' + title.value.trim() + '“ steht im Flohmarkt'); renderMarketAdd(); await loadMarket();
      } catch (e) { gErr(claimMsg(e)); }
      finally { add.disabled = false; }
    }, 'plus');
    const row = el('div', 'gm-tools'); row.append(price, cond);
    const row2 = el('div', 'row2'); row2.append(title, add);
    box.append(row2, row, note);
  }
  function renderMarket(){
    const q = norm($('mk-q').value.trim()), list = $('mk-list'); list.replaceChildren();
    const ids = new Set(backend.myPeople().map(p => p.id));
    const shown = market.items.filter(i => (!mkFree || i.status === 'available') && (!q || norm(i.title + ' ' + i.seller.name + ' ' + i.seller.nickname + ' ' + i.note).includes(q)));
    const avail = market.items.filter(i => i.status === 'available').length;
    $('mk-count').textContent = market.items.length ? plural(market.items.length, 'Angebot', 'Angebote') + ' · ' + avail + ' verfügbar' : '';
    if (!shown.length) { list.append(el('p', 'help', market.items.length ? 'Nichts passt zur Suche.' : 'Noch bietet niemand etwas an.')); return; }
    shown.forEach(i => {
      const mine = ids.has(i.seller.id), it = el('article', 'gm-item' + (i.status === 'sold' ? ' sold' : ''));
      const h = el('div', 'gm-title'); h.append(el('span', null, i.title));
      if (i.price) h.append(el('span', 'mk-price', i.price));
      it.append(h);
      const row = el('div', 'gm-owner');
      row.append(el('span', null, (mine ? 'Dein Angebot' : 'von ' + withNick(i.seller.name, i.seller.nickname))));
      if (i.condition) row.append(el('span', 'badge', i.condition));
      const st = MK_STATUS[i.status] || MK_STATUS.available; row.append(el('span', 'badge ' + (st[0] || 'lend'), st[1]));
      if (i.note) row.append(el('p', 'gm-note', i.note));
      it.append(row);
      const acts = el('div', 'gm-owner');
      if (mine || adminKey) {
        const setSt = (status, label) => btn(label, 'btn-ghost btn-sm', async () => { try { await backend.updateItem(i.id, i.seller.id, {status}); await loadMarket(); } catch (e) { gErr(e.message); } });
        if (i.status !== 'available') acts.append(setSt('available', 'Wieder verfügbar'));
        if (i.status === 'available') acts.append(setSt('reserved', 'Reserviert'));
        if (i.status !== 'sold') acts.append(setSt('sold', 'Verkauft'));
        acts.append(btn('Entfernen', 'btn-ghost btn-sm', async () => {
          if (!(await confirmDialog('„' + i.title + '“ entfernen?', 'Das Angebot und alle Nachrichten dazu verschwinden.', 'Entfernen', true))) return;
          try { await backend.deleteItem(i.id, i.seller.id); await loadMarket(); } catch (e) { gErr(e.message); }
        }, 'trash'));
        if (mine) acts.append(btn('Nachrichten', 'btn-soft btn-sm', () => setGTab('inbox'), 'chat'));
      }
      if (!mine && i.status !== 'sold') acts.append(btn(mkCompose === i.id ? 'Abbrechen' : 'Nachricht an ' + i.seller.name, mkCompose === i.id ? 'btn-ghost btn-sm' : 'btn-primary btn-sm', () => { mkCompose = mkCompose === i.id ? '' : i.id; renderMarket(); }, mkCompose === i.id ? null : 'chat'));
      if (acts.childElementCount) it.append(acts);
      if (mkCompose === i.id && !mine) {
        const c = el('div', 'mk-compose'), getName = personPicker(c);
        const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = 'z. B. Ich hätte Interesse – wann und wo können wir uns treffen?'; ta.setAttribute('aria-label', 'Nachricht');
        const send = btn('Senden', 'btn-primary', async () => {
          gErr(''); send.disabled = true;
          try {
            if (!ta.value.trim()) { ta.focus(); throw new Error('Bitte eine Nachricht eingeben.'); }
            const name = await getName(), me = backend.myPeople().find(p => nameKey(p.name) === nameKey(name));
            if (me && me.id === i.seller.id) throw new Error('Das ist dein eigenes Angebot.');
            await backend.sendMarketMessage(i.id, me.id, ta.value.trim());
            mkCompose = ''; toast('Nachricht an ' + i.seller.name + ' gesendet'); setGTab('inbox');
          } catch (e) { gErr(claimMsg(e)); }
          finally { send.disabled = false; }
        }, 'chat');
        c.append(ta, send); it.append(c); setTimeout(() => ta.focus(), 0);
      }
      list.append(it);
    });
  }
  $('mk-q').addEventListener('input', renderMarket);
  $('mk-free').addEventListener('click', () => { mkFree = !mkFree; $('mk-free').setAttribute('aria-pressed', String(mkFree)); renderMarket(); });

  /* ---------- Flohmarkt-Nachrichten ---------- */
  let threads = [], dms = [], openThread = '', openDm = '';
  const thKey = t => t.itemId + '|' + t.buyerId + '|' + t.me.id;
  async function loadInbox(){
    if (!backend.myPeople().length) { $('inbox-list').replaceChildren(el('p', 'help', 'Hier erscheinen deine Gespräche aus dem Flohmarkt. Schreib einem Verkäufer oder biete selbst etwas an.')); return; }
    try { [threads, dms] = await Promise.all([backend.inbox(), backend.dmInbox()]); } catch (e) { gErr(e.message); }
    renderInbox(); syncMarketDot();
  }
  function renderInbox(){
    const list = $('inbox-list'); list.replaceChildren();
    if (!threads.length && !dms.length) { list.append(el('p', 'help', 'Noch keine Gespräche. Unter „Mitgebracht“ kannst du Mitbringern schreiben, im „Flohmarkt“ Verkäufern.')); return; }
    // Direktnachrichten (z. B. an Mitbringer)
    const multiDm = new Set(dms.map(c => c.me.id)).size > 1;
    dms.forEach(cv => {
      const k = cv.me.id + '|' + cv.other.id, open = openDm === k, it = el('article', 'gm-item');
      const head = el('button', 'th-head'); head.type = 'button'; head.setAttribute('aria-expanded', String(open));
      const topic = [...cv.messages].reverse().find(m => m.topic);
      head.append(el('b', null, withNick(cv.other.name, cv.other.nickname)), el('small', null, (topic ? topic.topic : 'Nachricht') + (multiDm ? ' · als ' + cv.me.name : '')));
      if (cv.unread) head.append(el('span', 'tab-n', String(cv.unread)));
      head.addEventListener('click', async () => {
        openDm = open ? '' : k; renderInbox();
        if (!open && cv.unread) { try { await backend.dmRead(cv.me.id, cv.other.id); cv.unread = 0; await loadInbox(); } catch (_) {} }
      });
      it.append(head);
      if (!open) { const last = cv.messages[cv.messages.length - 1]; it.append(el('p', 'th-prev', (last.mine ? 'Du: ' : '') + last.text)); }
      else {
        const bub = el('div', 'bubbles');
        cv.messages.forEach(m => { const b = el('div', 'bubble' + (m.mine ? ' mine' : ''), m.text); b.append(el('small', null, (m.topic ? m.topic + ' · ' : '') + fmtWhen(m.atMs))); bub.append(b); });
        const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = 'Antwort schreiben …'; ta.setAttribute('aria-label', 'Antwort');
        const send = btn('Senden', 'btn-primary btn-sm', async () => {
          if (!ta.value.trim()) { ta.focus(); return; }
          send.disabled = true; gErr('');
          try { await backend.sendDm(cv.me.id, cv.other.id, ta.value.trim(), topic ? topic.topic : ''); await loadInbox(); } catch (e) { gErr(e.message); } finally { send.disabled = false; }
        }, 'chat');
        const c = el('div', 'mk-compose'); c.append(ta, send);
        it.append(bub, c);
      }
      list.append(it);
    });
    if (threads.length && dms.length) list.append(el('div', 'gm-sub-h', 'Flohmarkt'));
    const multi = new Set(threads.map(t => t.me.id)).size > 1;
    threads.forEach(t => {
      const k = thKey(t), open = openThread === k, it = el('article', 'gm-item');
      const head = el('button', 'th-head'); head.type = 'button'; head.setAttribute('aria-expanded', String(open));
      head.append(el('b', null, t.title), el('small', null, (t.role === 'seller' ? 'Interesse von ' : 'Verkäufer: ') + withNick(t.other.name, t.other.nickname) + (multi ? ' · als ' + t.me.name : '')));
      if (t.status !== 'available') head.append(el('span', 'badge ' + (t.status === 'sold' ? 'sold' : 'reserved'), (t.status === 'sold' ? 'Verkauft' : 'Reserviert') + (t.reservedForThem ? (t.status === 'sold' ? ' an ' : ' für ') + (t.role === 'seller' ? t.other.name : 'dich') : '')));
      if (t.unread) head.append(el('span', 'tab-n', String(t.unread)));
      head.addEventListener('click', async () => {
        openThread = open ? '' : k; renderInbox();
        if (!open && t.unread) { try { await backend.markRead(t.me.id, t.itemId, t.buyerId); t.unread = 0; await loadInbox(); } catch (_) {} }
      });
      it.append(head);
      if (!open) { const last = t.messages[t.messages.length - 1]; it.append(el('p', 'th-prev', (last.mine ? 'Du: ' : '') + last.text)); }
      else {
        const bub = el('div', 'bubbles');
        t.messages.forEach(m => { const b = el('div', 'bubble' + (m.mine ? ' mine' : ''), m.text); b.append(el('small', null, fmtWhen(m.atMs))); bub.append(b); });
        it.append(bub);
        if (t.role === 'seller' && t.status !== 'sold') {
          const acts = el('div', 'gm-owner');
          acts.append(btn('Für ' + t.other.name + ' reservieren', 'btn-ghost btn-sm', async () => { try { await backend.updateItem(t.itemId, t.me.id, {status: 'reserved', buyerId: t.buyerId}); await loadInbox(); } catch (e) { gErr(e.message); } }));
          acts.append(btn('An ' + t.other.name + ' verkauft', 'btn-soft btn-sm', async () => { try { await backend.updateItem(t.itemId, t.me.id, {status: 'sold', buyerId: t.buyerId}); await loadInbox(); toast('Als verkauft markiert'); } catch (e) { gErr(e.message); } }));
          it.append(acts);
        }
        const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = 'Antwort schreiben …'; ta.setAttribute('aria-label', 'Antwort');
        const send = btn('Senden', 'btn-primary btn-sm', async () => {
          if (!ta.value.trim()) { ta.focus(); return; }
          send.disabled = true; gErr('');
          try { await backend.sendMarketMessage(t.itemId, t.me.id, ta.value.trim(), t.role === 'seller' ? t.buyerId : undefined); await loadInbox(); }
          catch (e) { gErr(e.message); } finally { send.disabled = false; }
        }, 'chat');
        if (t.status !== 'sold' || t.role === 'seller') { const c = el('div', 'mk-compose'); c.append(ta, send); it.append(c); }
      }
      list.append(it);
    });
  }
  function syncMarketDot(){
    renderMsgHint();
    const n = backend.marketUnread();
    ['open-games', 'mobile-games'].forEach(id => { const d = $(id).querySelector('.dot'); if (d) d.hidden = !n; });
    $('tab-inbox-n').hidden = !n; $('tab-inbox-n').textContent = String(n);
  }
  function renderGameAdd(){
    const box = $('gm-add'); box.replaceChildren();
    const mine = backend.myPeople();
    box.append(el('b', null, 'Ich bringe mit'));
    let who = null, nm = null, nl = null, nick = null, pin = null;
    if (mine.length > 1) { who = el('select'); who.setAttribute('aria-label', 'Wer bringt es mit?'); mine.forEach(p => who.append(new Option(withNick(p.name, p.nickname), p.name))); box.append(who); }
    else if (!mine.length && closedBoard()) { loginPrompt(box, 'Spiele eintragen'); return; }
    else if (!mine.length) {
      box.append(el('p', 'help', 'Zum Eintragen kurz mit Name und PIN anmelden – wie beim Mitspielen. Neu hier? Dann wählst du jetzt deinen Namen und deine PIN.'));
      ({ nm, nl, nick } = nameInputs()); pin = pinInput('Deine PIN', '····');
      const g = el('div', 'gm-tools'); g.append(...[nm, nl, nick].filter(Boolean), pin); box.append(g);
    } else box.append(el('p', 'help', 'als ' + withNick(mine[0].name, mine[0].nickname)));
    const title = el('input'); title.type = 'text'; title.maxLength = 100; title.placeholder = 'Welches Spiel?'; title.autocomplete = 'off'; title.setAttribute('aria-label', 'Spiel'); title.setAttribute('list', 'game-list');
    const note = el('input'); note.type = 'text'; note.maxLength = 120; note.placeholder = 'Notiz (optional), z. B. mit Erweiterung'; note.autocomplete = 'off'; note.setAttribute('aria-label', 'Notiz');
    const lend = el('input'); lend.type = 'checkbox'; lend.id = 'gm-new-lend';
    const lab = el('label', 'gm-check'); lab.htmlFor = 'gm-new-lend'; lab.append(lend, el('span', null, 'Darf auch ohne mich gespielt werden (verleihbar)'));
    const add = btn('Eintragen', 'btn-primary', async () => {
      gErr(''); add.disabled = true;
      try {
        if (!title.value.trim()) { title.focus(); throw new Error('Bitte den Namen des Spiels eingeben.'); }
        let name = who ? who.value : mine.length ? mine[0].name : '';
        if (!mine.length) {
          name = await nameFromInputs(nm, nl);
          if (!/^\d{4}$/.test(pin.value.trim())) { pin.focus(); throw new Error('Bitte deine PIN (4 Ziffern) eingeben.'); }
          await backend.ensurePerson(name, pin.value.trim(), nick ? nick.value.trim() : '');
          lastJson = ''; refresh();
        }
        await backend.addGame(name, title.value.trim(), lend.checked, note.value.trim());
        toast('„' + title.value.trim() + '“ eingetragen');
        renderGameAdd(); await loadGames();
      } catch (e) { if (e.data && e.data.claimName) gErr('„' + e.data.claimName + '“ wurde ohne Handy eingetragen. Bitte zuerst über „Wiedererkennung & PIN“ übernehmen.'); else gErr(e.message); }
      finally { add.disabled = false; }
    }, 'plus');
    const row = el('div', 'row2'); row.append(title, add);
    box.append(row, note, lab);
  }
  // Geplante (noch nicht vorbeie) Tische mit diesem Spiel
  const tablesFor = title => tables.filter(t => nameKey(t.spiel) === nameKey(title) && endOf(t) > Date.now()).sort((a, b) => a.startMs - b.startMs);
  let gmOpen = '', gmMsg = '';
  function renderGames(){
    const q = norm($('gm-q').value.trim()), list = $('gm-list'); list.replaceChildren();
    const shown = games.filter(g => (!gmLend || g.lendable) && (!q || norm(g.title + ' ' + g.name + ' ' + g.nickname + ' ' + g.note).includes(q)));
    const groups = new Map();
    shown.forEach(g => { const k = nameKey(g.title); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(g); });
    const titles = new Set(games.map(g => nameKey(g.title))).size;
    $('gm-count').textContent = games.length ? plural(titles, 'Spiel', 'Spiele') + ' von ' + plural(new Set(games.map(g => g.personId)).size, 'Person', 'Personen') + ' · ' + games.filter(g => g.lendable).length + ' verleihbar' : '';
    // Heatmap: Interesse je Titel; Stufe 1–5 (ab 5 Stimmen skaliert am beliebtesten Spiel)
    const heat = backend.gameHeat(), maxH = Math.max(5, ...Object.values(heat));
    const lvl = n => n ? Math.max(1, Math.min(5, Math.ceil(5 * n / maxH))) : 0;
    if (games.length) {
      const lg = el('span', 'gm-legend'); lg.setAttribute('aria-hidden', 'true');
      [1, 2, 3, 4, 5].forEach(i => { const c = el('i', 'gm-heat h' + i); c.style.cssText = 'width:12px;height:12px;border-radius:3px;display:inline-block'; lg.append(c); });
      $('gm-count').append(' · Interesse: wenig ', lg, ' viel');
    }
    const hh = $('gm-heat-help');
    hh.hidden = !games.length;
    hh.textContent = !myInt ? '' : myInt.allowed ? 'Tippe auf „Will ich spielen“, damit alle sehen, welche Spiele gefragt sind.' : myInt.why;
    if (!shown.length) { list.append(el('p', 'help', games.length ? 'Nichts passt zur Suche.' : 'Noch hat niemand ein Spiel eingetragen. Fang gern an!')); return; }
    [...groups.entries()].sort((x, y) => (gmHot ? (heat[y[0]] || 0) - (heat[x[0]] || 0) : 0) || x[1][0].title.localeCompare(y[1][0].title, 'de')).forEach(([k, items]) => {
      items.sort((x, y) => (y.lendable - x.lendable) || x.name.localeCompare(y.name, 'de')); // verleihbare zuerst
      const open = gmOpen === k, planned = tablesFor(items[0].title), lend = items.filter(g => g.lendable).length;
      const it = el('article', 'gm-item gm-group' + (open ? ' open' : ''));
      // Kopf: Titel + Zusammenfassung; antippen = geplante Tische und Mitbringer im Detail
      const head = el('button', 'gm-head'); head.type = 'button'; head.setAttribute('aria-expanded', String(open));
      const tl = el('span', 'gm-ht'); tl.append(el('b', null, items[0].title));
      const facts = [items.length === 1 ? 'von ' + withNick(items[0].name, items[0].nickname) : items.length + '× mitgebracht'];
      if (items.length > 1) facts.push(lend ? lend + ' verleihbar' : 'keins verleihbar'); else facts.push(items[0].lendable ? 'verleihbar' : 'nur mit ' + items[0].name);
      facts.push(planned.length ? plural(planned.length, 'Tisch geplant', 'Tische geplant') : 'noch kein Tisch');
      tl.append(el('small', null, facts.join(' · ')));
      const chev = icon('chev'); chev.setAttribute('class', 'i ct-i');
      head.append(tl, chev);
      head.addEventListener('click', () => { gmOpen = open ? '' : k; gmMsg = ''; renderGames(); });
      const n = heat[k] || 0, hc = el('span', 'gm-heat' + (lvl(n) ? ' h' + lvl(n) : ''));
      hc.setAttribute('role', 'img'); hc.setAttribute('aria-label', plural(n, 'Person will', 'Personen wollen') + ' das spielen');
      hc.title = hc.getAttribute('aria-label');
      hc.append(String(n), el('small', null, n === 1 ? 'will' : 'wollen'));
      const top = el('div', 'gm-top'); top.append(hc, head);
      if (myInt && myInt.allowed) {
        const on = myInt.keys.has(k), w = el('button', 'gm-want'); w.type = 'button'; w.setAttribute('aria-pressed', String(on));
        w.setAttribute('aria-label', (on ? 'Interesse zurücknehmen: ' : 'Will ich spielen: ') + items[0].title);
        w.append(on ? '★' : '☆', el('span', 'gm-want-t', 'Will ich spielen'));
        w.addEventListener('click', async () => {
          w.disabled = true;
          try {
            const r = await backend.setGameInterest(myInt.personId, items[0].title, !on);
            if (r.on) myInt.keys.add(k); else myInt.keys.delete(k);
            heat[k] = r.count; renderGames();
          } catch (e) { gErr(e.message); w.disabled = false; }
        });
        top.append(w);
      }
      it.append(top);
      if (open) {
        // Geplante Tische mit diesem Spiel
        const tb = el('div', 'gm-sub'); tb.append(el('div', 'gm-sub-h', 'Geplante Tische'));
        if (planned.length) planned.forEach(t => {
          const r = el('button', 'gm-table'); r.type = 'button';
          r.append(el('span', null, [SHORT[t.tag] + ' ' + t.uhrzeit, whereOf(t)].filter(Boolean).join(' · ')), el('small', null, t.anzahl + '/' + t.maxSpieler + (t.teilnehmer.some(p => p.me) ? ' · du bist dabei' : free(t) ? ' · ' + (free(t) === 1 ? '1 Platz frei' : free(t) + ' Plätze frei') : ' · voll')));
          r.addEventListener('click', () => { $('gamesmodal').close(); focusTable(t.id); });
          tb.append(r);
        });
        else tb.append(el('p', 'help', 'Noch kein Tisch mit diesem Spiel.'));
        if (!conOver) tb.append(btn('Tisch mit diesem Spiel eröffnen', 'btn-soft btn-sm', () => { $('gamesmodal').close(); openNew(); $('spiel').value = items[0].title; $('spiel').dispatchEvent(new Event('input', {bubbles: true})); }, 'plus'));
        it.append(tb);
      }
      // Mitbringer: je Person eine klare Zeile
      const ow = el('div', 'gm-owners');
      items.forEach(g => {
        const row = el('div', 'gm-row');
        const who = el('div', 'gm-who');
        const nm = el('span', 'gm-name'); nm.append(withNick(g.name, g.nickname)); if (g.mine) nm.append(el('span', 'p-tag', 'DU'));
        who.append(nm, el('span', 'badge ' + (g.lendable ? 'lend' : ''), g.lendable ? 'verleihbar' : 'nur mit ' + g.name));
        if (g.note) who.append(el('span', 'gm-note', g.note));
        row.append(who);
        const acts = el('div', 'acts');
        if (g.mine || adminKey) {
          acts.append(btn(g.lendable ? 'Nicht verleihen' : 'Verleihbar', 'btn-ghost btn-sm', async () => {
            try { await backend.updateGame(g.id, g.personId, g.title, !g.lendable, g.note); await loadGames(); } catch (e) { gErr(e.message); }
          }));
          acts.append(btn('Entfernen', 'btn-ghost btn-sm', async () => {
            if (!(await confirmDialog('„' + g.title + '“ entfernen?', 'Der Eintrag von ' + g.name + ' verschwindet aus der Liste.', 'Entfernen', true))) return;
            try { await backend.deleteGame(g.id, g.personId); await loadGames(); } catch (e) { gErr(e.message); }
          }, 'trash'));
        }
        if (!g.mine) acts.append(btn(gmMsg === g.id ? 'Abbrechen' : 'Nachricht', gmMsg === g.id ? 'btn-ghost btn-sm' : 'btn-soft btn-sm', () => { gmMsg = gmMsg === g.id ? '' : g.id; renderGames(); }, gmMsg === g.id ? null : 'chat'));
        if (acts.childElementCount) row.append(acts);
        ow.append(row);
        if (gmMsg === g.id) {
          const c = el('div', 'mk-compose'), getName = personPicker(c);
          const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = 'z. B. Bringst du „' + g.title + '“ am Samstag mit? Ich würde es gern spielen.'; ta.setAttribute('aria-label', 'Nachricht an ' + g.name);
          const send = btn('Senden', 'btn-primary', async () => {
            gErr(''); send.disabled = true;
            try {
              if (!ta.value.trim()) { ta.focus(); throw new Error('Bitte eine Nachricht eingeben.'); }
              const name = await getName(), me = backend.myPeople().find(p => nameKey(p.name) === nameKey(name));
              await backend.sendDm(me.id, g.personId, ta.value.trim(), 'Spiel: ' + g.title);
              gmMsg = ''; toast('Nachricht an ' + g.name + ' gesendet'); setGTab('inbox');
            } catch (e) { gErr(claimMsg(e)); }
            finally { send.disabled = false; }
          }, 'chat');
          c.append(ta, send); ow.append(c); setTimeout(() => ta.focus(), 0);
        }
      });
      it.append(ow);
      list.append(it);
    });
  }
  $('gm-q').addEventListener('input', renderGames);
  $('gm-lend').addEventListener('click', () => { gmLend = !gmLend; $('gm-lend').setAttribute('aria-pressed', String(gmLend)); renderGames(); });
  $('gm-hot').addEventListener('click', () => { gmHot = !gmHot; $('gm-hot').setAttribute('aria-pressed', String(gmHot)); renderGames(); });
  $('open-games').addEventListener('click', () => openGames(backend.marketUnread() ? 'inbox' : undefined));
  $('mobile-games').addEventListener('click', () => openGames(backend.marketUnread() ? 'inbox' : undefined));

  // ===== 90-start.js =====
  // Geschlossene Pinnwand (Server setzt body.pending): nichts aus dem Zwischenspeicher zeigen, bevor der Server den Zugang bestätigt
  const pendingAccess = document.body.classList.contains('pending');
  if (!pendingAccess) loadCache();
  render();
  let paramsDone = false;
  refresh().then(readParams).then(async p => {
    if (p.admin && String(p.admin) !== adminKey) await enableAdmin(String(p.admin)); // schon aktiv (z. B. Home-Bildschirm-App) → kein erneuter Hinweis
    paramsDone = true; syncAddress(true);
    if (p.t) focusTable(String(p.t));
  });

  /* ---------- Nachricht an den Ersteller eines Tisches ---------- */
  function openHostMsg(t){
    openGames('inbox');
    const box = $('inbox-list'), c = el('div', 'gm-add');
    c.append(el('b', null, 'Nachricht an ' + t.ersteller), el('p', 'help', 'Zum Tisch „' + t.spiel + '“ · ' + DAYS[t.tag] + ', ' + t.uhrzeit + ' Uhr. Die Antwort kommt hier unter „Nachrichten“.'));
    const getName = personPicker(c);
    const ta = el('textarea'); ta.maxLength = 500; ta.placeholder = 'z. B. Kann ich auch ohne Regelkenntnis mitspielen?'; ta.setAttribute('aria-label', 'Nachricht an ' + t.ersteller);
    const send = btn('Senden', 'btn-primary', async () => {
      gErr(''); send.disabled = true;
      try {
        if (!ta.value.trim()) { ta.focus(); throw new Error('Bitte eine Nachricht eingeben.'); }
        const name = await getName(), mePerson = backend.myPeople().find(p => nameKey(p.name) === nameKey(name));
        await backend.sendDm(mePerson.id, t.hostId, ta.value.trim(), 'Tisch: ' + t.spiel + ' (' + SHORT[t.tag] + ' ' + t.uhrzeit + ')');
        toast('Nachricht an ' + t.ersteller + ' gesendet'); await loadInbox();
      } catch (e) { gErr(claimMsg(e)); }
      finally { send.disabled = false; }
    }, 'chat');
    const wrap = el('div', 'mk-compose'); wrap.append(ta, send); c.append(wrap);
    setTimeout(() => { box.prepend(c); ta.focus(); }, 400);
  }


  /* ---------- Kleine Handys: Filterzeile beim Herunterscrollen einklappen ---------- */
  // Das Ein-/Ausklappen verschiebt den Inhalt; der Browser gleicht das per Scroll-Anker aus. Diese Ausgleichs-
  // Bewegung darf nicht als „Hochscrollen“ zählen, sonst klappt die Zeile im Wechsel auf und zu.
  let lastY = window.scrollY, quietUntil = 0;
  const setMin = on => { if (document.body.classList.contains('bar-min') === on) return; document.body.classList.toggle('bar-min', on); quietUntil = performance.now() + 300; };
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    if (performance.now() < quietUntil) { lastY = y; return; }
    const narrow = window.matchMedia('(max-width:760px)').matches;
    const past = y > $('list').offsetTop - 120, keep = !narrow || query.trim() || document.activeElement === $('q');
    if (keep || !past) setMin(false);
    else if (y < lastY - 12) setMin(false);
    else if (y > lastY + 6) setMin(true);
    lastY = y;
  }, {passive: true});

  // Live-Verbindung: Änderungen kommen sofort. Ohne Verbindung (z. B. Funkloch) fragt die App ersatzweise jede Minute nach.
  backend.startLive(() => { if (!busy) refresh(); }, () => { syncMarketDot(); if ($('gamesmodal').open && gTab === 'inbox') loadInbox(); if ($('chatmodal').open && chatTable) loadChat(); else if (!anyOpen()) render(); });
  let lastPoll = Date.now();
  setInterval(() => {
    tick();
    const due = backend.liveOk() ? 300e3 : 60e3;
    if (!busy && document.visibilityState === 'visible' && Date.now() - lastPoll >= due - 1000) { lastPoll = Date.now(); refresh(); }
  }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !busy && !anyOpen()) refresh(); });

})();
