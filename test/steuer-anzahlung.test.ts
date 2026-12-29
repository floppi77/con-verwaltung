// Neue Steuer der Con: Bei Rechnungen und Anzahlungsrechnungen gilt weiter, was auf dem Beleg steht.
import { expect, it } from 'vitest';
import { C, call } from './hilfen-anmeldung';
import { Y, satz, start } from './hilfen-steuer';

it('Zwei Sätze, Rechnung und Anzahlungsrechnung: es gilt, was auf dem Beleg steht', async () => {
  const { T, cfg, neu, tun, euer } = await start(), a = await neu('a@example.org'), b = await neu('b@example.org');
  const rechnung = async (id: string, extra = {}) => { const r = await call(C + 'orga/rechnungen/erstellen', { registrationId: id, recipient: { name: 'Anna', address: 'Weg 2' }, ...extra }, T); expect(r.status, JSON.stringify(r.data)).toBe(201); return r.data; };
  await tun(a, { paid: true }); await rechnung(a); await tun(b, { paid: true, paidAmount: 5950 }); const anz = await rechnung(b, { advance: true });
  // A hat eine vollständige Rechnung und zählt nicht. B hat nur eine Anzahlungsrechnung über 19 %.
  expect((await cfg({ taxMode: 'rate', taxRate: '7' })).status).toBe(200); // für bisherige Zahlungen ändert sich nichts, also keine Rückfrage
  expect(satz(await euer(Y))).toEqual([[19, 15000, 2850, 17850]]); expect((await call(C + 'orga/rechnungen', undefined, T)).data.taxKept).toBe(0);
  // Anzahlung storniert: An der Auswertung ändert sich nichts, bis neu abgerechnet oder ausdrücklich neu gerechnet wird
  expect((await call(C + 'orga/rechnungen/' + anz.id + '/stornieren', {}, T)).status).toBe(201);
  expect(satz(await euer(Y))).toEqual([[19, 15000, 2850, 17850]]); expect((await call(C + 'orga/rechnungen', undefined, T)).data.taxKept).toBe(1);
  const zeig = await cfg({ recalc: true, ask: true }); expect(zeig.data).toEqual({ ok: false, years: [[String(Y), 389 - 950]] }); expect(satz(await euer(Y))).toEqual([[19, 15000, 2850, 17850]]); // nur gezeigt, nichts geändert
  expect((await cfg({ recalc: true })).status).toBe(200); expect((await euer(Y)).income.map((x: any) => [x.rate, x.gross])).toEqual([[19, 11900], [7, 5950]]);
  // Alles festhalten und wieder aufheben: „recalc“ rechnet mit den heutigen Einstellungen
  expect((await cfg({ taxMode: 'rate', taxRate: '10', taxFor: 'new' })).status).toBe(200); expect((await call(C + 'orga/rechnungen', undefined, T)).data.taxKept).toBe(1); expect((await euer(Y)).income.map((x: any) => x.rate)).toEqual([19, 7]);
  expect((await cfg({ recalc: true })).status).toBe(200); expect((await call(C + 'orga/rechnungen', undefined, T)).data.taxKept).toBe(0); expect((await euer(Y)).income.map((x: any) => x.rate)).toEqual([19, 10]);
  // Rechnung storniert, obwohl es einen älteren Vermerk gibt und die Steuer inzwischen gewechselt hat: Die Auswertung bleibt, wie sie mit der Rechnung war
  expect((await cfg({ taxMode: 'rate', taxRate: '7', taxFor: 'new' })).status).toBe(200); const r2 = await rechnung(b); expect((await cfg({ taxMode: 'rate', taxRate: '19', taxFor: 'new' })).status).toBe(200);
  expect((await call(C + 'orga/rechnungen/' + r2.id + '/stornieren', {}, T)).status).toBe(201); expect((await euer(Y)).income.map((x: any) => [x.rate, x.gross])).toEqual([[19, 11900], [7, 5950]]);
}, 60_000);
