import { expect, it } from 'vitest';
import { C, DB, day, call, konten, kostenlos } from './hilfen-konto';
import { con as setupCon } from './hilfen-anmeldung';

/* „Daten nach der Con“: Die vier Schritte dürfen in jeder Reihenfolge laufen – ohne Fehler, ohne Reste und ohne dass Gelöschtes wiederkommt. */
const PATH: Record<string, string> = { '1': 'sensibel', '2': 'nachrichten', '3': 'anmeldungen', '4': 'pinnwand' };
const perms = (a: string[]): string[][] => (a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(r => [x, ...r])));
const weg = (slug: string, no: string, token: string) => call('c/' + slug + '/orga/datenschutz/' + PATH[no], { confirm: 'LÖSCHEN' }, { token });
let admin = '';

it('Mit Konten: nach „Anmeldedaten“ wird die Pinnwand nicht öffentlich, nach „Pinnwand-Daten“ legt sich niemand neu an', async () => {
  admin = await setupCon(kostenlos);
  const [anna] = await konten(admin, ['Anna', 'Ben']);
  const conId = (await DB().prepare("SELECT id FROM cons WHERE slug = 'qa-con'").first()).id;
  const people = async () => (await DB().prepare('SELECT COUNT(*) AS n FROM people WHERE con_id = ?').bind(conId).first()).n;
  expect((await call(C + 'board')).status, 'geschlossen, solange es Anmeldungen gibt').toBeGreaterThanOrEqual(400);
  await DB().prepare('UPDATE cons SET first_day = ?, last_day = ? WHERE id = ?').bind(day(-3), day(-2), conId).run(); // Con ist vorbei, noch nicht archiviert
  expect(await people()).toBe(2);

  // 4 vor 3: Wer sich danach mit Konto anmeldet, wird nicht wieder angelegt – weder selbst noch durch die Orga
  expect((await weg('qa-con', '4', admin)).status).toBe(200);
  expect(await people()).toBe(0);
  const login = await call(C + 'konto/login', { username: anna.username, password: anna.password });
  expect([login.status, !!login.data.person]).toEqual([200, false]);
  expect(login.data.notHere).toMatch(/vorbei.*gelöscht/);
  expect((await call(C + 'konto/sitzung', {}, { account: anna.account })).data.notHere).toMatch(/gelöscht/);
  const reg = (await call(C + 'orga/anmeldung/liste', undefined, { token: admin })).data.registrations[0].id;
  expect((await call(C + 'orga/anmeldung/reg/' + reg + '/zugang', {}, { token: admin })).status).toBe(410);
  expect((await call(C + 'orga/people/create', { name: 'Neu Person', pin: '4826' }, { token: admin })).status).toBe(410);
  expect(await people()).toBe(0);

  // 3: „automatisch“ geschlossene Pinnwand bleibt für Außenstehende zu, neu eintragen geht nicht
  expect((await weg('qa-con', '3', admin)).status).toBe(200);
  expect((await call(C + 'board')).status, 'Pinnwand ohne Anmeldung').toBeGreaterThanOrEqual(400);
  expect((await call(C + 'identify', { name: 'Fremde Person', pin: '4826' })).status).toBeGreaterThanOrEqual(400);
  expect(await people()).toBe(0);

  // Con nachträglich verlängert (Ende liegt wieder in der Zukunft): alles geht wieder wie gewohnt
  await DB().prepare('UPDATE cons SET last_day = ? WHERE id = ?').bind(day(3), conId).run();
  expect((await call(C + 'orga/people/create', { name: 'Neu Person', pin: '4826' }, { token: admin })).status).toBe(201);
});

it('Nach „Private Nachrichten“ lassen sich nach der Con keine neuen schreiben; vor dem Ende gelöschte Testnachrichten ändern nichts', async () => {
  await call('cons', { name: 'Still', slug: 'still', firstDay: day(-1), lastDay: day(1), startTime: '10:00', endTime: '18:00', status: 'active' }, { token: admin });
  const K = 'c/still/', conId = (await DB().prepare("SELECT id FROM cons WHERE slug = 'still'").first()).id;
  const id = async (n: string) => (await call(K + 'identify', { name: n + ' Test', pin: '4826' })).data;
  const a = await id('Ada'), b = await id('Bob'), dm = () => call(K + 'dm', { toId: b.person.id, text: 'Hallo' }, { person: a.token });
  await weg('still', '2', admin); // während der Con (Testdaten): Schreiben geht weiter
  expect((await dm()).status).toBeLessThan(300);
  // Con vorbei; gelöscht wurde davor (Testnachrichten)
  await DB().prepare("UPDATE cons SET first_day = ?, last_day = ?, settings = json_set(settings, '$.messagesPurgedMs', ?) WHERE id = ?").bind(day(-3), day(-2), Date.now() - 4 * 864e5, conId).run();
  expect((await dm()).status).toBeLessThan(300);
  expect((await weg('still', '2', admin)).data.messages.direct).toBe(0);
  const zu = await dm();
  expect([zu.status, zu.data.error]).toEqual([410, expect.stringMatching(/privaten Nachrichten sind gelöscht/)]);
});

it('Alle 24 Reihenfolgen: kein Fehler, am Ende ist überall dasselbe weg und dasselbe noch da (auch Zahlungsunterlagen und Kennzahlen)', async () => {
  const T = { token: admin }, D = DB(), first = day(-3), last = day(-2), now = Date.now(), ergebnis = new Map<string, string[]>();
  let nr = 0;
  for (const order of perms(['1', '2', '3', '4'])) {
    const slug = 'folge-' + order.join(''), n = ++nr, x = (s: string) => s + '-' + slug;
    await call('cons', { name: 'Folge', slug, firstDay: day(20), lastDay: day(21), startTime: '10:00', endTime: '18:00', status: 'active' }, T);
    const con = (await D.prepare('SELECT id FROM cons WHERE slug = ?').bind(slug).first()).id;
    await D.prepare('UPDATE cons SET first_day = ?, last_day = ? WHERE id = ?').bind(first, last, con).run();
    const reg = (id: string, ok: number) => D.prepare(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, mail_token_hash, status, note, amount, paid_ms, paid_amount, booking_details, invite_ok, consent_ms, created_ms, updated_ms, status_ms, access_sent_ms)
      VALUES (?, ?, ?, ?, ?, ?, 'confirmed', 'Rollstuhl', 2500, ?, 2500, '{"method":"PayPal"}', ?, ?, ?, ?, ?, 2)`).bind(x(id), con, ok + 1, id + n + '@example.org', x('tok' + id), x('mail' + id), now, ok, now, now, now, now);
    const gast = (id: string, r: string, p: string) => D.prepare(`INSERT INTO registrants (id, registration_id, con_id, first_name, last_name, stay, days, meals, diet, allergies, username_wish, person_id)
      VALUES (?, ?, ?, ?, 'Test', 'day', ?, 1, 'veg', 'Nüsse', 'wunsch', ?)`).bind(x(id), x(r), con, id, JSON.stringify([first]), x(p));
    const mensch = (id: string) => D.prepare('INSERT INTO people (id, con_id, name, name_key, created_ms) VALUES (?, ?, ?, ?, ?)').bind(x(id), con, id, id, now);
    await D.batch([mensch('p1'), mensch('p2'), reg('r1', 1), reg('r2', 0), gast('g1', 'r1', 'p1'), gast('g2', 'r2', 'p2'),
      D.prepare("INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, max_players, host_id, created_ms, explain_need, explainer_id) VALUES (?, ?, ?, '14:00', ?, 120, 'Azul', 'Saal', 4, ?, ?, 1, ?)").bind(x('t'), con, first, now - 2 * 864e5, x('p1'), now, x('p2')),
      D.prepare("INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, 'player', '', 'self', ?)").bind(x('s'), x('t'), x('p1'), now),
      D.prepare('INSERT INTO table_messages (id, table_id, person_id, text, created_ms) VALUES (?, ?, ?, ?, ?)').bind(x('tm'), x('t'), x('p1'), 'Hallo', now),
      D.prepare('INSERT INTO direct_messages (id, con_id, from_id, to_id, text, created_ms) VALUES (?, ?, ?, ?, ?, ?)').bind(x('dm'), con, x('p1'), x('p2'), 'privat', now),
      D.prepare("INSERT INTO market_items (id, con_id, seller_id, title, created_ms, updated_ms) VALUES (?, ?, ?, 'Catan', ?, ?)").bind(x('mi'), con, x('p1'), now, now),
      D.prepare('INSERT INTO market_messages (id, item_id, buyer_id, from_id, text, created_ms) VALUES (?, ?, ?, ?, ?, ?)').bind(x('mm'), x('mi'), x('p2'), x('p2'), 'Noch da?', now),
      D.prepare('INSERT INTO person_sessions (token_hash, person_id, con_id, created_ms, last_ms) VALUES (?, ?, ?, ?, ?)').bind(x('ps'), x('p1'), con, now, now),
      D.prepare("INSERT INTO push_subs (endpoint, token_hash, person_id, con_id, p256dh, auth, created_ms) VALUES (?, ?, ?, ?, 'k', 'a', ?)").bind('https://fcm.googleapis.com/fcm/send/' + slug, x('ps'), x('p1'), con, now),
      D.prepare("INSERT INTO meal_polls (id, con_id, title, created_ms) VALUES (?, ?, 'Pizza', ?)").bind(x('mp'), con, now),
      D.prepare("INSERT INTO meal_entries (poll_id, person_id, diet, note, updated_ms) VALUES (?, ?, 'veg', 'Laktose', ?)").bind(x('mp'), x('p1'), now),
      D.prepare("INSERT INTO cook_entries (id, con_id, day, meal, kind, who, name, created_ms) VALUES (?, ?, ?, 'abend', 'kochen', ?, 'g1', ?)").bind(x('c1'), con, first, 'r:' + x('g1'), now),
      D.prepare("INSERT INTO cook_entries (id, con_id, day, meal, kind, who, name, created_ms) VALUES (?, ?, ?, 'abend', 'kochen', ?, 'p1', ?)").bind(x('c2'), con, first, 'p:' + x('p1'), now)]);
    const cooks = async () => (await D.prepare('SELECT who FROM cook_entries WHERE con_id = ? ORDER BY who').bind(con).all()).results.map((c: any) => c.who.slice(0, 1)).join('');
    for (const [i, no] of order.entries()) {
      const r = await weg(slug, no, admin);
      expect([slug, no, r.status, r.data.error]).toEqual([slug, no, 200, undefined]);
      // Kochangaben aus der Anmeldung gehören zu 3, die von der Pinnwand zu 4
      const done = order.slice(0, i + 1);
      expect(slug + ':' + await cooks()).toBe(slug + ':' + (done.includes('4') ? '' : 'p') + (done.includes('3') ? '' : 'r'));
    }
    const zahl: Record<string, number> = {};
    for (const t of ['people', 'game_tables', 'direct_messages', 'market_items', 'push_subs', 'cook_entries', 'registrations', 'registrants', 'payment_records'])
      zahl[t] = (await D.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE con_id = ?`).bind(con).first()).n;
    zahl.chat = (await D.prepare('SELECT COUNT(*) AS n FROM table_messages WHERE table_id = ?').bind(x('t')).first()).n;
    zahl.essen = (await D.prepare('SELECT COUNT(*) AS n FROM meal_entries WHERE poll_id = ?').bind(x('mp')).first()).n;
    const rest = await D.prepare(`SELECT r.status, r.note, r.amount, r.paid_ms, r.booking_details, r.mail_token_hash, p.first_name, p.days, p.diet, p.allergies, p.username_wish, p.person_id
      FROM registrations r JOIN registrants p ON p.registration_id = r.id WHERE r.con_id = ?`).bind(con).all();
    const kz = await D.prepare('SELECT regs, board FROM con_kennzahlen WHERE con_id = ?').bind(con).first();
    const o = (await call('c/' + slug + '/orga/datenschutz', undefined, T)).data;
    expect([o.regs.open, o.sensitive.persons, o.sensitive.notes, o.sensitive.polls, o.messages.chat, o.messages.direct, o.messages.market, o.messages.push, o.board.people, o.board.tables]).toEqual(Array(10).fill(0));
    const k = JSON.stringify({ zahl, rest: rest.results, regs: JSON.parse(kz.regs), board: JSON.parse(kz.board) });
    ergebnis.set(k, [...(ergebnis.get(k) || []), order.join('')]);
  }
  expect([...ergebnis.values()].map(v => v.length), [...ergebnis.entries()].map(([k, v]) => v.join(',') + ' ' + k).join('\n')).toEqual([24]);
  const e = JSON.parse([...ergebnis.keys()][0]);
  expect(e.zahl).toEqual({ people: 0, game_tables: 0, direct_messages: 0, market_items: 0, push_subs: 0, cook_entries: 0, registrations: 1, registrants: 1, payment_records: 2, chat: 0, essen: 0 });
  expect(e.rest).toEqual([{ status: 'purged', note: '', amount: 0, paid_ms: null, booking_details: null, mail_token_hash: null, first_name: 'g1', days: '[]', diet: 'normal', allergies: '', username_wish: '', person_id: null }]);
  expect(e.regs.persons).toBe(2);
  expect(e.board.tables).toBe(1);
}, 60_000);
