import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.242' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = () => (env as any).DB;

it('Datenauskunft (Art. 15): Vorschau nur für Admins, nur an Adressen der Anmeldung, ohne Geheimnisse und fremde Nachrichten; Versand wird protokolliert', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Testverein', password: 'geheim-genug-123',
    con: { name: 'Auskunft', slug: 'auskunft', firstDay: day(20), lastDay: day(21), startTime: '14:00', endTime: '13:00' } })).data.token;
  const T = { token: admin }, C = 'c/auskunft/';
  await call('cons/status', { slug: 'auskunft', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'AK', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 1500 },
    privacyText: 'Datenschutz für {Con}: Verantwortlich ist der Testverein.' }, T);
  const s = await call(C + 'anmeldung', { inviteOk: true, email: 'anna@example.org', persons: [
    { firstName: 'Anna', lastName: 'Albers', stay: 'day', days: [day(20)] },
    { firstName: 'Ben', lastName: 'Berg', email: 'ben@example.org', stay: 'day', days: [day(20)] }] });
  expect(s.status).toBe(201);
  const reg = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0];
  await call(C + 'orga/anmeldung/reg/' + reg.id, { orgaNote: 'Kommt mit Hund' }, T);
  await DB().prepare("UPDATE registrants SET allergies = 'Nüsse' WHERE first_name = 'Anna'").run();
  await DB().prepare("UPDATE registrants SET allergies = 'Laktose' WHERE first_name = 'Ben'").run();
  // Pinnwand: Anna schreibt im Tisch-Chat, Bea (fremd) auch
  const conId = (await DB().prepare("SELECT id FROM cons WHERE slug = 'auskunft'").first()).id;
  const person = async (first: string, last: string) => {
    const id = crypto.randomUUID();
    await DB().prepare("INSERT INTO people (id, con_id, name, name_key, nickname, pin_hash, pin_salt, created_ms, first_name, last_name) VALUES (?, ?, ?, ?, '', 'pinpruefwert-123abc', 'salz', ?, ?, ?)")
      .bind(id, conId, first + ' ' + last.slice(0, 2) + '.', (first + ' ' + last).toLowerCase(), Date.now(), first, last).run();
    return { person: { id } };
  };
  const a = await person('Anna', 'Albers'), b = await person('Bea', 'Beta');
  await DB().prepare("UPDATE registrants SET person_id = ? WHERE first_name = 'Anna'").bind(a.person.id).run();
  const con = conId, tab = crypto.randomUUID(), now = Date.now();
  await DB().batch([
    DB().prepare("INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, max_players, host_id, created_ms) VALUES (?, ?, ?, '14:00', ?, 120, 'Azul', 'Saal', 4, ?, ?)").bind(tab, con, day(20), now, a.person.id, now),
    DB().prepare('INSERT INTO table_messages (id, table_id, person_id, text, created_ms) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), tab, a.person.id, 'Wer bringt Kekse?', now),
    DB().prepare('INSERT INTO table_messages (id, table_id, person_id, text, created_ms) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), tab, b.person.id, 'Geheimnis von Bea', now),
    DB().prepare('INSERT INTO direct_messages (id, con_id, from_id, to_id, text, created_ms) VALUES (?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), con, b.person.id, a.person.id, 'Private Antwort von Bea', now),
  ]);
  const P = C + 'orga/anmeldung/reg/' + reg.id + '/auskunft';
  const logs = async () => (await DB().prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action LIKE 'Datenauskunft%'").first()).n;

  // Vorschau an die Anmelde-Adresse: ganze Anmeldung, Pinnwand von Anna, Datenschutzhinweis gefüllt
  const v = await call(P, {}, T);
  expect(v.status).toBe(200);
  expect(v.data).toMatchObject({ to: 'anna@example.org', mailReady: false });
  expect(v.data.subject).toMatch(/Testverein/);
  const t: string = v.data.text;
  for (const x of ['Hallo Anna', 'AK-0001', 'Kommt mit Hund', 'Nüsse', 'Begleitperson 1: Ben Berg', 'Laktose', 'Wer bringt Kekse?', 'Azul', 'Bekommene Nachrichten', 'Datenschutz für Auskunft: Verantwortlich ist der Testverein.', 'Einladungen zu künftigen Cons: ja'])
    expect(t).toContain(x);
  expect(t).not.toContain('Geheimnis von Bea');
  expect(t).not.toContain('Private Antwort von Bea');
  const pin = (await DB().prepare('SELECT pin_hash FROM people WHERE id = ?').bind(a.person.id).first()).pin_hash;
  expect(t).not.toContain(pin);
  expect(t).toMatch(/PIN: gesetzt/);
  expect(await logs()).toBe(0); // Vorschau wird nicht protokolliert

  // Begleitperson mit eigener Adresse: nur ihre Angaben
  const c2 = (await call(P, { to: 'BEN@example.org' }, T)).data.text as string;
  expect(c2).toContain('Hallo Ben');
  expect(c2).toContain('Laktose');
  expect(c2).not.toContain('Nüsse');
  expect(c2).not.toContain('Kommt mit Hund');
  expect(c2).not.toContain('Wer bringt Kekse?');

  // fremde Adresse, Orga-Link und ohne Anmeldung: abgelehnt
  expect((await call(P, { to: 'fremd@example.org' }, T)).status).toBe(400);
  const key = (await call(C + 'orga/keys', { label: 'Theke' }, T)).data.key;
  const orga = (await call(C + 'orga/login', { key })).data.token;
  expect((await call(P, {}, { token: orga })).status).toBe(403);
  expect((await call(P, {})).status).toBe(401);

  // Versand: ohne Mailversand 409, mit Mailversand raus und im Protokoll
  expect((await call(P + '/senden', {}, T)).status).toBe(409);
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    const r = await call(P + '/senden', { to: 'anna@example.org' }, T);
    expect(r.data).toEqual({ ok: true, to: 'anna@example.org' });
    expect(mails.at(-1)).toMatchObject({ to: 'anna@example.org' });
    expect(String(mails.at(-1).body ?? mails.at(-1).text ?? JSON.stringify(mails.at(-1)))).toContain('Wer bringt Kekse?');
    expect(await logs()).toBe(1);
  } finally { globalThis.fetch = orig; }
});
