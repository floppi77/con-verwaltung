/**
 * Demo: Muster-Rechnungen für die Demo-Con (nach dem Anlegen der Demo-Daten). Einige bezahlte Anmeldungen bekommen eine Rechnungsadresse und
 * eine Rechnung (zwei davon „per Mail verschickt“, eine storniert), die anderen bleiben ohne – so zeigt „Daten fürs Finanzamt“ gleich etwas
 * Sinnvolles. Alles ist ausdrücklich als MUSTER gekennzeichnet (Aussteller, Nummernkreis, Wasserzeichen auf dem PDF).
 */
import type { Env } from '../env';
import type { ConRow } from '../con';
import { cancelInvoice, createInvoice } from '../module/rechnung/rechnung';

const RECIPIENTS = [
  { name: 'Mara Muster', company: 'Würfelfreunde Musterstadt e. V.', address: 'Vereinsstraße 3\n12345 Musterstadt', vatId: '', reference: 'Bestellung 2027-14' },
  { name: 'Jonas Beispiel', company: 'Brettspiel-Treff Beispielheim', address: 'Am Markt 7\n54321 Beispielheim', vatId: '', reference: '' },
  { name: 'Lea Probe', company: '', address: 'Probeweg 12\n12345 Musterstadt', vatId: '', reference: '' },
  { name: 'Tom Test', company: 'Spielwaren Test GmbH', address: 'Industriestraße 9\n67890 Testhausen\nDeutschland', vatId: 'DE000000000', reference: 'Kostenstelle 4711' },
  { name: 'Eva Entwurf', company: '', address: 'Entwurfsallee 5\n12345 Musterstadt', vatId: '', reference: '' },
];

export async function demoInvoices(env: Env, con: ConRow) {
  const { results } = await env.DB.prepare(`SELECT id, email FROM registrations WHERE con_id = ? AND status = 'confirmed' AND helper = 0 AND paid_ms IS NOT NULL
    AND COALESCE(paid_amount, amount_override, amount) > 0 ORDER BY ref_no LIMIT ?`).bind(con.id, RECIPIENTS.length).all<{ id: string; email: string }>();
  const made: { id: string; email: string }[] = [];
  for (const [i, g] of results.entries()) {
    await env.DB.prepare('UPDATE registrations SET billing = ? WHERE id = ?').bind(JSON.stringify(RECIPIENTS[i]), g.id).run();
    const r = await createInvoice(env, con, { registrationId: g.id, recipient: RECIPIENTS[i] });
    made.push({ id: r.id, email: g.email });
  }
  const now = Date.now();
  for (const m of made.slice(0, 2)) await env.DB.prepare('UPDATE invoices SET sent_ms = ?, sent_to = ? WHERE id = ?').bind(now, m.email, m.id).run();
  if (made.length > 3) await cancelInvoice(env, con, made[made.length - 1].id); // eine Stornorechnung, damit auch das zu sehen ist
}
