import type { Env } from '../../env';
import type { Currency } from '../../currency';
import { ApiError, json } from '../../http';

export const categories = {
  venue: ['Unterkunft und Miete', 'Accommodation and rent'], food: ['Verpflegung', 'Meals'],
  helpers: ['Helferkosten', 'Volunteer costs'], travel: ['Fahrtkosten', 'Travel'],
  materials: ['Material', 'Supplies'], insurance: ['Versicherung', 'Insurance'], vat: ['Umsatzsteuer ans Finanzamt', 'VAT paid to the tax office'], other: ['Sonstiges', 'Other'],
};
export interface Expense {
  id: string; conName: string; date: string; category: keyof typeof categories; number: string; payee: string; note: string;
  amount: number; tax: number; travel: number; currency: Currency; paidDate: string; createdMs: number; paidRecordedMs: number | null;
  cancelledMs: number | null; cancelReason: string; receipt: string; hash: string;
  /** 1: Den Beleg gab es, die Datei liegt aber nicht mehr in der Datenbank (ausgelagert). Dateiart und Prüfsumme bleiben als Nachweis. */
  gone: number;
}
export async function expenseRows(env: Env, conId: string) {
  return (await env.DB.prepare(`SELECT id, con_name AS conName, date, category, number, payee, note, amount, tax, travel, currency,
    paid_date AS paidDate, created_ms AS createdMs, paid_recorded_ms AS paidRecordedMs,
    cancelled_ms AS cancelledMs, cancel_reason AS cancelReason, receipt, receipt_hash AS hash,
    (receipt<>'' AND NOT EXISTS (SELECT 1 FROM expense_files f WHERE f.expense_id=expenses.id)) AS gone
    FROM expenses WHERE con_id=? ORDER BY date DESC, created_ms DESC, id`).bind(conId).all<Expense>()).results;
}

export function expenseTotals(rows: Expense[]) {
  const byCategory: Partial<Record<Expense['category'], number>> = {};
  let spent = 0, outstanding = 0;
  for (const e of rows) {
    if (e.cancelledMs !== null) continue;
    if (!e.paidDate) { outstanding += e.amount; continue; }
    spent += e.amount;
    byCategory[e.category] = (byCategory[e.category] || 0) + e.amount;
  }
  return { spent, outstanding, byCategory };
}

export async function expenseFile(env: Env, conId: string, id: string) {
  const r = await env.DB.prepare(`SELECT f.content AS base64, e.receipt AS ext FROM expenses e
    JOIN expense_files f ON e.id=f.expense_id WHERE e.con_id=? AND e.id=?`).bind(conId,id).first<{base64:string;ext:string}>();
  if (!r) throw new ApiError(404,'Beleg nicht gefunden.');
  return r;
}

/** Nur die Dateien entfernen, die Ausgaben bleiben. items: { id, hash } der eben heruntergeladenen Belege; passt die Prüfsumme nicht, bleibt der Beleg. */
export async function removeReceipts(env: Env, conId: string, b: Record<string, unknown>) {
  const items = b.items;
  if (b.confirm !== true || !Array.isArray(items) || !items.length || items.length > RECEIPTS_AT_ONCE ||
    !items.every(i => i && typeof i.id === 'string' && i.id.length <= 60 && typeof i.hash === 'string' && /^[0-9a-f]{64}$/.test(i.hash))) throw new ApiError(400,'Ungültige Anfrage.');
  if (await env.DB.prepare('SELECT 1 FROM finance_holds WHERE con_id=?').bind(conId).first()) throw new ApiError(409,'Für diese Con ist eine Löschsperre gesetzt (Einstellungen › Daten fürs Finanzamt). Die Belege bleiben deshalb hier.');
  const result = await env.DB.prepare(`DELETE FROM expense_files WHERE expense_id IN (
    SELECT e.id FROM json_each(?1) j JOIN expenses e ON e.id=json_extract(j.value,'$.id') AND e.receipt_hash=json_extract(j.value,'$.hash')
    WHERE e.con_id=?2 AND NOT EXISTS (SELECT 1 FROM finance_holds WHERE con_id=?2))`).bind(JSON.stringify(items.map(i => ({ id: i.id, hash: i.hash }))),conId).run();
  if (!result.meta.changes) throw new ApiError(409,'Diese Belege sind schon entfernt oder haben sich geändert. Bitte neu laden.');
  return json({ removed: result.meta.changes });
}
/** So viele Belege gehen höchstens in eine ZIP-Datei (je bis 1 MiB, der Browser packt sie im Arbeitsspeicher). */
export const RECEIPTS_AT_ONCE = 100;

// Explizites Entfernen nach der Aufbewahrung, nicht bei Storno, Abschalten oder Löschen einer Con.
export const LAST_CHANGE = 'MAX(created_ms, COALESCE(paid_recorded_ms,0), COALESCE(cancelled_ms,0))';
export async function deleteExpenseArchive(env: Env, b: Record<string, unknown>) {
  if (b.confirm !== true || !Number.isSafeInteger(b.count) || !Number.isSafeInteger(b.lastChange)) throw new ApiError(400,'Ungültige Anfrage.');
  const result = await env.DB.prepare(`DELETE FROM expenses WHERE con_id=?1
    AND NOT EXISTS (SELECT 1 FROM finance_holds WHERE con_id=?1)
    AND EXISTS (SELECT con_id FROM expenses WHERE con_id=?1 GROUP BY con_id
      HAVING COUNT(*)=?2 AND MAX(${LAST_CHANGE})=?3)`).bind(String(b.conId),b.count,b.lastChange).run();
  if (!result.meta.changes) throw new ApiError(409,'Löschsperre oder geänderte Ausgaben. Bitte neu laden.');
  return json({ok:true});
}
