/**
 * Automatische Rechnung (je Con einstellbar: aus / bei Zusage / bei Zahlungseingang): legt die Rechnung an und schickt sie mit PDF an die
 * Mailadresse der Anmeldung – aber nur, wenn die Anmeldung eine Rechnungsadresse hat (sonst fehlt die Pflichtangabe „Anschrift des
 * Empfängers“) und das Modul an ist. Was nicht geht (kein Mailversand, Tagesgrenze, fehlende Angaben des Ausstellers), bleibt liegen:
 * die Rechnung lässt sich dann in der Verwaltung von Hand erstellen bzw. senden. Mehrfach angestoßen entsteht trotzdem nur eine Rechnung.
 *
 * Von selbst raus geht eine Rechnung nur, wenn der Admin das so will und die Beispielrechnung mit den jetzigen Einstellungen bestätigt hat.
 * Sonst, und immer bei Auffälligem (Hinweis der App, von Hand festgelegter Betrag, geänderte Preise, Überzahlung), wartet sie unter
 * „Rechnungen“ auf die Freigabe. Diese Liste ergibt sich aus den Anmeldungen, hier ist dafür nichts zu tun.
 */
import { taskFailed } from '../../stoerungen';
import type { Env } from '../../env';
import type { ConRow } from '../../con';
import { modulesOf } from '../../modulkatalog';
import { ApiError } from '../../http';
import { billingOf, type AutoTrigger } from './billing';
import { noticeOk } from '../../finanz-hinweis';
import { autoState, cfgOf, issueDraft, prepareInvoice, reviewOf, sendInvoice, type InvRow } from './rechnung';

export async function autoInvoice(env: Env, con: ConRow, regId: string, trigger: AutoTrigger, origin: string): Promise<void> {
  if (!modulesOf(con).rechnung || cfgOf(con).auto !== trigger) return;
  const reg = await env.DB.prepare('SELECT email, billing, status, paid_amount < COALESCE(amount_override,amount) AS partial FROM registrations WHERE id = ? AND con_id = ?').bind(regId, con.id).first<{ email: string; billing: string; status: string; partial: number | null }>();
  const recipient = billingOf(reg?.billing);
  if (!reg || reg.status !== 'confirmed' || !recipient) return;
  // Schon eine gültige Rechnung, oder eine weitere Teilzahlung nach der Anzahlungsrechnung: nichts zu tun, die Schlussrechnung folgt mit dem Rest
  if (await env.DB.prepare("SELECT 1 FROM invoices WHERE kind = 'invoice' AND cancelled_by IS NULL AND (registration_id = ?1 OR (?2 AND advance_for = ?1))").bind(regId, trigger === 'paid' && reg.partial ? 1 : 0).first()) return;
  const state = await autoState(env, con);
  if ((state !== 'send' && state !== 'legacy') || !(await noticeOk(env))) return; // ohne bestätigten Hinweis wartet die Rechnung auf die Freigabe
  let made: { id: string };
  try {
    const draft = await prepareInvoice(env, con, { registrationId: regId, recipient, advance: trigger === 'paid' && !!reg.partial });
    if (reviewOf(draft).look || (state === 'legacy' && draft.warnings.length)) return;
    made = await issueDraft(env, con, draft);
  }
  catch (e) { if (e instanceof ApiError) { await taskFailed(env, 'Automatische Rechnung erstellen', e); return; } throw e; }
  const row = await env.DB.prepare('SELECT * FROM invoices WHERE id = ?').bind(made.id).first<InvRow>();
  if (!row) return;
  try { await sendInvoice(env, row, reg.email, origin); }
  catch (e) { await taskFailed(env, 'Automatische Rechnung verschicken', e); }
}
