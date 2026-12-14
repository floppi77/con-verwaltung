import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; person?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.70' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Daten nach der Con löschen: nur Admin, auch vor dem Ende möglich; Einladungs-Adressen bleiben, alles andere weg; Pinnwand leer', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Alt', slug: 'alt', firstDay: day(5), lastDay: day(6), startTime: '10:00', endTime: '18:00' } })).data.token;
  const C = 'c/alt/', T = { token: admin }, DB = (env as any).DB;
  await call('cons/status', { slug: 'alt', status: 'active' }, T); await (env as any).DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('false')) WHERE slug = ?").bind('alt').run(); // offene Pinnwand (Name + PIN)
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: true, dayGuests: 'optional', veg: true }, prices: { dayGuest: 1000 } }, T);
  const p = (f: string, x: Record<string, unknown> = {}) => ({ firstName: f, lastName: 'Muster', stay: 'day', days: [day(5)], meals: true, diet: 'veg', allergies: 'Nüsse', ...x });
  const a = await call(C + 'anmeldung', { email: 'a@example.org', persons: [p('Anna'), p('Ben', { email: 'ben@example.org' })], note: 'spät', inviteOk: true });
  await call(C + 'anmeldung', { email: 'c@example.org', persons: [p('Cleo')], inviteOk: false });
  const me = (await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).data;
  await call(C + 'anmeldung/pinnwand', { personId: me.persons[0].id, name: 'Anna M.', pin: '5927' }, { reg: a.data.token });

  // vor dem Ende: Übersicht meldet es (Oberfläche warnt), Löschen selbst wäre möglich (siehe zweiter Test)
  expect((await call(C + 'orga/datenschutz', undefined, T)).data).toMatchObject({ ended: false, regs: { total: 2, keep: 1 }, board: { people: 1 } });
  // Con liegt jetzt in der Vergangenheit
  await DB.prepare('UPDATE cons SET first_day = ?, last_day = ? WHERE slug = ?').bind(day(-6), day(-5), 'alt').run();
  expect((await call(C + 'orga/datenschutz/anmeldungen', { confirm: 'nein' }, T)).data.error).toMatch(/LÖSCHEN/);
  // nur Admin (Orga-Link reicht nicht)
  const key = (await call(C + 'orga/keys', { label: 'Helfer' }, T)).data.key;
  const orgaTok = (await call(C + 'orga/login', { key })).data.token;
  expect((await call(C + 'orga/datenschutz/anmeldungen', { confirm: 'LÖSCHEN' }, { token: orgaTok })).status).toBe(403);

  const r = await call(C + 'orga/datenschutz/anmeldungen', { confirm: 'LÖSCHEN' }, T);
  expect(r.status).toBe(200);
  expect(r.data.regs).toMatchObject({ total: 1, keep: 1 });
  expect(r.data.regs.purgedMs).toBeGreaterThan(0);
  const regs = (await DB.prepare("SELECT r.email, r.note, r.amount, p.first_name, p.last_name, p.allergies, p.diet, p.days, p.person_id FROM registrations r JOIN registrants p ON p.registration_id = r.id WHERE r.con_id = (SELECT id FROM cons WHERE slug = 'alt')").all()).results;
  expect(regs).toEqual([{ email: 'a@example.org', note: '', amount: 0, first_name: 'Anna', last_name: 'Muster', allergies: '', diet: 'normal', days: '[]', person_id: null }]);
  // Übrige Zeilen zählen nirgends mehr als angemeldet (Liste, Plätze, Rundmail) – nur noch Einladungs-Quelle
  const after = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  expect(after.registrations).toHaveLength(0);
  expect(after.summary.persons.confirmed).toBe(0);
  expect((await call(C + 'orga/rundmail', undefined, T)).data.counts.all).toBe(0);
  // „Meine Anmeldung“-Link gilt nicht mehr
  expect((await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).status).toBeGreaterThanOrEqual(400);

  // Pinnwand-Daten
  expect((await call(C + 'board')).data.tables).toBeDefined();
  const b = await call(C + 'orga/datenschutz/pinnwand', { confirm: 'löschen' }, T);
  expect(b.data.board).toMatchObject({ people: 0, tables: 0 });
  expect(b.data.board.purgedMs).toBeGreaterThan(0);
  expect((await DB.prepare("SELECT COUNT(*) AS n FROM person_sessions WHERE con_id = (SELECT id FROM cons WHERE slug = 'alt')").first()).n).toBe(0);

  // Die Adresse taugt weiter als Einladungs-Quelle für eine neue Con
  expect((await call('cons', { name: 'Neu', slug: 'neue-con', firstDay: day(60), lastDay: day(61), startTime: '10:00', endTime: '18:00' }, T)).status).toBeLessThan(300);
  const invR = await call('c/neue-con/orga/einladungen', undefined, T), inv = invR.data;
  expect(inv.sources.find((s: any) => s.slug === 'alt')).toMatchObject({ open: 1 });
});

it('Testdaten vor der Con löschen: Pinnwand leeren geht auch, wenn die Con noch kommt', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
  const T = { token: admin };
  await call('cons', { name: 'Bald', slug: 'bald', firstDay: day(30), lastDay: day(31), startTime: '10:00', endTime: '18:00' }, T);
  await call('cons/status', { slug: 'bald', status: 'active' }, T); await (env as any).DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('false')) WHERE slug = ?").bind('bald').run(); // offene Pinnwand (Name + PIN)
  await call('c/bald/identify', { name: 'Test Person', pin: '6148' });
  const before = (await call('c/bald/orga/datenschutz', undefined, T)).data;
  expect(before).toMatchObject({ ended: false, board: { people: 1 } });
  expect((await call('c/bald/orga/datenschutz/pinnwand', { confirm: 'nein' }, T)).status).toBe(400);
  const r = await call('c/bald/orga/datenschutz/pinnwand', { confirm: 'LÖSCHEN' }, T);
  expect(r.status).toBe(200);
  expect(r.data.board.people).toBe(0);
});

it('Sensible Daten und private Nachrichten getrennt löschen: Anmeldungen, Tische und Personen bleiben', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
  const T = { token: admin }, DB = (env as any).DB, C = 'c/sensibel/';
  await call('cons', { name: 'Sensibel', slug: 'sensibel', firstDay: day(-4), lastDay: day(-3), startTime: '10:00', endTime: '18:00', status: 'active' }, T);
  const con = (await DB.prepare("SELECT id FROM cons WHERE slug = 'sensibel'").first()).id;
  await DB.prepare("UPDATE cons SET first_day = ?, last_day = ? WHERE id = ?").bind(day(20), day(21), con).run(); // zum Anmelden kurz in die Zukunft
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: true, dayGuests: 'optional', veg: true }, prices: { dayGuest: 1000 } }, T);
  const reg = await call(C + 'anmeldung', { email: 's@example.org', inviteOk: false, note: 'Ich brauche einen Platz nah am Ausgang', persons: [{ firstName: 'Sina', lastName: 'Sens', stay: 'day', days: [day(20)], meals: true, diet: 'vegan', allergies: 'Erdnüsse' }] });
  expect(reg.status).toBe(201);
  await DB.prepare("UPDATE cons SET first_day = ?, last_day = ? WHERE id = ?").bind(day(-4), day(-3), con).run();
  await DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('false')) WHERE id = ?").bind(con).run();
  // Pinnwand: zwei Personen, ein Tisch, Chat, Direktnachricht, Flohmarkt, Push, Essensabfrage
  const a = (await call(C + 'identify', { name: 'Ali Alpha', pin: '4826' })).data, b = (await call(C + 'identify', { name: 'Bea Beta', pin: '5927' })).data;
  const now = Date.now(), tab = crypto.randomUUID(), item = crypto.randomUUID(), poll = crypto.randomUUID();
  const sess = (await DB.prepare('SELECT token_hash FROM person_sessions WHERE person_id = ?').bind(a.person.id).first()).token_hash;
  await DB.batch([
    DB.prepare("INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, max_players, host_id, created_ms) VALUES (?, ?, ?, '14:00', ?, 120, 'Azul', '', 4, ?, ?)").bind(tab, con, day(-4), now, a.person.id, now),
    DB.prepare('INSERT INTO table_messages (id, table_id, person_id, text, created_ms) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), tab, a.person.id, 'Hallo Tisch', now),
    DB.prepare('INSERT INTO table_reads (table_id, person_id, read_ms) VALUES (?, ?, ?)').bind(tab, b.person.id, now),
    DB.prepare('INSERT INTO direct_messages (id, con_id, from_id, to_id, text, created_ms) VALUES (?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), con, a.person.id, b.person.id, 'privat', now),
    DB.prepare("INSERT INTO market_items (id, con_id, seller_id, title, created_ms, updated_ms) VALUES (?, ?, ?, 'Catan', ?, ?)").bind(item, con, a.person.id, now, now),
    DB.prepare('INSERT INTO market_messages (id, item_id, buyer_id, from_id, text, created_ms) VALUES (?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), item, b.person.id, b.person.id, 'Noch da?', now),
    DB.prepare("INSERT INTO push_subs (endpoint, token_hash, person_id, con_id, p256dh, auth, created_ms) VALUES ('https://fcm.googleapis.com/fcm/send/1', ?, ?, ?, 'k', 'a', ?)").bind(sess, a.person.id, con, now),
    DB.prepare("INSERT INTO meal_polls (id, con_id, title, created_ms) VALUES (?, ?, 'Pizza', ?)").bind(poll, con, now),
    DB.prepare("INSERT INTO meal_entries (poll_id, person_id, diet, note, updated_ms) VALUES (?, ?, 'veg', 'Laktose', ?)").bind(poll, a.person.id, now),
  ]);
  const o = (await call(C + 'orga/datenschutz', undefined, T)).data;
  expect(o.sensitive).toMatchObject({ persons: 1, notes: 1, polls: 1, purgedMs: 0 });
  expect(o.messages).toMatchObject({ chat: 1, direct: 1, market: 1, push: 1, purgedMs: 0 });
  // nur Admin, mit Bestätigung
  const key = (await call(C + 'orga/keys', { label: 'Helfer' }, T)).data.key;
  const orga = { token: (await call(C + 'orga/login', { key })).data.token };
  expect((await call(C + 'orga/datenschutz/sensibel', { confirm: 'LÖSCHEN' }, orga)).status).toBe(403);
  expect((await call(C + 'orga/datenschutz/sensibel', { confirm: 'ja' }, T)).status).toBe(400);

  const s = (await call(C + 'orga/datenschutz/sensibel', { confirm: 'LÖSCHEN' }, T)).data;
  expect(s.sensitive).toMatchObject({ persons: 0, notes: 0, polls: 0 });
  expect(s.sensitive.purgedMs).toBeGreaterThan(0);
  expect(await DB.prepare("SELECT p.first_name, p.allergies, p.diet, p.meals, r.note, r.email FROM registrants p JOIN registrations r ON r.id = p.registration_id WHERE p.con_id = ?").bind(con).first())
    .toEqual({ first_name: 'Sina', allergies: '', diet: 'normal', meals: 1, note: '', email: 's@example.org' });
  expect(await DB.prepare('SELECT diet, note FROM meal_entries WHERE poll_id = ?').bind(poll).first()).toEqual({ diet: 'normal', note: '' });
  expect(s.messages.chat).toBe(1); // Nachrichten unberührt

  const m = (await call(C + 'orga/datenschutz/nachrichten', { confirm: 'LÖSCHEN' }, T)).data;
  expect(m.messages).toMatchObject({ chat: 0, direct: 0, market: 0, push: 0 });
  expect(m.messages.purgedMs).toBeGreaterThan(0);
  expect((await DB.prepare('SELECT COUNT(*) AS n FROM table_reads WHERE table_id = ?').bind(tab).first()).n).toBe(0);
  expect(m.board).toMatchObject({ people: 2, tables: 1 }); // Personen und Tische bleiben
  expect(m.regs.total).toBe(1);
  expect((await DB.prepare('SELECT COUNT(*) AS n FROM market_items WHERE id = ?').bind(item).first()).n).toBe(1);
  // steht im Protokoll
  const log = (await DB.prepare("SELECT action FROM audit_log WHERE con_id = ? AND area = 'Daten nach der Con' ORDER BY id").bind(con).all()).results.map((x: any) => x.action);
  expect(log).toEqual(['Sensible Daten gelöscht', 'Private Nachrichten gelöscht']);
});

it('Nach „Sensible Daten löschen“ geht die Abrechnung weiter: bezahlt, Betrag, Zimmer, Stornieren, Rückzahlung', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
  const T = { token: admin }, DB = (env as any).DB, C = 'c/abrechnung/';
  await call('cons', { name: 'Abrechnung', slug: 'abrechnung', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '13:00', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'AB', dayGuests: true, overnight: true, admission: 'auto', roomChoice: false, genderDiverse: false, prices: { dayGuest: 1000, night: 2000 } }, T);
  const lt = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 2, priceNight: 2000, priceNightMeals: 0 }, T)).data;
  const r = await call(C + 'anmeldung', { email: 'ue@example.org', inviteOk: false, persons: [
    { firstName: 'Uwe', lastName: 'Über', stay: 'night', days: [day(20), day(21)], gender: 'm', smoker: 'ja', roommateWish: 'Ute Über', allergies: 'Soja', diet: 'veg', meals: true },
    { firstName: 'Ute', lastName: 'Über', stay: 'night', days: [day(20), day(21)], gender: 'w', smoker: 'nein', meals: true }] });
  expect(r.status).toBe(201);
  const list = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0];
  const before = await list();
  expect((await call(C + 'orga/datenschutz/sensibel', { confirm: 'LÖSCHEN' }, T)).status).toBe(200);
  const reg = await list();
  expect(reg.persons.map((p: any) => [p.gender, p.smoker, p.allergies, p.roommateWish, p.diet])).toEqual([['', '', '', '', 'normal'], ['', '', '', '', 'normal']]);
  expect(reg.amount).toBe(before.amount);
  expect(reg.persons.map((p: any) => p.days)).toEqual(before.persons.map((p: any) => p.days));
  const room = (await DB.prepare('SELECT id FROM lodgings WHERE con_id = (SELECT id FROM cons WHERE slug = ?) LIMIT 1').bind('abrechnung').first()).id;
  expect((await call(C + 'orga/anmeldung/person/' + reg.persons[0].id + '/zimmer', { lodgingId: room }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/reg/' + reg.id, { paid: true }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/reg/' + reg.id, { amountOverride: 9000 }, T)).status).toBe(200);
  expect((await call('c/abrechnung/anmeldung/meine', undefined, { reg: r.data.token })).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/reg/' + reg.id, { status: 'cancelled' }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/reg/' + reg.id, { refunded: true, refundAmount: 4000 }, T)).status).toBe(200);
  expect(await DB.prepare('SELECT status, paid_ms > 0 AS paid, amount_override, refund_amount FROM registrations WHERE id = ?').bind(reg.id).first())
    .toEqual({ status: 'cancelled', paid: 1, amount_override: 9000, refund_amount: 4000 });
  expect(lt).toBeDefined();
});

it('Automatisch löschen: je Schritt X Tage nach der Con, Einschalten nur mit LÖSCHEN, läuft einmal im Zeitplan', async () => {
  const { autoPurge } = await import('../src/purge');
  const admin = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
  await call('cons', { name: 'Auto', slug: 'automatik', firstDay: day(5), lastDay: day(6), startTime: '10:00', endTime: '18:00', status: 'active' }, { token: admin });
  const C = 'c/automatik/', T = { token: admin }, DB = (env as any).DB;
  await call('cons/status', { slug: 'automatik', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: true, dayGuests: 'optional', veg: true }, prices: { dayGuest: 1000 } }, T);
  const su = await call(C + 'anmeldung', { email: 'a@example.org', persons: [{ firstName: 'Anna', lastName: 'Muster', stay: 'day', days: [day(5)], meals: true, diet: 'veg', allergies: 'Nüsse' }], note: 'Rollstuhl', inviteOk: false });
  expect(su.status).toBe(201);

  // Einschalten: ohne LÖSCHEN abgelehnt, falsche Frist abgelehnt, Orga-Link darf nicht
  expect((await call(C + 'orga/datenschutz/automatik', { step: 'sensitive', days: 7 }, T)).data.error).toMatch(/LÖSCHEN/);
  expect((await call(C + 'orga/datenschutz/automatik', { step: 'sensitive', days: 5, confirm: 'LÖSCHEN' }, T)).status).toBe(400);
  const key = (await call(C + 'orga/keys', { label: 'Helfer' }, T)).data.key;
  const orgaTok = (await call(C + 'orga/login', { key })).data.token;
  expect((await call(C + 'orga/datenschutz/automatik', { step: 'sensitive', days: 7, confirm: 'LÖSCHEN' }, { token: orgaTok })).status).toBe(403);
  let r = await call(C + 'orga/datenschutz/automatik', { step: 'sensitive', days: 7, confirm: 'LÖSCHEN' }, T);
  expect(r.status).toBe(200);
  expect(r.data.auto.sensitive.days).toBe(7);
  expect(r.data.auto.sensitive.atMs).toBe(r.data.endMs + 7 * 864e5);
  r = await call(C + 'orga/datenschutz/automatik', { step: 'messages', days: 1, confirm: 'LÖSCHEN' }, T);
  // Ausschalten braucht keine Bestätigung
  r = await call(C + 'orga/datenschutz/automatik', { step: 'messages', days: 0 }, T);
  expect(r.data.auto.messages).toBeNull();

  // Pinnwand vor der Con geleert (Testdaten) – die Automatik läuft trotzdem nach der Con
  expect((await call(C + 'orga/datenschutz/pinnwand', { confirm: 'LÖSCHEN' }, T)).status).toBe(200);
  expect((await call(C + 'orga/datenschutz/automatik', { step: 'board', days: 3, confirm: 'LÖSCHEN' }, T)).status).toBe(200);
  // Noch nicht fällig: nichts passiert
  expect(await autoPurge(env as any)).toEqual([]);
  // 8 Tage nach der Con: sensible Daten weg, einmalig
  await DB.prepare('UPDATE cons SET first_day = ?, last_day = ? WHERE slug = ?').bind(day(-9), day(-8), 'automatik').run();
  await DB.prepare("UPDATE cons SET settings = json_set(settings, '$.boardPurgedMs', ?) WHERE slug = 'automatik'").bind(Date.now() - 20 * 864e5).run(); // war vor der Con
  expect(await autoPurge(env as any)).toEqual(['Auto: Sensible Daten', 'Auto: Pinnwand-Daten']);
  const p = await DB.prepare("SELECT allergies, diet FROM registrants WHERE con_id = (SELECT id FROM cons WHERE slug = 'automatik')").first();
  expect(p).toMatchObject({ allergies: '', diet: 'normal' });
  expect((await call(C + 'orga/datenschutz', undefined, T)).data.sensitive.purgedMs).toBeGreaterThan(0);
  expect(await autoPurge(env as any)).toEqual([]);
  // Im Protokoll als System
  const log = await DB.prepare("SELECT action FROM audit_log WHERE action LIKE '%automatisch gelöscht%'").first();
  expect(log?.action).toMatch(/Sensible Daten automatisch gelöscht \(7 Tage nach der Con\)/);
});
