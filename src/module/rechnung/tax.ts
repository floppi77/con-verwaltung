// @ts-ignore – reines JavaScript, auch im Browser benutzt
import { netIn } from '../../../public/steuer.js';
import { ApiError } from '../../http';
import { shows } from '../../pdf';
import { multiline } from '../../rules';
import { type InvLine, type Snapshot, dateText } from './layout';

export type Group = { rate: number | null; net: number; tax: number; gross: number };
export type TaxOptions = {
  basis?: 'small' | 'charity' | 'other'; nightRate?: number; dayRate?: number;
  jurisdiction?: string; gbpRate?: number; rateDate?: string; rateSource?: string;
};
/** Höher als 27 % (Ungarn) liegt kein Umsatzsteuersatz in Europa: Alles über 30 % ist ein Tippfehler. */
export function optionalRate(raw: unknown) {
  if (raw == null || raw === '') return undefined;
  const s = String(raw).trim().replace(',', '.');
  if (!/^\d{1,2}(\.\d{1,4})?$/.test(s)) throw new ApiError(400, 'Ungültiger Steuersatz.');
  if (Number(s) > 30) throw new ApiError(400, 'Bitte einen Steuersatz zwischen 0 und 30 % eintragen.');
  return Number(s);
}
export function invoiceDate(raw: unknown) {
  if (!raw) return '';
  const d = String(raw);
  if (!/^\d{4}-\d\d-\d\d$/.test(d) || !Number.isFinite(Date.parse(d)) || new Date(d).toISOString().slice(0,10) !== d || d < '2000' || d >= '2100')
    throw new ApiError(400, 'Ungültiges Belegdatum.');
  return d;
}
export function taxOptions(b: Record<string, unknown>): TaxOptions {
  const basis = b.taxMode === 'rate' ? 'other' : b.basis === 'small' || b.basis === 'charity' ? b.basis : 'other';
  const gbpRate = b.gbpRate ? Number(String(b.gbpRate).replace(',', '.')) : undefined;
  const rateDate = invoiceDate(b.rateDate), rateSource = multiline(b.rateSource, 100);
  if (gbpRate !== undefined && (!(gbpRate > 0 && gbpRate <= 1000) || !rateDate || !rateSource))
    throw new ApiError(400, 'Bitte einen positiven GBP-Kurs mit Datum und Quelle angeben.');
  if (basis === 'charity' && b.taxMode !== 'rate' && !shows(String(b.taxNote ?? '')))
    throw new ApiError(400, 'Bitte die konkrete Rechtsgrundlage der Steuerbefreiung eintragen.');
  return { basis, nightRate: optionalRate(b.nightRate), dayRate: optionalRate(b.dayRate),
    jurisdiction: multiline(b.jurisdiction, 90), gbpRate, rateDate, rateSource };
}
// Brutto bleibt verbindlich. Rundungsreste je Satz über kumulierte Nettowerte verteilen.
export function totals(lines: InvLine[]): Group[] {
  const groups = new Map<number | null, Group>();
  for (const l of lines) {
    const rate = l.rate ?? null;
    const g = groups.get(rate) ?? { rate, gross: 0, tax: 0, net: 0 };
    g.gross += l.total;
    const next = netIn(g.gross, rate);
    l.net = next - g.net;
    l.tax = l.total - l.net;
    g.net = next;
    g.tax = g.gross - next;
    groups.set(rate,g);
  }
  return [...groups.values()];
}
/** USA: Preise netto, Steuer je Person bei der Anmeldung aufgeschlagen und gerundet. Die Steuer wird nur auf die Positionen verteilt, nie neu berechnet. */
export function addedTotals(lines: InvLine[], tax: number, amount: number): Group[] {
  const net = lines.reduce((n, l) => n + l.total, 0);
  if (net + tax !== amount || net <= 0) throw new ApiError(409, 'Der Rechnungsbetrag passt nicht zur Anmeldung. Bitte die Seite neu laden.');
  let run = 0, given = 0;
  for (const l of lines) { run += l.total; const next = Math.round(tax * run / net); l.net = l.total; l.tax = next - given; given = next; }
  return [{ rate: lines[0].rate ?? null, net, tax, gross: amount }];
}
export function manualLines(raw: unknown, amount: number, taxable: boolean, travel = false): InvLine[] | undefined {
  if (raw == null || (Array.isArray(raw) && !raw.length)) return;
  if (!Array.isArray(raw) || raw.length > 100) throw new ApiError(400,'Ungültige Rechnungspositionen.');
  const lines = raw.map(x => {
    const whole = (v: unknown) => typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v)) ? Number(v) : NaN; // kein true, kein „1e4“
    const desc = multiline(x?.desc, 150), qty = whole(x?.qty), unit = whole(x?.unit), rate = optionalRate(x?.rate);
    if (!shows(desc) || !Number.isInteger(qty) || qty < 1 || qty > 10000 || !Number.isSafeInteger(unit) || unit < 1 || unit > 100000000 || (taxable && !travel && rate === undefined))
      throw new ApiError(400,'Ungültige Rechnungspositionen.');
    return { desc, qty, unit, total: qty * unit, rate: taxable ? rate ?? null : null }; // travel: ohne Satz = Reiseleistung
  });
  if (lines.reduce((n,l) => n+l.total,0) !== amount) throw new ApiError(400,'Die Positionen müssen zusammen den Anmeldebetrag ergeben.');
  return lines;
}
export function deductAdvance(lines: InvLine[], prior: Snapshot, de: boolean) {
  for (const g of prior.groups ?? []) {
    if (lines.filter(l => l.rate === g.rate).reduce((n,l) => n+l.total,0) < g.gross)
      throw new ApiError(409,'Die Anzahlung passt nicht mehr. Bitte zuerst die Anzahlung stornieren.');
    lines.push({ desc: (de ? 'Abzüglich Anzahlung ' : 'Less advance ') + prior.number + ' (' + dateText(prior.issueDate, prior.variant) + ')',
      qty: 1, unit: -g.gross, total: -g.gross, rate: g.rate, net: -g.net, tax: -g.tax });
  }
}
