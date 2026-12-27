import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { orgaPeople } from '../src/module/pinnwand/people';
import { loadCon } from '../src/con';
import { C, call, con, day } from './hilfen-anmeldung';

/* Personenliste: gleiche Zahlen wie je Person gezählt, aber die Datenbank liest jede Tabelle der Con nur einmal. */
const DB = (env as any).DB;
/** Unabhängige Gegenrechnung: je Person einzeln gezählt (so stand es bis 0.93.2 in der App). */
const EINZELN = `SELECT p.id,
  (SELECT COUNT(*) FROM seats s JOIN game_tables t ON t.id = s.table_id WHERE s.person_id = p.id AND s.kind = 'player' AND t.status != 'deleted') AS games,
  (SELECT COUNT(*) FROM seats s JOIN game_tables t ON t.id = s.table_id WHERE s.person_id = p.id AND s.kind = 'wait' AND t.status != 'deleted') AS waiting,
  (SELECT COUNT(*) FROM game_tables t WHERE t.host_id = p.id AND t.status != 'deleted') AS hosting,
  EXISTS (SELECT 1 FROM registrants r JOIN registrations g ON g.id = r.registration_id WHERE r.person_id = p.id AND g.status = 'cancelled')
    AND NOT EXISTS (SELECT 1 FROM registrants r JOIN registrations g ON g.id = r.registration_id WHERE r.person_id = p.id AND g.status NOT IN ('cancelled', 'purged')) AS cancelled
  FROM people p WHERE p.con_id = ? ORDER BY p.name_key`;

it('Personenliste zählt richtig und liest auch bei vielen Tischen wenig', async () => {
  const admin = await con({ enabled: false }), c = (await loadCon(env as any, C.split('/')[1]))!, N = 60, T = 200;
  let r = 7, nr = 100; const zufall = (n: number) => (r = (r * 16807) % 2147483647) % n; // fester Ablauf
  const pid = (i: number) => 'p' + i, stmts: any[] = [];
  for (let i = 0; i < N; i++) stmts.push(DB.prepare('INSERT INTO people (id, con_id, name, name_key, created_ms) VALUES (?, ?, ?, ?, ?)').bind(pid(i), c.id, 'Person ' + i, 'person' + String(i).padStart(3, '0'), 1));
  await DB.batch(stmts.splice(0));
  const vorlage = (await call(C + 'tables', { day: day(30), clock: '15:00', game: 'Vorlage', room: 'Saal', maxPlayers: 4, durationMin: 60, hostPlays: false }, { headers: { 'x-person': (await call(C + 'identify', { name: 'Vera Vorlage', pin: '4839' })).data.token } })).data.id;
  const cols = (await DB.prepare("SELECT name FROM pragma_table_info('game_tables')").all()).results.map((x: any) => x.name) as string[];
  for (let i = 0; i < T; i++) stmts.push(DB.prepare(`INSERT INTO game_tables (${cols.join(', ')}) SELECT ${cols.map(k => (k === 'id' ? '?1' : k === 'host_id' ? '?2' : k === 'status' ? '?3' : k)).join(', ')} FROM game_tables WHERE id = ?4`)
    .bind('t' + i, pid(zufall(N - 5)), ['deleted', 'deleted', 'open', 'closed'][zufall(4)], vorlage));
  await DB.batch(stmts.splice(0));
  for (let i = 0; i < T; i++) for (const p of new Set([zufall(N), zufall(N), zufall(N)])) stmts.push(DB.prepare('INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), 't' + i, pid(p), zufall(3) ? 'player' : 'wait', '', 'self', 1));
  await DB.batch(stmts.splice(0));
  // Anmeldungen: storniert, gelöscht, bestätigt, gemischt
  const need = async (tabelle: string) => (await DB.prepare(`SELECT name, type FROM pragma_table_info('${tabelle}') WHERE "notnull" = 1 AND dflt_value IS NULL`).all()).results as { name: string; type: string }[];
  const ins = async (tabelle: string, x: Record<string, unknown>) => { for (const k of await need(tabelle)) if (!(k.name in x)) x[k.name] = /INT/i.test(k.type) ? ++nr : 'x' + crypto.randomUUID(); await DB.prepare(`INSERT INTO ${tabelle} (${Object.keys(x).join(', ')}) VALUES (${Object.keys(x).map(() => '?').join(', ')})`).bind(...Object.values(x)).run(); };
  const faelle = [['cancelled'], ['cancelled', 'confirmed'], ['cancelled', 'purged'], ['purged'], ['confirmed'], ['cancelled', 'cancelled']];
  for (const [i, l] of faelle.entries()) for (const [k, status] of l.entries()) { await ins('registrations', { id: `g${i}-${k}`, con_id: c.id, status }); await ins('registrants', { id: `r${i}-${k}`, registration_id: `g${i}-${k}`, con_id: c.id, person_id: pid(i) }); }

  let gelesen = 0; const zaehlt = { ...(env as any), DB: { prepare: (q: string) => DB.prepare(q), batch: async (l: any[]) => { const a = await DB.batch(l); for (const x of a) gelesen += x.meta.rows_read; return a; } } };
  const liste = ((await (await orgaPeople(new Request('https://example.com/', { headers: { authorization: 'Bearer ' + admin } }), zaehlt, c)).json()) as any).people;
  const soll = await DB.prepare(EINZELN).bind(c.id).all();
  expect(liste.map((p: any) => ({ id: p.id, games: p.games, waiting: p.waiting, hosting: p.hosting, cancelled: p.cancelled ? 1 : 0 }))).toEqual(soll.results);
  expect(faelle.map((_, i) => !!liste.find((p: any) => p.id === pid(i)).cancelled)).toEqual([true, false, true, false, false, true]);
  expect(liste.some((p: any) => p.games > 1) && liste.some((p: any) => p.waiting) && liste.some((p: any) => p.hosting > 1)).toBe(true);
  expect(gelesen, 'gelesene Zeilen, früher ' + soll.meta.rows_read).toBeGreaterThan(0); expect(gelesen).toBeLessThan(soll.meta.rows_read / 5);
});
