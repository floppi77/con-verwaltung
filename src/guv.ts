/*
 * Gewinn- und Verlustrechnung über alle Cons – für ein Kalenderjahr oder ein Geschäftsjahr (frei gewählter Beginn).
 * Zwei Zählweisen: „zahlung“ nimmt jede Zahlung an ihrem Datum (so passt kein Geld in zwei Jahre), „con“ nimmt alle Zahlungen der Cons,
 * die im Zeitraum beginnen. Mit con=<id> zählt eine einzelne Con ganz, ohne Zeitraum, samt offenen Posten. Nur wirklich geflossenes Geld, brutto; auch Unterlagen gelöschter Cons. Nur für Admins (Route prüft das).
 */
import type { Env } from './env';
import { ApiError, json } from './http';
import { isDemo } from './demo/demo-basis';
import { type Category, moneyFlows } from './geldfluss';
import { collect } from './finanzamt';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const valid = (s: string) => DAY.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
/** Zeitraum aus der Adresse („von“ und „bis“, beide Tage eingeschlossen). */
export function spanOf(url: URL): { from: string; to: string } {
  const from = url.searchParams.get('von') || '', to = url.searchParams.get('bis') || '';
  if (!valid(from) || !valid(to) || from > to) throw new ApiError(400, 'Bitte einen gültigen Zeitraum wählen.');
  return { from, to };
}

export async function profitAndLoss(env: Env, url: URL) {
  const one = url.searchParams.get('con') || '', { from, to } = one ? { from: '', to: '' } : spanOf(url), byCon = url.searchParams.get('nach') === 'con', { flows, cons, past, currency } = await moneyFlows(env);
  const known = new Map([...past, ...cons].map(c => [c.id, c])), exist = new Set(cons.map(c => c.id)), firstFlow = new Map<string, string>();
  for (const f of flows) if (!firstFlow.has(f.con) || f.day < firstFlow.get(f.con)!) firstFlow.set(f.con, f.day);
  const start = (id: string) => known.get(id)?.first_day || firstFlow.get(id)!;
  const rows = new Map<string, { id: string; name: string; from: string; to: string; exists: boolean; paid: number; refunded: number; spent: number; byCategory: Partial<Record<Category, number>> }>();
  for (const f of flows) {
    if (one) { if (f.con !== one) continue; } else {
    const when = byCon ? start(f.con) : f.day;
    if (when < from || when > to) continue; }
    const k = known.get(f.con), r = rows.get(f.con) || { id: f.con, name: f.conName, from: k?.first_day || '', to: k?.last_day || '', exists: exist.has(f.con), paid: 0, refunded: 0, spent: 0, byCategory: {} };
    if (f.kind === 'cost') { r.spent += f.amount; r.byCategory[f.category] = (r.byCategory[f.category] || 0) + f.amount; }
    else if (f.kind === 'pay') r.paid += f.amount; else r.refunded += f.amount;
    rows.set(f.con, r);
  }
  const days = flows.flatMap(f => [f.day, start(f.con)]).sort();
  // Auswahl „Eine Con“: alle Cons, die es gibt, dazu gelöschte mit Zahlungen oder Ausgaben. Neueste zuerst
  const choice = [...new Set([...exist, ...firstFlow.keys()])].map(id => ({ id, name: known.get(id)?.name || flows.find(f => f.con === id)!.conName, from: known.get(id)?.first_day || '', exists: exist.has(id) }))
    .sort((a, b) => (b.from || '0').localeCompare(a.from || '0') || a.name.localeCompare(b.name));
  if (one && !choice.some(c => c.id === one)) throw new ApiError(404, 'Zu dieser Con ist nichts gespeichert.');
  const own = one ? flows.filter(f => f.con === one).map(f => f.day).sort() : [], open = one ? (await collect(env, one)).sum : null;
  return json({ from, to, currency, choice, ...(open ? { con: one, open: open.open, outstanding: open.outstanding, flowFrom: own[0] || '', flowTo: own[own.length - 1] || '' } : {}), sample: isDemo(env), first: days[0] || '', last: days[days.length - 1] || '',
    cons: [...rows.values()].sort((a, b) => (a.from || '9').localeCompare(b.from || '9') || a.name.localeCompare(b.name)) });
}
