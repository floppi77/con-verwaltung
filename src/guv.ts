/*
 * Gewinn- und Verlustrechnung über alle Cons – für ein Kalenderjahr oder ein Geschäftsjahr (frei gewählter Beginn).
 * Zwei Zählweisen: „zahlung“ nimmt jede Zahlung an ihrem Datum (so passt kein Geld in zwei Jahre), „con“ nimmt alle Zahlungen der Cons,
 * die im Zeitraum beginnen. Nur wirklich geflossenes Geld, brutto; auch Unterlagen gelöschter Cons. Nur für Admins (Route prüft das).
 */
import type { Env } from './env';
import { type Currency, currency } from './currency';
import { ApiError, json } from './http';
import { isDemo } from './demo/demo-basis';
import { zonedParts } from './tz';
import type { Expense } from './module/ausgaben/records';

type Flow = { con: string; day: string; paid?: number; refunded?: number; category?: Expense['category']; cost?: number };
interface PayRow { id: string; con_id: string; con_name: string; tz: string | null; amount: number; paid_ms: number; refund_ms: number | null; refund_amount: number | null; currency: Currency }
interface EventRow { registration_id: string; paid: number; paid_ms: number | null; recorded_ms: number }
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const valid = (s: string) => DAY.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

/**
 * Einzelne Zahlungen einer Anmeldung aus ihrem Verlauf: Bei Teilzahlungen zählt jede an ihrem Tag. Eine Korrektur nach unten nimmt von der
 * letzten Zahlung weg. Passt der Verlauf nicht zum jetzigen Betrag (z. B. gelöscht), zählt alles am gespeicherten Zahlungsdatum.
 */
export function paymentParts(amount: number, paidMs: number, events: EventRow[]): { ms: number; amount: number }[] {
  let parts: { ms: number; amount: number }[] = [];
  for (const e of events) {
    let diff = e.paid - parts.reduce((a, p) => a + p.amount, 0);
    if (!e.paid) { parts = []; continue; }
    if (diff > 0) parts.push({ ms: e.paid_ms ?? e.recorded_ms, amount: diff });
    else if (!diff && parts.length === 1 && e.paid_ms) parts[0].ms = e.paid_ms; // nur das Datum geändert
    while (diff < 0) { const p = parts[parts.length - 1], cut = Math.min(p.amount, -diff); p.amount -= cut; diff += cut; if (!p.amount) parts.pop(); }
  }
  return parts.reduce((a, p) => a + p.amount, 0) === amount ? parts : [{ ms: paidMs, amount }];
}

export async function profitAndLoss(env: Env, url: URL) {
  const from = url.searchParams.get('von') || '', to = url.searchParams.get('bis') || '', byCon = url.searchParams.get('nach') === 'con';
  if (!valid(from) || !valid(to) || from > to) throw new ApiError(400, 'Bitte einen gültigen Zeitraum wählen.');
  const all = async <T>(sql: string) => (await env.DB.prepare(sql).all<T>()).results;
  const [cons, past, live, kept, events, costs] = await Promise.all([
    all<{ id: string; name: string; first_day: string; last_day: string }>('SELECT id, name, first_day, last_day FROM cons'),
    all<{ id: string; name: string; first_day: string; last_day: string }>('SELECT con_id AS id, con_name AS name, first_day, last_day FROM con_kennzahlen'),
    all<PayRow>(`SELECT g.id, g.con_id, c.name AS con_name, c.time_zone AS tz, COALESCE(g.paid_amount, g.amount_override, g.amount) AS amount, g.paid_ms, g.refund_ms, g.refund_amount, g.paid_currency AS currency
      FROM registrations g JOIN cons c ON c.id = g.con_id WHERE g.paid_ms IS NOT NULL AND COALESCE(g.paid_amount, g.amount_override, g.amount) > 0`),
    all<PayRow>(`SELECT p.id, p.con_id, p.con_name, (SELECT time_zone FROM cons WHERE id = p.con_id) AS tz, p.amount, p.paid_ms, p.refund_ms, p.refund_amount, p.currency FROM payment_records p
      WHERE NOT EXISTS (SELECT 1 FROM registrations g WHERE g.id = p.id AND g.paid_ms IS NOT NULL AND COALESCE(g.paid_amount, g.amount_override, g.amount) > 0)`),
    all<EventRow>('SELECT registration_id, paid, paid_ms, recorded_ms FROM payment_events ORDER BY seq'),
    all<{ con_id: string; con_name: string; paid_date: string; category: Expense['category']; amount: number; currency: Currency }>("SELECT con_id, con_name, paid_date, category, amount, currency FROM expenses WHERE paid_date <> '' AND cancelled_ms IS NULL"),
  ]);
  const units = new Set([...live, ...kept, ...costs].map(x => x.currency));
  if (units.size > 1) throw new ApiError(409, 'Unterschiedliche Währungen können nicht zusammengefasst werden.');

  const byReg = new Map<string, EventRow[]>(), names = new Map<string, string>(), flows: Flow[] = [];
  for (const e of events) (byReg.get(e.registration_id) || byReg.set(e.registration_id, []).get(e.registration_id)!).push(e);
  for (const p of [...live, ...kept]) {
    const day = (ms: number) => zonedParts(ms, p.tz || 'Europe/Berlin').date;
    names.set(p.con_id, p.con_name);
    for (const x of paymentParts(p.amount, p.paid_ms, byReg.get(p.id) || [])) flows.push({ con: p.con_id, day: day(x.ms), paid: x.amount });
    if (p.refund_ms) flows.push({ con: p.con_id, day: day(p.refund_ms), refunded: p.refund_amount ?? p.amount });
  }
  for (const c of costs) { if (!names.has(c.con_id)) names.set(c.con_id, c.con_name); flows.push({ con: c.con_id, day: c.paid_date, category: c.category, cost: c.amount }); }

  const known = new Map([...past, ...cons].map(c => [c.id, c])), exist = new Set(cons.map(c => c.id));
  const start = (id: string) => known.get(id)?.first_day || flows.filter(f => f.con === id).map(f => f.day).sort()[0];
  const rows = new Map<string, { id: string; name: string; from: string; to: string; exists: boolean; paid: number; refunded: number; spent: number; byCategory: Partial<Record<Expense['category'], number>> }>();
  for (const f of flows) {
    const when = byCon ? start(f.con) : f.day;
    if (when < from || when > to) continue;
    const k = known.get(f.con), r = rows.get(f.con) || { id: f.con, name: k?.name || names.get(f.con)!, from: k?.first_day || '', to: k?.last_day || '', exists: exist.has(f.con), paid: 0, refunded: 0, spent: 0, byCategory: {} };
    r.paid += f.paid || 0; r.refunded += f.refunded || 0;
    if (f.category) { r.spent += f.cost!; r.byCategory[f.category] = (r.byCategory[f.category] || 0) + f.cost!; }
    rows.set(f.con, r);
  }
  const days = flows.flatMap(f => [f.day, start(f.con)]).sort();
  return json({ from, to, currency: units.values().next().value ?? currency(), sample: isDemo(env), first: days[0] || '', last: days[days.length - 1] || '',
    cons: [...rows.values()].sort((a, b) => (a.from || '9').localeCompare(b.from || '9') || a.name.localeCompare(b.name)) });
}
