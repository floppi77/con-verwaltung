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
  await form('regel');
  // Satz aus den Einstellungen: nichts zu fragen. Fremder Satz und 0 % ohne Grund: Nachfrage, noch keine Rechnung
  const pos = (rate: number, rest: number) => ({ items: [{ desc: 'Teilnahme', qty: 1, unit: 11000, rate: 19 }, { desc: 'Kurtaxe', qty: 1, unit: rest, rate }] });
  const f1 = await mach({ ...pos(9, 900), ask: true }); expect(f1.data.ask).toHaveLength(1); expect(f1.data.ask[0]).toContain('Steuersatz, den es');
  const f2 = await mach({ ...pos(0, 900), ask: true }); expect(f2.data.ask).toHaveLength(1); expect(f2.data.ask[0]).toContain('0 %'); expect(await anzahl()).toBe(0);
  await cfg({ taxMode: 'rate', taxRate: '19', zeroNote: 'Durchlaufender Posten' });
  const ok = await mach({ ...pos(0, 900), ask: true }); expect(ok.status, JSON.stringify(ok.data)).toBe(201); expect(ok.data.ask).toBeUndefined(); expect(await anzahl()).toBe(1);
}, 60_000);
