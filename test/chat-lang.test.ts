// Tisch-Chat mit mehr als 300 Nachrichten zeigt die neuesten
import { expect, it } from 'vitest';
import { C, con, DB } from './hilfen-anmeldung';
import { call, day, konten, kostenlos } from './hilfen-konto';
it('Die neueste Nachricht ist auch nach 300 Nachrichten zu sehen', async () => {
  const admin = await con(kostenlos), [a] = await konten(admin, ['Anna']);
  await call(C + 'tables', { game: 'Azul', room: 'Saal', day: day(30), clock: '15:00', duration: 60, durationMin: 60, maxPlayers: 4 }, { person: a.person });
  const id = (await DB().prepare('SELECT id FROM game_tables LIMIT 1').first() as any).id, now = Date.now() - 9e8;
  const ins = DB().prepare('INSERT INTO table_messages (id, table_id, person_id, text, created_ms) VALUES (?, ?, ?, ?, ?)');
  for (let k = 0; k < 6; k++) await DB().batch(Array.from({ length: 50 }, (_, i) => ins.bind('m' + k + '-' + i, id, a.personId, 'alt ' + (k * 50 + i), now + k * 50 + i)));
  expect((await call(C + 'tables/' + id + '/chat', { text: 'Wir spielen jetzt im Kaminzimmer' }, { person: a.person })).status).toBe(201);
  const g = await call(C + 'tables/' + id + '/chat', undefined, { person: a.person });
  expect(g.status).toBe(200);
  const texte = g.data.messages.map((m: any) => m.text);
  expect(texte).toHaveLength(300); expect(texte[0]).toBe('alt 1'); expect(texte[299]).toBe('Wir spielen jetzt im Kaminzimmer'); // älteste zuerst
});
