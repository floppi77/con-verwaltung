// Statistiken (Admins) und Mail-Zähler: nur Zahlen, live oder gesichert (nie doppelt), Vergleich mit einer schlichten Gegenrechnung
import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { sendMail, sendWithImage } from '../src/mail';
import { statistik } from '../src/statistik';
import { zonedMs } from '../src/tz';

const DB = () => (env as any).DB as D1Database;
const call = async (path: string, body?: unknown, o: { token?: string; headers?: Record<string, string> } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.99', ...o.headers };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json().catch(() => null)) as any };
};
const run = (sql: string, ...v: unknown[]) => DB().prepare(sql).bind(...v).run();
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const at = (date: string, clock: string) => zonedMs(date, clock, 'Europe/Berlin');
let T: { token: string };
const stats = async (cons = 'all') => (await call('admin/statistik?cons=' + cons, undefined, T)).data;

async function admin() {
  if (T) return;
  T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Start', slug: 'start', firstDay: day(200), lastDay: day(201), startTime: '10:00', endTime: '18:00' } })).data.token };
  await run('DELETE FROM cons');
}
async function mkCon(id: string, first: string, last: string, settings: Record<string, unknown> = {}) {
  await run(`INSERT INTO cons (id, slug, name, first_day, last_day, start_time, end_time, time_zone, status, settings, created_ms, rev)
    VALUES (?, ?, ?, ?, ?, '10:00', '18:00', 'Europe/Berlin', 'active', ?, 1, 1)`, id, id, 'Con ' + id, first, last, JSON.stringify(settings));
}
interface P { stay: string; days: string[]; account?: string }
let refNo = 0;
async function mkReg(con: string, id: string, status: string, created: number, persons: P[], o: { statusMs?: number; paid?: number | null; amount?: number; email?: string; invite?: string } = {}) {
  await run(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, amount, consent_ms, created_ms, updated_ms, status_ms, paid_ms, invite_id, invite_ok)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`, id, con, ++refNo, o.email || id + '@geheim.example', 'h' + id, status, o.amount ?? 0, created, created, created, o.statusMs ?? created, o.paid ?? null, o.invite ?? null);
  for (const [i, p] of persons.entries()) await run(`INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, stay, days, account_id) VALUES (?, ?, ?, ?, 'Vera', 'Vertraulich', ?, ?, ?)`,
    id + 'p' + i, id, con, i, p.stay, JSON.stringify(p.days), p.account ?? null);
}
const person = (con: string, id: string) => run("INSERT INTO people (id, con_id, name, name_key, pin_hash, pin_salt, created_ms) VALUES (?, ?, ?, ?, 'x', 'y', 1)", id, con, 'Geheim ' + id, 'geheim ' + id);
const table = (con: string, id: string, game: string, date: string, clock: string, min: number, max: number, host: string, multi = 0) =>
  run("INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, max_players, host_id, created_ms, multi_day) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, 1, ?)", id, con, date, clock, at(date, clock), min, game, max, host, multi);
const seat = (tb: string, p: string, kind = 'player') => run('INSERT INTO seats (id, table_id, person_id, kind, created_ms) VALUES (?, ?, ?, ?, 1)', tb + p, tb, p, kind);
const med = (v: number[], digits = 0) => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b), x = (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2;
  return Math.round(x * 10 ** digits) / 10 ** digits;
};

it('Nur Admins; ohne Anmeldung und mit Orga-Link abgewiesen', async () => {
  await admin();
  await mkCon('rechte', day(20), day(21));
  const made = await call('c/rechte/orga/keys', { label: 'Theke' }, T);
  const orga = await call('c/rechte/orga/login', { key: made.data.key });
  expect(orga.data.token, JSON.stringify([made, orga])).toBeTruthy();
  expect((await call('admin/statistik')).status).toBe(401);
  expect((await call('admin/statistik', undefined, { token: orga.data.token })).status).toBe(401);
  expect((await call('admin/statistik', undefined, T)).status).toBe(200);
  await run('DELETE FROM cons');
});

it('Gegenrechnung: zufällige, fest gewählte Daten; keine Namen und Adressen in der Antwort', async () => {
  await admin();
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648, Math.floor(seed / 2147483648 * n));
  const cons = [['alt', '2026-03-07'], ['mitte', '2026-10-03'], ['neu', day(30)]] as const;
  const regs: { con: string; status: string; created: number; statusMs: number; paid: number | null; amount: number; persons: P[]; email: string; id: string; invite?: string }[] = [];
  const tables: { con: string; game: string; clock: string; min: number; max: number; players: string[]; multi: number; date: string }[] = [];
  const STATUS = ['confirmed', 'confirmed', 'confirmed', 'pending', 'waitlist', 'cancelled', 'ghost'];
  for (const [con, first] of cons) {
    const last = new Date(Date.parse(first + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10), start = at(first, '10:00');
    await mkCon(con, first, last);
    for (let a = 0; a < 8; a++) await person(con, con + 'pp' + a);
    const count = con === 'mitte' ? 30 : 21; // gerade und ungerade Anzahl
    for (let i = 0; i < count; i++) {
      const status = STATUS[rnd(STATUS.length)], created = start - rnd(90 * 24 * 60) * 60000 + (rnd(10) ? 0 : 3 * 864e5);
      const statusMs = created + (rnd(3) ? rnd(100) * 36e5 + rnd(60000) : rnd(50000)), paid = rnd(2) ? statusMs + (rnd(5) - 1) * rnd(4 * 864e5) : null;
      const persons = Array.from({ length: 1 + rnd(3) }, () => ({ stay: rnd(2) ? 'night' : 'day', days: rnd(2) ? [first] : [last], account: rnd(3) ? 'acc' + rnd(25) : undefined }));
      const g = { con, id: con + i, status, created, statusMs, paid, amount: rnd(3) ? 2500 : 0, persons, email: con + i + '@geheim.example', invite: i === 1 ? 'inv-' + con : undefined };
      regs.push(g);
      await mkReg(con, g.id, status, created, persons, { statusMs, paid, amount: g.amount, email: g.email, invite: g.invite });
    }
    const GAMES = ['Azul', 'azul', 'Root', 'Löwen', 'Loewen', 'Ein wirklich sehr langer Spieltitel'];
    for (let i = 0; i < 12; i++) {
      const t = { con, game: GAMES[rnd(GAMES.length)], clock: String(rnd(24)).padStart(2, '0') + ':' + (rnd(2) ? '30' : '00'), min: 30 * (1 + rnd(8)), max: 2 + rnd(3), players: [] as string[], multi: rnd(8) ? 0 : 1, date: first };
      for (let a = 0; a < 8 && t.players.length < t.max; a++) if (!rnd(3)) t.players.push(con + 'pp' + a);
      tables.push(t);
      await table(con, con + 't' + i, t.game, first, t.clock, t.min, t.max, con + 'pp0', t.multi);
      for (const p of t.players) await seat(con + 't' + i, p);
      if (!t.players.includes(con + 'pp7')) await seat(con + 't' + i, con + 'pp7', 'wait');
    }
    await run("INSERT INTO activity (con_id, action, at_ms) VALUES (?1, 'warteliste', 1), (?1, 'warteliste', 1), (?1, 'nachgerueckt', 1), (?1, 'x', 1)", con);
    await run("INSERT INTO market_items (id, con_id, seller_id, title, status, created_ms, updated_ms) VALUES (?1 || 'm1', ?1, ?1 || 'pp0', 'a', 'sold', 1, 1), (?1 || 'm2', ?1, ?1 || 'pp0', 'b', 'available', 1, 1)", con);
  }
  // Einladungen: über invite_id und über gleiche E-Mail (auch beides zugleich) zählt einmal
  const invite = (id: string, con: string, email: string, status = 'sent') => run("INSERT INTO invites (id, con_id, email, origin, status, created_ms, sent_ms) VALUES (?, ?, ?, 'x', ?, 1, 1)", id, con, email, status);
  for (const [con] of cons) {
    await invite('inv-' + con, con, con + '1@geheim.example'); // gleiche Mail UND invite_id
    await invite('inv2-' + con, con, con + '2@geheim.example', 'link');
    await invite('inv3-' + con, con, 'nie-' + con + '@geheim.example');
    await invite('inv4-' + con, con, 'offen-' + con + '@geheim.example', 'queued');
  }
  await run('DELETE FROM mail_stats');
  const KINDS = ['anmeldung', 'zusage', 'rundmail', 'zugang'];
  const mails: { day: string; con: string; kind: string; n: number }[] = [];
  for (let i = 0; i < 60; i++) {
    const m = { day: day(-rnd(500)), con: ['', 'alt', 'mitte', 'neu', 'weg'][rnd(5)], kind: KINDS[rnd(4)], n: 1 + rnd(9) };
    mails.push(m);
    await run('INSERT INTO mail_stats (day, con_id, kind, n) VALUES (?, ?, ?, ?) ON CONFLICT(day, con_id, kind) DO UPDATE SET n = n + excluded.n', m.day, m.con, m.kind, m.n);
  }
  await run("INSERT INTO mail_stats VALUES ('2026-01-01', '', 'start', 0)");

  for (const sel of [['alt', 'mitte', 'neu'], ['mitte'], ['alt', 'neu']]) {
    const s = await stats(sel.length === 3 ? 'all' : sel.join(',') + ',unbekannt');
    expect(s.all).toBe(sel.length === 3);
    expect([...s.selected].sort()).toEqual([...sel].sort());
    expect(s.cons.map((c: any) => c.id)).toEqual(['neu', 'mitte', 'alt']);
    const rs = regs.filter(g => sel.includes(g.con) && g.status !== 'ghost'), conf = rs.filter(g => g.status === 'confirmed');
    const persons = (l: typeof rs) => l.flatMap(g => g.persons);
    const startOf = (c: string) => at(cons.find(x => x[0] === c)![1], '10:00');
    expect(s.regs.registrations).toBe(rs.length);
    expect(s.regs.persons).toBe(persons(rs).length);
    for (const k of ['confirmed', 'pending', 'waitlist', 'cancelled']) expect(s.regs.status[k]).toEqual({ regs: rs.filter(g => g.status === k).length, persons: persons(rs.filter(g => g.status === k)).length });
    expect(s.regs.overnight).toBe(persons(conf).filter(p => p.stay === 'night').length);
    expect(s.regs.dayGuests).toBe(persons(conf).filter(p => p.stay !== 'night').length);
    expect(s.regs.paid).toEqual({ due: conf.filter(g => g.amount > 0).length, paid: conf.filter(g => g.amount > 0 && g.paid !== null).length });
    expect(s.regs.medianLeadDays).toBe(med(rs.map(g => Math.max(0, (startOf(g.con) - g.created) / 864e5))));
    expect(s.regs.medianAnswerHours).toBe(med(conf.filter(g => g.statusMs - g.created > 60000).map(g => (g.statusMs - g.created) / 36e5), 1));
    expect(s.regs.medianPayDays).toBe(med(conf.filter(g => g.paid !== null && g.paid >= g.statusMs).map(g => (g.paid! - g.statusMs) / 864e5)));
    const hours = Array(24).fill(0), weekdays = Array(7).fill(0), weeks: number[] = [];
    for (const g of rs) {
      const d = new Date(g.created);
      hours[Number(d.toLocaleString('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }))]++;
      weekdays[['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(d.toLocaleString('en-GB', { timeZone: 'Europe/Berlin', weekday: 'short' }))]++;
      const w = Math.max(0, Math.floor((startOf(g.con) - g.created) / (7 * 864e5)));
      weeks[w] = (weeks[w] || 0) + 1;
    }
    expect(s.regs.hours).toEqual(hours);
    expect(s.regs.weekdays).toEqual(weekdays);
    expect(s.regs.weeks).toEqual(Array.from(weeks, v => v || 0));
    // wiederkehrend: Konto stand schon bei einer früheren Con (zugesagt oder als Pinnwand-Person)
    const firstOf = (c: string) => cons.find(x => x[0] === c)![1];
    const seen = regs.filter(g => g.status === 'confirmed').flatMap(g => g.persons.filter(p => p.account).map(p => [p.account, firstOf(g.con)]));
    const back = conf.reduce((a, g) => a + g.persons.filter(p => p.account && seen.some(([acc, f]) => acc === p.account && f! < firstOf(g.con))).length, 0);
    expect(s.regs.returning).toBe(sel.every(c => c === 'alt') ? null : back);
    if (sel.length === 1) {
      const first = firstOf('mitte'), last = '2026-10-04';
      const on = (d: string) => persons(conf).filter(p => p.stay === 'night' ? d === p.days[0] || (p.days[0] === first && d === last) || (p.days[0] === last && d === '2026-10-05') : p.days.includes(d)).length;
      expect(s.regs.perDay).toEqual([{ date: first, n: on(first) }, { date: last, n: on(last) }]);
    } else expect(s.regs.perDay).toBeNull();

    // je Con: invite über Mail + invite_id zählt einmal; Warteschlange zählt nicht
    const registered = sel.flatMap(c => [c + '1', c + '2']).filter(id => regs.some(g => g.id === id && !['cancelled'].includes(g.status)));
    expect(s.invites).toEqual({ sent: 3 * sel.length, reminded: 0, registered: registered.length, confirmed: registered.filter(id => regs.find(g => g.id === id)!.status === 'confirmed').length });

    const tb = tables.filter(t => sel.includes(t.con)), played = tb.filter(t => !t.multi && t.players.length);
    const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
    expect(s.board).toMatchObject({
      tables: tb.length, withPlayers: tb.filter(t => t.players.length).length, full: tb.filter(t => t.players.length >= t.max).length,
      offered: sum(tb.map(t => t.max)), seats: sum(tb.map(t => t.players.length)), people: new Set(tb.flatMap(t => t.players)).size,
      minutes: sum(played.map(t => t.min)), personMinutes: sum(played.map(t => t.min * t.players.length)),
      waitJoined: 2 * sel.length, waitPromoted: sel.length, changes: 4 * sel.length, marketItems: 2 * sel.length, marketSold: sel.length, liveCons: sel.length, savedCons: 0,
    });
    const key = (g: string) => g.toLowerCase().replace('ö', 'o').replace('oe', 'o');
    const games = new Map<string, { tables: number; who: Set<string> }>();
    for (const t of tb) { const g = games.get(key(t.game)) || games.set(key(t.game), { tables: 0, who: new Set() }).get(key(t.game))!; g.tables++; t.players.forEach(p => g.who.add(p)); }
    expect(s.board.gameCount).toBe(games.size);
    expect(s.board.games.map((g: any) => [g.tables, g.players])).toEqual([...games.values()].map(g => [g.tables, g.who.size]).sort((a, b) => b[0] - a[0] || b[1] - a[1]));
    expect(s.board.longest.minutes).toBe(Math.max(...played.map(t => t.min)));
    expect(s.board.biggest.players).toBe(Math.max(...tb.map(t => t.players.length)));
    const late = tb.filter(t => !t.multi).map(t => t.clock).sort((a, b) => Number(a < '06:00') - Number(b < '06:00') || a.localeCompare(b)).at(-1);
    expect(s.board.latest.clock).toBe(late);
    expect(s.board.startHours).toEqual(Array.from({ length: 24 }, (_, h) => tb.filter(t => !t.multi && Number(t.clock.slice(0, 2)) === h).length));

    const ms = mails.filter(m => sel.length === 3 || sel.includes(m.con));
    expect(s.mails.total).toBe(sum(ms.map(m => m.n)));
    expect(s.mails.since).toBe('2026-01-01');
    expect(s.mails.byKind).toEqual(KINDS.map(kind => ({ kind, n: sum(ms.filter(m => m.kind === kind).map(m => m.n)) })).filter(x => x.n).sort((a, b) => b.n - a.n || a.kind.localeCompare(b.kind)));
    expect(s.mails.months).toHaveLength(12);
    expect(s.mails.months.at(-1).month).toBe(day(0).slice(0, 7));
    for (const m of s.mails.months) expect(m.n).toBe(sum(ms.filter(x => x.day.startsWith(m.month)).map(x => x.n)));
    const perDay = new Map<string, number>();
    for (const m of ms) perDay.set(m.day, (perDay.get(m.day) || 0) + m.n);
    expect(s.mails.best.n).toBe(Math.max(...perDay.values()));
    expect(perDay.get(s.mails.best.day)).toBe(s.mails.best.n);

    expect(JSON.stringify(s)).not.toMatch(/Vera|Vertraulich|Geheim|@|acc\d|pp\d/);
  }
});

it('Mitternachts-Regel: 00:30 gilt als später als 23:30', async () => {
  await admin();
  await mkCon('nacht', '2026-05-02', '2026-05-03');
  await person('nacht', 'np');
  await table('nacht', 'n1', 'Spät', '2026-05-02', '23:30', 30, 4, 'np');
  await table('nacht', 'n2', 'Danach', '2026-05-03', '00:30', 30, 4, 'np');
  await table('nacht', 'n3', 'Früh', '2026-05-03', '06:00', 30, 4, 'np');
  expect((await stats('nacht')).board.latest).toEqual({ game: 'Danach', clock: '00:30' });
  await run("DELETE FROM cons WHERE id = 'nacht'");
});

it('Tag der Zeitumstellung: Uhrzeit vor und nach dem Sprung stimmt (Sommerzeit ab 29.03.2026, 02:00)', async () => {
  await admin();
  await mkCon('sprung', '2026-03-28', '2026-03-30');
  await person('sprung', 'sp');
  for (const [i, [d, c]] of ([['2026-03-29', '01:30'], ['2026-03-29', '03:30'], ['2026-03-29', '14:00'], ['2026-03-28', '14:00'], ['2026-03-30', '09:00']] as const).entries()) await table('sprung', 'z' + i, 'Azul', d, c, 30, 4, 'sp');
  const h = (await stats('sprung')).board.startHours;
  expect(h.flatMap((n: number, i: number) => Array(n).fill(i))).toEqual([1, 3, 9, 14, 14]);
  await run("DELETE FROM cons WHERE id = 'sprung'");
});

it('Gelöschte Daten zählen aus den gesicherten Kennzahlen, nichts doppelt; ghost und purged zählen nicht', async () => {
  await admin();
  for (const t of ['cons', 'con_kennzahlen', 'mail_stats']) await run('DELETE FROM ' + t);
  for (const [id, first, last] of [['eins', day(-20), day(-19)], ['zwei', day(-10), day(-9)]] as const) {
    await mkCon(id, first, last, { modules: { zahlung: true } });
    const start = at(first, '10:00');
    await mkReg(id, id + 'a', 'confirmed', start - 10 * 864e5, [{ stay: 'night', days: [first] }, { stay: 'day', days: [first] }], { amount: 2500, paid: start - 5 * 864e5, statusMs: start - 8 * 864e5 });
    await mkReg(id, id + 'b', 'waitlist', start - 9 * 864e5, [{ stay: 'day', days: [first] }]);
    await mkReg(id, id + 'c', 'cancelled', start - 8 * 864e5, [{ stay: 'day', days: [first] }]);
    await mkReg(id, id + 'g', 'ghost', start - 7 * 864e5, [{ stay: 'day', days: [first] }]);
    await run("INSERT INTO invites (id, con_id, email, origin, status, created_ms, sent_ms) VALUES (?, ?, ?, 'x', 'sent', 1, 1)", id + 'i', id, id + 'a@geheim.example');
    await person(id, id + 'p'); await person(id, id + 'q');
    await table(id, id + 't', 'Azul', first, '14:00', 90, 2, id + 'p');
    await seat(id + 't', id + 'p'); await seat(id + 't', id + 'q');
  }
  const before = await stats(), one = await stats('eins');
  expect(before.regs).toMatchObject({ registrations: 6, persons: 8, liveCons: 2, savedCons: 0 });
  expect(before.invites).toEqual({ sent: 2, reminded: 0, registered: 2, confirmed: 2 });
  const sums = (s: any) => ({ regs: (({ registrations, persons, status, overnight, dayGuests, paid }) => ({ registrations, persons, status, overnight, dayGuests, paid }))(s.regs), invites: s.invites,
    board: (({ tables, withPlayers, full, offered, seats, people, minutes, personMinutes, longest, biggest, gameCount, games }) => ({ tables, withPlayers, full, offered, seats, people, minutes, personMinutes, longest, biggest, gameCount, games }))(s.board) });

  // Anmelde- und Pinnwand-Daten der ersten Con löschen: dieselben Summen, jetzt aus den gesicherten Kennzahlen
  for (const step of ['anmeldungen', 'pinnwand']) expect((await call('c/eins/orga/datenschutz/' + step, { confirm: 'LÖSCHEN' }, T)).status).toBe(200);
  const after = await stats();
  expect(sums(after)).toEqual({ ...sums(before), board: { ...sums(before).board, games: [{ name: 'Azul', tables: 2, players: 2 }] } }); // 2 Spielende einer Con als „<3“ gesichert
  expect(after.regs).toMatchObject({ liveCons: 1, savedCons: 1, lostCons: 0, returning: null });
  expect(after.board).toMatchObject({ liveCons: 1, savedCons: 1, lostCons: 0 });
  expect(after.cons.find((c: any) => c.id === 'eins')).toMatchObject({ persons: 2, tables: 1 });
  // Mediane, Wochen und Uhrzeiten nur aus den Daten, die noch da sind
  expect(after.regs.hours.reduce((a: number, b: number) => a + b)).toBe(3);
  expect(after.regs.weeks.reduce((a: number, b: number) => a + b)).toBe(3);

  // Con ganz gelöscht: steht weiter in der Liste
  expect((await call('cons/delete', { slug: 'eins', confirm: 'eins' }, T)).status).toBe(200);
  const gone = await stats('eins');
  expect(gone.cons.find((c: any) => c.id === 'eins')).toMatchObject({ slug: 'eins', state: 'deleted', running: false, future: false, persons: 2, tables: 1 });
  expect(gone.regs).toMatchObject({ registrations: one.regs.registrations, persons: one.regs.persons, savedCons: 1, liveCons: 0 });

  // Gelöscht und nichts gesichert
  await run("DELETE FROM con_kennzahlen WHERE con_id = 'eins'");
  expect((await call('c/zwei/orga/datenschutz/anmeldungen', { confirm: 'LÖSCHEN' }, T)).status).toBe(200);
  await run('DELETE FROM con_kennzahlen');
  const lost = await stats();
  expect(lost.regs).toMatchObject({ registrations: 0, persons: 0, lostCons: 1 });
  expect(lost.cons[0].persons).toBeNull();
});

it('Mail-Zähler: Erfolg zählt je Con und Art, Testadressen und Fehlschläge nicht; ein Zählfehler hält die Mail nicht auf', async () => {
  await admin();
  await run('DELETE FROM mail_stats');
  await run("INSERT INTO settings (key, value) VALUES ('mail', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify({ url: 'https://script.google.com/macros/s/X_1/exec', secret: 'alt-geheim-alt-geheim' }));
  const orig = globalThis.fetch;
  let answer = '{"ok":true}', sent = 0;
  globalThis.fetch = (async (input: any, init?: any) => String(input?.url || input).includes('script.google') ? (sent++, new Response(answer)) : orig(input, init)) as typeof fetch;
  const rows = async () => (await DB().prepare('SELECT con_id, kind, n FROM mail_stats ORDER BY con_id, kind').all()).results;
  try {
    await sendMail(env as any, { kind: 'zugang', con: 'c1' }, 'a@example.org', 'x', 'y');
    await sendMail(env as any, { kind: 'zugang', con: 'c1' }, 'b@example.org', 'x', 'y');
    await sendWithImage(env as any, { kind: 'sonstige' }, 'a@example.org', 'x', () => 'y', 'de', null);
    await sendMail(env as any, { kind: 'zugang', con: 'c1' }, 'a@test.invalid', 'x', 'y');
    answer = '{"ok":false,"error":"quota"}';
    await expect(sendMail(env as any, { kind: 'rundmail' }, 'a@example.org', 'x', 'y')).rejects.toBeTruthy();
    expect(await rows()).toEqual([{ con_id: '', kind: 'sonstige', n: 1 }, { con_id: 'c1', kind: 'zugang', n: 2 }]);
    answer = '{"ok":true}';
    await run("CREATE TRIGGER zaehler_kaputt BEFORE INSERT ON mail_stats BEGIN SELECT RAISE(ABORT, 'kaputt'); END");
    const before = sent;
    await sendMail(env as any, { kind: 'rechnung' }, 'a@example.org', 'x', 'y');
    expect(sent).toBe(before + 1);
    await run('DROP TRIGGER zaehler_kaputt');
  } finally { globalThis.fetch = orig; await run("DELETE FROM settings WHERE key = 'mail'"); }
});

it('Migration 0076 rechnet vorhandene Mails zurück (ohne Testadressen und Merker)', async () => {
  await admin();
  for (const t of ['cons', 'mail_stats', 'invoices']) await run('DELETE FROM ' + t);
  await mkCon('mg', day(10), day(11));
  const ms = Date.UTC(2026, 4, 4, 23, 30), d = '2026-05-04';
  const invite = (id: string, email: string, status: string, sent: number | null, reminded: number | null) =>
    run("INSERT INTO invites (id, con_id, email, origin, status, created_ms, sent_ms, reminded_ms) VALUES (?, 'mg', ?, 'x', ?, 1, ?, ?)", id, email, status, sent, reminded);
  await invite('i1', 'a@x.de', 'sent', ms, ms + 864e5);
  await invite('i2', 'b@x.de', 'link', ms, null);
  await invite('i3', 'c@x.invalid', 'sent', ms, ms);
  await invite('i4', 'd@x.de', 'queued', null, null);
  for (const [id, audience] of [['m1', 'zusage'], ['m2', 'warteliste'], ['m3', 'all']]) await run("INSERT INTO mailings (id, con_id, subject, body, audience, created_ms) VALUES (?, 'mg', 's', 'b', ?, 1)", id, audience);
  for (const [id, m, email, status] of [['r1', 'm1', 'a@x.de', 'sent'], ['r2', 'm2', 'b@x.de', 'sent'], ['r3', 'm3', 'a@x.de', 'sent'], ['r4', 'm3', 'b@x.de', 'failed'], ['r5', 'm3', 'c@x.invalid', 'sent']])
    await run("INSERT INTO mailing_recipients (id, mailing_id, con_id, email, status, created_ms, sent_ms) VALUES (?, ?, 'mg', ?, ?, 1, ?)", id, m, email, status, ms);
  // zwei Personen teilen sich eine Zugangs-Mail, eine dritte hat ihre eigene; 2 = gelöscht (keine Zeit)
  await mkReg('mg', 'z', 'confirmed', ms, [{ stay: 'day', days: [] }, { stay: 'day', days: [] }, { stay: 'day', days: [] }], { email: 'fam@x.de' });
  await run("UPDATE registrants SET email = 'eigen@x.de' WHERE id = 'zp2'");
  await mkReg('mg', 'y', 'confirmed', ms, [{ stay: 'day', days: [] }], { email: 'alt@x.de' });
  for (const [r, g, sent] of [['zp0', 'z', ms], ['zp1', 'z', ms], ['zp2', 'z', ms], ['yp0', 'y', 2]] as const) await run('INSERT INTO access_mails (registrant_id, registration_id, sent_ms) VALUES (?, ?, ?)', r, g, sent);
  await run("INSERT INTO invoices (id, con_id, con_name, number, year, seq, issued_ms, total, data, sent_ms, sent_to, created_ms) VALUES ('v1', 'mg', 'x', 'R1', 2026, 1, 1, 1, '{}', ?, 'a@x.de', 1)", ms);
  const mig = (env as any).TEST_MIGRATIONS.find((m: any) => m.name.startsWith('0076'));
  for (const q of mig.queries.slice(1)) await run(q);
  const got = (await DB().prepare("SELECT day, con_id, kind, n FROM mail_stats WHERE kind != 'start' ORDER BY kind, day").all()).results;
  expect(got).toEqual([
    { day: d, con_id: 'mg', kind: 'einladung', n: 1 }, { day: '2026-05-05', con_id: 'mg', kind: 'erinnerung', n: 1 }, { day: d, con_id: 'mg', kind: 'rechnung', n: 1 },
    { day: d, con_id: 'mg', kind: 'rundmail', n: 1 }, { day: d, con_id: 'mg', kind: 'zugang', n: 2 }, { day: d, con_id: 'mg', kind: 'zusage', n: 2 },
  ]);
  const s = await statistik(env as any, null);
  expect(s.mails.total).toBe(8);
  expect(s.mails.since).toBe(new Date().toISOString().slice(0, 10));
  // Ohne Startzeile (Sicherung von früher zurückgespielt): ab der ersten gezählten Mail, nicht „seit heute“
  await DB().prepare("DELETE FROM mail_stats WHERE kind = 'start'").run(); await DB().prepare("INSERT INTO mail_stats (day, con_id, kind, n) VALUES ('2020-02-03', '', 'sonstige', 1)").run();
  expect((await statistik(env as any, null)).mails.since).toBe('2020-02-03');
});
