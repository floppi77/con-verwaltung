import { createExecutionContext, runInDurableObject, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, expect, it } from 'vitest';
import worker from '../src/index';
import { type ConRow, loadCon } from '../src/con';
import { PART_MAX_MS, type BoardPart, buildPart, partFits } from '../src/module/pinnwand/board';
import { createBackup, restoreBackup } from '../src/sicherung';
import { C, anmelden, call, con, day, gast } from './hilfen-anmeldung';

/* Die Pinnwand wird je Stand nur einmal zusammengestellt. Das darf niemand merken: gleicher Inhalt wie vorher, nie veraltet, keine Namen nach dem Löschen. */
const E = env as any, DB = E.DB;
let admin = '', c: ConRow, tok = '';
const lade = async () => { c = (await loadCon(E, C.split('/')[1]))!; return c; };
const board = async () => (await call(C + 'board', undefined, { token: admin })).data;
const rev = async () => (await DB.prepare('SELECT rev FROM cons WHERE id = ?').bind(c.id).first()).rev as number;
/** Datenbank, die gelesene Zeilen und Zusammenstellungen zählt. */
const zaehler = (echt: any) => { const z = { zeilen: 0, gebaut: 0 };
  const w = (s: any, sql: string): any => ({ __s: s, __q: sql, bind: (...a: any[]) => w(s.bind(...a), sql), run: () => s.run(), raw: () => s.raw(), async all() { const r = await s.all(); z.zeilen += r.meta.rows_read; return r; },
    async first(k?: string) { const r = await s.all(); z.zeilen += r.meta.rows_read; const v = r.results[0]; return v === undefined ? null : k ? v[k] : v; } });
  return { z, db: { prepare: (q: string) => w(echt.prepare(q), q), async batch(l: any[]) { if (l.some(x => /FROM activity WHERE con_id/.test(x.__q))) z.gebaut++; const r = await echt.batch(l.map(x => x.__s)); for (const x of r) z.zeilen += x.meta.rows_read; return r; } } }; };
const holen = async (e: any) => { const ctx = createExecutionContext(), r = await worker.fetch(new Request('https://example.com/api/' + C + 'board', { headers: { authorization: 'Bearer ' + admin } }), e, ctx); await waitOnExecutionContext(ctx); return { status: r.status, data: await r.json() as any }; };
const kaputt = { idFromName: (n: string) => E.HUB.idFromName(n), get: () => ({ boardPart: () => Promise.reject(new Error('Grenze erreicht')) }) };

beforeAll(async () => {
  admin = await con({ enabled: false }); await lade(); // ohne Anmeldung: Personen legen sich auf der Pinnwand selbst an
  tok = (await call(C + 'identify', { name: 'Vera Vorlage', pin: '4839' })).data.token;
});

it('Gleicher Inhalt wie die frühere Abfrage, aber viel weniger gelesene Zeilen', async () => {
  let x = 11; const zufall = (n: number) => (x = (x * 16807) % 2147483647) % n; const st: any[] = [], N = 60, T = 90, ART = ['beigetreten', 'abgemeldet', 'eroeffnet', 'bearbeitet', 'chat'];
  const vr = (await call(C + 'tables', { day: day(30), clock: '15:00', game: 'Vorlage', room: 'Saal', maxPlayers: 9, durationMin: 60, hostPlays: false }, { headers: { 'x-person': tok } })), v = vr.data.id; expect([vr.status, vr.data.error]).toEqual([201, undefined]);
  for (let i = 0; i < N; i++) st.push(DB.prepare('INSERT INTO people (id, con_id, name, name_key, nickname, pin_hash, account_id, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, 1)').bind('p' + i, c.id, 'Person ' + i, 'person' + i, i % 5 ? '' : 'Nick' + i, i % 3 ? null : 'x', i % 4 ? null : 'konto'));
  const cols = (await DB.prepare("SELECT name FROM pragma_table_info('game_tables')").all()).results.map((k: any) => k.name) as string[], neu: Record<string, string> = { id: '?1', host_id: '?2', status: '?3', start_ms: '?4', game: '?5', explainer_id: '?6' };
  for (let i = 0; i < T; i++) st.push(DB.prepare(`INSERT INTO game_tables (${cols.join(', ')}) SELECT ${cols.map(k => neu[k] || k).join(', ')} FROM game_tables WHERE id = ?7`)
    .bind('t' + i, 'p' + zufall(N), ['open', 'open', 'closed', 'deleted'][zufall(4)], c.first_day ? 1e12 + zufall(6) * 36e5 : 0, 'Spiel ' + String.fromCharCode(65 + zufall(26)) + i, zufall(3) ? null : 'p' + zufall(N), v));
  for (let i = 0; i < T; i++) for (const p of new Set([zufall(N), zufall(N), zufall(N), zufall(N)])) st.push(DB.prepare('INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), 't' + i, 'p' + p, zufall(4) ? 'player' : 'wait', '', zufall(2) ? 'self' : 'host', zufall(5)));
  for (let i = 0; i < T * 14; i++) st.push(DB.prepare("INSERT INTO activity (con_id, table_id, action, person, actor, at_ms) VALUES (?, ?, ?, ?, '', ?)").bind(c.id, zufall(12) ? 't' + zufall(T) : null, ART[zufall(5)], 'P' + i, i));
  st.push(DB.prepare('UPDATE cons SET rev = rev + 1 WHERE id = ?').bind(c.id));
  for (let i = 0; i < st.length; i += 90) await DB.batch(st.slice(i, i + 90));
  await lade();
  // Unabhängige Gegenrechnung: So holte es die App bis 0.93.3
  const alt = zaehler(DB), q = async (sql: string, ...a: any[]) => (await alt.db.prepare(sql).bind(...a).all()).results as any[];
  const tables = await q("SELECT * FROM game_tables WHERE con_id = ? AND status != 'deleted' ORDER BY start_ms, game", c.id);
  const seats = await q(`SELECT s.id, s.table_id, s.person_id, s.kind, p.name, p.nickname, (p.pin_hash IS NULL AND p.account_id IS NULL) AS manual FROM seats s JOIN game_tables t ON t.id = s.table_id JOIN people p ON p.id = s.person_id
    WHERE t.con_id = ? AND t.status != 'deleted' ORDER BY s.created_ms, s.id`, c.id);
  const hosts = new Map((await q("SELECT DISTINCT p.id, p.name, p.nickname, (p.pin_hash IS NULL AND p.account_id IS NULL) AS manual FROM people p JOIN game_tables t ON p.id IN (t.host_id, t.explainer_id) WHERE t.con_id = ? AND t.status != 'deleted'", c.id)).map(h => [h.id, h]));
  const acts = await q("SELECT table_id, action, person, at_ms FROM (SELECT a.*, ROW_NUMBER() OVER (PARTITION BY table_id ORDER BY id DESC) AS rn FROM activity a WHERE con_id = ? AND table_id IS NOT NULL AND action IN ('beigetreten', 'abgemeldet', 'eroeffnet', 'bearbeitet')) WHERE rn <= 10 ORDER BY table_id, at_ms DESC", c.id);
  const sitz = (s: any) => [s.id, s.person_id, s.name, s.nickname, !!s.manual], soll = tables.map(t => ({ id: t.id, host: [hosts.get(t.host_id)!.name, !!hosts.get(t.host_id)!.manual], x: t.explainer_id ? hosts.get(t.explainer_id)!.name : null,
    players: seats.filter(s => s.table_id === t.id && s.kind === 'player').map(sitz), wait: seats.filter(s => s.table_id === t.id && s.kind === 'wait').map(sitz), acts: acts.filter(a => a.table_id === t.id).map(a => [a.action, a.person, a.at_ms]) }));
  const neuZ = zaehler(DB), p = await buildPart({ ...E, DB: neuZ.db }, c), ist = JSON.parse(p.text);
  const s2 = (s: any) => [s.id, s.personId, s.name, s.nickname, s.manual];
  expect(ist.tables.map((t: any) => ({ id: t.id, host: [t.host.name, t.host.manual], x: t.explainer?.name ?? null, players: t.players.map(s2), wait: t.waitlist.map(s2), acts: t.activity.map((a: any) => [a.action, a.person, a.atMs]) }))).toEqual(soll);
  expect(soll.some(t => t.acts.length === 10) && soll.some(t => t.wait.length > 0) && soll.some(t => t.x)).toBe(true);
  expect(neuZ.z.zeilen).toBeLessThan(alt.z.zeilen / 2);
  expect((await board()).tables.length).toBe(tables.length);
});

it('Je Stand nur einmal: weitere Abrufe kosten fast nichts, auch bei Andrang; ohne Live-Objekt geht es genauso', async () => {
  await DB.prepare('UPDATE cons SET rev = rev + 1 WHERE id = ?').bind(c.id).run(); await lade();
  // Live-Objekt: 30 gleichzeitig, eine Zusammenstellung
  const stub = E.HUB.get(E.HUB.idFromName(c.id)), z = await (runInDurableObject as any)(stub, async (o: any) => { const alt = o.env, k = zaehler(alt.DB); o.env = { ...alt, DB: k.db };
    try { const l = await Promise.all(Array.from({ length: 30 }, () => o.boardPart(c.id, c.rev))) as BoardPart[]; expect(new Set(l.map(p => p.rev + p.text)).size).toBe(1); return k.z; } finally { o.env = alt; } });
  expect(z.gebaut).toBe(1);
  // Server: aus dem Speicher, ohne Live-Objekt und ohne die großen Tabellen
  const erst = await holen(E), k = zaehler(DB), dann = await holen({ ...E, DB: k.db, HUB: kaputt });
  expect(k.z.gebaut).toBe(0); expect(k.z.zeilen).toBeLessThan(15);
  expect({ ...dann.data, now: 0 }).toEqual({ ...erst.data, now: 0 });
  // Neuer Stand, Live-Objekt antwortet nicht: Der Server stellt sie selbst zusammen
  await DB.batch([DB.prepare("UPDATE game_tables SET game = 'Neuer Name' WHERE id = 't1'"), DB.prepare("UPDATE game_tables SET status = 'open' WHERE id = 't1'"), DB.prepare('UPDATE cons SET rev = rev + 1 WHERE id = ?').bind(c.id)]);
  const selbst = await holen({ ...E, HUB: kaputt }); expect([selbst.status, selbst.data.tables.find((t: any) => t.id === 't1').game]).toEqual([200, 'Neuer Name']);
  // Sicherheitsnetz und Zuordnung
  const p = { con: 'a', rev: 5, atMs: 1000, text: '{}', seekers: [] };
  expect([partFits(p, 'a', 5, 2000), partFits(p, 'a', 4, 2000), partFits(p, 'a', 6, 2000), partFits(p, 'b', 5, 2000), partFits(p, 'a', 5, 1000 + PART_MAX_MS), partFits(null, 'a', 0)]).toEqual([true, true, false, false, false, false]);
});

it('Was nicht am Stand hängt, bleibt bei jedem Abruf aktuell: Uhrzeit, Suche nach einer Runde, geschlossene Pinnwand', async () => {
  const a = await board(), r0 = await rev();
  await DB.prepare('INSERT INTO runde_gesucht (id, con_id, person_id, from_ms, until_ms, dur_min, kinds, level, explain, extra, created_ms) VALUES (?, ?, ?, ?, ?, 60, ?, ?, 0, 0, 1)').bind('s1', c.id, 'p1', Date.now(), Date.now() + 1500, '[]', '').run();
  await DB.prepare('UPDATE cons SET rev = rev + 1 WHERE id = ?').bind(c.id).run();
  expect((await board()).seekers.map((s: any) => s.id)).toEqual(['s1']); await new Promise(r => setTimeout(r, 1600));
  const b = await board(); expect(b.seekers).toEqual([]); expect(b.now).toBeGreaterThan(a.now); expect(b.rev).toBe(r0 + 1);
  await DB.prepare("UPDATE cons SET settings = json_set(settings, '$.boardClosed', json('true')) WHERE id = ?").bind(c.id).run(); // ohne neuen Stand
  expect((await board()).con.boardClosed).toBe(true); expect((await call(C + 'board')).status).toBe(401);
  await DB.prepare("UPDATE cons SET settings = json_set(settings, '$.boardClosed', json('false')) WHERE id = ?").bind(c.id).run();
});

it('Nach dem Löschen steht kein Name mehr auf der Pinnwand: Kocheinträge aus der Anmeldung', async () => {
  await DB.prepare("UPDATE cons SET settings = json_set(settings, '$.selfCater', json('true')), rev = rev + 1 WHERE id = ?").bind(c.id).run(); await lade();
  expect((await call(C + 'orga/anmeldung/einstellungen', { enabled: true }, { token: admin })).status).toBe(200);
  const koch = async (name: string, mail: string) => { const r = await anmelden(mail, [gast(name)]); expect(r.status).toBe(201);
    const p = await DB.prepare('SELECT p.id, p.registration_id, g.ref_no FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.con_id = ? AND p.first_name = ?').bind(c.id, name).first();
    await DB.batch([DB.prepare("INSERT INTO cook_entries (id, con_id, day, meal, kind, who, name, text, team, created_ms) VALUES (?, ?, ?, 'abend', 'kochen', ?, ?, 'Suppe', 0, 1)").bind(crypto.randomUUID(), c.id, day(30), 'r:' + p.id, 'Koch ' + name), DB.prepare('UPDATE cons SET rev = rev + 1 WHERE id = ?').bind(c.id)]);
    return { ...p, reg: r.data.token }; };
  const da = async (name: string) => JSON.stringify((await board()).infos.cooking).includes('Koch ' + name);
  const anna = await koch('Anna', 'anna@example.invalid'), bert = await koch('Bert', 'bert@example.invalid'); await koch('Cleo', 'cleo@example.invalid');
  expect([await da('Anna'), await da('Bert'), await da('Cleo')]).toEqual([true, true, true]);
  expect((await call(C + 'anmeldung/meine/loeschen', { confirm: 'LÖSCHEN' }, { reg: anna.reg })).status).toBe(200); expect(await da('Anna')).toBe(false);
  expect((await call(C + 'orga/anmeldung/reg/' + bert.registration_id + '/delete', { confirm: String(bert.ref_no) }, { token: admin })).status).toBe(200); expect([await da('Bert'), await da('Cleo')]).toEqual([false, true]);
  expect((await call(C + 'orga/datenschutz/anmeldungen', { confirm: 'LÖSCHEN' }, { token: admin })).status).toBe(200); expect(await da('Cleo')).toBe(false);
});

it('Sicherung zurückgespielt: der alte Stand erscheint sofort, die Zählung läuft trotzdem weiter', async () => {
  const vorher = (await board()).tables.length, id = await createBackup(E, 'hand');
  await DB.batch([DB.prepare("UPDATE game_tables SET status = 'deleted' WHERE con_id = ?").bind(c.id), DB.prepare('UPDATE cons SET rev = rev + 3 WHERE id = ?').bind(c.id)]);
  expect((await board()).tables.length).toBe(0); const r = await rev();
  await restoreBackup(E, id);
  expect(await rev()).toBeGreaterThan(r); expect((await board()).tables.length).toBe(vorher);
});
