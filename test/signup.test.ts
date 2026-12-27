import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { bis } from './hilfen-warten';

const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; ip?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '203.0.113.30' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Anmeldung 9b: Formular, anmelden mit Begleitung, Warteliste, Geghostete, Meine Anmeldung, ändern, stornieren, Mail', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Herbst', slug: 'herbst', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token;
  const C = 'c/herbst/';
  // Con veröffentlichen (Entwürfe sind nicht öffentlich)
  expect((await call('cons/status', { slug: 'herbst', status: 'active' }, { token: admin })).status).toBe(200);
  // Vor dem Freischalten
  let f = (await call(C + 'anmeldung')).data;
  expect(f.state).toBe('disabled');
  expect((await call(C + 'anmeldung', { inviteOk: false, email: 'a@example.org', persons: [] })).data.error).toMatch(/nicht freigeschaltet/);

  // Orga richtet ein: 3 Plätze, 1 Doppelzimmer, Verpflegung bei Übernachtung wählbar, Tagesgäste Pflicht
  const tA = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 1, priceNight: 3500, priceNightMeals: 5000 }, { token: admin })).data.lodgingTypes[0];
  const tB = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Leeres Zimmer', short: 'LZ', beds: 2, count: 0 }, { token: admin })).data.lodgingTypes[1];
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, maxDayGuests: 1, refPrefix: 'HB', paymentText: 'IBAN DE00 1234 / {Verwendungszweck}', privacyText: 'Datenschutz …', infoText: 'Hallo!',
    dayGuests: true, overnight: true, meals: { offered: true, overnight: 'optional', dayGuests: 'required', veg: true, vegan: false }, prices: { dayGuest: 2500 } }, { token: admin });
  f = (await call(C + 'anmeldung')).data;
  expect(f).toMatchObject({ state: 'open', infoText: 'Hallo!', meals: { night: 'optional', day: 'required', veg: true, vegan: false }, full: false });
  expect(f.days).toEqual([day(30), day(31), day(32)]);
  expect(f.nights).toEqual([day(30), day(31)]);
  expect(f.lodgingTypes.map((t: any) => t.name)).toEqual(['Doppelzimmer']); // Zimmerart ohne Zimmer wird nicht angeboten
  expect(JSON.stringify(f)).not.toMatch(/maxPeople|refPrefix/);

  // Mail-Relay einrichten und abfangen
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, { token: admin });
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    const anna = { firstName: 'Anna', lastName: 'Albers', nickname: 'Ani', stay: 'night', gender: 'w', days: [day(30), day(31), '2000-01-01'], lodgingTypeId: tA.id, meals: true, diet: 'veg', roommateWish: 'Ben' };
    const ben = { firstName: 'Ben', lastName: 'Berg', stay: 'night', gender: 'm', days: [day(31)], lodgingTypeId: tA.id, meals: false, diet: 'vegan' };
    // Prüfungen
    expect((await call(C + 'anmeldung', { inviteOk: false, email: 'kaputt', persons: [anna] })).data.error).toMatch(/gültige E-Mail/);
    expect((await call(C + 'anmeldung', { inviteOk: false, email: 'anna@example.org', persons: [{ ...anna, days: [day(32)] }] })).data.error).toMatch(/Nacht wählen/);
    expect((await call(C + 'anmeldung', { inviteOk: false, email: 'anna@example.org', persons: [{ ...anna, lodgingTypeId: tB.id }] })).data.error).toMatch(/Zimmerart wählen/);
    expect((await call(C + 'anmeldung', { inviteOk: false, email: 'anna@example.org', persons: [{ ...anna, lastName: '' }] })).data.error).toMatch(/Nachnamen/);
    expect((await call(C + 'anmeldung', { inviteOk: false, email: 'anna@example.org', persons: Array(7).fill(anna) })).data.error).toMatch(/Höchstens 6/);

    // Anna mit Ben: bestätigt, Kosten 2 × 50 € + 1 × 35 €
    const r1 = await call(C + 'anmeldung', { email: 'Anna@Example.org', persons: [anna, ben], note: 'Wir kommen spät', inviteOk: true });
    expect(r1.status).toBe(201);
    expect(r1.data).toMatchObject({ status: 'confirmed', ref: 'HB-0001', mailReady: true });
    await bis(() => mails.length >= 1);
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toBe('anna@example.org');
    expect(mails[0].body).toContain('Betrag: 135,00');
    expect(mails[0].body).toContain('IBAN DE00 1234 / HB-0001'); expect(mails[0].body).not.toContain('Verwendungszweck:'); // steht schon im Zahlungstext, nicht doppelt
    expect(mails[0].body).toContain('IBAN DE00 1234 / HB-0001');
    expect(mails[0].body).toContain('/c/herbst/anmeldung#t=' + r1.data.token);
    const mine = (await call(C + 'anmeldung/meine', undefined, { reg: r1.data.token })).data;
    expect(mine.paymentText).toBe('IBAN DE00 1234 / HB-0001');
    expect(mine).toMatchObject({ ref: 'HB-0001', status: 'confirmed', amount: 13500, paid: false, canEdit: true, inviteOk: true, note: 'Wir kommen spät' });
    expect(mine.persons[0]).toMatchObject({ firstName: 'Anna', nickname: 'Ani', days: [day(30), day(31)], meals: true, diet: 'veg', typeName: 'Doppelzimmer' });
    expect(mine.persons[1].diet).toBe('normal'); // vegan nicht angeboten
    // Doppelt mit gleicher E-Mail
    expect((await call(C + 'anmeldung', { inviteOk: false, email: 'anna@example.org', persons: [anna] }, { ip: '203.0.113.31' })).data.exists).toBe(true);

    // Das Doppelzimmer ist voll → Carla (Übernachtung) kommt auf die Warteliste; Dana als Tagesgast passt (Tagesplatz frei), isst Pflicht mit
    const r2 = await call(C + 'anmeldung', { inviteOk: false, email: 'carla@example.org', persons: [{ firstName: 'Carla', lastName: 'C', stay: 'night', gender: 'w', days: [day(30)], lodgingTypeId: tA.id }] }, { ip: '203.0.113.32' });
    expect(r2.data.status).toBe('waitlist');
    const r3 = await call(C + 'anmeldung', { inviteOk: false, email: 'dana@example.org', persons: [{ firstName: 'Dana', lastName: 'D', stay: 'day', days: [day(31), day(32)], meals: false }] }, { ip: '203.0.113.33' });
    expect(r3.data.status).toBe('confirmed');
    expect((await call(C + 'anmeldung/meine', undefined, { reg: r3.data.token })).data).toMatchObject({ amount: 5000, persons: [{ meals: true }] });
    // Tagesgäste: 1 pro Tag – Tag 31 ist belegt → Warteliste; das Formular kennt die vollen Tage
    expect((await call(C + 'anmeldung')).data.dayFull).toEqual([day(31), day(32)]);
    const r4 = await call(C + 'anmeldung', { inviteOk: false, email: 'emil@example.org', persons: [{ firstName: 'Emil', lastName: 'E', stay: 'day', days: [day(31)] }] }, { ip: '203.0.113.34' });
    expect(r4.data.status).toBe('waitlist');

    // Geghostete sehen „Warteliste“
    const { env } = await import('cloudflare:workers');
    await (env as any).DB.prepare("UPDATE registrations SET status = 'ghost' WHERE email = 'emil@example.org'").run();
    expect((await call(C + 'anmeldung/meine', undefined, { reg: r4.data.token })).data.status).toBe('waitlist');

    // Ändern: Ben zieht aus dem Doppelzimmer aus (Tagesgast), Anna isst ohne → neuer Betrag; Platz reicht weiter
    const upd = await call(C + 'anmeldung/meine', { email: 'anna@example.org', persons: [{ ...anna, id: mine.persons[0].id, meals: false }, { ...ben, id: mine.persons[1].id, stay: 'day', days: [day(30)] }], inviteOk: false }, { reg: r1.data.token });
    expect(upd.status).toBe(200);
    expect(upd.data).toMatchObject({ amount: 2 * 3500 + 1000 + 1500, inviteOk: false });
    // Mehr Personen als Plätze → Fehler (bestätigte Anmeldung)
    expect((await call(C + 'anmeldung/meine', { email: 'anna@example.org', persons: [anna, ben, { ...ben, firstName: 'Cleo' }] }, { reg: r1.data.token })).data.error).toMatch(/kein Platz/);
    // Fremder oder falscher Schlüssel
    expect((await call(C + 'anmeldung/meine', undefined, { reg: 'x'.repeat(40) })).status).toBe(404);

    // Stornieren gibt den Platz frei
    const st = await call(C + 'anmeldung/meine/storno', {}, { reg: r3.data.token });
    expect(st.data.status).toBe('cancelled');
    expect(st.data.canEdit).toBe(false);
    expect((await call(C + 'anmeldung')).data.full).toBe(false);
    // Nach Storno darf dieselbe E-Mail neu anmelden
    expect((await call(C + 'anmeldung', { inviteOk: false, email: 'dana@example.org', persons: [{ firstName: 'Dana', lastName: 'D', stay: 'day', days: [day(31)] }] }, { ip: '203.0.113.35' })).status).toBe(201);

    // Link neu schicken: gleiche Antwort, neuer Schlüssel, alter gilt nicht mehr
    await bis(() => mails.filter(m => m.to === 'dana@example.org').length >= 3); // Dana: angemeldet, storniert, noch einmal angemeldet
    const n = mails.length;
    const l1 = await call(C + 'anmeldung/link', { email: 'anna@example.org' }, { ip: '203.0.113.40' });
    const l2 = await call(C + 'anmeldung/link', { email: 'niemand@example.org' }, { ip: '203.0.113.41' });
    expect(l1.data.message).toBe(l2.data.message);
    await bis(() => mails.length > n);
    expect(mails.length).toBe(n + 1);
    const newToken = mails[mails.length - 1].body.match(/#t=([\w-]+)/)[1];
    expect((await call(C + 'anmeldung/meine', undefined, { reg: r1.data.token })).status).toBe(404);
    expect((await call(C + 'anmeldung/meine', undefined, { reg: newToken })).data.ref).toBe('HB-0001');

    // Anmeldung ändert die Pinnwand nicht; Orga sieht die Zahlen
    const counts = (await call(C + 'orga/anmeldung', undefined, { token: admin })).data.counts;
    expect(counts).toEqual({ confirmed: 3, waitlist: 1, ghost: 1, cancelled: 1 });
  } finally { globalThis.fetch = orig; }
});

it('Anmeldung 9b: geschlossen, noch nicht offen, Orga darf trotzdem eintragen', async () => {
  // Speicher gilt je Testdatei: Instanz ist schon eingerichtet → als Admin anmelden
  const admin = (await call('admin/login', { password: 'geheim-genug-123' }, { ip: '203.0.113.50' })).data.token;
  expect((await call('cons', { name: 'Zu', slug: 'zu-con', firstDay: day(30), lastDay: day(31), startTime: '14:00', endTime: '13:00', status: 'active' }, { token: admin })).status).toBe(201);
  const C = 'c/zu-con/', base = { enabled: true, dayGuests: true, overnight: false, meals: { offered: false } };
  await call(C + 'orga/anmeldung/einstellungen', { ...base, opensAt: day(5) + ' 10:00' }, { token: admin });
  const f = (await call(C + 'anmeldung')).data;
  expect(f.state).toBe('before');
  expect(f.opensText).toMatch(/10:00/);
  const p = { firstName: 'Ola', lastName: 'O', stay: 'day', days: [day(30)] };
  expect((await call(C + 'anmeldung', { inviteOk: false, email: 'ola@example.org', persons: [p] })).data.error).toMatch(/noch nicht geöffnet/);
  expect((await call(C + 'anmeldung', { inviteOk: false, email: 'ola@example.org', persons: [p] }, { token: admin })).status).toBe(201); // Orga trägt ein
  await call(C + 'orga/anmeldung/einstellungen', { ...base, opensAt: day(-5) + ' 10:00', closesAt: day(-1) + ' 10:00' }, { token: admin });
  expect((await call(C + 'anmeldung')).data.state).toBe('closed');
  expect((await call(C + 'anmeldung', { inviteOk: false, email: 'pia@example.org', persons: [p] })).data.error).toMatch(/geschlossen/);
});

it('Anmeldung selbst löschen: nur mit LÖSCHEN, nicht wenn bezahlt; danach weg', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
  const C = 'c/herbst/', T = { token: admin };
  const p = { firstName: 'Lena', lastName: 'Lösch', stay: 'day', days: [day(31)], meals: true, diet: 'normal' };
  const a = await call(C + 'anmeldung', { inviteOk: false, email: 'loesch@example.org', persons: [p] }, { token: admin });
  expect(a.status).toBe(201);
  const R = { reg: a.data.token };
  expect((await call(C + 'anmeldung/meine/loeschen', { confirm: 'ja' }, R)).status).toBe(400);
  const list = (await call(C + 'orga/anmeldung/liste', undefined, T)).data, id = list.registrations.find((r: any) => r.email === 'loesch@example.org').id;
  await call(C + 'orga/anmeldung/reg/' + id, { paid: true }, T);
  expect((await call(C + 'anmeldung/meine/loeschen', { confirm: 'LÖSCHEN' }, R)).data.error).toMatch(/Zahlung/);
  await call(C + 'orga/anmeldung/reg/' + id, { paid: false }, T);
  expect((await call(C + 'anmeldung/meine/loeschen', { confirm: 'LÖSCHEN' }, R)).data).toEqual({ ok: true, deleted: true });
  expect((await call(C + 'anmeldung/meine', undefined, R)).status).toBeGreaterThanOrEqual(400);
  expect((await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.some((r: any) => r.email === 'loesch@example.org')).toBe(false);
});

it('Unter 18: nur mit Aufsichtsperson; Orga kann die Frage ausschalten; Liste und CSV zeigen es', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
  const C = 'c/herbst/', T = { token: admin };
  const mum = { firstName: 'Mara', lastName: 'Mutter', stay: 'day', days: [day(31)], meals: false, diet: 'normal' };
  const kid = { firstName: 'Kai', lastName: 'Kind', stay: 'day', days: [day(31)], meals: false, diet: 'normal', minor: true };
  expect((await call(C + 'anmeldung')).data.minors).toBe(true);
  expect((await call(C + 'anmeldung', { inviteOk: false, email: 'fam@example.org', persons: [mum, kid] }, { token: admin })).data.error).toMatch(/Aufsichtsperson \(Person 2\)/);
  const r = await call(C + 'anmeldung', { inviteOk: false, email: 'fam@example.org', persons: [mum, { ...kid, guardian: 'Mara Mutter' }] }, { token: admin });
  expect(r.status).toBe(201);
  const me = (await call(C + 'anmeldung/meine', undefined, { reg: r.data.token })).data;
  expect(me.persons[1]).toMatchObject({ minor: true, guardian: 'Mara Mutter' });
  expect(me.persons[0]).toMatchObject({ minor: false, guardian: '' });
  const reg = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((x: any) => x.email === 'fam@example.org');
  expect(reg.persons[1]).toMatchObject({ minor: true, guardian: 'Mara Mutter' });
  const csv = await (exports as any).default.fetch('https://example.com/api/' + C + 'orga/anmeldung/csv', { headers: { authorization: 'Bearer ' + admin } });
  expect(await csv.text()).toMatch(/Kind;[^\n]*;ja;Mara Mutter/);
  // Orga schaltet die Frage aus: „minor“ wird ignoriert
  const st = (await call(C + 'orga/anmeldung', undefined, T)).data.settings;
  await call(C + 'orga/anmeldung/einstellungen', { ...st, minors: false }, T);
  expect((await call(C + 'anmeldung')).data.minors).toBe(false);
  const r2 = await call(C + 'anmeldung', { inviteOk: false, email: 'ohne@example.org', persons: [kid] }, { token: admin });
  expect(r2.status).toBe(201);
  expect((await call(C + 'anmeldung/meine', undefined, { reg: r2.data.token })).data.persons[0].minor).toBe(false);
  await call(C + 'orga/anmeldung/einstellungen', { ...st, minors: true }, T);
});
