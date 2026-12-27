// Brücke zwischen der Pinnwand-Oberfläche (übernommen von 2026) und der neuen Schnittstelle /api/c/<kürzel>/…
// Die Oberfläche ruft dieselben Funktionen wie früher auf (getBoard, writeAndList, recoverByPin, orga…); hier werden
// sie auf Personen je Con (Name + Nickname + PIN), Orga-Sitzungen und das neue Datenformat übersetzt.
'use strict';
window.createConBackend = function (slug, opts) {
  const API = '/api/c/' + encodeURIComponent(slug) + '/';
  const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* privat */ } if (k === 'cv.adminToken') dispatchEvent(new Event('cv-admin')); } };
  const KEY_PEOPLE = 'cv.' + slug + '.people', KEY_ORGA = 'cv.' + slug + '.orgaSession';
  const nameKey = s => { const n = String(s || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE').normalize('NFKD').replace(/[̀-ͯ]/g, ''); return n.replace(/[^\p{L}\p{N}]+/gu, '') || n; };
  /** Eigene Personen auf diesem Gerät: {nameKey: {token, id, name, nickname}} */
  let people = {}, gameHeat = {}, gameWishes = [];
  try { people = JSON.parse(ls.get(KEY_PEOPLE) || '{}') || {}; } catch { people = {}; }
  const savePeople = () => { ls.set(KEY_PEOPLE, JSON.stringify(people)); try { registerPersons(); } catch { /* vor dem Start */ } try { window.dispatchEvent(new CustomEvent('cv-people')); } catch { /* egal */ } };
  // Übergabe von der Anmeldeseite („Auf die Pinnwand“): dort angemeldete Personen übernehmen
  try {
    const KEY_HANDOFF = 'cv.' + slug + '.handoff', h = JSON.parse(ls.get(KEY_HANDOFF) || '[]');
    if (Array.isArray(h) && h.length) {
      for (const x of h) if (x && x.token && x.person) keep(x.token, x.person, x.person.account ? { account: true } : undefined); // mit Konto: ohne PIN
      ls.set(KEY_HANDOFF, null); ls.set(KEY_PEOPLE, JSON.stringify(people));
    }
  } catch { /* kaputte Übergabe ignorieren */ }
  const KEY_MEALS = 'cv.' + slug + '.essenWeg', mealHiddenIds = () => { try { const a = JSON.parse(ls.get(KEY_MEALS) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
  let orgaToken = ls.get(KEY_ORGA) || '';
  const adminToken = () => ls.get('cv.adminToken') || '';
  const orgaAuth = () => orgaToken || adminToken();
  let last = null; // letzte vollständige Pinnwand (neues Format)
  /** Modul bei dieser Con an? (Pinnwand-Daten; vor dem ersten Laden: an) */
  const mod = id => !(last && last.con && last.con.modules && last.con.modules[id] === false);
  /** Favoriten geändert (Stern, „Will ich spielen“, Wunsch): die Pinnwand lädt ihren Stand neu. */
  const favsChanged = () => { try { window.dispatchEvent(new CustomEvent('cv-favs')); } catch (_) { /* egal */ } };
  let chatUnreadMap = {}, chatTotalMap = {}, mealBy = {}, mealDoneLoaded = false, mealReg = []; // mealBy: Personen-ID → {polls: Set beantworteter Abfragen, slots: [Mahlzeiten]}
  let lastRev = null, seenCache = null, marketUnread = 0, dmUnread = 0, pushed = false, lastFetch = 0, seenSig = null, msgStamp = null;

  /* ---------- HTTP ---------- */
  async function req(method, path, body, o = {}) {
    const headers = { 'content-type': 'application/json' };
    const bearer = o.bearer === undefined ? orgaAuth() : o.bearer;
    if (bearer) headers.authorization = 'Bearer ' + bearer;
    else if (orgaAuth()) headers['x-cv-orga'] = orgaAuth(); // Entwurf: nur zum Hineinkommen (zählt nicht als Orga)
    if (o.person) headers['x-person'] = o.person;
    if (o.account) headers['x-account'] = o.account;
    // Geschlossene Pinnwand: Lesen nur mit Anmeldung einer Person dieses Geräts (bis zu 5 Schlüssel)
    if (method === 'GET' && !o.person) { const v = viewerTokens(); if (v) headers['x-viewer'] = v; }
    let res;
    try { res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { throw new Error('Keine Verbindung zum Server. Bitte gleich noch einmal versuchen.'); }
    const data = await window.CV.json(res, o.quiet);
    if (res.status === 410 && data.archived) {
      // Archiviert: nur der Admin darf noch hinein. Lag ein Orga-Zugang vorn, mit dem Admin-Zugang noch einmal versuchen.
      if (bearer && adminToken() && bearer !== adminToken() && !o.retried) return req(method, path, body, { ...o, bearer: adminToken(), retried: true });
      // Den Hinweis „vorbei“ nur, wenn die Pinnwand selbst nicht geladen werden darf – nicht bei Nebenanfragen ohne Anmeldung (z. B. „gesehen“)
      if (path.split('?')[0] === 'board') showArchived(data.error);
    }
    // Pinnwand nur für Angemeldete: die Oberfläche zeigt die Zugangsseite (Einloggen / Teilnehmen)
    if (res.status === 401 && data.closed && method === 'GET' && path.split('?')[0] === 'board' && opts.onClosed) { onLive = null; try { if (ws) ws.close(); } catch { /* egal */ } opts.onClosed(data.gate || {}); }
    // Con gibt es nicht (mehr) oder ist ein Entwurf: statt leerer Pinnwand nur ein Hinweis (Orga-Link: erst anmelden lassen)
    if (res.status === 404 && method === 'GET' && path === 'board' && !orgaAuth() && !/[?&]admin=/.test(location.search))
      showGone('Diese Con gibt es nicht', 'Vielleicht ist die Adresse vertippt, oder die Con wurde gelöscht. Auf der Startseite stehen alle aktuellen Cons.', '🔍');
    if (!res.ok) {
      const e = new Error(data.error || 'Fehler ' + res.status);
      e.status = res.status; e.data = data;
      if (data.relogin && o.person) forgetToken(o.person);
      if (data.samePerson) e.data = { name: data.samePerson.name, where: data.samePerson.where.map(w => ({ tag: w.day, uhrzeit: w.clock, spiel: w.game, host: w.host })), more: 0 };
      if (data.claimName) e.data = { claimName: data.claimName };
      if (data.accountName) e.data = { accountName: data.accountName };
      throw e;
    }
    return data;
  }
  const get = (p, o) => req('GET', p, undefined, o), post = (p, b, o) => req('POST', p, b || {}, o);
  /* Neu anlegen (Tisch, Platz am Tisch, Spiel, Angebot) mit Vorgangsschlüssel: Gleicher Inhalt noch einmal abgeschickt heißt derselbe Vorgang, der Server legt dann nichts doppelt an.
     Deshalb darf die App bei Überlast oder Abbruch selbst noch einmal senden. Nach Erfolg oder geändertem Inhalt gilt ein neuer Schlüssel. */
  const pending = new Map(), pause = ms => new Promise(r => setTimeout(r, ms));
  const newKey = () => { try { return crypto.randomUUID(); } catch (_) { return Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join(''); } }; // ohne https fehlt randomUUID
  async function postOnce(path, body, o) {
    const what = JSON.stringify([path, body, o && o.person]); if (!pending.has(what)) pending.set(what, newKey());
    for (let round = 0; ; round++) {
      try { const r = await post(path, { ...body, once: pending.get(what) }, { ...o, quiet: true }); pending.delete(what); return r; }
      catch (e) {
        if (e.status && e.status < 500) { pending.delete(what); throw e; } // abgelehnt (belegt, falsche Angabe …): nichts gespeichert
        if (round >= 2 || (e.data && e.data.limit) || navigator.onLine === false) throw e;
        if (opts.onRetry) opts.onRetry(!!(e.data && e.data.busy));
        await pause((1 + 2 * round) * 1000 + Math.random() * 1500); // versetzt, damit nicht alle zugleich wiederkommen
      }
    }
  }
  /** Archivierte Con (nur noch für Admins): statt der Pinnwand nur ein Hinweis – einmal, ohne Live-Verbindung. */
  let archivedShown = false;
  function showArchived() { showGone('Diese Con ist vorbei', 'Ihre Daten sind nicht mehr einsehbar. Danke fürs Mitspielen!', '🗄️'); }
  function showGone(title, text, icon) {
    if (archivedShown) return;
    archivedShown = true; onLive = null; try { if (ws) ws.close(); } catch { /* egal */ }
    try { window.dispatchEvent(new CustomEvent('cv-gone')); } catch { /* egal */ } // z. B. Offline-Daten der Pinnwand löschen
    const box = document.createElement('main');
    box.setAttribute('style', 'max-width:520px;margin:12vh auto;padding:28px 20px;text-align:center;display:grid;gap:14px;font-family:inherit');
    const big = document.createElement('div'); big.textContent = icon; big.setAttribute('style', 'font-size:48px');
    const h = document.createElement('h1'); h.textContent = title; h.setAttribute('style', 'margin:0;font-size:24px');
    const p = document.createElement('p'); p.textContent = text; p.setAttribute('style', 'margin:0;color:var(--muted,#666)');
    const a = document.createElement('a'); a.href = '/'; a.textContent = 'Zur Startseite'; a.className = 'btn btn-primary'; a.setAttribute('style', 'justify-self:center');
    box.append(big, h, p, a);
    document.body.classList.remove('pending', 'gated'); // sonst bliebe „Zugang wird geprüft …“ stehen
    document.body.replaceChildren(box);
  }
  const viewerTokens = () => Object.values(people).map(p => p.token).filter(Boolean).slice(0, 5).join(',');
  function forgetToken(token) { for (const k of Object.keys(people)) if (people[k].token === token) delete people[k]; savePeople(); }
  const myIds = () => new Set(Object.values(people).map(p => p.id));

  /* ---------- Personen ---------- */
  /** Token für einen Namen: schon auf diesem Gerät, sonst anmelden bzw. neu eintragen (Name + PIN [+ Nickname]). */
  // Vor- und Nachname zu einem Pinnwand-Namen („Anna Al.“), solange die Person noch nicht auf diesem Gerät ist
  const fullOf = {};
  function keep(token, p, extra) { people[nameKey(p.name)] = { token, id: p.id, name: p.name, nickname: p.nickname || '', firstName: p.firstName || '', lastName: p.lastName || '', hasPin: p.hasPin, ...(extra || {}) }; }
  async function tokenFor(name, pin, nickname, claim) {
    const k = nameKey(name);
    if (people[k] && !claim) return people[k].token;
    const full = fullOf[k];
    const r = await post('identify', { name, ...(full || {}), pin, nickname: nickname || undefined, claim: claim || undefined }, { bearer: '' });
    keep(r.token, r.person);
    savePeople();
    return r.token;
  }
  /** Eigene Person zu ihrer Anmeldung – der Server darf sie anders nennen als eingetippt („Anna Al.“ statt „Anna Alb.“). */
  const byToken = tok => Object.values(people).find(p => p.token === tok);
  /** Welche eigene Person sitzt an diesem Tisch (oder steht auf der Warteliste)? */
  function seatedToken(tableId, kind) {
    const t = last && last.tables.find(x => x.id === tableId), ids = myIds();
    if (!t) return null;
    const list = kind === 'wait' ? t.waitlist : kind === 'player' ? t.players : t.players.concat(t.waitlist);
    const s = list.find(p => ids.has(p.personId));
    return s ? Object.values(people).find(p => p.id === s.personId).token : null;
  }
  function hostToken(tableId) {
    const t = last && last.tables.find(x => x.id === tableId);
    const p = t && t.host && Object.values(people).find(x => x.id === t.host.id);
    return p ? p.token : undefined;
  }
  async function syncMe() {
    const list = Object.values(people);
    if (!list.length) return;
    const r = await post('me', { tokens: list.map(p => p.token) }, { bearer: '' });
    const ok = new Set(r.people.map(x => x.index));
    people = {};
    list.forEach((p, i) => { if (ok.has(i)) { const fresh = r.people.find(x => x.index === i).person; people[nameKey(fresh.name)] = { ...p, name: fresh.name, nickname: fresh.nickname, id: fresh.id, firstName: fresh.firstName || '', lastName: fresh.lastName || '', hasPin: fresh.hasPin }; } });
    savePeople();
  }
  let meSynced = 0;

  /* ---------- Umwandlung ins Format der Oberfläche ---------- */
  const STATUS = { open: 'offen', closed: 'geschlossen' };
  const isArchived = t => t.endMs + 3600e3 <= Date.now();
  function oldTable(t, orga) {
    const ids = myIds(), own = !!(t.host && ids.has(t.host.id)), manage = orga || own;
    const nameOf = new Map(t.players.concat(t.waitlist).map(p => [p.personId, p]));
    let gruppen = null, ohneGruppe = [];
    if (t.groups) {
      const inG = new Set();
      gruppen = t.groups.map(g => g.filter(pid => nameOf.has(pid)).map(pid => { inG.add(pid); const p = nameOf.get(pid); return { name: p.name, nick: p.nickname, me: ids.has(pid) }; }));
      ohneGruppe = t.players.filter(p => !inG.has(p.personId)).map(p => p.name);
    }
    const person = p => ({ id: manage ? p.id : null, personId: p.personId, name: p.name, nick: p.nickname, kommentar: p.comment, me: ids.has(p.personId), manuell: p.manual, vomErsteller: p.viaHost });
    return {
      id: t.id, tag: t.day, spiel: t.game, raum: t.room, tisch: t.spot || '', extra: t.extra || '', extra2: t.extra2 || '', extra3: t.extra3 || '', level: t.level || '', erklaert: !!t.explains || !!t.explainer, erklaertSelbst: !!t.explains, erklaererNoetig: !!t.wantsExplainer, erklaererFehlt: !!t.needsExplainer,
      erklaerer: t.explainer ? { personId: t.explainer.id, name: t.explainer.name, nick: t.explainer.nickname, me: ids.has(t.explainer.id) } : null, uhrzeit: t.clock, startMs: t.startMs, dauerMin: t.durationMin, endMs: t.endMs, dauer: !!t.multiDay, bisTag: t.untilDay || '', bisUhrzeit: t.untilClock || '',
      maxSpieler: t.maxPlayers, ersteller: t.host ? t.host.name : '', erstellerNick: t.host ? t.host.nickname : '', hostId: t.host ? t.host.id : null, hostManual: !t.host || !!t.host.manual, mitleitung: t.coLead,
      beschreibung: t.description, status: STATUS[t.status] || t.status, anzahl: t.players.length,
      teilnehmer: t.players.map(person), warteliste: t.waitlist.map(person), owner: manage, own,
      gruppen, gruppenAktuell: t.groupsCurrent, ohneGruppe,
      aktivitaeten: (t.activity || []).map(a => ({ atMs: a.atMs, action: a.action, name: a.person, actor: a.actor })),
    };
  }
  let turboUntil = 0;
  // Restdauer statt Server-Uhrzeit: bei abweichender Geräteuhr ebenfalls befristet.
  const applyTurbo = b => { turboUntil = b.turboMs > 0 ? Date.now() + Math.min(b.turboMs, 14 * 86400000) : 0; };
  const turbo = () => turboUntil > Date.now();
  async function loadBoard(force) {
    if (Date.now() - meSynced > 1800e3) { meSynced = Date.now(); try { await syncMe(); } catch { /* später */ } }
    // Die Live-Verbindung hat die Pinnwand schon mitgeschickt → kein Abruf nötig.
    if (!force && pushed && last) { pushed = false; return last; }
    // Mehrere Abrufe kurz hintereinander (Start, Wiederverbinden, Sichtbarwerden) zu einem zusammenfassen.
    if (!force && last && Date.now() - lastFetch < (turbo() ? 300 : 1500)) return last;
    if (!force && inflight) return inflight; // gleichzeitige Abrufe teilen sich einen
    lastFetch = Date.now();
    const p = (async () => {
      const r = await get('board' + (!force && lastRev != null ? '?rev=' + lastRev : ''));
      applyTurbo(r);
      if (!r.unchanged && (lastRev == null || r.rev >= lastRev)) { last = r; lastRev = r.rev; }
      connectLive();
      return last;
    })();
    if (!force) inflight = p;
    try { return await p; } catch (e) { lastFetch = 0; throw e; } finally { if (inflight === p) inflight = null; } // gescheitert: Der nächste Versuch fragt wirklich nach, statt den alten Stand als neu auszugeben
  }
  let inflight = null;
  let orgaOk = false;
  const tablesOf = b => b.tables.filter(t => !isArchived(t)).map(t => oldTable(t, orgaOk));
  /** Erst speichern, dann den neuen Stand laden. Scheitert nur das Laden, ist trotzdem gespeichert: kein Fehler, die Pinnwand lädt selbst nach. */
  async function writeThen(fn) { const result = await fn(); let b; try { b = await loadBoard(true); } catch (_) { return { result, mittag: null }; } return { result, tables: tablesOf(b), mittag: null }; }
  const DAY_WD = window.CV?.lang === 'en' ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] : ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

  /* ---------- Schreibende Aktionen (wie writeAndList früher) ---------- */
  const W = {
    async joinTable(id, name, kommentar, _auth, pin, nickname) { const tok = await tokenFor(name, pin, nickname); return postOnce('tables/' + id + '/join', { comment: kommentar }, { person: tok }); },
    async joinWaitlist(id, name, kommentar, _auth, pin, nickname) { const tok = await tokenFor(name, pin, nickname); const r = await postOnce('tables/' + id + '/wait', { comment: kommentar }, { person: tok }); return { ok: true, platz: r.position }; },
    async explainRules(id, name, _k, _auth, pin, nickname) { const tok = await tokenFor(name, pin, nickname); return post('tables/' + id + '/explain', { on: true }, { person: tok }); },
    stopExplaining(id, personId) { const mine = Object.values(people).find(p => p.id === personId); return post('tables/' + id + '/explain', { on: false }, { person: mine ? mine.token : hostToken(id) }); },
    leaveTable(id, name) { const named = typeof name === 'string' && people[nameKey(name)]; const tok = named ? named.token : seatedToken(id, 'player'); if (!tok) throw new Error('Keine eigene Anmeldung gefunden.'); return post('tables/' + id + '/leave', {}, { person: tok }); },
    leaveWaitlist(id) { const tok = seatedToken(id, 'wait'); if (!tok) throw new Error('Du stehst hier nicht auf der Warteliste.'); return post('tables/' + id + '/unwait', {}, { person: tok }); },
    updateMyComment(id, kommentar) { const tok = seatedToken(id); if (!tok) throw new Error('Du bist bei dieser Partie nicht angemeldet.'); return post('tables/' + id + '/comment', { comment: kommentar }, { person: tok }); },
    async createTable(d) {
      const tok = await tokenFor(d.ersteller, d.pin, d.nickname);
      return postOnce('tables', { day: d.tag, clock: d.uhrzeit, durationMin: d.dauerMin, multiDay: !!d.dauer, untilDay: d.bisTag || undefined, untilClock: d.bisUhrzeit || undefined, game: d.spiel, room: d.raum, spot: d.tisch, extra: d.extra, extra2: d.extra2, extra3: d.extra3, level: d.level, explains: d.erklaert, needExplainer: d.erklaererNoetig, maxPlayers: d.maxSpieler,
        description: d.beschreibung, coLead: d.mitleitung, hostPlays: !!d.mitspielen, comment: d.kommentar, copyFrom: d.copyFrom || undefined }, { person: tok });
    },
    editTable(id, d) { return post('tables/' + id + '/edit', { day: d.tag, clock: d.uhrzeit, durationMin: d.dauerMin, multiDay: !!d.dauer, untilDay: d.bisTag || undefined, untilClock: d.bisUhrzeit || undefined, game: d.spiel, room: d.raum, spot: d.tisch, extra: d.extra, extra2: d.extra2, extra3: d.extra3, level: d.level, explains: d.erklaert, needExplainer: d.erklaererNoetig, maxPlayers: d.maxSpieler, description: d.beschreibung, coLead: d.mitleitung }, { person: hostToken(id) }); },
    setTableStatus(id, action) { return post('tables/' + id + '/status', { status: { offen: 'open', geschlossen: 'closed', geloescht: 'deleted' }[action] || action }, { person: hostToken(id) }); },
    addParticipant(id, name, kommentar, _auth, same) { const full = !same && fullOf[nameKey(name)]; return post('tables/' + id + '/add', { ...(full || { name }), comment: kommentar, same: same === true }, { person: hostToken(id) }); },
    removeParticipant(id, seatId) { return post('tables/' + id + '/remove', { seatId }, { person: hostToken(id) }); },
    drawGroups(id) { return post('tables/' + id + '/groups', {}, { person: hostToken(id) }); },
  };


  /* ---------- Live-Verbindung: Server meldet jede Änderung sofort ---------- */
  let ws = null, wsOk = false, wsHellos = 0, backoff = 1000, onLive = null, onInbox = null, pingTimer = null;
  /** Live-Verbindung anmelden: Zugang (geschlossene Pinnwand) und Nachrichten-Hinweise. Die Schlüssel gehen über die Verbindung, nie in die Adresse. */
  function registerPersons() { try { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ auth: { persons: Object.values(people).map(p => p.token).filter(Boolean).slice(0, 10), orga: orgaAuth() || undefined } })); } catch { /* egal */ } }
  async function checkInbox() { try { await api.inbox(); await api.dmInbox(); await api.chatUnread(); onInbox(); } catch { /* egal */ } }
  function connectLive() {
    if (!onLive || (ws && ws.readyState <= 1) || document.visibilityState === 'hidden') return;
    if (!last || !last.con) return; // erst die Pinnwand laden (loadBoard verbindet danach): Bei einem Entwurf oder ohne Zugang gibt es keine Live-Verbindung
    if (last.con.status !== 'active') return; // archiviert: nichts ändert sich mehr; Entwurf: die Orga fragt öfter nach (pollMs)
    try { ws = new WebSocket(location.origin.replace(/^http/, 'ws') + API + 'live'); } catch { return; }
    ws.onopen = () => { wsOk = true; backoff = 1000; registerPersons(); clearInterval(pingTimer); pingTimer = setInterval(() => { try { ws && ws.readyState === 1 && ws.send('ping'); } catch { /* egal */ } }, 240e3); };
    ws.onmessage = e => {
      if (e.data === 'pong') return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.hello) { const again = wsHellos++ > 0; if (again || m.rev > lastRev) onLive(); if (again && onInbox) checkInbox(); return; } // nachsehen, was seit dem Abruf oder ohne Verbindung verpasst wurde
      if (m.inbox) { if (onInbox) checkInbox(); return; }
      if (m.board && typeof m.rev === 'number' && (lastRev == null || m.rev >= lastRev)) { applyTurbo(m.board); last = m.board; lastRev = m.rev; pushed = true; onLive(); return; }
      if (typeof m.rev === 'number' && m.rev !== lastRev) onLive();
    };
    ws.onclose = e => {
      wsOk = false; ws = null; clearInterval(pingTimer);
      if (e && e.code === 4001) onLive(); // Zugang wird neu geprüft (z. B. Anmeldung storniert): Pinnwand neu laden – ohne Zugang kommt die Zugangsseite
      if (e && e.code === 4003) backoff = 60e3; // noch kein Zugang zur geschlossenen Pinnwand
      setTimeout(connectLive, backoff); backoff = Math.min(backoff * 2, 60e3);
    };
    ws.onerror = () => { /* onclose folgt */ };
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') connectLive(); });

  const api = {
    startLive(cb, inboxCb) { onLive = cb; onInbox = inboxCb || null; connectLive(); },
    liveOk: () => wsOk,
    pollMs: () => last && last.con && last.con.status === 'draft' ? 15000 : wsOk ? (turbo() ? 60000 : 300000) : (turbo() ? 10000 : 60000),
    /* Lesen */
    getAppUrl: async () => location.origin + '/c/' + slug,
    async getEventInfo() {
      const b = await loadBoard(false), c = b.con;
      return {
        fromMs: c.fromMs, toMs: c.toMs, overMs: c.overMs, now: Date.now(), url: location.origin + '/c/' + slug,
        rooms: b.rooms, spots: b.spots || [], days: c.days.map(d => ({ key: d.date, date: d.date, wd: DAY_WD[d.wd] })),
        timeZone: c.timeZone, startMs: c.startMs, endMs: c.endMs, tablesFromMs: c.tablesFromMs, nurCon: c.signupOnlyDuring, boardClosed: !!c.boardClosed,
        look: { name: c.name, untertitel: c.subtitle, logoUrl: c.logoUrl, faviconUrl: c.faviconUrl, theme: c.theme, felder: c.modules && c.modules.raeume === false ? { ...c.tableFields, room: false, spot: false, roomPlan: false } : c.tableFields, quick: c.quickPicks } /* Modul „Räume & Tische“ aus: ohne Raum, Tisch und Raumübersicht */, infos: b.infos, status: c.status,
      };
    },
    async getBoard() {
      const b = await loadBoard(false);
      // „gelesen bis“ nur nachfragen, wenn sich etwas geändert hat (spart einen Aufruf je Abfrage)
      // „Gelesen bis“ nur, wenn sich die Mitteilungen geändert haben; Postfach nur, wenn es neue Nachrichten gibt.
      const sig = (b.infos.meldungen || []).map(m => m.id).join(',');
      if (b.con.status === 'active' && (seenCache == null || sig !== seenSig)) { // Entwurf und Archiv: dort antwortet der Server darauf nicht
        seenSig = sig; try { seenCache = (await post('seen', { device: opts.device() }, { bearer: '' })).seenAt; } catch { /* egal */ } }
      // Postfach einmal beim Start; danach meldet die Live-Verbindung neue Nachrichten nur dem Empfänger.
      if (Object.keys(people).length && msgStamp == null) { msgStamp = 1; try { await api.inbox(); await api.dmInbox(); await api.chatUnread(); await api.loadMealDone(); } catch { /* egal */ } }
      return { tables: tablesOf(b), infos: b.infos, seenAt: seenCache || 0, mittag: null };
    },
    async listArchive() { const b = last || await loadBoard(true); return b.tables.filter(isArchived).sort((a, b) => b.startMs - a.startMs).map(t => ({ ...oldTable(t, false), owner: false, archiv: true, aktivitaeten: [] })); },
    async getStats() {
      const s = await get('stats'), ids = myIds();
      return { ...s, people: s.people.map(p => ({ name: p.name, me: ids.has(p.id) })) };
    },
    async markSeen(atMs) { const r = await post('seen', { device: opts.device(), atMs }, { bearer: '' }); seenCache = r.seenAt; return r; },
    async writeAndList(fn, args) {
      if (!W[fn]) throw new Error('Unbekannte Aktion.');
      return writeThen(() => W[fn](...args));
    },

    /* Personen / PIN */
    async recoverByPin(name, pin) { const p = byToken(await tokenFor(name, pin, undefined, false)); return { token: opts.device(), name: p.name }; },
    async claimManualEntries(name, pin) {
      const p = byToken(await tokenFor(name, pin, undefined, true)), b = await loadBoard(true);
      const count = b.tables.reduce((n, t) => n + t.players.concat(t.waitlist).filter(s => s.personId === p.id).length, 0);
      return { ok: true, name: p.name, count };
    },
    async changePin(name, pin) { const p = people[nameKey(name)]; if (!p) throw new Error('Diese PIN kannst du nur auf deinem eigenen Gerät ändern.'); await post('me/pin', { pin }, { person: p.token }); p.hasPin = true; savePeople(); return { ok: true, name: p.name }; },
    async myPinNames(names) { return names.filter(n => { const p = people[nameKey(n)]; return p && p.hasPin !== false; }); },
    /** Meldet sich diese Person mit PIN an? Mit Konto (Benutzername + Passwort) nicht, der Demo-Admin auch nicht. */
    usesPin: n => { const p = people[nameKey(n)]; return !!p && !p.account && !p.demo; },
    pinNameForToken: async () => null,
    knowsName: n => !!people[nameKey(n)],
    /** Namensregel dieser Con: 'voll' (Vor- + Nachname → „Anna Al.“), 'nick' (nur Nicknamen) oder 'frei' (früher). */
    nameMode: () => (last && last.con && last.con.nameMode) || 'voll',
    /** Pinnwand-Name zu Vor- und Nachnamen (vorhandene Person oder nächster freier) – merkt sich beide fürs Anmelden. */
    async resolveName(firstName, lastName) {
      const mine = Object.values(people).find(p => p.firstName && nameKey(p.firstName) === nameKey(firstName) && nameKey(p.lastName) === nameKey(lastName));
      if (mine) return mine.name;
      // Mit der eigenen Anmeldung: Auf einer geschlossenen Pinnwand sieht der Server sonst nicht nach, wer schon dabei ist
      const me = Object.values(people)[0], r = await post('name', { firstName, lastName }, me ? { person: me.token } : {});
      fullOf[nameKey(r.name)] = { firstName, lastName };
      return r.name;
    },
    async ensurePerson(name, pin, nickname) { return byToken(await tokenFor(name, pin, nickname)); },
    /** Personen dieser Con (zum Auswählen beim Mitspieler-Eintragen). */
    async peopleList() { const p = Object.values(people)[0]; return get('people', p ? { person: p.token } : {}); },
    /** Eigene Personen auf diesem Gerät – die mit Konto zuerst (sie ist „man selbst“). */
    myPeople: () => Object.values(people).sort((a, b) => (b.account ? 1 : 0) - (a.account ? 1 : 0)),

    /* ---------- Konto (Benutzername + Passwort): gilt für alle Cons dieses Geräts ---------- */
    account: () => { try { return JSON.parse(ls.get('cv.account') || 'null'); } catch { return null; } },
    /** Antwort von Login/Einrichten übernehmen: Konto-Anmeldung merken, Person dieser Con eintragen. */
    takeAccount(r) {
      if (r.account) ls.set('cv.account', JSON.stringify({ token: r.account.token, username: r.account.username, pending: !!r.account.pending }));
      const p = r.person;
      if (p && p.token) { keep(p.token, p.person, { account: true }); savePeople(); }
      return r;
    },
    async accountLogin(username, password, code) { return this.takeAccount(await post('konto/login', { username, password, code: code || undefined }, { bearer: '' })); },
    async accountSetupCheck(token) { return post('konto/einrichten/pruefen', { token }, { bearer: '' }); },
    /** Link aus der Mail: ohne Passwort anmelden (accountSetupCheck meldet mit direct, ob er das darf). */
    async accountLink(token) { return this.takeAccount(await post('konto/link', { token }, { bearer: '', person: Object.values(people).filter(p => p.account && p.token).map(p => p.token).join(',') })); },
    async accountSetup(token, password, username) {
      const r = await post('konto/einrichten', { token, password, username }, { bearer: '' });
      // Mit Zwei-Faktor meldet der Link nicht an: eine alte Anmeldung dieses Kontos auf dem Gerät gilt nicht mehr
      if (r.need2fa && this.account() && this.account().username.toLowerCase() === String(r.username).toLowerCase()) this.clearAccountLocal();
      return this.takeAccount(r);
    },
    /** Abgelaufener Link: einen neuen an die hinterlegte Adresse schicken lassen. */
    async accountLinkAgain(token) { return post('konto/link/neu', { token }, { bearer: '' }); },
    async accountForgot(username) { return post('konto/vergessen', { username }, { bearer: '' }); },
    /** Gerät ist mit Konto angemeldet, aber für diese Con fehlt die Person: still dazuholen. Liefert notHere-Text oder null. */
    async accountSync() {
      const a = this.account();
      if (!a || a.pending || Object.values(people).some(p => p.account)) return null;
      try { const r = await post('konto/sitzung', {}, { bearer: '', account: a.token }); this.takeAccount({ person: r.person }); return r.notHere || null; }
      catch (e) { if (e.status === 401) ls.set('cv.account', null); return null; }
    },
    /** Eigenes Konto verwalten (/api/konto/…) */
    async accountApi(path, body) {
      // x-person: die Anmeldungen dieses Geräts (auch anderer Cons) bleiben, wenn Passwort oder Zwei-Faktor alle anderen beenden
      const all = [people];
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^cv\..+\.people$/.test(k) && k !== KEY_PEOPLE) all.push(JSON.parse(localStorage.getItem(k) || '{}')); } } catch { /* dann nur diese Con */ }
      const own = all.flatMap(m => Object.values(m || {})).filter(p => p && p.account && p.token).map(p => p.token).slice(0, 30).join(',');
      const a = this.account(), res = await fetch('/api/konto' + (path ? '/' + path : ''), { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', 'x-account': a ? a.token : '', 'x-person': own }, body: body === undefined ? undefined : JSON.stringify(body) });
      const d = await window.CV.json(res);
      if (!res.ok) { if (res.status === 401) ls.set('cv.account', null); throw new Error(d.error || 'Fehler ' + res.status); }
      return d;
    },
    async accountLogout() {
      const a = this.account();
      if (a) { try { await this.accountApi('abmelden', {}); } catch { /* egal */ } }
      ls.set('cv.account', null);
      for (const k of Object.keys(people)) if (people[k].account) { try { await post('me/logout', {}, { person: people[k].token, bearer: '' }); } catch { /* egal */ } delete people[k]; }
      savePeople();
    },
    clearAccountLocal() { ls.set('cv.account', null); for (const k of Object.keys(people)) if (people[k].account) delete people[k]; savePeople(); },
    async setNickname(name, nickname) { const p = people[nameKey(name)]; if (!p) throw new Error('Unbekannte Person.'); const r = await post('me/update', { nickname }, { person: p.token }); p.nickname = r.person.nickname; savePeople(); return r; },
    async logoutPerson(name) { const p = people[nameKey(name)]; if (!p) return; try { await post('me/logout', {}, { person: p.token }); } catch { /* egal */ } delete people[nameKey(name)]; savePeople(); },

    /* Orga-Zugang */
    async checkAdmin(key) {
      if (key === 'admin') { orgaOk = !!adminToken(); return orgaOk; }
      if (!key) { orgaOk = false; return false; }
      try { orgaToken = (await post('orga/login', { key }, { bearer: '' })).token; ls.set(KEY_ORGA, orgaToken); orgaOk = true; return true; }
      catch { orgaToken = ''; ls.set(KEY_ORGA, null); orgaOk = false; return false; }
    },
    orgaExit() { orgaToken = ''; ls.set(KEY_ORGA, null); orgaOk = false; },
    isAdminSession: () => !!adminToken(),
    /** Admin der Instanz direkt auf der Pinnwand anmelden (gleiches Passwort wie auf der Startseite). */
    async adminLogin(password, code, username) {
      const res = await fetch('/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: username || undefined, password, code: code || undefined }) });
      const d = await window.CV.json(res);
      if (!res.ok) throw new Error(d.error || 'Anmeldung fehlgeschlagen.');
      if (d.need2fa) return 'need2fa'; // Zwei-Faktor: Code aus der Authenticator-App fehlt noch
      ls.set('cv.adminToken', d.token); ls.set('cv.adminUser', d.username || null); orgaOk = true; return d.recovered ? 'recovered' : true;
    },
    async adminLogout() {
      const t = adminToken();
      if (t) { try { await fetch('/api/admin/logout', { method: 'POST', headers: { authorization: 'Bearer ' + t } }); } catch { /* egal */ } }
      ls.set('cv.adminToken', null); orgaOk = !!orgaToken;
    },
    // Con, Räume, Personen, Infos, Orga-Links, Admin-Passwort: auf der Verwaltungsseite (verwaltung-pinnwand.js)

    /* Mitgebrachte Spiele */
    /** Wirksame Module der Con (aus den Pinnwand-Daten); vor dem ersten Laden gilt alles als an. */
    modules: () => (last && last.con && last.con.modules) || null,
    async listGames() { if (!mod('spiele')) { gameHeat = {}; gameWishes = []; return []; } const d = await get('games'); gameHeat = d.interest || {}; gameWishes = (d.wishes || []).map(w => ({ ...w, mine: myIds().has(w.personId) })); return d.games.map(g => ({ ...g, mine: myIds().has(g.personId) })); },
    /** Wunschspiele (noch von niemandem mitgebracht) – Stand vom letzten listGames(). */
    gameWishes: () => gameWishes,
    async addWish(personId, title) { const p = Object.values(people).find(x => x.id === personId); if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return post('games/wish', { title }, { person: p.token }).then(r => { favsChanged(); return r; }); },
    async deleteWish(title, personId) { const p = Object.values(people).find(x => x.id === personId); return post('games/wish/delete', { title }, { person: p ? p.token : undefined }).then(r => { favsChanged(); return r; }); },
    /** Interesse je Spieltitel (Schlüssel wie gameKey) – Stand vom letzten listGames(). */
    gameHeat: () => gameHeat,
    /** Darf eine meiner Personen Interesse zeigen? Erste berechtigte gewinnt (sonst der Grund der ersten). */
    async myGameInterest() {
      const mine = Object.values(people);
      if (!mine.length) return { allowed: false, why: 'Zum Interesse-Zeigen bitte zuerst mit Name und PIN auf der Pinnwand anmelden.', keys: new Set() };
      let first = null;
      for (const p of mine) {
        try {
          const r = await get('games/interest', { person: p.token });
          const x = { allowed: r.allowed, why: r.why, keys: new Set(r.keys), personId: p.id, name: p.name };
          if (x.allowed) return x;
          first = first || x;
        } catch { /* Sitzung abgelaufen: nächste Person */ }
      }
      return first || { allowed: false, why: 'Bitte neu mit Name und PIN anmelden.', keys: new Set() };
    },
    async setGameInterest(personId, title, on) {
      const p = Object.values(people).find(x => x.id === personId);
      if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.');
      const r = await post('games/interest', { title, on }, { person: p.token }); favsChanged(); return r;
    },
    /** Stern am Spielnamen (Tischkarte): „Will ich spielen“ bzw. neues Wunschspiel. */
    async setFavorite(personId, title, on) {
      const p = Object.values(people).find(x => x.id === personId);
      if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.');
      const r = await post('games/favorit', { title, on }, { person: p.token }); favsChanged(); return r;
    },
    /** Benachrichtigungen je Person (Favoriten, Erinnerung) – gelesen von der ersten, gespeichert für alle Personen auf dem Gerät. */
    async notifyPrefs() { const p = Object.values(people)[0]; if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return get('push/einstellungen', { person: p.token }); },
    /** Spielpartner: aktive „Ich suche eine Runde“-Einträge (aus der letzten Pinnwand). */
    seekers() { return ((last && last.seekers) || []).filter(s => s.untilMs > Date.now()); },
    async saveSeek(personId, data) {
      const p = Object.values(people).find(x => x.id === personId); if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.');
      const r = await post('runde', data, { person: p.token, bearer: '' }); await loadBoard(true); return r;
    },
    async endSeek(personId, id) {
      const p = Object.values(people).find(x => x.id === personId); if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.');
      const r = await post('runde/ende', id ? { id } : {}, { person: p.token, bearer: '' }); await loadBoard(true); return r;
    },
    /** Einladen: als Gastgeber (eigener Tisch) oder als Orga. */
    async inviteSeekers(tableId, hostId, personIds) {
      const p = Object.values(people).find(x => x.id === hostId);
      return post('runde/einladen', { tableId, personIds }, p ? { person: p.token } : {});
    },
    /** Wer zu diesem Tisch schon eingeladen ist (Personen-IDs). */
    async invitedTo(tableId, hostId) {
      const p = Object.values(people).find(x => x.id === hostId);
      return (await get('runde/einladungen?tisch=' + encodeURIComponent(tableId), p ? { person: p.token } : {})).personIds;
    },
    async setNotifyPrefs(prefs) {
      let ok = null, err = null;
      for (const p of Object.values(people)) { try { ok = await post('push/einstellungen', prefs, { person: p.token, bearer: '' }); } catch (e) { err = err || e; } }
      if (!ok) throw err || new Error('Bitte zuerst mit Name und PIN anmelden.');
      return ok;
    },
    async addGame(name, title, lendable, note) { const p = people[nameKey(name)]; if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return postOnce('games', { title, lendable, note }, { person: p.token }); },
    async updateGame(id, personId, title, lendable, note) { const p = Object.values(people).find(x => x.id === personId); return post('games/' + id + '/update', { title, lendable, note }, { person: p ? p.token : undefined }); },
    async deleteGame(id, personId) { const p = Object.values(people).find(x => x.id === personId); return post('games/' + id + '/delete', {}, { person: p ? p.token : undefined }); },
    /* Flohmarkt */
    async listMarket() { return get('market'); },
    async addItem(name, x) { const p = people[nameKey(name)]; if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return postOnce('market', x, { person: p.token }); },
    async updateItem(id, sellerId, x) { const p = Object.values(people).find(q => q.id === sellerId); return post('market/' + id + '/update', x, { person: p ? p.token : undefined }); },
    async deleteItem(id, sellerId) { const p = Object.values(people).find(q => q.id === sellerId); return post('market/' + id + '/delete', {}, { person: p ? p.token : undefined }); },
    async sendMarketMessage(id, personId, text, buyerId) { const p = Object.values(people).find(q => q.id === personId); if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return post('market/' + id + '/message', { text, buyerId }, { person: p.token, bearer: '' }); },
    /** Gespräche aller eigenen Personen (je Gespräch: als wer). */
    async inbox() {
      const out = [];
      if (!mod('flohmarkt')) { marketUnread = 0; return out; }
      for (const p of Object.values(people)) {
        try { const r = await get('market/inbox', { person: p.token, bearer: '' }); r.threads.forEach(t => out.push({ ...t, me: { id: p.id, name: p.name, nickname: p.nickname } })); } catch { /* Person ungültig */ }
      }
      marketUnread = out.reduce((n, t) => n + t.unread, 0);
      return out.sort((a, b) => b.lastMs - a.lastMs);
    },
    async markRead(personId, itemId, buyerId) { const p = Object.values(people).find(q => q.id === personId); if (p) await post('market/read', { itemId, buyerId }, { person: p.token, bearer: '' }); },
    marketUnread: () => marketUnread + dmUnread,
    /* Essensabfragen */
    mealPolls: () => (last && last.meals) || [],
    /** Auf diesem Gerät weggeklickt („Nein, danke“ ohne Anmeldung oder bevor die Abfrage öffnet) */
    mealHidden: id => mealHiddenIds().includes(id),
    hideMeal(id) { ls.set(KEY_MEALS, JSON.stringify([...new Set([...mealHiddenIds(), id])].slice(-50))); },
    /** Hat eine Person dieses Geräts die Abfrage schon beantwortet? (einmal beim Start abgefragt) */
    mealAnswered: id => Object.values(people).some(p => mealBy[p.id] && mealBy[p.id].polls.has(id)),
    /** Antworten je Person dieses Geräts: [{id, name, answered, slots}] (slots: nur Mahlzeiten dieser Abfrage) */
    mealAnswers(id) {
      const own = new Set((((last && last.meals) || []).find(p => p.id === id) || { slots: [] }).slots.map(s => s.id));
      return this.myPeople().map(p => { const m = mealBy[p.id]; return { id: p.id, name: p.name, answered: !!m && m.polls.has(id), slots: m ? m.slots.filter(s => own.has(s)) : [] }; });
    },
    markMealAnswered(id, personId, slots) {
      const own = new Set((((last && last.meals) || []).find(p => p.id === id) || { slots: [] }).slots.map(s => s.id)), m = mealBy[personId] || (mealBy[personId] = { polls: new Set(), slots: [] });
      m.polls.add(id); m.slots = m.slots.filter(s => !own.has(s)).concat(slots);
    },
    async loadMealDone() {
      const by = {}, reg = [];
      if (!mod('essen')) { mealBy = by; mealReg = reg; mealDoneLoaded = true; return; }
      for (const p of Object.values(people)) {
        try {
          const r = await get('meals/mine', { person: p.token, bearer: '' }); by[p.id] = { polls: new Set(r.entries.map(e => e.poll_id)), slots: r.slots || [] };
          if (r.registration) reg.push({ name: p.name, ...r.registration }); // Essen laut Anmeldung (nur für verknüpfte Personen)
        } catch { /* egal */ }
      }
      mealBy = by; mealReg = reg; mealDoneLoaded = true;
    },
    mealDoneLoaded: () => mealDoneLoaded,
    /** Essen laut Anmeldung für die Personen dieses Geräts: [{name, stay, days, meals, diet}] */
    mealRegistrations: () => mealReg,
    /* Mein Plan und Kalender-Abo (je Person dieses Geräts) */
    async myPlan(personId) { const p = Object.values(people).find(q => q.id === personId); if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return get('plan', { person: p.token, bearer: '' }); },
    async calendarStatus(personId) { const p = Object.values(people).find(q => q.id === personId); if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return get('plan/kalender', { person: p.token, bearer: '' }); },
    async calendarKey(personId) { const p = Object.values(people).find(q => q.id === personId); if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return post('plan/kalender', {}, { person: p.token, bearer: '' }); },
    async calendarOff(personId) { const p = Object.values(people).find(q => q.id === personId); if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return post('plan/kalender/aus', {}, { person: p.token, bearer: '' }); },
    async myMeals(personId) { const p = Object.values(people).find(q => q.id === personId); if (!p) return { entries: [], slots: [] }; return get('meals/mine', { person: p.token, bearer: '' }); },
    async answerMeal(pollId, personId, x) { const p = Object.values(people).find(q => q.id === personId); if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return post('meals/' + pollId + '/answer', x, { person: p.token }); },
    /* E-Mail / PIN vergessen */
    async setEmail(name, email) { const p = people[nameKey(name)]; if (!p) throw new Error('Unbekannte Person.'); return post('me/email', { email }, { person: p.token, bearer: '' }); },
    async requestReset(name) { return post('pin-reset/request', { name }, { bearer: '' }); },
    async confirmReset(token, pin) {
      const r = await post('pin-reset/confirm', { token, pin }, { bearer: '' });
      keep(r.token, r.person); savePeople();
      return r.person;
    },
    /* Push */
    async pushKey() { const r = await fetch('/api/push/key'); return (await r.json()).publicKey; },
    async pushSubscribe(sub) { let ok = 0; for (const p of Object.values(people)) { try { await post('push/subscribe', sub, { person: p.token, bearer: '' }); ok++; } catch { /* egal */ } } return ok; },
    /** Probe-Benachrichtigung an dieses Gerät; meldet, ob der Server das Gerät kennt und was der Push-Dienst antwortet. */
    async pushTest(endpoint) { const p = Object.values(people)[0]; if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return post('push/test', { endpoint }, { person: p.token, bearer: '' }); },
    async pushUnsubscribe(endpoint) { for (const p of Object.values(people)) { try { await post('push/unsubscribe', { endpoint }, { person: p.token, bearer: '' }); } catch { /* egal */ } } },
    /* Tisch-Chat */
    async chatGet(tableId) { const tok = seatedToken(tableId, 'player') || hostToken(tableId); if (!tok) throw new Error('Den Tisch-Chat sehen nur der Ersteller und die Mitspieler.'); const r = await get('tables/' + tableId + '/chat', { person: tok, bearer: '' }); delete chatUnreadMap[tableId]; return r; },
    async chatSend(tableId, text) { const tok = seatedToken(tableId, 'player') || hostToken(tableId); if (!tok) throw new Error('Nur für Ersteller und Mitspieler.'); return post('tables/' + tableId + '/chat', { text }, { person: tok, bearer: '' }); },
    async chatUnread() {
      const map = {}, total = {};
      if (!mod('chat')) { chatUnreadMap = map; chatTotalMap = total; return map; }
      for (const p of Object.values(people)) {
        try { const r = await get('chat/unread', { person: p.token, bearer: '' }); for (const [k, v] of Object.entries(r.unread)) map[k] = (map[k] || 0) + v; for (const [k, v] of Object.entries(r.total)) total[k] = Math.max(total[k] || 0, v); } catch { /* egal */ }
      }
      chatUnreadMap = map; chatTotalMap = total; return map;
    },
    chatUnreadOf: id => chatUnreadMap[id] || 0,
    chatTotalOf: id => chatTotalMap[id] || 0,
    /* Direktnachrichten */
    /** Anmeldung für eine Meldung: private Nachrichten mit dem Schlüssel der Person, sonst wie beim Lesen. */
    reportHeaders(personId) { const p = Object.values(people).find(q => q.id === personId), h = {}, v = viewerTokens(); if (p) h['x-person'] = p.token; if (v) h['x-viewer'] = v; if (orgaAuth()) h.authorization = 'Bearer ' + orgaAuth(); return h; },
    chatPerson(tableId) { const tok = seatedToken(tableId, 'player') || hostToken(tableId); return (Object.values(people).find(p => p.token === tok) || {}).id; },
    async sendDm(personId, toId, text, topic) { const p = Object.values(people).find(q => q.id === personId); if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return post('dm', { toId, text, topic }, { person: p.token, bearer: '' }); },
    async dmInbox() {
      const out = [];
      for (const p of Object.values(people)) {
        try { const r = await get('dm/inbox', { person: p.token, bearer: '' }); r.conversations.forEach(c => out.push({ ...c, me: { id: p.id, name: p.name, nickname: p.nickname } })); } catch { /* Person ungültig */ }
      }
      dmUnread = out.reduce((n, c) => n + c.unread, 0);
      return out.sort((a, b) => b.lastMs - a.lastMs);
    },
    async dmRead(personId, otherId) { const p = Object.values(people).find(q => q.id === personId); if (p) await post('dm/read', { otherId }, { person: p.token, bearer: '' }); },
    icsUrl: id => API + 'ics/' + encodeURIComponent(id),
    nameKey,
  };
  return api;
};
