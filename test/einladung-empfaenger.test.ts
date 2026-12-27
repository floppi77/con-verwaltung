// Einladung prüfen: Der Admin sieht, an wen die Einladung geht, und kann Einzelne ausnehmen. Verschickt wird nur an Ausgewählte, die auch eingeladen werden dürfen.
import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, token = '', ip = '203.0.113.9') => {
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': ip, ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = (env as any).DB as D1Database;

it('Empfänger: Liste zeigt genau die Einladbaren, Abgewählte und Fremde bekommen nichts und bleiben später einladbar', async () => {
  const T = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123', con: { name: 'Alt', slug: 'alt', firstDay: day(10), lastDay: day(11), startTime: '14:00', endTime: '13:00' } })).data.token;
  const mk = async (slug: string, d: number) => {
    if (slug !== 'alt') await call('cons', { name: slug, slug, firstDay: day(d), lastDay: day(d + 1), startTime: '14:00', endTime: '13:00', status: 'active' }, T); else await call('cons/status', { slug, status: 'active' }, T);
    await call('c/' + slug + '/orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: false } }, T);
  };
  await mk('alt', 10); await mk('mitte', 50); await mk('ziel', 100);
  let ip = 20;
  const reg = async (slug: string, d: number, email: string, first: string, last: string, inviteOk = true, more: unknown[] = []) =>
    expect((await call('c/' + slug + '/anmeldung', { email, inviteOk, persons: [{ firstName: first, lastName: last, stay: 'day', days: [day(d)] }, ...more] }, '', '203.0.113.' + ip++)).status).toBe(201);
  await reg('alt', 10, 'anna@example.org', 'Anna', 'Zeder', true, [{ firstName: 'Begleit', lastName: 'Person', email: 'begleit@example.org', stay: 'day', days: [day(10)] }]);
  await reg('alt', 10, 'ben@example.org', 'Ben', 'Ahorn');
  await reg('alt', 10, 'nein@example.org', 'Nein', 'Danke', false);
  await reg('alt', 10, 'weg@example.org', 'Weg', 'Gemeldet');
  await reg('alt', 10, 'dabei@example.org', 'Dabei', 'Schon');
  await reg('mitte', 50, 'anna@example.org', 'Anna', 'Neuname');
  await reg('ziel', 100, 'dabei@example.org', 'Dabei', 'Schon');
  await DB.prepare("INSERT INTO invite_optout (email, created_ms) VALUES ('weg@example.org', 1)").run();
  await DB.prepare("INSERT INTO invite_contacts (email, first_name, last_name, source_con, consent_ms, updated_ms) VALUES ('liste@example.org', 'Lis', 'Te', 'Ganz alt', ?1, ?1)").bind(Date.now() - 1e9).run();
  const C = 'c/ziel/orga/einladungen', list = async (from: string) => (await call(C + '/empfaenger?from=' + from, undefined, T)).data.guests;

  expect(await list('alt')).toEqual([{ email: 'ben@example.org', firstName: 'Ben', lastName: 'Ahorn', con: 'Alt' }, { email: 'anna@example.org', firstName: 'Anna', lastName: 'Zeder', con: 'Alt' }]);
  expect(await list('_alle')).toEqual([{ email: 'ben@example.org', firstName: 'Ben', lastName: 'Ahorn', con: 'Alt' }, { email: 'anna@example.org', firstName: 'Anna', lastName: 'Neuname', con: 'mitte' }, { email: 'liste@example.org', firstName: 'Lis', lastName: 'Te', con: 'Ganz alt' }]);
  expect((await list('_einladungsliste')).map((g: any) => g.email)).toEqual(['liste@example.org']);
  // Die Liste enthält fremde Adressen: nur Admins, nie Orga oder Gäste
  const orga = (await call('c/ziel/orga/login', { key: (await call('c/ziel/orga/keys', { label: 'Helfer' }, T)).data.key })).data.token;
  for (const t of [orga, '']) { const r = await call(C + '/empfaenger?from=_alle', undefined, t); expect([401, 403]).toContain(r.status); expect(JSON.stringify(r.data)).not.toContain('@'); }
  for (const f of ['ziel', 'gibtsnicht', '']) expect((await call(C + '/empfaenger?from=' + f, undefined, T)).status).toBe(404);

  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const mails: string[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    if (String(typeof input === 'string' ? input : (input as Request).url).startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body)).to); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    const send = (only?: unknown, from = '_alle') => call(C, { from, only, message: 'Hallo {Vorname}!' }, T);
    for (const leer of [[], 'anna@example.org', null]) expect((await send(leer)).status).toBe(400);
    // Fremde Adressen, Abgemeldete, Begleitpersonen, ohne Einwilligung und schon Angemeldete lassen sich auch über „only“ nicht anschreiben
    expect((await send(['fremd@example.org', 'weg@example.org', 'begleit@example.org', 'nein@example.org', 'dabei@example.org'])).data.queued).toBe(0);
    expect((await send([' ANNA@example.org ', 'fremd@example.org'])).data.queued).toBe(1);
    await expect.poll(() => mails.length).toBe(1);
    expect(mails).toEqual(['anna@example.org']);
    expect((await DB.prepare('SELECT persons FROM invites').first<{ persons: string }>())!.persons).toContain('Neuname');
    // Ausgenommene stehen weiter zur Wahl, ohne „only“ gehen wie bisher alle übrigen raus
    expect((await list('_alle')).map((g: any) => g.email)).toEqual(['ben@example.org', 'liste@example.org']);
    expect((await send(undefined)).data.queued).toBe(2);
    await expect.poll(() => mails.length).toBe(3);
    expect(mails.slice().sort()).toEqual(['anna@example.org', 'ben@example.org', 'liste@example.org']);
  } finally { globalThis.fetch = orig; }
});
