// Cons in anderen Zeitzonen: Uhrzeiten gelten am Con-Ort, auch nach einem Wechsel der Zeitzone.
import { expect, it } from 'vitest';
import { C, DB, con } from './hilfen-anmeldung';
import { call, kostenlos } from './hilfen-konto';
import { zonedMs, zonedParts } from '../src/tz';

const day = (off: number) => new Date(Date.now() + off * 864e5).toISOString().slice(0, 10);
it('Neue Con mit Zeitzone; Wechsel behält alle Uhrzeiten; ungültige Zone abgelehnt', async () => {
  const token = await con(kostenlos), T = { token };
  const neu = { name: 'NY', slug: 'ny-con', firstDay: day(30), lastDay: day(32), startTime: '10:00', endTime: '18:00', status: 'active' };
  for (const timeZone of ['Mars/Olymp', 'EST5EDT x', '', 'Etc/GMT+5']) expect((await call('cons', { ...neu, timeZone }, T)).status).toBe(400);
  expect((await call('cons', { ...neu, timeZone: 'America/New_York' }, T)).status).toBe(201);
  const N = 'c/ny-con/', b = (await call(N + 'board')).data.con;
  expect(b.timeZone).toBe('America/New_York'); expect(b.startMs).toBe(zonedMs(day(30), '10:00', 'America/New_York'));
  // nächste Con ohne Angabe: dieselbe Zeitzone wie die zuletzt angelegte
  await call('cons', { ...neu, slug: 'ny-zwei' }, T);
  expect(await DB().prepare("SELECT time_zone FROM cons WHERE slug = 'ny-zwei'").first('time_zone')).toBe('America/New_York');

  // Tisch, Programmpunkt, Essensabfrage eintragen, dann nach London umziehen
  await call(N + 'orga/rooms', { rooms: [{ name: 'Hall' }] }, T);
  const p = (await call(N + 'identify', { name: 'Ann Lee', pin: '4826' })).data.token;
  const t = await call(N + 'tables', { day: day(31), clock: '14:00', game: 'Azul', room: (await call(N + 'board')).data.rooms[0]?.name ?? '', maxPlayers: 4, hostPlays: true }, { person: p }); expect(t.data.error).toBeUndefined();
  const id = (await DB().prepare("SELECT id FROM cons WHERE slug = 'ny-con'").first('id')) as string, ny = 'America/New_York', now = Date.now();
  const at = (d: string, c: string) => zonedMs(d, c, ny);
  await DB().prepare('INSERT INTO programme (id, con_id, title, day, start_ms, end_ms, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), id, 'Welcome', day(30), at(day(30), '20:00'), at(day(31), '01:30'), now).run();
  await DB().prepare("INSERT INTO meal_polls (id, con_id, title, note, open_from_ms, edit_until_ms, active, created_ms) VALUES ('p1', ?, 'Pizza', '', 0, ?, 1, ?)").bind(id, at(day(30), '12:15'), now).run();
  await DB().prepare("INSERT INTO meal_slots (id, poll_id, day, meal, deadline_ms) VALUES ('s1', 'p1', ?, 'abend', ?)").bind(day(31), at(day(31), '12:00')).run();
  const c = (await call(N + 'board')).data.con, body = { ...c, stamp: c.formStamp };
  expect((await call(N + 'orga/settings', { ...body, timeZone: 'Atlantis/X' }, T)).status).toBe(400);
  const r = await call(N + 'orga/settings', { ...body, timeZone: 'Europe/London' }, T); expect(r.data.error).toBeUndefined();
  const gb = 'Europe/London', clock = (ms: unknown) => { const x = zonedParts(Number(ms), gb); return x.date + ' ' + x.clock; };
  const one = async (sql: string) => (await DB().prepare(sql).bind(id).first()) as Record<string, number>;
  expect(clock((await one('SELECT start_ms FROM game_tables WHERE con_id = ?')).start_ms)).toBe(day(31) + ' 14:00');
  const pr = await one('SELECT start_ms, end_ms FROM programme WHERE con_id = ?'); expect([clock(pr.start_ms), clock(pr.end_ms)]).toEqual([day(30) + ' 20:00', day(31) + ' 01:30']);
  const mp = await one('SELECT open_from_ms, edit_until_ms FROM meal_polls WHERE con_id = ?'); expect(mp.open_from_ms).toBe(0); expect(clock(mp.edit_until_ms)).toBe(day(30) + ' 12:15');
  expect(clock(((await DB().prepare("SELECT deadline_ms FROM meal_slots WHERE id = 's1'").first()) as { deadline_ms: number }).deadline_ms)).toBe(day(31) + ' 12:00');
  const nb = (await call(N + 'board')).data; expect(nb.con.timeZone).toBe(gb); expect(nb.tables[0].clock).toBe('14:00');
  // ohne Änderung der Zeitzone bewegt sich nichts; die andere Con bleibt unberührt
  expect((await call(N + 'orga/settings', { ...nb.con, stamp: nb.con.formStamp }, T)).status).toBe(200);
  expect(clock((await one('SELECT start_ms FROM game_tables WHERE con_id = ?')).start_ms)).toBe(day(31) + ' 14:00');
  expect(await DB().prepare("SELECT time_zone FROM cons WHERE slug = 'ny-zwei'").first('time_zone')).toBe('America/New_York');
}, 30000);
