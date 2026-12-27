import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { processMailings } from '../src/module/rundmail/rundmail';

const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.60' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Rundmail: Auswahl, Platzhalter, je Adresse einmal, Probe, Warteschlange über das Tageskontingent, inzwischen storniert = übersprungen', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Rund', slug: 'rund', firstDay: day(30), lastDay: day(31), startTime: '14:00', endTime: '13:00' } })).data.token;
  const C = 'c/rund/', T = { token: admin };
  await call('cons/status', { slug: 'rund', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, maxDayGuests: 3, refPrefix: 'RU', paymentText: 'Reference: {Payment-Reference}', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 1500 } }, T);
  const p = (f: string) => ({ firstName: f, lastName: 'X', stay: 'day', days: [day(30)] });
  const regs = [];
  for (const [mail, f] of [['a@example.org', 'Anna'], ['b@example.org', 'Ben'], ['c@example.org', 'Cleo'], ['d@example.org', 'Dora']]) regs.push((await call(C + 'anmeldung', { inviteOk: false, email: mail, persons: [p(f)] })).data);
  expect(regs.map(r => r.status)).toEqual(['confirmed', 'confirmed', 'confirmed', 'waitlist']);
  const list = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  const id = (ref: string) => list.registrations.find((r: any) => r.ref === ref).id;
  await call(C + 'orga/anmeldung/reg/' + id('RU-0002'), { paid: true }, T); // Ben hat bezahlt

  // ohne Mail-Relay: Hinweis
  expect((await call(C + 'orga/rundmail', { subject: 'Hallo', body: 'Text', audience: 'confirmed' }, T)).status).toBe(503);
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    const ov = (await call(C + 'orga/rundmail', undefined, T)).data;
    expect(ov.counts).toEqual({ confirmed: 3, unpaid: 2, waitlist: 1, all: 4, pending: 0 });
    expect((await call(C + 'orga/rundmail', { subject: '', body: 'x', audience: 'confirmed' }, T)).data.error).toMatch(/Betreff/);
    expect((await call(C + 'orga/rundmail', { subject: 'x', body: 'x', audience: 'alle' }, T)).data.error).toMatch(/auswählen/);

    // Probe an eine Adresse mit Beispielwerten
    expect((await call(C + 'orga/rundmail/probe', { subject: 'Zahlung', body: 'Hallo {vorname}, bitte {betrag} mit {nummer} überweisen.', audience: 'unpaid', to: 'orga@example.org' }, T)).status).toBe(200);
    const probe = mails.pop(); expect(probe).toMatchObject({ to: 'orga@example.org', subject: '[Probe] Zahlung' });
    expect(probe.text ?? probe.body).toMatch(/^Probemail mit Beispieldaten: Durch diesen Versand wurde niemand angemeldet\.\s+—\s+Hallo Anna/);
    // Vorschau: dieselben Beispielwerte, nichts wird verschickt
    const before = mails.length;
    const pv = await call(C + 'orga/rundmail/vorschau', { subject: 'Zahlung für {Con}', body: 'Hallo {vorname}, bitte {betrag} überweisen.', audience: 'unpaid' }, T);
    expect(pv.data.subject).toMatch(/^Zahlung für \S/);
    expect(pv.data.text.replace(/\u00a0/g, ' ')).toMatch(/^Hallo Anna, bitte 42,00 € überweisen\.[\s\S]*Du bekommst diese Mail/);
    expect(mails.length).toBe(before);
    expect((await call(C + 'orga/rundmail/vorschau', { subject: 'x', body: '{Vornahme}', audience: 'unpaid' }, T)).status).toBe(400);
    expect((await call(C + 'orga/rundmail/vorschau', { subject: 'x', body: 'y', audience: 'unpaid' })).status).toBe(401);

    // Zahlungserinnerung an alle Offenen
    const r = await call(C + 'orga/rundmail', { subject: 'Zahlung {Verwendungsweck}', body: 'Hallo {First-Name}, bitte {betrag} mit {Verwendungszweck} überweisen.\n{Payment-Info}\n{Zahlung}', audience: 'unpaid' }, T);
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({ recipients: 2, sent: 2, left: 0 });
    expect(mails.map(m => m.to).sort()).toEqual(['a@example.org', 'c@example.org']);
    const anna = mails.find(m => m.to === 'a@example.org');
    expect(anna.subject).toBe('Zahlung RU-0001');
    const cleo = mails.find(m => m.to === 'c@example.org');
    expect(cleo.subject).toBe('Zahlung RU-0003');
    expect(cleo.body.match(/Reference: RU-\d+/g)).toEqual(['Reference: RU-0003', 'Reference: RU-0003']);
    expect(anna.body.match(/Reference: RU-\d+/g)).toEqual(['Reference: RU-0001', 'Reference: RU-0001']);
    expect(cleo.body).toMatch(/^Hallo Cleo, bitte 15,00\s€ mit RU-0003 überweisen\./);
    expect(anna.body).toMatch(/^Hallo Anna, bitte 15,00\s€ mit RU-0001 überweisen\./);
    expect(anna.body).toMatch(/weil du dich für Rund angemeldet hast/);
    mails.length = 0;

    // Kontingent fast aufgebraucht: es geht nur, was über der Reserve liegt; der Rest wartet
    const DB = (env as any).DB, key = 'mail-day:' + new Date().toISOString().slice(0, 10);
    await DB.prepare('INSERT INTO lockouts (key, fails, locked_until, last_ms) VALUES (?, 69, 0, 0) ON CONFLICT(key) DO UPDATE SET fails = 69').bind(key).run();
    const all = await call(C + 'orga/rundmail', { subject: 'Infos', body: 'Hallo {vorname}', audience: 'all' }, T);
    expect(all.data).toMatchObject({ recipients: 4, sent: 1, left: 3 });
    // Cleo storniert inzwischen → wird übersprungen
    await call(C + 'orga/anmeldung/reg/' + id('RU-0003'), { status: 'cancelled' }, T);
    await DB.prepare('UPDATE lockouts SET fails = 0 WHERE key = ?').bind(key).run(); // neuer Tag
    const later = await processMailings(env as any);
    expect(later).toMatchObject({ left: 0 });
    expect(mails.filter(m => m.subject === 'Infos').map(m => m.to).sort()).toEqual(['a@example.org', 'b@example.org', 'd@example.org']); // (dazu die Zugangs-Mail für Ben, bezahlt)
    const ov2 = (await call(C + 'orga/rundmail', undefined, T)).data;
    expect(ov2.mailings[0]).toMatchObject({ subject: 'Infos', total: 4, sent: 3, skipped: 1, waiting: 0 });
  } finally { globalThis.fetch = orig; }
});
