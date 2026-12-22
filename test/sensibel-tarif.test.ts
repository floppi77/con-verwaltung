// „Sensible Daten löschen“ leert den Tarif; ein späterer Helfer-Wechsel ändert trotzdem nur den Anteil dieser Person.
import { expect, it } from 'vitest';
import { C, call, con, gast } from './hilfen-anmeldung';

it('nach „Sensible Daten löschen“ ändert der Helfer-Schalter nur den Anteil der umgeschalteten Person', async () => {
  const T = { token: await con({ admission: 'auto', tariffs: [{ label: 'Halb', kind: 'percent', amount: 50, per: 'night', hint: '' }] }) };
  const tariff = (await call(C + 'anmeldung')).data.tariffs[0].id;
  const a = await call(C + 'anmeldung', { email: 'anna@example.org', inviteOk: false, persons: [{ ...gast('Anna'), tariffId: tariff }, gast('Ben')] });
  expect(a.status, JSON.stringify(a.data)).toBe(201);
  const get = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0];
  let r = await get(); expect(r.amount, 'Kontrolle: 12,50 + 25,00').toBe(3750);
  expect((await call(C + 'orga/datenschutz/sensibel', { confirm: 'LÖSCHEN' }, T)).status).toBe(200);
  r = await get(); expect(r.amount, 'Kontrolle: Betrag bleibt nach dem Löschen').toBe(3750);
  const h = await call(C + 'orga/anmeldung/person/' + r.persons[1].id + '/helfer', { helper: true }, T);
  r = await get();
  expect(r.amount, 'nur Bens 25 € entfallen; Hinweise: ' + JSON.stringify(h.data.warnings)).toBe(1250);
});
