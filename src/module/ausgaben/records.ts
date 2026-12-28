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
}
export async function expenseRows(env: Env, conId: string) {
  return (await env.DB.prepare(`SELECT id, con_name AS conName, date, category, number, payee, note, amount, tax, travel, currency,
    paid_date AS paidDate, created_ms AS createdMs, paid_recorded_ms AS paidRecordedMs,
    cancelled_ms AS cancelledMs, cancel_reason AS cancelReason, receipt, receipt_hash AS hash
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
