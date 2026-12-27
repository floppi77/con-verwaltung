// Con gelöscht, bevor sie stattfand: Die Zahlung bleibt in der Einnahmenüberschussrechnung, mit dem richtigen Steuersatz und ohne leere Kennzahlen.
import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con, day } from './hilfen-anmeldung';
it('Steuersatz überlebt das Löschen der Con und der Kennzahlen', async () => {
  const T = { token: await con({}) };
  await call(C + 'orga/module', { modules: { rechnung: true } }, T); await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', numberPrefix: 'RE-', taxNo: '12/345/678' }, T);
  expect((await call(C + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: 19, dueDays: 14, auto: 'off' }, T)).status).toBe(200);
  await anmelden('a@example.org'); const id = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0].id;
  expect((await call(C + 'orga/anmeldung/reg/' + id, { paid: true }, T)).status).toBe(200);
  const q = 'admin/euer?von=' + day(-1) + '&bis=' + day(1), vor = (await call(q, undefined, T)).data; expect([vor.surplus, vor.vatIn, vor.income[0].rate]).toEqual([2500, 399, 19]);
  const conId = (await DB().prepare("SELECT id FROM cons WHERE slug = 'qa-con'").first()).id;
  const weg = await call('cons/delete', { slug: 'qa-con', confirm: 'qa-con' }, T); expect(weg.status, JSON.stringify(weg.data)).toBe(200);
  const nach = (await call(q, undefined, T)).data; expect([nach.surplus, nach.vatIn, nach.open]).toEqual([2500, 399, 0]);
  expect((await call('admin/kennzahlen', undefined, T)).data.stats).toEqual([]);
  await call('admin/kennzahlen/loeschen', { conId }, T); expect((await call(q, undefined, T)).data.vatIn).toBe(399);
});
