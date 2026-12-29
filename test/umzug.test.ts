/* Con auf andere Tage legen: Tische, Programm, Essen und Anmeldungen ziehen mit, fallen weg oder bleiben. Nichts verschwindet ohne ausdrückliche Wahl. */
import { env, exports } from 'cloudflare:workers';
import { beforeAll, beforeEach, expect, it } from 'vitest';

const DB = (env as any).DB as D1Database, C = 'c/umzug/';
let admin = '', conId = '';
const call = async (path: string, body?: unknown, token = admin, person = '') => {
  const res = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.77', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(person ? { 'x-person': person } : {}) } });
  return { status: res.status, data: (await res.json()) as any };
};
const rows = async (sql: string, ...b: unknown[]) => (await DB.prepare(sql).bind(...b).all<any>()).results;
const base = { name: 'Umzug', startTime: '10:00', endTime: '20:00', timeZone: 'Europe/Berlin', signupOnlyDuring: false };
const save = (first: string, last: string, extra: object = {}, token = admin) => call(C + 'orga/settings', { ...base, firstDay: first, lastDay: last, askMove: true, ...extra }, token);
/** Fragen lassen und mit how antworten. */
const move = async (first: string, last: string, how: object, extra: object = {}) => { const q = await save(first, last, extra); expect(q.status, JSON.stringify(q.data)).toBe(409); return save(first, last, { ...extra, move: { stamp: q.data.move.stamp, how } }); };
const group = (q: any, key: string) => q.data.move.groups.find((g: any) => g.key === key);
const berlin = (ms: number) => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).slice(0, 16);

beforeAll(async () => {
  admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Test', password: 'geheim-genug-123', con: { name: 'Umzug', slug: 'umzug', firstDay: '2031-03-27', lastDay: '2031-03-30', startTime: '10:00', endTime: '20:00' } }, '')).data.token;
  conId = (await rows('SELECT id FROM cons'))[0].id;
});
/** Vor jedem Test derselbe Stand: Do 27. bis So 30.03.2031 (in der Nacht zu Sonntag beginnt die Sommerzeit), drei Tische, zwei Programmpunkte, Essen, zwei Anmeldungen. */
beforeEach(async () => {
  for (const t of ['game_tables', 'programme', 'meal_polls', 'cook_entries', 'cook_recipes', 'registrations', 'people']) await DB.prepare(`DELETE FROM ${t} WHERE con_id = ?`).bind(conId).run();
  await DB.prepare("UPDATE cons SET first_day = '2031-03-27', last_day = '2031-03-30', time_zone = 'Europe/Berlin', status = 'active', settings = ? WHERE id = ?").bind(JSON.stringify({ tablesFrom: '2031-03-27 09:00',
    essen: { '2031-03-27': { abend: '18:00' }, '2031-03-30': { mittag: '12:00' } }, mealPlan: { '2031-03-27': ['abend'], '2031-03-28': ['fruehstueck', 'abend'], '2031-03-29': [], '2031-03-30': ['mittag'] } }), conId).run();
  await DB.prepare("INSERT INTO people (id, con_id, name, name_key, created_ms) VALUES ('p1', ?, 'Anna A.', 'annaa', 1)").bind(conId).run();
  const at = (d: string, h: string) => Date.parse(d + 'T' + h + ':00' + (d >= '2031-03-30' ? '+02:00' : '+01:00'));
  for (const [id, game, day, clock] of [['t1', 'Azul', '2031-03-27', '14:00'], ['t2', 'Brass', '2031-03-29', '20:00'], ['t3', 'Catan', '2031-03-30', '10:00']])
    await DB.prepare("INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, max_players, host_id, created_ms) VALUES (?, ?, ?, ?, ?, 120, ?, 'Saal', 4, 'p1', 1)").bind(id, conId, day, clock, at(day, clock), game).run();
  await DB.prepare("INSERT INTO seats (id, table_id, person_id, kind, created_ms) VALUES ('s1', 't2', 'p1', 'player', 1)").run();
  for (const [id, title, day] of [['g1', 'Begrüßung', '2031-03-27'], ['g2', 'Abschied', '2031-03-30']])
    await DB.prepare('INSERT INTO programme (id, con_id, title, day, start_ms, end_ms, created_ms) VALUES (?, ?, ?, ?, ?, ?, 1)').bind(id, conId, title, day, at(day, '11:00'), at(day, '12:00')).run();
  await DB.prepare("INSERT INTO meal_polls (id, con_id, title, created_ms) VALUES ('m1', ?, 'Essen', 1)").bind(conId).run();
  for (const d of ['27', '28', '29', '30']) await DB.prepare("INSERT INTO meal_slots (id, poll_id, day, meal, deadline_ms) VALUES (?, 'm1', ?, 'abend', ?)").bind('x' + d, '2031-03-' + d, at('2031-03-' + d, '09:00')).run();
  await DB.prepare("INSERT INTO meal_choices (slot_id, person_id, created_ms) VALUES ('x28', 'p1', 1)").run();
  for (const d of ['27', '28']) await DB.prepare("INSERT INTO cook_entries (id, con_id, day, meal, kind, who, name, created_ms) VALUES (?, ?, ?, 'abend', 'kochen', 'p:p1', 'Anna', 1)").bind('k' + d, conId, '2031-03-' + d).run();
  for (const [id, no, status, days] of [['r1', 1, 'confirmed', ['2031-03-27', '2031-03-28', '2031-03-29']], ['r2', 2, 'cancelled', ['2031-03-29']]] as const) {
    await DB.prepare("INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, amount, consent_ms, created_ms, updated_ms, status_ms) VALUES (?, ?, ?, ?, ?, ?, 12345, 1, 1, 1, 1)").bind(id, conId, no, id + '@example.invalid', 'h' + id, status).run();
    await DB.prepare("INSERT INTO registrants (id, registration_id, con_id, first_name, last_name, stay, days) VALUES (?, ?, ?, 'Anna', 'Albers', 'night', ?)").bind('q' + id, id, conId, JSON.stringify(days)).run();
  }
});

it('fragt nach und speichert ohne Antwort nichts', async () => {
  const q = await save('2031-04-10', '2031-04-13');
  expect(q.status).toBe(409);
  expect(q.data.move.days).toBe(14);
  expect(group(q, 'tables')).toMatchObject({ n: 3, out: 3, left: 0, must: true, how: ['shift', 'all'] });
  expect(group(q, 'programme')).toMatchObject({ n: 2, out: 2, how: ['shift', 'all', 'keep'] });
  expect(group(q, 'food').names).toEqual(['2031-03-27', '2031-03-28', '2031-03-29', '2031-03-30']);
  expect(group(q, 'regs')).toMatchObject({ n: 1, out: 1, left: 0, how: ['shift', 'keep'] });
  expect((await rows('SELECT first_day FROM cons'))[0].first_day).toBe('2031-03-27');
  // ohne Rückfrage (alte Seite): wie bisher abgelehnt
  expect((await call(C + 'orga/settings', { ...base, firstDay: '2031-04-10', lastDay: '2031-04-13' })).data.error).toMatch(/3 Tische .* außerhalb des neuen Zeitraums/);
});

it('zieht alles um denselben Abstand mit: Uhrzeiten, Zeitumstellung, Antworten und Beträge bleiben', async () => {
  const all = { tables: 'shift', programme: 'shift', food: 'shift', regs: 'shift' };
  const r = await move('2031-04-10', '2031-04-13', all, { tablesFrom: '2031-03-27 09:00' });
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  expect((await rows("SELECT id, day, start_ms FROM game_tables WHERE status = 'open' ORDER BY id")).map(x => [x.id, x.day, berlin(x.start_ms)])).toEqual([
    ['t1', '2031-04-10', '2031-04-10 14:00'], ['t2', '2031-04-12', '2031-04-12 20:00'], ['t3', '2031-04-13', '2031-04-13 10:00']]);
  expect(await rows('SELECT table_id FROM seats')).toEqual([{ table_id: 't2' }]);
  expect((await rows('SELECT day, start_ms, end_ms FROM programme ORDER BY id')).map(x => [x.day, berlin(x.start_ms), berlin(x.end_ms)])).toEqual([['2031-04-10', '2031-04-10 11:00', '2031-04-10 12:00'], ['2031-04-13', '2031-04-13 11:00', '2031-04-13 12:00']]);
  expect((await rows('SELECT id, day, deadline_ms FROM meal_slots ORDER BY id')).map(x => [x.id, x.day, berlin(x.deadline_ms)])).toEqual(['10', '11', '12', '13'].map((d, i) => ['x' + (27 + i), '2031-04-' + d, '2031-04-' + d + ' 09:00']));
  expect(await rows('SELECT slot_id FROM meal_choices')).toEqual([{ slot_id: 'x28' }]);
  expect((await rows('SELECT day FROM cook_entries ORDER BY id')).map(x => x.day)).toEqual(['2031-04-10', '2031-04-11']);
  const s = JSON.parse((await rows('SELECT settings FROM cons'))[0].settings);
  expect(s.tablesFrom).toBe('2031-04-10 09:00');
  expect(s.essen).toEqual({ '2031-04-10': { abend: '18:00' }, '2031-04-13': { mittag: '12:00' } });
  expect(s.mealPlan).toEqual({ '2031-04-10': ['abend'], '2031-04-11': ['fruehstueck', 'abend'], '2031-04-12': [], '2031-04-13': ['mittag'] });
  expect(await rows('SELECT g.id, g.amount, p.days FROM registrations g JOIN registrants p ON p.registration_id = g.id ORDER BY g.id')).toEqual([
    { id: 'r1', amount: 12345, days: '["2031-04-10","2031-04-11","2031-04-12"]' }, { id: 'r2', amount: 12345, days: '["2031-04-12"]' }]);
  expect(r.data.warnings.join()).toContain('Tische eröffnen ab');
  // zurück: genau der alte Stand
  expect((await move('2031-03-27', '2031-03-30', all, { tablesFrom: '2031-04-10 09:00' })).status).toBe(200);
  expect((await rows('SELECT start_ms FROM game_tables ORDER BY id')).map(x => berlin(x.start_ms))).toEqual(['2031-03-27 14:00', '2031-03-29 20:00', '2031-03-30 10:00']);
});

it('um einen Tag nach vorn: Tage stoßen nicht aneinander, auch wenn alles hineinpasst wird gefragt', async () => {
  const q = await save('2031-03-26', '2031-03-29');
  expect(group(q, 'tables')).toMatchObject({ n: 3, out: 1, must: true, how: ['shift', 'outside', 'all'] });
  expect((await move('2031-03-26', '2031-03-29', { tables: 'shift', programme: 'shift', food: 'shift', regs: 'shift' })).status).toBe(200);
  expect((await rows('SELECT day FROM meal_slots ORDER BY id')).map(x => x.day)).toEqual(['2031-03-26', '2031-03-27', '2031-03-28', '2031-03-29']);
  expect((await rows('SELECT start_ms FROM game_tables ORDER BY id')).map(x => berlin(x.start_ms))).toEqual(['2031-03-26 14:00', '2031-03-28 20:00', '2031-03-29 10:00']);
});

it('verkürzen: nur Unpassendes oder alles löschen, Mitverschieben gibt es nicht', async () => {
  const q = await save('2031-03-27', '2031-03-29');
  expect(q.data.move.days).toBe(0);
  expect(group(q, 'tables')).toMatchObject({ out: 1, how: ['outside', 'all'], must: true });
  expect((await save('2031-03-27', '2031-03-29', { move: { stamp: q.data.move.stamp, how: { tables: 'shift', programme: 'keep', food: 'keep' } } })).status).toBe(400);
  const r = await move('2031-03-27', '2031-03-29', { tables: 'outside', programme: 'outside', food: 'outside' });
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  expect((await rows("SELECT id FROM game_tables WHERE status != 'deleted' ORDER BY id")).map(x => x.id)).toEqual(['t1', 't2']);
  expect((await rows('SELECT id FROM programme')).map(x => x.id)).toEqual(['g1']);
  expect((await rows('SELECT id FROM meal_slots ORDER BY id')).map(x => x.id)).toEqual(['x27', 'x28', 'x29']);
  expect(JSON.parse((await rows('SELECT settings FROM cons'))[0].settings).essen).toEqual({ '2031-03-27': { abend: '18:00' } });
  expect(r.data.warnings.join()).toMatch(/Anna Albers/); // Nacht auf den 30. gibt es nicht mehr: nur Hinweis, die Anmeldung bleibt
  expect((await rows("SELECT days FROM registrants WHERE id = 'qr1'"))[0].days).toContain('2031-03-29');
});

it('kürzer und verschoben: Was auch danach nicht passt, wird genannt und fällt weg; alle löschen', async () => {
  const q = await save('2031-04-10', '2031-04-11');
  expect(group(q, 'tables')).toMatchObject({ out: 3, left: 2 });
  expect((await move('2031-04-10', '2031-04-11', { tables: 'shift', programme: 'all', food: 'shift', regs: 'keep' })).status).toBe(200);
  expect((await rows("SELECT id FROM game_tables WHERE status != 'deleted'")).map(x => x.id)).toEqual(['t1']);
  expect(await rows('SELECT id FROM programme')).toEqual([]);
  expect((await rows('SELECT day FROM meal_slots ORDER BY id')).map(x => x.day)).toEqual(['2031-04-10', '2031-04-11']);
  expect((await rows("SELECT days FROM registrants WHERE id = 'qr1'"))[0].days).toContain('2031-03-27');
});

it('kam inzwischen ein Tisch dazu, wird neu gefragt statt mehr zu löschen als angezeigt', async () => {
  const q = await save('2031-04-10', '2031-04-13');
  await DB.prepare("INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, max_players, host_id, created_ms) SELECT 't9', con_id, day, '16:00', start_ms, 60, 'Dixit', room, 4, host_id, 1 FROM game_tables WHERE id = 't1'").run();
  const r = await save('2031-04-10', '2031-04-13', { move: { stamp: q.data.move.stamp, how: { tables: 'all', programme: 'all', food: 'keep', regs: 'keep' } } });
  expect(r.status).toBe(409); expect(group(r, 'tables').n).toBe(4);
  expect((await rows("SELECT id FROM game_tables WHERE status != 'deleted'")).length).toBe(4);
});

it('andere Zeitzone und Umzug zugleich: Die Uhrzeit bleibt', async () => {
  expect((await move('2031-04-10', '2031-04-13', { tables: 'shift', programme: 'shift', food: 'keep', regs: 'keep' }, { timeZone: 'Europe/London' })).status).toBe(200);
  expect((await rows("SELECT start_ms FROM game_tables WHERE id = 't1'")).map(x => new Date(x.start_ms).toLocaleString('sv-SE', { timeZone: 'Europe/London' }).slice(0, 16))).toEqual(['2031-04-10 14:00']);
});

it('Orga-Link darf den Zeitraum nicht verschieben; gleicher Zeitraum fragt nie', async () => {
  const key = (await call(C + 'orga/keys', { label: 'Helfer' })).data.key;
  const orga = (await call(C + 'orga/login', { key }, '')).data.token;
  expect((await save('2031-04-10', '2031-04-13', {}, orga)).status).toBe(403);
  expect((await save('2031-03-27', '2031-03-30')).status).toBe(200);
});

it('Raum löschen: Partien umziehen oder ausdrücklich mitlöschen', async () => {
  expect((await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Keller' }] })).status).toBe(200);
  expect((await call(C + 'orga/rooms', { rooms: [{ name: 'Keller' }] })).data.error).toMatch(/noch 3 Partien/);
  expect((await call(C + 'orga/rooms', { rooms: [{ name: 'Keller' }], dropTables: { from: 'Saal', n: 2 } })).status).toBe(409);
  const r = await call(C + 'orga/rooms', { rooms: [{ name: 'Keller' }], dropTables: { from: 'Saal', n: 3 } });
  expect(r.data).toMatchObject({ ok: true, dropped: 3 });
  expect(await rows("SELECT id FROM game_tables WHERE status != 'deleted'")).toEqual([]);
  await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }] });
});
