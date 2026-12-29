// Rechnung ohne Umsatzsteuer: Ohne Grund entsteht keine, auch nicht automatisch. Steuerstatus und Rechnungseinstellungen widersprechen sich: Die Gewinnrechnung sagt es dazu.
import { expect, it } from 'vitest';
import { optionalRate } from '../src/module/rechnung/tax';
import { C, DB, call, gast } from './hilfen-anmeldung';
import { Y, start } from './hilfen-steuer';

it('Ohne Grund für die Steuerfreiheit keine Rechnung; Widerspruch steht in der Auswertung', async () => {
  const { T, cfg, neu, tun, euer } = await start(), a = await neu('a@example.org'), anzahl = async () => (await DB().prepare('SELECT COUNT(*) AS n FROM invoices').first()).n;
  const mach = (extra = {}) => call(C + 'orga/rechnungen/erstellen', { registrationId: a, recipient: { name: 'Anna', address: 'Weg 2' }, ...extra }, T), form = async (steuer: string) => expect((await call('admin/land/rechtsform', { form: 'ev', steuer }, T)).status).toBe(200);
  const storno = async (id: string) => expect((await call(C + 'orga/rechnungen/' + id + '/stornieren', {}, T)).status).toBe(201);
  expect((await call('admin/land', { land: 'DE' }, T)).status).toBe(200); await tun(a, { paid: true });

  // Steuerfrei, 19 % eingestellt: keine Rechnung, und die Gewinnrechnung nennt den Widerspruch (119,00 enthalten 19,00)
  for (const s of ['klein', 'frei']) { await form(s); expect((await mach()).status, s).toBe(409); const e = await euer(Y); expect([e.vatIn, e.clash]).toEqual([1900, { kind: 'tax', cons: ['Q'] }]); }
  await form('regel'); expect((await euer(Y)).clash).toBeNull(); await form('offen'); expect((await euer(Y)).clash).toBeNull();

  // Ohne Steuer und ohne Grund, in jeder Ausführung und auch als Entwurf
  expect((await cfg({ taxMode: 'none', basis: 'other', taxNote: '', taxFor: 'all' })).status).toBe(200); await form('frei');
  for (const variant of ['de', 'en-GB']) { const r = await mach({ variant }); expect(r.status, variant).toBe(409); expect(r.data.error).toContain('fehlt der Grund'); }
  expect((await call(C + 'orga/rechnungen/vorschau', { registrationId: a, recipient: { name: 'Anna', address: 'Weg 2' } }, T)).status).toBe(409);
  const warn = (await call(C + 'orga/rechnungen', undefined, T)).data.warnings.de; expect(warn.join(' ')).toContain('Vorher entsteht keine Rechnung.'); expect(await anzahl()).toBe(0);
  await form('regel'); expect((await euer(Y)).clash).toEqual({ kind: 'none', cons: ['Q'] }); await form('frei'); expect((await euer(Y)).clash).toBeNull();

  // Automatik ohne Freigabe: Sie erstellt nichts, die Rechnung wartet in der Liste
  await DB().prepare("UPDATE cons SET settings = json_remove(json_set(settings, '$.rechnung.auto', 'confirm'), '$.rechnung.approve')").run(); // Con von vor 0.98.5
  const r = await call(C + 'anmeldung', { email: 'b@example.org', inviteOk: false, persons: [gast('Bea')], billing: { name: 'Bea', address: 'Weg 3\n12345 Ort' } }); expect(r.status, JSON.stringify(r.data)).toBe(201);
  const b = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((x: any) => x.email === 'b@example.org').id; await tun(b, { status: 'confirmed', notify: false }); await new Promise(ok => setTimeout(ok, 300));
  const o = (await call(C + 'orga/rechnungen', undefined, T)).data; expect(o.autoState).toBe('legacy'); expect(await anzahl()).toBe(0); expect(o.candidates.find((x: any) => x.id === b).waiting).toBeTruthy();

  // Mit Grund steht er auf der Rechnung
  expect((await cfg({ taxMode: 'none', basis: 'other', taxNote: 'Steuerfrei nach § 4 Nr. 22 UStG' })).status).toBe(200);
  const ok = await mach(); expect(ok.status, JSON.stringify(ok.data)).toBe(201); expect(JSON.parse((await DB().prepare('SELECT data FROM invoices WHERE id = ?').bind(ok.data.id).first()).data).taxNote).toBe('Steuerfrei nach § 4 Nr. 22 UStG'); await storno(ok.data.id);

  expect((await cfg({ taxMode: 'rate', taxRate: '0', taxFor: 'all' })).status).toBe(200); await form('regel'); expect((await call(C + 'orga/rechnungen', undefined, T)).data.warnings.de.join(' ')).toMatch(/0 %.*Vorher entsteht keine Rechnung/); expect((await mach()).status).toBe(409);

  // Österreich verlangt den Grund ebenso, die Schweiz nicht
  expect((await call('admin/land', { land: 'AT' }, T)).status).toBe(200); expect((await cfg({ taxMode: 'none', basis: 'other', taxNote: '', taxFor: 'all' })).status).toBe(200); expect((await mach()).status).toBe(409);
  expect((await call('admin/land', { land: 'CH' }, T)).status).toBe(200); expect((await mach()).status).toBe(201);
}, 60_000);
it('Steuersatz: bis 30 %, darüber ein Tippfehler', () => {
  for (const [v, soll] of [['27', 27], ['30', 30], ['8,875', 8.875], ['0', 0], ['', undefined]] as const) expect(optionalRate(v)).toBe(soll);
  for (const v of ['30,0001', '99,9999', '70', '-7', '1e1']) expect(() => optionalRate(v)).toThrow();
});
