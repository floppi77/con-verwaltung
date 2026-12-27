/*
 * Abgleich mit dem Kontoauszug. Den Auszug liest nur der Browser (public/kontoauszug.js), er wird nie hochgeladen. Hier kommt jeweils
 * eine Zahlung an, die ein Admin geprüft und bestätigt hat. Der Server verlässt sich dabei auf nichts: Stand der Anmeldung, Betrag
 * und die Frage, ob diese Zeile schon verbucht ist, prüft er selbst – zusammen mit der Buchung in einem Schritt.
 */
import { currency } from '../../currency';
import { type ConRow, requireOrga } from '../../con';
import type { Env } from '../../env';
import { guarded } from '../../folge';
import { ApiError, json, readBody } from '../../http';
import { modulesOf } from '../../modulkatalog';
import { zonedMs, zonedParts } from '../../tz';
import { kickAccess } from '../konten/accounts';
import { fireAuto } from '../rechnung/billing';
import { cents as checkCents } from './registration';
import { openAmount } from './signup';

const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
const BUSY = 'Gerade ist viel los – bitte gleich noch einmal versuchen.', ADMIN = 'Zahlungen aus dem Kontoauszug übernehmen nur Admins.';
interface Row { id: string; status: string; helper: number; amount: number; amount_override: number | null; paid_ms: number | null; paid_amount: number | null }
/** Bisher eingegangen (Cent). Ohne festgehaltenen Betrag (Altbestand) gilt „alles bezahlt“. */
export const paidSoFar = (r: Pick<Row, 'amount' | 'amount_override' | 'paid_ms' | 'paid_amount'>) => r.paid_ms ? r.paid_amount ?? r.amount_override ?? r.amount : 0;
/** Tag („2027-01-10“) → Zeitpunkt mittags in der Zeitzone der Con; nicht in der Zukunft. */
export function receivedMs(day: unknown, tz: string, now = Date.now()): number {
  const d = String(day ?? '');
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)) || new Date(d).toISOString().slice(0, 10) !== d) fail(400, 'Bitte einen gültigen Tag angeben.');
  const today = zonedParts(now, tz).date;
  if (d > today) fail(400, 'Der Tag des Zahlungseingangs liegt in der Zukunft.');
  return d === today ? now : zonedMs(d, '12:00', tz);
}

/** Admin: welche Zeilen schon verbucht sind (nur die Prüfsummen). */
export async function bankKeys(req: Request, env: Env, con: ConRow) {
  if (!(await requireOrga(req, env, con)).admin) fail(403, ADMIN);
  const { results } = await env.DB.prepare('SELECT key, con_id FROM bank_bookings').all<{ key: string; con_id: string }>();
  return json({ booked: results.map(r => r.key), currency: currency() });
}

/** Admin: eine geprüfte Zeile als Zahlungseingang dieser Anmeldung verbuchen. */
export async function bankBook(req: Request, env: Env, con: ConRow, id: string) {
  if (!(await requireOrga(req, env, con)).admin) fail(403, ADMIN);
  if (!modulesOf(con).zahlung) fail(409, 'Das Modul „Preise & Zahlung“ ist aus.');
  const b = await readBody(req), key = String(b.key ?? ''), cents = b.cents as number, received = receivedMs(b.day, con.time_zone);
  if (!/^[0-9a-f]{64}$/.test(key)) fail(400, 'Ungültige Anfrage.');
  if (!Number.isSafeInteger(cents) || cents <= 0) fail(400, 'Ungültiger Betrag.');
  const total = await guarded(env, con.id, BUSY, async guard => {
    const r = await env.DB.prepare('SELECT id, status, helper, amount, amount_override, paid_ms, paid_amount, (SELECT 1 FROM bank_bookings WHERE key = ?3) AS booked FROM registrations WHERE id = ?1 AND con_id = ?2')
      .bind(id, con.id, key).first<Row & { booked: number | null }>() || fail(404, 'Diese Anmeldung gibt es nicht mehr.');
    if (r.booked) fail(409, 'Diese Zeile aus dem Kontoauszug ist schon verbucht.');
    if (r.status !== 'confirmed') fail(409, 'Diese Anmeldung hat keinen zugesagten Platz – die Zahlung bitte von Hand klären.');
    if (r.helper) fail(409, 'Helfer zahlen nichts – die Zahlung bitte von Hand klären.');
    if (paidSoFar(r) !== b.paidBefore) fail(409, 'Bei dieser Anmeldung hat sich inzwischen etwas geändert. Bitte die Liste neu laden und noch einmal prüfen.');
    if (openAmount(r) <= 0) fail(409, 'Diese Anmeldung ist schon vollständig bezahlt.');
    const sum = checkCents(paidSoFar(r) + cents, 'Bezahlter Betrag');
    // booking_details nur für den Verlauf (Trigger payment_history_UPDATE), danach wieder leer
    await env.DB.batch([...guard,
      env.DB.prepare('INSERT INTO bank_bookings (key, con_id, registration_id, amount, day, created_ms) VALUES (?, ?, ?, ?, ?, ?)').bind(key, con.id, r.id, cents, String(b.day), Date.now()),
      env.DB.prepare('UPDATE registrations SET booking_details = ? WHERE id = ?').bind(JSON.stringify({ method: 'Überweisung', reference: 'Kontoauszug', received }), r.id),
      env.DB.prepare('UPDATE registrations SET paid_ms = ?, paid_amount = ? WHERE id = ?').bind(r.paid_ms ? Math.min(r.paid_ms, received) : received, sum, r.id),
      env.DB.prepare('UPDATE registrations SET booking_details = NULL WHERE id = ?').bind(r.id)]);
    return sum;
  });
  const origin = new URL(req.url).origin;
  await kickAccess(env, origin); // bestätigt + bezahlt → Zugangs-Mail
  await fireAuto(env, con, id, 'paid', origin); // automatische Rechnung, falls eingeschaltet
  return json({ ok: true, paidAmount: total });
}
