import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { processAccess } from '../src/module/konten/accounts';

const call = async (path: string, body?: unknown, o: { token?: string; person?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + Math.floor(Math.random() * 200) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
let admin = '';

it('Modul „Preise & Zahlung“ aus: kostenlos, Konto schon mit der Zusage (auch bei altem Betrag), ohne „nicht bezahlt“', async () => {
  admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Gratis Con', slug: 'gratis', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '13:00' } })).data.token;
  const T = { token: admin }, C = 'c/gratis/';
  await call('cons/status', { slug: 'gratis', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'GR', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 1500 },
    paymentText: 'IBAN DE00 1234', tariffs: [{ label: 'Kind', kind: 'percent', amount: 50 }] }, T);
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  const untilMail = async (f: (m: any) => boolean) => { for (let i = 0; i < 80 && !mails.some(f); i++) await sleep(25); return mails.find(f); };
  try {
    const p = (f: string, l: string) => ({ firstName: f, lastName: l, stay: 'day', days: [day(20)] });
    // Mit Preisen angemeldet: 15 €, zugesagt, nicht bezahlt → noch kein Zugang
    expect((await call(C + 'anmeldung', { inviteOk: false, email: 'alt@example.org', persons: [p('Alma', 'Alt')] })).data.status).toBe('confirmed');
    let list = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
    expect(list.payment).toBe(true);
    expect(list.registrations[0].amount).toBe(1500);
    expect((await call(C + 'orga/ueberblick', undefined, T)).data.pay).toMatchObject({ open: 1 });
    expect(Object.keys((await call(C + 'orga/rundmail', undefined, T)).data.audiences)).toContain('unpaid');
    await processAccess(env as any, 10, 'https://example.com');
    expect(mails.some(m => /Zugang zur Pinnwand/.test(m.subject))).toBe(false);

    // Modul aus: Formular ohne Preise, Tarife, Zahlungstext, Stornoregel
    expect((await call(C + 'orga/module', { modules: { zahlung: false } }, T)).status).toBe(200);
    const f = (await call(C + 'anmeldung')).data;
    expect(f.modules.zahlung).toBe(false);
    expect(f.prices).toMatchObject({ dayGuest: 0, dayGuestMeals: 0, night: 0, nightMeals: 0 });
    expect(f.tariffs).toEqual([]);
    expect(f.paymentText || '').toBe('');
    expect(f.cancelPolicy).toBeFalsy();
    // Verwaltung sieht weiter die gespeicherten Werte (fürs Wiedereinschalten)
    const raw = (await call(C + 'orga/anmeldung', undefined, T)).data;
    expect(raw.settings.prices.dayGuest).toBe(1500);
    expect(raw.modules.zahlung).toBe(false);

    // Alte Anmeldung mit Betrag: Zugang kommt gleich beim Ausschalten (Zusage reicht)
    const m = await untilMail(x => /Zugang zur Pinnwand/.test(x.subject) && x.to === 'alt@example.org');
    expect(m).toBeTruthy();
    expect(m.body).not.toMatch(/Zahlung über/);
    // Überblick: keine offene Zahlung; Rundmail: keine Auswahl „noch nicht bezahlt“
    expect((await call(C + 'orga/ueberblick', undefined, T)).data.pay).toBeUndefined();
    const rm = (await call(C + 'orga/rundmail', undefined, T)).data;
    expect(Object.keys(rm.audiences)).not.toContain('unpaid');
    expect(rm.decisions.zusage).toBe('Zusage');
    expect((await call(C + 'orga/rundmail', { subject: 'x', body: 'x', audience: 'unpaid' }, T)).data.error).toMatch(/auswählen/);
    list = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
    expect(list.payment).toBe(false);
    // Platzhalter für Preise, Zahlungstext und Stornoregel stehen nicht mehr zur Auswahl; „Vorab prüfen“ vermisst keine Zahlungsinfo
    const keys = (await call(C + 'orga/textbausteine', undefined, T)).data.vars.rundmail.map((v: any) => v.key);
    expect(keys).not.toContain('Zahlungsinfo');
    expect(keys).not.toContain('Storno-Frist');
    await call(C + 'orga/anmeldung/einstellungen', { ...raw.settings, paymentText: '' }, T);
    // auch mit dem Entwurf der Verwaltung (gespeicherte Preise, leerer Zahlungstext)
    const checks = (await call(C + 'orga/pruefung', { reg: { ...raw.settings, paymentText: '' } }, T)).data;
    expect(checks.checks.length).toBeGreaterThan(0);
    expect(JSON.stringify(checks)).not.toMatch(/Text zur Zahlung/);

    // Neue Anmeldung: kostenlos, Zugang gleich mit der Zusage, Mail ohne Betrag
    mails.length = 0;
    expect((await call(C + 'anmeldung', { inviteOk: false, email: 'neu@example.org', persons: [p('Nele', 'Neu')] })).data.status).toBe('confirmed');
    const conf = await untilMail(x => x.to === 'neu@example.org' && !/Zugang zur Pinnwand/.test(x.subject));
    expect(conf.body).not.toMatch(/Betrag|IBAN|Verwendungszweck/);
    expect(await untilMail(x => x.to === 'neu@example.org' && /Zugang zur Pinnwand/.test(x.subject))).toBeTruthy();
    list = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
    expect(list.registrations.find((r: any) => r.email === 'neu@example.org').amount).toBe(0);

    // Hinweise der Verwaltung nach den wirksamen Einstellungen: ohne Zimmer-Modul keine Zimmerwarnung, ohne Zahlung keine Preiswarnung
    await call(C + 'orga/anmeldung/einstellungen', { ...raw.settings, overnight: true, prices: { ...raw.settings.prices, night: 0 } }, T);
    let w = (await call(C + 'orga/anmeldung', undefined, T)).data.warnings.join(' ');
    expect(w).toMatch(/keine Zimmerart/); // Zimmer-Modul an: Hinweis berechtigt
    expect(w).not.toMatch(/Preis/);
    await call(C + 'orga/module', { modules: { zimmer: false } }, T);
    w = (await call(C + 'orga/anmeldung', undefined, T)).data.warnings.join(' ');
    expect(w).not.toMatch(/Zimmerart|Preis/);
  } finally { globalThis.fetch = orig; }
});

it('Modul „Räume & Tische“ aus: Tische ohne Raum und Tisch, Raum- und Tischlisten antworten mit 404', async () => {
  const T = { token: admin }, C = 'c/ein-raum/';
  expect((await call('cons', { name: 'Ein Raum', slug: 'ein-raum', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' }, T)).status).toBe(201);
  await call('cons/status', { slug: 'ein-raum', status: 'active' }, T);
  expect((await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Keller' }] }, T)).status).toBe(200);
  expect((await call(C + 'orga/module', { modules: { raeume: false } }, T)).status).toBe(200);
  const b = (await call(C + 'board')).data;
  expect(b.con.modules.raeume).toBe(false);
  expect(b.con.tableFields.room).toBe(true); // gespeichert bleibt die Einstellung – die Pinnwand blendet aus
  expect((await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }] }, T)).status).toBe(404);
  expect((await call(C + 'orga/tische', { spots: [{ name: '1' }] }, T)).status).toBe(404);
  const anna = (await call(C + 'identify', { name: 'Anna', pin: '4826' })).data.token;
  const r = await call(C + 'tables', { day: day(1), clock: '14:00', game: 'Azul', maxPlayers: 4, hostPlays: true, room: 'Keller', spot: '5' }, { person: anna });
  expect(r.status).toBe(201);
  const t = (await call(C + 'board')).data.tables.find((x: any) => x.id === r.data.id);
  expect(t.raum || '').toBe('');
  expect(t.tisch || '').toBe('');
  // wieder an: Räume da, Daten blieben
  expect((await call(C + 'orga/module', { modules: { raeume: true } }, T)).status).toBe(200);
  expect((await call(C + 'board')).data.rooms.map((x: any) => x.name)).toEqual(['Saal', 'Keller']);
});
