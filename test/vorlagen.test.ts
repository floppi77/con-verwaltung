import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { t } from '../src/i18n/i18n';
import { zonedMs, zonedParts } from '../src/tz';

/* Con-Vorlagen: Termine verschoben statt geleert, mehr Einstellungen, gesicherte Vorlagen – und nie Personendaten. */
const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.245' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const DB = () => (env as any).DB;
const TZ = 'Europe/Berlin';
const at = (date: string, clock: string) => zonedMs(date, clock, TZ);
const local = (ms: number) => { const p = zonedParts(ms, TZ); return p.date + ' ' + p.clock; };
const MAIL = 'geheim-teilnehmerin@example.org';
/** Tabellen, die eine neue Con aus einer Vorlage bekommen darf – alles andere (Personen, Anmeldungen, Mails, Nachrichten …) muss leer bleiben */
const ALLOWED = new Set(['rooms', 'table_spots', 'reg_settings', 'lodging_types', 'lodgings', 'meal_polls', 'audit_log']);

it('Con-Vorlagen: Termine verschoben (auch über die Sommerzeit), Vorschau, gesicherte Vorlage, keine Personendaten', async () => {
  // Quelle: 20.–22. März 2026 (Winterzeit), neue Con 2.–4. April 2027 (Sommerzeit)
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Testverein', password: 'geheim-genug-123',
    con: { name: 'Frühling', slug: 'fruehling', firstDay: '2026-03-20', lastDay: '2026-03-22', startTime: '10:00', endTime: '22:00' } })).data.token;
  const T = { token: admin }, C = 'c/fruehling/';
  const src = (await DB().prepare("SELECT id FROM cons WHERE slug = 'fruehling'").first()).id, now = Date.now();

  // Einstellungen mit Terminen
  await DB().prepare('UPDATE cons SET status = ?, settings = ? WHERE id = ?').bind('active', JSON.stringify({
    theme: 'blau', tablesFrom: '2026-03-19 12:00', autoPurge: { sensitive: 3, messages: 14 },
    essen: { '2026-03-20': { abend: '18–20 Uhr' }, '2026-03-22': { mittag: '12 Uhr' } },
    mealPlan: { '2026-03-20': ['abend'], '2026-03-21': ['mittag', 'abend'], '2026-03-22': ['mittag'] },
    menu: { '2026-03-21': { abend: { normal: 'Gulasch' } } },
  }), src).run();
  expect((await call(C + 'orga/aushang', { kontakt: 'Anna oder Ben' }, T)).status).toBe(200);
  expect((await call(C + 'orga/aushang', undefined, T)).data.kontakt).toBe('Anna oder Ben');
  await DB().prepare('INSERT OR REPLACE INTO reg_settings (con_id, data, updated_ms) VALUES (?, ?, ?)').bind(src, JSON.stringify({
    enabled: true, opensAt: '2026-02-01 10:00', closesAt: '2026-03-15 23:59', editUntil: '2026-03-10 23:59', freeCancelUntil: '2026-03-01 00:00',
    infoText: 'Bringt Spiele mit.', paymentText: 'IBAN folgt.', privacyText: 'Verantwortlich: orga@example.org', access: 'all',
    tariffs: [{ id: 'erm', label: 'Ermäßigt', factor: 50 }], prices: { dayGuest: 1000, dayGuestMeals: 0, night: 3000, nightMeals: 0 }, purgedMs: 123,
  }), now).run();
  await DB().prepare("INSERT INTO rooms (id, con_id, name, name_key, hint, sort) VALUES ('r1', ?, 'Saal', 'saal', '', 0)").bind(src).run();
  await DB().prepare("INSERT INTO lodging_types (id, con_id, name, short, beds, sort) VALUES ('t1', ?, 'Doppelzimmer', 'DZ', 2, 0)").bind(src).run();
  await DB().prepare("INSERT INTO lodgings (id, con_id, type_id, label, label_key, sort) VALUES ('l1', ?, 't1', 'DZ 1', 'dz 1', 0)").bind(src).run();
  // Essensabfrage über die Pinnwand mit Schluss je Mahlzeit
  await DB().prepare("INSERT INTO meal_polls (id, con_id, title, active, open_from_ms, created_ms, edit_until_ms) VALUES ('m1', ?, 'Pizza', 1, ?, ?, ?)")
    .bind(src, at('2026-03-18', '09:00'), now, at('2026-03-21', '10:00')).run();
  await DB().prepare("INSERT INTO meal_slots (id, poll_id, day, meal, deadline_ms) VALUES ('s1', 'm1', '2026-03-20', 'abend', ?), ('s2', 'm1', '2026-03-22', 'mittag', ?)")
    .bind(at('2026-03-20', '18:00'), at('2026-03-22', '11:00')).run();

  // Mahlzeiten-Abfrage der Anmeldung (bleibt eingeschaltet, Tag verschoben)
  await DB().prepare("INSERT INTO meal_polls (id, con_id, title, active, created_ms, signup) VALUES ('m2', ?, 'Mittag Samstag', 1, ?, 1)").bind(src, now + 1).run();
  await DB().prepare("INSERT INTO meal_slots (id, poll_id, day, meal, deadline_ms) VALUES ('s3', 'm2', '2026-03-21', 'mittag', ?)").bind(at('2026-03-15', '23:59')).run();

  // Personendaten der alten Con: Anmeldung, Person mit PIN, Tisch mit Platz, Essenseintrag, Nachrichten, Rundmail
  await DB().prepare(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, amount, consent_ms, created_ms, updated_ms, status_ms)
    VALUES ('g1', ?, 1, ?, 'h', 'confirmed', 3000, ?, ?, ?, ?)`).bind(src, MAIL, now, now, now, now).run();
  await DB().prepare("INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, stay, lodging_id) VALUES ('p1', 'g1', ?, 0, 'Gerda', 'Geheim', 'night', 'l1')").bind(src).run();
  await DB().prepare("INSERT INTO people (id, con_id, name, name_key, nickname, pin_hash, pin_salt, created_ms) VALUES ('h1', ?, 'Gerda Ge.', 'gerda ge', '', 'x', 'y', ?), ('h2', ?, 'Hans Ho.', 'hans ho', '', 'x', 'y', ?)").bind(src, now, src, now).run();
  await DB().prepare("INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, max_players, host_id, created_ms) VALUES ('g1', ?, '2026-03-20', '14:00', ?, 60, 'Azul', 'Saal', 4, 'h1', ?)").bind(src, now, now).run();
  await DB().prepare("INSERT INTO seats (id, table_id, person_id, kind, created_ms) VALUES ('st1', 'g1', 'h2', 'player', ?)").bind(now).run();
  await DB().prepare("INSERT INTO meal_entries (poll_id, person_id, diet, updated_ms) VALUES ('m1', 'h1', 'veg', ?)").bind(now).run();
  await DB().prepare("INSERT INTO messages (id, con_id, text, created_ms) VALUES ('n1', ?, 'Hallo alle', ?)").bind(src, now).run();
  await DB().prepare("INSERT INTO direct_messages (id, con_id, from_id, to_id, text, created_ms) VALUES ('d1', ?, 'h1', 'h2', 'Psst', ?)").bind(src, now).run();
  await DB().prepare("INSERT INTO mailings (id, con_id, subject, body, audience, created_ms) VALUES ('rm1', ?, 'Hallo', 'Text', 'all', ?)").bind(src, now).run();
  await DB().prepare("INSERT INTO mailing_recipients (id, mailing_id, con_id, email, status, created_ms) VALUES ('rr1', 'rm1', ?, ?, 'sent', ?)").bind(src, MAIL, now).run();

  // Vorschau: nichts angelegt, alle Termine verschoben (378 Tage), Uhrzeiten bleiben trotz Sommerzeit
  const neu = { name: 'Frühling 2027', slug: 'fruehling-27', firstDay: '2027-04-02', lastDay: '2027-04-04', startTime: '10:00', endTime: '22:00', copyFrom: 'fruehling' };
  expect((await call('cons', { ...neu, dryRun: true })).status).toBe(401);
  const pv = (await call('cons', { ...neu, dryRun: true }, T)).data.preview;
  expect(await DB().prepare("SELECT 1 FROM cons WHERE slug = 'fruehling-27'").first()).toBeNull();
  expect(pv.offsetDays).toBe(378);
  expect(pv.dropped).toEqual([]);
  const ch = (what: string) => pv.changes.find((c: any) => c.what === what);
  expect(ch('Anmeldung offen ab')).toMatchObject({ from: '2026-02-01 10:00', to: '2027-02-14 10:00' });
  expect(ch('Kostenlos stornieren bis').to).toBe('2027-03-14 00:00');
  expect(ch('Tische ab').to).toBe('2027-04-01 12:00');
  expect(ch('Rückfrage zum Essen')).toMatchObject({ name: 'Pizza', from: '2026-03-20 18:00', to: '2027-04-02 18:00' });
  expect(ch('Mahlzeiten-Abfrage der Anmeldung: Schluss')).toMatchObject({ name: 'Mittag Samstag' }); // die Mahlzeiten-Abfrage der Anmeldung heißt in der Vorschau anders als eine Pinnwand-Abfrage
  expect(pv.changes.filter((c: any) => c.what === 'Essensplan').map((c: any) => c.to)).toEqual(['2027-04-02', '2027-04-03', '2027-04-04']);
  for (const c of pv.changes) expect(t(c.what, 'en'), c.what).not.toBe(c.what);

  // Anlegen
  expect((await call('cons', neu, T)).status).toBe(201);
  const dst = (await DB().prepare("SELECT id, settings, subtitle FROM cons WHERE slug = 'fruehling-27'").first());
  const s = JSON.parse(dst.settings);
  expect(s).toMatchObject({ theme: 'blau', tablesFrom: '2027-04-01 12:00', printContact: 'Anna oder Ben', autoPurge: { sensitive: 3, messages: 14 } });
  expect(Object.keys(s.essen)).toEqual(['2027-04-02', '2027-04-04']);
  expect(s.menu['2027-04-03'].abend.normal).toBe('Gulasch');
  const reg = JSON.parse((await DB().prepare('SELECT data FROM reg_settings WHERE con_id = ?').bind(dst.id).first()).data);
  expect(reg).toMatchObject({ enabled: false, opensAt: '2027-02-14 10:00', closesAt: '2027-03-28 23:59', editUntil: '2027-03-23 23:59',
    infoText: 'Bringt Spiele mit.', paymentText: 'IBAN folgt.', privacyText: 'Verantwortlich: orga@example.org', refPrefix: 'FRUEHLIN' });
  expect(reg.purgedMs).toBeUndefined();
  expect(reg.tariffs).toHaveLength(1);
  const mq = (await call('c/fruehling-27/orga/anmeldung/liste', undefined, T)).data.mealQuestions;
  expect(mq).toMatchObject([{ title: 'Mittag Samstag', active: true, slots: [{ day: '2027-04-03', meal: 'mittag' }] }]);
  const poll = await DB().prepare('SELECT * FROM meal_polls WHERE con_id = ? AND signup = 0').bind(dst.id).first();
  expect(poll.active).toBe(0); // Pinnwand-Abfrage kommt ausgeschaltet
  expect(local(poll.open_from_ms)).toBe('2027-03-31 09:00');
  expect(local(poll.edit_until_ms)).toBe('2027-04-03 10:00');
  const slots = (await DB().prepare('SELECT day, deadline_ms FROM meal_slots WHERE poll_id = ? ORDER BY day').bind(poll.id).all()).results;
  expect(slots.map((x: any) => x.day + ' ' + local(x.deadline_ms))).toEqual(['2027-04-02 2027-04-02 18:00', '2027-04-04 2027-04-04 11:00']);

  // Keine Personendaten: jede Tabelle mit con_id außer den Einstellungen ist leer, keine Essenseinträge an den kopierten Abfragen
  const noPeople = async (conId: string) => {
    const tables = (await DB().prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND sql LIKE '%con_id%'").all()).results.map((x: any) => x.name as string);
    expect(tables.length).toBeGreaterThan(20);
    for (const tb of tables) if (!ALLOWED.has(tb)) expect((await DB().prepare(`SELECT COUNT(*) AS n FROM ${tb} WHERE con_id = ?`).bind(conId).first()).n, tb).toBe(0);
    expect((await DB().prepare('SELECT COUNT(*) AS n FROM meal_entries e JOIN meal_polls p ON p.id = e.poll_id WHERE p.con_id = ?').bind(conId).first()).n).toBe(0);
    expect((await DB().prepare('SELECT COUNT(*) AS n FROM seats s JOIN game_tables g ON g.id = s.table_id WHERE g.con_id = ?').bind(conId).first()).n).toBe(0);
  };
  await noPeople(dst.id);

  // Als Vorlage sichern (nur Admin), Quelle löschen, aus der Vorlage anlegen – kürzere Con: Tage fallen weg
  // (Orga ohne Admin: an der neuen, laufenden Con – die alte ist für die Orga schon archiviert)
  await DB().prepare("UPDATE cons SET status = 'active' WHERE id = ?").bind(dst.id).run();
  const key = (await call('c/fruehling-27/orga/keys', { label: 'Theke' }, T)).data.key;
  const orga = { token: (await call('c/fruehling-27/orga/login', { key })).data.token };
  expect((await call('c/fruehling-27/orga/vorlage', { name: 'Frühjahr' }, orga)).status).toBe(403);
  const sv = (await call(C + 'orga/vorlage', { name: 'Frühjahr' }, T)).data;
  expect(sv.replaced).toBe(false);
  expect((await call(C + 'orga/vorlage', { name: 'frühjahr' }, T)).data.replaced).toBe(true); // gleicher Name: überschrieben
  const stored = (await DB().prepare("SELECT value FROM settings WHERE key LIKE 'con_template:%'").all()).results;
  expect(stored).toHaveLength(1);
  for (const bad of [MAIL, 'Gerda', 'Geheim', 'Hallo alle', 'Psst']) expect(stored[0].value).not.toContain(bad);
  expect((await call('cons/delete', { slug: 'fruehling', confirm: 'fruehling' }, T)).status).toBe(200);
  const list = (await call('admin/vorlagen', undefined, T)).data.templates;
  expect(list).toMatchObject([{ id: sv.id, name: 'frühjahr', from: 'Frühling', firstDay: '2026-03-20' }]);
  const kurz = { name: 'Kurz', slug: 'kurz-27', firstDay: '2027-04-02', lastDay: '2027-04-02', startTime: '10:00', endTime: '22:00', copyFrom: 'tpl:' + sv.id };
  const pv2 = (await call('cons', { ...kurz, dryRun: true }, T)).data.preview;
  expect(pv2.dropped).toEqual(['2026-03-21', '2026-03-22']);
  expect((await call('cons', kurz, T)).status).toBe(201);
  const k2 = await DB().prepare("SELECT id, settings FROM cons WHERE slug = 'kurz-27'").first();
  expect(Object.keys(JSON.parse(k2.settings).mealPlan)).toEqual(['2027-04-02']);
  expect((await DB().prepare('SELECT day FROM meal_slots s JOIN meal_polls p ON p.id = s.poll_id WHERE p.con_id = ?').bind(k2.id).all()).results).toEqual([{ day: '2027-04-02' }]);
  await noPeople(k2.id);
  // Vorlage löschen
  expect((await call('admin/vorlagen/loeschen', { id: sv.id }, T)).status).toBe(200);
  expect((await call('admin/vorlagen', undefined, T)).data.templates).toEqual([]);
  expect((await call('cons', { ...kurz, slug: 'kurz-28', dryRun: true }, T)).status).toBe(404);
});
