/* Gleichzeitige Anmeldungen: Plätze und Adressen werden nur einmal vergeben. */
import { expect, it } from 'vitest';
import { C, anmelden, call, con } from './hilfen-anmeldung';

it('gleichzeitige Anmeldungen: ein Platz wird nur einmal vergeben, eine Adresse nur einmal angemeldet', async () => {
  const admin = await con({ maxDayGuests: 1 });
  const res = await Promise.all(['a', 'b', 'c', 'd'].map(x => anmelden(x + '@example.org')));
  expect(res.filter(r => r.data.status === 'confirmed').length, 'bestätigt bei 1 Platz').toBe(1);
  await Promise.all([anmelden('doppel@example.org'), anmelden('doppel@example.org')]); // Doppelklick auf „Anmelden“
  const regs = (await call(C + 'orga/anmeldung/liste', undefined, { token: admin })).data.registrations;
  expect(regs.filter((r: any) => r.email === 'doppel@example.org').length, 'Anmeldungen je Adresse').toBe(1);
});
