import { expect, it } from 'vitest';
import { C, DB, call, con, day } from './hilfen-anmeldung';

/* Ein Orga-Link gilt für eine Con. Textbausteine gelten für die ganze Instanz – auch für andere Cons. */
it('Orga-Link einer Con überschreibt und löscht Textbausteine der ganzen Instanz', async () => {
  const admin = await con();
  await call('cons', { name: 'Andere', slug: 'andere-con', firstDay: day(60), lastDay: day(61), startTime: '10:00', endTime: '18:00' }, { token: admin });
  const t = { kind: 'rundmail', name: 'Zahlung', subject: 'Bitte zahlen', body: 'Konto DE00 der Orga' };
  expect((await call('c/andere-con/orga/textbausteine', t, { token: admin })).status).toBe(200);
  const key = (await call(C + 'orga/keys', { label: 'Helfer' }, { token: admin })).data.key;
  const orga = (await call(C + 'orga/login', { key })).data.token;
  const r = await call(C + 'orga/textbausteine', { ...t, body: 'Konto DE99 eines Fremden' }, { token: orga });
  const row = await DB().prepare("SELECT body FROM text_templates WHERE name = 'Zahlung'").first();
  expect({ status: r.status, text: row.body }, 'Vorlage der anderen Con unverändert').toEqual({ status: 403, text: t.body });

  // neu anlegen darf die Orga, löschen nicht; die Verwaltung erfährt, ob sie ändern darf
  expect((await call(C + 'orga/textbausteine', { ...t, name: 'Eigener' }, { token: orga })).status).toBe(200);
  const list = (await call(C + 'orga/textbausteine', undefined, { token: orga })).data;
  expect(list.canEdit).toBe(false);
  expect((await call(C + 'orga/textbausteine/loeschen', { id: list.templates[0].id }, { token: orga })).status).toBe(403);
  expect((await call(C + 'orga/textbausteine/loeschen', { id: list.templates[0].id }, { token: admin })).status).toBe(200);
  // Rezeptsammlung: dieselbe Regel
  const rezept = { title: 'Suppe', category: '', diet: 'vegan', minutes: 10, base: 4, items: [{ name: 'Wasser', amount: 1, unit: 'l' }], steps: ['Kochen.'], note: '' };
  expect((await call(C + 'orga/rezeptsammlung/speichern', rezept, { token: orga })).status).toBe(200);
  const lib = (await call(C + 'orga/rezeptsammlung', undefined, { token: orga })).data;
  expect(lib.canEdit).toBe(false);
  const own = lib.recipes.find((x: any) => x.title === 'Suppe');
  expect((await call(C + 'orga/rezeptsammlung/speichern', { ...rezept, id: own.id, title: 'Anders' }, { token: orga })).status).toBe(403);
  expect((await call(C + 'orga/rezeptsammlung/loeschen', { id: own.id }, { token: orga })).status).toBe(403);
  expect((await call(C + 'orga/rezeptsammlung/zuruecksetzen', { id: own.id }, { token: orga })).status).toBe(403);
  expect((await call(C + 'orga/rezeptsammlung/loeschen', { id: own.id }, { token: admin })).status).toBe(200);
});
