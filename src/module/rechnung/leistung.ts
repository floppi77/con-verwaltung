/*
 * Preise nach Leistungen aufteilen: Übernachtung bzw. Teilnahme, Speisen, Getränke, Programm und bis zu fünf eigene Leistungen, jede mit eigenem Steuersatz.
 * Rechnung und Gewinnrechnung benutzen dieselbe Aufteilung. Der Gesamtbetrag ändert sich dadurch nie.
 */
import { ApiError } from '../../http';
import { line } from '../../rules';
import type { CostLine } from '../anmeldung/registration';
// @ts-ignore – reines JavaScript, auch im Browser benutzt
import { MAX_OTHERS, othersOf, servicesOf, shareOut, splitHas, splitOn } from '../../../public/steuer.js';
import { optionalRate } from './tax';

export interface Share { kind: 'fixed' | 'percent'; amount: number; rate: number } // Cent je Nacht/Tag bzw. Hundertstel Prozent vom Preis
// drinks: Hundertstel Prozent vom Anteil der Verpflegung, mit drinksKind 'fixed' Cent je Nacht/Tag (fehlt = Prozent)
export type Named = Share & { name: string };
export interface StaySplit { meals?: Share & { drinks?: number; drinksRate?: number; drinksKind?: 'fixed' }; program?: Share; other?: Named; more?: Named[] }
export interface TaxSplit { night?: StaySplit; day?: StaySplit }
/**
 * Margenbesteuerung (nur Übernachtungsgäste; ein Tagesgast ohne Zimmer bekommt keine Reiseleistung): Steuersatz auf die Marge, Einkaufskosten je Nacht in Cent
 * (stay, abweichend je Zimmerart in types, meals für Personen mit Verpflegung) und eigene Leistungen (own), die normal versteuert werden.
 */
export interface MarginCfg { rate: number; stay: number; types?: Record<string, number>; meals: number; own?: StaySplit }
export interface Rates { taxRate: number; nightRate?: number | null; dayRate?: number | null; split?: TaxSplit | null; margin?: MarginCfg | null }
/** Statt eines Steuersatzes: Der Betrag gehört zur Reiseleistung. */
export const TRAVEL = 'reise';
export type LineRate = number | typeof TRAVEL;
/** Eine Person auf der Rechnung. base: heutiger Preis ohne Ermäßigung; kept: nur noch der feste Betrag ist da (sensible Daten gelöscht). */
export interface Bill { stay: 'night' | 'day'; nights: number; type: string; fed: boolean; lines: CostLine[]; base: CostLine[]; kept: boolean }
export interface RatedLine { label: string; qty: number; unit: number; sum: number; rate: LineRate }

const mainRate = (c: Rates, stay: 'night' | 'day'): LineRate => c.margin && stay === 'night' ? TRAVEL : (stay === 'night' ? c.nightRate : c.dayRate) ?? c.taxRate;
const splitFor = (c: Rates, stay: 'night' | 'day') => c.margin && stay === 'night' ? c.margin.own : c.split?.[stay];
export const hasSplit = (c: Rates) => !!c.margin || splitOn(c.split) as boolean;
/** Alle Sätze, die auf einer Rechnung dieser Con vorkommen können. */
export function ratesIn(c: Rates): LineRate[] {
  const all = (['night', 'day'] as const).flatMap((k): LineRate[] => { const p = splitFor(c, k);
    return [mainRate(c, k), ...(p?.meals?.amount ? [p.meals.rate, ...(p.meals.drinks ? [p.meals.drinksRate!] : [])] : []), ...(p?.program?.amount ? [p.program.rate] : []), ...(othersOf(p) as Named[]).map(x => x.rate)]; });
  return [...new Set(all)];
}
const NAME: Record<string, string> = { food: 'Speisen', meals: 'Verpflegung', drinks: 'Getränke', program: 'Programm' };

/** Kostenzeilen einer Person mit Steuersatz; mit Aufteilung eine Zeile je Leistung, Ermäßigungen anteilig je Satz. */
export function ratedLines(c: Rates, b: Bill): RatedLine[] {
  const rate = mainRate(c, b.stay), lines = b.lines.filter(l => !l.tax), plain = () => lines.map(l => ({ label: l.label, qty: l.qty, unit: l.unit, sum: l.sum, rate }));
  const p = splitFor(c, b.stay), first = b.kept ? b.base[0] : lines[0];
  if (!splitHas(p) || !lines.length || !first || first.sum <= 0) return plain();
  const parts = servicesOf(first.unit, p, b.fed, rate) as { key: string; cents: number; rate: LineRate; name?: string }[];
  const perRate = (label: string, got: number[], sign: 1 | -1) => {
    const sums = new Map<LineRate, number>(); parts.forEach((x, i) => sums.set(x.rate, (sums.get(x.rate) || 0) + got[i]));
    return [...sums].filter(([, n]) => n).map(([r, n]) => ({ label, qty: 1, unit: sign * n, sum: sign * n, rate: r }));
  };
  if (b.kept) { // fester Betrag: Was zum heutigen Preis fehlt, war Ermäßigung – verteilt wie unten
    const full = parts.map(x => x.cents * first.qty), sum = lines.reduce((a, l) => a + l.sum, 0);
    const off = sum <= first.sum ? shareOut(first.sum - sum, full) as number[] : null;
    return perRate(lines[0].label, off ? full.map((n, i) => n - off[i]) : shareOut(sum, full) as number[], 1);
  }
  const fed = parts.some(x => x.key === 'food' || x.key === 'meals' || x.key === 'drinks'), per = / pro (Nacht|Tag)$/.exec(first.label)?.[0] || '';
  const out: RatedLine[] = parts.map(x => ({ label: x.key === 'main' ? (fed ? first.label.replace(/ (inkl\.|mit) Verpflegung(?= pro (Nacht|Tag)$)/, '') : first.label) : (x.name || NAME[x.key]) + per, qty: first.qty, unit: x.cents, sum: x.cents * first.qty, rate: x.rate }));
  let left = out.map(l => l.sum);
  for (const l of lines.slice(1)) { const sign = l.sum < 0 ? -1 : 1, got = shareOut(Math.abs(l.sum), left) as number[]; out.push(...perRate(l.label, got, sign)); left = left.map((n, i) => n + sign * got[i]); }
  return out;
}
/** Beträge je Steuersatz in der Reihenfolge der Zeilen. */
export function byRate(c: Rates, bills: Bill[]): Map<LineRate, number> {
  const m = new Map<LineRate, number>(); for (const b of bills) for (const l of ratedLines(c, b)) m.set(l.rate, (m.get(l.rate) || 0) + l.sum); return m;
}
/** Anderer Gesamtbetrag als berechnet (von Hand festgelegt, Preise inzwischen geändert): im selben Verhältnis auf die Sätze verteilen. Leer, wenn es nichts zu verteilen gibt. */
export function scaled(c: Rates, bills: Bill[], amount: number): { rate: LineRate; gross: number }[] {
  if (c.margin) return [...travelOf(c, bills, amount).byRate].map(([rate, gross]) => ({ rate, gross }));
  const m = [...byRate(c, bills)].filter(([, n]) => n > 0); if (!m.length) return [];
  const got = shareOut(amount, m.map(([, n]) => n)) as number[]; return m.map(([rate], i) => ({ rate, gross: got[i] })).filter(x => x.gross);
}
/**
 * Wie scaled, auch wenn für die Personen gerade kein Preis herauskommt (kostenlos gerechnet, aber von Hand ein Betrag festgelegt): dann zählt der normale Preis,
 * sonst der Satz der Teilnahmeart. Leer heißt: Der Satz lässt sich nicht sicher bestimmen – dann darf keine Rechnung mit geratenem Satz entstehen.
 */
export function sharesFor(c: Rates, bills: Bill[], amount: number): { rate: LineRate; gross: number }[] {
  if (amount <= 0) return [];
  if (!bills.length) { const all = ratesIn(c); return all.length === 1 ? [{ rate: all[0], gross: amount }] : []; }
  for (const list of [bills, bills.map(b => ({ ...b, lines: b.base, kept: false }))]) { const got = scaled(c, list, amount); if (got.length) return got; }
  const main = new Set(bills.map(b => mainRate(c, b.stay)));
  return main.size === 1 && !bills.some(b => splitHas(splitFor(c, b.stay))) ? [{ rate: [...main][0], gross: amount }] : [];
}

/* ---------- Margenbesteuerung ---------- */
/** Geplante Einkaufskosten einer Person. */
export const costsOf = (m: MarginCfg, b: Bill) => b.stay === 'night' ? b.nights * ((m.types?.[b.type] ?? m.stay) + (b.fed ? m.meals : 0)) : 0;
/** Übernachtungsgast: Preis der Reiseleistung und Einkaufskosten in Cent. */
export interface Trip { price: number; cost: number }
/** Anderer Preis für dieselben Personen: im selben Verhältnis verteilen (ohne Preise nach Kosten). */
export function spread(trips: Trip[], price: number): Trip[] {
  const w = trips.some(t => t.price > 0) ? trips.map(t => t.price) : trips.some(t => t.cost > 0) ? trips.map(t => t.cost) : trips.map(() => 1), got = shareOut(price, w) as number[];
  return trips.map((t, i) => ({ price: got[i], cost: t.cost }));
}
/** Durch Einkauf gedeckter Teil: je Person höchstens der Preis. Ein Verlust bei einer Person mindert so nie die Marge einer anderen. */
export const coverOf = (trips: Trip[]) => trips.reduce((a, t) => a + Math.min(t.price, t.cost), 0);
/** Betrag einer Anmeldung aufteilen: je Steuersatz, die Reiseleistung unter TRAVEL, dazu Preis und Kosten je Übernachtungsgast. */
export function travelOf(c: Rates, bills: Bill[], amount: number): { byRate: Map<LineRate, number>; trips: Trip[] } {
  const cells = bills.flatMap((b, i) => [...byRate(c, [b])].filter(([, n]) => n > 0).map(([rate, n]) => ({ i, rate, n })));
  const guests = bills.map((b, i) => ({ i, cost: costsOf(c.margin!, b), night: b.stay === 'night' })).filter(x => x.night), out = new Map<LineRate, number>();
  if (!cells.length) { // kostenlos gerechnet, aber von Hand ein Betrag festgelegt
    if (amount > 0) out.set(guests.length ? TRAVEL : mainRate(c, 'day'), amount);
    return { byRate: out, trips: spread(guests.map(g => ({ price: 0, cost: g.cost })), guests.length ? amount : 0) };
  }
  const got = shareOut(amount, cells.map(x => x.n)) as number[], price = new Map<number, number>();
  cells.forEach((x, k) => { if (!got[k]) return; out.set(x.rate, (out.get(x.rate) || 0) + got[k]); if (x.rate === TRAVEL) price.set(x.i, (price.get(x.i) || 0) + got[k]); });
  return { byRate: out, trips: guests.map(g => ({ price: price.get(g.i) || 0, cost: g.cost })) };
}
/** Einkaufskosten und eigene Leistungen aus der Verwaltung prüfen. */
export function marginIn(raw: unknown): MarginCfg {
  const o = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>, rate = optionalRate(o.rate);
  if (rate === undefined) throw new ApiError(400, 'Bitte einen Steuersatz für die Marge eintragen.');
  const cents = (v: unknown) => { const n = v == null || v === '' ? 0 : v; if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 1000000) throw new ApiError(400, 'Einkaufskosten: bitte einen Betrag wie 12,50 eintragen.'); return n; };
  const types = Object.entries((o.types && typeof o.types === 'object' && !Array.isArray(o.types) ? o.types : {}) as Record<string, unknown>).slice(0, 200)
    .filter(([k, v]) => /^[\w-]{1,64}$/.test(k) && v != null && v !== '').map(([k, v]) => [k, cents(v)] as const);
  const own = splitIn({ night: o.own })?.night;
  return { rate, stay: cents(o.stay), meals: cents(o.meals), ...(types.length ? { types: Object.fromEntries(types) } : {}), ...(own ? { own } : {}) };
}

/** Eingaben aus der Verwaltung prüfen; ohne Beträge = keine Aufteilung. */
export function splitIn(raw: unknown): TaxSplit | undefined {
  const o = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}) as Record<string, unknown>, out: TaxSplit = {};
  const need = (x: unknown) => { const r = optionalRate(x); if (r === undefined) throw new ApiError(400, 'Bitte für jede Leistung einen Steuersatz eintragen.'); return r; };
  for (const stay of ['night', 'day'] as const) {
    const src = o(o(raw)[stay]), res: StaySplit = {}; let pct = 0;
    const share = (v: unknown): Share | undefined => { const x = o(v), kind = x.kind === 'percent' ? 'percent' : 'fixed', amount = x.amount == null || x.amount === '' ? 0 : x.amount;
      if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 0 || amount > (kind === 'percent' ? 10000 : 1000000)) throw new ApiError(400, 'Aufteilung nach Leistung: bitte einen Betrag oder Anteil wie 12,50 eintragen.');
      if (!amount) return; if (kind === 'percent') pct += amount; return { kind, amount, rate: need(x.rate) }; };
    const m = share(src.meals), program = share(src.program);
    const raws = [src.other, ...(Array.isArray(src.more) ? src.more : [])]; if (raws.length > 20) throw new ApiError(400, 'Höchstens fünf weitere Leistungen je Nacht oder Tag.');
    const others = raws.flatMap((v): Named[] => { const x = share(v); if (!x) return []; const name = line(o(v).name, 40, 'den Namen der Leistung', false); if (!name) throw new ApiError(400, 'Bitte einen Namen für die weitere Leistung eintragen.'); return [{ ...x, name }]; });
    if (others.length > MAX_OTHERS) throw new ApiError(400, 'Höchstens fünf weitere Leistungen je Nacht oder Tag.');
    if (m) { const fixed = o(src.meals).drinksKind === 'fixed', d = o(src.meals).drinks ?? 0;
      if (typeof d !== 'number' || !Number.isInteger(d) || d < 0 || d > (fixed ? 1000000 : 10000)) throw new ApiError(400, fixed ? 'Getränke: bitte einen Betrag wie 2,50 eintragen.' : 'Getränke: bitte einen Anteil von 0 bis 100 % eintragen.');
      res.meals = d ? { ...m, drinks: d, drinksRate: need(o(src.meals).drinksRate), ...(fixed ? { drinksKind: 'fixed' as const } : {}) } : m; }
    if (program) res.program = program;
    if (others.length) { res.other = others[0]; if (others.length > 1) res.more = others.slice(1); }
    if (pct > 10000) throw new ApiError(400, 'Die Anteile ergeben zusammen mehr als 100 %.');
    if (Object.keys(res).length) out[stay] = res;
  }
  return Object.keys(out).length ? out : undefined;
}
