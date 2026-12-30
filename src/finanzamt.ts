import { currency } from './currency';
import { categories, expenseRows, expenseTotals, LAST_CHANGE, type Expense } from './module/ausgaben/records';
/**
 * Daten für die Steuer (nach einer Con, nur Admins): Zusammenstellung der Zahlungen und Rechnungen einer Con – auch einer Con, die es nicht
 * mehr gibt (Zahlungsunterlagen und Rechnungen bleiben nach dem Löschen stehen). Besteht aus einer Übersicht (PDF), der Liste der Zahlungen (CSV)
 * und der Liste der Rechnungen (CSV); die Rechnungs-PDFs holt die Oberfläche einzeln dazu und packt alles in eine ZIP-Datei.
 * Das ist eine Zusammenstellung der gespeicherten Angaben („bezahlt“ hat die Orga abgehakt), keine Buchführung und kein Kontoauszug.
 */
import type { Env } from './env';
import { type EventRow, paymentParts, receivedOf } from './geldfluss';
import { isDemo } from './demo/demo-basis';
import { ApiError, json } from './http';
import { modulesOf } from './modulkatalog';
import { A4, Pdf, type Page, wrap } from './pdf';
import { type MarginReport, marginReport } from './marge';
import { zonedParts } from './tz';
import { GONE } from './zahlungen';
import { type InvRow, archivedPdf, cancelInvoice, cfgOf, pdfName } from './module/rechnung/rechnung';
import type { Snapshot, Variant } from './module/rechnung/layout';


interface ConInfo { id: string; name: string; first_day: string; last_day: string; time_zone: string; slug: string; settings: string }
/** paidMs: erste Zahlung. parts: jede Zahlung an ihrem Tag, zusammen `amount`. billed: Es gibt eine gültige, nicht stornierte Rechnung. */
export interface Pay { ref: string; name: string; amount: number; paidMs: number; refundMs: number | null; refundAmount: number | null; live: boolean; status: string; invoices: string[]; billed: boolean; parts: { ms: number; amount: number }[] }
export interface Inv {
  lines: Snapshot['lines']; margin?: boolean; addOn?: boolean; groups?: Snapshot['groups']; phase?: string; taxPoint?: string;
  app?: string; gbp?: Snapshot['gbp']; jurisdiction?: string; advanceNumber?: string; id: string; number: string; kind: string; issuedMs: number; issueDate: string; periodFrom: string; periodTo: string; taxNote: string; recipient: string; company: string; vatId: string; ref: string; taxMode: string; taxRate: number; net: number; tax: number; gross: number;
  cancels: string; cancelledBy: string; paidDate: string; sentTo: string; sentMs: number | null; variant: string }
export interface Report {
  currency?: import('./currency').Currency;
  con: { id: string; name: string; from: string; to: string; exists: boolean; tz: string; sample: boolean }; variant: Variant; madeMs: number;
  issuer: { name: string; taxNo: string; vatId: string };
  payments: Pay[]; invoices: Inv[]; expenses: Expense[];
  sum: ReturnType<typeof expenseTotals> & { waived: number; cashBalance: number; payCount: number; paid: number; refundCount: number; refunded: number; balance: number; openCount: number; open: number; helpers: number; noInvoiceCount: number; noInvoice: number;
    invCount: number; creditCount: number; invGross: number; byTax: { rate: number | null; travel?: boolean; net: number; tax: number; gross: number }[] };
}

const all = async <T>(env: Env, sql: string, ...b: unknown[]) => (await env.DB.prepare(sql).bind(...b).all<T>()).results;

/** Gruppen für die Auswahl: jede Con, zu der es Zahlungsunterlagen oder Rechnungen gibt (auch gelöschte), mit Summen. */
export async function financeOverview(env: Env) {
  const years = await retentionYears(env);
  return json({ groups: await financeGroups(env), retention: { years, due: await retentionDue(env, years) } });
}
async function financeGroups(env: Env) {
  const pay = await all<{ conId: string; conName: string; count: number; sum: number; back: number; toMs: number }>(env, `SELECT con_id AS conId, con_name AS conName, COUNT(DISTINCT CASE WHEN EXISTS (SELECT 1 FROM registrations g WHERE g.id = payment_records.registration_id AND g.paid_ms IS NOT NULL AND COALESCE(g.paid_amount, g.amount_override, g.amount) > 0) THEN NULL ELSE COALESCE(registration_id, id) END) AS count, SUM(amount) AS sum, SUM(CASE WHEN refund_ms IS NOT NULL THEN COALESCE(refund_amount, amount) ELSE 0 END) AS back, MAX(paid_ms) AS toMs FROM payment_records WHERE NOT EXISTS (SELECT 1 FROM registrations WHERE registrations.id=payment_records.id AND paid_ms IS NOT NULL) GROUP BY con_id`); // eine Anmeldung zählt einmal, auch mit abgetrennten Rückzahlungen
  const inv = await all<{ conId: string; conName: string; count: number; credits: number; sum: number; toMs: number }>(env, "SELECT con_id AS conId, con_name AS conName, COUNT(*) AS count, SUM(kind = 'cancellation') AS credits, SUM(total) AS sum, MAX(issued_ms) AS toMs FROM invoices GROUP BY con_id");
  const live = await all<{ conId: string; conName: string; count: number; sum: number; back: number; toMs: number }>(env, "SELECT c.id AS conId, c.name AS conName, COUNT(*) AS count, SUM(COALESCE(g.paid_amount, g.amount_override, g.amount)) AS sum, SUM(CASE WHEN g.refund_ms IS NOT NULL THEN COALESCE(g.refund_amount, g.paid_amount, g.amount_override, g.amount) ELSE 0 END) AS back, MAX(g.paid_ms) AS toMs FROM registrations g JOIN cons c ON c.id = g.con_id WHERE g.paid_ms IS NOT NULL AND COALESCE(g.paid_amount, g.amount_override, g.amount) > 0 GROUP BY c.id");
  const sample = isDemo(env);
  const m = new Map<string, { conId: string; conName: string; payments: number; invoices: number; credits: number; sum: number; back: number; toMs: number; exists: boolean; sample: boolean; expenses:number; expensesOff:number; spent:number; lastChange:number }>();
  const get = (id: string, name: string) => { let g = m.get(id); if (!g) { g = { conId: id, conName: name, payments: 0, invoices: 0, credits: 0, sum: 0, back: 0, toMs: 0, exists: false, sample, expenses:0, expensesOff:0, spent:0, lastChange:0 }; m.set(id, g); } return g; };
  for (const r of live) { const g = get(r.conId, r.conName); g.payments = r.count; g.sum = r.sum; g.back = r.back; g.toMs = Math.max(g.toMs, r.toMs || 0); }
  for (const r of pay) { const g = get(r.conId, r.conName); g.payments += r.count; g.sum += r.sum; g.back += r.back; g.toMs = Math.max(g.toMs, r.toMs || 0); }
  for (const r of inv) { const g = get(r.conId, r.conName); g.invoices = r.count; g.credits = r.credits; g.toMs = Math.max(g.toMs, r.toMs || 0); }
  const costs = await all<{id:string;name:string;n:number;off:number;ms:number;spent:number}>(env,`SELECT e.con_id AS id,
    COALESCE(c.name,e.con_name) AS name, COUNT(*) AS n, SUM(cancelled_ms IS NOT NULL) AS off, MAX(${LAST_CHANGE}) AS ms,
    SUM(CASE WHEN paid_date<>'' AND cancelled_ms IS NULL THEN amount ELSE 0 END) AS spent
    FROM expenses e LEFT JOIN (SELECT id,name FROM cons) c ON c.id=e.con_id GROUP BY e.con_id`);
  for (const row of costs) {
    const g = get(row.id,row.name);
    g.expenses=row.n; g.expensesOff=row.off; g.spent=row.spent; g.lastChange=row.ms; g.toMs=Math.max(g.toMs,row.ms);
  }
  for (const row of await all<{id:string;name:string}>(env,`SELECT c.id,c.name FROM cons c WHERE EXISTS
    (SELECT 1 FROM registrants p JOIN registrations g ON g.id=p.registration_id WHERE g.con_id=c.id AND g.status='confirmed' AND p.helper=1)`)) get(row.id,row.name);
  const holds = new Set((await all<{con_id:string}>(env,'SELECT con_id FROM finance_holds')).map(r => r.con_id));
  for (const e of await all<{id:string;name:string;ms:number}>(env,'SELECT e.con_id AS id,COALESCE(c.name,e.con_name) AS name,MAX(recorded_ms) AS ms FROM payment_events e LEFT JOIN cons c ON c.id=e.con_id GROUP BY e.con_id')) {
    if (!m.has(e.id)) get(e.id,e.name || e.id).toMs = e.ms;
  }
  const exist = new Set((await all<{ id: string }>(env, 'SELECT id FROM cons')).map(c => c.id));
  for (const g of m.values()) g.exists = exist.has(g.conId);
  return [...m.values()].map(g => ({ ...g, held: holds.has(g.conId) })).sort((a, b) => b.toMs - a.toMs);
}

/* ---------- Aufbewahrungsfrist: automatisch löschen, wenn eine Frist eingetragen ist ---------- */
export async function financeHold(env: Env, b: Record<string,unknown>) {
  const id = String(b.conId ?? '');
  if (!id || typeof b.held !== 'boolean') throw new ApiError(400,'Ungültige Löschsperre.');
  if (b.held) {
    if (!(await financeGroups(env)).some(g => g.conId === id)) throw new ApiError(404,'Ungültige Löschsperre.');
    await env.DB.prepare('INSERT OR IGNORE INTO finance_holds VALUES(?,?)').bind(id,Date.now()).run();
  } else await env.DB.prepare('DELETE FROM finance_holds WHERE con_id=?').bind(id).run();
  return json({ok:true});
}
const RET_KEY = 'finanz_aufbewahrung';
/** Frist in Jahren (0 = nie automatisch löschen). */
export async function retentionYears(env: Env): Promise<number> {
  const r = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(RET_KEY).first<{ value: string }>();
  try { const y = Number(JSON.parse(r?.value || '{}').years); return Number.isInteger(y) && y >= 1 && y <= 30 ? y : 0; } catch { return 0; }
}
/** Die Frist läuft zum Ende des Kalenderjahres ab: Was im Jahr J ausgestellt bzw. bezahlt wurde, darf nach Ende von J + Frist weg. Liefert das erste Jahr, das noch bleibt. */
const keepFromYear = (years: number, nowMs = Date.now()) => Number(zonedParts(nowMs, 'Europe/Berlin').date.slice(0, 4)) - years;
// Maßgeblich ist die letzte Zahlung: Bei Raten steht in paid_ms nur die erste – sonst verschwänden Unterlagen bis zu ein Jahr zu früh
const YEAR_PAY = `CAST(strftime('%Y', MAX(paid_ms, COALESCE(refund_ms, 0), COALESCE((SELECT MAX(COALESCE(json_extract(e.details, '$.received'), e.recorded_ms))
  FROM payment_events e WHERE e.registration_id = payment_records.id AND e.source = 'change'), 0)) / 1000, 'unixepoch', '+1 hour') AS INTEGER)`; // Zeitzone: Mitteleuropa genügt für die Jahresgrenze
// Keine offenen Ausgaben entfernen. Maßgeblich ist frühestens die letzte Erfassung/Korrektur.
const EXPIRED = `(paid_date<>'' OR cancelled_ms IS NOT NULL) AND con_id NOT IN (SELECT con_id FROM finance_holds)
  AND CAST(MAX(substr(date,1,4),substr(paid_date,1,4),strftime('%Y',${LAST_CHANGE}/1000,'unixepoch','+1 hour')) AS INTEGER) < ?`;
/** Wie viel wäre bei dieser Frist jetzt fällig? */
export async function retentionDue(env: Env, years: number) {
  if (!years) return { invoices: 0, payments: 0, keepFrom: 0 };
  const from = keepFromYear(years);
  const i = await env.DB.prepare('SELECT COUNT(*) AS n FROM invoices WHERE year < ? AND con_id NOT IN (SELECT con_id FROM finance_holds)').bind(from).first<{ n: number }>();
  const p = await env.DB.prepare(`SELECT COUNT(*) AS n FROM payment_records WHERE ${YEAR_PAY} < ? AND ${GONE} AND con_id NOT IN (SELECT con_id FROM finance_holds)`).bind(from).first<{ n: number }>();
  const expenses = await env.DB.prepare(`SELECT COUNT(*) AS n FROM expenses WHERE ${EXPIRED}`).bind(from).first<number>('n');
  return { invoices: i?.n ?? 0, payments: p?.n ?? 0, expenses: expenses || 0, keepFrom: from };
}
/** Zeitgesteuert: abgelaufene Rechnungen und Zahlungsunterlagen löschen – nur, wenn eine Frist eingetragen ist. Rückgabe: wie viele. */
export async function retentionSweep(env: Env, nowMs = Date.now()) {
  const years = await retentionYears(env);
  if (!years) return { invoices: 0, payments: 0 };
  const from = keepFromYear(years, nowMs);
  const [i, p, e] = await env.DB.batch<{n:number}>([
    env.DB.prepare('SELECT COUNT(*) AS n FROM invoices WHERE year < ? AND con_id NOT IN (SELECT con_id FROM finance_holds)').bind(from),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM payment_records WHERE ${YEAR_PAY} < ? AND ${GONE} AND con_id NOT IN (SELECT con_id FROM finance_holds)`).bind(from),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM expenses WHERE ${EXPIRED}`).bind(from),
    env.DB.prepare(`DELETE FROM expenses WHERE ${EXPIRED}`).bind(from),
    env.DB.prepare('DELETE FROM invoices WHERE year < ? AND con_id NOT IN (SELECT con_id FROM finance_holds)').bind(from),
    env.DB.prepare(`DELETE FROM payment_records WHERE ${YEAR_PAY} < ? AND ${GONE} AND con_id NOT IN (SELECT con_id FROM finance_holds)`).bind(from),
    env.DB.prepare(`DELETE FROM payment_events WHERE con_id NOT IN (SELECT con_id FROM finance_holds)
      AND registration_id NOT IN (SELECT id FROM registrations UNION SELECT id FROM payment_records)
      AND registration_id IN (SELECT registration_id FROM payment_events GROUP BY registration_id HAVING MAX(recorded_ms) < ?)`)
      .bind(Date.UTC(from,0,1)-3600000),
    env.DB.prepare(`DELETE FROM margin_records WHERE con_id NOT IN (SELECT con_id FROM finance_holds UNION SELECT id FROM cons UNION SELECT con_id FROM payment_records UNION SELECT con_id FROM expenses)`),
    env.DB.prepare(`DELETE FROM payment_tax_fixed WHERE con_id NOT IN (SELECT con_id FROM finance_holds UNION SELECT id FROM cons UNION SELECT con_id FROM payment_records)`)]);

  return { invoices: Number(i.results[0].n), payments: Number(p.results[0].n), ...(e.results[0].n ? { expenses: e.results[0].n } : {}) };
}
export async function financeRetention(env: Env, years: unknown, checkOnly = false) {
  const y = years === '' || years === null || years === undefined ? 0 : Number(years);
  if (!Number.isInteger(y) || y < 0 || y > 30) throw new ApiError(400, 'Bitte trag eine ganze Zahl von 1 bis 30 Jahren ein oder lass das Feld leer, um nie automatisch zu löschen.');
  if (checkOnly) return json({ ok: true, years: y, due: await retentionDue(env, y) }); // nur zeigen, was bei dieser Frist sofort fällig wäre
  if (y) await env.DB.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').bind(RET_KEY, JSON.stringify({ years: y })).run();
  else await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(RET_KEY).run();
  return json({ ok: true, years: y, due: await retentionDue(env, y) });
}

/** Alle Zahlen einer Con zusammentragen. */
export async function collect(env: Env, conId: string): Promise<Report> {
  const con = await env.DB.prepare('SELECT id, name, first_day, last_day, time_zone, slug, settings FROM cons WHERE id = ?').bind(conId).first<ConInfo>();
  const history = await env.DB.prepare('SELECT con_name,tz,currency FROM payment_events WHERE con_id=? ORDER BY seq DESC LIMIT 1')
    .bind(conId).first<{con_name:string;tz:string;currency:import('./currency').Currency}>();
  const tz = con?.time_zone || history?.tz || 'Europe/Berlin', day = (ms: number | null) => ms ? zonedParts(ms, tz).date : '';
  // Zahlungen: aufbewahrte (bleiben nach dem Löschen) und noch vorhandene bezahlte Anmeldungen
  const kept = await all<{ id: string; currency: import('./currency').Currency; con_name: string; ref: string; name: string; amount: number; paid_ms: number; refund_ms: number | null; refund_amount: number | null; registration_id: string | null; reg_status: string | null }>(env, "SELECT *, (SELECT g.status FROM registrations g WHERE g.id = payment_records.registration_id AND g.status != 'purged') AS reg_status FROM payment_records WHERE con_id = ?", conId);
  const live = con ? await all<{ id: string; currency: import('./currency').Currency; ref: string; name: string; amount: number; paid_ms: number; refund_ms: number | null; refund_amount: number | null; status: string }>(env,
    `SELECT g.id, g.paid_currency AS currency, COALESCE(NULLIF(json_extract(rs.data, '$.refPrefix'), '') || '-', '') || printf('%04d', g.ref_no) AS ref,
       TRIM(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')) AS name, COALESCE(g.paid_amount, g.amount_override, g.amount) AS amount, g.paid_ms, g.refund_ms, g.refund_amount, g.status
     FROM registrations g LEFT JOIN reg_settings rs ON rs.con_id = g.con_id LEFT JOIN registrants p ON p.registration_id = g.id AND p.sort = 0
     WHERE g.con_id = ? AND g.paid_ms IS NOT NULL AND COALESCE(g.paid_amount, g.amount_override, g.amount) > 0`, conId) : [];
  const invRows = await all<{ id: string; registration_id: string | null; number: string; kind: string; cancels_id: string | null; cancelled_by: string | null; issued_ms: number; con_name: string; data: string; sent_ms: number | null; sent_to: string | null }>(env,
    'SELECT id, COALESCE(registration_id,advance_for) AS registration_id, number, kind, cancels_id, cancelled_by, issued_ms, con_name, data, sent_ms, sent_to FROM invoices WHERE con_id = ? ORDER BY issued_ms, seq', conId);
  const expenses = await expenseRows(env,conId), totals = expenseTotals(expenses);
  if (!kept.length && !live.length && !invRows.length && !expenses.length && !con && !history) throw new ApiError(404, 'Zu dieser Con gibt es keine Zahlungsunterlagen oder Rechnungen (mehr).');
  const numOf = new Map(invRows.map(r => [r.id, r.number]));
  const invByReg = new Map<string, string[]>();
  for (const r of invRows) if (r.registration_id) invByReg.set(r.registration_id, [...(invByReg.get(r.registration_id) || []), r.number]);
  // Gültig ist eine Rechnung, die nicht storniert wurde. Raten stehen einzeln da, jede an ihrem Tag (wie in Gewinn & Verlust und EÜR)
  const billed = new Set(invRows.filter(r => r.kind === 'invoice' && !r.cancelled_by && r.registration_id).map(r => r.registration_id!)), events = new Map<string, EventRow[]>();
  for (const e of await all<EventRow>(env, 'SELECT registration_id, paid, paid_ms, recorded_ms, details FROM payment_events WHERE con_id = ? ORDER BY seq', conId)) events.set(e.registration_id, [...(events.get(e.registration_id) || []), e]);
  const partsOf = (r: { id: string; amount: number; paid_ms: number }, live: boolean) => { const list = [...(events.get(r.id) || [])]; if (!live) while (list.length && !list[list.length - 1].paid) list.pop(); return paymentParts(r.amount, r.paid_ms, list); };
  // Nach einer Rückzahlung abgetrennte Zahlungen: die Rechnung, auf der sie standen
  const docs = new Map((await all<{ id: string; doc: string }>(env, "SELECT id, json_extract(layers, '$[0].doc') AS doc FROM payment_tax_fixed WHERE con_id = ? AND json_extract(layers, '$[0].doc') IS NOT NULL", conId)).map(x => [x.id, JSON.parse(x.doc) as string[]]));
  const payments: Pay[] = [];
  const seen = new Set<string>();
  for (const r of live) { seen.add(r.id); payments.push({ ref: r.ref, name: r.name, amount: r.amount, paidMs: r.paid_ms, refundMs: r.refund_ms, refundAmount: r.refund_ms ? (r.refund_amount ?? r.amount) : null, live: true, status: r.status, invoices: invByReg.get(r.id) || [], billed: billed.has(r.id), parts: partsOf(r, true) }); }
  for (const r of kept) if (!seen.has(r.id)) payments.push({ ref: r.ref, name: r.name, amount: r.amount, paidMs: r.paid_ms, refundMs: r.refund_ms, refundAmount: r.refund_ms ? (r.refund_amount ?? r.amount) : null, live: !!r.reg_status, status: r.reg_status || 'deleted', invoices: invByReg.get(r.id) || docs.get(r.id) || [], billed: billed.has(r.id) || docs.has(r.id), parts: partsOf(r, false) });
  payments.sort((a, b) => a.paidMs - b.paidMs || a.ref.localeCompare(b.ref));
  const invoices: Inv[] = invRows.map(r => {
    const s = JSON.parse(r.data) as Snapshot;
    return { app:s.app, lines:s.lines, margin:!!s.margin, addOn:s.addOn, groups:s.groups, phase:s.phase, taxPoint: s.taxPoint || (s.phase === 'advance' && s.paid?.parts ? s.paid.parts.map(p => p.date).join(' / ') : ''), gbp:s.gbp, jurisdiction:s.jurisdiction, advanceNumber:s.advanceNumber,
      id: r.id, number: r.number, kind: r.kind, issuedMs: r.issued_ms, issueDate: s.issueDate, periodFrom: s.periodFrom, periodTo: s.periodTo, taxNote: s.taxNote, recipient: s.recipient.name, company: s.recipient.company, vatId: s.recipient.vatId, ref: s.ref, taxMode: s.taxMode, taxRate: s.taxMode === 'rate' ? s.taxRate : 0,
      net: s.net, tax: s.tax, gross: s.gross, cancels: r.cancels_id ? numOf.get(r.cancels_id) || s.cancels?.number || '' : '', cancelledBy: r.cancelled_by ? numOf.get(r.cancelled_by) || '' : '', paidDate: (s.paid?.parts || (s.paid ? [s.paid] : [])).map(p => p.date).join(' / '), sentTo: r.sent_to || '', sentMs: r.sent_ms, variant: s.variant };
  });
  const units = new Set([...live, ...kept].map(p => p.currency));
  for (const row of invRows) units.add((JSON.parse(row.data) as Snapshot).currency ?? 'EUR');
  if (history) units.add(history.currency);
  for (const e of expenses) units.add(e.currency);
  if (units.size > 1) throw new ApiError(409, 'Unterschiedliche Währungen können nicht zusammengefasst werden.');
  const lastSnap = invRows.length ? JSON.parse(invRows[invRows.length - 1].data) as Snapshot : null;
  const issuerRow = await env.DB.prepare("SELECT value FROM settings WHERE key = 'rechnung_aussteller'").first<{ value: string }>();
  let issuer = { name: '', taxNo: '', vatId: '' };
  try { const i = JSON.parse(issuerRow?.value || '{}'); issuer = { name: i.name || '', taxNo: i.taxNo || '', vatId: i.vatId || '' }; } catch { /* leer */ }
  if (lastSnap) issuer = { name: lastSnap.issuer.name, taxNo: lastSnap.issuer.taxNo, vatId: lastSnap.issuer.vatId };
  // „Preise & Zahlung“ aus: niemand schuldet etwas, auch wenn an alten Anmeldungen noch ein Betrag steht
  const open = con && modulesOf(con).zahlung ? (await env.DB.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(amount_override, amount) - COALESCE(paid_amount,0)), 0) AS s FROM registrations WHERE con_id = ? AND status = 'confirmed' AND helper = 0 AND (paid_ms IS NULL OR paid_amount < COALESCE(amount_override, amount)) AND COALESCE(amount_override, amount) > 0").bind(conId).first<{ n: number; s: number }>())! : { n: 0, s: 0 };
  const helperInfo = con ? await env.DB.prepare(`SELECT COALESCE(SUM(waived),0) AS waived,
    (SELECT COUNT(*) FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE g.con_id = ?1 AND g.status = 'confirmed' AND p.helper = 1) AS n
    FROM registrations WHERE con_id = ?1 AND status = 'confirmed'`).bind(conId).first<{ n: number; waived:number }>() : null;
  const paid = payments.reduce((a, p) => a + p.amount, 0), refunds = payments.filter(p => p.refundMs), refunded = refunds.reduce((a, p) => a + (p.refundAmount ?? 0), 0);
  const noInv = payments.filter(p => !p.billed && p.amount > (p.refundAmount ?? 0)); // voll Zurückgezahltes braucht keine Rechnung mehr
  const tax = new Map<string, { rate: number | null; travel?: boolean; net: number; tax: number; gross: number }>();
  for (const inv of invoices) for (const i of inv.groups ?? [{...inv,rate:inv.taxMode === 'rate' ? inv.taxRate : null}]) {
    const rate = i.rate, travel = !!inv.margin && rate === null, key = travel ? 'reise' : String(rate);
    const t = tax.get(key) || { rate, ...(travel ? { travel } : {}), net: 0, tax: 0, gross: 0 }; t.net += i.net; t.tax += i.tax; t.gross += i.gross; tax.set(key, t);
  }
  // Sprache und Schreibweise folgen der Rechnungsausführung der Con (Deutsch, Großbritannien, USA); ohne Con die der letzten Rechnung
  const variant: Variant = con ? cfgOf(con).variant : lastSnap?.variant ?? 'de';
  const days = payments.flatMap(p => p.parts.map(q => day(q.ms))).filter(Boolean).sort();
  return {
    con: { id: conId, name: con?.name || kept[0]?.con_name || invRows[0]?.con_name || history?.con_name || expenses[0]?.conName || conId, from: con?.first_day || days[0] || '', to: con?.last_day || days[days.length - 1] || '', exists: !!con, tz, sample: isDemo(env) }, currency: units.values().next().value ?? currency(), variant, madeMs: Date.now(), issuer, payments, invoices, expenses,
    sum: { ...totals, cashBalance:paid-refunded-totals.spent, helpers:helperInfo?.n ?? 0, waived:helperInfo?.waived ?? 0,
      payCount: new Set([...live.map(r => r.id), ...kept.map(r => r.registration_id || r.id)]).size, paid, refundCount: refunds.length, refunded, balance: paid - refunded, openCount: open.n, open: open.s, noInvoiceCount: noInv.length, noInvoice: noInv.reduce((a, p) => a + p.amount - (p.refundAmount ?? 0), 0),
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
  payHead: string[]; invHead: string[]; payCols: string[]; invCols: string[]; partHead: string; partText: (i: number, n: number) => string;
}
const dateDE = (iso: string) => /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.' + iso.slice(0, 4) : iso;
const dateGB = (iso: string) => /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : iso;
const dateUS = (iso: string) => /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(5, 7) + '/' + iso.slice(8, 10) + '/' + iso.slice(0, 4) : iso;
const TX_DE: Tx = {
  sep: ';', dec: ',', locale: 'de-DE', date: dateDE,
  sample: 'MUSTER', sampleBanner: 'MUSTER – Demodaten (erfunden), nicht für das Finanzamt bestimmt', sampleCsv: 'MUSTER – Demodaten, nicht für das Finanzamt',
  sampleReadme: 'MUSTER: Das sind Demodaten aus der Demo-Con (alles erfunden). Sie zeigen nur, wie die Zusammenstellung fürs Finanzamt aussieht, und sind nicht dafür bestimmt.', readmeName: 'LIESMICH-MUSTER.txt',
  title: 'Finanzübersicht', footer: 'Con-Verwaltung · Erfasste Beträge der Con · Keine Buchführung, Steuererklärung oder Gewinnermittlung.', page: 'Seite', created: 'Erstellt am',
  deleted: ' · die Con selbst ist gelöscht, es gibt nur die aufbewahrten Unterlagen', none: 'keine', taxRef: 'Steuernummer', vatRef: 'USt-IdNr.', open: 'Noch offen',
  secPay: 'Zahlungseingänge', secOpen: 'Noch offen', secInv: 'Rechnungen', secPayTable: 'Zahlungen', secInvTable: 'Rechnungen',
  paidRegs: 'Bezahlte Anmeldungen', received: 'Eingegangene Zahlungen', refunds: 'Rückzahlungen', balance: 'Saldo (Einnahmen nach Rückzahlungen)', openRegs: 'Anmeldungen mit zugesagtem Platz, noch nicht bezahlt', openAmount: 'Offene Forderungen',
  helpers: 'Helfer (kostenlos dabei)', issued: 'Ausgestellte Rechnungen', credits: 'Stornorechnungen', invSum: 'Summe der Rechnungen (nach Stornos)', noInv: 'Bezahlte Anmeldungen ohne gültige Rechnung (nach Rückzahlungen)', taxNet: 'netto', taxTax: 'Steuer', taxGross: 'brutto',
  taxRate: r => 'Umsatzsteuer ' + String(r).replace('.', ',') + ' %', noTax: 'ohne Umsatzsteuer', withTax: 'mit Umsatzsteuer',
  status: { confirmed: 'Platz zugesagt', pending: 'Zu entscheiden', waitlist: 'Warteliste', ghost: 'Warteliste', cancelled: 'Storniert', deleted: 'gelöscht' }, invoice: 'Rechnung', credit: 'Stornorechnung', fileBase: 'finanzamt',
  names: { summary: 'Uebersicht.pdf', payments: 'Zahlungen.csv', invoices: 'Rechnungen.csv', dir: 'Rechnungen' },
  payHead: ['Con', 'Verwendungszweck (Anmeldenummer)', 'Name', 'Bezahlt am', 'Betrag bezahlt (EUR)', 'Zurückgezahlt am', 'Betrag zurückgezahlt (EUR)', 'Saldo (EUR)', 'Rechnungsnummer', 'Stand der Anmeldung'],
  invHead: ['Rechnungsnummer', 'Art', 'Datum', 'Empfänger', 'Firma', 'USt-IdNr. Empfänger', 'Anmeldenummer', 'Steuerart', 'Steuersatz (%)', 'Netto (EUR)', 'Steuer (EUR)', 'Brutto (EUR)', 'Storno zu Rechnung', 'Storniert durch', 'Bezahlt am', 'Per Mail an'],
  partHead: 'Teilzahlung', partText: (i, n) => i + ' von ' + n,
  payCols: ['Datum', 'Nr.', 'Name', 'Bezahlt', 'Zurück', 'Rechnung'], invCols: ['Nummer', 'Datum', 'Empfänger', 'Netto', 'Steuer', 'Brutto'],
};
const TX_EN: Tx = {
  sep: ',', dec: '.', locale: 'en-GB', date: dateGB,
  sample: 'SAMPLE', sampleBanner: 'SAMPLE – demo data (made up), not meant for tax purposes', sampleCsv: 'SAMPLE – demo data, not for tax purposes',
  sampleReadme: 'SAMPLE – This is demo data from the demo con (all made up). It only shows what the summary for the tax authorities looks like and is not meant for that purpose.', readmeName: 'README-SAMPLE.txt',
  title: 'Financial summary', footer: 'Con-Verwaltung · Recorded amounts only · Not a set of accounts, tax return or statement of profit.', page: 'Page', created: 'Created on',
  deleted: ' · the con itself is deleted, only the retained records remain', none: 'none', taxRef: 'Tax reference', vatRef: 'VAT reg. no.', open: 'Still open',
  secPay: 'Payments received', secOpen: 'Still open', secInv: 'Invoices', secPayTable: 'Payments', secInvTable: 'Invoices',
  paidRegs: 'Paid registrations', received: 'Payments received', refunds: 'Refunds', balance: 'Balance (income after refunds)', openRegs: 'Registrations with a confirmed place, not yet paid', openAmount: 'Outstanding amounts',
  helpers: 'Helpers (free of charge)', issued: 'Invoices issued', credits: 'Credit notes', invSum: 'Total of invoices (after credit notes)', noInv: 'Paid registrations without a valid invoice (after refunds)', taxNet: 'net', taxTax: 'tax', taxGross: 'gross',
  taxRate: r => 'VAT ' + r + '%', noTax: 'no VAT', withTax: 'with VAT',
  status: { confirmed: 'Place confirmed', pending: 'To be decided', waitlist: 'Waiting list', ghost: 'Waiting list', cancelled: 'Cancelled', deleted: 'deleted' }, invoice: 'Invoice', credit: 'Credit note', fileBase: 'tax-summary',
  names: { summary: 'Summary.pdf', payments: 'Payments.csv', invoices: 'Invoices.csv', dir: 'Invoices' },
  payHead: ['Con', 'Reference (registration no.)', 'Name', 'Paid on', 'Amount paid (EUR)', 'Refunded on', 'Amount refunded (EUR)', 'Balance (EUR)', 'Invoice number', 'Registration status'],
  invHead: ['Invoice number', 'Type', 'Date', 'Recipient', 'Company', 'Recipient VAT/tax no.', 'Registration no.', 'Tax type', 'Tax rate (%)', 'Net (EUR)', 'Tax (EUR)', 'Gross (EUR)', 'Credit note for invoice', 'Cancelled by', 'Paid on', 'Emailed to'],
  partHead: 'Instalment', partText: (i, n) => i + ' of ' + n,
  payCols: ['Date', 'No.', 'Name', 'Paid', 'Refund', 'Invoice'], invCols: ['Number', 'Date', 'Recipient', 'Net', 'Tax', 'Gross'],
};
const TX_US: Tx = { ...TX_EN, locale: 'en-US', date: dateUS, taxRef: 'Tax ID', vatRef: 'VAT ID', taxRate: r => 'Tax ' + r + '%', noTax: 'no tax', withTax: 'with tax', credit: 'Credit memo' };
const TX: Record<Variant, Tx> = { de: TX_DE, 'en-GB': TX_EN, 'en-US': TX_US };

/* ---------- CSV (Excel: Deutsch mit Semikolon und Dezimalkomma, Englisch mit Komma und Dezimalpunkt; UTF-8 mit BOM) ---------- */
const money = (x: Tx, c: number | null) => c === null || c === undefined ? '' : (c / 100).toFixed(2).replace('.', x.dec);
const csv = (x: Tx, rows: unknown[][]) => {
  const esc = (v: unknown) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t) && !/^-?\d+([.,]\d+)?$/.test(t)) t = "'" + t; return new RegExp('[' + x.sep + '"\\n\\r]').test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  return '﻿' + rows.map(r => r.map(esc).join(x.sep)).join('\r\n') + '\r\n';
};
const conCell = (r: Report) => (r.con.sample ? TX[r.variant].sample + ' – ' : '') + r.con.name;
const dayOf = (x: Tx, ms: number | null, tz: string) => ms ? x.date(zonedParts(ms, tz).date) : '';

const receiptPath = (e: Expense, de:boolean) => e.receipt ? (de ? 'Belege/' : 'Receipts/') + e.id + '.' + e.receipt : '';
function expenseStatus(e:Expense,de:boolean) {
  if (e.cancelledMs) return de ? 'Storniert' : 'Cancelled';
  return e.paidDate ? (de ? 'Bezahlt' : 'Paid') : (de ? 'Offen' : 'Open');
}
function expensesCsv(r: Report) {
  const x = TX[r.variant], de = r.variant === 'de';
  const iso = (ms: number | null) => ms ? new Date(ms).toISOString() : '';
  return csv(x,[de ? ['Con','Belegdatum','Belegnummer','Empfänger','Kategorie','Notiz','Betrag','davon Umsatzsteuer','davon für Übernachtungsgäste eingekauft','Währung','Status','Bezahlt am','Im Saldo als Ausgabe','Erfasst (UTC)','Zahlung erfasst (UTC)','Storniert (UTC)','Stornogrund','Belegdatei','SHA-256']
    : ['Convention','Document date','Reference','Payee','Category','Note','Amount','VAT included','Bought in for overnight guests','Currency','Status','Paid on','Included in paid costs','Recorded (UTC)','Payment recorded (UTC)','Cancelled (UTC)','Reason','Receipt file','SHA-256'],
    ...r.expenses.map(e => [conCell(r),x.date(e.date),e.number,e.payee,categories[e.category][de?0:1],e.note,money(x,e.amount),e.tax ? money(x,e.tax) : '',e.travel ? money(x,e.travel) : '',e.currency,
      expenseStatus(e,de),x.date(e.paidDate),money(x,e.paidDate && !e.cancelledMs ? e.amount : 0),iso(e.createdMs),iso(e.paidRecordedMs),
      iso(e.cancelledMs),e.cancelReason,e.gone ? (de ? 'ausgelagert' : 'moved out') : receiptPath(e,de),e.hash])]);
}

/** Eine Zeile je Geldbewegung: Raten einzeln, dann hat auch die Rückzahlung ihre eigene Zeile. Bei nur einer Zahlung steht beides zusammen. Die Spaltensummen sind immer dieselben. */
const moves = (p: Pay): { ms: number | null; amount: number | null; refundMs: number | null; refund: number | null; part: number }[] => p.parts.length < 2
  ? [{ ms: p.parts[0]?.ms ?? p.paidMs, amount: p.amount, refundMs: p.refundMs, refund: p.refundAmount, part: 0 }]
  : [...p.parts.map((q, i) => ({ ms: q.ms, amount: q.amount, refundMs: null, refund: null, part: i + 1 })), ...(p.refundMs ? [{ ms: null, amount: null, refundMs: p.refundMs, refund: p.refundAmount, part: 0 }] : [])];
export function paymentsCsv(r: Report) {
  const x = TX[r.variant], tz = r.con.tz;
  return csv(x, [[...x.payHead.map(h => h.replace('(EUR)', '(' + (r.currency ?? 'EUR') + ')')), x.partHead],
    ...r.payments.flatMap(p => moves(p).map(m => [conCell(r), p.ref, p.name, dayOf(x, m.ms, tz), money(x, m.amount), dayOf(x, m.refundMs, tz), money(x, m.refund), money(x, (m.amount ?? 0) - (m.refund ?? 0)), p.invoices.join(', '), x.status[p.status] || p.status, m.part ? x.partText(m.part, p.parts.length) : '']))]);
}
/** Interne Kürzel im deutschen Export ausgeschrieben */
const PHASE_DE: Record<string, string> = { regular: 'Rechnung', advance: 'Anzahlung', final: 'Schlussrechnung' }, EVENT_DE: Record<string, string> = { opening: 'Anfangsstand', change: 'Änderung' };
/** Mehrere Zahlungstage („2025-08-03 / 2026-03-04“) in der Schreibweise des Exports. */
const dates = (x: (typeof TX)[Variant], s: string) => s.split(' / ').map(d => x.date(d)).join(' / ');
export function invoicesCsv(r: Report) {
  const x = TX[r.variant], tz = r.con.tz;
  return csv(x, [[...(r.con.sample ? [x.sampleCsv] : []), ...x.invHead.map(h => h.replace('(EUR)', '(' + (r.currency ?? 'EUR') + ')')),
    ...(r.variant === 'de' ? ['Leistung von', 'Leistung bis', 'Steuerhinweis'] : ['Service from', 'Service to', 'Tax note']),
    ...(r.variant === 'de' ? ['Phase','Anzahlung','Steuerzeitpunkt','Steuergebiet','Steuer (GBP)','GBP-Kurs','Kursdatum','Quelle','App-Version'] : ['Phase','Advance','Tax point','Jurisdiction','VAT (GBP)','GBP rate','Rate date','Source','App version'])],
    ...r.invoices.map(i => [...(r.con.sample ? [x.sample] : []), i.number, i.kind === 'cancellation' ? x.credit : x.invoice, i.issueDate ? x.date(i.issueDate) : dayOf(x, i.issuedMs, tz), i.recipient, i.company, i.vatId, i.ref, i.taxMode === 'rate' ? x.withTax : x.noTax, i.taxMode === 'rate' ? (i.groups ?? [{rate:i.taxRate}]).filter(g=>g.rate !== null).map(g=>String(g.rate).replace('.',x.dec)).join(' / ') : '',
      money(x, i.net), money(x, i.tax), money(x, i.gross), i.cancels, i.cancelledBy, dates(x, i.paidDate), i.sentTo, x.date(i.periodFrom), x.date(i.periodTo), i.taxNote, r.variant === 'de' ? PHASE_DE[i.phase || 'regular'] || i.phase : i.phase || 'regular', i.advanceNumber, dates(x, i.taxPoint || ''), i.jurisdiction,
      i.gbp ? money(x,i.gbp.amount) : '', String(i.gbp?.rate ?? '').replace('.',x.dec), x.date(i.gbp?.date || ''), i.gbp?.source, i.app])]);
}

function positionsCsv(r: Report) {
  const x = TX[r.variant];
  return csv(x,[r.variant === 'de' ? ['Nummer','Position','Beschreibung','Menge','Einzelpreis brutto','Satz (%)','Netto','Steuer','Brutto','Währung','Gebuchte Tage bzw. Nächte']
    : ['Number','Item','Description','Quantity','Unit gross','Rate (%)','Net','Tax','Gross','Currency','Booked days or nights'],
    ...r.invoices.flatMap(i=>i.lines.map((l,n)=>[i.number,n+1,l.desc,l.qty,money(x,l.unit),
      String(l.rate ?? (i.taxMode==='rate'&&!i.margin?i.taxRate:'')).replace('.',x.dec),money(x,l.net ?? null),money(x,l.tax ?? null),money(x,i.addOn ? l.total + (l.tax ?? 0) : l.total),r.currency,l.serviceDays?.map(d => x.date(d)).join(', ')]))]);
}
async function eventsCsv(env: Env,r: Report) {
  const x = TX[r.variant], tz = r.con.tz;
  const rows = await all<{seq:number;registration_id:string;recorded_ms:number;source:string;paid:number;refunded:number;currency:string;paid_ms:number|null;refund_ms:number|null;ref:string;details:string|null}>(env,
    'SELECT * FROM payment_events WHERE con_id=? ORDER BY seq',r.con.id);
  const last = new Map<string,{paid:number;refunded:number;paid_ms:number|null}>();
  const iso = (ms:number|null) => ms ? new Date(ms).toISOString() : '';
  // Zu viel Gezahltes ging zurück bzw. diese Rückzahlung war falsch eingetragen und ist aufgehoben
  const what = (d: { back?: number; undo?: { refunded: number } }) => d.undo ? (r.variant === 'de' ? 'Rückzahlung vom ' + dayOf(x,d.undo.refunded,tz) + ' aufgehoben' : 'Refund of ' + dayOf(x,d.undo.refunded,tz) + ' reversed')
    : d.back ? (r.variant === 'de' ? 'Zurückgezahlt am ' : 'Refunded on ') + dayOf(x,d.back,tz) : undefined;
  return csv(x,[r.variant==='de' ? ['Nr.','Anmeldung','Referenz','Erfasst (UTC)','Art','Bezahlt am','Erstattet am','Zahlung Änderung','Erstattung Änderung','Bezahlt','Erstattet','Währung','Zahlungsweg','Buchungsreferenz']
    : ['No.','Registration','Reference','Recorded (UTC)','Type','Paid on','Refunded on','Payment change','Refund change','Paid','Refunded','Currency','Payment method','Payment reference'],
    ...rows.map(e=>{
      const details = JSON.parse(e.details || '{}');
      const prev = last.get(e.registration_id);
      last.set(e.registration_id,e);
      // paid_ms ist der Tag der ersten Zahlung. „Bezahlt am“ nennt den Tag dieser einen Zahlung und bleibt leer, wenn sich nur etwas anderes geändert hat
      const more = e.paid > (prev?.paid ?? 0), moved = !!e.paid && e.paid_ms !== (prev?.paid_ms ?? null);
      const less = e.paid < (prev?.paid ?? 0); // eine Berichtigung nach unten ist kein Eingang, ihr Tag zählt nicht
      const on = (!more && !moved) || less ? null : receivedOf(e.details) ?? (moved || !prev?.paid ? e.paid_ms : e.recorded_ms);
      return [e.seq,e.registration_id,e.ref,iso(e.recorded_ms),r.variant === 'de' ? EVENT_DE[e.source] || e.source : e.source,dayOf(x,on,tz),dayOf(x,e.refund_ms,tz),
        e.source==='opening'?'':money(x,e.paid-(prev?.paid??0)), e.source==='opening'?'':money(x,e.refunded-(prev?.refunded??0)),
        money(x,e.paid),money(x,e.refunded),e.currency,details.method,details.reference || what(details)];
    })]);
}

/* ---------- Übersicht als PDF ---------- */
export function summaryPdf(r: Report): Uint8Array {
  const x = TX[r.variant], eur = (c: number) => new Intl.NumberFormat(x.locale, { style: 'currency', currency: r.currency ?? 'EUR' }).format(c / 100);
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
  p.text(M, y, [period, r.issuer.name, r.currency ?? 'EUR'].filter(Boolean).join(' · '), { size: 9.5, gray: 0.4 }); y += 12;
  p.text(M, y, x.created + ' ' + x.date(zonedParts(r.madeMs, r.con.tz).date) + (r.con.exists ? '' : x.deleted), { size: 8.5, gray: 0.4 }); y += 4;
  if (r.issuer.taxNo || r.issuer.vatId) { p.text(M, y + 12, [r.issuer.taxNo && x.taxRef + ' ' + r.issuer.taxNo, r.issuer.vatId && x.vatRef + ' ' + r.issuer.vatId].filter(Boolean).join(' · '), { size: 8.5, gray: 0.4 }); y += 12; }
  const s = r.sum, de = r.variant === 'de';
  y+=16;
  p.rect(M,y,R-M,46,0.93);
  const tiles = [[de?'Nach Rückzahlungen':'After refunds',s.balance], [de?'Bezahlte Ausgaben':'Paid expenses',s.spent],
    [de?'Saldo der Zahlungen':'Cash balance',s.cashBalance]] as const;
  tiles.forEach(([label,value],i)=>{
    const left=M+9+i*(R-M)/3;
    p.text(left,y+14,label,{size:9,gray:0.32});
    p.text(left,y+34,eur(value),{size:12,bold:true});
  });
  y+=60;
  p.text(M,y,de?'Nur erfasste Zahlungen. Offene Posten, erlassene Beiträge und Rechnungssummen zählen nicht zum Saldo.'
    :'Recorded payments only. Open items, waived fees and invoice totals are not added to the balance.',{size:8,gray:0.35});
  h2(x.secPay);
  kv(x.paidRegs, String(s.payCount)); kv(x.received, eur(s.paid)); kv(x.refunds + ' (' + s.refundCount + ')', '− ' + eur(s.refunded)); kv(x.balance, eur(s.balance), true);
  h2(de?'Bezahlte Ausgaben nach Kategorie':'Paid expenses by category');
  for (const key of Object.keys(categories) as Expense['category'][]) {
    if (s.byCategory[key]) kv(categories[key][de?0:1],eur(s.byCategory[key]!));
  }
  kv(de?'Ausgaben gesamt':'Total expenses',eur(s.spent),true);
  h2(x.secOpen);
  if (r.con.exists) kv(x.openAmount+' ('+s.openCount+')',eur(s.open));
  kv(de?'Offene Ausgaben':'Unpaid expenses',eur(s.outstanding));
  if (s.helpers || s.byCategory.helpers) {
    h2(de?'Helfer':'Volunteers');
    if (s.helpers) {
      kv(de?'Kostenlose Helfer (Personen)':'Free volunteers (people)',String(s.helpers));
      kv(de?'Reguläre Beiträge (Vergleichswert, keine Ausgabe)':'Regular fees (reference only, not an expense)',eur(s.waived));
    }
    kv(de?'Bezahlte Helferkosten (bereits in Ausgaben enthalten)':'Paid volunteer costs (already included in expenses)',eur(s.byCategory.helpers||0));
  }
  h2(x.secInv);
  kv(x.issued, String(s.invCount)); kv(x.credits, String(s.creditCount)); kv(x.invSum, eur(s.invGross), true);
  kv(x.noInv, s.noInvoiceCount + ' (' + eur(s.noInvoice) + ')');
  if (s.byTax.length) { need(30); y += 8; for (const t of s.byTax) if (t.travel) kv(de ? 'Reiseleistungen (Margenbesteuerung, Steuer nicht ausgewiesen)' : 'Travel services (margin scheme, VAT not shown)', x.taxGross + ' ' + eur(t.gross)); else kv((t.rate === null ? x.noTax : x.taxRate(t.rate)) + ': ' + x.taxNet + ' ' + eur(t.net) + ', ' + x.taxTax + ' ' + eur(t.tax), x.taxGross + ' ' + eur(t.gross)); }
  /* Tabellen */
  const table = (title: string, cols: { h: string; w: number; right?: boolean }[], rows: string[][]) => {
    if (!rows.length) return;
    newPage();
    h2(title);
    const head = () => { need(24); y += 16; p.rect(M, y - 11, R - M, 15, 0.92); let cx = M + 3; cols.forEach(c => { p.text(c.right ? cx + c.w - 6 : cx, y, c.h, { size: 8, bold: true, align: c.right ? 'right' : 'left' }); cx += c.w; }); y += 3; };
    head();
    for (const row of rows) {
      const cells = row.map((t, i) => wrap(t, cols[i].w - 8, 8)), lines = Math.max(1, ...cells.map(c => c.length));
      if (y + lines * 10 + 8 > H - 50) { newPage(); h2(title); head(); }
      y += 12; let cx = M + 3;
      cells.forEach((c, i) => { c.forEach((l, j) => p.text(cols[i].right ? cx + cols[i].w - 6 : cx, y + j * 10, l, { size: 8, align: cols[i].right ? 'right' : 'left' })); cx += cols[i].w; });
      y += (lines - 1) * 10 + 3; p.line(M, y, R, y, 0.25, 0.85);
    }
  };
  const tz = r.con.tz, pc = x.payCols, ic = x.invCols;
  table(x.secPayTable, [{ h: pc[0], w: 58 }, { h: pc[1], w: 62 }, { h: pc[2], w: 130 }, { h: pc[3], w: 62, right: true }, { h: pc[4], w: 62, right: true }, { h: pc[5], w: 116 }],
    r.payments.flatMap(q => moves(q).map(m => [dayOf(x, m.ms ?? m.refundMs, tz), q.ref, q.name, m.amount === null ? '' : eur(m.amount), m.refund ? '− ' + eur(m.refund) : '', q.invoices.join(', ')])));
  table(de?'Ausgaben (inkl. offener und stornierter Belege)':'Expenses (including open and cancelled items)',[
    {h:pc[0],w:56},{h:de?'Beleg':'Reference',w:90},{h:de?'Empfänger':'Payee',w:109},
    {h:de?'Kategorie':'Category',w:95},{h:'Status',w:60},{h:de?'Betrag':'Amount',w:80,right:true}],
    r.expenses.map(e=>[x.date(e.date),e.number,e.payee,categories[e.category][de?0:1],expenseStatus(e,de),eur(e.amount)]));
  table(x.secInvTable, [{ h: ic[0], w: 98 }, { h: ic[1], w: 56 }, { h: ic[2], w: 118 }, { h: ic[3], w: 62, right: true }, { h: ic[4], w: 54, right: true }, { h: ic[5], w: 62, right: true }, { h: '', w: 40 }],
    r.invoices.map(i => [i.number, i.issueDate ? x.date(i.issueDate) : dayOf(x, i.issuedMs, tz), i.company || i.recipient, eur(i.net), eur(i.tax), eur(i.gross), i.kind === 'cancellation' ? (r.variant === 'de' ? 'Storno' : 'Credit') : i.cancelledBy ? (r.variant === 'de' ? 'storn.' : 'cancel.') : '']));
  foot(); p.text(R, H - 28, x.page + ' ' + pageNo, { size: 7, gray: 0.45, align: 'right' });
  return pdf.build();
}
/** Abrechnung der Marge als Tabelle: eine Zeile je Anmeldung, dazu die Summe (Aufzeichnungen nach § 25 Abs. 5 UStG, § 23 Abs. 9 UStG 1994). */
export function marginCsv(r: MarginReport, variant: Variant, conName: string, sample: boolean) {
  const x = TX[variant], de = variant === 'de', m = (n: number | undefined) => n === undefined ? '' : money(x, n), part = de ? ['geplant', 'tatsächlich'] : ['planned', 'actual'];
  const head = de ? ['Con', 'Anmeldung', 'Übernachtungsgäste', 'Preis der Reiseleistung', ...part.flatMap(p => ['Einkauf ' + p, 'Marge ' + p, 'Bemessungsgrundlage ' + p, 'Umsatzsteuer ' + p]), 'Änderung der Bemessungsgrundlage', 'Änderung der Umsatzsteuer', 'Steuersatz (%)']
    : ['Convention', 'Registration', 'Overnight guests', 'Price of travel service', ...part.flatMap(p => ['Purchase cost ' + p, 'Margin ' + p, 'Taxable amount ' + p, 'VAT ' + p]), 'Change in taxable amount', 'Change in VAT', 'Rate (%)'];
  const row = (ref: string, guests: number, q: { plan: MarginReport['plan']; real: MarginReport['real'] }) => [(sample ? x.sample + ' – ' : '') + conName, ref, guests, m(q.plan.price), ...[q.plan, q.real].flatMap(z => [m(z?.cost), m(z?.margin), m(z?.base), m(z?.tax)]),
    q.real ? m(q.real.base - q.plan.base) : '', q.real ? m(q.real.tax - q.plan.tax) : '', String(r.rate).replace('.', x.dec)];
  return csv(x, [head, ...r.rows.map(q => row(q.ref, q.guests, q)), row(de ? 'Summe' : 'Total', r.guests, r)]);
}
export const marginFile = (variant: Variant) => variant === 'de' ? 'Margen-Abrechnung.csv' : 'Margin-statement.csv';
const b64 = (bytes: Uint8Array) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };

/** Admin: Zusammenstellung einer Con. Die Rechnungs-PDFs kommen einzeln (Signieren kostet Rechenzeit), die Oberfläche packt alles in eine ZIP-Datei. */
export async function financeExport(env: Env, conId: unknown) {
  const r = await collect(env, String(conId ?? ''));
  const x = TX[r.variant], margin = await marginReport(env, r.con.id);
  return json({ base: fileBase(r), sample: r.con.sample, variant: r.variant, currency: r.currency, names: x.names, readmeName: x.readmeName, readme: r.con.sample ? x.sampleReadme + '\r\n' : '', con: r.con, sum: r.sum, madeMs: r.madeMs, pdf: b64(summaryPdf(r)), eventsCsv: await eventsCsv(env,r), positionsCsv: positionsCsv(r), paymentsCsv: paymentsCsv(r), invoicesCsv: invoicesCsv(r),
    expensesCsv: r.expenses.length ? expensesCsv(r) : '', ...(margin ? { marginFile: marginFile(r.variant), marginCsv: marginCsv(margin, r.variant, r.con.name, r.con.sample) } : {}),
    receipts: r.expenses.filter(e=>e.receipt && !e.gone).map(e=>({id:e.id,path:receiptPath(e,r.variant==='de'),hash:e.hash,createdMs:e.createdMs})),
    invoices: r.invoices.map(i => ({ id: i.id, number: i.number, kind: i.kind })) });
}
/** Admin: PDF einer Rechnung (auch aus einer gelöschten Con). */
export async function financeInvoicePdf(env: Env, id: unknown, origin: string) {
  const row = await env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(String(id ?? '')).first<InvRow>();
  if (!row) throw new ApiError(404, 'Diese Rechnung gibt es nicht (mehr).');
  const file = await archivedPdf(env,row,origin);
  return json({ name: pdfName(row), pdf: b64(file.pdf), sha256:file.sha256, archivedMs:file.archived_ms, reconstructed: !JSON.parse(row.data).phase });
}
/** Rechnungen einer gelöschten Con: Die Verwaltung der Con gibt es nicht mehr, ansehen und berichtigen muss trotzdem gehen. */
export async function financeInvoices(env: Env, conId: unknown) {
  const rows = await all<{ id: string; number: string; kind: string; total: number; recipient: string; issued_ms: number; cancelled_by: string | null; date: string; currency: string | null }>(env,
    "SELECT id, number, kind, total, recipient, issued_ms, cancelled_by, json_extract(data, '$.issueDate') AS date, json_extract(data, '$.currency') AS currency FROM invoices WHERE con_id = ? ORDER BY issued_ms DESC, seq DESC", String(conId ?? ''));
  return json({ invoices: rows.map(r => ({ id: r.id, number: r.number, kind: r.kind, total: r.total, recipient: r.recipient, date: r.date, cancelled: !!r.cancelled_by })) });
}
/** Stornorechnung zu einer Rechnung, deren Con schon gelöscht ist (sonst geht das in der Verwaltung der Con). */
export async function financeCancel(env: Env, id: unknown) {
  const row = await env.DB.prepare('SELECT con_id, con_name FROM invoices WHERE id = ?').bind(String(id ?? '')).first<{ con_id: string; con_name: string }>();
  if (!row) throw new ApiError(404, 'Diese Rechnung gibt es nicht (mehr).');
  if (await env.DB.prepare('SELECT 1 AS x FROM cons WHERE id = ?').bind(row.con_id).first()) throw new ApiError(409, 'Diese Con gibt es noch. Bitte storniere die Rechnung in ihrer Verwaltung.');
  const tz = await env.DB.prepare('SELECT tz FROM payment_events WHERE con_id = ? ORDER BY seq DESC LIMIT 1').bind(row.con_id).first<string>('tz');
  const r = await cancelInvoice(env, { id: row.con_id, name: row.con_name, time_zone: tz || 'Europe/Berlin' }, String(id));
  return json({ ok: true, id: r.id, number: r.number }, 201);
}
export const fileBase = (r: Report) => (r.con.sample ? TX[r.variant].sample + '-' : '') + TX[r.variant].fileBase + '-' + (r.con.name.toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-').replace(/^-+|-+$/g, '') || 'con');
