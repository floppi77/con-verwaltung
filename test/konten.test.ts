import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { base32Decode, codeAt, stepOf } from '../src/totp';
import { nameCandidates, processAccess } from '../src/module/konten/accounts';

const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; person?: string; account?: string; ip?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '203.0.113.180' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  if (o.person) headers['x-person'] = o.person;
  if (o.account) headers['x-account'] = o.account;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = () => (env as any).DB;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const link = (body: string, name: string) => (body.split('• ').find(x => x.startsWith(name)) || '').match(/#konto=([\w-]+)/)?.[1];

it('Anzeigename: Vorname + 2 Buchstaben, bei Gleichstand mehr, gleiche Namen mit Zahl', () => {
  expect(nameCandidates('Anna', 'Albers').slice(0, 5)).toEqual(['Anna Al.', 'Anna Alb.', 'Anna Albe.', 'Anna Alber.', 'Anna Albers']);
  expect(nameCandidates('Anna', 'Albers')[5]).toBe('Anna Albers 2');
  expect(nameCandidates('Li', 'Ng')[0]).toBe('Li Ng');
  expect(nameCandidates('Bo', 'X')[0]).toBe('Bo X');
  expect(nameCandidates('Cher', '')[0]).toBe('Cher');
});

it('Konten: bezahlt → Zugangs-Mail mit Link, Passwort festlegen, Anmelden, andere Con, Storno, Zwei-Faktor-Pflicht, Löschen', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Konto Con', slug: 'konto', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '13:00' } })).data.token;
  const T = { token: admin }, C = 'c/konto/';
  await call('cons/status', { slug: 'konto', status: 'active' }, T); await (env as any).DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('false')) WHERE slug = ?").bind('konto').run(); // offene Pinnwand (Name + PIN)
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'KO', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 1500 } }, T);
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  // Mails gehen im Hintergrund raus (waitUntil) und können später kommen – auf genau die erwartete Mail warten, nur Zugangs-Mails zählen.
  const untilMail = async (f: (m: any) => boolean) => { for (let i = 0; i < 80 && !mails.some(f); i++) await sleep(25); return mails.find(f); };
  const zugang = () => mails.filter(x => /Zugang zur Pinnwand/.test(x.subject));
  try {
    // Pinnwand-Person mit PIN, die „Anna Al.“ schon belegt → Konto bekommt „Anna Alb.“
    await call(C + 'identify', { name: 'Anna Al.', pin: '6148' });
    const p = (f: string, l: string, x = {}) => ({ firstName: f, lastName: l, stay: 'day', days: [day(20)], ...x });
    const a = await call(C + 'anmeldung', { inviteOk: false, email: 'anna@example.org', persons: [p('Anna', 'Albers', { nickname: 'Nanni' }), p('Ben', 'Albers')] });
    expect(a.data.status).toBe('confirmed');
    const list = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
    const reg = list.registrations[0];
    mails.length = 0;
    // bezahlt → Zugangs-Mail (eine an die Anmelde-Adresse, beide Personen)
    expect((await call(C + 'orga/anmeldung/reg/' + reg.id, { paid: true }, T)).status).toBe(200);
    const m = await untilMail(x => /Zugang zur Pinnwand/.test(x.subject));
    expect(m.to).toBe('anna@example.org');
    expect(m.body).toMatch(/„Anna Alb\.“/);
    expect(m.body).toMatch(/„Ben Al\.“/);
    expect(m.body).toMatch(/Benutzername: anna\.albers/);
    expect(m.body).not.toMatch(/Passwort: /);
    expect(m.body).toMatch(/bis du ihn löschst/);
    // nicht doppelt
    const before = zugang().length;
    await call(C + 'orga/anmeldung/reg/' + reg.id, { paid: false }, T); await call(C + 'orga/anmeldung/reg/' + reg.id, { paid: true }, T);
    await processAccess(env as any, 10, 'https://example.com');
    expect(zugang().length).toBe(before);
    const people = (await DB().prepare("SELECT name, nickname, account_id FROM people WHERE con_id = (SELECT id FROM cons WHERE slug = 'konto') ORDER BY name").all()).results;
    expect(people.map((x: any) => x.name)).toEqual(['Anna Al.', 'Anna Alb.', 'Ben Al.']);
    expect(people.find((x: any) => x.name === 'Anna Alb.').nickname).toBe('Nanni');

    // Link: prüfen, Passwort festlegen (Benutzername ändern), einmal gültig
    const tok = link(m.body, 'Anna')!;
    expect((await call(C + 'konto/einrichten/pruefen', { token: tok })).data).toMatchObject({ username: 'anna.albers', firstName: 'Anna' });
    expect((await call(C + 'konto/einrichten', { token: tok, password: 'kurz' })).data.error).toMatch(/8 Zeichen/);
    const set = await call(C + 'konto/einrichten', { token: tok, password: 'annas-passwort', username: 'nanni' });
    expect(set.status).toBe(200);
    expect(set.data.person.person.name).toBe('Anna Alb.');
    const acc = set.data.account.token;
    expect((await call(C + 'konto/einrichten', { token: tok, password: 'nochmal-passwort' })).status).toBe(404);
    // Pinnwand-Token funktioniert, „Name + PIN“ für eine Konto-Person geht nicht
    // angemeldet bleiben zählt als Nutzung: Pinnwand öffnen (Token prüfen) setzt „zuletzt aktiv“ (für „nach X Jahren löschen“)
    await DB().prepare("UPDATE accounts SET last_active_ms = 1000, purge_warned_ms = 5 WHERE username = 'nanni'").run();
    expect((await call(C + 'me', { tokens: [set.data.person.token] })).data.people[0].person.name).toBe('Anna Alb.');
    const active = async () => (await DB().prepare("SELECT last_active_ms, purge_warned_ms FROM accounts WHERE username = 'nanni'").first()) as any;
    for (let i = 0; i < 80 && (await active()).last_active_ms === 1000; i++) await sleep(25);
    expect((await active()).last_active_ms).toBeGreaterThan(Date.now() - 60e3);
    expect((await active()).purge_warned_ms).toBe(0);
    expect((await call(C + 'identify', { name: 'Anna Alb.', pin: '6148' })).data.error).toMatch(/Benutzername und Passwort/);

    // Anmelden: falsch → gleiche Meldung, Sperre nach 5
    expect((await call(C + 'konto/login', { username: 'nanni', password: 'falsch-falsch' }, { ip: '10.1.1.1' })).data.error).toBe('Benutzername oder Passwort stimmt nicht.');
    expect((await call(C + 'konto/login', { username: 'niemand', password: 'falsch-falsch' }, { ip: '10.1.1.1' })).data.error).toBe('Benutzername oder Passwort stimmt nicht.');
    for (let i = 0; i < 4; i++) await call(C + 'konto/login', { username: 'nanni', password: 'falsch' }, { ip: '10.1.1.1' });
    expect((await call(C + 'konto/login', { username: 'nanni', password: 'annas-passwort' }, { ip: '10.1.1.1' })).status).toBe(429);
    const ok = await call(C + 'konto/login', { username: 'NANNI', password: 'annas-passwort' }, { ip: '10.1.1.2' });
    expect(ok.data.person.person.name).toBe('Anna Alb.');

    // Andere Con: Gerät angemeldet, aber noch nicht freigeschaltet → Hinweis; nach Zahlung → Person
    await call('cons', { name: 'Zweite', slug: 'zweite', firstDay: day(60), lastDay: day(61), startTime: '14:00', endTime: '13:00' }, T);
    await call('cons/status', { slug: 'zweite', status: 'active' }, T);
    expect((await call('c/zweite/konto/sitzung', {}, { account: acc })).data.notHere).toMatch(/noch nicht freigeschaltet/);
    await call('c/zweite/orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'ZW', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 0 } }, T);
    mails.length = 0;
    const z = await call('c/zweite/anmeldung', { inviteOk: false, email: 'ANNA@example.org', persons: [p('Anna', 'Albers', { days: [day(60)] })] }); // kostenlos → gleich bestätigt + Zugang
    expect(z.data.status).toBe('confirmed');
    expect((await untilMail(x => /Zugang zur Pinnwand/.test(x.subject))).body).toMatch(/Du hast schon ein Passwort/); // dasselbe Konto (E-Mail + Name)
    expect((await call('c/zweite/konto/sitzung', {}, { account: acc })).data.person.person.name).toBe('Anna Al.');
    expect((await call('konto', undefined, { account: acc })).data.cons.map((c: any) => c.slug).sort()).toEqual(['konto', 'zweite']);

    // Storno: Zugang zu dieser Con endet, Konto bleibt
    const zl = (await call('c/zweite/orga/anmeldung/liste', undefined, T)).data.registrations[0];
    await call('c/zweite/orga/anmeldung/reg/' + zl.id, { status: 'cancelled' }, T);
    expect((await call('c/zweite/konto/sitzung', {}, { account: acc })).data.notHere).toBeTruthy();
    // … und niemand kann den Namen per „Bist du das?“ + PIN übernehmen
    const grab = await call('c/zweite/identify', { name: 'Anna Al.', pin: '6148', claim: true });
    expect(grab.status).toBe(403); // geschlossene Pinnwand: dieselbe Antwort wie bei jedem anderen Namen
    expect(grab.data.error).toMatch(/Name oder PIN stimmt nicht/);
    expect((await call('c/konto/konto/sitzung', {}, { account: acc })).data.person.person.name).toBe('Anna Alb.');

    // Bestand von vor den Konten: kein automatischer Versand, erst auf Knopfdruck
    const c3 = await call(C + 'anmeldung', { inviteOk: false, email: 'cleo@example.org', persons: [p('Cleo', 'Clausen')] });
    const r3 = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((x: any) => x.email === 'cleo@example.org');
    await DB().prepare('UPDATE registrations SET paid_ms = 1, access_sent_ms = 1 WHERE id = ?').bind(r3.id).run();
    mails.length = 0;
    await processAccess(env as any, 10, 'https://example.com');
    expect(zugang()).toHaveLength(0);
    expect((await call(C + 'orga/anmeldung/liste', undefined, T)).data.accessOpen).toBe(1);
    expect((await call(C + 'orga/anmeldung/zugang-alle', {}, T)).data.sent).toBe(1);
    expect(zugang().map(x => x.to)).toEqual(['cleo@example.org']);
    void c3;

    // Daten vor der Con löschen: übrige Einladungs-Zeilen bekommen nie einen Zugang
    await call('cons', { name: 'Dritte', slug: 'dritte', firstDay: day(80), lastDay: day(81), startTime: '14:00', endTime: '13:00' }, T);
    await call('cons/status', { slug: 'dritte', status: 'active' }, T);
    await call('c/dritte/orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'DR', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 1500 } }, T);
    await call('c/dritte/anmeldung', { email: 'dora@example.org', persons: [p('Dora', 'Dorn', { days: [day(80)] })], inviteOk: true });
    await call('c/dritte/orga/datenschutz/anmeldungen', { confirm: 'LÖSCHEN' }, T);
    mails.length = 0;
    await processAccess(env as any, 10, 'https://example.com');
    expect(zugang()).toHaveLength(0);
    expect((await call('c/dritte/orga/anmeldung/liste', undefined, T)).data.accessOpen).toBe(0);
    expect((await DB().prepare("SELECT COUNT(*) AS n FROM accounts WHERE email = 'dora@example.org'").first()).n).toBe(0);

    // Standard ohne gespeicherte Einstellung: Zwei-Faktor freiwillig
    expect((await call('admin/konten', undefined, T)).data.mode).toBe('optional');
    // Zwei-Faktor Pflicht: erst einrichten, dann angemeldet
    await call('admin/konten/modus', { mode: 'required' }, T);
    const pend = await call(C + 'konto/login', { username: 'nanni', password: 'annas-passwort' }, { ip: '10.1.1.3' });
    expect(pend.data.account.pending).toBe(true);
    expect(pend.data.person).toBeUndefined();
    const pt = pend.data.account.token;
    expect((await call(C + 'konto/sitzung', {}, { account: pt })).status).toBe(401);
    const st = await call('konto/2fa/start', {}, { account: pt });
    const code = await codeAt(base32Decode(st.data.secret.replace(/\s/g, '')), stepOf(Date.now()));
    const en = await call('konto/2fa/enable', { code }, { account: pt });
    expect(en.data.recoveryCode).toBeTruthy();
    expect((await call(C + 'konto/sitzung', {}, { account: pt })).data.person.person.name).toBe('Anna Alb.');
    expect((await call(C + 'konto/login', { username: 'nanni', password: 'annas-passwort' }, { ip: '10.1.1.4' })).data).toEqual({ need2fa: true });
    await call('admin/konten/modus', { mode: 'off' }, T);

    // Admin: Liste, zurücksetzen (Passwort weg, Sitzungen weg), löschen; Pinnwand-Person bleibt ohne Konto
    const al = (await call('admin/konten', undefined, T)).data;
    const nanni = al.accounts.find((x: any) => x.username === 'nanni');
    expect(nanni).toMatchObject({ hasPassword: true, tfa: true });
    const rs = await call('admin/konten/zuruecksetzen', { id: nanni.id }, T);
    expect(rs.data.link).toMatch(/#konto=/);
    expect((await call(C + 'konto/sitzung', {}, { account: pt })).status).toBe(401);
    // Daten der Con löschen: Konten bleiben
    await call(C + 'orga/datenschutz/pinnwand', { confirm: 'LÖSCHEN' }, T);
    expect((await DB().prepare('SELECT COUNT(*) AS n FROM accounts').first()).n).toBe(3);
    expect((await call('admin/konten/loeschen', { id: nanni.id }, T)).status).toBe(200);
    expect((await DB().prepare("SELECT COUNT(*) AS n FROM accounts WHERE username = 'nanni'").first()).n).toBe(0);
  } finally { globalThis.fetch = orig; }
});
