// Bestätigung vor der ersten Rechnung: nur Admins, mit Name, Zeitpunkt, Textfassung und Version; Version der App je Rechnung im Export.
import { expect, it } from 'vitest';
import { C, DB, call } from './hilfen-anmeldung';
import { start } from './hilfen-steuer';
import pkg from '../package.json';

it('Hinweis zu Rechnungen wird einmal bestätigt und protokolliert', async () => {
  const { T, neu, tun } = await start(), sicht = async () => (await call(C + 'orga/rechnungen', undefined, T)).data.notice, ok = (b: any, t: any = T) => call(C + 'orga/rechnungen/hinweis', b, t);
  expect(await sicht()).toEqual({ v: 1, seen: null });
  expect([(await ok({ v: 1 })).status, (await ok({ ok: true })).status, (await ok({ ok: true, v: 99 })).status, (await call(C + 'orga/rechnungen/hinweis', { ok: true, v: 1 })).status]).toEqual([400, 400, 400, 401]); expect((await sicht()).seen).toBeNull();
  const vor = Date.now(), r = await ok({ ok: true, v: 1 }); expect(r.status, JSON.stringify(r.data)).toBe(201);
  const s = (await sicht()).seen; expect(s.app).toBe(pkg.version); expect(s.by).toBeTruthy(); expect(s.ms).toBeGreaterThanOrEqual(vor);
  // Eine zweite Bestätigung ersetzt die erste nicht
  expect((await ok({ ok: true, v: 1 })).status).toBe(201); const alle = JSON.parse(await DB().prepare("SELECT value FROM settings WHERE key = 'rechnungHinweis'").first('value')); expect(alle.length).toBe(2); expect(alle[0].ms).toBe(s.ms);
  expect((await DB().prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'Hinweis zu Rechnungen und Steuern bestätigt' AND detail LIKE 'Fassung 1 %'").first()).n).toBe(2);
  // Jede Rechnung merkt sich die Version, der Export nennt sie
  const a = await neu('a@example.org'); await tun(a, { paid: true }); const re = await call(C + 'orga/rechnungen/erstellen', { registrationId: a, recipient: { name: 'Anna', address: 'Weg 1' } }, T); expect(re.status, JSON.stringify(re.data)).toBeLessThan(300);
  const csv = (await call('admin/finanzamt', { conId: (await DB().prepare('SELECT id FROM cons').first()).id }, T)).data.invoicesCsv.split('\r\n').filter(Boolean); expect(csv[0]).toMatch(/App-Version"?$/); expect(csv[1]).toMatch(new RegExp(pkg.version.replace(/\./g, '\\.') + '"?$'));
  // Fremde Schrift: Der Server nennt das Feld
  const b = await neu('b@example.org'); const f = await call(C + 'orga/rechnungen/erstellen', { registrationId: b, recipient: { name: 'Anna', address: '北京 1' } }, T); expect([f.status, f.data.letters, f.data.of]).toEqual([400, 'address', 'recipient']);
}, 60_000);
