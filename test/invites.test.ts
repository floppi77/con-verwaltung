import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { processInvites } from '../src/module/einladungen/invites';
import { bis } from './hilfen-warten';

const call = async (path: string, body?: unknown, o: { token?: string; invite?: string; ip?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '203.0.113.70' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.invite) headers['x-invite'] = o.invite;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = (env as any).DB as D1Database;
const wait = () => new Promise(r => setTimeout(r, 40));

it('Einladungen 9d: nur Admin, nur mit Einwilligung, Warteschlange, Vorbelegung, Abmelden per Knopf, Reserve', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Alt 26', slug: 'alt-26', firstDay: day(10), lastDay: day(11), startTime: '14:00', endTime: '13:00' } })).data.token;
  const T = { token: admin }, base = { enabled: true, dayGuests: true, overnight: false, meals: { offered: false }, infoText: 'Wir spielen wieder!' };
  await call('cons/status', { slug: 'alt-26', status: 'active' }, T);
  await call('c/alt-26/orga/anmeldung/einstellungen', base, T);
  const reg = (email: string, first: string, extra: Record<string, unknown> = {}, ip = '203.0.113.' + Math.floor(Math.random() * 200)) =>
    call('c/alt-26/anmeldung', { email, inviteOk: true, persons: [{ firstName: first, lastName: 'L', nickname: first.slice(0, 3), stay: 'day', days: [day(10)] }], ...extra }, { ip });
  await reg('xaver@example.org', 'Xaver', { persons: [{ firstName: 'Xaver', lastName: 'X', nickname: 'Xav', stay: 'day', days: [day(10)] }, { firstName: 'Begleit', lastName: 'B', email: 'begleit@example.org', stay: 'day', days: [day(10)] }] });
  await reg('yvonne@example.org', 'Yvonne', { inviteOk: false });
  await reg('vera@example.org', 'Vera');
  await reg('zora@example.org', 'Zora');
  await reg('wim@example.org', 'Wim');
  await DB.prepare("UPDATE registrations SET status = 'ghost' WHERE email = 'zora@example.org'").run();
  await DB.prepare("UPDATE registrations SET status = 'cancelled' WHERE email = 'wim@example.org'").run();
  await DB.prepare("UPDATE registrations SET status = 'waitlist' WHERE email = 'vera@example.org'").run();

  // Neue Con
  expect((await call('cons', { name: 'Neu 27', slug: 'neu-27', firstDay: day(400), lastDay: day(401), startTime: '14:00', endTime: '13:00', status: 'active' }, T)).status).toBe(201);
  const C = 'c/neu-27/';
  // Orga-Link der neuen Con darf keine Einladungen (fremde Adressen)
  const key = (await call(C + 'orga/keys', { label: 'Helfer' }, T)).data.key;
  const orga = (await call(C + 'orga/login', { key })).data.token;
  expect((await call(C + 'orga/einladungen', undefined, { token: orga })).data).toMatchObject({ admin: false, sources: [] }); // Orga: keine Quellen
  expect((await call(C + 'orga/einladungen', { from: 'alt-26' }, { token: orga })).status).toBe(403);

  let o = (await call(C + 'orga/einladungen', undefined, T)).data;
  expect(o.sources).toEqual([{ slug: 'alt-26', name: 'Alt 26', firstDay: day(10), lastDay: day(11), consented: 2, open: 2, earlier: true }]); // Xaver, Vera
  expect(o.mailReady).toBe(false);
  expect(o.regState).toBe('disabled');
  expect((await call(C + 'orga/einladungen', { from: 'alt-26' }, T)).data.error).toMatch(/E-Mail-Versand/);

  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    const q = await call(C + 'orga/einladungen', { from: 'alt-26', message: 'Hallo {Vorname},\n\nWir würden uns freuen!' }, T);
    expect(q.data.queued).toBe(2);
    await bis(() => mails.length >= 2);
    expect(mails.map(m => m.to).sort()).toEqual(['vera@example.org', 'xaver@example.org']); // nie Begleitperson, nie ohne Einwilligung
    const xm = mails.find(m => m.to === 'xaver@example.org');
    expect(xm.subject).toBe('Einladung: Neu 27');
    expect(xm.body).toContain('Hallo Xaver');
    expect(xm.body).toContain('Wir würden uns freuen!');
    const tok = xm.body.match(/#i=([\w-]+)/)[1];
    expect(xm.body).toContain('#abmelden=' + tok);
    // Vorbelegung nur für die eigene Con
    expect((await call(C + 'einladung', undefined, { invite: tok })).data).toEqual({ email: 'xaver@example.org', persons: [{ firstName: 'Xaver', lastName: 'X', nickname: 'Xav' }], helper: false, returning: true });
    expect((await call('c/alt-26/einladung', undefined, { invite: tok })).status).toBe(404);
    // Noch einmal einladen: niemand doppelt
    expect((await call(C + 'orga/einladungen', { from: 'alt-26' }, T)).data.queued).toBe(0);
    // Abmelden per Knopf
    expect((await call(C + 'einladung/abmelden', { token: tok })).data).toEqual({ ok: true, email: 'xaver@example.org' });
    expect((await DB.prepare("SELECT COUNT(*) AS n FROM invite_optout WHERE email = 'xaver@example.org'").first<{ n: number }>())!.n).toBe(1);
    // Vera meldet sich an → in der Übersicht als angemeldet
    await call('c/neu-27/orga/anmeldung/einstellungen', base, T);
    await call(C + 'anmeldung', { inviteOk: false, email: 'vera@example.org', persons: [{ firstName: 'Vera', lastName: 'L', stay: 'day', days: [day(400)] }] }, { ip: '203.0.113.90' });
    o = (await call(C + 'orga/einladungen', undefined, T)).data;
    expect(o.counts).toMatchObject({ sent: 2, queued: 0, registered: 1 });
    expect(o.invites.find((x: any) => x.email === 'xaver@example.org')).toMatchObject({ name: 'Xaver X', optout: true });

    // Reserve: Wenn heute nur noch wenige Mails gehen, warten Einladungen
    const conId = (await DB.prepare("SELECT id FROM cons WHERE slug = 'neu-27'").first<{ id: string }>())!.id;
    const ins = (email: string, status = 'queued', claim = 0) => DB.prepare("INSERT INTO invites (id, con_id, email, persons, origin, status, claim_ms, created_ms) VALUES (?, ?, ?, '[]', 'https://example.com', ?, ?, ?)")
      .bind(crypto.randomUUID(), conId, email, status, claim, Date.now()).run();
    await ins('q1@example.org'); await ins('q2@example.org', 'sending', Date.now() - 20 * 60e3); // hängengeblieben
    await ins('xaver2@example.org'); await DB.prepare("INSERT INTO invite_optout (email, created_ms) VALUES ('xaver2@example.org', 1)").run();
    const key2 = 'mail-day:' + new Date().toISOString().slice(0, 10);
    await DB.prepare('UPDATE lockouts SET fails = 80 WHERE key = ?').bind(key2).run();
    // Nur Einladungs-Mails zählen: Zugangs-Mails aus dem Hintergrund (waitUntil) können später eintreffen.
    const invs = () => mails.filter(m => /^Einladung:/.test(m.subject)), n0 = invs().length;
    expect(await processInvites(env as any)).toEqual({ sent: 0, skipped: 0, failed: 0, left: 0 }); // nichts beansprucht
    expect(invs().length).toBe(n0);
    await DB.prepare('UPDATE lockouts SET fails = 0 WHERE key = ?').bind(key2).run();
    const r = await processInvites(env as any);
    expect(r).toEqual({ sent: 2, skipped: 1, failed: 0, left: 0 });
    expect(invs().slice(n0).map(m => m.to).sort()).toEqual(['q1@example.org', 'q2@example.org']);
  } finally { globalThis.fetch = orig; }
});

it('Einladungen 9d: von Hand – per Mail oder als Link, auch für Orga-Links, ohne fremde Adressen', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' }, { ip: '203.0.113.95' })).data.token;
  expect((await call('cons', { name: 'Hand 28', slug: 'hand-28', firstDay: day(500), lastDay: day(501), startTime: '14:00', endTime: '13:00', status: 'active' }, { token: admin })).status).toBe(201);
  const C = 'c/hand-28/';
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: false } }, { token: admin });
  const key = (await call(C + 'orga/keys', { label: 'Helfer' }, { token: admin })).data.key;
  const orga = (await call(C + 'orga/login', { key }, { ip: '203.0.113.96' })).data.token, O = { token: orga };
  expect((await call(C + 'orga/einladungen/manuell', { entries: [{ email: 'a@example.org' }] })).status).toBe(401);

  // Link erzeugen (geht auch ohne Mail-Versand): Vorbelegung, neuer Link ersetzt den alten
  const l1 = await call(C + 'orga/einladungen/manuell', { mode: 'link', entries: [{ email: 'Neu@Example.org', firstName: 'Nele', lastName: 'Neu' }] }, O);
  expect(l1.data.url).toMatch(/\/c\/hand-28\/anmeldung#i=[\w-]{20,}$/);
  const t1 = l1.data.url.split('#i=')[1];
  expect((await call(C + 'einladung', undefined, { invite: t1 })).data).toEqual({ email: 'neu@example.org', persons: [{ firstName: 'Nele', lastName: 'Neu', nickname: '' }], helper: false, returning: false });
  const l2 = await call(C + 'orga/einladungen/manuell', { mode: 'link', entries: [{ email: 'neu@example.org' }] }, O);
  expect((await call(C + 'einladung', undefined, { invite: t1 })).status).toBe(404);
  expect((await call(C + 'einladung', undefined, { invite: l2.data.url.split('#i=')[1] })).data.persons[0].firstName).toBe('Nele'); // Name bleibt
  expect((await call(C + 'orga/einladungen/manuell', { mode: 'link', entries: [{ email: 'a@example.org' }, { email: 'b@example.org' }] }, O)).data.error).toMatch(/nur für eine Adresse/);
  expect((await call(C + 'orga/einladungen/manuell', { entries: [{ email: 'kaputt' }] }, O)).data.error).toMatch(/keine gültige/);

  // Per Mail: mehrere Adressen, Abgemeldete und doppelte werden übersprungen
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    await DB.prepare('DELETE FROM lockouts').run(); // Tageskontingent für diesen Test frisch
    await DB.prepare("INSERT OR IGNORE INTO invite_optout (email, created_ms) VALUES ('nein@example.org', 1)").run();
    // {Vorname} ohne Namen: nichts verschickt, klare Meldung
    const bad = await call(C + 'orga/einladungen/manuell', { message: 'Hallo {Vorname}, komm doch mit!', entries: [{ email: 'ohne@example.org' }] }, O);
    expect(bad.status).toBe(400);
    expect(bad.data.error).toMatch(/\{Vorname\} fehlt bei 1 Empfänger \(z\. B\. ohne@example\.org\)/);
    expect((await call(C + 'orga/einladungen/manuell', { message: 'Hallo {Vornahme}', entries: [{ email: 'ohne@example.org' }] }, O)).data.error).toMatch(/Unbekannter Platzhalter \{Vornahme\}/);
    const r = await call(C + 'orga/einladungen/manuell', { message: 'Hallo {Vorname}, komm doch mit!', entries: [{ email: 'otto@example.org', firstName: 'Otto' }, { email: 'nein@example.org' }, { email: 'OTTO@example.org' }, { email: 'neu@example.org' }] }, O);
    expect(r.data.queued).toBe(1);
    expect(r.data.skipped).toEqual([{ email: 'nein@example.org', reason: 'möchte keine Einladungen' }, { email: 'neu@example.org', reason: 'schon eingeladen' }]);
    await bis(() => mails.some(x => x.to === 'otto@example.org'));
    const m = mails.find(x => x.to === 'otto@example.org');
    expect(m.body).toContain('Hallo Otto');
    expect(m.body).toContain('komm doch mit!');
    // Orga sieht nur von Hand Eingeladene, keine Quellen anderer Cons
    const ov = (await call(C + 'orga/einladungen', undefined, O)).data;
    expect(ov.admin).toBe(false);
    expect(ov.sources).toEqual([]);
    expect(ov.invites.map((x: any) => x.email).sort()).toEqual(['neu@example.org', 'otto@example.org']);
    expect(ov.counts).toMatchObject({ sent: 1, links: 1 });
    // Woanders hergekommene Einladungen sieht die Orga nicht
    const conId = (await DB.prepare("SELECT id FROM cons WHERE slug = 'hand-28'").first<{ id: string }>())!.id;
    await DB.prepare("INSERT INTO invites (id, con_id, from_con_id, email, origin, status, created_ms) VALUES ('x-alt', ?, 'irgendwas', 'fremd@example.org', 'https://example.com', 'sent', 1)").bind(conId).run();
    expect((await call(C + 'orga/einladungen', undefined, O)).data.invites.some((x: any) => x.email === 'fremd@example.org')).toBe(false);
    expect((await call(C + 'orga/einladungen', undefined, { token: admin })).data.invites.some((x: any) => x.email === 'fremd@example.org')).toBe(true);
  } finally { globalThis.fetch = orig; }
});

it('Einladungsliste: Einwilligungen überleben das Löschen einer Con; einladen daraus; Abmelden löscht auch dort', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' }, { ip: '203.0.113.96' })).data.token;
  const T = { token: admin }, base = { enabled: true, dayGuests: true, overnight: false, meals: { offered: false } };
  await call('cons', { name: 'Weg 25', slug: 'weg-25', firstDay: day(20), lastDay: day(21), startTime: '14:00', endTime: '13:00', status: 'active' }, T);
  await call('c/weg-25/orga/anmeldung/einstellungen', base, T);
  const reg = (email: string, first: string, inviteOk: boolean, ip: string) =>
    call('c/weg-25/anmeldung', { email, inviteOk, persons: [{ firstName: first, lastName: 'Ito', nickname: 'In', stay: 'day', days: [day(20)] }] }, { ip });
  await reg('ina@example.org', 'Ina', true, '203.0.113.97');
  await reg('olaf@example.org', 'Olaf', false, '203.0.113.98');
  expect((await call('cons/delete', { slug: 'weg-25', confirm: 'weg-25' }, T)).status).toBe(200);
  expect((await DB.prepare("SELECT COUNT(*) AS n FROM registrations WHERE email IN ('ina@example.org', 'olaf@example.org')").first<{ n: number }>())!.n).toBe(0);
  const k = await DB.prepare('SELECT email, first_name, last_name, source_con FROM invite_contacts').all();
  expect(k.results).toEqual([{ email: 'ina@example.org', first_name: 'Ina', last_name: 'Ito', source_con: 'Weg 25' }]); // nur mit Einwilligung
  const C = 'c/neu-27/';
  const src = (await call(C + 'orga/einladungen', undefined, T)).data.sources.find((s: any) => s.slug === '_einladungsliste');
  expect(src).toMatchObject({ consented: 1, open: 1 });
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    expect((await call(C + 'orga/einladungen', { from: '_einladungsliste', message: 'Hallo {Vorname}!' }, T)).data.queued).toBe(1);
    await wait(); await processInvites(env as any); await bis(() => mails.some(x => x.to === 'ina@example.org'));
    const m = mails.find(x => x.to === 'ina@example.org');
    expect(m.body).toContain('Hallo Ina!');
    const tok = m.body.match(/#i=([\w-]+)/)[1];
    expect((await call(C + 'einladung', undefined, { invite: tok })).data.persons).toEqual([{ firstName: 'Ina', lastName: 'Ito', nickname: 'In' }]);
    expect((await call(C + 'einladung/abmelden', { token: tok })).data.ok).toBe(true);
    expect((await DB.prepare('SELECT COUNT(*) AS n FROM invite_contacts').first<{ n: number }>())!.n).toBe(0);
  } finally { globalThis.fetch = orig; }
});

it('Einladungen: bei der Anmeldung aktiv Ja oder Nein – nichts vorausgewählt', async () => {
  const p = [{ firstName: 'Nora', lastName: 'Neu', stay: 'day', days: [day(400)] }];
  const no = await call('c/neu-27/anmeldung', { email: 'nora@example.org', persons: p }, { ip: '203.0.113.99' });
  expect(no.status).toBe(400);
  expect(no.data.error).toMatch(/Ja oder Nein/);
  expect((await call('c/neu-27/anmeldung', { email: 'nora@example.org', inviteOk: false, persons: p }, { ip: '203.0.113.99' })).status).toBe(201);
});

it('Einladen aus allen früheren Cons: nur Cons vor dieser, jede Adresse einmal, Name aus der neuesten Anmeldung; „letzte Con“ ist die zuletzt vor dieser', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' }, { ip: '203.0.113.101' })).data.token;
  const T = { token: admin }, base = { enabled: true, dayGuests: true, overnight: false, meals: { offered: false } };
  const mk = async (slug: string, d: number) => {
    await call('cons', { name: slug, slug, firstDay: day(d), lastDay: day(d + 1), startTime: '14:00', endTime: '13:00', status: 'active' }, T);
    await call('c/' + slug + '/orga/anmeldung/einstellungen', base, T);
  };
  await mk('quelle-a', 600); await mk('quelle-b', 650); await mk('ziel-29', 700); await mk('spaeter-30', 800);
  const reg = (slug: string, email: string, first: string, last: string, ip: string) =>
    call('c/' + slug + '/anmeldung', { email, inviteOk: true, persons: [{ firstName: first, lastName: last, stay: 'day', days: [day(slug === 'quelle-a' ? 600 : slug === 'quelle-b' ? 650 : 800)] }] }, { ip });
  expect((await reg('quelle-a', 'pia@example.org', 'Pia', 'Alt', '203.0.113.102')).status).toBe(201);
  expect((await reg('quelle-a', 'quinn@example.org', 'Quinn', 'Q', '203.0.113.103')).status).toBe(201);
  expect((await reg('quelle-b', 'pia@example.org', 'Pia', 'Neu', '203.0.113.104')).status).toBe(201);
  expect((await reg('spaeter-30', 'sam@example.org', 'Sam', 'S', '203.0.113.105')).status).toBe(201);
  const C = 'c/ziel-29/';
  const o = (await call(C + 'orga/einladungen', undefined, T)).data;
  expect(o.last).toBe('quelle-b'); // nicht die spätere Con
  const emails = async () => (await DB.prepare("SELECT email FROM (SELECT r.email FROM registrations r JOIN cons c ON c.id = r.con_id WHERE c.first_day < (SELECT first_day FROM cons WHERE slug = 'ziel-29') AND r.invite_ok = 1 AND r.status IN ('confirmed', 'waitlist', 'pending', 'purged') UNION SELECT email FROM invite_contacts) WHERE email NOT IN (SELECT email FROM invite_optout)").all()).results.length;
  expect(o.all).toEqual({ consented: await emails(), open: await emails() });
  // nur Admin
  const key = (await call(C + 'orga/keys', { label: 'Helfer' }, T)).data.key;
  const orga = { token: (await call(C + 'orga/login', { key })).data.token };
  expect((await call(C + 'orga/einladungen', undefined, orga)).data.all).toBeNull();
  expect((await call(C + 'orga/einladungen', { from: '_alle' }, orga)).status).toBe(403);
  const q = await call(C + 'orga/einladungen', { from: '_alle', message: 'Hallo {Vorname}!' }, T);
  expect(q.data.queued).toBe(o.all.open);
  const rows = (await DB.prepare("SELECT i.email, i.persons, c.slug FROM invites i LEFT JOIN cons c ON c.id = i.from_con_id WHERE i.con_id = (SELECT id FROM cons WHERE slug = 'ziel-29') AND i.email IN ('pia@example.org', 'quinn@example.org', 'sam@example.org') ORDER BY i.email").all()).results as any[];
  expect(rows.map(r => [r.email, JSON.parse(r.persons)[0].lastName, r.slug])).toEqual([['pia@example.org', 'Neu', 'quelle-b'], ['quinn@example.org', 'Q', 'quelle-a']]); // Sam war nur bei einer späteren Con
  expect((await call(C + 'orga/einladungen', { from: '_alle' }, T)).data.queued).toBe(0); // schon eingeladen
});
