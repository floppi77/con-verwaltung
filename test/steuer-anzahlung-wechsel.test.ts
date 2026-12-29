import { expect, it } from 'vitest';
import { C, call, day } from './hilfen-anmeldung';
import { Y, alt, satz, start } from './hilfen-steuer';

// Anzahlungsrechnung, danach zweimal der Satz gewechselt, immer „nur für neue Zahlungen“: Am Ende steht wieder der Satz der Rechnung in den Einstellungen.
// Gefunden von der Gegenrechnung mit Zufallsfolgen: Das Geld unter der Rechnung nahm den Satz aus der Zwischenzeit an.
it('Zwei Wechsel nach einer Anzahlungsrechnung: Ihr Geld behält den Satz, der darauf steht', async () => {
  const { T, cfg, neu, tun, euer } = await start(), a = await neu('a@example.org'), b = await neu('b@example.org');
  for (const id of [a, b]) await tun(id, { paid: true, paidAmount: 5950, paidOn: alt + '-11-10' });
  const r = await call(C + 'orga/rechnungen/erstellen', { registrationId: a, recipient: { name: 'Gast', address: 'Weg 2' }, advance: true }, T); expect(r.status, JSON.stringify(r.data)).toBe(201);
  const neueSteuer = async (taxRate: string) => { const x = await cfg({ taxMode: 'rate', taxRate }); expect(x.status).toBe(409); expect((await cfg({ taxMode: 'rate', taxRate, taxFor: 'new' })).status).toBe(200); }; // gefragt wird wegen der zweiten Anmeldung ohne Rechnung
  await neueSteuer('7'); expect(satz(await euer(alt))).toEqual([[19, 10000, 1900, 11900]]);
  await new Promise(f => setTimeout(f, 1100)); await tun(a, { paid: true, paidAmount: 8090, paidOn: day(0) });
  expect(satz(await euer(alt))).toEqual([[19, 10000, 1900, 11900]]); expect(satz(await euer(Y))).toEqual([[7, 2000, 140, 2140]]);
  await neueSteuer('19');
  expect(satz(await euer(alt))).toEqual([[19, 10000, 1900, 11900]]); expect(satz(await euer(Y))).toEqual([[7, 2000, 140, 2140]]);
  // Auch nach dem Storno der Rechnung bleibt beides stehen
  expect((await call(C + 'orga/rechnungen/' + r.data.id + '/stornieren', {}, T)).status).toBeLessThan(300);
  expect(satz(await euer(alt))).toEqual([[19, 10000, 1900, 11900]]); expect(satz(await euer(Y))).toEqual([[7, 2000, 140, 2140]]);
});
