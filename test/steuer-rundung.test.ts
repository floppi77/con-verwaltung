// Netto aus Brutto, kaufmännisch gerundet: unabhängig nachgerechnet mit Brüchen aus ganzen Zahlen, auch bei genau einem halben Cent.
import { expect, it } from 'vitest';
// @ts-ignore – reines JavaScript, auch im Browser benutzt
import { netIn, taxInMargin } from '../public/steuer.js';
import { taxIn } from '../src/euer';
import { totals } from '../src/module/rechnung/tax';

it('3,04 % auf 9,66: 9,38 netto und 0,28 Steuer, überall gleich', () => {
  expect(netIn(966, 3.04)).toBe(938); expect(taxIn(966, 3.04)).toBe(28); expect(taxInMargin(966, 3.04)).toBe(28); expect(netIn(-966, 3.04)).toBe(-938);
  expect([netIn(500, 0), netIn(500, null), taxInMargin(500, 0), netIn(0, 19)]).toEqual([500, 500, 0, 0]);
  const g = totals([{ desc: 'Test', qty: 1, unit: 966, total: 966, rate: 3.04 }] as any)[0]; expect([g.net, g.tax, g.gross]).toEqual([938, 28, 966]);
});
it('alle halben Cent bei Sätzen bis 30 % mit bis zu vier Nachkommastellen', () => {
  let halbe = 0, anders = 0;
  for (let r = 1; r <= 300000; r += r < 3000 ? 1 : 97) { // Satz in Zehntausendsteln Prozent
    const nenner = 1000000 + r, satz = r / 10000;
    for (const brutto of [1, 966, 11900, 34567, 99999, 1234567, 100000000]) {
      const ganz = Math.floor(brutto / nenner) * 1000000 + Math.floor((brutto % nenner) * 1000000 / nenner), rest = ((brutto % nenner) * 1000000) % nenner; // genau, bleibt unter 2^53
      expect(netIn(brutto, satz), satz + ' ' + brutto).toBe(ganz + (rest * 2 >= nenner ? 1 : 0));
    }
    // ein Betrag mit genau halbem Cent, falls es ihn gibt: brutto * 2.000.000 ist ein ungerades Vielfaches des Nenners
    let a = 2000000, b = nenner; while (b) [a, b] = [b, a % b]; const brutto = nenner / a, viel = 2000000 / a;
    if (viel % 2 === 1 && brutto < 1e8) { halbe++; expect(netIn(brutto, satz), 'halb ' + satz).toBe((viel + 1) / 2); if (Math.round(brutto * 100 / (100 + satz)) !== (viel + 1) / 2) anders++; }
  }
  expect(halbe).toBeGreaterThan(10); expect(anders).toBeGreaterThan(0); // die frühere Rechnung lag hier daneben
});
