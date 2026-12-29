// Ändert sich die Steuer einer Con, entscheidet der Admin, ob sie auch für schon gebuchte Zahlungen ohne Rechnung gilt.
import { expect, it } from 'vitest';
import { C, DB, call } from './hilfen-anmeldung';
import { Y, alt, satz, start } from './hilfen-steuer';

it('Neue Steuer: bisherige Zahlungen behalten ihre, neue rechnen neu; „alle“ hebt das wieder auf', async () => {
  const { T, cfg, neu, tun, euer } = await start(), a = await neu('a@example.org'), b = await neu('b@example.org');
  // A zahlt im Vorjahr die Hälfte, B noch nichts
  expect((await tun(a, { paid: true, paidAmount: 5950, paidOn: alt + '-11-03' })).status).toBe(200);
  expect(satz(await euer(alt))).toEqual([[19, 5000, 950, 5950]]); expect((await euer(alt)).unbilled).toEqual({ count: 1, sum: 5950, final: 0 });
  // Ohne Angabe wird nichts gespeichert, die Rückfrage nennt Zahl und Summe
  const frage = await cfg({ taxMode: 'rate', taxRate: '7' }); expect(frage.status).toBe(409); expect(frage.data.taxFor).toEqual({ count: 1, sum: 5950, years: [[String(alt), 389 - 950]] });
  expect(satz(await euer(alt))).toEqual([[19, 5000, 950, 5950]]);
  // Andere Einstellungen ändern: keine Rückfrage
  expect((await cfg({ taxMode: 'rate', taxRate: '19', dueDays: 30 })).status).toBe(200);
  expect((await cfg({ taxMode: 'rate', taxRate: '7', taxFor: 'new' })).status).toBe(200);
  expect(satz(await euer(alt))).toEqual([[19, 5000, 950, 5950]]); expect((await call(C + 'orga/rechnungen', undefined, T)).data.taxKept).toBe(1);
  // Der Rest von A und die Zahlung von B kommen danach: 7 %
  expect((await tun(a, { paid: true, paidAmount: 11900 })).status).toBe(200); expect((await tun(b, { paid: true })).status).toBe(200);
  const rest = 5950 - Math.round(5950 / 1.07), ganz = 11900 - Math.round(11900 / 1.07);
  const jetzt = satz(await euer(Y)); expect(jetzt.map((x: any) => x[0])).toEqual([7]); expect(jetzt[0][3]).toBe(17850); expect(Math.abs(jetzt[0][2] - rest - ganz)).toBeLessThanOrEqual(1);
  // Volle Rückzahlung an A: jede Rate geht mit ihrem eigenen Satz zurück
  await tun(a, { status: 'cancelled', notify: false }); expect((await tun(a, { refunded: true })).status).toBe(200);
  const nach = await euer(Y); expect(nach.income.find((x: any) => x.rate === 19)).toMatchObject({ gross: -5950, tax: -950 }); expect(nach.income.find((x: any) => x.rate === 7)).toMatchObject({ gross: 11900, tax: ganz });
  // Wieder zugesagt: der abgeschlossene Teil behält die 19 %
  await tun(a, { status: 'confirmed', notify: false }); expect(satz(await euer(alt))).toEqual([[19, 5000, 950, 5950]]);
  // Zweite Änderung, diesmal für alle
  const f2 = await cfg({ taxMode: 'none', basis: 'other', taxNote: 'Test' }); expect(f2.status).toBe(409);
  expect((await cfg({ taxMode: 'none', basis: 'other', taxNote: 'Test', taxFor: 'all' })).status).toBe(200);
  expect(satz(await euer(alt))).toEqual([[null, 5950, 0, 5950]]); expect((await euer(Y)).vatIn).toBe(0); expect((await DB().prepare('SELECT COUNT(*) AS n FROM payment_tax_fixed').first()).n).toBe(0);
  expect((await euer(alt)).unbilled).toEqual({ count: 0, sum: 0, final: 0 });
}, 60_000);
