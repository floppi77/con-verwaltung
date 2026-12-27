import { expect, it } from 'vitest';
import { C, anmelden, call, con, day, gast } from './hilfen-anmeldung';

const mine = C + 'anmeldung/meine', orga = C + 'orga/anmeldung/';

it('Einzel- und Sammelzuweisung konkurrieren um ein Bett, Notiz überschreibt weder Zimmer noch Check-in', async () => {
  const admin = { token: await con({ overnight: true }) };
  const type = (await call(orga + 'zimmerarten', { name: 'Einzel', short: 'EZ', count: 2, beds: 1, priceNight: 2500 }, admin)).data.lodgingTypes[0];
  const persons = ['Anna', 'Ben'].map(firstName => ({ ...gast(firstName), stay: 'night', days: [day(30)], gender: 'w', lodgingTypeId: type.id }));
  const reg = (await anmelden('nacht@example.org', persons)).data.token;
  const form = (await call(mine, undefined, { reg })).data;
  const [a, b] = form.persons, lodgingId = type.rooms[0].id;
  const results = await Promise.all([
    call(orga + 'person/' + a.id + '/zimmer', { lodgingId }, admin),
    call(orga + 'zimmer-zuweisen', { assignments: [{ personId: b.id, lodgingId }] }, admin),
    call(orga + 'person/' + a.id + '/checkin', { in: true }, admin),
    call(mine, { ...form, note: 'Hallo' }, { reg }),
  ]);
  expect(results.slice(0, 2).map(r => r.status).sort()).toEqual([200, 409]);
  expect(results.slice(2).map(r => r.status)).toEqual([200, 200]);
  const row = (await call(orga + 'liste', undefined, admin)).data.registrations[0];
  expect(row.note).toBe('Hallo');
  expect(row.persons[0].checkedInMs).toBeTruthy();
  expect(row.persons.filter((p: { lodgingId: string }) => p.lodgingId === lodgingId)).toHaveLength(1);
});
