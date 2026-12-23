import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { bis } from './hilfen-warten';

const call = async (path: string, body?: unknown, o: { token?: string; reg?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + Math.floor(Math.random() * 200) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
// Mails gehen im Hintergrund raus (waitUntil) – auf genau die erwartete Mail warten, nicht auf eine feste Zeit.
const until = async <T>(f: () => T | undefined, ms = 2000): Promise<T | undefined> => { for (let t = 0; t < ms && !f(); t += 20) await new Promise(r => setTimeout(r, 20)); return f(); };

it('Stornoregel: Frist einstellen, anzeigen, Rückzahlung fällig / nach der Frist / offen, vermerken, Mail', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Sto 27', slug: 'sto-27', firstDay: day(60), lastDay: day(61), startTime: '14:00', endTime: '13:00' } })).data.token;
  const T = { token: admin }, C = 'c/sto-27/';
  await call('cons/status', { slug: 'sto-27', status: 'active' }, T);
  const base = { enabled: true, dayGuests: true, overnight: false, meals: { offered: false }, admission: 'auto', prices: { dayGuest: 2000 }, paymentText: 'IBAN DE00', editUntil: day(30) + ' 23:59' };
  const save = (x: Record<string, unknown>) => call(C + 'orga/anmeldung/einstellungen', { ...base, ...x }, T);
  const form = (email: string, first: string) => ({ email, inviteOk: false, persons: [{ firstName: first, lastName: 'L', stay: 'day', days: [day(60)] }] });

  // Frist nach „Ändern und Stornieren bis“ geht nicht
  expect((await save({ freeCancelUntil: day(31) + ' 10:00' })).data.error).toMatch(/nicht nach „Ändern und Stornieren bis“/);
  expect((await save({ freeCancelUntil: day(10) + ' 23:59' })).status).toBe(200);
  let s = (await call(C + 'orga/anmeldung', undefined, T)).data.settings;
  expect(s).toMatchObject({ freeCancelUntil: day(10) + ' 23:59', cancelNote: 'Danach ist eine Rückzahlung nicht garantiert.' });
  const f = (await call(C + 'anmeldung')).data;
  expect(f.cancelPolicy).toMatch(/^Stornierung bis .+ kostenfrei\. Danach ist eine Rückzahlung nicht garantiert\.$/);

  const mails: any[] = [], orig = globalThis.fetch;
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    const reg = async (email: string, first: string) => (await call(C + 'anmeldung', form(email, first))).data.token as string;
    const list = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[];
    const idOf = async (email: string) => (await list()).find(r => r.email === email).id as string;
    const pay = async (email: string) => call(C + 'orga/anmeldung/reg/' + await idOf(email), { paid: true }, T);

    // A: bezahlt, storniert vor der Frist → fällig
    const ta = await reg('anna@example.org', 'Anna');
    await bis(() => mails.some(m => m.to === 'anna@example.org'));
    expect(String(mails.find(m => m.to === 'anna@example.org').body)).toMatch(/Stornierung bis .+ kostenfrei/); // Bestätigung mit Zahlung
    await pay('anna@example.org');
    let me = (await call(C + 'anmeldung/meine', undefined, { reg: ta })).data;
    expect(me.cancelPolicy).toMatchObject({ free: true });
    expect(me.refund).toBeNull();
    mails.length = 0;
    me = (await call(C + 'anmeldung/meine/storno', {}, { reg: ta })).data;
    expect(me.status).toBe('cancelled');
    expect(me.refund.state).toBe('due');
    expect(me.refund.text).toMatch(/20,00\s€ überweist dir die Orga zurück/);
    const sm = await until(() => mails.find(m => m.to === 'anna@example.org' && /storniert/.test(m.subject)));
    expect(sm.subject).toMatch(/storniert/);
    expect(String(sm.body)).toMatch(/überweist dir die Orga zurück/);

    // B: bezahlt, Frist vorbei → nicht garantiert
    const tb = await reg('bert@example.org', 'Bert');
    await pay('bert@example.org');
    await save({ freeCancelUntil: day(-1) + ' 10:00', cancelNote: 'Danach nur, wenn jemand nachrückt.' });
    expect((await call(C + 'anmeldung/meine', undefined, { reg: tb })).data.cancelPolicy).toMatchObject({ free: false });
    me = (await call(C + 'anmeldung/meine/storno', {}, { reg: tb })).data;
    expect(me.refund.state).toBe('late');
    expect(me.refund.text).toMatch(/endete am .+ Gezahlt: 20,00\s€\. Danach nur, wenn jemand nachrückt\./);

    // C: unbezahlt storniert → keine Rückzahlung; D: ohne Stornoregel bezahlt → offen
    const tc = await reg('carl@example.org', 'Carl');
    expect((await call(C + 'anmeldung/meine/storno', {}, { reg: tc })).data.refund).toBeNull();
    await save({ freeCancelUntil: '' });
    const td = await reg('dora@example.org', 'Dora');
    await pay('dora@example.org');
    expect((await call(C + 'anmeldung/meine/storno', {}, { reg: td })).data.refund.state).toBe('open');

    // Verwaltung: Stand je Anmeldung, Rückzahlung vermerken (auch Teilbetrag), wieder offen
    let L = await list();
    expect(L.find(r => r.email === 'anna@example.org').refund).toMatchObject({ state: 'due', paid: 2000 });
    expect(L.find(r => r.email === 'bert@example.org').refund.state).toBe('late'); // bleibt, wie beim Stornieren festgehalten – auch ohne Regel
    expect(L.find(r => r.email === 'carl@example.org').refund).toBeNull();
    const aid = await idOf('anna@example.org');
    expect((await call(C + 'orga/anmeldung/reg/' + aid, { refunded: true, refundAmount: 1500 }, T)).status).toBe(200);
    L = await list();
    expect(L.find(r => r.email === 'anna@example.org').refund).toMatchObject({ state: 'done', amount: 1500 });
    expect((await call(C + 'anmeldung/meine', undefined, { reg: ta })).data.refund.text).toMatch(/^Zurückgezahlt: 15,00\s€\.$/);
    await call(C + 'orga/anmeldung/reg/' + aid, { refunded: false }, T);
    expect((await list()).find(r => r.email === 'anna@example.org').refund.state).toBe('due');
    // Die Orga storniert: gleiche Frist
    await save({ freeCancelUntil: day(10) + ' 23:59' });
    await reg('fritz@example.org', 'Fritz');
    await pay('fritz@example.org');
    const fid = await idOf('fritz@example.org');
    expect((await call(C + 'orga/anmeldung/reg/' + fid, { status: 'cancelled' }, T)).status).toBe(200);
    expect((await list()).find(r => r.email === 'fritz@example.org').refund.state).toBe('due');
    // Nicht storniert: keine Rückzahlung
    await reg('emil@example.org', 'Emil');
    expect((await call(C + 'orga/anmeldung/reg/' + await idOf('emil@example.org'), { refunded: true }, T)).status).toBe(400);
  } finally { globalThis.fetch = orig; }
  s = (await call(C + 'orga/anmeldung', undefined, T)).data.settings;
  expect(s.freeCancelUntil).toBe(day(10) + ' 23:59');
});
