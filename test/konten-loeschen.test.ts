import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { processAccountPurge } from '../src/module/konten/aufraeumen';
import { touchAccount } from '../src/module/konten/aktiv';

/* Teilnehmer-Konten nach X Jahren ohne Nutzung löschen (mit Vorwarnung), {Löschung Konten}, und für private Veranstaltungen:
   Datenschutzhinweis (je Con) und Impressum (Instanz) abschaltbar. */
const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + Math.floor(Math.random() * 200) };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => null) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = () => (env as any).DB;
const YEAR = 365.25 * 864e5;
const acct = (id: string, activeMs: number) => DB().prepare(`INSERT INTO accounts (id, username, first_name, last_name, email, match_key, created_ms, last_login_ms, last_active_ms)
  VALUES (?, ?, ?, 'Test', ?, ?, ?, ?, ?)`).bind(id, id, id, id + '@example.org', id, activeMs, activeMs, activeMs).run();
const ids = async () => (await DB().prepare('SELECT id FROM accounts ORDER BY id').all()).results.map((r: any) => r.id);
const warned = async (id: string) => (await DB().prepare('SELECT purge_warned_ms FROM accounts WHERE id = ?').bind(id).first()).purge_warned_ms;

it('Konten ohne Nutzung: Einstellung, Vorwarnung, Löschen, Ausnahmen, Platzhalter', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Frist Con', slug: 'frist', firstDay: day(40), lastDay: day(42), startTime: '14:00', endTime: '13:00' } })).data.token;
  const now = Date.now();
  await acct('alt', now - 4 * YEAR); await acct('belegt', now - 4 * YEAR); await acct('frisch', now - 30 * 864e5); await acct('bald', now - 3 * YEAR + 10 * 864e5);
  // „belegt“ ist zu der kommenden Con angemeldet → wird nie gelöscht
  const con = await DB().prepare("SELECT id FROM cons WHERE slug = 'frist'").first();
  await DB().prepare("INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, consent_ms, created_ms, updated_ms, status_ms) VALUES ('rg', ?, 1, 'b@example.org', 'h', 'confirmed', 0, 0, 0, 0)").bind(con.id).run();
  await DB().prepare("INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, stay, account_id) VALUES ('rp', 'rg', ?, 0, 'B', 'T', 'day', 'belegt')").bind(con.id).run();

  // aus (Voreinstellung): nichts passiert; Platzhalter nennt keine Frist
  expect((await call('admin/konten', undefined, admin)).data.purgeYears).toBe(0);
  expect(await processAccountPurge(env as any)).toEqual({ warned: 0, deleted: 0 });
  let prev = (await call('c/frist/orga/anmeldung/texte-vorschau', { infoText: '', privacyText: 'Dein Pinnwand-Konto {Löschung Konten}', paymentText: '' }, admin)).data;
  expect(prev.privacyText).toMatch(/^Dein Pinnwand-Konto bleibt für künftige Cons bestehen, bis du es löschst .* es zu löschen\.$/);
  expect(prev.empty).toEqual([]);

  // nur Admins, nur angebotene Fristen
  expect((await call('admin/konten/loeschfrist', { years: 3 })).status).toBe(401);
  expect((await call('admin/konten/loeschfrist', { years: 4 }, admin)).status).toBe(400);
  expect((await call('admin/konten/loeschfrist', { years: 3 }, admin)).data.purgeYears).toBe(3);
  const list = (await call('admin/konten', undefined, admin)).data;
  expect(list.purgeYears).toBe(3);
  expect(list.accounts.find((a: any) => a.username === 'frisch').lastActiveMs).toBe(now - 30 * 864e5);
  prev = (await call('c/frist/orga/anmeldung/texte-vorschau', { infoText: '', privacyText: 'Dein Pinnwand-Konto {Löschung Konten}', paymentText: '' }, admin)).data;
  expect(prev.privacyText).toMatch(/Wird es 3 Jahre lang nicht benutzt .* löschen wir es automatisch; einen Monat vorher bekommst du eine E-Mail\.$/);

  // mit Mailversand: erst Vorwarnung (auch für „bald“: Frist läuft in 30 Tagen ab), gelöscht wird noch nichts
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, admin);
  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    expect(await processAccountPurge(env as any, now)).toEqual({ warned: 2, deleted: 0 });
    expect(mails.map(m => m.to).sort()).toEqual(['alt@example.org', 'bald@example.org']);
    expect(mails[0].subject).toBe('Dein Pinnwand-Konto wird bald gelöscht');
    expect(mails[0].body).toMatch(/wurde lange nicht benutzt\. Ab dem \d+\.\d+\.\d{4} löschen wir es automatisch/);
    expect(await processAccountPurge(env as any, now)).toEqual({ warned: 0, deleted: 0 }); // nicht doppelt

    // „bald“ benutzt die Pinnwand wieder → Vorwarnung zurückgesetzt, bleibt
    await touchAccount(env as any, 'bald');
    expect(await warned('bald')).toBe(0);
    // 31 Tage später: „alt“ weg; „belegt“ (kommende Con), „frisch“ und „bald“ bleiben
    expect(await processAccountPurge(env as any, now + 31 * 864e5)).toEqual({ warned: 0, deleted: 1 });
    expect(await ids()).toEqual(['bald', 'belegt', 'frisch']);
    const log = await DB().prepare("SELECT * FROM audit_log WHERE action = 'Automatisch löschen' ORDER BY id DESC").first().catch(() => null);
    if (log) expect(JSON.stringify(log)).toMatch(/1 Konto nach 3 Jahren ohne Nutzung gelöscht/);
  } finally { globalThis.fetch = orig; }

  // (ohne Mailversand: gleich gelöscht, ohne Vorwarnung)
  await DB().prepare("DELETE FROM settings WHERE key IN ('mail', 'mail_secret', 'mail_url', 'mail_cfg')").run();
  await DB().prepare("DELETE FROM settings WHERE key LIKE 'mail%'").run();
  await acct('ohnemail', now - 4 * YEAR);
  const r = await processAccountPurge(env as any, now);
  expect(r.deleted).toBe(1);
  expect(await ids()).not.toContain('ohnemail');

  // wieder aus: nichts mehr
  await call('admin/konten/loeschfrist', { years: 0 }, admin);
  await acct('nochalt', now - 9 * YEAR);
  expect(await processAccountPurge(env as any, now)).toEqual({ warned: 0, deleted: 0 });
});
