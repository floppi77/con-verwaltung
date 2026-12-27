import { expect, it } from 'vitest';
import { C, call, con, day } from './hilfen-anmeldung';

it('Buchungen ohne Zimmerart zählen auch nach Einschalten der Zimmerwahl', async () => {
  const settings = { enabled: true, admission: 'auto', overnight: true, roomChoice: false };
  const admin = { token: await con(settings) };
  const type = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Einzel', short: 'EZ', count: 1, beds: 1 }, admin)).data.lodgingTypes[0];
  const book = (name: string) => call(C + 'anmeldung', { email: name + '@example.org', inviteOk: false,
    persons: [{ firstName: name, lastName: 'Test', stay: 'night', days: [day(30)], gender: 'w', lodgingTypeId: type.id }] });
  expect((await book('Anna')).data.status).toBe('confirmed');
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...settings, roomChoice: true }, admin)).status).toBe(200);
  expect((await call(C + 'anmeldung')).data).toMatchObject({ roomChoice: true, nightsFull: true, lodgingTypes: [{ available: false }] });
  expect((await book('Ben')).data.status).toBe('waitlist');
});
