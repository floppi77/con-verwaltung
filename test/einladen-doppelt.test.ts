// „Einladen“ mehrmals im selben Moment: Die eingeladene Person bekommt nur eine Nachricht.
import { expect, it } from 'vitest';
import { C, con, DB, day } from './hilfen-anmeldung';
import { call, konten, kostenlos } from './hilfen-konto';

it('Doppelt eingeladen – nur eine Nachricht', async () => {
  const admin = await con(kostenlos), [anna, bert] = await konten(admin, ['Anna', 'Bert']);
  await DB().prepare("UPDATE cons SET settings = json_set(settings, '$.signupOnlyDuring', json('false'))").run();
  const t = await call(C + 'tables', { day: day(30), clock: '18:00', game: 'Azul', room: 'Saal', maxPlayers: 4, durationMin: 60 }, { person: anna.person }); expect(t.status, JSON.stringify(t.data)).toBe(201);
  const id = t.data.id || t.data.table?.id, row = (await DB().prepare('SELECT id, start_ms, con_id FROM game_tables').first()) as any;
  await DB().prepare("INSERT INTO runde_gesucht (id, con_id, person_id, from_ms, until_ms, dur_min, kinds, kind_text, level, explain, extra, created_ms) VALUES ('g1', ?, ?, ?, ?, 60, '[]', '', '', 0, 0, ?)").bind(row.con_id, bert.personId, row.start_ms - 3600e3, row.start_ms + 7200e3, Date.now()).run();
  const r = await Promise.all([1, 2, 3].map(() => call(C + 'runde/einladen', { tableId: id || row.id, personIds: [bert.personId] }, { person: anna.person })));
  const n = (await DB().prepare('SELECT COUNT(*) AS n FROM direct_messages WHERE to_id = ?').bind(bert.personId).first() as any).n;
  expect(n).toBe(1);
}, 60000);
