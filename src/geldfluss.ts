/*
 * Alles Geld, das wirklich geflossen ist, über alle Cons: Zahlungen (Raten einzeln, jede an ihrem Tag), Rückzahlungen, bezahlte Ausgaben.
 * Gemeinsame Grundlage für Gewinn & Verlust (guv.ts), Einnahmenüberschussrechnung und Export (euer.ts). Beträge in ganzen Cent, brutto.
 */
import { type Currency, currency } from './currency';
import type { Env } from './env';
import { ApiError } from './http';
import type { Expense } from './module/ausgaben/records';
import { zonedParts } from './tz';

export type Category = Expense['category'];
interface PayRow { id: string; con_id: string; con_name: string; tz: string | null; ref: string; name: string; amount: number; paid_ms: number; refund_ms: number | null; refund_amount: number | null; currency: Currency; live: number }
export interface EventRow { registration_id: string; paid: number; paid_ms: number | null; recorded_ms: number; details?: string | null }
export interface ConInfo { id: string; name: string; first_day: string; last_day: string; tax: string | null }
/** ms: genauer Zeitpunkt (Ausgaben: 0). pay/refund: Betrag verschiebt den Stand der Anmeldung von `before` nach `after` (für die Aufteilung auf Steuersätze). cost: tax = enthaltene Vorsteuer. */
export type Flow = { con: string; conName: string; day: string; ms: number; amount: number; id: string; ref: string; name: string } & (
  | { kind: 'pay' | 'refund'; before: number; after: number; live: boolean }
  | { kind: 'cost'; category: Category; tax: number });

/** „Eingegangen am“ einer einzelnen Zahlung. */
export const receivedOf = (details: string | null | undefined): number | null => { try { const x = JSON.parse(details || '{}').received; return Number.isSafeInteger(x) && x > 0 ? x : null; } catch { return null; } };

/**
 * Einzelne Zahlungen einer Anmeldung aus ihrem Verlauf: Bei Teilzahlungen zählt jede an ihrem Tag. Eine Korrektur nach unten nimmt von der
 * letzten Zahlung weg. Passt der Verlauf nicht zum jetzigen Betrag (z. B. gelöscht), zählt alles am gespeicherten Zahlungsdatum.
 */
export function paymentParts(amount: number, paidMs: number, events: EventRow[]): { ms: number; amount: number }[] {
  let parts: { ms: number; amount: number }[] = [], before: number | null = null; // before: paid_ms des vorigen Eintrags
  for (const e of events) {
    let diff = e.paid - parts.reduce((a, p) => a + p.amount, 0);
    if (!e.paid) { parts = []; before = null; continue; }
    // paid_ms ist der Tag der ersten Zahlung und bleibt bei weiteren stehen: Eine Rate zählt an ihrem genannten Tag, sonst an dem Tag, an dem sie eingetragen wurde
    const received = receivedOf(e.details), own = !parts.length || e.paid_ms !== before ? e.paid_ms : null;
    if (diff > 0) parts.push({ ms: received ?? own ?? e.recorded_ms, amount: diff });
    else if (!diff && parts.length === 1 && e.paid_ms && e.paid_ms !== before) parts[0].ms = received ?? e.paid_ms; // nur das Datum berichtigt; steht derselbe Tag da, war es etwas anderes, z. B. eine Rückzahlung
    before = e.paid_ms;
    while (diff < 0) { const p = parts[parts.length - 1], cut = Math.min(p.amount, -diff); p.amount -= cut; diff += cut; if (!p.amount) parts.pop(); }
  }
  return parts.reduce((a, p) => a + p.amount, 0) === amount ? parts : [{ ms: paidMs, amount }];
}

/** Gespeichertes Zahlungsdatum einer Anmeldung, wenn von diesen Zahlungen nur die ersten `keep` Cent bleiben: der früheste Tag, der noch zählt. */
export function firstDay(parts: { ms: number; amount: number }[], keep: number): number | null {
  let left = keep; const days: number[] = [];
  for (const p of parts) { if (left <= 0) break; days.push(p.ms); left -= p.amount; }
  return days.length ? Math.min(...days) : null;
}

const PAID = 'g.paid_ms IS NOT NULL AND COALESCE(g.paid_amount, g.amount_override, g.amount) > 0';
/** tax: Steuersätze aus den Rechnungs-Einstellungen, wie sie nach dem Löschen der Con in con_kennzahlen stehen. */
export const TAX_SQL = `CASE WHEN json_extract(settings, '$.rechnung.taxMode') IN ('rate', 'margin') THEN json_object('mode', json_extract(settings, '$.rechnung.taxMode'), 'rate', json_extract(settings, '$.rechnung.taxRate'),
  'night', json_extract(settings, '$.rechnung.nightRate'), 'day', json_extract(settings, '$.rechnung.dayRate'), 'split', json_extract(settings, '$.rechnung.split'),
  'margin', json_extract(settings, '$.rechnung.margin')) ELSE '{"mode":"none"}' END`;

export async function moneyFlows(env: Env): Promise<{ flows: Flow[]; cons: ConInfo[]; past: ConInfo[]; currency: Currency }> {
  const all = async <T>(sql: string) => (await env.DB.prepare(sql).all<T>()).results;
  const [cons, past, live, kept, events, costs] = await Promise.all([
    all<ConInfo>(`SELECT id, name, first_day, last_day, ${TAX_SQL} AS tax FROM cons`),
    all<ConInfo>('SELECT con_id AS id, con_name AS name, first_day, last_day, tax FROM con_kennzahlen'),
    all<PayRow>(`SELECT g.id, g.con_id, c.name AS con_name, c.time_zone AS tz, COALESCE(NULLIF(json_extract(rs.data, '$.refPrefix'), '') || '-', '') || printf('%04d', g.ref_no) AS ref,
        TRIM(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')) AS name, COALESCE(g.paid_amount, g.amount_override, g.amount) AS amount, g.paid_ms, g.refund_ms, g.refund_amount, g.paid_currency AS currency, 1 AS live
      FROM registrations g JOIN cons c ON c.id = g.con_id LEFT JOIN reg_settings rs ON rs.con_id = g.con_id LEFT JOIN registrants p ON p.registration_id = g.id AND p.sort = 0 WHERE ${PAID}`),
    all<PayRow>(`SELECT p.id, p.con_id, p.con_name, (SELECT time_zone FROM cons WHERE id = p.con_id) AS tz, p.ref, p.name, p.amount, p.paid_ms, p.refund_ms, p.refund_amount, p.currency, 0 AS live FROM payment_records p
      WHERE p.amount > 0 AND NOT EXISTS (SELECT 1 FROM registrations g WHERE g.id = p.id AND ${PAID})`),
    all<EventRow>('SELECT registration_id, paid, paid_ms, recorded_ms, details FROM payment_events ORDER BY seq'),
    all<{ id: string; con_id: string; con_name: string; paid_date: string; category: Category; amount: number; tax: number; number: string; payee: string; currency: Currency }>(
      "SELECT id, con_id, con_name, paid_date, category, amount, tax, number, payee, currency FROM expenses WHERE paid_date <> '' AND cancelled_ms IS NULL"),
  ]);
  const units = new Set([...live, ...kept, ...costs].map(x => x.currency));
  if (units.size > 1) throw new ApiError(409, 'Unterschiedliche Währungen können nicht zusammengefasst werden.');
  const known = new Map([...past, ...cons].map(c => [c.id, c.name])), byReg = new Map<string, EventRow[]>(), flows: Flow[] = [];
  for (const e of events) (byReg.get(e.registration_id) || byReg.set(e.registration_id, []).get(e.registration_id)!).push(e);
  for (const p of [...live, ...kept]) {
    const day = (ms: number) => zonedParts(ms, p.tz || 'Europe/Berlin').date, base = { con: p.con_id, conName: known.get(p.con_id) || p.con_name, id: p.id, ref: p.ref, name: p.name, live: !!p.live };
    let sum = 0;
    const past = [...(byReg.get(p.id) || [])];
    if (!p.live) while (past.length && !past[past.length - 1].paid) past.pop(); // beim Löschen der Anmeldedaten geleert – die Raten davor zählen weiter an ihrem Tag
    for (const x of paymentParts(p.amount, p.paid_ms, past)) { flows.push({ ...base, kind: 'pay', day: day(x.ms), ms: x.ms, amount: x.amount, before: sum, after: sum + x.amount }); sum += x.amount; }
    const back = p.refund_ms ? p.refund_amount ?? p.amount : 0;
    if (p.refund_ms && back) flows.push({ ...base, kind: 'refund', day: day(p.refund_ms), ms: p.refund_ms, amount: back, before: p.amount, after: p.amount - back });
  }
  for (const c of costs) flows.push({ kind: 'cost', con: c.con_id, conName: known.get(c.con_id) || c.con_name, day: c.paid_date, ms: 0, amount: c.amount, id: c.id, ref: c.number, name: c.payee, category: c.category, tax: c.tax });
  return { flows, cons, past, currency: units.values().next().value ?? currency() };
}
