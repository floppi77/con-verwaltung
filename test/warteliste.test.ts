import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con, gast } from './hilfen-anmeldung';

/* Warteliste: Höchstzahl als Hinweis für Admins, Plätze nach Anmeldezeitpunkt, von Hand umsortieren */
it('Warteliste: Hinweis über der Höchstzahl, Reihenfolge nach Anmeldezeitpunkt, umsortieren nur als Admin', async () => {
  const T = { token: await con({ admission: 'orga', maxWaitlist: 3 }) };
  for (const [i, n] of ['Anna', 'Ben', 'Cora', 'Dirk'].entries()) {
    expect((await anmelden(n.toLowerCase() + '@example.org', n === 'Ben' ? [gast('Ben'), gast('Bea')] : [gast(n)])).status).toBe(201);
    await DB().prepare('UPDATE registrations SET created_ms = ? WHERE email = ?').bind(1000 + i * 10, n.toLowerCase() + '@example.org').run();
  }
  const list = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  const L = await list(), id = Object.fromEntries(L.registrations.map((r: any) => [r.persons[0].firstName, r.id]));
  expect(L).toMatchObject({ maxWaitlist: 3, waitSorted: false });
  const order = async () => (await list()).registrations.filter((r: any) => r.status === 'waitlist').sort((a: any, b: any) => a.waitKey - b.waitKey).map((r: any) => r.persons[0].firstName);

  // Dirk und Anna zuerst (2 Personen), dann Ben mit Begleitung: 4 von höchstens 3 – geht, mit Hinweis
  const a = await call(C + 'orga/anmeldung/entscheiden', { decision: 'warteliste', ids: [id.Dirk, id.Anna] }, T);
  expect(a.data).toMatchObject({ changed: 2, warnings: [] });
  const b = await call(C + 'orga/anmeldung/entscheiden', { decision: 'warteliste', ids: [id.Ben] }, T);
  expect(b.data).toMatchObject({ changed: 1, warnings: ['Auf der Warteliste stehen damit 4 Personen, eingestellt sind höchstens 3.'] });
  expect(await order()).toEqual(['Anna', 'Ben', 'Dirk']); // nach Anmeldezeitpunkt, nicht nach der Entscheidung
  // Cora hat sich vor Dirk angemeldet und kommt erst jetzt dazu; auch einzeln mit Hinweis
  const c = await call(C + 'orga/anmeldung/reg/' + id.Cora, { status: 'waitlist' }, T);
  expect(c.data.warnings).toEqual(['Auf der Warteliste stehen damit 5 Personen, eingestellt sind höchstens 3.']);
  expect(await order()).toEqual(['Anna', 'Ben', 'Cora', 'Dirk']);

  // Umsortieren: nach vorn, nach hinten, ans Ende
  const move = (who: string, before: string | null) => call(C + 'orga/anmeldung/warteliste', { id: id[who], before: before && id[before] }, T);
  expect((await move('Dirk', 'Anna')).data).toMatchObject({ ok: true, place: 1 });
  expect(await order()).toEqual(['Dirk', 'Anna', 'Ben', 'Cora']);
  await move('Anna', 'Cora');
  expect(await order()).toEqual(['Dirk', 'Ben', 'Anna', 'Cora']);
  await move('Dirk', null);
  expect(await order()).toEqual(['Ben', 'Anna', 'Cora', 'Dirk']);
  expect((await list()).waitSorted).toBe(true);

  // Neue Anmeldung kommt hinten dazu; wer die Liste verlässt und wiederkommt, steht wieder nach Anmeldezeitpunkt
  await anmelden('emil@example.org', [gast('Emil')]);
  id.Emil = (await list()).registrations.find((r: any) => r.persons[0].firstName === 'Emil').id;
  await call(C + 'orga/anmeldung/entscheiden', { decision: 'warteliste', ids: [id.Emil] }, T);
  expect(await order()).toEqual(['Ben', 'Anna', 'Cora', 'Dirk', 'Emil']);
  await call(C + 'orga/anmeldung/reg/' + id.Emil, { status: 'ghost' }, T);
  expect((await move('Emil', 'Ben')).status).toBe(409);
  expect((await move('Ben', 'Emil')).status).toBe(409);

  // Orga-Link: ansehen ja, umsortieren nein
  const key = (await call(C + 'orga/keys', { label: 'Theke' }, T)).data.key, O = { token: (await call(C + 'orga/login', { key })).data.token };
  expect((await call(C + 'orga/anmeldung/warteliste', { id: id.Ben, before: null }, O)).status).toBe(403);
  // zurück zum Anmeldezeitpunkt
  await call(C + 'orga/anmeldung/warteliste', { reset: true }, T);
  expect(await order()).toEqual(['Anna', 'Ben', 'Cora', 'Dirk']);
  expect((await list()).waitSorted).toBe(false);
});
