// Speichern von einer veralteten Seite überschreibt Änderungen anderer nicht still (Räume, Tische, Schnellauswahl, Essensplan).
import { expect, it } from 'vitest';
import { C, call, con } from './hilfen-anmeldung';

it('Raumliste, Schnellauswahl und Essensplan lehnen veraltete Stände ab', async () => {
  const admin = await con(), T = { token: admin };
  // Räume: base = Stand der Seite
  const saal = [{ name: 'Saal', hint: '', room: '' }];
  expect((await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }] }, T)).status).toBe(200);
  expect((await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Foyer' }], base: saal }, T)).status).toBe(200);
  const alt = await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Keller' }], base: saal }, T);
  expect(alt.status).toBe(409);
  expect(alt.data.stale).toBe(true);
  const board = (await call(C + 'board', undefined, T)).data;
  expect(board.rooms.map((r: any) => r.name).sort()).toEqual(['Foyer', 'Saal']);
  // mit aktuellem Stand und ohne base (Wiederherstellen, ältere Seiten) geht es
  expect((await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Foyer' }, { name: 'Keller' }], base: board.rooms }, T)).status).toBe(200);
  expect((await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }] }, T)).status).toBe(200);

  // Schnellauswahl
  const qp = (await call(C + 'orga/schnellauswahl', undefined, T)).data;
  const s1 = await call(C + 'orga/schnellauswahl', { builtins: { ...qp.builtins, quiz: false }, custom: qp.custom, stamp: qp.stamp }, T);
  expect(s1.status).toBe(200);
  expect((await call(C + 'orga/schnellauswahl', { builtins: { ...qp.builtins, botc: false }, custom: qp.custom, stamp: qp.stamp }, T)).status).toBe(409);
  expect((await call(C + 'orga/schnellauswahl', { builtins: { ...s1.data.builtins, botc: false }, custom: s1.data.custom, stamp: s1.data.stamp }, T)).status).toBe(200);

  // Essensplan
  const stamp0 = (await call(C + 'board', undefined, T)).data.con.mealStamp as string;
  expect(stamp0).toBeTruthy();
  const m1 = await call(C + 'orga/meals', { essen: {}, stamp: stamp0 }, T);
  expect(m1.status).toBe(200);
  const m2 = await call(C + 'orga/meals', { essen: {}, selfCater: true, stamp: stamp0 }, T);
  expect(m2.status).toBe(409);
  expect((await call(C + 'orga/meals', { essen: {}, selfCater: true, stamp: m1.data.stamp }, T)).status).toBe(200);
  expect((await call(C + 'board', undefined, T)).data.con.mealStamp).not.toBe(m1.data.stamp);
});
