// Getränke als fester Betrag je Nacht/Tag (drinksKind 'fixed'): ganze Cent, nie mehr als der Anteil der Verpflegung, Summe immer der Preis.
// Gegengerechnet wird mit BigInt, ohne servicesOf.
import { expect, it } from 'vitest';
import { type Bill, type Rates, byRate, ratedLines, scaled, splitIn } from '../src/module/rechnung/leistung';

/** Eigene Rechnung: Speisen, Getränke und Rest einer Nacht. */
function nacht(price: bigint, meals: { percent?: bigint; fixed?: bigint }, drinks: { percent?: bigint; fixed?: bigint }) {
  const half = (a: bigint, b: bigint) => (2n * a + b) / (2n * b), min = (a: bigint, b: bigint) => a < b ? a : b;
  const m = min(price, meals.percent !== undefined ? half(price * meals.percent, 10000n) : meals.fixed!);
  const d = drinks.fixed !== undefined ? min(m, drinks.fixed) : half(m * drinks.percent!, 10000n);
  return { food: m - d, drinks: d, main: price - m };
}
const bill = (unit: number, nights: number): Bill => { const l = [{ label: 'Übernachtung mit Verpflegung pro Nacht', qty: nights, unit, sum: unit * nights }]; return { stay: 'night', nights, type: '', fed: true, lines: l, base: l, kept: false }; };
const rates = (amount: number, kind: 'fixed' | 'percent', drinks: number, fixed = true): Rates => ({ taxRate: 7, split: splitIn({ night: { meals: { kind, amount, rate: 7, drinks, drinksRate: 19, ...(fixed ? { drinksKind: 'fixed' } : {}) } } }) });

it('Beträge und Gegenrechnung', () => {
  let seed = 5; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  const cases: [number, number, 'fixed' | 'percent', number, number][] = [
    [5500, 2, 'fixed', 1500, 250], [5500, 1, 'fixed', 1500, 1500], [5500, 3, 'fixed', 1500, 2000], [5500, 2, 'fixed', 1500, 0],
    [3333, 7, 'percent', 3333, 777], [99, 3, 'fixed', 1000, 333], [1, 5, 'percent', 5000, 1]];
  for (let i = 0; i < 500; i++) cases.push([1 + rnd(20000), 1 + rnd(9), rnd(2) ? 'fixed' : 'percent', 1 + rnd(9000), rnd(5000)]);
  for (const [unit, nights, kind, amount, drinks] of cases) {
    const c = rates(amount, kind, drinks), b = bill(unit, nights), note = JSON.stringify([unit, nights, kind, amount, drinks]);
    const w = nacht(BigInt(unit), kind === 'percent' ? { percent: BigInt(amount) } : { fixed: BigInt(amount) }, { fixed: BigInt(drinks) });
    const lines = ratedLines(c, b), sum = byRate(c, [b]);
    expect(lines.reduce((a, l) => a + l.sum, 0), note).toBe(unit * nights);
    expect(lines.every(l => Number.isInteger(l.sum) && l.sum >= 0), note).toBe(true);
    // 7 %: Übernachtung und Speisen, 19 %: Getränke
    expect(sum.get(19) || 0, note).toBe(Number(w.drinks) * nights);
    expect(sum.get(7) || 0, note).toBe(Number(w.food + w.main) * nights);
  }
});

it('Eigener Gesamtbetrag und Rabatt verteilen sich anteilig', () => {
  const c = rates(1500, 'fixed', 250), b = bill(5500, 2), w = nacht(5500n, { fixed: 1500n }, { fixed: 250n });
  for (const amount of [1, 999, 10001, 11000, 12345]) {
    const got = scaled(c, [b], amount), of19 = got.find(x => x.rate === 19)?.gross || 0;
    expect(got.reduce((a, x) => a + x.gross, 0)).toBe(amount);
    expect(Math.abs(of19 - amount * Number(w.drinks) / 5500)).toBeLessThanOrEqual(1);
  }
  const off: Bill = { ...b, lines: [...b.lines, { label: 'Rabatt', qty: 1, unit: -1001, sum: -1001, tariff: true }] };
  const sum = byRate(c, [off]);
  expect([...sum.values()].reduce((a, n) => a + n, 0)).toBe(9999);
  expect(Math.abs(sum.get(19)! - 9999 * Number(w.drinks) / 5500)).toBeLessThanOrEqual(1);
});

it('Ohne drinksKind bleibt es Prozent, Eingaben werden geprüft', () => {
  const c = rates(1500, 'fixed', 3000, false);
  expect(c.split!.night!.meals).toEqual({ kind: 'fixed', amount: 1500, rate: 7, drinks: 3000, drinksRate: 19 });
  expect(byRate(c, [bill(5500, 1)]).get(19)).toBe(450);
  expect(rates(1500, 'fixed', 20000).split!.night!.meals!.drinks).toBe(20000); // als Betrag (200 €) erlaubt, als Anteil nicht
  expect(() => rates(1500, 'fixed', 20000, false)).toThrow();
  for (const bad of [-1, 1.5, 1000001]) expect(() => rates(1500, 'fixed', bad)).toThrow();
});
