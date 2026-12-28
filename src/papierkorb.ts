import type { Env } from './env';
import { type ConRow, bump } from './con';
import { ApiError, json } from './http';
import { guarded } from './folge';
import { REVOKED } from './module/konten/accounts';
import { erasedStmt, TRASH_DAYS } from './sicherung';
import { langOf, tf } from './i18n/i18n';
import { capacityWarnings, waitlistWarnings } from './module/anmeldung/regadmin';

/**
 * Papierkorb für Anmeldungen, die die Orga gelöscht hat (30 Tage). Wer die eigene Anmeldung selbst löscht, ist sofort und ganz weg.
 * Gemerkt werden die Zeilen, wie sie waren; „Meine Anmeldung“-Link, Nummer und Zahlung kommen beim Zurückholen wieder mit.
 */
const TABLES = [['registrations', 'id = ?1'], ['registrants', 'registration_id = ?1'], ['access_mails', 'registration_id = ?1'], ['bank_bookings', 'registration_id = ?1'],
  ['cook_entries', "who IN (SELECT 'r:' || id FROM registrants WHERE registration_id = ?1)"]] as const;
type Row = Record<string, string | number | null>;
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
const BUSY = 'Gerade speichern sehr viele gleichzeitig. Bitte noch einmal versuchen.';

/** Vor dem Löschen: die Zeilen in den Papierkorb legen (gehört in denselben batch wie das Löschen). */
export async function trashStmt(env: Env, con: ConRow, regId: string, label: string, by: string): Promise<D1PreparedStatement> {
  const data: Record<string, Row[]> = {};
  for (const [t, cond] of TABLES) data[t] = (await env.DB.prepare(`SELECT * FROM ${t} WHERE ${cond}`).bind(regId).all<Row>()).results;
  return env.DB.prepare(`INSERT INTO trash (id, con_id, label, data, deleted_ms, deleted_by) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET data = excluded.data, label = excluded.label, deleted_ms = excluded.deleted_ms, deleted_by = excluded.deleted_by`)
    .bind(regId, con.id, label, JSON.stringify(data), Date.now(), by);
}
export async function trashList(env: Env, con: ConRow) {
  const { results } = await env.DB.prepare(`SELECT id, label, deleted_ms AS atMs, deleted_by AS byName, json_array_length(data, '$.registrants') AS persons FROM trash
    WHERE con_id = ? AND deleted_ms > ? ORDER BY deleted_ms DESC LIMIT 200`).bind(con.id, Date.now() - TRASH_DAYS * 864e5).all();
  return json({ items: results, days: TRASH_DAYS });
}
export async function trashRestore(req: Request, env: Env, con: ConRow, id: string) {
  const lang = await langOf(req, env);
  const out = await guarded(env, con.id, BUSY, async guard => {
    const t = (await env.DB.prepare('SELECT data FROM trash WHERE id = ? AND con_id = ?').bind(id, con.id).first<{ data: string }>()) || fail(404, 'Diese Anmeldung liegt nicht mehr im Papierkorb.');
    const d = JSON.parse(t.data) as Record<string, Row[]>, reg = d.registrations[0];
    // Was es inzwischen nicht mehr gibt, bleibt leer – sonst ließe sich die Anmeldung gar nicht zurückholen
    const has = async (table: string, ids: unknown[]) => new Set((await env.DB.prepare(`SELECT id FROM ${table} WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(ids.filter(Boolean))).all<{ id: string }>()).results.map(x => x.id));
    if (!['cancelled', 'purged'].includes(String(reg.status)) && await env.DB.prepare("SELECT 1 AS x FROM registrations WHERE con_id = ? AND email = ? AND status NOT IN ('cancelled', 'purged')").bind(con.id, reg.email).first())
      fail(409, 'Mit dieser E-Mail-Adresse gibt es inzwischen eine neue Anmeldung. Storniere oder lösche zuerst die neue, dann lässt sich diese zurückholen.');
    const p = d.registrants, [types, rooms, people, accs] = await Promise.all([has('lodging_types', p.map(x => x.lodging_type_id)), has('lodgings', p.map(x => x.lodging_id)), has('people', p.map(x => x.person_id)), has('accounts', p.map(x => x.account_id))]);
    for (const x of p) {
      if (!types.has(String(x.lodging_type_id))) x.lodging_type_id = null;
      if (!rooms.has(String(x.lodging_id))) x.lodging_id = null;
      if (!people.has(String(x.person_id))) x.person_id = null;
      if (!accs.has(String(x.account_id))) x.account_id = null;
    }
    // Zimmer inzwischen (fast) voll: Die Gruppe bleibt zusammen und wird neu eingeteilt, statt das Zimmer zu überbelegen
    const full: string[] = [];
    for (const room of new Set(p.map(x => x.lodging_id).filter(Boolean))) {
      const l = await env.DB.prepare(`SELECT l.label AS name, COALESCE(l.beds, t.max_beds, t.beds) AS max, (SELECT COUNT(*) FROM registrants r WHERE r.lodging_id = l.id) AS used FROM lodgings l JOIN lodging_types t ON t.id = l.type_id WHERE l.id = ?`).bind(room).first<{ name: string; max: number; used: number }>();
      const here = p.filter(x => x.lodging_id === room);
      if (l && l.used + here.length > l.max) { full.push(l.name); for (const x of here) x.lodging_id = null; }
    }
    const was = reg.ref_no, taken = await env.DB.prepare('SELECT 1 AS x FROM registrations WHERE con_id = ? AND ref_no = ?').bind(con.id, was).first();
    if (taken) reg.ref_no = (await env.DB.prepare('SELECT MAX(COALESCE(MAX(ref_no), 0), (SELECT last_ref FROM cons WHERE id = ?1)) + 1 AS n FROM registrations WHERE con_id = ?1').bind(con.id).first<{ n: number }>())!.n;
    const insert = async ([table]: readonly [string, string]) => {
      const cols = new Set((await env.DB.prepare('SELECT name FROM pragma_table_info(?)').bind(table).all<{ name: string }>()).results.map(x => x.name));
      return (d[table] || []).map(r => { const k = Object.keys(r).filter(c => cols.has(c)); return env.DB.prepare(`INSERT INTO ${table} (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`).bind(...k.map(c => r[c])); });
    };
    const stmts = (await Promise.all(TABLES.map(insert))).flat();
    await env.DB.batch([...guard, ...stmts,
      // Zugang zur Pinnwand wieder verbinden (beim Löschen entzogen), nur für bestätigte Anmeldungen
      ...(reg.status === 'confirmed' ? p.filter(x => x.person_id && x.account_id).map(x => env.DB.prepare('UPDATE people SET account_id = ? WHERE id = ? AND account_id = ?').bind(x.account_id, x.person_id, REVOKED)) : []),
      env.DB.prepare('DELETE FROM payment_tax WHERE id = ?').bind(id), env.DB.prepare('DELETE FROM margin_records WHERE id = ?').bind(id),
      env.DB.prepare('DELETE FROM payment_records WHERE id = ?').bind(id), // beim Löschen als Nachweis festgehalten – jetzt zählt wieder die Anmeldung selbst
      env.DB.prepare('DELETE FROM trash WHERE id = ?').bind(id), bump(env, con.id)]);
    return { status: String(reg.status), confirmed: reg.status === 'confirmed', newRef: taken ? Number(reg.ref_no) : null, full };
  });
  const { status, full, ...rest } = out;
  const warnings = [...full.map(n => tf('Zimmer „{*}“ ist inzwischen belegt. Bitte im Zimmerplan neu einteilen.', lang, n)),
    ...(status === 'confirmed' ? await capacityWarnings(env, con, [id]) : status === 'waitlist' ? await waitlistWarnings(env, con, [id], lang) : [])];
  return json({ ok: true, ...rest, roomsFull: full.length, warnings });
}
/** Endgültig: auch eine ältere Sicherung holt sie nicht zurück. */
export async function trashErase(env: Env, con: ConRow, id: string) {
  const r = await env.DB.batch([env.DB.prepare('DELETE FROM trash WHERE id = ? AND con_id = ?').bind(id, con.id), erasedStmt(env, id)]);
  if (!r[0].meta.changes) { await env.DB.prepare('DELETE FROM erased WHERE id = ? AND id IN (SELECT id FROM registrations)').bind(id).run(); fail(404, 'Diese Anmeldung liegt nicht mehr im Papierkorb.'); }
  return trashList(env, con);
}
