/*
 * Margenbesteuerung für Reiseleistungen (§ 25 UStG, Österreich § 23 UStG 1994): Abrechnung je Con mit den vorgeschriebenen Aufzeichnungen
 * (Preis, Einkauf, Marge, Bemessungsgrundlage je Anmeldung).
 *  - Gerechnet wird mit den vereinbarten Preisen zugesagter Anmeldungen, je Übernachtungsgast einzeln: Ein Verlust mindert nie die Marge anderer.
 *  - „geplant“ nimmt die Einkaufskosten aus den Rechnungs-Einstellungen (so rechnen auch Rechnung und EÜR), „tatsächlich“ die Ausgaben, die als
 *    eingekauft markiert sind, verteilt im Verhältnis der geplanten Kosten auf alle Übernachtungsgäste (auch Helfer und wer noch nicht gezahlt hat).
 *  - Was nach einer Stornierung einbehalten wurde, steht getrennt da (in der Regel Entschädigung, kein Entgelt für eine Reise).
 */
import type { ConRow } from './con';
import type { Env } from './env';
import { marginRates, taxIn } from './euer';
import { TAX_SQL } from './geldfluss';
import { json } from './http';
import { loadRegSettings } from './module/anmeldung/registration';
import { type PersonRow, billOf, costOf, refText, toIn, typesOf } from './module/anmeldung/signup';
import { type Rates, type Trip, coverOf, spread, travelOf } from './module/rechnung/leistung';
// @ts-ignore – reines JavaScript, auch im Browser benutzt
import { shareOut } from '../public/steuer.js';

/** Eine Anmeldung in Cent. paid: eingegangen abzüglich Rückzahlungen. */
export interface MarginRow { ref: string; status: 'confirmed' | 'cancelled'; amount: number; paid: number; trips: Trip[] }
export interface MarginSum { price: number; cost: number; margin: number; base: number; tax: number }
export interface MarginReport {
  rate: number; regs: number; guests: number; noCost: number; loss: number;
  plan: MarginSum; real: MarginSum | null; bought: number; boughtOpen: number;
  open: number; kept: number; keptCount: number; otherInvoices: number;
  rows: { ref: string; guests: number; plan: MarginSum; real: MarginSum | null }[];
}

/** Zugesagte und stornierte Anmeldungen, solange Personen und Preise da sind. Hat die Rechnung eigene Positionen, gilt ihr Preis für die Reiseleistung. */
export async function marginRowsLive(env: Env, con: ConRow, rates: Rates): Promise<Map<string, MarginRow>> {
  const [s, types, people, regs, inv] = await Promise.all([loadRegSettings(env, con), typesOf(env, con),
    env.DB.prepare('SELECT * FROM registrants WHERE con_id = ? ORDER BY registration_id, sort').bind(con.id).all<PersonRow & { registration_id: string }>(),
    env.DB.prepare(`SELECT id, ref_no, status, amount, amount_override, CASE WHEN paid_ms IS NULL THEN 0 ELSE COALESCE(paid_amount, amount_override, amount) - CASE WHEN refund_ms IS NULL THEN 0 ELSE COALESCE(refund_amount, paid_amount, amount_override, amount) END END AS paid
      FROM registrations WHERE con_id = ? AND status IN ('confirmed', 'cancelled') ORDER BY ref_no`).bind(con.id).all<{ id: string; ref_no: number; status: MarginRow['status']; amount: number; amount_override: number | null; paid: number }>(),
    env.DB.prepare(`SELECT COALESCE(registration_id, advance_for) AS reg, MAX(registration_id IS NOT NULL) AS whole, SUM(COALESCE((SELECT SUM(json_extract(g.value, '$.gross')) FROM json_each(data, '$.groups') g WHERE json_extract(g.value, '$.rate') IS NULL), 0)) AS travel
      FROM invoices WHERE con_id = ? AND kind = 'invoice' AND cancelled_by IS NULL AND json_extract(data, '$.margin') IS NOT NULL GROUP BY 1`).bind(con.id).all<{ reg: string; whole: number; travel: number }>()]);
  const tmap = new Map(types.map(t => [t.id, t])), byReg = new Map<string, PersonRow[]>(), billed = new Map(inv.results.filter(i => i.whole).map(i => [i.reg, i.travel]));
  for (const p of people.results) byReg.set(p.registration_id, [...(byReg.get(p.registration_id) || []), p]);
  return new Map(regs.results.map(r => {
    const persons = (byReg.get(r.id) || []).map(toIn), cost = costOf(s, tmap, persons), amount = s.payment === false ? 0 : r.amount_override ?? r.amount;
    let trips = travelOf(rates, persons.map((p, i) => billOf(s, tmap, p, cost.lines[i])), amount).trips;
    if (billed.has(r.id)) trips = spread(trips, billed.get(r.id)!);
    return [r.id, { ref: refText(s, r.ref_no), status: r.status, amount, paid: r.paid, trips }];
  }));
}
/** Vor dem Löschen: Preise und Einkaufskosten ohne Namen festhalten. Eine einzelne Anmeldung nur, wenn Geld geflossen ist (sonst war es ein Testeintrag). */
export async function rememberMargin(env: Env, conId: string, regId: string | null) {
  const con = await env.DB.prepare(`SELECT *, ${TAX_SQL} AS tax FROM cons WHERE id = ?`).bind(conId).first<ConRow & { tax: string }>(), rates = con && marginRates(con.tax);
  if (!con || !rates) return;
  const rows = [...await marginRowsLive(env, con, rates)].filter(([id, r]) => (!regId || (id === regId && r.paid > 0)) && (r.status === 'confirmed' ? r.trips.length > 0 : r.paid > 0));
  if (rows.length) await env.DB.prepare(`INSERT INTO margin_records (id, con_id, data) SELECT json_extract(value, '$[0]'), ?1, json_extract(value, '$[1]') FROM json_each(?2) WHERE 1
    ON CONFLICT(id) DO UPDATE SET data = excluded.data`).bind(conId, JSON.stringify(rows.map(([id, r]) => [id, JSON.stringify(r)]))).run();
}

const sumOf = (rate: number, trips: Trip[]): MarginSum => {
  const price = trips.reduce((a, t) => a + t.price, 0), cost = trips.reduce((a, t) => a + t.cost, 0), margin = price - coverOf(trips), tax = taxIn(margin, `marge:${rate}`);
  return { price, cost, margin, base: margin - tax, tax };
};
const add = (list: MarginSum[]): MarginSum => list.reduce((a, x) => ({ price: a.price + x.price, cost: a.cost + x.cost, margin: a.margin + x.margin, base: a.base + x.base, tax: a.tax + x.tax }), { price: 0, cost: 0, margin: 0, base: 0, tax: 0 });
/** Zeilen und tatsächliche Einkaufskosten → Abrechnung. */
export function marginOf(rate: number, all: MarginRow[], bought: number): Pick<MarginReport, 'rate' | 'regs' | 'guests' | 'noCost' | 'loss' | 'plan' | 'real' | 'open' | 'kept' | 'keptCount' | 'rows'> {
  const list = all.filter(r => r.status === 'confirmed' && r.trips.length), trips = list.flatMap(r => r.trips), gone = all.filter(r => r.status === 'cancelled' && r.paid > 0);
  const planned = trips.some(t => t.cost > 0), shares = bought > 0 && trips.length ? shareOut(bought, trips.map(t => planned ? t.cost : 1)) as number[] : null; let k = 0;
  const rows = list.map(r => { const real = shares && r.trips.map(t => ({ price: t.price, cost: shares[k++] })); return { ref: r.ref, guests: r.trips.length, plan: sumOf(rate, r.trips), real: real && sumOf(rate, real) }; });
  let n = 0; const last = trips.map(t => ({ price: t.price, cost: shares ? shares[n++] : t.cost }));
  return { rate, regs: list.length, guests: trips.length, noCost: trips.filter(t => t.price > 0 && !t.cost).length, loss: last.filter(t => t.cost > t.price).length,
    plan: add(rows.map(r => r.plan)), real: shares ? add(rows.map(r => r.real!)) : null, rows,
    open: list.reduce((a, r) => a + Math.max(0, r.amount - r.paid), 0), kept: gone.reduce((a, r) => a + r.paid, 0), keptCount: gone.length };
}
/** Abrechnung einer Con, auch wenn Anmeldungen oder die Con selbst schon gelöscht sind. null = keine Margenbesteuerung. */
export async function marginReport(env: Env, conId: string): Promise<MarginReport | null> {
  const con = await env.DB.prepare(`SELECT *, ${TAX_SQL} AS tax FROM cons WHERE id = ?`).bind(conId).first<ConRow & { tax: string }>();
  const rates = marginRates(con ? con.tax : await env.DB.prepare('SELECT tax FROM con_kennzahlen WHERE con_id = ?').bind(conId).first<string>('tax'));
  if (!rates) return null;
  const live = con ? await marginRowsLive(env, con, rates) : new Map<string, MarginRow>();
  const [kept, cost, inv] = await Promise.all([env.DB.prepare('SELECT id, data FROM margin_records WHERE con_id = ?').bind(conId).all<{ id: string; data: string }>(),
    env.DB.prepare("SELECT COALESCE(SUM(travel), 0) AS all_, COALESCE(SUM(CASE WHEN paid_date = '' THEN travel ELSE 0 END), 0) AS open FROM expenses WHERE con_id = ? AND cancelled_ms IS NULL").bind(conId).first<{ all_: number; open: number }>(),
    env.DB.prepare("SELECT DISTINCT COALESCE(registration_id, advance_for) AS reg FROM invoices WHERE con_id = ? AND kind = 'invoice' AND cancelled_by IS NULL AND json_extract(data, '$.margin') IS NULL").bind(conId).all<{ reg: string | null }>()]);
  const rows = new Map(live); for (const r of kept.results) if (!rows.has(r.id)) rows.set(r.id, JSON.parse(r.data) as MarginRow);
  const list = [...rows.values()].sort((a, b) => a.ref.localeCompare(b.ref)), other = inv.results.filter(i => { const r = i.reg && rows.get(i.reg); return !!r && r.status === 'confirmed' && r.trips.some(t => t.price > 0); }).length;
  return { ...marginOf(rates.margin!.rate, list, cost!.all_), bought: cost!.all_, boughtOpen: cost!.open, otherInvoices: other };
}
/** Verwaltung (nur Admins): Zahlen ohne die einzelnen Anmeldungen, die Tabelle liegt als Datei bei. */
export async function marginView(env: Env, con: ConRow, csv: (r: MarginReport) => { name: string; csv: string }) {
  const r = await marginReport(env, con.id); if (!r) return json({ report: null });
  const { rows: _, ...report } = r; return json({ report, ...csv(r) });
}
