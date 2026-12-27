import { expect, it } from 'vitest';
import { C, anmelden, call, con, gast } from './hilfen-anmeldung';

it('Plätze automatisch: Passt nur die Gruppe nicht mehr, sagt die Meldung das – und nicht „Con ausgebucht“', async () => {
  await con({ admission: 'auto', maxWaitlist: 0, maxDayGuests: 4 });
  const days: string[] = (await call(C + 'anmeldung')).data.days;
  expect((await anmelden('a@example.org', [gast('Anna'), gast('Ben')])).status).toBe(201);
  const three = await anmelden('b@example.org', [gast('Cora'), gast('Dirk'), gast('Emil')]); // zwei Plätze frei, zu dritt geht es nicht
  expect(three.status).toBe(409);
  expect(three.data.error).toContain('Für 3 Personen reicht der Platz in eurer Auswahl nicht mehr');
  expect(three.data.overbooked).toBeUndefined();
  expect((await anmelden('b@example.org', [gast('Cora'), gast('Dirk')])).status).toBe(201);
  const one = await anmelden('c@example.org', [gast('Emil')]); // dieser Tag ist voll, an den anderen ist noch Platz
  expect(one.data.overbooked).toBeUndefined();
  expect(one.data.error).toContain('Deine Auswahl ist ausgebucht');
  for (const [i, d] of days.filter(d => d !== gast('X').days[0]).entries()) expect((await anmelden('v' + i + '@example.org', ['A', 'B', 'C', 'D'].map(n => ({ ...gast(n), days: [d] })))).status).toBe(201);
  const full = await anmelden('c@example.org', [gast('Emil')]); // jetzt ist wirklich alles belegt
  expect(full.data).toMatchObject({ overbooked: true, error: expect.stringContaining('Die Con ist ausgebucht') });
});
