import { env } from 'cloudflare:workers';
import { beforeAll, expect, it } from 'vitest';
import worker from '../src/index';
import { createTable } from '../src/module/pinnwand/tables';
import { loadCon } from '../src/con';
import { C, call, con, day } from './hilfen-anmeldung';

/* Viele eröffnen gleichzeitig: Jede Öffnung braucht wenige Datenbankabfragen, egal wie viele andere gerade speichern. */
const DB = (env as any).DB, warte = () => new Promise(r => setTimeout(r, 2 + Math.random() * 6)); // Laufzeit wie zwischen Worker und Datenbank
/** Datenbank mit Laufzeit, Zähler und (patch) einstreubaren Fehlern. */
const zaehlend = (patch?: (sql: string, art: string) => void) => {
  const n = { sql: 0 }, wrap = (st: any, q: string): any => ({ st, q, bind: (...a: unknown[]) => wrap(st.bind(...a), q),
    ...Object.fromEntries(['first', 'all', 'run'].map(f => [f, async (...a: unknown[]) => { n.sql++; await warte(); patch?.(q, f); return st[f](...a); }])) });
  return { n, env: { ...(env as any), CTX: undefined, DB: { prepare: (q: string) => wrap(DB.prepare(q), q), batch: async (l: any[]) => { n.sql += l.length; await warte(); const r = await DB.batch(l.map(x => x.st)); patch?.(l.map(x => x.q).join(';'), 'batch'); return r; } } } as any };
};
const anfrage = (token: string, body: object) => new Request('https://example.com/api/' + C + 'tables', { method: 'POST', headers: { 'content-type': 'application/json', 'x-person': token }, body: JSON.stringify(body) });
const tisch = (x: object = {}) => ({ day: day(30), clock: '15:00', game: 'Catan', room: 'Saal', maxPlayers: 4, durationMin: 120, hostPlays: true, ...x });
let admin = '', nr = 0;
beforeAll(async () => { admin = await con({ enabled: false }); });
const gaeste = async (n: number) => { const t: string[] = []; for (let i = 0; i < n; i++) t.push((await call(C + 'identify', { name: 'Gast ' + nr++, pin: '4839' })).data.token); expect(t.every(Boolean)).toBe(true); return t; };
const zahl = async (tabelle: string) => (await DB.prepare('SELECT COUNT(*) AS n FROM ' + tabelle).first()).n as number;
const con0 = () => loadCon(env as any, C.split('/')[1]);

it('40 Personen eröffnen gleichzeitig: nicht mehr Abfragen je Öffnung als allein', async () => {
  const tokens = await gaeste(41), c = await con0();
  const eins = zaehlend(); expect((await createTable(anfrage(tokens[40], tisch()), eins.env, c)).status).toBe(201);
  const z = zaehlend(), st = await Promise.all(tokens.slice(0, 40).map((t, i) => createTable(anfrage(t, tisch({ game: 'Spiel ' + i })), z.env, c).then(r => r.status, e => e.status || String(e))));
  expect(st.filter(x => x !== 201)).toEqual([]);
  expect(z.n.sql / 40, 'Abfragen je Öffnung (allein: ' + eins.n.sql + ')').toBeLessThanOrEqual(eins.n.sql + 1);
});

it('Derselbe Vorgang noch einmal legt keinen zweiten Tisch und kein zweites Angebot an', async () => {
  const [a, b] = await gaeste(2), tische = await zahl('game_tables'), once = 'vorgang-0123456789';
  const open = (token: string, x: object) => call(C + 'tables', tisch(x), { headers: { 'x-person': token } });
  const erst = await open(a, { once }), nochmal = await open(a, { once });
  expect([erst.status, nochmal.status, nochmal.data.id === erst.data.id]).toEqual([201, 200, true]);
  const zugleich = await Promise.all([1, 2, 3, 4].map(() => open(a, { once: once + '-b' })));
  expect(new Set(zugleich.map(r => r.data.id)).size, JSON.stringify(zugleich)).toBe(1);
  // Fremde Person mit demselben Schlüssel: eigener Tisch, kein Zugriff auf den anderen
  const fremd = await open(b, { once }); expect([fremd.status, fremd.data.id === erst.data.id]).toEqual([201, false]);
  expect((await open(a, {})).data.id).not.toBe((await open(a, {})).data.id); // ohne Schlüssel (alte Seite) wie bisher
  for (const schlecht of ['kurz', 'x'.repeat(65), 'mit leerzeichen 12345', { a: 1 }, 5]) expect([schlecht, (await open(a, { once: schlecht })).status]).toEqual([schlecht, 400]);
  expect(await zahl('game_tables') - tische).toBe(5);
  const mk = (token: string, k?: string) => call(C + 'market', { title: 'Azul', price: '10', condition: '', note: '', once: k }, { headers: { 'x-person': token } });
  const m = await Promise.all([mk(a, once), mk(a, once), mk(a, once)]); expect(new Set(m.map(r => r.data.id)).size, JSON.stringify(m)).toBe(1);
  expect((await mk(b, once)).data.id).not.toBe(m[0].data.id);
  expect(await zahl('market_items')).toBe(2);
});

it('Scheitert erst etwas nach dem Speichern, heißt die Antwort trotzdem „gespeichert“; Überlast meldet 503 mit klarem Text', async () => {
  const [a] = await gaeste(1), tische = await zahl('game_tables'), c = await con0(), voll = () => { throw new Error('D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.'); };
  let gespeichert = false;
  const danach = zaehlend((sql, art) => { if (gespeichert) voll(); if (art === 'batch' && /INSERT INTO game_tables/.test(sql)) gespeichert = true; });
  expect((await createTable(anfrage(a, tisch()), danach.env, c)).status).toBe(201); expect(gespeichert).toBe(true);
  // Überlast vor dem Speichern: nichts angelegt, 503 statt 500
  const { errorResponse } = await import('../src/http'), vorher = zaehlend(sql => { if (/FROM game_tables/.test(sql) || /INSERT/.test(sql)) voll(); });
  const e = await createTable(anfrage(a, tisch({ once: 'vorgang-0123456789' })), vorher.env, c).then(() => null, x => x), r = errorResponse(e);
  expect(r.status).toBe(503); expect(((await r.json()) as any).error).toContain('Unsere Server sind gerade überlastet'); expect(await zahl('game_tables') - tische).toBe(1);
  expect(errorResponse(new Error('irgendwas')).status).toBe(500);
});

/** Ganze Anfrage durch den Worker mit Datenbank z.env; wartet auch die Arbeit nach der Antwort ab. */
const senden = async (z: { env: any }, path: string, init: { body?: object; headers?: Record<string, string>; cf?: object }) => {
  const jobs: Promise<unknown>[] = [], req = new Request('https://example.com' + path, { method: init.body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.7', ...init.headers }, body: init.body && JSON.stringify(init.body) });
  if (init.cf) Object.defineProperty(req, 'cf', { value: init.cf });
  const r = await (worker as any).fetch(req, z.env, { waitUntil: (x: Promise<unknown>) => jobs.push(x), passThroughOnException() {} }), text = await r.text(); await Promise.allSettled(jobs);
  return { status: r.status as number, text, data: (() => { try { return JSON.parse(text); } catch { return null; } })() };
};
const VOLL = 'D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.';
const LIMIT = "D1_ERROR: Your account has exceeded D1's free tier daily row write limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.";

it('Mitspielen, Warteliste und Spiel: zweiter Versuch nach Überlast legt nichts doppelt an und meldet Erfolg', async () => {
  const [host, a, b, c1] = await gaeste(4), once = 'vorgang-0123456789', kopf = (t: string) => ({ 'x-person': t, authorization: 'Bearer ' + admin });
  const id = (await call(C + 'tables', tisch({ maxPlayers: 1, hostPlays: false }), { headers: { 'x-person': host } })).data.id;
  const log = async (action: string) => (await DB.prepare('SELECT COUNT(*) AS n FROM activity WHERE table_id = ? AND action = ?').bind(id, action).first()).n;
  const plaetze = async () => (await DB.prepare('SELECT kind FROM seats WHERE table_id = ? ORDER BY kind').bind(id).all()).results.map((x: any) => x.kind);
  // Platz ist gespeichert, danach bricht die Datenbank weg: 503, der nächste Versuch heilt es
  const bricht = (was: RegExp) => { let n = 0; return zaehlend(sql => { if (was.test(sql) && !n) { n = 1; return; } if (n === 1 && /INSERT INTO activity/.test(sql)) { n = 2; throw new Error(VOLL); } }); };
  const p = '/api/' + C + 'tables/' + id;
  // zaehlend wirft bei batch erst nach dem Speichern: Protokoll steht dann schon, es darf beim zweiten Mal nicht noch einmal kommen
  const erst = await senden(bricht(/INSERT INTO seats/), p + '/join', { body: { once }, headers: kopf(a) }); expect([erst.status, erst.data.busy]).toEqual([503, true]);
  expect(await plaetze()).toEqual(['player']);
  // … und die Pinnwand zeigt ihn schon, auch ohne zweiten Versuch
  expect((await call(C + 'board', undefined, { headers: kopf(a) })).data.tables.find((t: any) => t.id === id).players.length).toBe(1);
  for (let i = 0; i < 2; i++) expect((await call(C + 'tables/' + id + '/join', { once }, { headers: kopf(a) })).status).toBe(200);
  expect([await plaetze(), await log('beigetreten')]).toEqual([['player'], 1]);
  // Anderer Vorgang, alte Seite ohne Schlüssel oder fremde Person mit demselben Schlüssel: wie bisher abgelehnt
  expect((await call(C + 'tables/' + id + '/join', { once: once + '-neu' }, { headers: kopf(a) })).status).toBe(409);
  expect((await call(C + 'tables/' + id + '/join', {}, { headers: kopf(a) })).status).toBe(409);
  const voll = await call(C + 'tables/' + id + '/join', { once }, { headers: kopf(b) }); expect([voll.status, voll.data.full]).toEqual([409, true]);
  // Warteliste genauso
  const w1 = await senden(bricht(/INSERT INTO seats/), p + '/wait', { body: { once }, headers: kopf(b) }); expect(w1.status).toBe(503);
  await DB.prepare("DELETE FROM activity WHERE table_id = ? AND action = 'warteliste'").bind(id).run(); // als wäre auch das Protokoll nicht mehr gespeichert worden: kommt beim zweiten Mal nach
  const w2 = await call(C + 'tables/' + id + '/wait', { once }, { headers: kopf(b) }); expect([w2.status, w2.data.position]).toEqual([200, 1]);
  expect([await plaetze(), await log('warteliste')]).toEqual([['player', 'wait'], 1]);
  expect((await call(C + 'tables/' + id + '/wait', { once: once + '-neu' }, { headers: kopf(b) })).status).toBe(409);
  // Viermal zugleich abgeschickt: ein Platz, viermal Erfolg
  const frei = (await call(C + 'tables', tisch({ maxPlayers: 4, hostPlays: false }), { headers: { 'x-person': host } })).data.id;
  const st = await Promise.all([1, 2, 3, 4].map(() => call(C + 'tables/' + frei + '/join', { once }, { headers: kopf(c1) }).then(r => r.status))); expect(st).toEqual([200, 200, 200, 200]);
  expect((await DB.prepare('SELECT COUNT(*) AS n FROM seats WHERE table_id = ?').bind(frei).first()).n).toBe(1);
  expect((await DB.prepare("SELECT COUNT(*) AS n FROM activity WHERE table_id = ? AND action = 'beigetreten'").bind(frei).first()).n).toBe(1);
  // Mitgebrachtes Spiel
  const spiel = (x: object) => call(C + 'games', { title: 'Heat', note: '', lendable: false, ...x }, { headers: { 'x-person': a } });
  expect([(await spiel({ once })).status, (await spiel({ once })).status, (await spiel({ once: once + '-neu' })).status, (await spiel({})).status]).toEqual([201, 201, 409, 409]);
  expect(await zahl('brought_games')).toBe(1);
});

it('Tageslimit der Datenbank: klare Meldung mit Uhrzeit am Ort des Geräts und Bitte an die Orga, auch beim Öffnen der Seite', async () => {
  const zu = (text: string) => zaehlend(() => { throw new Error(text); }), slug = C.split('/')[1];
  const naechste = (timeZone: string) => new Intl.DateTimeFormat('de-DE', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date((Math.floor(Date.now() / 864e5) + 1) * 864e5));
  const r = await senden(zu(LIMIT), '/api/' + C + 'board', {}); expect([r.status, r.data.limit, r.data.busy]).toEqual([503, true, undefined]);
  expect(r.data.error).toContain('Ab ' + naechste('Europe/Berlin') + ' Uhr'); expect(r.data.error).toMatch(/Bitte gib der Orga Bescheid\.$/);
  expect((await senden(zu(LIMIT.replace('write', 'read')), '/api/' + C + 'board', { cf: { timezone: 'America/New_York' } })).data.error).toContain('Ab ' + naechste('America/New_York') + ' Uhr');
  expect((await senden(zu(LIMIT), '/api/' + C + 'board', { headers: { cookie: 'cv_lang=en' } })).data.error).toMatch(/at \d\d:\d\d, .*let the organisers know/);
  // Orga und Admins sind selbst die Orga
  for (const p of ['/api/' + C + 'orga/people', '/api/admin/me']) { const o = await senden(zu(LIMIT), p, { headers: { authorization: 'Bearer ' + admin } }); expect([p, o.status, /Orga Bescheid/.test(o.data.error)]).toEqual([p, 503, false]); }
  // Seite öffnen: Hinweis statt Cloudflare-Fehlerseite; nur bei Überlast lädt sie sich selbst neu
  const seite = await senden(zu(LIMIT), '/c/' + slug, {}); expect(seite.status).toBe(503); expect(seite.text).toContain('Heute geht leider nichts mehr'); expect(seite.text).toContain('Orga Bescheid'); expect(seite.text).not.toContain('http-equiv="refresh"');
  const kurz = await senden(zu(VOLL), '/c/' + slug + '/anmeldung', {}); expect(kurz.status).toBe(503); expect(kurz.text).toContain('Unsere Server sind gerade überlastet'); expect(kurz.text).toMatch(/http-equiv="refresh" content="(6|7|8|9|10|11|12)"/); expect(kurz.text).toContain('href="/c/' + slug + '/anmeldung"');
  await expect(senden(zu('irgendwas'), '/c/' + slug, {})).rejects.toThrow('irgendwas'); // echte Fehler nicht verstecken
});

it('Fester Tisch: auch im Ansturm nur eine Partie zur selben Zeit, verschiedene Tische bremsen sich nicht', async () => {
  await call(C + 'orga/tische', { spots: [{ name: '1' }, { name: '2' }, { name: '3' }] }, { token: admin });
  await call(C + 'orga/settings', { name: 'Q', subtitle: '', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00', tableFields: { spot: true } }, { token: admin });
  const tokens = await gaeste(12), c = await con0(), z = zaehlend();
  const st = await Promise.all(tokens.map((t, i) => createTable(anfrage(t, tisch({ spot: String(1 + i % 3) })), z.env, c).then(r => r.status, e => e.status || String(e))));
  expect([st.filter(x => x === 201).length, st.filter(x => x === 409).length], JSON.stringify(st)).toEqual([3, 9]);
  const { results } = await DB.prepare("SELECT spot, COUNT(*) AS n FROM game_tables WHERE spot != '' GROUP BY spot ORDER BY spot").all();
  expect(results).toEqual([{ spot: '1', n: 1 }, { spot: '2', n: 1 }, { spot: '3', n: 1 }]);
  expect((await DB.prepare("SELECT COUNT(*) AS n FROM reg_guard WHERE con_id LIKE 'tisch:%:%'").first()).n).toBeGreaterThan(0);
  // Con löschen nimmt auch die Einträge je Tisch mit
  await DB.batch((await import('../src/con')).deleteConStmts(env as any, c.id));
  expect((await DB.prepare("SELECT COUNT(*) AS n FROM reg_guard WHERE con_id LIKE 'tisch:%'").first()).n).toBe(0);
});
