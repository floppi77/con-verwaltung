/*
 * Zahlungsunterlagen: Werden Anmeldedaten gelöscht („Daten nach der Con“, auch automatisch) oder wird eine ganze Con
 * gelöscht, bleiben von bezahlten Anmeldungen Name, Betrag, Verwendungszweck und Zahlungsdatum (dazu eine Rückzahlung)
 * stehen – so wie es die Datenschutz-Vorlage zusagt. Nur Admins: ⚙️ Einstellungen › Zahlungsunterlagen
 * (je Con als CSV herunterladen, nach Ablauf der Aufbewahrungsfrist endgültig löschen).
 */
import type { Env } from './env';
import { ApiError, json } from './http';
import { isDeleteWord } from './rules';
import { whenText } from './tz';

/**
 * Unterlagen, deren Anmeldung es nicht mehr gibt. Eine abgetrennte Rückzahlung (registration_id) gehört zu ihrer Anmeldung, solange die besteht: Sie steht dann nicht unter
 * „Zahlungsunterlagen“ und lässt sich nicht löschen, sonst änderten sich Einnahmen und Steuer schon gemeldeter Jahre.
 */
export const GONE = "NOT EXISTS (SELECT 1 FROM registrations own WHERE own.id = payment_records.registration_id AND own.status != 'purged')"; // i18n-ok: SQL

/** Alle bezahlten Anmeldungen einer Con festhalten (vor dem Löschen; schon festgehaltene bleiben, wie sie sind). */
export const keepPaymentsStmt = (env: Env, conId: string, registrationId: string | null = null) => env.DB.prepare(
  `INSERT INTO payment_records (id, con_id, con_name, ref, name, amount, paid_ms, refund_ms, refund_amount, created_ms, currency)
   SELECT g.id, c.id, c.name,
     COALESCE(NULLIF(json_extract(rs.data, '$.refPrefix'), '') || '-', '') || printf('%04d', g.ref_no),
     TRIM(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')),
     COALESCE(g.paid_amount, g.amount_override, g.amount), g.paid_ms, g.refund_ms, g.refund_amount, ?2, g.paid_currency
   FROM registrations g JOIN cons c ON c.id = g.con_id LEFT JOIN reg_settings rs ON rs.con_id = c.id
     LEFT JOIN registrants p ON p.registration_id = g.id AND p.sort = 0
   WHERE g.con_id = ?1 AND (?3 IS NULL OR g.id = ?3) AND g.paid_ms IS NOT NULL AND COALESCE(g.paid_amount, g.amount_override, g.amount) > 0
   ON CONFLICT(id) DO NOTHING`).bind(conId, Date.now(), registrationId);

/** Admin: aufbewahrte Zahlungen je Con (auch von Cons, die es nicht mehr gibt). */
export async function paymentGroups(env: Env) {
  const { results } = await env.DB.prepare(`SELECT con_id AS conId, con_name AS conName, COUNT(*) AS count, SUM(amount) AS sum, MIN(paid_ms) AS fromMs, MAX(paid_ms) AS toMs
    FROM payment_records WHERE ${GONE} GROUP BY con_id ORDER BY MAX(paid_ms) DESC`).all<{ conId: string; conName: string; count: number; sum: number; fromMs: number; toMs: number }>();
  return json({ groups: results });
}

export async function paymentCsv(env: Env, conId: unknown) {
  const { results } = await env.DB.prepare(`SELECT *, COALESCE((SELECT time_zone FROM cons WHERE id = con_id), (SELECT tz FROM payment_events e WHERE e.con_id = payment_records.con_id AND tz != '' LIMIT 1), 'Europe/Berlin') AS zone FROM payment_records WHERE con_id = ? AND ${GONE} ORDER BY ref`).bind(String(conId ?? ''))
    .all<{ zone: string; currency: string; con_name: string; ref: string; name: string; amount: number; paid_ms: number; refund_ms: number | null; refund_amount: number | null }>();
  if (!results.length) throw new ApiError(404, 'Für diese Con gibt es keine Zahlungsunterlagen (mehr).');
  const money = (c: number | null) => c === null ? '' : (c / 100).toFixed(2).replace('.', ',');
  const esc = (v: unknown) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const rows = [['Con', 'Verwendungszweck', 'Name', 'Betrag (' + results[0].currency + ')', 'Bezahlt am', 'Zurückgezahlt am', 'Zurückgezahlt (' + results[0].currency + ')'],
    ...results.map(r => [r.con_name, r.ref, r.name, money(r.amount), whenText(r.paid_ms, r.zone),
      r.refund_ms ? whenText(r.refund_ms, r.zone) : '', r.refund_ms ? money(r.refund_amount ?? r.amount) : ''])];
  const name = results[0].con_name.toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-').replace(/^-+|-+$/g, '') || 'con';
  return json({ filename: 'zahlungen-' + name + '.csv', csv: '﻿' + rows.map(r => r.map(esc).join(';')).join('\r\n') + '\r\n' });
}

export async function paymentDelete(env: Env, b: Record<string, unknown>) {
  if (!isDeleteWord(b.confirm)) throw new ApiError(400, 'Zur Bestätigung bitte LÖSCHEN eintippen.');
  const id = String(b.conId ?? '');
  const [hold,r] = await env.DB.batch([
    env.DB.prepare('SELECT 1 FROM finance_holds WHERE con_id=?').bind(id),
    env.DB.prepare(`DELETE FROM payment_records WHERE con_id=? AND ${GONE} AND con_id NOT IN (SELECT con_id FROM finance_holds)`).bind(id),
    env.DB.prepare('DELETE FROM payment_tax WHERE con_id=? AND con_id NOT IN (SELECT con_id FROM finance_holds) AND id NOT IN (SELECT id FROM registrations UNION SELECT id FROM payment_records)').bind(id),
    env.DB.prepare('DELETE FROM payment_tax_fixed WHERE con_id=? AND con_id NOT IN (SELECT con_id FROM finance_holds) AND id NOT IN (SELECT id FROM registrations UNION SELECT id FROM payment_records)').bind(id),
    env.DB.prepare("DELETE FROM margin_records WHERE con_id=? AND con_id NOT IN (SELECT con_id FROM finance_holds) AND id NOT IN (SELECT id FROM registrations WHERE status IN ('confirmed', 'cancelled'))").bind(id),
    env.DB.prepare('DELETE FROM payment_events WHERE con_id=? AND con_id NOT IN (SELECT con_id FROM finance_holds) AND registration_id NOT IN (SELECT id FROM registrations)').bind(id)
  ]);
  if (hold.results.length) throw new ApiError(409,'Für diese Con gilt eine Löschsperre.');
  return json({ ok: true, deleted: r.meta.changes });
}
