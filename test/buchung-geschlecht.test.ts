// „Bearbeiten“: Wird aus einem Tagesgast ein Übernachtungsgast, weist der Dialog auf das fehlende Geschlecht hin (Zimmerverteilung).
import { expect, it } from 'vitest';
import { C, call, con, day, gast } from './hilfen-anmeldung';
it('Tagesgast wird Übernachtungsgast: Hinweis, dass das Geschlecht für die Zimmerverteilung fehlt', async () => {
  const T = { token: await con({ admission: 'auto', overnight: true, roomChoice: true, askGender: true, askSmoker: false }) };
  await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 9, priceNight: 3000, priceNightMeals: 3000 }, T);
  const l = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data, dz = (await l()).lodgingTypes[0].id;
  const nacht = { firstName: 'Nina', lastName: 'Nacht', stay: 'night', days: [day(30)], lodgingTypeId: dz };
  const k = await call(C + 'anmeldung', { email: 'n@example.org', inviteOk: false, persons: [nacht] });
  expect(k.status, 'Kontrolle: Teilnehmende müssen das Geschlecht angeben – ' + JSON.stringify(k.data)).toBe(400);
  expect((await call(C + 'anmeldung', { email: 'a@example.org', inviteOk: false, persons: [gast('Anna')] })).status).toBe(201);
  const r = (await l()).registrations[0];
  const v = await call(C + 'orga/anmeldung/reg/' + r.id + '/buchung/vorschau', { persons: [{ id: r.persons[0].id, stay: 'night', days: [day(30)], lodgingTypeId: dz }] }, T);
  expect(v.status, JSON.stringify(v.data)).toBe(200);
  expect(JSON.stringify(v.data.warnings)).toMatch(/Geschlecht/);
});
