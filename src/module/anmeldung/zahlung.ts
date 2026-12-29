// Zahlungen, die ein Admin von Hand einträgt: bisher eingegangener Betrag und Tag des Eingangs.
import { ApiError } from '../../http';
import { zonedMs, zonedParts } from '../../tz';

const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
/** Bisher eingegangen (Cent). Ohne festgehaltenen Betrag (Altbestand) gilt „alles bezahlt“. */
export const paidSoFar = (r: { amount: number; amount_override: number | null; paid_ms: number | null; paid_amount: number | null }) => r.paid_ms ? r.paid_amount ?? r.amount_override ?? r.amount : 0;
/** Tag („2027-01-10“) → Zeitpunkt mittags in der Zeitzone der Con; nicht in der Zukunft. */
export function receivedMs(day: unknown, tz: string, now = Date.now()): number {
  const d = String(day ?? '');
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)) || new Date(d).toISOString().slice(0, 10) !== d) fail(400, 'Bitte einen gültigen Tag angeben.');
  const today = zonedParts(now, tz).date;
  if (d > today) fail(400, 'Der Tag des Zahlungseingangs liegt in der Zukunft.');
  return d === today ? now : zonedMs(d, '12:00', tz);
}
