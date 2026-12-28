// Margenbesteuerung für Reiseleistungen (§ 25 UStG): amtliche Beispiele, unabhängige Gegenrechnung und Zufallsfälle.
import { expect, it } from 'vitest';
import { taxIn } from '../src/euer';
import { marginOf } from '../src/marge';
import { type Bill, type MarginCfg, type Rates, TRAVEL, costsOf, coverOf, marginIn, spread, travelOf } from '../src/module/rechnung/leistung';

// Eigene Rechnung mit BigInt, unabhängig vom Code der App
const rund = (a: bigint, b: bigint) => (2n * a + b) / (2n * b);
const steuer = (brutto: number, satz: number) => brutto - Number(rund(BigInt(brutto) * 100n, 100n + BigInt(satz)));
const nacht = (preis: number, naechte = 1, o: Partial<Bill> = {}): Bill => { const l = [{ label: 'x pro Nacht', qty: naechte, unit: preis, sum: preis * naechte }]; return { stay: 'night', nights: naechte, type: '', fed: false, lines: l, base: l, kept: false, ...o }; };
const rates = (margin: Partial<MarginCfg>, o: Partial<Rates> = {}): Rates => ({ taxRate: 19, ...o, margin: { rate: 19, stay: 0, meals: 0, ...margin } });
const einzeln = (c: Rates, b: Bill, amount: number) => { const x = travelOf(c, [b], amount), marge = (x.byRate.get(TRAVEL) || 0) - coverOf(x.trips); return { marge, steuer: taxIn(marge, `marge:${c.margin!.rate}`) }; };

it('Beispiele aus dem Umsatzsteuer-Anwendungserlass (Abschnitt 25) und der Fachpresse', () => {
  // Preis 440 €, Reisevorleistungen 380 € → Marge 60 €, Umsatzsteuer 9,58 €, Bemessungsgrundlage 50,42 €
  expect(einzeln(rates({ stay: 38000 }), nacht(44000), 44000)).toEqual({ marge: 6000, steuer: 958 });
  // Preis 600 €, davon 20 % eigene Leistung (120 €), Vorleistungen 400 € → Marge 80 €, Umsatzsteuer 12,77 €
  const c = rates({ stay: 40000, own: { program: { kind: 'percent', amount: 2000, rate: 19 } } }), b = nacht(60000), x = travelOf(c, [b], 60000);
  expect(x.byRate.get(19)).toBe(12000); expect(taxIn(12000, 19)).toBe(1916); expect(einzeln(c, b, 60000)).toEqual({ marge: 8000, steuer: 1277 });
  // eigene Leistung als fester Betrag 123,81 € → Marge 76,19 €, Umsatzsteuer 12,16 €
  expect(einzeln(rates({ stay: 40000, own: { program: { kind: 'fixed', amount: 12381, rate: 19 } } }), b, 60000)).toEqual({ marge: 7619, steuer: 1216 });
  expect(taxIn(900000, 'marge:19')).toBe(143697);
  // Österreich 20 %, Unterkunft außerhalb der EU 0 %
  expect(taxIn(6000, 'marge:20')).toBe(1000); expect(taxIn(6000, 'marge:0')).toBe(0); expect(taxIn(6000, 'reise')).toBe(0);
});

it('Verluste mindern nie die Marge anderer, Tagesgäste und Kosten je Zimmerart', () => {
  const c = rates({ stay: 4000, meals: 1000, types: { suite: 9000, zelt: 0 } }, { dayRate: 7 });
  expect([costsOf(c.margin!, nacht(1, 3)), costsOf(c.margin!, nacht(1, 3, { fed: true })), costsOf(c.margin!, nacht(1, 2, { type: 'suite' })), costsOf(c.margin!, nacht(1, 2, { type: 'zelt', fed: true }))]).toEqual([12000, 15000, 18000, 2000]);
  const list = [nacht(5500, 2), nacht(5500, 2, { type: 'suite' }), { ...nacht(2000, 2), stay: 'day' as const }], x = travelOf(c, list, 26000);
  expect(x.byRate.get(TRAVEL)).toBe(22000); expect(x.byRate.get(7)).toBe(4000); expect(x.trips).toEqual([{ price: 11000, cost: 8000 }, { price: 11000, cost: 18000 }]); expect(coverOf(x.trips)).toBe(19000);
  // Rabatt und fester Betrag: im selben Verhältnis; umsonst: Kosten bleiben, keine Marge
  expect(travelOf(c, list, 13000).trips).toEqual([{ price: 5500, cost: 8000 }, { price: 5500, cost: 18000 }]);
  const free = travelOf(c, [nacht(5500, 2, { lines: [] })], 0); expect(free.trips).toEqual([{ price: 0, cost: 8000 }]); expect(free.byRate.size).toBe(0);
  expect(travelOf(c, [nacht(5500, 2, { lines: [] })], 5000).byRate.get(TRAVEL)).toBe(5000); expect(spread([{ price: 0, cost: 0 }], 77)).toEqual([{ price: 77, cost: 0 }]);
});

it('Abrechnung: geplant und mit tatsächlichen Kosten, einbehaltene Beträge getrennt', () => {
  const r = marginOf(19, [{ ref: 'Q-1', status: 'confirmed', amount: 11000, paid: 5000, trips: [{ price: 11000, cost: 8000 }] }, { ref: 'Q-2', status: 'confirmed', amount: 0, paid: 0, trips: [{ price: 0, cost: 8000 }] },
    { ref: 'Q-3', status: 'cancelled', amount: 9000, paid: 1500, trips: [{ price: 9000, cost: 8000 }] }, { ref: 'Q-4', status: 'confirmed', amount: 2000, paid: 2000, trips: [] }], 12001);
  expect(r).toMatchObject({ regs: 2, guests: 2, noCost: 0, loss: 1, open: 6000, kept: 1500, keptCount: 1, plan: { price: 11000, cost: 16000, margin: 3000, base: 2521, tax: 479 } });
  expect(r.real!.cost).toBe(12001); expect(Math.abs(r.real!.margin - 5000)).toBeLessThanOrEqual(1); expect(marginOf(19, [], 500).real).toBeNull();
});

it('Eingaben prüfen', () => {
  expect(marginIn({ rate: '19', stay: 4000, types: { a: 100, b: '' }, own: {} })).toEqual({ rate: 19, stay: 4000, meals: 0, types: { a: 100 } });
  expect(marginIn({ rate: 0, stay: '', meals: null })).toEqual({ rate: 0, stay: 0, meals: 0 });
  for (const bad of [null, {}, { rate: 'x' }, { rate: 19, stay: -1 }, { rate: 19, stay: 1.5 }, { rate: 19, meals: '5' }, { rate: 19, types: { a: 1000001 } }, { rate: 19, own: { program: { kind: 'fixed', amount: 100 } } }]) expect(() => marginIn(bad), JSON.stringify(bad)).toThrow();
});

it('Zufallsfälle: nichts geht verloren, Marge je Person nie negativ', () => {
  let seed = 11; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; }, saetze = [0, 7, 10, 19, 20];
  for (let i = 0; i < 20000; i++) {
    const satz = saetze[rnd(5)], eigen = rnd(3) ? null : 1 + rnd(3000), eigenSatz = saetze[rnd(5)], kosten = rnd(8000), essen = rnd(3000);
    const c = rates({ rate: satz, stay: kosten, meals: essen, ...(eigen ? { own: { program: { kind: 'fixed' as const, amount: eigen, rate: eigenSatz } } } : {}) }, { dayRate: 7 });
    const list = Array.from({ length: 1 + rnd(5) }, () => { const n = 1 + rnd(6), fed = rnd(2) > 0; return { ...nacht(1 + rnd(12000), n, { fed }), stay: rnd(4) ? 'night' as const : 'day' as const }; });
    const summe = list.reduce((a, b) => a + b.lines[0].sum, 0), exakt = rnd(2) > 0, betrag = exakt ? summe : rnd(summe * 2), x = travelOf(c, list, betrag), info = JSON.stringify({ i, c, list, betrag });
    const reise = x.byRate.get(TRAVEL) || 0, gedeckt = coverOf(x.trips), gaeste = list.filter(b => b.stay === 'night');
    expect([...x.byRate.values()].reduce((a, n) => a + n, 0), info).toBe(betrag); expect(x.trips.reduce((a, t) => a + t.price, 0), info).toBe(reise); expect(x.trips.length).toBe(gaeste.length);
    expect(gedeckt, info).toBeGreaterThanOrEqual(0); expect(gedeckt, info).toBeLessThanOrEqual(reise);
    expect(x.trips.map(t => t.cost), info).toEqual(gaeste.map(b => b.nights * (kosten + (b.fed ? essen : 0))));
    if (exakt) { // ohne Verteilung: je Person von Hand
      const soll = gaeste.map(b => (b.lines[0].unit - Math.min(b.lines[0].unit, eigen || 0)) * b.nights); expect(x.trips.map(t => t.price), info).toEqual(soll);
      const marge = soll.reduce((a, p, k) => a + Math.max(0, p - x.trips[k].cost), 0); expect(reise - gedeckt, info).toBe(marge); expect(taxIn(marge, `marge:${satz}`), info).toBe(steuer(marge, satz));
    }
  }
}, 60_000);
