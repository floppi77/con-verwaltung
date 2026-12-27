import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { logSystem, purgeOld } from '../src/module/protokoll/protokoll';

const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + Math.floor(Math.random() * 200) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = (env as any).DB as D1Database;

it('Protokoll: wer was wann, Einzelheiten, keine Geheimnisse, nur Admins, System, Filter, Aufbewahrung', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', username: 'Flo', password: 'geheim-genug-123',
    con: { name: 'Log 27', slug: 'log-27', firstDay: day(60), lastDay: day(61), startTime: '14:00', endTime: '13:00' } })).data.token;
  const T = { token: admin }, C = 'c/log-27/';
  const log = async (q = '', tok = admin) => call('admin/protokoll' + (q ? '?' + q : ''), undefined, { token: tok });

  // Einrichtung steht schon drin
  let L = (await log()).data;
  expect(L.entries.at(-1)).toMatchObject({ actorKind: 'admin', actor: 'flo', area: 'Admin', action: 'Instanz eingerichtet' });

  // Einstellung mit Änderungen im Einzelnen
  await call('cons/status', { slug: 'log-27', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: false }, admission: 'auto', prices: { dayGuest: 1500 } }, T);
  L = (await log()).data;
  const set = L.entries.find((e: any) => e.action === 'Einstellungen der Anmeldung gespeichert');
  expect(set).toMatchObject({ actor: 'flo', area: 'Anmeldung', conName: 'Log 27' });
  expect(set.detail).not.toMatch(/(.+) → \1$/m); // z. B. „IBAN: leer → leer“ ist keine Änderung
  expect(set.detail).toMatch(/Anmeldung ist offen: aus → an/);
  expect(set.detail).toMatch(/Übernachtung: an → aus/);
  expect(set.detail).toMatch(/Preis Tagesgast: 0,00 € → 15,00 €/);
  expect(L.entries.find((e: any) => e.area === 'Cons').action).toBe('Con „Log 27“: veröffentlicht');

  // Fehlgeschlagen: kein Eintrag
  const n0 = (await log()).data.entries.length;
  expect((await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: false, overnight: false }, T)).status).toBe(400);
  expect((await log()).data.entries.length).toBe(n0);

  // Orga-Link: mit Namen im Protokoll; sieht das Protokoll nicht
  const key = (await call(C + 'orga/keys', { label: 'Helfer Küche' }, T)).data.key;
  const orga = (await call(C + 'orga/login', { key })).data.token;
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: false }, admission: 'auto', prices: { dayGuest: 1500 }, closesAt: day(30) + ' 18:00' }, T);
  await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }] }, { token: orga });
  L = (await log()).data;
  expect(L.entries[0]).toMatchObject({ actorKind: 'orga', actor: 'Orga-Link „Helfer Küche“' });
  expect(L.entries[1].detail).toMatch(/Anmeldeschluss: leer → \d{1,2}\.\d{1,2}\.20\d\d, 18:00 Uhr/);
  expect(L.entries.some((e: any) => e.action === 'Orga-Link erstellt: „Helfer Küche“')).toBe(true);
  expect((await log('', orga)).status).toBe(401);

  // Teilnehmende: nicht im Protokoll; Änderung an einer Anmeldung durch die Orga: mit Nummer und Name
  await call(C + 'anmeldung', { email: 'anna@example.org', inviteOk: false, persons: [{ firstName: 'Anna', lastName: 'Lang', stay: 'day', days: [day(60)] }] });
  expect((await log()).data.entries.some((e: any) => /anna/i.test(e.action + e.detail))).toBe(false);
  const reg = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0];
  await call(C + 'orga/anmeldung/reg/' + reg.id, { paid: true }, T);
  L = (await log()).data;
  expect(L.entries[0].action).toBe('Anmeldung ' + reg.ref + ' (Anna Lang) geändert');
  expect(L.entries[0].detail).toBe('Bezahlt: ja');

  // Geheimnisse nie: Zugangsdaten für den Mailversand
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'streng-geheim-geheim' }, T);
  const all = JSON.stringify((await log()).data.entries);
  expect(all).toMatch(/E-Mail-Versand eingerichtet/);
  expect(all).not.toMatch(/streng-geheim|geheim-genug-123|ABC_def-123/);

  // System, Filter, Suche
  await logSystem(env as any, 'Einladungen', 'Erinnerung vor „für alle offen“: 3 verschickt', '', { id: reg.id, name: 'Log 27' });
  expect((await log('q=Erinnerung')).data.entries[0]).toMatchObject({ actorKind: 'system', actor: 'System' });
  expect((await log('area=Orga-Links')).data.entries.every((e: any) => e.area === 'Orga-Links')).toBe(true);
  expect((await log('con=_instanz')).data.entries.every((e: any) => !e.conId)).toBe(true);
  const bySlug = (await log('slug=log-27')).data.entries;
  expect(bySlug.length).toBeGreaterThan(3);
  expect(bySlug.every((e: any) => e.conName === 'Log 27')).toBe(true);
  expect((await log('actor=' + encodeURIComponent('Orga-Link „Helfer Küche“'))).data.entries.length).toBe(1);

  // Aufbewahrung
  expect((await call('admin/protokoll/einstellungen', { days: 45 }, T)).status).toBe(400);
  expect((await call('admin/protokoll/einstellungen', { days: 90 }, T)).data.keepDays).toBe(90);
  await DB.prepare('UPDATE audit_log SET ms = ? WHERE action = ?').bind(Date.now() - 100 * 864e5, 'Instanz eingerichtet').run();
  expect(await purgeOld(env as any)).toBe(1);
  expect((await log()).data.keepDays).toBe(90);
});
