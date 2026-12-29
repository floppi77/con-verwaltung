// Preise nach Leistungen aufteilen: Übernachtung, Speisen, Getränke, Programm mit eigenen Steuersätzen – Rechnung, Anzahlung, Storno, Gewinnrechnung und Löschen.
import { expect, it } from 'vitest';
import { type TaxSplit, ratedLines, ratesIn, scaled, splitIn } from '../src/module/rechnung/leistung';
import { C, DB, call, con, day, gast } from './hilfen-anmeldung';

// Eigene Rechnung mit BigInt, unabhängig vom Code der App
const rund = (a: bigint, b: bigint) => (2n * a + b) / (2n * b);
const netto = (brutto: number, satz: number) => Number(rund(BigInt(brutto) * 100n, 100n + BigInt(satz)));
const SPLIT = { night: { meals: { kind: 'fixed', amount: 1500, rate: '7', drinks: 3000, drinksRate: '19' }, program: { kind: 'fixed', amount: 501, rate: '19' } },
  day: { meals: { kind: 'percent', amount: 5000, rate: '7', drinks: 3000, drinksRate: '19' } } };
const CFG = { variant: 'de', taxMode: 'rate', taxRate: '19', dayRate: '', nightRate: '7', dueDays: 14, auto: 'off' };
const rec = { recipient: { name: 'Anna Test', address: 'Weg 2\n12345 Ort' } };

it('Rechnung, Anzahlung, Storno, Gewinnrechnung und Löschen rechnen gleich', async () => {
  const token = await con({ overnight: true, nightPlaces: 20, meals: { offered: true, overnight: 'optional', dayGuests: 'optional' }, prices: { dayGuest: 2000, dayGuestMeals: 3000, night: 4000, nightMeals: 5500 }, payPaypal: true, paypalTo: 'V', wayDiscounts: { transfer: { kind: 'fixed', amount: 1000 } } }), T = { token };
  await call(C + 'orga/module', { modules: { rechnung: true } }, T); await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-' }, T);
  const cfg = await call(C + 'orga/rechnungen/einstellungen', { ...CFG, split: SPLIT }, T); expect(cfg.status, JSON.stringify(cfg.data)).toBe(200); expect(cfg.data.cfg.split.night.meals).toEqual({ kind: 'fixed', amount: 1500, rate: 7, drinks: 3000, drinksRate: 19 });
  expect((await call(C + 'orga/rechnungen', undefined, T)).data.prices).toEqual({ night: [{ label: 'Übernachtung pro Nacht', cents: 4000, fed: false }, { label: 'Übernachtung mit Verpflegung pro Nacht', cents: 5500, fed: true }],
    day: [{ label: 'Tagesgast pro Tag', cents: 2000, fed: false }, { label: 'Tagesgast mit Verpflegung pro Tag', cents: 3000, fed: true }], types: [] });
  const f = (await call(C + 'anmeldung')).data, nights = f.nights.slice(0, 2).map((n: any) => n.day ?? n);
  const r = await call(C + 'anmeldung', { email: 'anna@example.org', inviteOk: false, payWay: 'transfer', persons: [{ ...gast('Anna'), stay: 'night', days: nights, gender: 'w', meals: true }, { ...gast('Ben'), meals: true }, gast('Cleo')] }); expect(r.status, JSON.stringify(r.data)).toBe(201);
  const reg = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0], n = nights.length; expect(n).toBe(2); expect(reg.amount).toBe(11000 + 3000 + 2000 - 1000);
  // Rabatt 10,00 € nach Preis: Anna 6,88 (11000/16000), Ben 1,87, Cleo 1,25. Je Person anteilig auf Zimmer 34,99·2, Speisen 10,50·2, Getränke 4,50·2, Programm 5,01·2
  const id = reg.id, make = (b = {}) => call(C + 'orga/rechnungen/erstellen', { registrationId: id, ...rec, ...b }, T);
  const last = async () => JSON.parse((await DB().prepare('SELECT data FROM invoices ORDER BY seq DESC').first()).data), groups = (s: any) => Object.fromEntries(s.groups.map((g: any) => [g.rate, [g.gross, g.net, g.tax]]));
  const teile = (rabatt: number, w: [number, number][]) => { const all = w.reduce((a, x) => a + x[0], 0), m: Record<number, number> = {}; let run = 0, done = 0; for (const [c, satz] of w) { run += c; const off = Number(rund(BigInt(run) * BigInt(rabatt), BigInt(all))) - done; done += off; m[satz] = (m[satz] || 0) + c - off; } return m; };
  const soll: Record<number, number> = { 7: 0, 19: 0 };
  for (const m of [teile(688, [[6998, 7], [2100, 7], [900, 19], [1002, 19]]), teile(187, [[1500, 19], [1050, 7], [450, 19]]), teile(125, [[2000, 19]])]) for (const [k, v] of Object.entries(m)) soll[+k] += v;
  expect(soll[7] + soll[19]).toBe(15000);
  await call(C + 'orga/anmeldung/reg/' + id, { status: 'confirmed' }, T);
  const euer = async () => (await call('admin/euer?von=' + day(-1) + '&bis=' + day(1), undefined, T)).data;
  // Teilzahlung: Gewinnrechnung vor und nach der Anzahlungsrechnung gleich
  await call(C + 'orga/anmeldung/reg/' + id, { paid: true, paidAmount: 5001 }, T); const e1 = await euer();
  expect((await make({ advance: true })).status).toBeLessThan(300); const adv = await last(); expect(adv.gross).toBe(5001); expect(e1.vatIn).toBe(adv.tax); expect((await euer()).vatIn).toBe(adv.tax);
  await call(C + 'orga/anmeldung/reg/' + id, { paid: true, paidAmount: 15000 }, T); const e2 = await euer();
  const fin = await make(); expect(fin.status, JSON.stringify(fin.data)).toBeLessThan(300); const end = await last(), g1 = groups(adv), g2 = groups(end);
  const ganz = Object.fromEntries([7, 19].map(k => [k, [soll[k], netto(soll[k], k), soll[k] - netto(soll[k], k)]]));
  for (const k of [7, 19]) expect(g1[k].map((x: number, i: number) => x + g2[k][i])).toEqual(ganz[k]);
  expect(e2.vatIn).toBe(ganz[7][2] + ganz[19][2]); expect((await euer()).vatIn).toBe(e2.vatIn);
  // Schlussrechnung und Anzahlung stornieren, dann eine gewöhnliche Rechnung
  const nos = (await call(C + 'orga/rechnungen', undefined, T)).data.invoices.filter((x: any) => x.kind === 'invoice'); for (const x of nos) expect((await call(C + 'orga/rechnungen/' + x.id + '/stornieren', {}, T)).status).toBeLessThan(300);
  expect((await make()).status).toBeLessThan(300); const s = await last(); expect(groups(s)).toEqual(ganz); expect([s.gross, s.net + s.tax, s.lines.reduce((a: number, l: any) => a + l.total, 0)]).toEqual([15000, 15000, 15000]);
  for (const l of s.lines) expect([l.qty * l.unit, l.net + l.tax]).toEqual([l.total, l.total]);
  expect(s.lines.filter((l: any) => l.desc.startsWith('Anna')).map((l: any) => [l.desc.split(' – ')[1], l.total > 0 ? l.total : 0, l.rate])).toEqual([['Übernachtung pro Nacht', 6998, 7], ['Speisen pro Nacht', 2100, 7], ['Getränke pro Nacht', 900, 19], ['Programm pro Nacht', 1002, 19], ['Rabatt: Überweisung', 0, 7], ['Rabatt: Überweisung', 0, 19]]);
  // von Hand anderer Betrag: gleiches Verhältnis, Rechnung und Gewinnrechnung gleich
  expect((await call(C + 'orga/rechnungen/' + (await call(C + 'orga/rechnungen', undefined, T)).data.invoices[0].id + '/stornieren', {}, T)).status).toBeLessThan(300);
  expect((await call(C + 'orga/anmeldung/reg/' + id, { amountOverride: 9999 }, T)).status).toBe(200); await call(C + 'orga/anmeldung/reg/' + id, { paid: true, paidAmount: 9999 }, T);
  const e3 = await euer(); expect((await make()).status).toBeLessThan(300); const o = await last(), a7 = groups(o)[7][0]; expect(o.gross).toBe(9999); expect(Math.abs(a7 - 9999 * soll[7] / 15000)).toBeLessThan(1); expect(e3.vatIn).toBe(o.tax); expect(e3.open).toBe(0);
  // ohne Rechnung löschen: Aufteilung bleibt
  expect((await call(C + 'orga/rechnungen/' + (await call(C + 'orga/rechnungen', undefined, T)).data.invoices[0].id + '/stornieren', {}, T)).status).toBeLessThan(300);
  const weg = await call('cons/delete', { slug: 'qa-con', confirm: 'qa-con' }, T); expect(weg.status, JSON.stringify(weg.data)).toBe(200);
  const e4 = await euer(); expect([e4.vatIn, e4.surplus, e4.open]).toEqual([e3.vatIn, e3.surplus, 0]);
}, 60_000);

it('Ohne Umsatzsteuer ruht die Aufteilung, falsche Eingaben werden abgelehnt', async () => {
  expect(splitIn({ night: { meals: { kind: 'fixed', amount: 0 } } })).toBeUndefined(); expect(splitIn(null)).toBeUndefined();
  for (const bad of [{ meals: { kind: 'fixed', amount: 100 } }, { meals: { kind: 'fixed', amount: 'x', rate: 7 } }, { meals: { kind: 'fixed', amount: -1, rate: 7 } }, { meals: { kind: 'percent', amount: 10001, rate: 7 } }, { meals: { kind: 'fixed', amount: 100, rate: 7, drinks: 3000 } },
    { meals: { kind: 'fixed', amount: 100, rate: 7, drinks: 10001, drinksRate: 19 } }, { meals: { kind: 'percent', amount: 6000, rate: 7 }, program: { kind: 'percent', amount: 4001, rate: 7 } }, { other: { kind: 'fixed', amount: 100, rate: 7 } }]) expect(() => splitIn({ night: bad }), JSON.stringify(bad)).toThrow();
});

it('Zufallsfälle: Summe stimmt, Anteile wie in der Gegenrechnung', () => {
  let seed = 5; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; }, saetze = [0, 7, 10, 19, 20];
  for (let i = 0; i < 20000; i++) {
    const preis = 1 + rnd(20000), tage = 1 + rnd(9), fed = rnd(3) > 0, satz = () => saetze[rnd(5)], teil = (max: number) => rnd(2) ? { kind: 'fixed' as const, amount: 1 + rnd(6000), rate: satz() } : { kind: 'percent' as const, amount: 1 + rnd(max), rate: satz() };
    const night = { ...(rnd(4) ? { meals: { ...teil(5000), drinks: rnd(10001), drinksRate: satz() } } : {}), ...(rnd(2) ? { program: teil(3000) } : {}), ...(rnd(3) ? {} : { other: { ...teil(1200), name: 'Shuttle' } }), ...(rnd(3) ? {} : { more: Array.from({ length: 1 + rnd(4) }, (_, n) => ({ ...teil(900), name: 'L' + n })) }) }, main = satz(), split: TaxSplit = { night };
    const ganz = preis * tage, tarif = rnd(2) ? rnd(ganz + 1) : 0, rabatt = rnd(2) ? rnd(Math.floor((ganz - tarif) / 2) + 1) : 0;
    const line = (sum: number, label = 'x pro Nacht', qty = 1) => ({ label, qty, unit: sum / qty, sum }), lines = [line(ganz, 'x pro Nacht', tage), ...(tarif ? [line(-tarif, 'Tarif')] : []), ...(rabatt ? [line(-rabatt, 'Rabatt: X')] : [])];
    const rates = { taxRate: 19, nightRate: main, split }, bill = { stay: 'night' as const, nights: tage, type: '', fed, lines, base: [line(ganz, 'x pro Nacht', tage)], kept: false }, out = ratedLines(rates, bill);
    // Gegenrechnung
    let rest = preis; const w: [number, number][] = [], nimm = (x: any) => { if (!x) return 0; const c = Math.min(rest, x.kind === 'fixed' ? x.amount : Number(rund(BigInt(preis) * BigInt(x.amount), 10000n))); rest -= c; return c; };
    if (fed && night.meals) { const m = nimm(night.meals), d = Number(rund(BigInt(m) * BigInt(night.meals.drinks!), 10000n)); w.push([m - d, night.meals.rate], [d, night.meals.drinksRate!]); }
    w.push([nimm(night.program), night.program?.rate ?? 0], [nimm((night as any).other), (night as any).other?.rate ?? 0]); for (const x of (night as any).more || []) w.push([nimm(x), x.rate]); w.unshift([rest, main]);
    let left = w.map(([c, r]) => [c * tage, r]);
    for (const off of [tarif, rabatt]) if (off) { const all = left.reduce((a, x) => a + x[0], 0); let run = 0, done = 0; left = left.map(([c, r]) => { run += c; const z = Number(rund(BigInt(run) * BigInt(off), BigInt(all))); const y = c - (z - done); done = z; return [y, r]; }); }
    const soll: Record<number, number> = {}, ist: Record<string, number> = {}; for (const [c, r] of left) if (c) soll[r] = (soll[r] || 0) + c; for (const l of out) ist[l.rate] = (ist[l.rate] || 0) + l.sum; for (const k in ist) if (!ist[k]) delete ist[k];
    const info = JSON.stringify({ i, preis, tage, night, tarif, rabatt });
    expect(ist, info).toEqual(soll); expect(out.reduce((a, l) => a + l.sum, 0), info).toBe(ganz - tarif - rabatt); for (const l of out) expect(l.qty * l.unit === l.sum && Number.isInteger(l.unit)).toBe(true); for (const c of left) expect(c[0], info).toBeGreaterThanOrEqual(0);
    // nur noch der feste Betrag da (sensible Daten gelöscht): höchstens Rundungs-Cent Unterschied, bei einer Ermäßigung keiner
    if (ganz - tarif - rabatt > 0) { const k = ratedLines(rates, { ...bill, kept: true, lines: [line(ganz - tarif - rabatt, 'Beitrag laut Anmeldung')] }), m: Record<string, number> = {}; for (const l of k) m[l.rate] = (m[l.rate] || 0) + l.sum;
      expect(k.reduce((a, l) => a + l.sum, 0)).toBe(ganz - tarif - rabatt); for (const x of new Set([...Object.keys(soll), ...Object.keys(m)])) expect(Math.abs((m[+x] || 0) - (soll[+x] || 0)), info).toBeLessThanOrEqual(tarif && rabatt ? 5 : 0); }
    const t = 1 + rnd(50000), sc = scaled(rates, [bill], t); if (ganz > tarif + rabatt) expect(sc.reduce((a, x) => a + x.gross, 0)).toBe(t); for (const x of sc) expect(x.gross).toBeGreaterThan(0);
  }
}, 60_000);

it('Mehrere weitere Leistungen: prüfen, ordnen, einzeln auf der Rechnung', () => {
  const x = (name: string, amount: number, rate: unknown = 19, kind = 'fixed') => ({ kind, amount, rate, name });
  // Die erste steht in „other“, der Rest der Reihe nach in „more“; leere fallen weg, eine einzelne bleibt wie früher gespeichert
  expect(splitIn({ night: { other: x('Shuttle', 300) } })).toEqual({ night: { other: { kind: 'fixed', amount: 300, rate: 19, name: 'Shuttle' } } });
  expect(splitIn({ night: { other: x('', 0), more: [x('Shuttle', 300), x('', 0), x('Kurtaxe', 200, 0)] } })).toEqual({ night: { other: { kind: 'fixed', amount: 300, rate: 19, name: 'Shuttle' }, more: [{ kind: 'fixed', amount: 200, rate: 0, name: 'Kurtaxe' }] } });
  for (const bad of [{ other: x('A', 1), more: [x('', 5)] }, { other: x('A', 1), more: [x('B', 5, '')] }, { other: x('A', 6000, 7, 'percent'), more: [x('B', 4001, 7, 'percent')] }, { other: x('A', 1), more: ['B', 'C', 'D', 'E', 'F'].map(n => x(n, 1)) }, { more: Array(30).fill(null) }]) expect(() => splitIn({ night: bad }), JSON.stringify(bad)).toThrow();
  expect(splitIn({ day: { more: 'x' } })).toBeUndefined();
  const split = splitIn({ night: { meals: { kind: 'fixed', amount: 1500, rate: 7 }, other: x('Shuttle', 300), more: [x('Kurtaxe', 250, 0), x('Bettwäsche', 1000, 19, 'percent')] } })!, z = [{ label: 'Übernachtung inkl. Verpflegung pro Nacht', qty: 3, unit: 5500, sum: 16500 }];
  // Von Hand: 55,00 − 15,00 − 3,00 − 2,50 − 5,50 = 29,00
  expect(ratedLines({ taxRate: 19, nightRate: 7, split }, { stay: 'night', nights: 3, type: '', fed: true, lines: z, base: z, kept: false }).map(l => [l.label, l.qty, l.unit, l.sum, l.rate])).toEqual([
    ['Übernachtung pro Nacht', 3, 2900, 8700, 7], ['Verpflegung pro Nacht', 3, 1500, 4500, 7], ['Shuttle pro Nacht', 3, 300, 900, 19], ['Kurtaxe pro Nacht', 3, 250, 750, 0], ['Bettwäsche pro Nacht', 3, 550, 1650, 19]]);
  expect(ratesIn({ taxRate: 19, nightRate: 7, split }).sort()).toEqual([0, 19, 7]);
});
