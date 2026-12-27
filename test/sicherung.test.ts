// Sicherung: Nach dem Zurückspielen ist jede Tabelle Zeile für Zeile wie vorher; auf Wunsch Gelöschtes kommt nicht wieder
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { backupTick, createBackup, restoreBackup } from '../src/sicherung';
import { C, con, DB } from './hilfen-anmeldung';
import { call, day, konten, kostenlos, person } from './hilfen-konto';

const OHNE = new Set(['d1_migrations', 'backups', 'backup_parts', 'trash', 'erased', 'incidents', 'lockouts', 'sessions', 'account_sessions', 'person_sessions', 'pin_resets', 'reg_guard', 'demo_outbox', 'admin', 'admins', 'audit_log',
  'room_plans', 'invoice_files', 'expense_files', 'invoices', 'invoice_counters', 'payment_events', 'payment_records', 'finance_holds']);
const stand = async () => {
  const t = (await DB().prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all()).results.map((x: any) => x.name).filter((n: string) => !OHNE.has(n));
  const out: Record<string, string[]> = {}; for (const n of t) out[n] = (await DB().prepare(`SELECT * FROM "${n}"`).all()).results.map((r: any) => JSON.stringify(r)).sort(); return out;
};
const n = async (sql: string) => ((await DB().prepare(sql).first()) as any).n as number;

it('Alles zurück: gelöschte Con, geänderte und neue Daten – Zeile für Zeile wie bei der Sicherung', async () => {
  const token = await con(kostenlos), T = { token }, [a] = await konten(token, ['Anna', 'Bernd']);
  await call(C + 'tables', { game: 'Azul „Königlich“ \\ 日本 🎲', room: 'Saal', day: day(30), clock: '15:00', duration: 60, durationMin: 60, maxPlayers: 4 }, { person: a.person });
  const tisch = (await DB().prepare('SELECT id FROM game_tables').first() as any).id;
  await call(C + 'tables/' + tisch + '/chat', { text: 'Zeile 1\nZeile 2 "quer" \'einfach\'' }, { person: a.person });
  for (let i = 0; i < 6; i++) await call(C + 'anmeldung', { email: 'x' + i + '@example.org', inviteOk: false, persons: [person('Xaver'), person('Yara')] });
  const personen = Array.from({ length: 450 }, (_, i) => DB().prepare('INSERT INTO invite_contacts (email, first_name, last_name, nickname, source_con, consent_ms, updated_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('k' + i + '@example.org', 'K' + i, 'Ö', '', 'Alt', 1, 1.5));
  await DB().batch(personen); // mehr als ein Teil je Tabelle
  const anzahl = await n('SELECT COUNT(*) AS n FROM registrations'), vorher = await stand(), id = await createBackup(env as any, 'hand');
  expect(await n('SELECT COUNT(*) AS n FROM backup_parts WHERE tbl = \'invite_contacts\'')).toBe(3);
  // Unheil: Con gelöscht, Rest verändert
  await DB().prepare("UPDATE invite_contacts SET first_name = 'kaputt' WHERE email < 'k3'").run(); await DB().prepare("DELETE FROM invite_contacts WHERE email > 'k8'").run();
  await DB().prepare("INSERT INTO invite_contacts (email, first_name, last_name, nickname, source_con, consent_ms, updated_ms) VALUES ('neu@example.org', 'Neu', '', '', '', 1, 1)").run();
  await call(C + 'anmeldung', { email: 'spaeter@example.org', inviteOk: false, persons: [person('Zoe')] });
  const v = (await call('admin/sicherung/vergleich?id=' + id, undefined, T)).data.changes; expect(v.registrations).toEqual({ added: 1, missing: 0 });
  await call('cons/delete', { slug: 'qa-con', confirm: 'qa-con' }, T); await DB().prepare("DELETE FROM cons").run();
  expect(await n('SELECT COUNT(*) AS n FROM registrations')).toBe(0);
  const r = await call('admin/sicherung/zurueck', { id, confirm: 'zurück' }, T); expect([r.status, r.data.error]).toEqual([200, undefined]);
  const nachher = await stand(); for (const t of Object.keys(vorher)) if (t !== 'cons' && t !== 'settings') expect(nachher[t], t).toEqual(vorher[t]);
  expect(nachher.cons.map(x => JSON.parse(x).slug)).toEqual(['qa-con']);
  expect((await DB().prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  // Anmeldungen auf Geräten gelten weiter, wo es die Person noch gab; der Stand davor ist ebenfalls gesichert
  expect((await call('admin/sicherung', undefined, T)).data.backups.map((x: any) => x.kind).sort()).toEqual(['hand', 'vorher']);
  // Und wieder vor: die Sicherung „vorher“ kennt die leere Con-Liste nicht als Fehler
  expect((await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations).toHaveLength(anzahl);
}, 60000);

it('Auf Wunsch gelöschte Anmeldungen und Konten holt die Sicherung nicht zurück; Löschschritte entfernen ältere Sicherungen', async () => {
  const T = { token: (await call('admin/login', { username: 'admin', password: 'geheim-genug-123' })).data.token as string };
  const r = await call(C + 'anmeldung', { email: 'weg@example.org', inviteOk: false, persons: [person('Willi')] }), id = await createBackup(env as any, 'hand');
  expect((await call(C + 'anmeldung/meine/loeschen', { confirm: 'LÖSCHEN' }, { reg: r.data.token })).status).toBe(200);
  await restoreBackup(env as any, id);
  expect(await n("SELECT COUNT(*) AS n FROM registrations WHERE email = 'weg@example.org'")).toBe(0); expect(await n("SELECT COUNT(*) AS n FROM registrants WHERE first_name = 'Willi'")).toBe(0);
  // Löschschritt nach der Con: ältere Sicherungen enthielten die Daten noch und fallen weg, der Papierkorb der Con beim Löschen der Anmeldedaten auch
  await DB().prepare("UPDATE cons SET first_day = ?, last_day = ?").bind(day(-6), day(-4)).run();
  for (const schritt of ['sensibel', 'nachrichten', 'anmeldungen', 'pinnwand']) {
    await createBackup(env as any, 'hand'); await DB().prepare("INSERT INTO trash (id, con_id, label, data, deleted_ms) SELECT ?, id, 'x', '{}', 1 FROM cons").bind('t-' + schritt).run();
    const x = await call(C + 'orga/datenschutz/' + schritt, { confirm: 'LÖSCHEN' }, T); expect([schritt, x.status, x.data.error]).toEqual([schritt, 200, undefined]);
    expect(await n('SELECT COUNT(*) AS n FROM backups'), schritt).toBe(0); expect(await n('SELECT COUNT(*) AS n FROM backup_parts'), schritt).toBe(0);
    if (schritt !== 'nachrichten') expect(await n('SELECT COUNT(*) AS n FROM trash'), schritt).toBe(0);
  }
});

it('Nachts eine Sicherung am Tag, nach 7 Tagen weg', async () => {
  await DB().prepare('DELETE FROM backups').run();
  const t0 = Date.UTC(2027, 0, 5, 2, 2); // 02:02 UTC
  for (let h = 0; h < 24 * 10; h++) for (const m of [0, 2, 4]) await backupTick(env as any, t0 + h * 36e5 + (m - 2) * 6e4);
  const all = (await DB().prepare('SELECT created_ms AS ms FROM backups ORDER BY created_ms').all()).results.map((x: any) => x.ms);
  expect(all.length).toBeGreaterThanOrEqual(7); expect(all.length).toBeLessThanOrEqual(8);
  for (let i = 1; i < all.length; i++) expect((all[i] - all[i - 1]) / 36e5).toBe(24);
}, 60000);

it('Herunterladen und wieder hochladen ergibt dieselbe Sicherung; fremde und beschädigte Dateien werden abgelehnt', async () => {
  const T = { token: (await call('admin/login', { username: 'admin', password: 'geheim-genug-123' })).data.token as string }, id = await createBackup(env as any, 'hand');
  let nach = 0, parts: any[] = [], head: any; do { const x = (await call('admin/sicherung/datei?id=' + id + '&nach=' + nach, undefined, T)).data; head = x.head; parts.push(...x.parts); nach = x.next; } while (nach);
  expect(parts.length).toBe(await n("SELECT COUNT(*) AS n FROM backup_parts WHERE backup_id = '" + id + "'"));
  const up = await call('admin/sicherung/hochladen', head, T); expect(up.status).toBe(200);
  for (let i = 0; i < parts.length; i += 10) await call('admin/sicherung/hochladen', { id: up.data.id, parts: parts.slice(i, i + 10), done: i + 10 >= parts.length }, T);
  const l = (await call('admin/sicherung', undefined, T)).data.backups, d = l.find((x: any) => x.kind === 'datei'), o = l.find((x: any) => x.id === id);
  expect([d.rows, d.bytes, d.atMs]).toEqual([o.rows, o.bytes, o.atMs]);
  expect((await call('admin/sicherung/hochladen', { format: 'etwas anderes' }, T)).status).toBe(400);
  const u2 = await call('admin/sicherung/hochladen', head, T);
  for (const kaputt of [{ tbl: 'cons', cols: '["id"]', data: '[[1,2]]' }, { tbl: 'cons', cols: '["id; DROP TABLE cons"]', data: '[]' }, { tbl: 'cons', cols: 'x', data: '[]' }]) expect((await call('admin/sicherung/hochladen', { id: u2.data.id, parts: [kaputt] }, T)).status).toBe(400);
  // ohne Admin geht nichts
  for (const p of ['admin/sicherung', 'admin/sicherung/datei?id=' + id, 'admin/sicherung/vergleich?id=' + id]) expect((await call(p)).status).toBe(401);
  for (const p of ['admin/sicherung', 'admin/sicherung/zurueck', 'admin/sicherung/hochladen', 'admin/sicherung/loeschen']) expect((await call(p, { id, confirm: 'ZURÜCK' })).status).toBe(401);
});
