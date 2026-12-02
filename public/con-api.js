// Brücke zwischen der Pinnwand-Oberfläche (übernommen von 2026) und der neuen Schnittstelle /api/c/<kürzel>/…
// Die Oberfläche ruft dieselben Funktionen wie früher auf (getBoard, writeAndList, recoverByPin, orga…); hier werden
// sie auf Personen je Con (Name + Nickname + PIN), Orga-Sitzungen und das neue Datenformat übersetzt.
'use strict';
window.createConBackend = function (slug, opts) {
  const API = '/api/c/' + encodeURIComponent(slug) + '/';
  const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* privat */ } } };
  const KEY_PEOPLE = 'cv.' + slug + '.people', KEY_ORGA = 'cv.' + slug + '.orgaSession';
  const nameKey = s => { const n = String(s || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE').normalize('NFKD').replace(/[̀-ͯ]/g, ''); return n.replace(/[^\p{L}\p{N}]+/gu, '') || n; };
  /** Eigene Personen auf diesem Gerät: {nameKey: {token, id, name, nickname}} */
  let people = {};
  try { people = JSON.parse(ls.get(KEY_PEOPLE) || '{}') || {}; } catch { people = {}; }
  const savePeople = () => { ls.set(KEY_PEOPLE, JSON.stringify(people)); try { registerPersons(); } catch { /* vor dem Start */ } };
  let orgaToken = ls.get(KEY_ORGA) || '';
  const adminToken = () => ls.get('cv.adminToken') || '';
  const orgaAuth = () => orgaToken || adminToken();
  let last = null; // letzte vollständige Pinnwand (neues Format)
  let chatUnreadMap = {}, chatTotalMap = {}, mealDone = new Set(), mealDoneLoaded = false;
  let lastRev = null, seenCache = null, marketUnread = 0, dmUnread = 0, pushed = false, lastFetch = 0, seenSig = null, msgStamp = null;

  /* ---------- HTTP ---------- */
  async function req(method, path, body, o = {}) {
    const headers = { 'content-type': 'application/json' };
    const bearer = o.bearer === undefined ? orgaAuth() : o.bearer;
    if (bearer) headers.authorization = 'Bearer ' + bearer;
    if (o.person) headers['x-person'] = o.person;
    let res;
    try { res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { throw new Error('Keine Verbindung zum Server. Bitte gleich noch einmal versuchen.'); }
    let data = {};
    try { data = await res.json(); } catch { /* leer */ }
    if (!res.ok) {
      const e = new Error(data.error || 'Fehler ' + res.status);
      e.status = res.status; e.data = data;
      if (data.relogin && o.person) forgetToken(o.person);
      if (data.samePerson) e.data = { name: data.samePerson.name, where: data.samePerson.where.map(w => ({ tag: w.day, uhrzeit: w.clock, spiel: w.game, host: w.host })), more: 0 };
      if (data.claimName) e.data = { claimName: data.claimName };
      throw e;
    }
    return data;
  }
  const get = (p, o) => req('GET', p, undefined, o), post = (p, b, o) => req('POST', p, b || {}, o);
  function forgetToken(token) { for (const k of Object.keys(people)) if (people[k].token === token) delete people[k]; savePeople(); }
  const myIds = () => new Set(Object.values(people).map(p => p.id));

  /* ---------- Personen ---------- */
  /** Token für einen Namen: schon auf diesem Gerät, sonst anmelden bzw. neu eintragen (Name + PIN [+ Nickname]). */
  async function tokenFor(name, pin, nickname, claim) {
    const k = nameKey(name);
    if (people[k] && !claim) return people[k].token;
    const r = await post('identify', { name, pin, nickname: nickname || undefined, claim: claim || undefined }, { bearer: '' });
    people[nameKey(r.person.name)] = { token: r.token, id: r.person.id, name: r.person.name, nickname: r.person.nickname };
    savePeople();
    return r.token;
  }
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
    list.forEach((p, i) => { if (ok.has(i)) { const fresh = r.people.find(x => x.index === i).person; people[nameKey(fresh.name)] = { ...p, name: fresh.name, nickname: fresh.nickname, id: fresh.id }; } });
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
      id: t.id, tag: t.day, spiel: t.game, raum: t.room, extra: t.extra || '', uhrzeit: t.clock, startMs: t.startMs, dauerMin: t.durationMin, endMs: t.endMs,
      maxSpieler: t.maxPlayers, ersteller: t.host ? t.host.name : '', erstellerNick: t.host ? t.host.nickname : '', hostId: t.host ? t.host.id : null, hostManual: !t.host || !!t.host.manual, mitleitung: t.coLead,
      beschreibung: t.description, status: STATUS[t.status] || t.status, anzahl: t.players.length,
      teilnehmer: t.players.map(person), warteliste: t.waitlist.map(person), owner: manage, own,
      gruppen, gruppenAktuell: t.groupsCurrent, ohneGruppe,
      aktivitaeten: (t.activity || []).map(a => ({ atMs: a.atMs, action: a.action, name: a.person, actor: a.actor })),
    };
  }
  async function loadBoard(force) {
    if (Date.now() - meSynced > 1800e3) { meSynced = Date.now(); try { await syncMe(); } catch { /* später */ } }
    // Die Live-Verbindung hat die Pinnwand schon mitgeschickt → kein Abruf nötig.
    if (!force && pushed && last) { pushed = false; return last; }
    // Mehrere Abrufe kurz hintereinander (Start, Wiederverbinden, Sichtbarwerden) zu einem zusammenfassen.
    if (!force && last && Date.now() - lastFetch < 1500) return last;
    if (!force && inflight) return inflight; // gleichzeitige Abrufe teilen sich einen
    lastFetch = Date.now();
    const p = (async () => {
      const r = await get('board' + (!force && lastRev != null ? '?rev=' + lastRev : ''));
      if (!r.unchanged) { last = r; lastRev = r.rev; }
      return last;
    })();
    if (!force) inflight = p;
    try { return await p; } finally { if (inflight === p) inflight = null; }
  }
  let inflight = null;
  let orgaOk = false;
  const tablesOf = b => b.tables.filter(t => !isArchived(t)).map(t => oldTable(t, orgaOk));
  async function writeThen(fn) { const result = await fn(); const b = await loadBoard(true); return { result, tables: tablesOf(b), mittag: null }; }
  const DAY_WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

  /* ---------- Schreibende Aktionen (wie writeAndList früher) ---------- */
  const W = {
    async joinTable(id, name, kommentar, _auth, pin, nickname) { const tok = await tokenFor(name, pin, nickname); return post('tables/' + id + '/join', { comment: kommentar }, { person: tok }); },
    async joinWaitlist(id, name, kommentar, _auth, pin, nickname) { const tok = await tokenFor(name, pin, nickname); const r = await post('tables/' + id + '/wait', { comment: kommentar }, { person: tok }); return { ok: true, platz: r.position }; },
    leaveTable(id, name) { const named = typeof name === 'string' && people[nameKey(name)]; const tok = named ? named.token : seatedToken(id, 'player'); if (!tok) throw new Error('Keine eigene Anmeldung gefunden.'); return post('tables/' + id + '/leave', {}, { person: tok }); },
    leaveWaitlist(id) { const tok = seatedToken(id, 'wait'); if (!tok) throw new Error('Du stehst hier nicht auf der Warteliste.'); return post('tables/' + id + '/unwait', {}, { person: tok }); },
    updateMyComment(id, kommentar) { const tok = seatedToken(id); if (!tok) throw new Error('Du bist bei dieser Partie nicht angemeldet.'); return post('tables/' + id + '/comment', { comment: kommentar }, { person: tok }); },
    async createTable(d) {
      const tok = await tokenFor(d.ersteller, d.pin, d.nickname);
      return post('tables', { day: d.tag, clock: d.uhrzeit, durationMin: d.dauerMin, game: d.spiel, room: d.raum, extra: d.extra, maxPlayers: d.maxSpieler,
        description: d.beschreibung, coLead: d.mitleitung, hostPlays: !!d.mitspielen, comment: d.kommentar, copyFrom: d.copyFrom || undefined }, { person: tok });
    },
    editTable(id, d) { return post('tables/' + id + '/edit', { day: d.tag, clock: d.uhrzeit, durationMin: d.dauerMin, game: d.spiel, room: d.raum, extra: d.extra, maxPlayers: d.maxSpieler, description: d.beschreibung, coLead: d.mitleitung }, { person: hostToken(id) }); },
    setTableStatus(id, action) { return post('tables/' + id + '/status', { status: { offen: 'open', geschlossen: 'closed', geloescht: 'deleted' }[action] || action }, { person: hostToken(id) }); },
    addParticipant(id, name, kommentar, _auth, same) { return post('tables/' + id + '/add', { name, comment: kommentar, same: same === true }, { person: hostToken(id) }); },
    removeParticipant(id, seatId) { return post('tables/' + id + '/remove', { seatId }, { person: hostToken(id) }); },
    drawGroups(id) { return post('tables/' + id + '/groups', {}, { person: hostToken(id) }); },
  };

  /* ---------- Orga-Helfer ---------- */
  async function orgaPeople() { return (await get('orga/people')).people; }
  async function personId(name) { const p = (await orgaPeople()).find(x => nameKey(x.name) === nameKey(name)); if (!p) throw new Error('„' + name + '“ wurde nicht gefunden.'); return p; }
  async function rooms() { const b = await loadBoard(true); return b.rooms.map(r => ({ name: r.name, hint: r.hint })); }
  async function saveRoomList(list, extra) { await post('orga/rooms', { rooms: list, ...(extra || {}) }); return api.orgaRooms(); }

  /* ---------- Live-Verbindung: Server meldet jede Änderung sofort ---------- */
  let ws = null, wsOk = false, wsHellos = 0, backoff = 1000, onLive = null, onInbox = null, pingTimer = null;
  /** Dem Server sagen, welche Personen auf diesem Gerät angemeldet sind (für Nachrichten-Hinweise). */
  function registerPersons() { try { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ persons: Object.values(people).map(p => p.id) })); } catch { /* egal */ } }
  async function checkInbox() { try { await api.inbox(); await api.dmInbox(); await api.chatUnread(); onInbox(); } catch { /* egal */ } }
  function connectLive() {
    if (!onLive || (ws && ws.readyState <= 1) || document.visibilityState === 'hidden') return;
    try { ws = new WebSocket(location.origin.replace(/^http/, 'ws') + API + 'live?rev=' + (lastRev ?? 0)); } catch { return; }
    ws.onopen = () => { wsOk = true; backoff = 1000; registerPersons(); clearInterval(pingTimer); pingTimer = setInterval(() => { try { ws && ws.readyState === 1 && ws.send('ping'); } catch { /* egal */ } }, 240e3); };
    ws.onmessage = e => {
      if (e.data === 'pong') return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.hello) { if (wsHellos++ > 0) { onLive(); if (onInbox) checkInbox(); } return; } // nach Wiederverbinden nachsehen, was verpasst wurde
      if (m.inbox) { if (onInbox) checkInbox(); return; }
      if (m.board && typeof m.rev === 'number' && (lastRev == null || m.rev >= lastRev)) { last = m.board; lastRev = m.rev; pushed = true; onLive(); return; }
      if (typeof m.rev === 'number' && m.rev !== lastRev) onLive();
    };
    ws.onclose = () => { wsOk = false; ws = null; clearInterval(pingTimer); setTimeout(connectLive, backoff); backoff = Math.min(backoff * 2, 60e3); };
    ws.onerror = () => { /* onclose folgt */ };
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') connectLive(); });

  const api = {
    startLive(cb, inboxCb) { onLive = cb; onInbox = inboxCb || null; connectLive(); },
    liveOk: () => wsOk,
    /* Lesen */
    getAppUrl: async () => location.origin + '/c/' + slug,
    async getEventInfo() {
      const b = await loadBoard(false), c = b.con;
      return {
        fromMs: c.fromMs, toMs: c.toMs, overMs: c.overMs, now: Date.now(), url: location.origin + '/c/' + slug,
        rooms: b.rooms, days: c.days.map(d => ({ key: d.date, date: d.date, wd: DAY_WD[d.wd] })),
        startMs: c.startMs, endMs: c.endMs, tablesFromMs: c.tablesFromMs, nurCon: c.signupOnlyDuring,
        look: { name: c.name, untertitel: c.subtitle, logoUrl: c.logoUrl, faviconUrl: c.faviconUrl, theme: c.theme, felder: c.tableFields }, infos: b.infos, status: c.status,
      };
    },
    async getBoard() {
      const b = await loadBoard(false);
      // „gelesen bis“ nur nachfragen, wenn sich etwas geändert hat (spart einen Aufruf je Abfrage)
      // „Gelesen bis“ nur, wenn sich die Mitteilungen geändert haben; Postfach nur, wenn es neue Nachrichten gibt.
      const sig = (b.infos.meldungen || []).map(m => m.id).join(',');
      if (seenCache == null || sig !== seenSig) { seenSig = sig; try { seenCache = (await post('seen', { device: opts.device() }, { bearer: '' })).seenAt; } catch { /* egal */ } }
      // Postfach einmal beim Start; danach meldet die Live-Verbindung neue Nachrichten nur dem Empfänger.
      if (Object.keys(people).length && msgStamp == null) { msgStamp = 1; try { await api.inbox(); await api.dmInbox(); await api.chatUnread(); if ((b.meals || []).length) await api.loadMealDone(); } catch { /* egal */ } }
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
    async recoverByPin(name, pin) { await tokenFor(name, pin, undefined, false); const p = people[nameKey(name)]; return { token: opts.device(), name: p.name }; },
    async claimManualEntries(name, pin) {
      await tokenFor(name, pin, undefined, true);
      const p = people[nameKey(name)], b = await loadBoard(true);
      const count = b.tables.reduce((n, t) => n + t.players.concat(t.waitlist).filter(s => s.personId === p.id).length, 0);
      return { ok: true, name: p.name, count };
    },
    async changePin(name, pin) { const p = people[nameKey(name)]; if (!p) throw new Error('Diese PIN kannst du nur auf deinem eigenen Gerät ändern.'); await post('me/pin', { pin }, { person: p.token }); return { ok: true, name: p.name }; },
    async myPinNames(names) { return names.filter(n => people[nameKey(n)]); },
    pinNameForToken: async () => null,
    knowsName: n => !!people[nameKey(n)],
    async ensurePerson(name, pin, nickname) { await tokenFor(name, pin, nickname); return people[nameKey(name)]; },
    myPeople: () => Object.values(people),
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
    async adminLogin(password) {
      const res = await fetch('/api/admin/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Anmeldung fehlgeschlagen.');
      ls.set('cv.adminToken', d.token); orgaOk = true; return true;
    },
    async adminLogout() {
      const t = adminToken();
      if (t) { try { await fetch('/api/admin/logout', { method: 'POST', headers: { authorization: 'Bearer ' + t } }); } catch { /* egal */ } }
      ls.set('cv.adminToken', null); orgaOk = !!orgaToken;
    },
    async adminPassword(current, password) {
      const res = await fetch('/api/admin/password', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + adminToken() }, body: JSON.stringify({ current, password }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Ändern fehlgeschlagen.');
      return d;
    },
    listOrgaKeys: () => get('orga/keys', { bearer: adminToken() }),
    createOrgaKey: label => post('orga/keys', { label }, { bearer: adminToken() }),
    deleteOrgaKey: id => post('orga/keys/delete', { id }, { bearer: adminToken() }),

    /* Orga: Con */
    async orgaCon() {
      const b = await loadBoard(true), c = b.con;
      return { gespeichert: true, von: c.firstDay, bis: c.lastDay, start: c.startTime, ende: c.endTime, tischeAb: c.tablesFrom, nurCon: c.signupOnlyDuring,
        resetSperre: false, resetAb: '', look: { name: c.name, untertitel: c.subtitle, logoUrl: c.logoUrl, faviconUrl: c.faviconUrl, theme: c.theme, felder: c.tableFields } };
    },
    async orgaSaveCon(v) {
      return post('orga/settings', { name: v.look ? v.look.name : undefined, subtitle: v.look ? v.look.untertitel : undefined, firstDay: v.von, lastDay: v.bis,
        startTime: v.start, endTime: v.ende, signupOnlyDuring: v.nurCon !== false, tablesFrom: v.tischeAb,
        logoUrl: v.look ? v.look.logoUrl : undefined, faviconUrl: v.look ? v.look.faviconUrl : undefined, theme: v.look ? v.look.theme : undefined, tableFields: v.look ? v.look.felder : undefined });
    },
    /* Orga: Räume */
    async orgaRooms() {
      const b = await loadBoard(true), counts = {};
      b.tables.forEach(t => { counts[t.room] = (counts[t.room] || 0) + 1; });
      return { rooms: b.rooms.map(r => ({ name: r.name, hint: r.hint })), tische: counts };
    },
    async orgaSaveRoom(oldName, name, hint) {
      const list = await rooms(), i = oldName ? list.findIndex(r => nameKey(r.name) === nameKey(oldName)) : -1;
      if (i >= 0) list[i] = { name, hint, from: oldName }; else list.push({ name, hint });
      const r = await saveRoomList(list);
      return { ok: true, rooms: r.rooms, tische: 0 };
    },
    async orgaDeleteRoom(name, moveTo) {
      const list = (await rooms()).filter(r => nameKey(r.name) !== nameKey(name));
      if (!list.length) throw new Error('Mindestens ein Raum muss bleiben.');
      const r = await saveRoomList(list, moveTo ? { moveTo: { from: name, to: moveTo } } : undefined);
      return { ok: true, rooms: r.rooms, tische: 0 };
    },
    async orgaMoveRoom(name, delta) {
      const list = await rooms(), a = list.findIndex(r => nameKey(r.name) === nameKey(name)), b = a + (delta < 0 ? -1 : 1);
      if (a >= 0 && b >= 0 && b < list.length) [list[a], list[b]] = [list[b], list[a]];
      return saveRoomList(list);
    },
    /* Orga: Personen */
    async orgaUsers() {
      const list = await orgaPeople();
      return { users: list.map(p => ({ name: p.name, nick: p.nickname, pin: p.hasPin, partien: p.games, warteliste: p.waiting, eroeffnet: p.hosting, ohneHandy: p.hasPin ? 0 : p.games, zuletztMs: 0 })), resetErlaubt: false, resetLockMs: 0 };
    },
    async orgaRenameUser(from, to) { const p = await personId(from); const r = await post('orga/people/' + p.id + '/rename', { name: to }); return { ok: true, name: r.name, neuePin: false }; },
    async orgaSetPin(name, pin) { const p = await personId(name); return post('orga/people/' + p.id + '/pin', { pin }); },
    async orgaRemovePin(name) { const p = await personId(name); return post('orga/people/' + p.id + '/remove-pin', {}); },
    async orgaDeleteUser(name) { const p = await personId(name); return post('orga/people/' + p.id + '/delete', {}); },
    async orgaResetAll() { throw new Error('Gibt es nicht mehr: Für einen sauberen Neustart legt der Admin einfach eine neue Con an.'); },
    /* Orga: Infos */
    async orgaAddMeldung(text) { return post('orga/messages', { text }); },
    async orgaDeleteMeldung(id) { return post('orga/messages/delete', { id }); },
    async orgaSaveEssen(essen) { return post('orga/meals', { essen }); },

    /* Mitgebrachte Spiele */
    async listGames() { return (await get('games')).games.map(g => ({ ...g, mine: myIds().has(g.personId) })); },
    async addGame(name, title, lendable, note) { const p = people[nameKey(name)]; if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return post('games', { title, lendable, note }, { person: p.token }); },
    async updateGame(id, personId, title, lendable, note) { const p = Object.values(people).find(x => x.id === personId); return post('games/' + id + '/update', { title, lendable, note }, { person: p ? p.token : undefined }); },
    async deleteGame(id, personId) { const p = Object.values(people).find(x => x.id === personId); return post('games/' + id + '/delete', {}, { person: p ? p.token : undefined }); },
    /* Flohmarkt */
    async listMarket() { return get('market'); },
    async addItem(name, x) { const p = people[nameKey(name)]; if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return post('market', x, { person: p.token }); },
    async updateItem(id, sellerId, x) { const p = Object.values(people).find(q => q.id === sellerId); return post('market/' + id + '/update', x, { person: p ? p.token : undefined }); },
    async deleteItem(id, sellerId) { const p = Object.values(people).find(q => q.id === sellerId); return post('market/' + id + '/delete', {}, { person: p ? p.token : undefined }); },
    async sendMarketMessage(id, personId, text, buyerId) { const p = Object.values(people).find(q => q.id === personId); if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return post('market/' + id + '/message', { text, buyerId }, { person: p.token, bearer: '' }); },
    /** Gespräche aller eigenen Personen (je Gespräch: als wer). */
    async inbox() {
      const out = [];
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
    /** Hat eine Person dieses Geräts die Abfrage schon beantwortet? (einmal beim Start abgefragt) */
    mealAnswered: id => mealDone.has(id),
    markMealAnswered: (id, yes) => { if (yes) mealDone.add(id); else mealDone.delete(id); },
    async loadMealDone() {
      mealDone = new Set();
      for (const p of Object.values(people)) { try { const r = await get('meals/mine', { person: p.token, bearer: '' }); r.entries.forEach(e => mealDone.add(e.poll_id)); } catch { /* egal */ } }
      mealDoneLoaded = true; return mealDone;
    },
    mealDoneLoaded: () => mealDoneLoaded,
    async listMealsOrga() { return (await get('meals')).polls; },
    async myMeals(personId) { const p = Object.values(people).find(q => q.id === personId); if (!p) return { entries: [], slots: [] }; return get('meals/mine', { person: p.token, bearer: '' }); },
    async answerMeal(pollId, personId, x) { const p = Object.values(people).find(q => q.id === personId); if (!p) throw new Error('Bitte zuerst mit Name und PIN anmelden.'); return post('meals/' + pollId + '/answer', x, { person: p.token }); },
    async saveMealPoll(x) { return post('orga/mealpolls', x); },
    async deleteMealPoll(id) { return post('orga/mealpolls/' + id + '/delete', {}); },
    async mealReport(id) { return get('orga/mealpolls/' + id + '/report'); },
    /* E-Mail / PIN vergessen */
    async setEmail(name, email) { const p = people[nameKey(name)]; if (!p) throw new Error('Unbekannte Person.'); return post('me/email', { email }, { person: p.token, bearer: '' }); },
    async requestReset(name) { return post('pin-reset/request', { name }, { bearer: '' }); },
    async confirmReset(token, pin) {
      const r = await post('pin-reset/confirm', { token, pin }, { bearer: '' });
      people[nameKey(r.person.name)] = { token: r.token, id: r.person.id, name: r.person.name, nickname: r.person.nickname }; savePeople();
      return r.person;
    },
    /* Push */
    async pushKey() { const r = await fetch('/api/push/key'); return (await r.json()).publicKey; },
    async pushSubscribe(sub) { let ok = 0; for (const p of Object.values(people)) { try { await post('push/subscribe', sub, { person: p.token, bearer: '' }); ok++; } catch { /* egal */ } } return ok; },
    async pushUnsubscribe(endpoint) { for (const p of Object.values(people)) { try { await post('push/unsubscribe', { endpoint }, { person: p.token, bearer: '' }); } catch { /* egal */ } } },
    /* Tisch-Chat */
    async chatGet(tableId) { const tok = seatedToken(tableId, 'player') || hostToken(tableId); if (!tok) throw new Error('Den Tisch-Chat sehen nur der Ersteller und die Mitspieler.'); const r = await get('tables/' + tableId + '/chat', { person: tok, bearer: '' }); delete chatUnreadMap[tableId]; return r; },
    async chatSend(tableId, text) { const tok = seatedToken(tableId, 'player') || hostToken(tableId); if (!tok) throw new Error('Nur für Ersteller und Mitspieler.'); return post('tables/' + tableId + '/chat', { text }, { person: tok, bearer: '' }); },
    async chatUnread() {
      const map = {}, total = {};
      for (const p of Object.values(people)) {
        try { const r = await get('chat/unread', { person: p.token, bearer: '' }); for (const [k, v] of Object.entries(r.unread)) map[k] = (map[k] || 0) + v; for (const [k, v] of Object.entries(r.total)) total[k] = Math.max(total[k] || 0, v); } catch { /* egal */ }
      }
      chatUnreadMap = map; chatTotalMap = total; return map;
    },
    chatUnreadOf: id => chatUnreadMap[id] || 0,
    chatTotalOf: id => chatTotalMap[id] || 0,
    /* Direktnachrichten */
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
