import { exports, env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { defaultRegSettings, mealRule, registrationCost, type CostType, type RegSettings } from '../src/module/anmeldung/registration';
import { datePlus } from '../src/tz';

const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = (env as any).DB as D1Database;

it('Kosten: je Fall ein Preis – ohne, mit (wählbar) oder inkl. Verpflegung (immer dabei)', () => {
  const s: RegSettings = { ...defaultRegSettings({ slug: 'x' }), meals: { offered: true, overnight: 'optional', dayGuests: 'optional', veg: true, vegan: false }, prices: { dayGuest: 1500, dayGuestMeals: 3500, night: 0, nightMeals: 0 } };
  const types = new Map<string, CostType>([['dz', { id: 'dz', name: 'Doppelzimmer', price_night: 3500, price_night_meals: 5200 }],
                                           ['mb', { id: 'mb', name: 'Mehrbett', price_night: 2500, price_night_meals: 4500 }]]);
  const r = registrationCost(s, types, [
    { stay: 'night', days: ['a', 'b', 'c'], lodgingTypeId: 'dz', meals: true },   // 3 × 52 € = 156 €
    { stay: 'night', days: ['a', 'b'], lodgingTypeId: 'dz', meals: false },       // 2 × 35 € = 70 €
    { stay: 'night', days: ['a'], lodgingTypeId: 'mb', meals: true },             // 45 €
    { stay: 'day', days: ['a', 'b'], meals: true },                               // 2 × 35 €
    { stay: 'day', days: ['a'], meals: false },                                   // 15 €
  ]);
  expect(r.persons.map(p => p.reduce((a, l) => a + l.sum, 0))).toEqual([15600, 7000, 4500, 7000, 1500]);
  expect(r.total).toBe(35600);
  expect(r.persons.every(p => p.length === 1)).toBe(true); // keine getrennte Zeile „Verpflegung“ mehr
  expect(r.persons[0][0].label).toBe('Doppelzimmer mit Verpflegung pro Nacht');
  // Verpflegung immer dabei: ein Preis inkl. Verpflegung (das Feld „ohne“)
  const inc: RegSettings = { ...s, meals: { ...s.meals, overnight: 'included', dayGuests: 'required' } };
  expect(mealRule(inc, 'night')).toBe('required');
  const ri = registrationCost(inc, types, [{ stay: 'night', days: ['a'], lodgingTypeId: 'dz', meals: false }, { stay: 'day', days: ['a'], meals: false }]);
  expect(ri.total).toBe(3500 + 1500);
  expect(ri.persons[0][0].label).toBe('Doppelzimmer inkl. Verpflegung pro Nacht');
  expect(ri.persons[1][0].label).toBe('Tagesgast inkl. Verpflegung pro Tag');
  // Keine Verpflegung angeboten: nie Essen
  const none: RegSettings = { ...s, meals: { ...s.meals, offered: false } };
  expect(mealRule(none, 'day')).toBe('none');
  expect(registrationCost(none, types, [{ stay: 'day', days: ['a'], meals: true }]).total).toBe(1500);
  // Ohne eigene Übernachtung: gleiche Beträge, nur heißt die Zeile „Teilnahme“
  const self = registrationCost({ ...inc, overnight: false }, types, [{ stay: 'day', days: ['a', 'b'], meals: false }]);
  expect(self.total).toBe(registrationCost(inc, types, [{ stay: 'day', days: ['a', 'b'], meals: false }]).total);
  expect(self.persons[0][0].label).toBe('Teilnahme inkl. Verpflegung pro Tag');
});

it('Anmeldung 9a: Einstellungen, Zimmerarten mit Zimmern, nur für die Orga, Vorlage', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Sommer', slug: 'sommer-26', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token;
  const C = 'c/sommer-26/';
  // Nicht-Orga sieht nichts
  expect((await call(C + 'orga/anmeldung')).status).toBe(401);
  let a = (await call(C + 'orga/anmeldung', undefined, admin)).data;
  expect(a.settings).toMatchObject({ enabled: false, refPrefix: 'SOMMER26', dayGuests: true, overnight: true });
  expect(a.days).toEqual([day(30), day(31), day(32)]);
  expect(a.nights).toEqual([day(30), day(31)]);
  expect(a.warnings.join(' ')).toMatch(/keine Zimmerart.*0 Plätze mit Übernachtung/);

  // Einstellungen prüfen
  const base = { enabled: true, opensAt: day(1) + ' 10:00', closesAt: day(20) + ' 23:59', maxDayGuests: 80, infoText: 'Willkommen!\n\nAnreise ab 14 Uhr.',
    privacyText: 'Wir speichern …', paymentText: 'IBAN DE00 …', refPrefix: 'som26', dayGuests: true, overnight: true,
    meals: { offered: true, overnight: 'optional', dayGuests: 'required', veg: true, vegan: true }, prices: { dayGuest: 3500 } };
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, closesAt: day(0) + ' 10:00' }, admin)).data.error).toMatch(/Anmeldeschluss/);
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, dayGuests: false, overnight: false }, admin)).data.error).toMatch(/Tagesgäste, Übernachtung/);
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, prices: { dayGuest: -5 } }, admin)).data.error).toMatch(/Preis Tagesgast/);
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, maxDayGuests: -1 }, admin)).data.error).toMatch(/Tagesgäste pro Tag/);
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, meals: { ...base.meals, dayGuests: 'vielleicht' } }, admin)).data.error).toMatch(/ungültige Auswahl/);
  a = (await call(C + 'orga/anmeldung/einstellungen', base, admin)).data;
  expect(a.settings).toMatchObject({ enabled: true, maxDayGuests: 80, refPrefix: 'SOM26', meals: { dayGuests: 'required', vegan: true }, prices: { dayGuest: 3500 } });

  // Zimmerarten: Anzahl legt Zimmer an
  a = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 3, priceNight: 3500, priceNightMeals: 5200 }, admin)).data;
  const dz = a.lodgingTypes[0];
  expect(dz).toMatchObject({ name: 'Doppelzimmer', beds: 2, count: 3, priceNight: 3500, priceNightMeals: 5200 });
  expect(dz.rooms.map((r: any) => r.label)).toEqual(['DZ 1', 'DZ 2', 'DZ 3']);
  expect((await call(C + 'orga/anmeldung/zimmerarten', { name: 'doppelzimmer', beds: 2, count: 1 }, admin)).status).toBe(409);
  // Zimmer umbenennen, Namen eindeutig
  a = (await call(C + 'orga/anmeldung/zimmer/' + dz.rooms[0].id, { label: 'Haus B 104' }, admin)).data;
  expect(a.lodgingTypes[0].rooms[0].label).toBe('Haus B 104');
  expect((await call(C + 'orga/anmeldung/zimmer/' + dz.rooms[1].id, { label: 'haus b 104' }, admin)).status).toBe(409);
  // Mehr Zimmer: Nummern laufen weiter, belegte Namen werden übersprungen
  a = (await call(C + 'orga/anmeldung/zimmerarten', { id: dz.id, name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 5, priceNight: 3500, priceNightMeals: 5200 }, admin)).data;
  expect(a.lodgingTypes[0].rooms.map((r: any) => r.label)).toEqual(['Haus B 104', 'DZ 2', 'DZ 3', 'DZ 1', 'DZ 4']);

  // Belegtes Zimmer: nicht weniger Betten, nicht wegfallen lassen, Zimmerart nicht löschen
  const last = a.lodgingTypes[0].rooms[4];
  const regId = crypto.randomUUID(), now = Date.now();
  await DB.batch([
    DB.prepare("INSERT INTO registrations (id, con_id, ref_no, email, token_hash, consent_ms, created_ms, updated_ms, status_ms) SELECT ?, id, 1, 'a@example.org', 'x', ?, ?, ?, ? FROM cons WHERE slug = 'sommer-26'").bind(regId, now, now, now, now),
    DB.prepare("INSERT INTO registrants (id, registration_id, con_id, first_name, last_name, stay, lodging_type_id, lodging_id) SELECT ?, ?, id, 'Anna', 'A', 'night', ?, ? FROM cons WHERE slug = 'sommer-26'").bind(crypto.randomUUID(), regId, dz.id, last.id),
    DB.prepare("INSERT INTO registrants (id, registration_id, con_id, first_name, last_name, stay, lodging_type_id, lodging_id) SELECT ?, ?, id, 'Ben', 'B', 'night', ?, ? FROM cons WHERE slug = 'sommer-26'").bind(crypto.randomUUID(), regId, dz.id, last.id),
  ]);
  a = (await call(C + 'orga/anmeldung', undefined, admin)).data;
  expect(a.lodgingTypes[0].rooms[4].occupied).toBe(2);
  expect(a.counts).toEqual({ confirmed: 2 });
  expect((await call(C + 'orga/anmeldung/zimmerarten', { id: dz.id, name: 'Doppelzimmer', beds: 1, count: 5 }, admin)).data.error).toMatch(/[Ww]eniger Betten/);
  expect((await call(C + 'orga/anmeldung/zimmerarten', { id: dz.id, name: 'Doppelzimmer', beds: 2, count: 4 }, admin)).data.error).toMatch(/belegt/);
  expect((await call(C + 'orga/anmeldung/zimmerarten/' + dz.id + '/delete', {}, admin)).data.error).toMatch(/2 Personen/);
  // Freie Zimmer fallen von hinten weg – geht nicht, solange das letzte belegt ist; eine neue Art lässt sich löschen
  a = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Einzelzimmer', short: 'EZ', beds: 1, count: 2, priceNight: 4500 }, admin)).data;
  const ez = a.lodgingTypes.find((t: any) => t.name === 'Einzelzimmer');
  expect(ez.rooms.map((r: any) => r.label)).toEqual(['EZ 1', 'EZ 2']);
  a = (await call(C + 'orga/anmeldung/zimmerarten', { id: ez.id, name: 'Einzelzimmer', short: 'EZ', beds: 1, count: 1, priceNight: 4500 }, admin)).data;
  expect(a.lodgingTypes.find((t: any) => t.id === ez.id).count).toBe(1);
  a = (await call(C + 'orga/anmeldung/zimmerarten/' + ez.id + '/delete', {}, admin)).data;
  expect(a.lodgingTypes.map((t: any) => t.name)).toEqual(['Doppelzimmer']);

  // Anmelde-Änderungen schicken kein Pinnwand-Update (rev bleibt)
  const rev = (await call(C + 'board')).data.rev;
  await call(C + 'orga/anmeldung/einstellungen', base, admin);
  expect((await call(C + 'board')).data.rev).toBe(rev);

  // Neue Con aus Vorlage: Einstellungen (Termine um 370 Tage verschoben, Anmeldung aus) und Zimmer kommen mit, Anmeldungen nicht
  expect((await call('cons', { name: 'Sommer 27', slug: 'sommer-27', firstDay: day(400), lastDay: day(402), startTime: '14:00', endTime: '13:00', copyFrom: 'sommer-26' }, admin)).status).toBe(201);
  const b = (await call('c/sommer-27/orga/anmeldung', undefined, admin)).data;
  expect(b.settings).toMatchObject({ enabled: false, opensAt: datePlus(day(1), 370) + ' 10:00', closesAt: datePlus(day(20), 370) + ' 23:59', maxDayGuests: 80, refPrefix: 'SOMMER27', prices: { dayGuest: 3500 } });
  expect(b.lodgingTypes[0].rooms.map((r: any) => r.label)).toEqual(['Haus B 104', 'DZ 2', 'DZ 3', 'DZ 1', 'DZ 4']);
  expect(b.lodgingTypes[0].rooms.every((r: any) => r.occupied === 0)).toBe(true);
  expect(b.counts).toEqual({});

  // Con löschen räumt alles ab
  expect((await call('cons/delete', { slug: 'sommer-26', confirm: 'sommer-26' }, admin)).status).toBe(200);
  for (const t of ['registrants', 'registrations', 'lodgings', 'lodging_types', 'reg_settings']) {
    const n = await DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE con_id NOT IN (SELECT id FROM cons)`).first<{ n: number }>();
    expect(n?.n, t).toBe(0);
  }
});
