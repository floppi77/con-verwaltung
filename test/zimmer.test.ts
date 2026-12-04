import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
let T: { token: string };
const base = { enabled: true, refPrefix: 'ZI', dayGuests: true, overnight: true, admission: 'auto', prices: { dayGuest: 1000 } };
const person = (first: string, last: string, x: Record<string, unknown>) => ({ firstName: first, lastName: last, ...x });
const signup = (C: string, mail: string, persons: Record<string, unknown>[]) => call(C + 'anmeldung', { email: mail, persons });

it('Plätze getrennt: Betten je Zimmer (Mehrbettzimmer), Tagesgäste pro Tag, Warteliste mit Höchstzahl, dann ausgebucht', async () => {
  T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Zimmer', slug: 'zimmer', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token };
  const C = 'c/zimmer/';
  await call('cons/status', { slug: 'zimmer', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { ...base, maxDayGuests: 1, maxWaitlist: 1 }, T);
  const a = await call(C + 'orga/anmeldung/zimmerarten', { name: 'Zimmer', short: 'Z', beds: 2, count: 1, priceNight: 3000, priceNightMeals: 0 }, T);
  const type = a.data.lodgingTypes[0], room = type.rooms[0];
  // Mehrbettzimmer: dieses eine Zimmer bekommt 3 Betten statt 2
  const b = await call(C + 'orga/anmeldung/zimmer/' + room.id, { beds: 3 }, T);
  expect(b.data.lodgingTypes[0]).toMatchObject({ capacity: 3 });
  expect(b.data.lodgingTypes[0].rooms[0]).toMatchObject({ beds: 3, bedsOwn: 3 });
  expect((await call(C + 'orga/anmeldung/zimmer/' + room.id, { beds: 0 }, T)).status).toBe(400);
  const night = { stay: 'night', days: [day(30)], lodgingTypeId: type.id };
  // drei Übernachtungen passen (3 Betten), die vierte → Warteliste
  expect((await signup(C, 'n1@example.org', [person('Nina', 'Eins', night), person('Nils', 'Eins', night)])).data.status).toBe('confirmed');
  expect((await signup(C, 'n2@example.org', [person('Nora', 'Zwei', night)])).data.status).toBe('confirmed');
  // Tagesgäste getrennt: 1 pro Tag – am selben Tag der zweite auf die Warteliste
  expect((await signup(C, 't1@example.org', [person('Tom', 'Tag', { stay: 'day', days: [day(31)] })])).data.status).toBe('confirmed');
  expect((await signup(C, 't2@example.org', [person('Tina', 'Tag', { stay: 'day', days: [day(32)] })])).data.status).toBe('confirmed'); // anderer Tag: frei
  expect((await signup(C, 'w1@example.org', [person('Wim', 'Warte', night)])).data.status).toBe('waitlist');
  // Warteliste (1 Person) voll: keine Anmeldung mehr, mit Entschuldigung
  const over = await signup(C, 'w2@example.org', [person('Wanda', 'Warte', { stay: 'day', days: [day(31)] })]);
  expect(over.status).toBe(409);
  expect(over.data.overbooked).toBe(true);
  expect(over.data.error).toMatch(/ausgebucht.*Warteliste ist voll/);
  const f = (await call(C + 'anmeldung')).data;
  expect(f).toMatchObject({ auto: true, nightsFull: true, waitlistFull: true });
  expect(f.dayFull).toEqual([day(31), day(32)]); // an beiden Tagen schon je ein Tagesgast
  // Warteliste 0 = keine Warteliste: wer nicht passt, kann sich gar nicht anmelden
  await call(C + 'orga/anmeldung/einstellungen', { ...base, maxDayGuests: 1, maxWaitlist: 0 }, T);
  expect((await signup(C, 'w3@example.org', [person('Wolf', 'Warte', { stay: 'day', days: [day(32)] })])).status).toBe(409);
  // Bettenzahl nicht unter die Belegung (nicht kleiner als zugewiesene Personen) – hier noch niemand zugewiesen
  expect((await call(C + 'orga/anmeldung/zimmer/' + room.id, { beds: '' }, T)).data.lodgingTypes[0].capacity).toBe(2);
});

it('Ohne Zimmerwahl: nur „Übernachtung“ mit Preis pro Nacht; automatisch zuordnen mit Wunschpartnern, ansehen, übernehmen', async () => {
  const C = 'c/zimmer2/';
  await call('cons', { name: 'Zimmer 2', slug: 'zimmer2', firstDay: day(40), lastDay: day(42), startTime: '14:00', endTime: '13:00', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { ...base, roomChoice: false, prices: { dayGuest: 1000, night: 2500 } }, T);
  const dz = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 2, priceNight: 0, priceNightMeals: 0 }, T)).data;
  const mz = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Mehrbett', short: 'MB', beds: 4, count: 1, priceNight: 0, priceNightMeals: 0 }, T)).data;
  expect(mz.settings.roomChoice).toBe(false);
  const night = { stay: 'night', days: [day(40), day(41)] };
  const a = await signup(C, 'anna@example.org', [person('Anna', 'Albers', { ...night, roommateWish: 'Clara Conrad' })]);
  expect(a.data.status).toBe('confirmed');
  await signup(C, 'ben@example.org', [person('Ben', 'Becker', night), person('Bea', 'Becker', night), person('Bo', 'Becker', night)]);
  await signup(C, 'clara@example.org', [person('Clara', 'Conrad', night)]);
  await signup(C, 'dora@example.org', [person('Dora', 'Dahl', { ...night, roommateWish: 'Anna' })]);
  const L = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  const ann = L.registrations.find((r: any) => r.email === 'anna@example.org');
  expect(ann.amount).toBe(5000); // 2 Nächte × 25 €
  const who = (pid: string) => L.registrations.flatMap((r: any) => r.persons).find((p: any) => p.id === pid).firstName;
  // Vorschlag: nichts gespeichert
  const v = (await call(C + 'orga/anmeldung/zimmer-vorschlag', undefined, T)).data;
  expect(v.open).toEqual([]);
  const roomOf = new Map(v.proposal.map((x: any) => [who(x.personId), x.lodgingId]));
  expect(roomOf.size).toBe(6);
  expect(roomOf.get('Ben')).toBe(roomOf.get('Bea')); expect(roomOf.get('Bea')).toBe(roomOf.get('Bo')); // Familie zusammen (Mehrbett)
  expect(roomOf.get('Anna')).toBe(roomOf.get('Clara')); // Wunsch
  expect(roomOf.get('Dora')).not.toBe(roomOf.get('Ben'));
  expect((await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.flatMap((r: any) => r.persons).every((p: any) => !p.lodgingId)).toBe(true);
  // zu viele in ein Zimmer: abgelehnt, nichts geändert
  const twoBed = dz.lodgingTypes[0].rooms[0].id;
  const tooMany = v.proposal.map((x: any) => ({ personId: x.personId, lodgingId: twoBed }));
  expect((await call(C + 'orga/anmeldung/zimmer-zuweisen', { assignments: tooMany }, T)).status).toBe(409);
  // übernehmen
  const ok = await call(C + 'orga/anmeldung/zimmer-zuweisen', { assignments: v.proposal.map((x: any) => ({ personId: x.personId, lodgingId: x.lodgingId })) }, T);
  expect(ok.data).toMatchObject({ ok: true, changed: 6 });
  const after = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.flatMap((r: any) => r.persons);
  expect(after.every((p: any) => p.lodgingId)).toBe(true);
  // nochmal: nichts mehr zu tun
  expect((await call(C + 'orga/anmeldung/zimmer-vorschlag', undefined, T)).data.proposal).toEqual([]);
});
