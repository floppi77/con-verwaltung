import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { t } from '../src/i18n/i18n';

/* Orga-Cockpit (Plan 1): Zahlen je Modul, „Zu erledigen“ aus Prüfregeln und Betrieb, Löschschritte nur für Admins nach der Con. */
const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.244' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = () => (env as any).DB;

it('Überblick: Kacheln, Zu erledigen, nach der Con die offenen Löschschritte', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Testverein', password: 'geheim-genug-123',
    con: { name: 'Cockpit', slug: 'cockpit', firstDay: day(-1), lastDay: day(1), startTime: '00:00', endTime: '23:59' } })).data.token;
  const T = { token: admin }, C = 'c/cockpit/';
  expect((await call(C + 'orga/ueberblick')).status).toBe(401);
  const con = (await DB().prepare("SELECT id FROM cons WHERE slug = 'cockpit'").first()).id, now = Date.now();
  await DB().prepare('INSERT OR REPLACE INTO reg_settings (con_id, data, updated_ms) VALUES (?, ?, ?)').bind(con, JSON.stringify({ enabled: true, overnight: true, dayGuests: true }), now).run();

  // Anmeldungen: zu entscheiden, zugesagt offen (30 €), zugesagt bezahlt, Warteliste
  const reg = async (ref: number, status: string, amount: number, paid: boolean, persons: { stay: string; inMs?: number }[]) => {
    const id = crypto.randomUUID();
    await DB().prepare(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, amount, paid_ms, consent_ms, created_ms, updated_ms, status_ms, access_sent_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, con, ref, 'p' + ref + '@example.org', 'h' + ref, status, amount, paid ? now : null, now, now, now, now, now).run();
    for (const [i, p] of persons.entries()) await DB().prepare(`INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, stay, checked_in_ms)
      VALUES (?, ?, ?, ?, 'P', 'Q', ?, ?)`).bind(crypto.randomUUID(), id, con, i, p.stay, p.inMs ?? null).run();
  };
  await reg(1, 'pending', 3000, false, [{ stay: 'day' }]);
  await reg(2, 'confirmed', 3000, false, [{ stay: 'night' }, { stay: 'day', inMs: now }]);
  await reg(3, 'confirmed', 2000, true, [{ stay: 'day' }]);
  await reg(4, 'waitlist', 2000, false, [{ stay: 'day' }]);
  // ein Zimmer mit 2 Plätzen, eine aktive Essensabfrage, heute ein Tisch mit 1 von 4 Plätzen, zwei fehlgeschlagene Rundmails
  await DB().prepare("INSERT INTO lodging_types (id, con_id, name, short, beds, sort) VALUES ('t1', ?, 'Doppelzimmer', 'DZ', 2, 0)").bind(con).run();
  await DB().prepare("INSERT INTO lodgings (id, con_id, type_id, label, label_key, sort) VALUES ('l1', ?, 't1', 'DZ 1', 'dz 1', 0)").bind(con).run();
  await DB().prepare("INSERT INTO meal_polls (id, con_id, title, created_ms) VALUES ('m1', ?, 'Pizza', ?)").bind(con, now).run();
  await DB().prepare("INSERT INTO people (id, con_id, name, name_key, nickname, pin_hash, pin_salt, created_ms) VALUES ('h1', ?, 'Hans Ho.', 'hans ho', '', 'x', 'y', ?)").bind(con, now).run();
  await DB().prepare("INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, max_players, host_id, created_ms) VALUES ('g1', ?, ?, '14:00', ?, 60, 'Azul', 'Saal', 4, 'h1', ?)").bind(con, day(0), now, now).run();
  await DB().prepare("INSERT INTO seats (id, table_id, person_id, kind, created_ms) VALUES ('s1', 'g1', 'h1', 'player', ?)").bind(now).run();
  await DB().prepare("INSERT INTO mailings (id, con_id, subject, body, audience, created_ms) VALUES ('rm1', ?, 'Hallo', 'Text', 'all', ?)").bind(con, now).run();
  for (const e of ['a', 'b']) await DB().prepare("INSERT INTO mailing_recipients (id, mailing_id, con_id, email, status, created_ms) VALUES (?, 'rm1', ?, ?, 'failed', ?)").bind('r' + e, con, e + '@example.org', now).run();

  const o = (await call(C + 'orga/ueberblick', undefined, T)).data;
  expect(o.during).toBe(true);
  expect(o.regs, 'Plätze zählen Personen (2 Anmeldungen, 3 Personen)').toEqual({ pending: 1, places: 3, waiting: 1 });
  expect(o.pay).toEqual({ open: 1, sum: 3000 });
  expect(o.rooms).toEqual({ noRoom: 1, beds: 2, free: 2 });
  expect(o.polls).toEqual({ active: 1 });
  expect(o.tables).toEqual({ today: 1, seats: 4, players: 1 });
  expect(o.arrival).toEqual({ total: 3, missing: 2 });
  const todo = o.todo as { level: string; text: string; label: string }[];
  expect(todo.some(c => c.level === 'kritisch' && c.text === '2 Rundmails konnten nicht zugestellt werden.')).toBe(true);
  expect(todo.some(c => /Datenschutztext/.test(c.text))).toBe(true); // Prüfregeln aus der Vorabprüfung

  // Modul aus → keine Kachel dafür
  await DB().prepare('UPDATE cons SET settings = ? WHERE id = ?').bind(JSON.stringify({ modules: { essen: false, zimmer: false } }), con).run();
  const o2 = (await call(C + 'orga/ueberblick', undefined, T)).data;
  expect(o2.polls).toBeUndefined();
  expect(o2.rooms).toBeUndefined();

  // Nach der Con: keine Prüfregeln mehr, aber offene Löschschritte (nur Admin)
  await DB().prepare('UPDATE cons SET first_day = ?, last_day = ?, settings = ? WHERE id = ?').bind(day(-10), day(-8), '{}', con).run();
  const o3 = (await call(C + 'orga/ueberblick', undefined, T)).data;
  expect(o3.over).toBe(true);
  expect(o3.todo.some((c: any) => /Datenschutztext/.test(c.text))).toBe(false);
  expect(o3.todo.some((c: any) => c.text === 'Daten nach der Con: 4 Löschschritte sind noch offen.')).toBe(true);

  // Orga ohne Admin: kein Punkt zum E-Mail-Versand (Startseite)
  // (nach der Con ist die Orga-Sicht archiviert, Löschschritte gibt es dort ohnehin nur für Admins)
  await DB().prepare("UPDATE cons SET first_day = ?, last_day = ?, status = 'active', archived_ms = NULL WHERE id = ?").bind(day(5), day(6), con).run();
  const key = (await call(C + 'orga/keys', { label: 'Theke' }, T)).data.key;
  const orga = { token: (await call(C + 'orga/login', { key })).data.token };
  const [asAdmin, asOrga] = [(await call(C + 'orga/ueberblick', undefined, T)).data.todo, (await call(C + 'orga/ueberblick', undefined, orga)).data.todo];
  expect(asAdmin.some((c: any) => c.link.startsWith('/#/'))).toBe(true); // Mailversand nicht eingerichtet
  expect(asOrga.some((c: any) => c.link.startsWith('/#/'))).toBe(false);
  expect(asAdmin.some((c: any) => c.link.endsWith('#datenschutz'))).toBe(true); // automatisches Löschen aus
  expect(asOrga.some((c: any) => c.link.endsWith('#datenschutz'))).toBe(false);
  expect(asAdmin.some((c: any) => c.link === "/#/einstellungen/impressum")).toBe(true); // Impressum fehlt (nur Admin)
  expect(asAdmin.some((c: any) => c.link.endsWith('#texte'))).toBe(true); // Einrichtung der Anmeldung: Sache der Admins
  expect(asOrga.filter((c: any) => /#(con|aussehen|module|anmeldung|texte|zimmer|essen|einladungen|rechnung)$/.test(c.link))).toEqual([]);

  for (const c of [...todo, ...o3.todo]) {
    expect(t(c.text, 'en'), c.text).not.toBe(c.text);
    expect(t(c.label, 'en'), c.label).not.toBe(c.label);
  }
});
