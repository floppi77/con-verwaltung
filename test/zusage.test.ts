import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { bis } from './hilfen-warten';

const call = async (path: string, body?: unknown, o: { token?: string; reg?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.240' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Anmeldung in drei Schritten: Eingang ohne Link → Zusage mit Zahlungsaufforderung bzw. Warteliste → bezahlt mit Pinnwand-Zugang', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Zusage-Con', slug: 'zusage', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token;
  const T = { token: admin }, C = 'c/zusage/';
  await call('cons/status', { slug: 'zusage', status: 'active' }, T);
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const set = await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'ZU', dayGuests: true, overnight: false, admission: 'orga',
    paymentText: 'Bitte an IBAN DE00 1234.', prices: { dayGuest: 1500 } }, T);
  expect(set.data.settings.admission).toBe('orga');

  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    const sign = (n: string, mail: string) => call(C + 'anmeldung', { inviteOk: false, email: mail, persons: [{ firstName: n, lastName: 'Test', stay: 'day', days: [day(31)] }] });
    const a = await sign('Anna', 'anna@example.org'), b = await sign('Ben', 'ben@example.org'), h = await sign('Hugo', 'hugo@example.org');
    expect([a.data.status, b.data.status, h.data.status]).toEqual(['pending', 'pending', 'pending']);
    // 1) Eingangsbestätigung: kein Link, keine Zahlungsinfos
    await bis(() => mails.some(m => m.to === 'anna@example.org'));
    const got = mails.find(m => m.to === 'anna@example.org');
    expect(got.subject).toBe('Anmeldung eingegangen – Zusage-Con');
    expect(got.body).toMatch(/eingegangen/);
    expect(got.body).not.toMatch(/#t=|Verwendungszweck|IBAN/);
    expect((await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).data.status).toBe('pending');

    const list = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
    // Über einen Orga-Link: ansehen ja, Zusage/Warteliste nein (nur Admins), stornieren ja
    const key = (await call(C + 'orga/keys', { label: 'Theke' }, T)).data.key;
    const O = { token: (await call(C + 'orga/login', { key })).data.token };
    const regsO = (await call(C + 'orga/anmeldung/liste', undefined, O)).data.registrations;
    expect(regsO).toHaveLength(3);
    const hid = regsO.find((r: any) => r.email === 'hugo@example.org').id;
    const no = await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids: [hid] }, O);
    expect(no.status).toBe(403);
    expect(no.data.error).toMatch(/nur Admins/);
    expect((await call(C + 'orga/anmeldung/reg/' + hid, { status: 'confirmed', notify: false }, O)).status).toBe(403);
    expect((await call(C + 'orga/anmeldung/reg/' + hid, { status: 'waitlist' }, O)).status).toBe(403);
    expect((await call(C + 'orga/anmeldung/reg/' + hid, { orgaNote: 'ruft zurück' }, O)).status).toBe(200);
    let L = await list();
    expect(L.summary.persons.pending).toBe(3);
    const id = (mail: string) => L.registrations.find((r: any) => r.email === mail).id;
    await call(C + 'orga/anmeldung/reg/' + id('hugo@example.org'), { helper: true }, T);

    // falscher Platzhalter: nichts passiert
    const bad = await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids: [id('anna@example.org')], subject: 'Zusage', body: 'Hallo {Vorname}, {Gibtsnicht}' }, T);
    expect(bad.status).toBe(400);
    expect((await list()).summary.persons.pending).toBe(3);

    // 2) Zusage für Anna und Hugo (Helfer), Warteliste für Ben
    mails.length = 0;
    const z = await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids: [id('anna@example.org'), id('hugo@example.org')],
      subject: 'Zusage: {Con}', body: 'Hallo {Vorname},\n\ndu bist dabei!\n\n{Zahlung}' }, T);
    expect(z.data).toMatchObject({ changed: 2, mailed: true, queued: 2 });
    const za = mails.find(m => m.to === 'anna@example.org' && m.subject === 'Zusage: Zusage-Con');
    expect(za.body).toMatch(/Bitte überweise 15,00\s€\.\nVerwendungszweck: ZU-0001\n\nBitte an IBAN DE00 1234\./);
    const link = za.body.match(/#t=([\w-]+)/)[1];
    expect((await call(C + 'anmeldung/meine', undefined, { reg: link })).data.status).toBe('confirmed');
    expect((await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).status).toBe(200); // Link auf dem Gerät gilt weiter
    expect(mails.find(m => m.to === 'hugo@example.org' && /^Zusage/.test(m.subject)).body).toMatch(/Als Helfer bist du kostenlos dabei/);
    for (let i = 0; i < 40 && !mails.some(m => m.to === 'hugo@example.org' && /Zugang zur Spieltisch-Pinnwand/.test(m.body)); i++) await new Promise(r => setTimeout(r, 25));
    expect(mails.some(m => m.to === 'hugo@example.org' && /Zugang zur Spieltisch-Pinnwand/.test(m.body))).toBe(true); // Helfer: Zugang gleich
    expect(mails.some(m => m.to === 'anna@example.org' && /Zugang zur Spieltisch-Pinnwand/.test(m.body))).toBe(false); // erst nach Zahlung

    const w = await call(C + 'orga/anmeldung/entscheiden', { decision: 'warteliste', ids: [id('ben@example.org'), id('anna@example.org')],
      subject: 'Warteliste: {Con}', body: 'Hallo {Vorname}, leider voll – du bist auf der Warteliste ({Nummer}).' }, T);
    expect(w.data).toMatchObject({ changed: 1, skipped: 1 }); // Anna hat schon eine Zusage
    expect(mails.find(m => m.to === 'ben@example.org' && /^Warteliste/.test(m.subject)).body).toMatch(/leider voll – du bist auf der Warteliste \(ZU-0002\)[\s\S]*#t=/);
    L = await list();
    expect(L.summary.persons).toMatchObject({ pending: 0, confirmed: 2, waitlist: 1 });

    // 3) Zahlung bestätigt → Zahlungsbestätigung mit Pinnwand-Zugang
    mails.length = 0;
    await call(C + 'orga/anmeldung/reg/' + id('anna@example.org'), { paid: true }, T);
    for (let i = 0; i < 40 && !mails.some(m => m.to === 'anna@example.org'); i++) await new Promise(r => setTimeout(r, 25)); // Zugang läuft im Hintergrund
    const pay = mails.find(m => m.to === 'anna@example.org');
    expect(pay.body).toMatch(/Zahlung über 15,00\s€ für Zusage-Con ist angekommen/);
    expect(pay.body).toMatch(/Zugang zur Spieltisch-Pinnwand/);
  } finally { globalThis.fetch = orig; }
});

it('Namen und PINs gehören zu genau einer Con – eine neue Con übernimmt keine Personen', async () => {
  const admin = (await call('admin/login', { username: 'admin', password: 'geheim-genug-123' })).data.token;
  const T = { token: admin };
  await call('cons', { name: 'Alt', slug: 'alt-con', firstDay: day(-3), lastDay: day(-2), startTime: '10:00', endTime: '12:00', status: 'active' }, T);
  await call('cons', { name: 'Neu', slug: 'neu-con', firstDay: day(40), lastDay: day(41), startTime: '10:00', endTime: '12:00', status: 'active', copyFrom: 'alt-con' }, T);
  const old = await call('c/alt-con/identify', { name: 'Olga', pin: '4826' }, T);
  expect(old.data.person.name).toBe('Olga');
  const fresh = await call('c/neu-con/identify', { firstName: 'Olga', lastName: 'Ost', pin: '9273' }); // andere PIN: neue Person, kein Konflikt
  expect(fresh.status).toBe(200);
  expect(fresh.data.created).toBe(true);
  expect(fresh.data.person.id).not.toBe(old.data.person.id);
});

it('Mail an eine einzelne Anmeldung: nur an Adressen dieser Anmeldung, Platzhalter für diese Person', async () => {
  const admin = (await call('admin/login', { username: 'admin', password: 'geheim-genug-123' })).data.token, T = { token: admin }, C = 'c/zusage/';
  const reg = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((r: any) => r.email === 'ben@example.org');
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    expect((await call(C + 'orga/anmeldung/reg/' + reg.id + '/mail', { to: 'fremd@example.org', subject: 'X', body: 'Y' }, T)).status).toBe(400);
    expect((await call(C + 'orga/anmeldung/reg/' + reg.id + '/mail', { subject: 'Hallo', body: '{Gibtsnicht}' }, T)).status).toBe(400);
    expect((await call(C + 'orga/anmeldung/reg/' + reg.id + '/mail', { subject: 'Frage', body: 'Hallo {Vorname}, kurze Frage zu {Nummer}.' })).status).toBe(401);
    const ok = await call(C + 'orga/anmeldung/reg/' + reg.id + '/mail', { subject: '{Con}: Frage', body: 'Hallo {Vorname}, kurze Frage zu {Nummer}.' }, T);
    expect(ok.data).toMatchObject({ ok: true, to: 'ben@example.org' });
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: 'ben@example.org', subject: 'Zusage-Con: Frage' });
    expect(mails[0].body).toMatch(/^Hallo Ben, kurze Frage zu ZU-0002\./);
  } finally { globalThis.fetch = orig; }
});

it('Sammelzusage ist ein Schritt: bricht das Speichern ab, ändert sich nichts – wiederholen klappt dann für alle', async () => {
  const { env } = await import('cloudflare:workers');
  const admin = (await call('admin/login', { username: 'admin', password: 'geheim-genug-123' })).data.token, T = { token: admin }, C = 'c/zusage/';
  const sign = (n: string) => call(C + 'anmeldung', { inviteOk: false, email: n + '@example.org', persons: [{ firstName: n, lastName: 'Gruppe', stay: 'day', days: [day(31)] }] });
  for (const n of ['g1', 'g2', 'g3', 'g4', 'g5']) await sign(n);
  const ids = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.filter((r: any) => /^g\d@/.test(r.email)).map((r: any) => r.id);
  expect(ids).toHaveLength(5);
  const orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    return url.startsWith('https://script.google.com/') ? new Response('{"ok":true}') : orig(input as any, init);
  }) as typeof fetch;
  try {
    // Fehler beim Einreihen der Mails erzwingen: nichts darf übernommen werden
    await (env as any).DB.prepare("CREATE TRIGGER test_kaputt BEFORE INSERT ON mailing_recipients BEGIN SELECT RAISE(ABORT, 'kaputt'); END").run();
    const bad = await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids, subject: 'Zusage', body: 'Hallo {Vorname}' }, T);
    expect(bad.status).toBeGreaterThanOrEqual(500);
    let regs = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.filter((r: any) => ids.includes(r.id));
    expect(regs.every((r: any) => r.status === 'pending')).toBe(true);
    // repariert: noch einmal – alle fünf bekommen Status und Mailauftrag
    await (env as any).DB.prepare('DROP TRIGGER test_kaputt').run();
    const ok = await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids, subject: 'Zusage', body: 'Hallo {Vorname}' }, T);
    expect(ok.data).toMatchObject({ changed: 5, queued: 5, skipped: 0 });
    regs = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.filter((r: any) => ids.includes(r.id));
    expect(regs.every((r: any) => r.status === 'confirmed')).toBe(true);
  } finally { globalThis.fetch = orig; }
});

it('Testadressen (….invalid) bekommen nie eine Mail und verbrauchen kein Tageskontingent', async () => {
  const { sendMail, mailLeft } = await import('../src/mail');
  const { env } = await import('cloudflare:workers');
  const calls: string[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo) => { calls.push(String(typeof input === 'string' ? input : (input as Request).url)); return new Response('{"ok":true}'); }) as typeof fetch;
  try {
    const { mailBudget } = await import('../src/mail');
    const before = await mailLeft(env as any);
    await mailBudget(env as any); await sendMail(env as any, { kind: 'sonstige' }, 'anna.albers@testdaten.invalid', 'x', 'y');
    expect(calls).toEqual([]);
    expect(await mailLeft(env as any)).toBe(before);
  } finally { globalThis.fetch = orig; }
});
