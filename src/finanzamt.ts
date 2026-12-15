/**
 * Daten fürs Finanzamt (nach einer Con, nur Admins): Zusammenstellung der Zahlungen und Rechnungen einer Con – auch einer Con, die es nicht
 * mehr gibt (Zahlungsunterlagen und Rechnungen bleiben nach dem Löschen stehen). Besteht aus einer Übersicht (PDF), der Liste der Zahlungen (CSV)
 * und der Liste der Rechnungen (CSV); die Rechnungs-PDFs holt die Oberfläche einzeln dazu und packt alles in eine ZIP-Datei.
 * Das ist eine Zusammenstellung der gespeicherten Angaben („bezahlt“ hat die Orga abgehakt), keine Buchführung und kein Kontoauszug.
 */
import type { Env } from './env';
import { isDemo } from './demo/demo-basis';
import { ApiError, json } from './http';
import { A4, Pdf, type Page, wrap } from './pdf';
import { zonedParts } from './tz';
import { type InvRow, cfgOf, pdfBytes, pdfName } from './module/rechnung/rechnung';
import type { Snapshot, Variant } from './module/rechnung/layout';


interface ConInfo { id: string; name: string; first_day: string; last_day: string; time_zone: string; slug: string; settings: string }
export interface Pay { ref: string; name: string; amount: number; paidMs: number; refundMs: number | null; refundAmount: number | null; live: boolean; status: string; invoices: string[] }
export interface Inv { id: string; number: string; kind: string; issuedMs: number; recipient: string; company: string; vatId: string; ref: string; taxMode: string; taxRate: number; net: number; tax: number; gross: number;
  cancels: string; cancelledBy: string; paidDate: string; sentTo: string; sentMs: number | null; variant: string }
export interface Report {
  con: { id: string; name: string; from: string; to: string; exists: boolean; tz: string; sample: boolean }; variant: Variant; madeMs: number;
  issuer: { name: string; taxNo: string; vatId: string };
  payments: Pay[]; invoices: Inv[];
  sum: { payCount: number; paid: number; refundCount: number; refunded: number; balance: number; openCount: number; open: number; helpers: number; noInvoiceCount: number; noInvoice: number;
    invCount: number; creditCount: number; invGross: number; byTax: { rate: number | null; net: number; tax: number; gross: number }[] };
}

const all = async <T>(env: Env, sql: string, ...b: unknown[]) => (await env.DB.prepare(sql).bind(...b).all<T>()).results;

/** Gruppen für die Auswahl: jede Con, zu der es Zahlungsunterlagen oder Rechnungen gibt (auch gelöschte), mit Summen. */
export async function financeOverview(env: Env) {
  const years = await retentionYears(env);
  return json({ groups: await financeGroups(env), retention: { years, due: await retentionDue(env, years) } });
}
async function financeGroups(env: Env) {
  const pay = await all<{ conId: string; conName: string; count: number; sum: number; toMs: number }>(env, 'SELECT con_id AS conId, con_name AS conName, COUNT(*) AS count, SUM(amount) AS sum, MAX(paid_ms) AS toMs FROM payment_records GROUP BY con_id');
  const inv = await all<{ conId: string; conName: string; count: number; sum: number; toMs: number }>(env, "SELECT con_id AS conId, con_name AS conName, COUNT(*) AS count, SUM(total) AS sum, MAX(issued_ms) AS toMs FROM invoices GROUP BY con_id");
  const live = await all<{ conId: string; conName: string; count: number; sum: number; toMs: number }>(env, "SELECT c.id AS conId, c.name AS conName, COUNT(*) AS count, SUM(COALESCE(g.paid_amount, g.amount_override, g.amount)) AS sum, MAX(g.paid_ms) AS toMs FROM registrations g JOIN cons c ON c.id = g.con_id WHERE g.paid_ms IS NOT NULL AND COALESCE(g.paid_amount, g.amount_override, g.amount) > 0 GROUP BY c.id");
  const sample = isDemo(env);
  const m = new Map<string, { conId: string; conName: string; payments: number; invoices: number; sum: number; toMs: number; exists: boolean; sample: boolean }>();
  const get = (id: string, name: string) => { let g = m.get(id); if (!g) { g = { conId: id, conName: name, payments: 0, invoices: 0, sum: 0, toMs: 0, exists: false, sample }; m.set(id, g); } return g; };
  for (const r of live) { const g = get(r.conId, r.conName); g.payments = r.count; g.sum = r.sum; g.toMs = Math.max(g.toMs, r.toMs || 0); }
  for (const r of pay) { const g = get(r.conId, r.conName); if (!g.payments) { g.payments = r.count; g.sum = r.sum; } g.toMs = Math.max(g.toMs, r.toMs || 0); }
  for (const r of inv) { const g = get(r.conId, r.conName); g.invoices = r.count; g.toMs = Math.max(g.toMs, r.toMs || 0); }
  const exist = new Set((await all<{ id: string }>(env, 'SELECT id FROM cons')).map(c => c.id));
  for (const g of m.values()) g.exists = exist.has(g.conId);
  return [...m.values()].sort((a, b) => b.toMs - a.toMs);
}

/* ---------- Aufbewahrungsfrist: automatisch löschen, wenn eine Frist eingetragen ist ---------- */
const RET_KEY = 'finanz_aufbewahrung';
/** Frist in Jahren (0 = nie automatisch löschen). */
export async function retentionYears(env: Env): Promise<number> {
  const r = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(RET_KEY).first<{ value: string }>();
  try { const y = Number(JSON.parse(r?.value || '{}').years); return Number.isInteger(y) && y >= 1 && y <= 30 ? y : 0; } catch { return 0; }
}
/** Die Frist läuft zum Ende des Kalenderjahres ab: Was im Jahr J ausgestellt bzw. bezahlt wurde, darf nach Ende von J + Frist weg. Liefert das erste Jahr, das noch bleibt. */
const keepFromYear = (years: number, nowMs = Date.now()) => Number(zonedParts(nowMs, 'Europe/Berlin').date.slice(0, 4)) - years;
const YEAR_PAY = "CAST(strftime('%Y', COALESCE(refund_ms, paid_ms) / 1000, 'unixepoch', '+1 hour') AS INTEGER)"; // Zeitzone: Mitteleuropa genügt für die Jahresgrenze
/** Wie viel wäre bei dieser Frist jetzt fällig? */
export async function retentionDue(env: Env, years: number) {
  if (!years) return { invoices: 0, payments: 0, keepFrom: 0 };
  const from = keepFromYear(years);
  const i = await env.DB.prepare('SELECT COUNT(*) AS n FROM invoices WHERE year < ?').bind(from).first<{ n: number }>();
  const p = await env.DB.prepare(`SELECT COUNT(*) AS n FROM payment_records WHERE ${YEAR_PAY} < ?`).bind(from).first<{ n: number }>();
  return { invoices: i?.n ?? 0, payments: p?.n ?? 0, keepFrom: from };
}
/** Zeitgesteuert: abgelaufene Rechnungen und Zahlungsunterlagen löschen – nur, wenn eine Frist eingetragen ist. Rückgabe: wie viele. */
export async function retentionSweep(env: Env, nowMs = Date.now()) {
  const years = await retentionYears(env);
  if (!years) return { invoices: 0, payments: 0 };
  const from = keepFromYear(years, nowMs);
  const [i, p] = await env.DB.batch([
    env.DB.prepare('DELETE FROM invoices WHERE year < ?').bind(from),
    env.DB.prepare(`DELETE FROM payment_records WHERE ${YEAR_PAY} < ?`).bind(from)]);
  return { invoices: i.meta.changes ?? 0, payments: p.meta.changes ?? 0 };
}
export async function financeRetention(env: Env, years: unknown, checkOnly = false) {
  const y = years === '' || years === null || years === undefined ? 0 : Number(years);
  if (!Number.isInteger(y) || y < 0 || y > 30) throw new ApiError(400, 'Bitte eine ganze Zahl von 1 bis 30 Jahren eintragen – oder leer lassen, um nie automatisch zu löschen.');
  if (checkOnly) return json({ ok: true, years: y, due: await retentionDue(env, y) }); // nur zeigen, was bei dieser Frist sofort fällig wäre
  if (y) await env.DB.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').bind(RET_KEY, JSON.stringify({ years: y })).run();
  else await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(RET_KEY).run();
  return json({ ok: true, years: y, due: await retentionDue(env, y) });
}

/** Alle Zahlen einer Con zusammentragen. */
export async function collect(env: Env, conId: string): Promise<Report> {
  const con = await env.DB.prepare('SELECT id, name, first_day, last_day, time_zone, slug, settings FROM cons WHERE id = ?').bind(conId).first<ConInfo>();
  const tz = con?.time_zone || 'Europe/Berlin', day = (ms: number | null) => ms ? zonedParts(ms, tz).date : '';
  // Zahlungen: aufbewahrte (bleiben nach dem Löschen) und noch vorhandene bezahlte Anmeldungen
  const kept = await all<{ id: string; con_name: string; ref: string; name: string; amount: number; paid_ms: number; refund_ms: number | null; refund_amount: number | null }>(env, 'SELECT * FROM payment_records WHERE con_id = ?', conId);
  const live = con ? await all<{ id: string; ref: string; name: string; amount: number; paid_ms: number; refund_ms: number | null; refund_amount: number | null; status: string }>(env,
    `SELECT g.id, COALESCE(NULLIF(json_extract(rs.data, '$.refPrefix'), '') || '-', '') || printf('%04d', g.ref_no) AS ref,
       TRIM(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')) AS name, COALESCE(g.paid_amount, g.amount_override, g.amount) AS amount, g.paid_ms, g.refund_ms, g.refund_amount, g.status
     FROM registrations g LEFT JOIN reg_settings rs ON rs.con_id = g.con_id LEFT JOIN registrants p ON p.registration_id = g.id AND p.sort = 0
     WHERE g.con_id = ? AND g.paid_ms IS NOT NULL AND COALESCE(g.paid_amount, g.amount_override, g.amount) > 0`, conId) : [];
  const invRows = await all<{ id: string; registration_id: string | null; number: string; kind: string; cancels_id: string | null; cancelled_by: string | null; issued_ms: number; con_name: string; data: string; sent_ms: number | null; sent_to: string | null }>(env,
    'SELECT id, registration_id, number, kind, cancels_id, cancelled_by, issued_ms, con_name, data, sent_ms, sent_to FROM invoices WHERE con_id = ? ORDER BY issued_ms, seq', conId);
  if (!kept.length && !live.length && !invRows.length && !con) throw new ApiError(404, 'Zu dieser Con gibt es keine Zahlungsunterlagen oder Rechnungen (mehr).');
  const numOf = new Map(invRows.map(r => [r.id, r.number]));
  const invByReg = new Map<string, string[]>();
  for (const r of invRows) if (r.registration_id) invByReg.set(r.registration_id, [...(invByReg.get(r.registration_id) || []), r.number]);
  const payments: Pay[] = [];
  const seen = new Set<string>();
  for (const r of live) { seen.add(r.id); payments.push({ ref: r.ref, name: r.name, amount: r.amount, paidMs: r.paid_ms, refundMs: r.refund_ms, refundAmount: r.refund_ms ? (r.refund_amount ?? r.amount) : null, live: true, status: r.status, invoices: invByReg.get(r.id) || [] }); }
  for (const r of kept) if (!seen.has(r.id)) payments.push({ ref: r.ref, name: r.name, amount: r.amount, paidMs: r.paid_ms, refundMs: r.refund_ms, refundAmount: r.refund_ms ? (r.refund_amount ?? r.amount) : null, live: false, status: 'deleted', invoices: invByReg.get(r.id) || [] });
  payments.sort((a, b) => a.paidMs - b.paidMs || a.ref.localeCompare(b.ref));
  const invoices: Inv[] = invRows.map(r => {
    const s = JSON.parse(r.data) as Snapshot;
    return { id: r.id, number: r.number, kind: r.kind, issuedMs: r.issued_ms, recipient: s.recipient.name, company: s.recipient.company, vatId: s.recipient.vatId, ref: s.ref, taxMode: s.taxMode, taxRate: s.taxMode === 'rate' ? s.taxRate : 0,
      net: s.net, tax: s.tax, gross: s.gross, cancels: r.cancels_id ? numOf.get(r.cancels_id) || '' : '', cancelledBy: r.cancelled_by ? numOf.get(r.cancelled_by) || '' : '', paidDate: s.paid?.date || '', sentTo: r.sent_to || '', sentMs: r.sent_ms, variant: s.variant };
  });
  const lastSnap = invRows.length ? JSON.parse(invRows[invRows.length - 1].data) as Snapshot : null;
  const issuerRow = await env.DB.prepare("SELECT value FROM settings WHERE key = 'rechnung_aussteller'").first<{ value: string }>();
  let issuer = { name: '', taxNo: '', vatId: '' };
  try { const i = JSON.parse(issuerRow?.value || '{}'); issuer = { name: i.name || '', taxNo: i.taxNo || '', vatId: i.vatId || '' }; } catch { /* leer */ }
  if (lastSnap) issuer = { name: lastSnap.issuer.name, taxNo: lastSnap.issuer.taxNo, vatId: lastSnap.issuer.vatId };
  const open = con ? (await env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(amount_override, amount)), 0) AS s FROM registrations WHERE con_id = ? AND status = 'confirmed' AND helper = 0 AND paid_ms IS NULL AND COALESCE(amount_override, amount) > 0").bind(conId).first<{ n: number; s: number }>())! : { n: 0, s: 0 };
  const helpers = con ? (await env.DB.prepare("SELECT COUNT(*) AS n FROM registrations WHERE con_id = ? AND status = 'confirmed' AND helper = 1").bind(conId).first<{ n: number }>())!.n : 0;
  const paid = payments.reduce((a, p) => a + p.amount, 0), refunds = payments.filter(p => p.refundMs), refunded = refunds.reduce((a, p) => a + (p.refundAmount ?? 0), 0);
  const noInv = payments.filter(p => !p.invoices.length);
  const tax = new Map<string, { rate: number | null; net: number; tax: number; gross: number }>();
  for (const i of invoices) {
    const rate = i.taxMode === 'rate' ? i.taxRate : null, key = String(rate);
    const t = tax.get(key) || { rate, net: 0, tax: 0, gross: 0 }; t.net += i.net; t.tax += i.tax; t.gross += i.gross; tax.set(key, t);
  }
  // Sprache und Schreibweise folgen der Rechnungsausführung der Con (Deutsch, Großbritannien, USA); ohne Con die der letzten Rechnung
  const variant: Variant = con ? cfgOf(con).variant : lastSnap?.variant ?? 'de';
  const days = payments.map(p => day(p.paidMs)).filter(Boolean).sort();
  return {
    con: { id: conId, name: con?.name || kept[0]?.con_name || invRows[0]?.con_name || '', from: con?.first_day || days[0] || '', to: con?.last_day || days[days.length - 1] || '', exists: !!con, tz, sample: isDemo(env) }, variant, madeMs: Date.now(), issuer, payments, invoices,
    sum: { payCount: payments.length, paid, refundCount: refunds.length, refunded, balance: paid - refunded, openCount: open.n, open: open.s, helpers, noInvoiceCount: noInv.length, noInvoice: noInv.reduce((a, p) => a + p.amount, 0),
      invCount: invoices.filter(i => i.kind === 'invoice').length, creditCount: invoices.filter(i => i.kind === 'cancellation').length, invGross: invoices.reduce((a, i) => a + i.gross, 0), byTax: [...tax.values()] },
  };
}

/* ---------- Texte und Schreibweisen je Ausführung (Deutsch, Großbritannien, USA) ---------- */
interface Tx {
  sep: string; dec: string; locale: string; date: (iso: string) => string;
  sample: string; sampleBanner: string; sampleCsv: string; sampleReadme: string; readmeName: string;
  title: string; footer: string; page: string; created: string; deleted: string; none: string; taxRef: string; vatRef: string; open: string;
  secPay: string; secOpen: string; secInv: string; secPayTable: string; secInvTable: string;
  paidRegs: string; received: string; refunds: string; balance: string; openRegs: string; openAmount: string; helpers: string; issued: string; credits: string; invSum: string; noInv: string; taxNet: string; taxTax: string; taxGross: string;
  taxRate: (r: number) => string; noTax: string; withTax: string;
  status: Record<string, string>; invoice: string; credit: string; fileBase: string; names: { summary: string; payments: string; invoices: string; dir: string };
  payHead: string[]; invHead: string[]; payCols: string[]; invCols: string[];
}
const dateDE = (iso: string) => /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.' + iso.slice(0, 4) : iso;
const dateGB = (iso: string) => /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : iso;
const dateUS = (iso: string) => /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(5, 7) + '/' + iso.slice(8, 10) + '/' + iso.slice(0, 4) : iso;
const TX_DE: Tx = {
  sep: ';', dec: ',', locale: 'de-DE', date: dateDE,
  sample: 'MUSTER', sampleBanner: 'MUSTER – Demodaten (erfunden), nicht für das Finanzamt bestimmt', sampleCsv: 'MUSTER – Demodaten, nicht für das Finanzamt',
  sampleReadme: 'MUSTER – Das sind Demodaten aus der Demo-Con (alles erfunden). Sie zeigen nur, wie die Zusammenstellung fürs Finanzamt aussieht, und sind nicht dafür bestimmt.', readmeName: 'LIESMICH-MUSTER.txt',
  title: 'Zusammenstellung fürs Finanzamt', footer: 'Zusammenstellung der Con-Verwaltung aus den gespeicherten Zahlungen und Rechnungen – keine Buchführung, kein Kontoauszug.', page: 'Seite', created: 'Erstellt am',
  deleted: ' · die Con selbst ist gelöscht, es gibt nur die aufbewahrten Unterlagen', none: 'keine', taxRef: 'Steuernummer', vatRef: 'USt-IdNr.', open: 'Noch offen',
  secPay: 'Zahlungseingänge', secOpen: 'Noch offen', secInv: 'Rechnungen', secPayTable: 'Zahlungen', secInvTable: 'Rechnungen',
  paidRegs: 'Bezahlte Anmeldungen', received: 'Eingegangene Zahlungen', refunds: 'Rückzahlungen', balance: 'Saldo (Einnahmen nach Rückzahlungen)', openRegs: 'Anmeldungen mit zugesagtem Platz, noch nicht bezahlt', openAmount: 'Offene Forderungen',
  helpers: 'Helfer (kostenlos dabei)', issued: 'Ausgestellte Rechnungen', credits: 'Stornorechnungen', invSum: 'Summe der Rechnungen (nach Stornos)', noInv: 'Bezahlte Anmeldungen ohne Rechnung', taxNet: 'netto', taxTax: 'Steuer', taxGross: 'brutto',
  taxRate: r => 'Umsatzsteuer ' + String(r).replace('.', ',') + ' %', noTax: 'ohne Umsatzsteuer', withTax: 'mit Umsatzsteuer',
  status: { confirmed: 'Platz zugesagt', pending: 'Zu entscheiden', waitlist: 'Warteliste', ghost: 'Warteliste', cancelled: 'Storniert', deleted: 'gelöscht' }, invoice: 'Rechnung', credit: 'Stornorechnung', fileBase: 'finanzamt',
  names: { summary: 'Uebersicht.pdf', payments: 'Zahlungen.csv', invoices: 'Rechnungen.csv', dir: 'Rechnungen' },
  payHead: ['Con', 'Verwendungszweck (Anmeldenummer)', 'Name', 'Bezahlt am', 'Betrag bezahlt (EUR)', 'Zurückgezahlt am', 'Betrag zurückgezahlt (EUR)', 'Saldo (EUR)', 'Rechnungsnummer', 'Stand der Anmeldung'],
  invHead: ['Rechnungsnummer', 'Art', 'Datum', 'Empfänger', 'Firma', 'USt-IdNr. Empfänger', 'Anmeldenummer', 'Steuerart', 'Steuersatz (%)', 'Netto (EUR)', 'Steuer (EUR)', 'Brutto (EUR)', 'Storno zu Rechnung', 'Storniert durch', 'Bezahlt am', 'Per Mail an'],
  payCols: ['Datum', 'Nr.', 'Name', 'Bezahlt', 'Zurück', 'Rechnung'], invCols: ['Nummer', 'Datum', 'Empfänger', 'Netto', 'Steuer', 'Brutto'],
};
const TX_EN: Tx = {
  sep: ',', dec: '.', locale: 'en-GB', date: dateGB,
  sample: 'SAMPLE', sampleBanner: 'SAMPLE – demo data (made up), not meant for tax purposes', sampleCsv: 'SAMPLE – demo data, not for tax purposes',
  sampleReadme: 'SAMPLE – This is demo data from the demo con (all made up). It only shows what the summary for the tax authorities looks like and is not meant for that purpose.', readmeName: 'README-SAMPLE.txt',
  title: 'Summary for accountant and tax authority', footer: 'Compiled by Con-Verwaltung from the stored payments and invoices – not bookkeeping, not a bank statement.', page: 'Page', created: 'Created on',
  deleted: ' · the con itself is deleted, only the retained records remain', none: 'none', taxRef: 'Tax reference', vatRef: 'VAT reg. no.', open: 'Still open',
  secPay: 'Payments received', secOpen: 'Still open', secInv: 'Invoices', secPayTable: 'Payments', secInvTable: 'Invoices',
  paidRegs: 'Paid registrations', received: 'Payments received', refunds: 'Refunds', balance: 'Balance (income after refunds)', openRegs: 'Registrations with a confirmed place, not yet paid', openAmount: 'Outstanding amounts',
  helpers: 'Helpers (free of charge)', issued: 'Invoices issued', credits: 'Credit notes', invSum: 'Total of invoices (after credit notes)', noInv: 'Paid registrations without an invoice', taxNet: 'net', taxTax: 'tax', taxGross: 'gross',
  taxRate: r => 'VAT ' + r + '%', noTax: 'no VAT', withTax: 'with VAT',
  status: { confirmed: 'Place confirmed', pending: 'To be decided', waitlist: 'Waiting list', ghost: 'Waiting list', cancelled: 'Cancelled', deleted: 'deleted' }, invoice: 'Invoice', credit: 'Credit note', fileBase: 'tax-summary',
  names: { summary: 'Summary.pdf', payments: 'Payments.csv', invoices: 'Invoices.csv', dir: 'Invoices' },
  payHead: ['Con', 'Reference (registration no.)', 'Name', 'Paid on', 'Amount paid (EUR)', 'Refunded on', 'Amount refunded (EUR)', 'Balance (EUR)', 'Invoice number', 'Registration status'],
  invHead: ['Invoice number', 'Type', 'Date', 'Recipient', 'Company', 'Recipient VAT/tax no.', 'Registration no.', 'Tax type', 'Tax rate (%)', 'Net (EUR)', 'Tax (EUR)', 'Gross (EUR)', 'Credit note for invoice', 'Cancelled by', 'Paid on', 'Emailed to'],
  payCols: ['Date', 'No.', 'Name', 'Paid', 'Refund', 'Invoice'], invCols: ['Number', 'Date', 'Recipient', 'Net', 'Tax', 'Gross'],
};
const TX_US: Tx = { ...TX_EN, locale: 'en-US', date: dateUS, taxRef: 'Tax ID', vatRef: 'VAT ID', taxRate: r => 'Tax ' + r + '%', noTax: 'no tax', withTax: 'with tax', credit: 'Credit memo' };
const TX: Record<Variant, Tx> = { de: TX_DE, 'en-GB': TX_EN, 'en-US': TX_US };

/* ---------- CSV (Excel: Deutsch mit Semikolon und Dezimalkomma, Englisch mit Komma und Dezimalpunkt; UTF-8 mit BOM) ---------- */
const money = (x: Tx, c: number | null) => c === null || c === undefined ? '' : (c / 100).toFixed(2).replace('.', x.dec);
const csv = (x: Tx, rows: unknown[][]) => {
  const esc = (v: unknown) => { let t = String(v ?? ''); if (/^[=+\-@]/.test(t) && !/^-?\d+([.,]\d+)?$/.test(t)) t = "'" + t; return new RegExp('[' + x.sep + '"\\n\\r]').test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  return '﻿' + rows.map(r => r.map(esc).join(x.sep)).join('\r\n') + '\r\n';
};
const conCell = (r: Report) => (r.con.sample ? TX[r.variant].sample + ' – ' : '') + r.con.name;
const dayOf = (x: Tx, ms: number | null, tz: string) => ms ? x.date(zonedParts(ms, tz).date) : '';

export function paymentsCsv(r: Report) {
  const x = TX[r.variant], tz = r.con.tz;
  return csv(x, [x.payHead,
    ...r.payments.map(p => [conCell(r), p.ref, p.name, dayOf(x, p.paidMs, tz), money(x, p.amount), dayOf(x, p.refundMs, tz), money(x, p.refundAmount), money(x, p.amount - (p.refundAmount ?? 0)), p.invoices.join(', '), x.status[p.status] || p.status])]);
}
export function invoicesCsv(r: Report) {
  const x = TX[r.variant], tz = r.con.tz;
  return csv(x, [[...(r.con.sample ? [x.sampleCsv] : []), ...x.invHead],
    ...r.invoices.map(i => [...(r.con.sample ? [x.sample] : []), i.number, i.kind === 'cancellation' ? x.credit : x.invoice, dayOf(x, i.issuedMs, tz), i.recipient, i.company, i.vatId, i.ref, i.taxMode === 'rate' ? x.withTax : x.noTax, i.taxMode === 'rate' ? String(i.taxRate).replace('.', x.dec) : '',
      money(x, i.net), money(x, i.tax), money(x, i.gross), i.cancels, i.cancelledBy, x.date(i.paidDate), i.sentTo])]);
}

/* ---------- Übersicht als PDF ---------- */
export function summaryPdf(r: Report): Uint8Array {
  const x = TX[r.variant], eur = (c: number) => new Intl.NumberFormat(x.locale, { style: 'currency', currency: 'EUR' }).format(c / 100);
  const pdf = new Pdf(A4, { title: x.title + ' – ' + r.con.name, author: r.issuer.name || 'Con-Verwaltung' });
  const M = 50, R = A4.w - M, H = A4.h;
  const mark = (pg: Page) => { if (r.con.sample) { pg.text(A4.w / 2, A4.h / 2 + 40, x.sample, { size: 120, bold: true, align: 'center', gray: 0.92 }); pg.text(A4.w / 2, 28, x.sampleBanner, { size: 9, bold: true, align: 'center', gray: 0.3 }); } return pg; };
  let p: Page = mark(pdf.addPage()), y = 60, pageNo = 1;
  const foot = () => p.text(M, H - 28, x.footer, { size: 7, gray: 0.45 });
  const newPage = () => { foot(); p.text(R, H - 28, x.page + ' ' + pageNo, { size: 7, gray: 0.45, align: 'right' }); p = mark(pdf.addPage()); pageNo++; y = 60; };
  const need = (h: number) => { if (y + h > H - 50) newPage(); };
  const h2 = (t: string) => { need(40); y += 22; p.text(M, y, t, { size: 12, bold: true }); y += 6; p.line(M, y, R, y, 0.6, 0.5); };
  const kv = (k: string, v: string, bold = false) => { need(16); y += 15; p.text(M, y, k, { size: 9.5 }); p.text(R, y, v, { size: 9.5, bold, align: 'right' }); };
  p.text(M, y, x.title, { size: 18, bold: true }); y += 22;
  p.text(M, y, r.con.name, { size: 13, bold: true }); y += 16;
  const period = r.con.from ? x.date(r.con.from) + (r.con.to && r.con.to !== r.con.from ? ' – ' + x.date(r.con.to) : '') : '';
  p.text(M, y, [period, r.issuer.name].filter(Boolean).join(' · '), { size: 9.5, gray: 0.4 }); y += 12;
  p.text(M, y, x.created + ' ' + x.date(zonedParts(r.madeMs, r.con.tz).date) + (r.con.exists ? '' : x.deleted), { size: 8.5, gray: 0.4 }); y += 4;
  if (r.issuer.taxNo || r.issuer.vatId) { p.text(M, y + 12, [r.issuer.taxNo && x.taxRef + ' ' + r.issuer.taxNo, r.issuer.vatId && x.vatRef + ' ' + r.issuer.vatId].filter(Boolean).join(' · '), { size: 8.5, gray: 0.4 }); y += 12; }
  const s = r.sum;
  h2(x.secPay);
  kv(x.paidRegs, String(s.payCount)); kv(x.received, eur(s.paid)); kv(x.refunds + ' (' + s.refundCount + ')', '− ' + eur(s.refunded)); kv(x.balance, eur(s.balance), true);
  h2(x.secOpen);
  kv(x.openRegs, String(s.openCount)); kv(x.openAmount, eur(s.open)); kv(x.helpers, String(s.helpers));
  h2(x.secInv);
  kv(x.issued, String(s.invCount)); kv(x.credits, String(s.creditCount)); kv(x.invSum, eur(s.invGross), true);
  kv(x.noInv, s.noInvoiceCount + ' (' + eur(s.noInvoice) + ')');
  if (s.byTax.length) { need(30); y += 8; for (const t of s.byTax) kv((t.rate === null ? x.noTax : x.taxRate(t.rate)) + ': ' + x.taxNet + ' ' + eur(t.net) + ', ' + x.taxTax + ' ' + eur(t.tax), x.taxGross + ' ' + eur(t.gross)); }
  /* Tabellen */
  const table = (title: string, cols: { h: string; w: number; right?: boolean }[], rows: string[][]) => {
    h2(title);
    const head = () => { need(24); y += 16; p.rect(M, y - 11, R - M, 15, 0.92); let cx = M + 3; cols.forEach(c => { p.text(c.right ? cx + c.w - 6 : cx, y, c.h, { size: 8, bold: true, align: c.right ? 'right' : 'left' }); cx += c.w; }); y += 3; };
    if (!rows.length) { need(20); y += 16; p.text(M, y, x.none, { size: 9, gray: 0.4 }); return; }
    head();
    for (const row of rows) {
      const cells = row.map((t, i) => wrap(t, cols[i].w - 8, 8)), lines = Math.max(1, ...cells.map(c => c.length));
      if (y + lines * 10 + 8 > H - 50) { newPage(); head(); }
      y += 12; let cx = M + 3;
      cells.forEach((c, i) => { c.forEach((l, j) => p.text(cols[i].right ? cx + cols[i].w - 6 : cx, y + j * 10, l, { size: 8, align: cols[i].right ? 'right' : 'left' })); cx += cols[i].w; });
      y += (lines - 1) * 10 + 3; p.line(M, y, R, y, 0.25, 0.85);
    }
  };
  const tz = r.con.tz, pc = x.payCols, ic = x.invCols;
  table(x.secPayTable, [{ h: pc[0], w: 58 }, { h: pc[1], w: 62 }, { h: pc[2], w: 130 }, { h: pc[3], w: 62, right: true }, { h: pc[4], w: 62, right: true }, { h: pc[5], w: 116 }],
    r.payments.map(q => [dayOf(x, q.paidMs, tz), q.ref, q.name, eur(q.amount), q.refundAmount ? '− ' + eur(q.refundAmount) : '', q.invoices.join(', ')]));
  table(x.secInvTable, [{ h: ic[0], w: 98 }, { h: ic[1], w: 56 }, { h: ic[2], w: 118 }, { h: ic[3], w: 62, right: true }, { h: ic[4], w: 54, right: true }, { h: ic[5], w: 62, right: true }, { h: '', w: 40 }],
    r.invoices.map(i => [i.number, dayOf(x, i.issuedMs, tz), i.company || i.recipient, eur(i.net), eur(i.tax), eur(i.gross), i.kind === 'cancellation' ? (r.variant === 'de' ? 'Storno' : 'Credit') : i.cancelledBy ? (r.variant === 'de' ? 'storn.' : 'cancel.') : '']));
  foot(); p.text(R, H - 28, x.page + ' ' + pageNo, { size: 7, gray: 0.45, align: 'right' });
  return pdf.build();
}
const b64 = (bytes: Uint8Array) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };

/** Admin: Zusammenstellung einer Con. Die Rechnungs-PDFs kommen einzeln (Signieren kostet Rechenzeit), die Oberfläche packt alles in eine ZIP-Datei. */
export async function financeExport(env: Env, conId: unknown) {
  const r = await collect(env, String(conId ?? ''));
  const x = TX[r.variant];
  return json({ base: fileBase(r), sample: r.con.sample, variant: r.variant, names: x.names, readmeName: x.readmeName, readme: r.con.sample ? x.sampleReadme + '\r\n' : '', con: r.con, sum: r.sum, madeMs: r.madeMs, pdf: b64(summaryPdf(r)), paymentsCsv: paymentsCsv(r), invoicesCsv: invoicesCsv(r),
    invoices: r.invoices.map(i => ({ id: i.id, number: i.number, kind: i.kind })) });
}
/** Admin: PDF einer Rechnung (auch aus einer gelöschten Con). */
export async function financeInvoicePdf(env: Env, id: unknown, origin: string) {
  const row = await env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(String(id ?? '')).first<InvRow>();
  if (!row) throw new ApiError(404, 'Diese Rechnung gibt es nicht (mehr).');
  return json({ name: pdfName(row), pdf: b64(await pdfBytes(env, row, origin)) });
}
export const fileBase = (r: Report) => (r.con.sample ? TX[r.variant].sample + '-' : '') + TX[r.variant].fileBase + '-' + (r.con.name.toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-').replace(/^-+|-+$/g, '') || 'con');
