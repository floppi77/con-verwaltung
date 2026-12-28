/* Con ohne eigene Übernachtung (Jeder kümmert sich selbst): „Teilnahme“ statt „Tagesgast“, Plätze pro Tag. */
import { expect, it } from 'vitest';
import { C, anmelden, call, con, day, gast } from './hilfen-anmeldung';
import { pricesText } from '../src/textvars';
import { stayText } from '../src/module/anmeldung/buchung';
import type { RegSettings } from '../src/module/anmeldung/registration';

it('Preistexte und Aufenthalt: gleiche Beträge, andere Worte', () => {
  const s = { overnight: false, dayGuests: true, meals: { offered: false }, prices: { dayGuest: 2500, dayGuestMeals: 0 }, salesTax: 0 } as unknown as RegSettings;
  const self = pricesText(s, []), rooms = pricesText({ ...s, overnight: true }, []);
  expect(self).toMatch(/^Teilnahme pro Tag: 25,00.€$/);
  expect(rooms).toMatch(/Tagesgäste pro Tag: 25,00/);
  expect(stayText({ stay: 'day', days: ['2027-04-21'] }, 'de', true)).toMatch(/^Teilnahme am /);
});

it('Plätze pro Tag: volle Tage, Warteliste', async () => {
  const admin = await con({ maxDayGuests: 1, admission: 'auto' });
  expect((await anmelden('a@example.org')).data.status).toBe('confirmed');
  expect((await anmelden('b@example.org')).data.status).toBe('waitlist');
  expect((await call(C + 'anmeldung')).data).toMatchObject({ overnight: false, dayFull: [day(30)] });
  expect((await anmelden('c@example.org', [{ ...gast('Cem'), days: [day(31)] }])).data.status).toBe('confirmed');
  const bad = await call(C + 'orga/anmeldung/einstellungen', { enabled: true, privacyText: 'D', dayGuests: true, overnight: false, maxDayGuests: -1 }, { token: admin });
  expect(bad.data.error).toMatch(/Plätze pro Tag/);
});
