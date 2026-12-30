// Vor dem Erstellen: Steuerstatus und Rechnung dürfen sich nicht widersprechen, Auffälliges an eigenen Positionen wird erst gezeigt, dann erstellt.
import { expect, it } from 'vitest';
import { C, DB, call } from './hilfen-anmeldung';
import { start } from './hilfen-steuer';

it('Kleinunternehmer mit eingestellter Steuer: keine Rechnung, bis eines von beiden stimmt; eigene Sätze und 0 % fragen nach', async () => {
  const { T, cfg, neu, tun } = await start(), a = await neu('a@example.org'), anzahl = async () => (await DB().prepare('SELECT COUNT(*) AS n FROM invoices').first()).n;
  const mach = (extra = {}) => call(C + 'orga/rechnungen/erstellen', { registrationId: a, recipient: { name: 'Anna', address: 'Weg 2' }, ...extra }, T);
  await tun(a, { paid: true });
  const form = async (steuer: string) => { const r = await call('admin/land/rechtsform', { form: 'ev', steuer }, T); expect(r.status, JSON.stringify(r.data)).toBe(200); };
  expect((await call('admin/land', { land: 'DE' }, T)).status).toBe(200);
  await form('klein');
  const nein = await mach(); expect(nein.status, JSON.stringify(nein.data)).toBe(409); expect(nein.data.error).toContain('Land & Recht'); expect(await anzahl()).toBe(0);
  await form('frei'); expect((await mach()).status).toBe(409); expect(await anzahl()).toBe(0); // steuerfrei und trotzdem Steuer: derselbe Widerspruch
  await form('regel');
  // Satz aus den Einstellungen: nichts zu fragen. Fremder Satz: Nachfrage. 0 % ohne Grund: keine Rechnung, bis er dasteht
  const pos = (rate: number, rest: number) => ({ items: [{ desc: 'Teilnahme', qty: 1, unit: 11000, rate: 19 }, { desc: 'Kurtaxe', qty: 1, unit: rest, rate }] });
  const f1 = await mach({ ...pos(9, 900), ask: true }); expect(f1.data.ask).toHaveLength(1); expect(f1.data.ask[0]).toContain('Steuersatz, den es');
  const f2 = await mach({ ...pos(0, 900), ask: true }); expect(f2.status).toBe(409); expect(f2.data.error).toContain('0 %'); expect((await mach(pos(0, 900))).status).toBe(409); expect(await anzahl()).toBe(0);
  // Höher als jeder Steuersatz in Europa: Tippfehler
  expect((await mach(pos(99.9999, 900))).status).toBe(400); expect((await cfg({ taxMode: 'rate', taxRate: '99,9999' })).status).toBe(400); expect((await cfg({ taxMode: 'rate', taxRate: '30,01' })).status).toBe(400);
  await cfg({ taxMode: 'rate', taxRate: '19', zeroNote: 'Durchlaufender Posten' });
  const frage = await mach({ ...pos(0, 900), ask: true }); expect(frage.data).toMatchObject({ ask: [], sum: { gross: 11900 } }); expect(await anzahl()).toBe(0); // nichts Auffälliges, aber noch nicht angesehen: Betrag zeigen
  const ok = await mach({ ...pos(0, 900), ask: true, check: frage.data.check }); expect(ok.status, JSON.stringify(ok.data)).toBe(201); expect(ok.data.ask).toBeUndefined(); expect(await anzahl()).toBe(1);
}, 60_000);
