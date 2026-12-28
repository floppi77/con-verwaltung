/* Gesamtzahl der Übernachtungsplätze: gleichzeitig auf den letzten Platz; und wer vorher eine Zimmerart gewählt hat. */
import { expect, it } from 'vitest';
import { C, anmelden, call, con, day } from './hilfen-anmeldung';

const base = { enabled: true, refPrefix: 'Q', privacyText: 'D', admission: 'auto', dayGuests: true, overnight: true, meals: { offered: false }, prices: { night: 4000 } };
const night = (name: string, extra: Record<string, unknown> = {}) => ({ firstName: name, lastName: 'Test', stay: 'night', days: [day(30)], gender: 'w', ...extra });

it('letzter Platz nur einmal; vorher gewählte Zimmerart bleibt beim Ändern und zählt genau einmal', async () => {
  const T = { token: await con(base) };
  const type = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Einzel', short: 'EZ', count: 1, beds: 1 }, T)).data.lodgingTypes[0];
  const old = await anmelden('alt@example.org', [night('Anna', { lodgingTypeId: type.id })]);
  expect(old.data.status).toBe('confirmed');
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, nightPlaces: 2 }, T)).status).toBe(200);
  // Zimmer der Art entfallen – die Zimmerart hat keine Zimmer mehr
  expect((await call(C + 'orga/anmeldung/zimmerarten', { id: type.id, name: 'Einzel', short: 'EZ', count: 0, beds: 1 }, T)).status).toBe(200);
  const res = await Promise.all(['a', 'b', 'c', 'd'].map(x => anmelden(x + '@example.org', [night('P' + x)])));
  expect(res.filter(r => r.data.status === 'confirmed').length).toBe(1);
  const me = (await call(C + 'anmeldung/meine', undefined, { reg: old.data.token })).data;
  const up = await call(C + 'anmeldung/meine', { email: 'alt@example.org', inviteOk: false,
    persons: [night('Anna', { id: me.persons[0].id, lodgingTypeId: type.id, days: [day(30), day(31)] })] }, { reg: old.data.token });
  expect(up.status).toBe(200);
  const r = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((x: any) => x.email === 'alt@example.org');
  expect(r.status).toBe('confirmed');
  expect(r.persons[0].lodgingTypeId).toBe(type.id);
  expect((await anmelden('spaet@example.org', [night('Zoe')])).data.status).toBe('waitlist');
});
