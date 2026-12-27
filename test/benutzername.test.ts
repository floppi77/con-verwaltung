import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; account?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + Math.floor(Math.random() * 200) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  if (o.account) headers['x-account'] = o.account;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const link = (body: string, name: string) => (body.split('• ').find(x => x.startsWith(name)) || '').match(/#konto=([\w-]+)/)?.[1];

it('Wunsch-Benutzername: nur zum Einloggen, Prüfung, Vergabe beim Bezahlen, Rückfall, ändern – Anzeige bleibt der Name (Nickname in Klammern)', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Seb Con', slug: 'seb-27', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '13:00' } })).data.token;
  const T = { token: admin }, C = 'c/seb-27/';
  await call('cons/status', { slug: 'seb-27', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: false }, admission: 'auto', prices: { dayGuest: 1500 } }, T);
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  const waitMail = async (to: string) => { for (let i = 0; i < 60 && !mails.some(m => m.to === to && /Zugang zur Pinnwand/.test(m.subject)); i++) await sleep(25); return mails.find(m => m.to === to && /Zugang zur Pinnwand/.test(m.subject)); };
  try {
    // Prüfung beim Tippen
    expect((await call(C + 'anmeldung/benutzername?u=x')).data).toMatchObject({ ok: false });
    expect((await call(C + 'anmeldung/benutzername?u=sebastian')).data).toEqual({ ok: true, free: true });
    expect((await call(C + 'anmeldung/benutzername?u=' + encodeURIComponent('Seb Astian'))).data.ok).toBe(false);

    const p = (f: string, l: string, x = {}) => ({ firstName: f, lastName: l, stay: 'day', days: [day(20)], ...x });
    const reg = (email: string, persons: unknown[]) => call(C + 'anmeldung', { inviteOk: false, email, persons });
    // Ungültiges Format, doppelt in einer Anmeldung
    expect((await reg('a@example.org', [p('Sebastian', 'Müller', { usernameWish: 'S M' })])).data.error).toMatch(/3 bis 32 Zeichen/);
    expect((await reg('a@example.org', [p('Sebastian', 'Müller', { usernameWish: 'sebi' }), p('Sebastian', 'Maier', { usernameWish: 'sebi' })])).data.error).toMatch(/zweimal/);

    // Zwei Sebastians wünschen sich „sebastian“ – reserviert wird nichts, vergeben beim Bezahlen
    const a = await reg('mueller@example.org', [p('Sebastian', 'Müller', { usernameWish: 'Sebastian', nickname: 'Basti' })]);
    const b = await reg('maier@example.org', [p('Sebastian', 'Maier', { usernameWish: 'sebastian' })]);
    expect(a.status).toBe(201); expect(b.status).toBe(201);
    expect((await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).data.persons[0]).toMatchObject({ usernameWish: 'sebastian', hasAccount: false });
    const list = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[];
    const id = (email: string) => list.find(r => r.email === email).id;
    await call(C + 'orga/anmeldung/reg/' + id('mueller@example.org'), { paid: true }, T);
    const mA = await waitMail('mueller@example.org');
    expect(mA.body).toMatch(/Benutzername: sebastian \(nur zum Einloggen\)/);
    expect(mA.body).toMatch(/„Sebastian Mü\.“/);                 // Anzeige: Name nach Namensregel …
    await call(C + 'orga/anmeldung/reg/' + id('maier@example.org'), { paid: true }, T);
    const mB = await waitMail('maier@example.org');
    expect(mB.body).toMatch(/Benutzername: sebastian\.maier/);   // … Wunsch war weg → Vorschlag
    expect(mB.body).toMatch(/Wunsch war leider schon vergeben/);
    // Pinnwand-Anzeige: Name, Nickname in Klammern – nie der Benutzername
    const ppl = (await (env as any).DB.prepare("SELECT name, nickname FROM people WHERE con_id = (SELECT id FROM cons WHERE slug = 'seb-27') ORDER BY name").all()).results;
    expect(ppl).toEqual([{ name: 'Sebastian Ma.', nickname: '' }, { name: 'Sebastian Mü.', nickname: 'Basti' }]);

    // Jetzt vergeben: neue Anmeldung mit „sebastian“ wird abgelehnt, die Prüfung sagt „vergeben“
    expect((await call(C + 'anmeldung/benutzername?u=sebastian')).data).toEqual({ ok: true, free: false });
    expect((await reg('meyer@example.org', [p('Sebastian', 'Meyer', { usernameWish: 'sebastian' })])).data.error).toMatch(/gibt es schon/);

    // Passwort festlegen, dann Benutzernamen ändern (mit Passwort), Anmelden mit dem neuen
    const tok = link(mA.body, 'Sebastian')!;
    const set = await call(C + 'konto/einrichten', { token: tok, password: 'bastis-passwort' });
    expect(set.status).toBe(200);
    const acc = set.data.account.token;
    expect((await call('konto/benutzername', { username: 'basti.m', password: 'falsch-falsch' }, { account: acc })).status).toBe(403);
    expect((await call('konto/benutzername', { username: 'sebastian.maier', password: 'bastis-passwort' }, { account: acc })).data.error).toMatch(/gibt es schon/);
    expect((await call('konto/benutzername', { username: 'basti.m', password: 'bastis-passwort' }, { account: acc })).data).toMatchObject({ ok: true, username: 'basti.m' });
    expect((await call(C + 'konto/login', { username: 'basti.m', password: 'bastis-passwort' })).status).toBe(200);
    expect((await call(C + 'konto/login', { username: 'sebastian', password: 'bastis-passwort' })).status).not.toBe(200);
    // Anzeige unverändert
    expect((await (env as any).DB.prepare("SELECT name, nickname FROM people WHERE nickname = 'Basti'").first())).toEqual({ name: 'Sebastian Mü.', nickname: 'Basti' });
  } finally { globalThis.fetch = orig; }
});
