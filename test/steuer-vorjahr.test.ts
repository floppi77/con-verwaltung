// Eine Rechnung oder Anzahlungsrechnung kann die Steuer schon gebuchter Zahlungen ändern, auch im Vorjahr: Die App sagt es vorher und nennt Jahr und Betrag.
import { expect, it } from 'vitest';
import { C, DB, call } from './hilfen-anmeldung';
import { Y, alt, satz, start } from './hilfen-steuer';

it('Festgehaltene Steuer und spätere Rechnung: Nachfrage mit Jahr und Betrag, die Rechnung gilt, auch nach dem Storno', async () => {
  const { T, cfg, neu, tun, euer } = await start(), a = await neu('a@example.org'), b = await neu('b@example.org'), c = await neu('c@example.org'), d = await neu('d@example.org');
  const empf = { recipient: { name: 'Anna', address: 'Weg 2' } }, mach = (id: string, extra = {}) => call(C + 'orga/rechnungen/erstellen', { registrationId: id, ...empf, ask: true, ...extra }, T), weg = async (id: string) => expect((await call(C + 'orga/rechnungen/' + id + '/stornieren', {}, T)).status).toBe(201);
  const zahl = async (id: string, cent: number, tag: string) => { const r = await tun(id, { paid: true, paidAmount: cent, paidOn: tag }); expect(r.status, JSON.stringify(r.data)).toBe(200); };
  await zahl(a, 11900, alt + '-11-30'); await zahl(b, 4000, alt + '-11-30');
  // Jede unbekannte Antwort zählt wie keine: nichts wird gespeichert, keine Zahlung neu berechnet
  for (const taxFor of [undefined, 'neue', '', true, 1, 'ALL']) { const r = await cfg({ taxMode: 'rate', taxRate: '7', taxFor }); expect([taxFor, r.status, r.data.taxFor?.count]).toEqual([taxFor, 409, 2]); }
  expect(satz(await euer(alt))).toEqual([[19, 13361, 2539, 15900]]);
  expect((await cfg({ taxMode: 'rate', taxRate: '7', taxFor: 'new' })).status).toBe(200); expect(satz(await euer(alt))).toEqual([[19, 13361, 2539, 15900]]);
  // Prüfliste und Nachfrage nennen den Unterschied: 7,79 statt 19,00 €
  const liste = (await call(C + 'orga/rechnungen/pruefen', { items: [{ registrationId: a }, { registrationId: c }] }, T)).data.items;
  expect(liste[1].error).toBeTruthy(); // ohne Anschrift keine Rechnung
  const f = await mach(a); expect(f.data.ask, JSON.stringify(f.data)).toHaveLength(1); expect(f.data.ask[0].replace(/\u00a0/g, ' ')).toContain('(' + alt + ': −11,21 €)'); expect((await DB().prepare('SELECT COUNT(*) AS n FROM invoices').first()).n).toBe(0);
  const r = await mach(a, { ask: false }); expect(r.status).toBe(201); expect(satz(await euer(alt))).toEqual([[19, 3361, 639, 4000], [7, 11121, 779, 11900]]);
  await weg(r.data.id); expect(satz(await euer(alt))).toEqual([[19, 3361, 639, 4000], [7, 11121, 779, 11900]]);
  // Anzahlungsrechnung: auch sie gilt vor dem Festgehaltenen, denn auf ihr steht schon die neue Steuer
  const g = await mach(b, { advance: true }); expect(g.data.ask[0].replace(/\u00a0/g, ' ')).toContain('(' + alt + ': −3,77 €)');
  const v = await mach(b, { advance: true, ask: false }); expect(v.status, JSON.stringify(v.data)).toBe(201); expect(satz(await euer(alt))).toEqual([[7, 14859, 1041, 15900]]);
  expect((await call(C + 'orga/rechnungen', undefined, T)).data.taxKept).toBe(1); // nur noch A
  // Schlussrechnung dazu: ändert am Vorjahr nichts mehr, also keine Frage
  await zahl(b, 11900, Y + '-01-02'); const s = await mach(b); expect(s.status, JSON.stringify(s.data)).toBe(201); expect((await euer(alt)).income.map((x: any) => [x.rate, x.gross])).toEqual([[7, 15900]]);
  await weg(s.data.id); expect(satz(await euer(alt))).toEqual([[7, 14859, 1041, 15900]]); await weg(v.data.id); expect(satz(await euer(alt))).toEqual([[7, 14859, 1041, 15900]]);
  // Steuer aus den Einstellungen unverändert oder Zahlung im laufenden Monat: keine Frage
  await tun(c, { paid: true }); expect((await mach(c)).status).toBe(201);
  // Eigene Positionen mit anderer Verteilung auf eine Zahlung vom Vorjahr
  await zahl(d, 11900, alt + '-12-01'); const h = await mach(d, { items: [{ desc: 'Teilnahme', qty: 1, unit: 5000, rate: 7 }, { desc: 'Getränke', qty: 1, unit: 6900, rate: 7 }] }); expect(h.status, JSON.stringify(h.data)).toBe(201);
}, 90_000);
