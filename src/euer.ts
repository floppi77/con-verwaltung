/*
 * Einnahmenüberschussrechnung (EÜR) und Export für die Buchhaltung: dieselben Geldbewegungen wie Gewinn & Verlust (geldfluss.ts), aber mit
 * getrennter Umsatzsteuer. Es zählt nur der Tag, an dem Geld geflossen ist (§ 11 EStG); die 10-Tage-Regel zum Jahreswechsel wendet die App nicht an.
 *
 * Steuersätze einer Zahlung: aus der gültigen Rechnung, sonst aus den Rechnungs-Einstellungen der Con. Lässt sich der Satz nicht sicher
 * bestimmen, steht der Betrag als „offen“ da – geraten wird nicht.
 * Raten: Verteilt wird immer der Stand (bisher gezahlt), eine Rate ist der Unterschied zweier Stände. So gehen keine Cent verloren, und ist
 * alles bezahlt, stimmt die Steuer auf den Cent mit der Rechnung überein. Die Verteilung ist dieselbe wie bei Anzahlungsrechnungen (rechnung.ts).
 *
 * Ändert ein Admin die Steuer der Con, können bisherige Zahlungen ohne Rechnung ihre alte Aufteilung behalten (payment_tax_fixed, taxChange).
 * Ändern sich Preisliste oder Buchung, behalten Zahlungen aus früheren Monaten ihre Aufteilung immer (taxHold); eine Anzahlungsrechnung zählt so, wie sie ausgestellt ist.
 */
import type { ConRow } from './con';
import { isDemo } from './demo/demo-basis';
import type { Env } from './env';
import { type Category, type ConInfo, type Flow, TAX_SQL, moneyFlows } from './geldfluss';
import { ApiError, json } from './http';
import { spanOf } from './guv';
import { rememberMargin } from './marge';
import { type Lang, t } from './i18n/i18n';
import { categories } from './module/ausgaben/records';
import { type PersonIn, type PersonRow, type TypeRow, pricedOf, toIn, typesOf } from './module/anmeldung/signup';
import { type MarginCfg, type Rates, type TaxSplit, TRAVEL, byRate, coverOf, hasSplit, ratesIn, sharesFor, travelOf } from './module/rechnung/leistung';
import { type RegSettings, loadRegSettings } from './module/anmeldung/registration';
import { zonedMs, zonedParts } from './tz';
import { loadForm } from './rechtsform';

/**
 * Steuersatz in Prozent, null = ohne Umsatzsteuer, 'offen' = nicht sicher zu bestimmen.
 * Margenbesteuerung: 'reise' = Teil des Reisepreises, den der Einkauf deckt (ohne Steuer), 'marge:19' = die Marge, in der 19 % stecken.
 */
export type Rate = number | null | 'offen' | typeof TRAVEL | `marge:${number}`;
export const marginRate = (r: Rate): number | null => typeof r === 'string' && r.startsWith('marge:') ? Number(r.slice(6)) : null;
export interface TaxGroup { rate: Rate; gross: number; tax?: number }
/** Festgehaltene Aufteilung: gilt für Zahlungen bis `until`. inv: nur, solange es diese Anzahlungsrechnung gibt. */
export interface TaxLayer { until: number; groups: TaxGroup[]; inv?: string }
export interface TaxPart { rate: Rate; gross: number; net: number; tax: number }
interface TaxCfg { mode: 'none' | 'rate' | 'margin'; rate?: number; night?: number | null; day?: number | null; split?: TaxSplit | null; margin?: MarginCfg | null }

/** Enthaltene Steuer, gerundet wie auf der Rechnung: Netto kaufmännisch gerundet, Steuer = Brutto − Netto. */
export const taxIn = (gross: number, rate: Rate) => { const r = typeof rate === 'number' ? rate : marginRate(rate); return r ? gross - Math.round(gross * 100 / (100 + r)) : 0; };
/** Verteilung, wenn von der ganzen Anmeldung `paid` Cent bezahlt sind. */
export function stand(groups: TaxGroup[], paid: number): TaxPart[] {
  const total = groups.reduce((a, g) => a + g.gross, 0);
  let running = 0, done = 0;
  return groups.map(g => {
    running += g.gross;
    const next = groups.length === 1 || !total ? paid : Math.round(running * paid / total), gross = next - done; done = next;
    const tax = paid === total && g.tax !== undefined ? g.tax : taxIn(gross, g.rate);
    return { rate: g.rate, gross, net: gross - tax, tax };
  });
}
/** Anteil einer Zahlung (Stand vorher → nachher; Rückzahlung: nachher kleiner, Beträge dann negativ). */
export function split(groups: TaxGroup[], before: number, after: number): TaxPart[] {
  const a = stand(groups, before), b = stand(groups, after);
  return b.map((x, i) => ({ rate: x.rate, gross: x.gross - a[i].gross, net: x.net - a[i].net, tax: x.tax - a[i].tax })).filter(x => x.gross || x.tax);
}

type PayFlow = Extract<Flow, { kind: 'pay' | 'refund' }>;
/** Rückzahlung von Stand `from` auf Stand `to`: nimmt von der letzten Zahlung an rückwärts, jede mit der Steuer, mit der sie einging. */
function giveBack(pays: { before: number; after: number; groups: TaxGroup[] }[], from: number, to: number): TaxPart[] {
  const sum = new Map<Rate, TaxPart>();
  for (const p of [...pays].reverse()) {
    const hi = Math.min(from, p.after), lo = Math.max(to, p.before); if (hi <= lo) continue;
    for (const x of split(p.groups, hi, lo)) { const s = sum.get(x.rate) || { rate: x.rate, gross: 0, net: 0, tax: 0 }; s.gross += x.gross; s.net += x.net; s.tax += x.tax; sum.set(x.rate, s); }
  }
  return [...sum.values()].filter(x => x.gross || x.tax);
}
/** Steueranteile je Geldbewegung (nur Zahlungen und Rückzahlungen, in der Reihenfolge von moneyFlows). */
function taxParts(flows: Flow[], of: Map<string, TaxGroup[]>, fixed: Map<string, TaxLayer[]>): Map<Flow, TaxPart[]> {
  const out = new Map<Flow, TaxPart[]>(), paid = new Map<string, { before: number; after: number; groups: TaxGroup[] }[]>();
  for (const f of flows) {
    if (f.kind === 'cost') continue;
    const layers = fixed.get(f.id), now = of.get(f.id)!;
    if (!layers) { out.set(f, split(now, f.before, f.after)); continue; }
    const mine = paid.get(f.id) || []; paid.set(f.id, mine);
    if (f.kind === 'refund') { out.set(f, giveBack(mine, f.before, f.after)); continue; }
    const groups = layers.find(l => f.ms <= l.until)?.groups ?? now;
    mine.push({ before: f.before, after: f.after, groups }); out.set(f, split(groups, f.before, f.after));
  }
  return out;
}

const parse = <T>(s: string | null | undefined, or: T): T => { try { return s ? JSON.parse(s) as T : or; } catch { return or; } };
const asRates = (c: TaxCfg): Rates => ({ taxRate: c.rate!, nightRate: c.night, dayRate: c.day, split: c.split, margin: c.mode === 'margin' ? c.margin : null });
/** Reiseleistung → gedeckter Teil und Marge; alles andere bleibt. */
const margeParts = (rate: number, price: number, cover: number): TaxGroup[] => [{ rate: TRAVEL as Rate, gross: cover }, { rate: `marge:${rate}` as Rate, gross: price - cover }].filter(x => x.gross);
const ratesOf = (c: TaxCfg): Rate[] => c.mode === 'none' ? [null] : ratesIn(asRates(c));
/** Einstellungen zur Steuer einer Con (aus geldfluss.ts, TAX_SQL) → Rechensätze; null ohne Margenbesteuerung. */
export const marginRates = (tax: string | null): Rates | null => { const c = parse<TaxCfg | null>(tax, null); return c?.mode === 'margin' && c.margin ? asRates(c) : null; };

/** Alle Rechnungen einer Anmeldung zusammen (Anzahlung und Schlussrechnung): Beträge und Steuer je Satz, wie sie darauf stehen. */
const mergeInvoices = (list: { groups: TaxGroup[]; margin?: { rate: number; cover: number } | null }[]): TaxGroup[] => {
  const merged = new Map<Rate, TaxGroup>();
  for (const i of list) for (const x of i.groups) {
    const mg = x.rate === null ? i.margin : null;
    for (const g of mg ? margeParts(mg.rate, x.gross, mg.cover) : [x]) { // in der Marge steckt die Steuer, auf der Rechnung steht sie nicht
      const m: TaxGroup = merged.get(g.rate) || { rate: g.rate, gross: 0, ...(mg ? {} : { tax: 0 }) }; m.gross += g.gross; if (!mg) m.tax! += g.tax || 0; merged.set(g.rate, m);
    }
  }
  return [...merged.values()];
};
/** Anmeldung mit mehreren Sätzen (Übernachtung/Tagesgast oder nach Leistung): Beträge je Satz aus den Kostenzeilen, wie auf der Rechnung. */
interface PricedReg { amount: number; amount_override: number | null; waived: number; agreed: string | null }
function ownGroups(c: Rates, s: RegSettings, types: Map<string, TypeRow>, r: PricedReg, persons: PersonIn[]): TaxGroup[] {
  const { total, bills } = pricedOf(r, s, types, persons), sums = byRate(c, bills), amount = r.amount_override ?? r.amount;
  if (c.margin) {
    const x = travelOf(c, bills, amount), price = x.byRate.get(TRAVEL) || 0;
    if (amount <= 0 || (c.margin.own && bills.some(b => b.kept && b.lines.length && !b.base.length))) return [{ rate: 'offen', gross: 0 }];
    return [...x.byRate].flatMap(([rate, gross]) => rate === TRAVEL ? margeParts(c.margin!.rate, price, coverOf(x.trips)) : [{ rate: rate as Rate, gross }]); // Reihenfolge wie auf der Rechnung
  }
  const exact = r.amount_override === null && total === r.amount && total > 0;
  if (hasSplit(c) && bills.some(b => b.kept && b.lines.length && !b.base.length)) return [{ rate: 'offen', gross: 0 }]; // Preis nicht mehr bekannt: Anteile unklar
  if (sums.size === 1) return [{ rate: [...sums.keys()][0], gross: 0 }];
  if (exact) return [...sums].map(([rate, gross]) => ({ rate, gross }));
  const share = sharesFor(c, bills, amount); // Betrag von Hand geändert oder Preise seither anders: im selben Verhältnis, wie auf der Rechnung
  return share.length ? share : [{ rate: 'offen', gross: 0 }];
}
/** Geplante Änderung einer Con: neue Preisliste (s, types, dazu die vereinbarten Preise) oder eine Anmeldung nach dem Bearbeiten (reg). So lässt sich vorher rechnen, was sie bewirkt. */
export interface Plan { s?: RegSettings; types?: TypeRow[]; agreed?: Map<string, string>; reg?: PricedReg & { id: string; persons: PersonIn[] } }
/** Verteilt ein Beleg den Betrag genauso wie diese Aufteilung? Ein Cent je Satz ist Rundung (Marge). */
function sameSplit(a: TaxGroup[], b: TaxGroup[], sum: number) {
  const x = stand(a, sum), y = stand(b, sum), of = (l: TaxPart[], r: Rate) => l.filter(p => p.rate === r).reduce((n, p) => [n[0] + p.gross, n[1] + p.tax], [0, 0]);
  return [...x, ...y].every(p => { const [g, t] = of(x, p.rate), [h, u] = of(y, p.rate); return Math.abs(g - h) <= 1 && Math.abs(t - u) <= 1; });
}
/** Für jede Anmeldung mit Zahlungen: ihre Steuersätze mit Beträgen. fixed: festgehaltene Aufteilung bisheriger Zahlungen, soweit sie gilt (stored: alles Gespeicherte); billed: Anmeldungen mit vollständiger Rechnung, für sie gilt nur diese. without: diese Rechnungsnummer weglassen (Vorschau auf ein Storno). plan: mit dieser Änderung rechnen. cache: gemeinsam für zwei Läufe hintereinander, damit nichts doppelt gelesen wird. */
async function taxGroups(env: Env, flows: Flow[], cons: ConInfo[], past: ConInfo[], { without, plan = {}, cache = new Map() }: { without?: string; plan?: Plan; cache?: Map<string, Promise<unknown>> } = {}): Promise<{ of: Map<string, TaxGroup[]>; numbers: Map<string, string[]>; fixed: Map<string, TaxLayer[]>; stored: Map<string, TaxLayer[]>; billed: Set<string>; advanceAt: Map<string, number> }> {
  const pays = flows.filter(f => f.kind !== 'cost') as PayFlow[], billed = new Set<string>(), of = new Map<string, TaxGroup[]>(), numbers = new Map<string, string[]>(), advanceAt = new Map<string, number>(), docs = new Map<string, TaxGroup[]>();
  const once = <T>(key: string, run: () => Promise<T>) => { if (!cache.has(key)) cache.set(key, run()); return cache.get(key) as Promise<T>; };
  const { results: inv } = await once('inv', () => env.DB.prepare(`SELECT COALESCE(registration_id, advance_for) AS reg, number, issued_ms, json_extract(data, '$.phase') AS phase, json_extract(data, '$.taxMode') AS mode, json_extract(data, '$.taxRate') AS rate,
      json_extract(data, '$.groups') AS groups, json_extract(data, '$.gross') AS gross, json_extract(data, '$.tax') AS tax, json_extract(data, '$.margin') AS margin FROM invoices
    WHERE kind = 'invoice' AND cancelled_by IS NULL AND COALESCE(registration_id, advance_for) IS NOT NULL ORDER BY issued_ms, seq`)
    .all<{ reg: string; number: string; issued_ms: number; phase: string | null; mode: string; rate: number; groups: string | null; gross: number; tax: number; margin: string | null }>());
  const byReg = new Map<string, typeof inv>(); for (const i of inv) if (i.number !== without) byReg.set(i.reg, [...(byReg.get(i.reg) || []), i]);
  const cfg = new Map([...past, ...cons].map(c => [c.id, parse<TaxCfg | null>(c.tax, null)])), exist = new Set(cons.map(c => c.id));
  const anyRate = [...cfg.values()].some(c => c && c.mode !== 'none') || inv.some(i => i.mode === 'rate' || i.margin);
  const kept = new Map((await once('kept', () => env.DB.prepare('SELECT id, groups FROM payment_tax').all<{ id: string; groups: string }>())).results.map(x => [x.id, parse<TaxGroup[]>(x.groups, [])]));
  const mixed = new Map<string, Set<string>>(); // Con → Anmeldungen, deren Aufteilung auf zwei Sätze berechnet werden muss
  for (const p of pays) {
    if (of.has(p.id) || mixed.get(p.con)?.has(p.id)) continue;
    const own = byReg.get(p.id) || []; if (own.length) numbers.set(p.id, own.map(i => i.number));
    const merged = mergeInvoices(own.map(i => ({ groups: parse<TaxGroup[] | null>(i.groups, null) ?? [{ rate: i.mode === 'rate' ? i.rate : null, gross: i.gross, tax: i.tax }], margin: parse<{ rate: number; cover: number } | null>(i.margin, null) })));
    if (own.some(i => i.phase !== 'advance')) { billed.add(p.id); of.set(p.id, merged); continue; }
    if (own.length) { advanceAt.set(p.id, Math.max(...own.map(i => i.issued_ms))); docs.set(p.id, merged); }
    // Keine (vollständige) Rechnung: Einstellungen der Con
    const c = cfg.get(p.con), rates = c ? ratesOf(c) : null;
    if (rates?.length === 1) of.set(p.id, [{ rate: rates[0], gross: 0 }]);
    else if (rates && p.live && exist.has(p.con)) (mixed.get(p.con) || mixed.set(p.con, new Set()).get(p.con)!).add(p.id);
    else if (kept.get(p.id)?.length) of.set(p.id, kept.get(p.id)!); // vor dem Löschen festgehalten
    else if (merged.length) of.set(p.id, merged.map(({ rate, gross }) => ({ rate, gross }))); // nur Anzahlungsrechnung da: ihr Verhältnis
    else of.set(p.id, [{ rate: rates || anyRate ? 'offen' : null, gross: 0 }]); // Con gelöscht; hat nie jemand Umsatzsteuer ausgewiesen, war es ohne
  }
  for (const [id, regs] of mixed) { // mehrere Sätze (Übernachtung/Tagesgast oder nach Leistung): aus den Kostenzeilen, wie auf der Rechnung
    const c = asRates(cfg.get(id)!), [now, types, people, amounts] = await once('con:' + id, async () => {
      const con = (await env.DB.prepare('SELECT * FROM cons WHERE id = ?').bind(id).first<ConRow>())!;
      return Promise.all([loadRegSettings(env, con), typesOf(env, con),
        env.DB.prepare('SELECT * FROM registrants WHERE con_id = ? ORDER BY registration_id, sort').bind(id).all<PersonRow & { registration_id: string }>(),
        env.DB.prepare('SELECT id, amount, amount_override, waived, agreed FROM registrations WHERE con_id = ?').bind(id).all<PricedReg & { id: string }>()]); });
    const s = plan.s || now, tmap = new Map((plan.types || types).map(t => [t.id, t])), byR = new Map<string, PersonRow[]>(); for (const p of people.results) byR.set(p.registration_id, [...(byR.get(p.registration_id) || []), p]);
    for (const r of amounts.results) if (regs.has(r.id)) of.set(r.id, plan.reg?.id === r.id ? ownGroups(c, s, tmap, plan.reg, plan.reg.persons)
      : ownGroups(c, s, tmap, plan.agreed?.has(r.id) ? { ...r, agreed: plan.agreed.get(r.id)! } : r, (byR.get(r.id) || []).map(toIn)));
  }
  // Eine Anzahlungsrechnung hat Vorrang vor allem, was vor ihr festgehalten wurde: Darauf stehen die Einstellungen von damals
  const fixed = new Map<string, TaxLayer[]>(), stored = new Map<string, TaxLayer[]>();
  for (const x of (await once('fixed', () => env.DB.prepare('SELECT id, layers FROM payment_tax_fixed').all<{ id: string; layers: string }>())).results) {
    const every = parse<TaxLayer[]>(x.layers, []), list = billed.has(x.id) ? [] : every.filter(l => l.inv ? numbers.get(x.id)?.includes(l.inv) : l.until > (advanceAt.get(x.id) ?? 0)); stored.set(x.id, every);
    if (list.length && of.has(x.id)) fixed.set(x.id, list);
  }
  // Steht auf der Anzahlungsrechnung etwas anderes, als die Einstellungen ergäben (eigene Positionen, seither geänderte Buchung oder Steuer), zählt für das Geld bis dahin der Beleg
  for (const [id, doc] of docs) {
    const sum = doc.reduce((a, g) => a + g.gross, 0), at = advanceAt.get(id)!; // verglichen wird, was für dieses Geld sonst gälte: auch ein später festgehaltener Stand
    if (sum && !sameSplit(groupsAt({ of, fixed }, id, at), doc, sum)) fixed.set(id, [{ until: at, groups: doc }, ...(fixed.get(id) || []).filter(l => !l.inv)]);
  }
  return { of, numbers, fixed, stored, billed, advanceAt };
}

/** Aufteilung, nach der das Geld bis zu diesem Zeitpunkt zählt, auch wenn danach schon einmal „nur neue“ gewählt wurde. */
const groupsAt = (x: { of: Map<string, TaxGroup[]>; fixed: Map<string, TaxLayer[]> }, id: string, at: number) => x.fixed.get(id)?.find(l => at <= l.until)?.groups ?? x.of.get(id)!;
const sumTax = (p: TaxPart[]) => p.reduce((a, x) => a + x.tax, 0);
/** Vermerke schreiben. Nur die genannten Anmeldungen: Wer gerade eine Rechnung hat, behält seinen Vermerk; solange sie gilt, zählt sie. */
const keepLayers = (env: Env, conId: string, rows: [string, TaxLayer[]][]) => rows.length ? [env.DB.prepare("INSERT INTO payment_tax_fixed (id, con_id, layers) SELECT json_extract(value, '$[0]'), ?1, json_extract(value, '$[1]') FROM json_each(?2) WHERE 1 ON CONFLICT(id) DO UPDATE SET layers = excluded.layers")
  .bind(conId, JSON.stringify(rows.map(([id, l]) => [id, JSON.stringify(l)])))] : [];

/**
 * Neue Steuer-Einstellungen einer Con und die Zahlungen, für die es noch keine vollständige Rechnung gibt. Rückgabe null: Es gibt nichts festzuhalten.
 *  - who 'all': alle rechnen neu, auch früher festgehaltene. Ausgenommen sind Zahlungen, für die es schon eine Anzahlungsrechnung gibt: Es gilt, was darauf steht.
 *  - who 'new': bisherige Zahlungen behalten ihre Aufteilung, die neue gilt für Geld, das danach eingeht.
 *  - who 'auto': Niemand wurde gefragt, weil sich für bisherige Zahlungen nichts ändert (count 0). Frühere Entscheidungen bleiben stehen, etwa zu einer Anmeldung, deren Rechnung später storniert wird.
 * settings: die neuen Einstellungen der Con (cons.settings). count/sum: Anmeldungen und Zahlungen, die mit „all“ anders zählen (0: nichts zu fragen). years: um wie viel sich dann die Umsatzsteuer je Jahr ändert (Cent). stmts gehören in denselben Zug wie das Speichern.
 */
export async function taxChange(env: Env, conId: string, settings: string, now = Date.now()): Promise<{ count: number; sum: number; years: [string, number][]; stmts: (who: 'all' | 'new' | 'auto') => D1PreparedStatement[] } | null> {
  const row = await env.DB.prepare(`SELECT ${TAX_SQL} AS old, (SELECT ${TAX_SQL} FROM (SELECT ?2 AS settings)) AS next, (SELECT COUNT(*) FROM payment_tax_fixed WHERE con_id = ?1) AS kept FROM cons WHERE id = ?1`)
    .bind(conId, settings).first<{ old: string; next: string; kept: number }>();
  if (!row || (row.old === row.next && !row.kept)) return null;
  const { flows, cons, past } = await moneyFlows(env), own = flows.filter(f => f.kind !== 'cost' && f.con === conId) as PayFlow[];
  if (!own.length) return null;
  const cache = new Map(), was = await taxGroups(env, own, cons, past, { cache }), will = row.old === row.next ? was : await taxGroups(env, own, cons.map(c => c.id === conId ? { ...c, tax: row.next } : c), past, { cache });
  // „Alle“ hebt frühere Entscheidungen auf, nur Anzahlungsrechnungen gelten weiter: für das Geld, das beim Ausstellen da war
  const onlyInv = new Map([...will.fixed].map(([id, l]) => [id, l.filter(x => x.inv)] as const).filter(([, l]) => l.length));
  for (const id of was.numbers.keys()) if (!was.billed.has(id) && !onlyInv.has(id)) {
    const at = was.advanceAt.get(id)!;
    onlyInv.set(id, [{ until: at, groups: groupsAt(was, id, at), inv: was.numbers.get(id)!.at(-1)! }]);
  }
  const before = taxParts(own, was.of, was.fixed), all = taxParts(own, will.of, onlyInv), later = taxParts(own, will.of, will.fixed), plain = taxParts(own, will.of, new Map());
  const clear = (id: string) => !was.of.get(id)!.some(g => g.rate === 'offen'); // was ungeklärt war, bleibt nicht ungeklärt
  const same = (f: Flow, x: Map<Flow, TaxPart[]>) => JSON.stringify(x.get(f)) === JSON.stringify(before.get(f));
  const hit = own.filter(f => clear(f.id) && !same(f, all)), keep = new Set(own.filter(f => clear(f.id) && !same(f, later)).map(f => f.id));
  const inv = new Set(own.filter(f => onlyInv.has(f.id) && !same(f, plain)).map(f => f.id)); // hier zählt die Anzahlungsrechnung statt der neuen Einstellung
  const put = (rows: [string, TaxLayer[]][]) => keepLayers(env, conId, rows), diff = new Map<string, number>();
  for (const f of hit) { const y = f.day.slice(0, 4); diff.set(y, (diff.get(y) || 0) + sumTax(all.get(f)!) - sumTax(before.get(f)!)); }
  return { years: [...diff].filter(([, v]) => v).sort(), count: new Set(hit.map(f => f.id)).size, sum: hit.reduce((a, f) => a + (f.kind === 'pay' ? f.amount : 0), 0),
    stmts: who => {
      const byInv = [...onlyInv].filter(([id]) => inv.has(id)), old = (id: string) => was.stored.get(id) || []; // auch was gerade nicht gilt: Wird eine Rechnung storniert, zählt es wieder
      if (who === 'all') return [env.DB.prepare('DELETE FROM payment_tax_fixed WHERE con_id = ?').bind(conId), ...put(byInv)];
      if (who === 'auto') return put(byInv.map(([id, l]) => [id, [...old(id).filter(x => !x.inv || !l.some(y => y.inv === x.inv)), ...l]]));
      // Geld unter einer Anzahlungsrechnung behält auch nach deren Storno die Steuer, die darauf steht
      const paidUnder = (id: string): TaxLayer[] => { const at = was.billed.has(id) ? undefined : was.advanceAt.get(id); return at === undefined ? [] : [{ until: at, groups: groupsAt(was, id, at) }]; };
      return put([...keep].map(id => [id, [...old(id), ...paidUnder(id), { until: now, groups: was.of.get(id)! }]]));
    } };
}

/**
 * Ändern neue Rechnungen die Steuer schon gebuchter Zahlungen? Je Anmeldung und Jahr: neue minus bisherige Umsatzsteuer in Cent. Anmeldungen ohne Unterschied fehlen;
 * ein Cent je Zahlung ist Rundung. Gezählt werden nur Zahlungen vor dem Tag `before` (laufender Monat: noch nicht gemeldet). drafts: alle Rechnungen der Anmeldung einschließlich der neuen; advance: Es ist eine Anzahlungsrechnung, sie gilt für das Geld, das schon da ist.
 */
export async function taxShift(env: Env, conId: string, before: string, drafts: Map<string, { advance: boolean; list: { groups: TaxGroup[]; margin?: { rate: number; cover: number } | null }[] }>): Promise<Map<string, [string, number][]>> {
  const { flows, cons, past } = await moneyFlows(env), own = flows.filter(f => f.kind !== 'cost' && f.con === conId && drafts.has(f.id)) as PayFlow[], out = new Map<string, [string, number][]>();
  if (!own.length) return out;
  const { of, fixed } = await taxGroups(env, own, cons, past), next = new Map(of), left = new Map(fixed);
  for (const [id, d] of drafts) { const doc = mergeInvoices(d.list); left.delete(id); if (!d.advance) next.set(id, doc); else if (of.has(id)) left.set(id, [{ until: Infinity, groups: doc }]); }
  const was = taxParts(own, of, fixed), will = taxParts(own, next, left), years = new Map<string, Map<string, { diff: number; n: number }>>();
  for (const f of own) if (f.day < before) {
    const mine = years.get(f.id) || new Map<string, { diff: number; n: number }>(), y = f.day.slice(0, 4), v = mine.get(y) || { diff: 0, n: 0 }; years.set(f.id, mine);
    v.diff += sumTax(will.get(f)!) - sumTax(was.get(f)!); v.n++; mine.set(y, v);
  }
  for (const [id, mine] of years) { const list = [...mine].filter(([, v]) => Math.abs(v.diff) > v.n).map(([y, v]) => [y, v.diff] as [string, number]).sort(); if (list.length) out.set(id, list); }
  return out;
}

/**
 * Storno einer Rechnung: Schon gebuchtes Geld zählt danach weiter wie auf der Rechnung, bis eine neue ausgestellt wird. Sonst verschöbe ein Storno (etwa wegen einer falschen Anschrift)
 * still die Steuer vergangener Jahre, wenn sich die Einstellungen seither geändert haben. Der neue Vermerk steht vorn, er geht auch früheren Entscheidungen vor. Rückgabe: Anweisungen für denselben Zug wie das Storno.
 */
export async function taxOnCancel(env: Env, conId: string, regId: string, number: string, now = Date.now()): Promise<D1PreparedStatement[]> {
  const { flows, cons, past } = await moneyFlows(env), own = flows.filter(f => f.kind !== 'cost' && f.id === regId) as PayFlow[];
  if (!own.length) return [];
  const cache = new Map(), was = await taxGroups(env, own, cons, past, { cache }), next = await taxGroups(env, own, cons, past, { without: number, cache }), at = was.billed.has(regId) ? now : was.advanceAt.get(regId) ?? now, groups = groupsAt(was, regId, at);
  const before = taxParts(own, was.of, was.fixed), after = taxParts(own, next.of, next.fixed);
  if (groups.some(g => g.rate === 'offen') || own.every(f => JSON.stringify(before.get(f)) === JSON.stringify(after.get(f)))) return [];
  return keepLayers(env, conId, [[regId, [{ until: at, groups }, ...(was.stored.get(regId) || [])]]]);
}

/** Con mit mehreren Steuersätzen (Übernachtung und Tagesgast oder nach Leistung)? Nur dann muss die Aufteilung einzelner Zahlungen festgehalten werden. */
const twoRates = (con: ConInfo | undefined) => { const c = parse<TaxCfg | null>(con?.tax, null); return !!c && ratesOf(c).length > 1; };
async function splitsOf(env: Env, conId: string, regId: string | null) {
  const { flows, cons, past } = await moneyFlows(env);
  if (!twoRates(cons.find(c => c.id === conId))) return [];
  const own = flows.filter(f => f.kind !== 'cost' && f.con === conId && f.live && (!regId || f.id === regId));
  return own.length ? [...(await taxGroups(env, own, cons, past)).of].filter(([, g]) => g.length && !g.some(x => x.rate === 'offen')) : [];
}
/** Aufteilung einer Anmeldung als JSON (null = ein Satz für alles oder nicht sicher zu bestimmen). */
export async function taxSplitOf(env: Env, con: ConRow, regId: string) { const [x] = await splitsOf(env, con.id, regId); return x ? JSON.stringify(x[1]) : null; }
/** Vor dem Löschen von Anmeldungen: Aufteilung der Zahlungen festhalten. Klappt das nicht, wird trotzdem gelöscht (der Betrag steht dann als „offen“ da). */
export async function rememberSplit(env: Env, con: Pick<ConRow, 'id' | 'slug'>, regId: string | null = null) {
  try {
    const rows = await splitsOf(env, con.id, regId);
    if (rows.length) await env.DB.prepare(`INSERT INTO payment_tax (id, con_id, groups) SELECT json_extract(value, '$[0]'), ?1, json_extract(value, '$[1]') FROM json_each(?2) WHERE 1
      ON CONFLICT(id) DO UPDATE SET groups = excluded.groups`).bind(con.id, JSON.stringify(rows.map(([id, g]) => [id, JSON.stringify(g)]))).run();
    await rememberMargin(env, con.id, regId);
  } catch (e) { console.error('Steueraufteilung', con.slug, e); }
}

/**
 * Neue Preisliste oder geänderte Buchung: Zahlungen aus früheren Monaten sind womöglich schon gemeldet, sie behalten ihre Aufteilung. Für das Geld aus dem laufenden Monat und alles Weitere
 * gilt der neue Stand; die nächste Rechnung rechnet die ganze Anmeldung ab und sagt vorher, was sich dadurch verschiebt. Die Anweisungen gehören in denselben Zug wie die Änderung.
 */
export async function taxHold(env: Env, con: Pick<ConRow, 'id' | 'settings' | 'time_zone'>, plan: Plan, now = Date.now()): Promise<D1PreparedStatement[]> {
  const r = parse<{ rechnung?: { taxMode?: string; taxRate?: number; nightRate?: number; dayRate?: number; split?: TaxSplit; margin?: MarginCfg } }>(con.settings, {}).rechnung;
  if (!r || (r.taxMode !== 'rate' && r.taxMode !== 'margin') || ratesOf({ mode: r.taxMode, rate: r.taxRate, night: r.nightRate, day: r.dayRate, split: r.split, margin: r.margin }).length < 2) return []; // ein Satz für alles: nichts zu verteilen
  const start = zonedMs(zonedParts(now, con.time_zone).date.slice(0, 8) + '01', '00:00', con.time_zone), { flows, cons, past } = await moneyFlows(env);
  const own = flows.filter(f => f.kind !== 'cost' && f.con === con.id && f.live && (!plan.reg || f.id === plan.reg.id)) as PayFlow[]; if (!own.some(f => f.ms < start)) return [];
  const cache = new Map(), was = await taxGroups(env, own, cons, past, { cache }), next = await taxGroups(env, own, cons, past, { plan, cache }), before = taxParts(own, was.of, was.fixed), after = taxParts(own, next.of, next.fixed);
  const hit = new Set(own.filter(f => f.ms < start && !was.of.get(f.id)!.some(g => g.rate === 'offen') && JSON.stringify(before.get(f)) !== JSON.stringify(after.get(f))).map(f => f.id));
  return keepLayers(env, con.id, [...hit].map(id => [id, [...(was.stored.get(id) || []), { until: start - 1, groups: was.of.get(id)! }]]));
}

/** Für wie viele Anmeldungen gilt noch eine frühere Steuer (ohne die mit Anzahlungsrechnung und die inzwischen berechneten)? */
export const keptTax = async (env: Env, conId: string) => await env.DB.prepare(`SELECT COUNT(*) AS n FROM payment_tax_fixed f WHERE f.con_id = ? AND EXISTS (SELECT 1 FROM json_each(f.layers) l WHERE json_extract(l.value, '$.inv') IS NULL
    AND json_extract(l.value, '$.until') > COALESCE((SELECT MAX(issued_ms) FROM invoices a WHERE a.advance_for = f.id AND a.kind = 'invoice' AND a.cancelled_by IS NULL), 0))
  AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.registration_id = f.id AND i.kind = 'invoice' AND i.cancelled_by IS NULL)`).bind(conId).first<number>('n') || 0;
/** Eine Buchungszeile: Einnahmen positiv, Rückzahlungen und Ausgaben negativ. */
export interface Entry { day: string; kind: Flow['kind']; con: string; ref: string; name: string; category: Category | null; rate: Rate; gross: number; net: number; tax: number; invoices: string[] }
/** unbilled: Anmeldungen mit Zahlungen im Zeitraum, deren Steuer aus den Einstellungen kommt, weil es keine vollständige Rechnung gibt. */
export async function entries(env: Env, from: string, to: string) {
  const { flows, cons, past, currency } = await moneyFlows(env), { of, numbers, fixed, billed } = await taxGroups(env, flows, cons, past), parts = taxParts(flows, of, fixed), out: Entry[] = [], bare = new Set<string>(); let bareSum = 0;
  for (const f of flows) {
    if (f.day < from || f.day > to) continue;
    const base = { day: f.day, kind: f.kind, con: f.conName, ref: f.ref, name: f.name };
    if (f.kind === 'cost') out.push({ ...base, category: f.category, rate: null, gross: -f.amount, tax: -f.tax, net: f.tax - f.amount, invoices: [] });
    else {
      const list = parts.get(f)!; for (const p of list) out.push({ ...base, category: null, ...p, invoices: numbers.get(f.id) || [] });
      if (f.kind === 'pay' && !billed.has(f.id) && list.some(p => p.rate !== null)) { bare.add(f.id); bareSum += f.amount; }
    }
  }
  const order = { pay: 0, refund: 1, cost: 2 };
  out.sort((a, b) => a.day.localeCompare(b.day) || order[a.kind] - order[b.kind] || a.ref.localeCompare(b.ref) || String(a.rate).localeCompare(String(b.rate)));
  return { rows: out, currency, unbilled: { count: bare.size, sum: bareSum } };
}

export interface Euer {
  income: { rate: Rate; net: number; tax: number; gross: number }[]; incomeNet: number; vatIn: number; incomeSum: number;
  costs: { category: Category; net: number }[]; costNet: number; vatPaid: number; vatOffice: number; costSum: number;
  surplus: number; open: number; untaxed: string[]; taxed: string[];
}
/** Zeilen → Aufstellung. Einnahmen: netto je Satz und vereinnahmte Umsatzsteuer; Ausgaben: netto je Kategorie, gezahlte Vorsteuer, Umsatzsteuer ans Finanzamt. */
export function euerOf(rows: Entry[]): Euer {
  const inc = new Map<Rate, { rate: Rate; net: number; tax: number; gross: number }>(), cost = new Map<Category, number>(), untaxed = new Set<string>(), taxed = new Set<string>();
  let vatPaid = 0, vatOffice = 0;
  for (const r of rows) {
    if (r.kind === 'cost') { if (r.category === 'vat') vatOffice -= r.gross; else { cost.set(r.category!, (cost.get(r.category!) || 0) - r.net); vatPaid -= r.tax; } continue; }
    const g = inc.get(r.rate) || { rate: r.rate, net: 0, tax: 0, gross: 0 }; g.net += r.net; g.tax += r.tax; g.gross += r.gross; inc.set(r.rate, g);
    if (r.rate === null) untaxed.add(r.con); else if (r.tax) taxed.add(r.con);
  }
  const rank = (r: Rate) => r === 'offen' ? -3 : r === null ? -2 : r === TRAVEL ? -1 : typeof r === 'number' ? r : marginRate(r)! - .5, income = [...inc.values()].sort((a, b) => rank(b.rate) - rank(a.rate));
  const costs = [...cost].map(([category, net]) => ({ category, net })).sort((a, b) => b.net - a.net), sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const incomeNet = sum(income.map(x => x.net)), vatIn = sum(income.map(x => x.tax)), costNet = sum(costs.map(x => x.net));
  return { income, incomeNet, vatIn, incomeSum: incomeNet + vatIn, costs, costNet, vatPaid, vatOffice, costSum: costNet + vatPaid + vatOffice,
    surplus: incomeNet + vatIn - costNet - vatPaid - vatOffice, open: inc.get('offen')?.gross || 0, untaxed: [...untaxed].sort(), taxed: [...taxed].sort() };
}
/** Admin: EÜR für einen Zeitraum, alle Cons zusammen. */
export async function euer(env: Env, url: URL) {
  const { from, to } = spanOf(url), { rows, currency, unbilled } = await entries(env, from, to), sum = euerOf(rows), status = isDemo(env) ? '' : (await loadForm(env))?.steuer || '';
  // Widerspruch zu „Land & Recht“: Gerechnet wird mit den Einstellungen der Con, das muss dabeistehen. Der Steuerstatus gilt für heute, frühere Jahre können zu Recht anders sein.
  const clash = (status === 'klein' || status === 'frei') && sum.taxed.length ? { kind: 'tax', cons: sum.taxed } : status === 'regel' && sum.untaxed.length ? { kind: 'none', cons: sum.untaxed } : null;
  return json({ from, to, currency, unbilled, sample: isDemo(env), count: rows.length, ...sum, clash, datev: await loadDatev(env) });
}

/* ---------- Buchungsliste (CSV) ---------- */
const eur = (c: number, dec = ',') => (c < 0 ? '-' : '') + Math.floor(Math.abs(c) / 100) + dec + String(Math.abs(c) % 100).padStart(2, '0');
/** Formeln entschärfen (Name „=1+1“), Beträge nicht. */
const cell = (v: string, sep: string) => { const t = /^[=+\-@\t\r]/.test(v) && !/^-?\d+([.,]\d+)?$/.test(v) ? "'" + v : v; return t.includes(sep) || /["\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
const rateText = (r: number) => String(r).replace('.', ',');
const KIND = { pay: 'Einnahme', refund: 'Rückzahlung', cost: 'Ausgabe' }, KIND_EN = { pay: 'Income', refund: 'Refund', cost: 'Expense' }; // i18n-ok: beide Sprachen hier
/** Deutsch: Strichpunkt und Dezimalkomma; Englisch: Komma und Dezimalpunkt. */
export function journalCsv(rows: Entry[], currency: string, sample: boolean, lang: Lang = 'de') {
  const de = lang === 'de', dec = de ? ',' : '.', kinds = de ? KIND : KIND_EN;
  const rate = (r: Rate) => r === 'offen' ? (de ? 'ungeklärt' : 'unclear') : r === null ? '' : r === TRAVEL ? (de ? 'Reiseleistung (Einkauf)' : 'Travel service (cost)') : typeof r === 'number' ? String(r).replace('.', dec) : (de ? 'Marge ' : 'Margin ') + String(marginRate(r)).replace('.', dec); // i18n-ok: beide Sprachen hier
  const head = de ? ['Nr.', 'Datum', 'Art', 'Con', 'Beleg', 'Name', 'Kategorie', 'Rechnung', 'Steuersatz (%)', 'Netto', 'Umsatzsteuer', 'Brutto', 'Währung'] // i18n-ok: beide Sprachen hier
    : ['No.', 'Date', 'Type', 'Convention', 'Reference', 'Name', 'Category', 'Invoice', 'VAT rate (%)', 'Net', 'VAT', 'Gross', 'Currency'];
  const list = rows.map((r, i) => [String(i + 1), de ? r.day.split('-').reverse().join('.') : r.day, kinds[r.kind], r.con, r.ref, r.name, r.category ? categories[r.category][de ? 0 : 1] : de ? 'Teilnahmebeitrag' : 'Participation fee', r.invoices.join(', '), rate(r.rate), eur(r.net, dec), eur(r.tax, dec), eur(r.gross, dec), currency]); // i18n-ok: beide Sprachen hier
  return '\ufeff' + [sample ? [...head, de ? 'MUSTER' : 'SAMPLE'] : head, ...list.map(l => sample ? [...l, de ? 'Demodaten' : 'Demo data'] : l)].map(l => l.map(v => cell(v, de ? ';' : ',')).join(de ? ';' : ',')).join('\r\n') + '\r\n'; // i18n-ok: beide Sprachen hier
}
export async function journal(env: Env, url: URL, lang: Lang) {
  const { from, to } = spanOf(url), { rows, currency } = await entries(env, from, to), sample = isDemo(env), de = lang === 'de';
  if (!rows.length) throw new ApiError(404, 'In diesem Zeitraum gibt es keine Zahlungen.');
  return json({ name: (sample ? (de ? 'MUSTER-' : 'SAMPLE-') : '') + (de ? 'Buchungsliste-' : 'Transactions-') + from + '_' + to + '.csv', csv: journalCsv(rows, currency, sample, lang) }); // i18n-ok: beide Sprachen hier
}

/* ---------- DATEV-Format „Buchungsstapel“ (Kopf 700, Kategorie 21, Version 13; developer.datev.de) ---------- */
const KEY = 'datev';
export interface DatevCfg { consultant: string; client: string; length: number; bank: string; income: Record<string, string>; costs: Partial<Record<Category, string>> }
const EMPTY: DatevCfg = { consultant: '', client: '', length: 4, bank: '', income: {}, costs: {} };
export async function loadDatev(env: Env): Promise<DatevCfg> {
  return { ...EMPTY, ...parse<Partial<DatevCfg>>(await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(KEY).first<string>('value'), {}) };
}
/** Konten kommen aus der Buchhaltung; die App schlägt keine vor. Die Länge muss stimmen – 8400 statt 840000 träfe sonst ein anderes Konto. */
export async function saveDatev(env: Env, b: Record<string, unknown>) {
  const digits = (v: unknown) => String(v ?? '').replace(/\s/g, ''), length = Number(b.length);
  const consultant = digits(b.consultant), client = digits(b.client);
  if (consultant && !(/^\d{4,7}$/.test(consultant) && Number(consultant) >= 1001)) throw new ApiError(400, 'Die Beraternummer hat 4 bis 7 Ziffern (ab 1001).');
  if (client && !(/^\d{1,5}$/.test(client) && Number(client) >= 1)) throw new ApiError(400, 'Die Mandantennummer hat 1 bis 5 Ziffern.');
  if (!Number.isInteger(length) || length < 4 || length > 8) throw new ApiError(400, 'Die Kontenlänge liegt zwischen 4 und 8 Ziffern.');
  const account = (v: unknown, what: string) => { const t = digits(v); if (t && (!new RegExp('^\\d{' + length + '}$').test(t) || !Number(t))) throw new ApiError(400, what + ': Das Konto muss genau ' + length + ' Ziffern haben.'); return t; };
  const obj = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, income: DatevCfg['income'] = {}, costs: DatevCfg['costs'] = {};
  const bank = account(b.bank, 'Bankkonto');
  for (const [k, v] of Object.entries(obj(b.income)).slice(0, 20)) if (/^(ohne|offen|reise|(marge:)?\d{1,2}(\.\d{1,4})?)$/.test(k)) { const a = account(v, 'Teilnahmebeiträge'); if (a) income[k] = a; }
  for (const k of Object.keys(categories) as Category[]) { const a = account(obj(b.costs)[k], categories[k][0]); if (a) costs[k] = a; }
  const next: DatevCfg = { consultant, client, length, bank, income, costs };
  await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(KEY, JSON.stringify(next)).run();
  return json({ ok: true, datev: next });
}
export const rateKey = (r: Rate) => r === null ? 'ohne' : String(r);

const FIELDS = ('Umsatz (ohne Soll/Haben-Kz);Soll/Haben-Kennzeichen;WKZ Umsatz;Kurs;Basis-Umsatz;WKZ Basis-Umsatz;Konto;Gegenkonto (ohne BU-Schlüssel);BU-Schlüssel;Belegdatum;Belegfeld 1;Belegfeld 2;Skonto;Buchungstext;Postensperre;Diverse Adressnummer;Geschäftspartnerbank;Sachverhalt;Zinssperre;Beleglink;'
  + [1, 2, 3, 4, 5, 6, 7, 8].map(n => 'Beleginfo - Art ' + n + ';Beleginfo - Inhalt ' + n + ';').join('')
  + 'KOST1 - Kostenstelle;KOST2 - Kostenstelle;Kost-Menge;EU-Land u. UStID (Bestimmung);EU-Steuersatz (Bestimmung);Abw. Versteuerungsart;Sachverhalt L+L;Funktionsergänzung L+L;BU 49 Hauptfunktionstyp;BU 49 Hauptfunktionsnummer;BU 49 Funktionsergänzung;'
  + Array.from({ length: 20 }, (_, i) => 'Zusatzinformation - Art ' + (i + 1) + ';Zusatzinformation- Inhalt ' + (i + 1) + ';').join('')
  + 'Stück;Gewicht;Zahlweise;Forderungsart;Veranlagungsjahr;Zugeordnete Fälligkeit;Skontotyp;Auftragsnummer;Buchungstyp;USt-Schlüssel (Anzahlungen);EU-Land (Anzahlungen);Sachverhalt L+L (Anzahlungen);EU-Steuersatz (Anzahlungen);Erlöskonto (Anzahlungen);Herkunft-Kz;Buchungs GUID;KOST-Datum;SEPA-Mandatsreferenz;Skontosperre;'
  + 'Gesellschaftername;Beteiligtennummer;Identifikationsnummer;Zeichnernummer;Postensperre bis;Bezeichnung SoBil-Sachverhalt;Kennzeichen SoBil-Buchung;Festschreibung;Leistungsdatum;Datum Zuord. Steuerperiode;Fälligkeit;Generalumkehr (GU);Steuersatz;Land;Abrechnungsreferenz;BVV-Position;EU-Land u. UStID (Ursprung);EU-Steuersatz (Ursprung);Abw. Skontokonto').split(';');
/** Textfelder stehen immer in Anführungszeichen, auch leer (Nummern wie in der Formatbeschreibung). */
const TEXT = new Set([2, 3, 6, 9, 11, 12, 14, 16, 20, ...Array.from({ length: 18 }, (_, i) => 21 + i), 40, 42, ...Array.from({ length: 40 }, (_, i) => 48 + i), 91, 95, 96, 98, 102, 103, 105, 107, 109, 110, 112, 118, 120, 121, 123]);
// Windows-1252 (Standard beim Einlesen): Zeichen außerhalb davon werden vereinfacht
const CP: Record<string, number> = { '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f };
export function cp1252(text: string): Uint8Array {
  const out: number[] = [], put = (c: string) => { const n = c.codePointAt(0)!; if (n < 0x80 || (n >= 0xa0 && n <= 0xff)) out.push(n); else if (CP[c]) out.push(CP[c]); else return false; return true; };
  for (const c of text.normalize('NFC')) if (!put(c)) { const s = c.normalize('NFD')[0]; if (s === c || !put(s)) out.push(0x3f); }
  return new Uint8Array(out);
}
const UML: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue' };
const docNo = (s: string) => s.replace(/[äöüßÄÖÜ]/g, c => UML[c]).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_$&%*+\-/]+/g, '-').slice(0, 36);
const quoted = (s: string) => '"' + s + '"', bookText = (s: string) => s.replace(/["\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();

/** Fehlende Angaben für diese Buchungen (deutsche Bezeichnungen). */
export function datevMissing(cfg: DatevCfg, rows: Entry[]): string[] {
  const out = new Set<string>(); if (!cfg.consultant) out.add('Beraternummer'); if (!cfg.client) out.add('Mandantennummer'); if (!cfg.bank) out.add('Bankkonto');
  for (const r of rows) if (r.kind === 'cost') { if (!cfg.costs[r.category!]) out.add(categories[r.category!][0]); }
    else if (!cfg.income[rateKey(r.rate)]) out.add('Teilnahmebeiträge ' + (r.rate === null ? 'ohne Umsatzsteuer' : r.rate === 'offen' ? 'mit ungeklärtem Steuersatz' : r.rate === TRAVEL ? 'aus Reiseleistungen, durch Einkauf gedeckt' : typeof r.rate === 'number' ? 'mit ' + rateText(r.rate) + ' %' : 'aus Reiseleistungen, Marge mit ' + rateText(marginRate(r.rate)!) + ' %'));
  return [...out];
}
export function datevText(rows: Entry[], cfg: DatevCfg, from: string, to: string, now = new Date()): string {
  const flat = (d: string) => d.replace(/-/g, ''), q = quoted;
  const at = zonedParts(now.getTime(), 'Europe/Berlin'), stamp = flat(at.date) + at.clock.replace(':', '') + now.toISOString().replace(/\D/g, '').slice(12, 17); // „Erzeugt am“ in deutscher Zeit
  const head = [q('EXTF'), 700, 21, q('Buchungsstapel'), 13, stamp, '', q(''), q('ConVerwaltung'), q(''), Number(cfg.consultant), Number(cfg.client), flat(from), cfg.length, flat(from), flat(to), q('Con-Verwaltung ' + from.slice(0, 4)), q(''), 1, 0, 0, q('EUR'), '', q(''), '', '', q(''), '', '', q(''), q('')];
  const lines = rows.filter(r => r.gross).map(r => {
    const v: Record<number, string> = { 1: eur(Math.abs(r.gross)), 2: q(r.gross > 0 ? 'S' : 'H'), 3: q('EUR'), 7: String(Number(cfg.bank)), 8: String(Number(r.kind === 'cost' ? cfg.costs[r.category!] : cfg.income[rateKey(r.rate)])),
      10: r.day.slice(8, 10) + r.day.slice(5, 7), 11: q(docNo(r.ref)), 14: q(bookText([KIND[r.kind], r.name, r.con].join(' '))), 114: '0' };
    return FIELDS.map((_, i) => v[i + 1] ?? (TEXT.has(i + 1) ? q('') : '')).join(';');
  });
  return [head.join(';'), FIELDS.join(';'), ...lines].join('\r\n') + '\r\n';
}
export async function datevFile(env: Env, url: URL, lang: Lang) {
  const { from, to } = spanOf(url), { rows, currency } = await entries(env, from, to), cfg = await loadDatev(env);
  if (currency !== 'EUR') throw new ApiError(409, 'Die DATEV-Datei gibt es nur für Beträge in Euro.');
  const next = new Date(from + 'T12:00:00Z'); next.setUTCFullYear(next.getUTCFullYear() + 1);
  if (to >= next.toISOString().slice(0, 10)) throw new ApiError(400, 'Eine DATEV-Datei umfasst höchstens ein Geschäftsjahr.');
  if (!rows.length) throw new ApiError(404, 'In diesem Zeitraum gibt es keine Zahlungen.');
  const missing = datevMissing(cfg, rows);
  if (missing.length) throw new ApiError(409, 'Es fehlen noch Angaben: ' + missing.map(m => t(m, lang)).join(', ') + '.');
  return new Response(cp1252(datevText(rows, cfg, from, to)), { headers: { 'content-type': 'text/csv; charset=windows-1252', 'content-disposition': 'attachment; filename="EXTF_Buchungsstapel_' + from + '_' + to + '.csv"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } }); // i18n-ok: HTTP
}
