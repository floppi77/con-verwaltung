/* Übernachtungsplätze als Gesamtzahl (nightPlaces): Zimmer können später kommen. Gezählt wird je Person mit Übernachtung. */
import { expect, it } from 'vitest';
import { C, anmelden, call, con, day, gast } from './hilfen-anmeldung';
import { registrationCost, type RegSettings } from '../src/module/anmeldung/registration';

const base = { enabled: true, refPrefix: 'Q', privacyText: 'D', admission: 'auto', dayGuests: true, overnight: true, meals: { offered: false }, prices: { dayGuest: 2500, night: 4000 } };
const night = (name: string, extra: Record<string, unknown> = {}) => ({ firstName: name, lastName: 'Test', stay: 'night', days: [day(30)], gender: 'w', ...extra });

it('Gesamtzahl: letzter Platz, Warteliste, Zimmer ändern die Zahl nicht, zurück auf Zimmer, Beträge bleiben', async () => {
  const T = { token: await con({ ...base, nightPlaces: 3 }) };
  const save = async (o: Record<string, unknown>) => (await call(C + 'orga/anmeldung/einstellungen', { ...base, ...o }, T));
  const list = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  const form = async () => (await call(C + 'anmeldung')).data;
  const amounts = async () => Object.fromEntries((await list()).registrations.map((r: any) => [r.email, [r.status, r.amount]]));
  // Ungültige Werte
  for (const bad of [0, -1, 1.5, 5001, 'viele']) expect((await save({ nightPlaces: bad })).data.error, String(bad)).toMatch(/Übernachtungsplätze/);
  // ohne jede Zimmerart: keine Zimmerwahl, kein Hinweis „keine Zimmerart“
  const a = (await call(C + 'orga/anmeldung', undefined, T)).data;
  expect(a.settings).toMatchObject({ nightPlaces: 3, roomChoice: false });
  expect(a.warnings.join(' ')).not.toMatch(/Zimmerart|0 Plätze/);
  expect(await form()).toMatchObject({ roomChoice: false, totalPlaces: true, nightsFull: false, singlePrice: true });
  expect((await anmelden('paar@example.org', [night('Anna'), night('Ben')])).data.status).toBe('confirmed');
  expect((await anmelden('zwei@example.org', [night('Cora'), night('Dirk')])).data.status).toBe('waitlist');
  const single = await anmelden('eins@example.org', [night('Emil')]);
  expect(single.data.status).toBe('confirmed');
  expect((await form()).nightsFull).toBe(true);
  expect((await anmelden('tag@example.org', [gast('Tina')])).data.status).toBe('confirmed');
  expect((await list()).nightPlaces).toBe(3);
  const before = await amounts();
  expect(before['paar@example.org']).toEqual(['confirmed', 8000]);
  // nachträglich angelegte Zimmer: weiter 3 Plätze
  const room = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppel', short: 'DZ', count: 1, beds: 2 }, T)).data;
  expect(room.over).toBeUndefined();
  expect((await list()).nightPlaces).toBe(3);
  expect((await form()).nightsFull).toBe(true);
  // zurück auf „aus den Zimmern“: Warnung, niemand verliert die Zusage, Zimmerwahl bleibt aus
  const back = (await save({ nightPlaces: null })).data;
  expect(back.warnings.join(' ')).toMatch(/Zugesagt sind 3 Personen mit Übernachtung, Plätze gibt es jetzt 2/);
  expect(back.settings).toMatchObject({ nightPlaces: null, roomChoice: false });
  expect(await amounts()).toEqual(before);
  expect((await anmelden('neu@example.org', [night('Fred')])).data.status).toBe('waitlist');
  // Zimmer auf 4 Plätze: eine weitere wird bestätigt; kein automatisches Nachrücken
  await call(C + 'orga/anmeldung/zimmerarten', { id: room.lodgingTypes[0].id, name: 'Doppel', short: 'DZ', count: 2, beds: 2 }, T);
  expect((await anmelden('frei@example.org', [night('Greta')])).data.status).toBe('confirmed');
  expect((await amounts())['neu@example.org'][0]).toBe('waitlist');
  // und wieder Gesamtzahl: Beträge gleich
  expect((await save({ nightPlaces: 10 })).status).toBe(200);
  for (const [mail, v] of Object.entries(before)) expect((await amounts())[mail]).toEqual(v);
  // Storno macht den Platz frei, die Orga rückt nach
  await save({ nightPlaces: 4 });
  expect((await call(C + 'anmeldung/meine/storno', {}, { reg: single.data.token })).status).toBe(200);
  expect((await amounts())['neu@example.org'][0]).toBe('waitlist');
  const id = (await list()).registrations.find((r: any) => r.email === 'neu@example.org').id;
  const up = await call(C + 'orga/anmeldung/reg/' + id, { status: 'confirmed' }, T);
  expect(up.status).toBe(200);
  expect((up.data.warnings || []).join(' ')).not.toMatch(/überbucht/);
});

it('gleicher Preis wie ohne Zimmerwahl', () => {
  const s = { roomChoice: false, priceByType: true, salesTax: 0, tariffs: [], overnight: true, meals: { offered: false }, prices: { night: 4000, nightMeals: 0 } } as unknown as RegSettings;
  const p = [{ stay: 'night' as const, days: ['a', 'b'], lodgingTypeId: null }];
  expect(registrationCost({ ...s, nightPlaces: 3 }, new Map(), p)).toEqual(registrationCost({ ...s, nightPlaces: null }, new Map(), p));
});
