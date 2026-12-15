import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const raw = (path: string, body?: unknown, o: { token?: string; reg?: string; ip?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '203.0.113.60' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  return (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
};
const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; ip?: string } = {}) => {
  const r = await raw(path, body, o);
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Anmeldung 9c: Liste mit Summen, Nachrücken durch die Orga (mit Mail), Ghosten, bezahlt, Betrag, Zimmer, Check-in, CSV, löschen', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Winter', slug: 'winter', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token;
  await call('cons/status', { slug: 'winter', status: 'active' }, { token: admin });
  const C = 'c/winter/', T = { token: admin };
  const dz = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 1, maxBeds: 2, count: 2, priceNight: 3000, priceNightMeals: 4500 }, T)).data.lodgingTypes[0]; // Belegung 1 je Zimmer (2 Plätze), von Hand bis 2 Betten
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, maxDayGuests: 3, refPrefix: 'WI', paymentText: 'IBAN …', dayGuests: true, overnight: true,
    meals: { offered: true, overnight: 'optional', dayGuests: 'optional', veg: true, vegan: true }, prices: { dayGuest: 1000, dayGuestMeals: 2500 } }, T);
  const night = (first: string, extra: Record<string, unknown> = {}) => ({ firstName: first, lastName: 'X', stay: 'night', gender: 'w', days: [day(30), day(31)], lodgingTypeId: dz.id, meals: true, ...extra });
  const a = await call(C + 'anmeldung', { inviteOk: false, email: 'a@example.org', persons: [night('Anna', { diet: 'veg', roommateWish: 'Ben' }), night('Ben', { diet: 'vegan' })] }, { ip: '203.0.113.61' });
  const c = await call(C + 'anmeldung', { inviteOk: false, email: 'c@example.org', persons: [{ firstName: 'Carl', lastName: 'C', stay: 'day', days: [day(31)], meals: false }] }, { ip: '203.0.113.62' });
  const d = await call(C + 'anmeldung', { inviteOk: false, email: 'd@example.org', persons: [night('Dora')] }, { ip: '203.0.113.63' });
  const e = await call(C + 'anmeldung', { inviteOk: false, email: 'e@example.org', persons: [night('Emil')] }, { ip: '203.0.113.64' });
  expect([a.data.status, c.data.status, d.data.status, e.data.status]).toEqual(['confirmed', 'confirmed', 'waitlist', 'waitlist']);

  // Nur Orga
  expect((await call(C + 'orga/anmeldung/liste')).status).toBe(401);
  let L = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  const id = (ref: string) => L.registrations.find((r: any) => r.ref === ref).id;
  expect(L.registrations.map((r: any) => [r.ref, r.status])).toEqual([['WI-0001', 'confirmed'], ['WI-0002', 'confirmed'], ['WI-0003', 'waitlist'], ['WI-0004', 'waitlist']]);
  expect(L.summary.persons).toEqual({ pending: 0, confirmed: 3, waitlist: 2, ghost: 0, cancelled: 0 });
  expect(L.summary.perNight).toEqual([2, 2]);
  expect(L.summary.perDay).toEqual([0, 1, 0]);
  expect(L.summary.meals).toEqual({ total: 2, veg: 1, vegan: 1 });
  expect(L.summary.noRoom).toBe(2);
  expect(L.summary.money).toEqual({ due: 2 * 2 * 4500 + 1000, paid: 0, open: 19000, openCount: 2 });
  expect(L.lodgingTypes[0]).toMatchObject({ name: 'Doppelzimmer', booked: 2, rooms: [{ label: 'DZ 1', used: 0 }, { label: 'DZ 2', used: 0 }] });

  // Zimmer zuweisen: Anna + Ben in DZ 1; dritte Person passt nicht; Tagesgast/Warteliste bekommen keins
  const [anna, ben] = L.registrations[0].persons, carl = L.registrations[1].persons[0], dora = L.registrations[2].persons[0];
  const dz1 = L.lodgingTypes[0].rooms[0].id;
  expect((await call(C + 'orga/anmeldung/person/' + anna.id + '/zimmer', { lodgingId: dz1 }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/person/' + ben.id + '/zimmer', { lodgingId: dz1 }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/person/' + carl.id + '/zimmer', { lodgingId: dz1 }, T)).data.error).toMatch(/Tagesgäste/);
  expect((await call(C + 'orga/anmeldung/person/' + dora.id + '/zimmer', { lodgingId: dz1 }, T)).data.error).toMatch(/bestätigte/);

  // Nachrücken wählt die Orga: Emil (später angemeldet) vor Dora; Hinweis wegen voller Zimmer; Mail mit neuem Link
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    const up = await call(C + 'orga/anmeldung/reg/' + id('WI-0004'), { status: 'confirmed' }, T);
    expect(up.data.mailed).toBe(true);
    expect(up.data.warnings.join(' ')).toMatch(/„Doppelzimmer“ ist damit überbucht \(3 von 2 Plätzen/);
    expect(mails[0].to).toBe('e@example.org');
    expect(mails[0].body).toContain('Platz frei');
    expect(mails[0].body).toContain('WI-0004');
    const newTok = mails[0].body.match(/#t=([\w-]+)/)[1];
    expect((await call(C + 'anmeldung/meine', undefined, { reg: newTok })).data.status).toBe('confirmed');
    expect((await call(C + 'anmeldung/meine', undefined, { reg: e.data.token })).status).toBe(200); // der Link auf dem Gerät der Anmeldung bleibt gültig (eigener Mail-Link)
  } finally { globalThis.fetch = orig; }

  // Ghosten: Dora sieht weiter „Warteliste“, zählt nicht mit
  expect((await call(C + 'orga/anmeldung/reg/' + id('WI-0003'), { status: 'ghost' }, T)).status).toBe(200);
  expect((await call(C + 'anmeldung/meine', undefined, { reg: d.data.token })).data.status).toBe('waitlist');

  // Bezahlt, Betrag festsetzen, Orga-Bemerkung
  expect((await call(C + 'orga/anmeldung/reg/' + id('WI-0001'), { paid: true }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/reg/' + id('WI-0002'), { amountOverride: 0, orgaNote: 'Helfer – frei' }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/reg/' + id('WI-0002'), { amountOverride: -1 }, T)).data.error).toMatch(/Betrag/);
  expect((await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).data.paid).toBe(true);
  // Check-in
  expect((await call(C + 'orga/anmeldung/person/' + anna.id + '/checkin', { in: true }, T)).status).toBe(200);

  L = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  expect(L.summary.persons).toEqual({ pending: 0, confirmed: 4, waitlist: 0, ghost: 1, cancelled: 0 });
  expect(L.summary.money).toEqual({ due: 18000 + 0 + 9000, paid: 18000, open: 9000, openCount: 1 });
  expect(L.summary.checkedIn).toBe(1);
  expect(L.registrations[1]).toMatchObject({ amount: 0, amountCalc: 1000, orgaNote: 'Helfer – frei' });
  expect(L.registrations[0].persons.map((p: any) => p.roomLabel)).toEqual(['DZ 1', 'DZ 1']);
  expect(L.lodgingTypes[0].rooms[0].used).toBe(2);

  // Auf Warteliste setzen gibt das Zimmer frei
  await call(C + 'orga/anmeldung/reg/' + id('WI-0001'), { status: 'waitlist' }, T);
  L = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  expect(L.registrations[0].persons.map((p: any) => p.lodgingId)).toEqual([null, null]);

  // CSV
  const csvRes = await raw(C + 'orga/anmeldung/csv', undefined, T);
  expect(csvRes.headers.get('content-type')).toMatch(/text\/csv/);
  const bytes = new Uint8Array(await csvRes.arrayBuffer());
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // BOM, damit Excel UTF-8 erkennt
  const csv = new TextDecoder().decode(bytes);
  expect(csv).toContain('Nummer;Status;Angemeldet am;Vorname');
  expect(csv).toContain('WI-0002;Platz zugesagt;');
  expect(csv).toContain('Helfer – frei');
  expect(csv).toContain('WI-0003;geghostet;');
  expect((await raw(C + 'orga/anmeldung/csv')).status).toBe(401);

  // Löschen nur mit Bestätigung der Nummer
  expect((await call(C + 'orga/anmeldung/reg/' + id('WI-0003') + '/delete', { confirm: '9' }, T)).status).toBe(400);
  expect((await call(C + 'orga/anmeldung/reg/' + id('WI-0003') + '/delete', { confirm: '3' }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.length).toBe(3);
});
