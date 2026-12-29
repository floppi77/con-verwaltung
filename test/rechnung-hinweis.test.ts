// Hinweis zu den Finanzfunktionen: nur Admins, mit Name, Zeitpunkt, Textfassung und Version. Ohne Bestätigung entsteht keine Rechnung, auch keine automatische.
import { expect, it } from 'vitest';
import { C, DB, call } from './hilfen-anmeldung';
import { start } from './hilfen-steuer';
import pkg from '../package.json';

it('Ohne bestätigten Hinweis keine Rechnung, weder von Hand noch automatisch; Auswertungen und Storno bleiben möglich', async () => {
  const { T, neu, tun } = await start(), sicht = async () => (await call(C + 'orga/rechnungen', undefined, T)).data.notice, ok = (b: any, t: any = T) => call(C + 'orga/rechnungen/hinweis', b, t);
  const zahl = async () => (await DB().prepare('SELECT COUNT(*) AS n FROM invoices').first()).n, anna = { name: 'Anna', address: 'Weg 1' };
  // Automatisch geht nur etwas raus, wenn die Anmeldung eine Rechnungsadresse hat
  const adresse = async (id: string) => { expect((await DB().prepare('UPDATE registrations SET billing = ? WHERE id = ?').bind(JSON.stringify({ name: 'Anna', address: 'Weg 1\n12345 Ort' }), id).run()).meta.changes).toBeGreaterThan(0); };
  const cfg = async (x: Record<string, unknown>) => DB().prepare("UPDATE cons SET settings = json_set(settings, '$.rechnung', json_patch(COALESCE(json_extract(settings, '$.rechnung'), '{}'), ?))").bind(JSON.stringify(x)).run();
  // Eine Rechnung von früher, als die App noch nicht gefragt hat
  const alt = await neu('alt@example.org'); await tun(alt, { paid: true }); const r0 = await call(C + 'orga/rechnungen/erstellen', { registrationId: alt, recipient: anna }, T); expect(r0.status, JSON.stringify(r0.data)).toBe(201);
  // Stand nach dem Update: Nur die Fassung 1 aus 0.98.6 ist bestätigt, sie galt nur für Rechnungen
  await DB().prepare("UPDATE settings SET value = ? WHERE key = 'rechnungHinweis'").bind(JSON.stringify([{ v: 1, ms: 1, by: 'lea', app: '0.98.6' }])).run();
  expect(await sicht()).toEqual({ v: 2, seen: null }); expect((await call(C + 'orga/module', undefined, T)).data.notice).toEqual({ v: 2, seen: null }); expect((await call('admin/finanzhinweis', undefined, T)).data.notice).toEqual({ v: 2, seen: null });
  // Von Hand: abgelehnt, auch als Nachfrage und über „Mehrere erstellen“ (mit Prüfsumme)
  const a = await neu('a@example.org');
  for (const b of [{}, { ask: true }, { check: 'x' }]) { const r = await call(C + 'orga/rechnungen/erstellen', { registrationId: a, recipient: anna, ...b }, T); expect([r.status, r.data.notice]).toEqual([409, true]); expect(r.data.error).toContain('Hinweis zu den Finanzfunktionen'); }
  expect((await call(C + 'orga/rechnungen/vorschau', { registrationId: a, recipient: anna }, T)).status).toBeLessThan(300);
  // Automatisch: eine Einstellung von vor der Freigabe (ohne „approve“) stellt nichts mehr aus
  await cfg({ auto: 'paid', approve: null }); const s = JSON.parse(await DB().prepare('SELECT settings FROM cons').first('settings')).rechnung; expect([s.auto, 'approve' in s]).toEqual(['paid', false]);
  expect((await call(C + 'orga/rechnungen', undefined, T)).data.autoState).toBe('legacy'); expect(await zahl()).toBe(1);
  await adresse(a); await tun(a, { paid: true }); await new Promise(r => setTimeout(r, 1500)); expect(await zahl()).toBe(1);
  const warten = (await call(C + 'orga/rechnungen', undefined, T)).data.candidates.filter((c: any) => c.waiting); expect(warten.map((c: any) => c.id ?? c.registrationId)).toEqual([a]);
  const todo = JSON.stringify((await call(C + 'orga/ueberblick', undefined, T)).data); expect(todo).toContain('Es entstehen keine automatischen Rechnungen'); expect(todo).toContain('Eine Rechnung wartet');
  // Auswertungen, Steuerdaten und Storno gehen ohne Bestätigung
  const jahr = new Date().getFullYear(), conId = (await DB().prepare('SELECT id FROM cons').first()).id;
  for (const p of ['admin/guv?von=' + jahr + '-01-01&bis=' + jahr + '-12-31', 'admin/euer?von=' + jahr + '-01-01&bis=' + jahr + '-12-31', 'admin/finanzamt']) expect((await call(p, undefined, T)).status, p).toBe(200);
  expect((await call('admin/finanzamt', { conId }, T)).status).toBeLessThan(300); expect((await call(C + 'orga/rechnungen/' + r0.data.id + '/pdf', undefined, T)).status).toBe(200);
  expect((await call(C + 'orga/rechnungen/' + r0.data.id + '/stornieren', {}, T)).status).toBeLessThan(300); expect(await zahl()).toBe(2);

  // Bestätigen: Haken und Fassung müssen stimmen, nur Admins
  const orga = { token: (await call(C + 'orga/keys', { label: 'Helfer' }, T)).data.key }, login = orga.token ? await call(C + 'orga/login', { key: orga.token }) : null, O = { token: login?.data?.token || orga.token };
  expect([(await ok({ v: 2 })).status, (await ok({ ok: true })).status, (await ok({ ok: true, v: 1 })).status, (await call(C + 'orga/rechnungen/hinweis', { ok: true, v: 2 })).status, (await call('admin/finanzhinweis', { ok: true, v: 2 })).status]).toEqual([400, 400, 400, 401, 401]);
  expect([401, 403]).toContain((await ok({ ok: true, v: 2 }, O)).status); expect([401, 403]).toContain((await call('admin/finanzhinweis', { ok: true, v: 2 }, O)).status); expect((await sicht()).seen).toBeNull();
  const vor = Date.now(), r = await call('admin/finanzhinweis', { ok: true, v: 2 }, T); expect(r.status, JSON.stringify(r.data)).toBe(201);
  const seen = (await sicht()).seen; expect(r.data.notice).toEqual({ v: 2, seen }); expect(seen.app).toBe(pkg.version); expect(seen.by).toBeTruthy(); expect(seen.ms).toBeGreaterThanOrEqual(vor);
  // Die frühere Bestätigung bleibt stehen, beide Wege stehen im Protokoll
  expect((await ok({ ok: true, v: 2 })).status).toBe(201); const alle = JSON.parse(await DB().prepare("SELECT value FROM settings WHERE key = 'rechnungHinweis'").first('value')); expect(alle.map((x: any) => x.v)).toEqual([1, 2, 2]); expect(alle[1].ms).toBe(seen.ms);
  expect((await DB().prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'Hinweis zu den Finanzfunktionen bestätigt' AND area = 'Rechnungen' AND detail LIKE 'Fassung 2 %'").first()).n).toBe(2);
  // Die wartende Rechnung geht nicht nachträglich von selbst raus; danach läuft die Automatik wie eingestellt
  expect(await zahl()).toBe(2); const b = await neu('b@example.org'); await adresse(b); await tun(b, { paid: true }); for (let i = 0; i < 40 && await zahl() < 3; i++) await new Promise(r => setTimeout(r, 100)); expect(await zahl()).toBe(3);
  // Jede Rechnung merkt sich die Version, der Export nennt sie
  await cfg({ auto: 'off' }); const re = await call(C + 'orga/rechnungen/erstellen', { registrationId: a, recipient: anna }, T); expect(re.status, JSON.stringify(re.data)).toBe(201);
  const csv = (await call('admin/finanzamt', { conId }, T)).data.invoicesCsv.split('\r\n').filter(Boolean); expect(csv[0]).toMatch(/App-Version"?$/); expect(csv[1]).toMatch(new RegExp(pkg.version.replace(/\./g, '\\.') + '"?$'));
  // Fremde Schrift: Der Server nennt das Feld
  const c = await neu('c@example.org'); const f = await call(C + 'orga/rechnungen/erstellen', { registrationId: c, recipient: { name: 'Anna', address: '北京 1' } }, T); expect([f.status, f.data.letters, f.data.of]).toEqual([400, 'address', 'recipient']);
}, 60_000);
