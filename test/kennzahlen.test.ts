import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { t } from '../src/i18n/i18n';
import { zonedMs } from '../src/tz';

/* Kennzahlen (Plan 12a): vor dem Löschen gesichert, nur Zahlen, kleine Zahlen als „<3“, bleiben nach dem Löschen der Con. */
const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.246' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const DB = () => (env as any).DB;
const at = (date: string, clock: string) => zonedMs(date, clock, 'Europe/Berlin');

it('Kennzahlen: gesichert vor dem Löschen, ohne Personen, „<3“, bleiben nach dem Löschen der Con', async () => {
  // Con vom 6.–7. Juni 2026 (vorbei)
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Testverein', password: 'geheim-genug-123',
    con: { name: 'Sommer 26', slug: 'sommer-kz', firstDay: '2026-06-06', lastDay: '2026-06-07', startTime: '10:00', endTime: '18:00' } })).data.token;
  const T = { token: admin }, C = 'c/sommer-kz/';
  const con = (await DB().prepare("SELECT id FROM cons WHERE slug = 'sommer-kz'").first()).id;
  await DB().prepare("UPDATE cons SET status = 'active' WHERE id = ?").bind(con).run();
  const start = at('2026-06-06', '10:00');

  // Anmeldungen: 3 Übernachtende (6.→7.), 1 Tagesgast am 7., eine Absage; zwei angemeldet 10 Tage, eine 20 Tage vor Beginn
  const reg = async (ref: number, status: string, created: number, persons: { stay: string; days: string[]; room?: string }[]) => {
    const id = 'g' + ref;
    await DB().prepare(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, amount, consent_ms, created_ms, updated_ms, status_ms)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`).bind(id, con, ref, 'p' + ref + '@example.org', 'h' + ref, status, created, created, created, created).run();
    for (const [i, p] of persons.entries()) await DB().prepare(`INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, stay, days, lodging_id)
      VALUES (?, ?, ?, ?, 'Vera', 'Vertraulich', ?, ?, ?)`).bind(id + 'p' + i, id, con, i, p.stay, JSON.stringify(p.days), p.room ?? null).run();
  };
  await DB().prepare("INSERT INTO lodging_types (id, con_id, name, short, beds, sort) VALUES ('t1', ?, 'Vierer', 'V', 4, 0)").bind(con).run();
  await DB().prepare("INSERT INTO lodgings (id, con_id, type_id, label, label_key, sort) VALUES ('l1', ?, 't1', 'V 1', 'v 1', 0)").bind(con).run();
  await reg(1, 'confirmed', start - 10 * 864e5, [{ stay: 'night', days: ['2026-06-06'], room: 'l1' }, { stay: 'night', days: ['2026-06-06'], room: 'l1' }]);
  await reg(2, 'confirmed', start - 10 * 864e5, [{ stay: 'night', days: ['2026-06-06'] }, { stay: 'day', days: ['2026-06-07'] }]);
  await reg(3, 'cancelled', start - 20 * 864e5, [{ stay: 'day', days: ['2026-06-07'] }]);

  // Pinnwand: zwei Tische Azul (einer voll), ein Tisch Solo-Spiel mit einer Person; Warteliste und Nachrücken im Verlauf
  const now = Date.now();
  await DB().prepare("INSERT INTO people (id, con_id, name, name_key, nickname, pin_hash, pin_salt, created_ms) VALUES ('a', ?, 'Anna An.', 'anna an', '', 'x', 'y', ?), ('b', ?, 'Ben Be.', 'ben be', '', 'x', 'y', ?), ('c', ?, 'Cleo Cl.', 'cleo cl', '', 'x', 'y', ?)")
    .bind(con, now, con, now, con, now).run();
  const table = (id: string, game: string, clock: string, min: number, max: number, room: string) =>
    DB().prepare("INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, max_players, host_id, created_ms) VALUES (?, ?, '2026-06-06', ?, ?, ?, ?, ?, ?, 'a', ?)")
      .bind(id, con, clock, at('2026-06-06', clock), min, game, room, max, now).run();
  await table('x1', 'Azul', '14:00', 90, 2, 'Saal');
  await table('x2', 'azul', '16:00', 60, 4, 'Saal');
  await table('x3', 'Solo-Spiel', '14:30', 30, 1, 'Keller');
  const seat = (id: string, tb: string, p: string, kind = 'player') => DB().prepare('INSERT INTO seats (id, table_id, person_id, kind, created_ms) VALUES (?, ?, ?, ?, ?)').bind(id, tb, p, kind, now).run();
  await seat('s1', 'x1', 'a'); await seat('s2', 'x1', 'b'); await seat('s3', 'x2', 'c'); await seat('s4', 'x3', 'b'); await seat('w1', 'x1', 'c', 'wait');
  await DB().prepare("INSERT INTO activity (con_id, table_id, action, person, game, at_ms) VALUES (?, 'x1', 'warteliste', 'Cleo Cl.', 'Azul', ?), (?, 'x2', 'nachgerueckt', 'Cleo Cl.', 'Azul', ?)").bind(con, now, con, now).run();
  await DB().prepare("INSERT INTO game_interest (con_id, title_key, person_id, created_ms) VALUES (?, 'azul', 'a', ?)").bind(con, now).run();

  // Nur Admin; Sichern per Knopf
  expect([401, 410]).toContain((await call(C + 'orga/kennzahlen', {})).status); // vorbei: ohne Admin nicht einsehbar
  const k = (await call(C + 'orga/kennzahlen', {}, T)).data.stats;
  expect(k.regs).toMatchObject({ persons: 4, overnight: 3, dayGuests: 1, registrations: 3, beds: 4, roomUse: 50 });
  expect(k.regs.perDay).toEqual({ '2026-06-06': 3, '2026-06-07': 4 });
  expect(k.regs.perWeek).toEqual([0, '<3', '<3']); // 10 Tage = Woche 1, 20 Tage = Woche 2 (0 bleibt 0)
  expect(k.board).toMatchObject({ tables: 3, withPlayers: 3, full: 2, seats: 4, people: 3, rooms: { Saal: 2.5, Keller: 0.5 }, waitlist: { joined: '<3', promoted: '<3', longest: 1 } });
  expect(k.board.games[0]).toEqual({ game: 'Azul', tables: 2, players: 3, want: '<3' });
  expect(k.board.games[1]).toEqual({ game: 'Solo-Spiel', tables: 1, players: '<3', want: 0 });
  expect(k.board.heat).toMatchObject({ '2026-06-06 14': 3, '2026-06-06 15': 2, '2026-06-06 16': 1 });
  const raw = JSON.stringify(await DB().prepare('SELECT * FROM con_kennzahlen').all());
  for (const bad of ['Vera', 'Vertraulich', 'Cleo', 'Anna', 'p1@example.org', '"a"', '"b"']) expect(raw).not.toContain(bad);

  // Ohne Knopf: „Anmeldedaten löschen“ sichert vorher den Anmelde-Teil neu (eine Person mehr) …
  await reg(4, 'confirmed', start - 3 * 864e5, [{ stay: 'day', days: ['2026-06-07'] }]);
  expect((await call(C + 'orga/datenschutz/anmeldungen', { confirm: 'LÖSCHEN' }, T)).status).toBe(200);
  let k2 = (await call(C + 'orga/kennzahlen', undefined, T)).data.stats;
  expect(k2.regs.persons).toBe(5);
  expect(k2.board.tables).toBe(3); // Pinnwand-Teil unverändert
  // … und „Pinnwand-Daten löschen“ den Pinnwand-Teil (ein Tisch mehr); der Anmelde-Teil bleibt
  await table('x4', 'Azul', '17:30', 30, 4, 'Saal');
  expect((await call(C + 'orga/datenschutz/pinnwand', { confirm: 'LÖSCHEN' }, T)).status).toBe(200);
  k2 = (await call(C + 'orga/kennzahlen', undefined, T)).data.stats;
  expect(k2.board.tables).toBe(4);
  expect(k2.regs.persons).toBe(5);
  expect((await call(C + 'orga/kennzahlen', {}, T)).status).toBe(409); // nichts mehr zu sichern
  expect((await call('cons/delete', { slug: 'sommer-kz', confirm: 'sommer-kz' }, T)).status).toBe(200);
  expect((await call('admin/kennzahlen', undefined, T)).data.stats).toMatchObject([{ conName: 'Sommer 26', deleted: true, regs: { persons: 5 }, board: { tables: 4 } }]);
  expect((await call('admin/kennzahlen')).status).toBe(401);
  expect((await call('admin/kennzahlen/loeschen', { conId: con }, T)).data.stats).toEqual([]);

  // Con löschen ohne vorheriges Löschen der Daten: Kennzahlen werden vorher gesichert
  await call('cons', { name: 'Herbst 26', slug: 'herbst-kz', firstDay: '2026-10-03', lastDay: '2026-10-04', startTime: '10:00', endTime: '18:00', status: 'active' }, T);
  const herbst = (await DB().prepare("SELECT id FROM cons WHERE slug = 'herbst-kz'").first()).id;
  await DB().prepare(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, amount, consent_ms, created_ms, updated_ms, status_ms)
    VALUES ('h1', ?, 1, 'h@example.org', 'hh', 'confirmed', 0, ?, ?, ?, ?)`).bind(herbst, now, now, now, now).run();
  await DB().prepare("INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, stay, days) VALUES ('h1p', 'h1', ?, 0, 'X', 'Y', 'day', '[\"2026-10-03\"]')").bind(herbst).run();
  expect((await call('cons/delete', { slug: 'herbst-kz', confirm: 'herbst-kz' }, T)).status).toBe(200);
  expect((await call('admin/kennzahlen', undefined, T)).data.stats).toMatchObject([{ conName: 'Herbst 26', deleted: true, regs: { persons: 1, perDay: { '2026-10-03': '<3' } }, board: null }]);

  // Scheitert das Sichern (Tabelle fehlt, z. B. Migration noch nicht gelaufen), wird trotzdem gelöscht
  await call('cons', { name: 'Winter 26', slug: 'winter-kz', firstDay: '2026-01-10', lastDay: '2026-01-11', startTime: '10:00', endTime: '18:00', status: 'active' }, T);
  const winter = (await DB().prepare("SELECT id FROM cons WHERE slug = 'winter-kz'").first()).id;
  await DB().prepare(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, amount, consent_ms, created_ms, updated_ms, status_ms)
    VALUES ('w1', ?, 1, 'w@example.org', 'ww', 'confirmed', 0, ?, ?, ?, ?)`).bind(winter, now, now, now, now).run();
  await DB().prepare('DROP TABLE con_kennzahlen').run();
  expect((await call('c/winter-kz/orga/datenschutz/anmeldungen', { confirm: 'LÖSCHEN' }, T)).status).toBe(200);
  expect((await DB().prepare("SELECT COUNT(*) AS n FROM registrations WHERE con_id = ? AND status != 'purged'").bind(winter).first()).n).toBe(0);
  expect((await call('cons/delete', { slug: 'winter-kz', confirm: 'winter-kz' }, T)).status).toBe(200);
  expect(await DB().prepare('SELECT id FROM cons WHERE id = ?').bind(winter).first()).toBeNull();

  // Vor dem Ende: nicht sichern
  await call('cons', { name: 'Zukunft', slug: 'zukunft-kz', firstDay: '2030-01-01', lastDay: '2030-01-02', startTime: '10:00', endTime: '18:00', status: 'active' }, T);
  const pre = await call('c/zukunft-kz/orga/kennzahlen', {}, T);
  expect(pre.status).toBe(409);
  expect(t(pre.data.error, 'en')).not.toBe(pre.data.error);
});
