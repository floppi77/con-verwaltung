// Großer Tisch mit eigenem Titel bleibt bearbeitbar, wenn der Titel aus der Schnellauswahl verschwindet.
import { expect, it } from 'vitest';
import { C, call, con, day } from './hilfen-anmeldung';

it('bestehender großer Tisch bleibt bearbeitbar, auch wenn die Orga den Titel aus der Schnellauswahl nimmt', async () => {
  const T = { token: await con() };
  const pick = { title: 'Riesen-Bingo', icon: '🎯', durationMin: 60, maxPlayers: 60, description: '', hostPlays: false };
  const q = await call(C + 'orga/schnellauswahl', { builtins: {}, custom: [pick] }, T);
  expect(q.status, JSON.stringify(q.data)).toBe(200);
  const h = (await call(C + 'orga/people/create', { firstName: 'Hanna', lastName: 'Host', name: 'Hanna', pin: '4826' }, T)).data;
  const p = (await call(C + 'identify', { name: h.person.name, firstName: 'Hanna', lastName: 'Host', pin: '4826' })).data.token;
  const body = { day: day(31), clock: '15:00', game: 'Riesen-Bingo', room: 'Saal', maxPlayers: 60, description: 'alt', durationMin: 60 };
  const t = await call(C + 'tables', body, { person: p, ...T });
  expect(t.status, 'Kontrolle: 60 Plätze mit eigenem Titel ' + JSON.stringify(t.data)).toBeLessThan(300);
  expect((await call(C + 'tables/' + t.data.id + '/edit', { ...body, description: 'neu' }, { person: p, ...T })).status, 'Kontrolle: bearbeiten geht').toBe(200);
  expect((await call(C + 'orga/schnellauswahl', { builtins: {}, custom: [] }, T)).status).toBe(200);
  const e = await call(C + 'tables/' + t.data.id + '/edit', { ...body, description: 'Treffpunkt geändert' }, { person: p, ...T });
  expect(e.status, 'nur die Beschreibung geändert: ' + JSON.stringify(e.data)).toBe(200);
});
