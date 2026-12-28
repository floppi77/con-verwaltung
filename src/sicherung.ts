import { note } from './module/protokoll/protokoll';
import { adjustTexts, otherTexts } from './sicherung-texte';
import type { Env } from './env';
import { isDemo } from './demo/demo-basis';
import { ApiError, json, readBody } from './http';
import { randomToken } from './crypto';
import pkg from '../package.json';

/**
 * Tägliche Sicherung in der Datenbank selbst: hilft gegen versehentliches Löschen und missglückte Änderungen. Gegen den Verlust der ganzen
 * Datenbank hilft nur die heruntergeladene Datei (oder „Time Travel“ von Cloudflare).
 * Geschrieben wird mit SQL in einem einzigen batch(): ein stimmiger Stand, eine Abfrage, keine Rechenzeit im Worker (kostenlose Stufe: 10 ms).
 */
const VERSION: string = pkg.version;
export const KEEP_DAYS = 7;
/** Auf Wunsch (Einstellung „backup_monthly“) bleibt zusätzlich die letzte nächtliche Sicherung jedes Monats. */
export const KEEP_MONTHS = 6;
const DAY = 864e5, CHUNK = 200;
/** Nie in der Sicherung: Sitzungen und Sperren, Zugänge der Admins, Protokoll, Zählwerke und die Sicherung selbst. */
const SKIP = new Set(['d1_migrations', 'backups', 'backup_parts', 'trash', 'erased', 'incidents', 'lockouts', 'sessions', 'account_sessions', 'person_sessions', 'staff_push', 'pin_resets',
  'reg_guard', 'demo_outbox', 'data_requests', 'admin', 'admins', 'audit_log',
  // große Dateien: Raumplan-Bilder, Rechnungs-PDFs und Belege
  'room_plans', 'invoice_files', 'expense_files']);
/** In der Sicherung, aber nie zurückgespielt: Rechnungen und Zahlungsverlauf sind unveränderlich und gehen weiter. */
const LEDGER = new Set(['invoices', 'invoice_counters', 'payment_events', 'payment_records', 'finance_holds']);
/** Einstellungen, die beim Zurückspielen bleiben, wie sie sind (sonst ginge z. B. der E-Mail-Versand auf einen alten Stand). */
const KEEP_SETTINGS = "('mail', 'vapid', 'public_origin', 'currency', 'currency_locked', 'cron_ms', 'github_repo', 'update_dismissed', 'turbo_until', 'demo_seeded', 'backup_monthly', 'cloudflare_usage', 'usage_days', 'usage_limits')";
const q = (n: string) => '"' + n.replace(/"/g, '""') + '"';
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };

interface Tab { name: string; cols: string[]; pk: string[]; order: string } // order: Reihenfolge beim Sichern
/** Tabellen mit ihren Spalten, wie sie jetzt sind (ohne Spalten mit Dateien). */
async function schema(env: Env): Promise<Map<string, Tab>> {
  const { results } = await env.DB.prepare(`SELECT m.name AS t, p.name AS c, p.type AS ty, p.pk AS pk, m.sql LIKE '%WITHOUT ROWID%' AS norowid FROM sqlite_master m JOIN pragma_table_info(m.name) p
    WHERE m.type = 'table' AND m.name NOT LIKE 'sqlite_%' AND m.name NOT LIKE '_cf_%' ORDER BY m.rowid, p.cid`).all<{ t: string; c: string; ty: string; pk: number; norowid: number }>();
  const out = new Map<string, Tab>();
  for (const r of results) {
    if (SKIP.has(r.t)) continue;
    const t = out.get(r.t) || { name: r.t, cols: [], pk: [], order: r.norowid ? '' : 'rowid' }; out.set(r.t, t);
    if (!/BLOB/i.test(r.ty)) t.cols.push(r.c);
    if (r.pk) t.pk[r.pk - 1] = r.c;
  }
  for (const t of out.values()) t.order ||= t.pk.map(q).join(', '); // Tabellen ohne rowid
  return out;
}

export async function createBackup(env: Env, kind: 'auto' | 'hand' | 'vorher' = 'hand', now = Date.now()): Promise<string> {
  const tabs = [...(await schema(env)).values()], id = randomToken().slice(0, 16);
  const counts = await env.DB.prepare('SELECT ' + tabs.map((t, i) => `(SELECT COUNT(*) FROM ${q(t.name)}) AS n${i}`).join(', ')).first<Record<string, number>>();
  const rows = tabs.reduce((a, _t, i) => a + (counts?.['n' + i] || 0), 0);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO backups (id, created_ms, kind, version, row_count) VALUES (?, ?, ?, ?, ?)').bind(id, now, kind, VERSION, rows),
    ...tabs.flatMap((t, i) => Array.from({ length: Math.ceil((counts?.['n' + i] || 0) / CHUNK) }, (_, n) => env.DB.prepare(
      `INSERT INTO backup_parts (backup_id, tbl, n, cols, data) SELECT ?1, ?2, ?3, ?4, json_group_array(json(x)) FROM (SELECT json_array(${t.cols.map(q).join(', ')}) AS x FROM ${q(t.name)} ORDER BY ${t.order} LIMIT ${CHUNK} OFFSET ?5)`)
      .bind(id, t.name, n, JSON.stringify(t.cols), n * CHUNK))),
    env.DB.prepare('UPDATE backups SET bytes = (SELECT COALESCE(SUM(length(CAST(data AS BLOB))), 0) FROM backup_parts WHERE backup_id = ?1) WHERE id = ?1').bind(id),
  ]);
  return id;
}
/** Nachts eine neue Sicherung, alte weg. Läuft in den Zwischenläufen des Zeitplans, damit die übrige Arbeit nicht mitzählt. */
export async function backupTick(env: Env, at: number) {
  const d = new Date(at), m = d.getUTCMinutes(), h = d.getUTCHours();
  if (m !== 2 || isDemo(env)) return; // höchstens einmal je Stunde nachsehen
  const last = await env.DB.prepare("SELECT MAX(created_ms) AS ms FROM backups WHERE kind = 'auto'").first<{ ms: number | null }>();
  if (last?.ms && (at - last.ms < 20 * 36e5 || (h > 4 && at - last.ms < 30 * 36e5))) return;
  // Ohne Con gibt es nichts zu sichern – aufgeräumt wird trotzdem, sonst blieben die Sicherungen einer gelöschten letzten Con für immer
  if (await env.DB.prepare('SELECT 1 AS x FROM cons LIMIT 1').first()) await createBackup(env, 'auto', at);
  const old = at - TRASH_DAYS * DAY;
  await env.DB.batch([
    dropOldStmt(env, at, await monthlyOn(env)),
    // Aus dem Papierkorb gefallen heißt endgültig weg, auch für ältere Sicherungen
    env.DB.prepare('INSERT INTO erased (id, at_ms) SELECT id, ?1 FROM trash WHERE deleted_ms < ?2 AND id NOT IN (SELECT id FROM registrations) ON CONFLICT(id) DO NOTHING').bind(at, old),
    env.DB.prepare('DELETE FROM trash WHERE deleted_ms < ?').bind(old),
    env.DB.prepare('DELETE FROM erased WHERE at_ms < ?').bind(at - (KEEP_MONTHS * 31 + 90) * DAY), // so alte Dateien spielt niemand mehr zurück
  ]);
  await scrubBackups(env, at);
}
/* ---------- Monatssicherungen ---------- */
export const monthlyOn = async (env: Env) => !!(await env.DB.prepare("SELECT 1 AS x FROM settings WHERE key = 'backup_monthly'").first());
const month = (c: string) => `strftime('%Y-%m', ${c} / 1000, 'unixepoch')`;
/** Weg fällt alles, was älter als 7 Tage ist – mit Monatssicherungen außer der jeweils letzten nächtlichen eines Monats, höchstens 6 Monate lang. */
function dropOldStmt(env: Env, at: number, monthly: boolean) {
  const from = new Date(at); from.setUTCMonth(from.getUTCMonth() - KEEP_MONTHS);
  return env.DB.prepare(`DELETE FROM backups WHERE created_ms < ?1 AND id NOT IN (SELECT m.id FROM backups m WHERE ?2 = 1 AND m.kind = 'auto' AND m.created_ms >= ?3
    AND NOT EXISTS (SELECT 1 FROM backups x WHERE x.kind = 'auto' AND x.created_ms > m.created_ms AND ${month('x.created_ms')} = ${month('m.created_ms')}))`).bind(at - KEEP_DAYS * DAY, monthly ? 1 : 0, from.getTime());
}
/** Wert einer Spalte in einer gesicherten Zeile (p = backup_parts, j = Zeile). */
const cell = (c: string, p = 'p', j = 'j') => `json_extract(${j}.value, '$[' || (SELECT key FROM json_each(${p}.cols) WHERE value = '${c}') || ']')`;
/**
 * Gelöschtes auch aus den aufgehobenen Sicherungen entfernen (nicht erst beim Zurückspielen aussortieren):
 *  - Anmeldungen und Konten, die auf Wunsch oder endgültig gelöscht wurden: ihre Zeilen fallen heraus.
 *  - Eine gelöschte Con mit Anmeldungen oder Pinnwand-Namen: Monatssicherungen damit fallen ganz weg, sobald auch die täglichen sie nicht mehr kennen.
 */
async function scrubBackups(env: Env, at: number) {
  const gone = 'IN (SELECT id FROM erased)', week = at - KEEP_DAYS * DAY;
  const cut = (tbl: string, bad: string) => env.DB.prepare(`UPDATE backup_parts AS p SET data = (SELECT json_group_array(json(j.value)) FROM json_each(p.data) j WHERE NOT COALESCE(${bad}, 0))
    WHERE p.tbl = '${tbl}' AND EXISTS (SELECT 1 FROM json_each(p.data) j WHERE ${bad})`);
  const r = await env.DB.batch([
    env.DB.prepare(`DELETE FROM backups WHERE created_ms < ?1 AND id IN (SELECT p.backup_id FROM backup_parts p, json_each(p.data) j WHERE p.tbl IN ('registrations', 'people')
      AND ${cell('con_id')} NOT IN (SELECT id FROM cons)
      AND ${cell('con_id')} NOT IN (SELECT ${cell('id', 'q', 'k')} FROM backup_parts q JOIN backups d ON d.id = q.backup_id, json_each(q.data) k WHERE q.tbl = 'cons' AND d.created_ms >= ?1))`).bind(week),
    // zuerst, was über die Personen gefunden wird
    cut('cook_entries', `${cell('who')} IN (SELECT 'r:' || ${cell('id', 'q', 'k')} FROM backup_parts q, json_each(q.data) k WHERE q.backup_id = p.backup_id AND q.tbl = 'registrants' AND ${cell('registration_id', 'q', 'k')} ${gone})`),
    ...['mailing_recipients', 'access_mails', 'bank_bookings', 'registrants'].map(t => cut(t, `${cell('registration_id')} ${gone}`)),
    ...['registrations', 'accounts'].map(t => cut(t, `${cell('id')} ${gone}`)),
  ]);
  if (r.slice(1).some(x => x.meta.changes)) await env.DB.prepare(`UPDATE backups SET bytes = (SELECT COALESCE(SUM(length(CAST(data AS BLOB))), 0) FROM backup_parts WHERE backup_id = backups.id),
    row_count = (SELECT COALESCE(SUM(json_array_length(data)), 0) FROM backup_parts WHERE backup_id = backups.id) WHERE ready = 1`).run();
}
/** Schalter „Zusätzlich je eine Sicherung pro Monat“: Die Datenschutzhinweise nennen danach gleich die neue Frist (sicherung-texte.ts). */
export async function setMonthly(env: Env, on: boolean) {
  const was = await monthlyOn(env);
  if (on) await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('backup_monthly', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
  else await env.DB.batch([env.DB.prepare("DELETE FROM settings WHERE key = 'backup_monthly'"), dropOldStmt(env, Date.now(), false)]);
  const adjusted = await adjustTexts(env, on, was !== on);
  for (const c of adjusted) note(env, 'Datenschutzhinweis angepasst: „' + c.name + '“');
  return json({ ...await backupList(env, true), adjusted });
}
export const TRASH_DAYS = 30;
/** Nach einem Löschschritt: Ältere Sicherungen enthielten die Daten noch. Sie fallen weg, die nächste entsteht innerhalb einer Stunde. */
export const dropBackupsStmts = (env: Env, conId?: string) => [
  env.DB.prepare('DELETE FROM backups WHERE ready = 1'),
  ...(conId ? [env.DB.prepare('DELETE FROM trash WHERE con_id = ?').bind(conId)] : []),
];
/** Auf Wunsch gelöscht (Anmeldung, Konto): merken, damit eine Sicherung sie nicht zurückholt. */
export const erasedStmt = (env: Env, id: string) => env.DB.prepare('INSERT INTO erased (id, at_ms) VALUES (?, ?) ON CONFLICT(id) DO NOTHING').bind(id, Date.now());

/* ---------- Verwaltung (nur Admins) ---------- */
const row = async (env: Env, id: string) => (await env.DB.prepare('SELECT * FROM backups WHERE id = ? AND ready = 1').bind(id).first<{ id: string; created_ms: number; kind: string; version: string }>()) || fail(404, 'Diese Sicherung gibt es nicht mehr.');

export const listBackups = async (env: Env, owner = true) => json(await backupList(env, owner));
async function backupList(env: Env, owner: boolean) {
  const { results } = await env.DB.prepare('SELECT id, created_ms AS atMs, kind, version, bytes, row_count AS rows FROM backups WHERE ready = 1 ORDER BY created_ms DESC').all();
  const monthly = await monthlyOn(env);
  return { backups: results, keepDays: KEEP_DAYS, keepMonths: KEEP_MONTHS, monthly, texts: monthly ? await otherTexts(env) : [], owner };
}
export async function backupNow(env: Env, owner: boolean) {
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM backups WHERE kind IN ('hand', 'vorher', 'datei')").first<{ n: number }>();
  if ((n?.n || 0) >= 10) fail(409, 'Es liegen schon 10 Sicherungen von Hand hier. Bitte zuerst eine löschen.');
  await createBackup(env, 'hand'); return listBackups(env, owner);
}

/** Was ginge verloren, was käme zurück? Vergleich nach ID für die Bereiche, die Menschen kennen. */
export async function backupPreview(env: Env, id: string) {
  const b = await row(env, id);
  const part = (tbl: string) => `(SELECT json_extract(j.value, '$[' || (SELECT key FROM json_each(p.cols) WHERE value = 'id') || ']') AS id FROM backup_parts p, json_each(p.data) j WHERE p.backup_id = ?1 AND p.tbl = '${tbl}')`;
  const one = (tbl: string, cond = '') => `(SELECT COUNT(*) FROM ${tbl} t WHERE t.id NOT IN ${part(tbl)}${cond}) AS ${tbl}_neu, (SELECT COUNT(*) FROM ${part(tbl)} s WHERE s.id NOT IN (SELECT id FROM ${tbl}) AND s.id NOT IN (SELECT id FROM erased)) AS ${tbl}_weg`;
  const tabs = ['cons', 'registrations', 'game_tables', 'people', 'accounts', 'expenses'];
  const out: Record<string, { added: number; missing: number }> = {};
  for (const t of tabs) { // einzeln, damit keine Abfrage zu lange läuft
    const r = await env.DB.prepare('SELECT ' + one(t)).bind(id).first<Record<string, number>>();
    out[t] = { added: r?.[t + '_neu'] || 0, missing: r?.[t + '_weg'] || 0 };
  }
  return json({ backup: { id: b.id, atMs: b.created_ms, kind: b.kind, version: b.version }, changes: out });
}

/**
 * Zurückspielen: Die ganze Verwaltung ist danach auf dem Stand der Sicherung. Vorher entsteht eine Sicherung des jetzigen Stands.
 * Zeilen werden angeglichen statt gelöscht und neu angelegt – sonst rissen die Verweise z. B. alle Anmeldungen auf Geräten mit.
 */
export async function restoreBackup(env: Env, id: string) {
  await row(env, id);
  const now = await schema(env);
  const { results } = await env.DB.prepare('SELECT tbl, MAX(cols) AS cols FROM backup_parts WHERE backup_id = ? GROUP BY tbl').bind(id).all<{ tbl: string; cols: string }>();
  const saved = new Map(results.map(r => [r.tbl, JSON.parse(r.cols) as string[]]));
  if (!saved.has('cons')) fail(409, 'Diese Sicherung enthält keine Con.');
  const before = await createBackup(env, 'vorher');
  const top = (await env.DB.prepare('SELECT MAX(rev) AS n FROM cons').first<{ n: number | null }>())?.n || 0;
  const jobs = [...now.values()].filter(t => !LEDGER.has(t.name));
  const at = (cols: string[], c: string) => `json_extract(j.value, '$[${cols.indexOf(c)}]')`;
  const from = `FROM backup_parts p, json_each(p.data) j WHERE p.backup_id = ?1 AND p.tbl = ?2`;
  const del: D1PreparedStatement[] = [], ins: D1PreparedStatement[] = [];
  for (const t of jobs) {
    const cols = saved.get(t.name), keep = t.name === 'settings' ? ` AND key NOT IN ${KEEP_SETTINGS}` : t.name === 'invite_optout' ? ' AND 0' : ''; // wer Einladungen abbestellt hat, bleibt abbestellt
    if (!cols) { // gab es damals nicht oder war leer: leeren, außer die Tabelle kam erst mit einem Update dazu
      del.push(env.DB.prepare(`DELETE FROM ${q(t.name)} WHERE 1${keep}`)); continue;
    }
    const use = t.cols.filter(c => cols.includes(c)), pk = t.pk.filter(Boolean);
    if (!pk.length || !pk.every(c => use.includes(c))) del.push(env.DB.prepare(`DELETE FROM ${q(t.name)}`));
    else del.push(env.DB.prepare(`DELETE FROM ${q(t.name)} WHERE (${pk.map(q).join(', ')}) NOT IN (SELECT ${pk.map(c => at(cols, c)).join(', ')} ${from})${keep}`).bind(id, t.name));
    const rest = use.filter(c => !pk.includes(c));
    ins.push(env.DB.prepare(`INSERT INTO ${q(t.name)} (${use.map(q).join(', ')}) SELECT ${use.map(c => at(cols, c)).join(', ')} ${from}${t.name === 'settings' ? ` AND ${at(cols, 'key')} NOT IN ${KEEP_SETTINGS}` : ''}`
      + (pk.length && pk.every(c => use.includes(c)) ? ` ON CONFLICT (${pk.map(q).join(', ')}) DO ${rest.length ? 'UPDATE SET ' + rest.map(c => `${q(c)} = excluded.${q(c)}`).join(', ') : 'NOTHING'}` : '')).bind(id, t.name));
  }
  await env.DB.batch([
    env.DB.prepare('PRAGMA defer_foreign_keys = ON'), ...del, ...ins,
    // Auf Wunsch Gelöschtes bleibt gelöscht; was wieder da ist, braucht keinen Platz mehr im Papierkorb
    env.DB.prepare("DELETE FROM cook_entries WHERE who IN (SELECT 'r:' || id FROM registrants WHERE registration_id IN (SELECT id FROM erased))"),
    env.DB.prepare('DELETE FROM mailing_recipients WHERE registration_id IN (SELECT id FROM erased)'),
    env.DB.prepare('DELETE FROM registrants WHERE registration_id IN (SELECT id FROM erased)'),
    env.DB.prepare('DELETE FROM registrations WHERE id IN (SELECT id FROM erased)'),
    env.DB.prepare('UPDATE registrants SET account_id = NULL WHERE account_id IN (SELECT id FROM erased)'),
    env.DB.prepare('DELETE FROM accounts WHERE id IN (SELECT id FROM erased)'),
    env.DB.prepare('DELETE FROM orga_keys WHERE key_hash IN (SELECT id FROM erased)'), // gesperrte Links bleiben gesperrt
    env.DB.prepare('DELETE FROM kitchen_keys WHERE key_hash IN (SELECT id FROM erased)'),
    env.DB.prepare('DELETE FROM trash WHERE id IN (SELECT id FROM registrations)'),
    // Der Stand jeder Con wird nie kleiner: Offene Seiten und der Zwischenspeicher der Pinnwand erkennen daran, dass sich etwas geändert hat
    env.DB.prepare('UPDATE cons SET rev = MAX(rev, ?) + 1').bind(top),
  ]);
  return before;
}

/** Herunterladen: Kopf und Teile einzeln – der Browser setzt die Datei zusammen, so bleibt jede Anfrage klein. */
export async function backupParts(env: Env, id: string, after: number) {
  const b = await row(env, id);
  const { results } = await env.DB.prepare('SELECT rowid AS r, tbl, n, cols, data FROM backup_parts WHERE backup_id = ? AND rowid > ? ORDER BY rowid LIMIT 8').bind(id, after).all<{ r: number; tbl: string; n: number; cols: string; data: string }>();
  return json({ head: { format: 'con-verwaltung-sicherung', atMs: b.created_ms, version: b.version }, parts: results.map(p => ({ tbl: p.tbl, n: p.n, cols: p.cols, data: p.data })), next: results.length === 8 ? results[7].r : null });
}
/** Hochladen einer heruntergeladenen Datei in Teilen. Danach steht sie in der Liste und lässt sich wie jede andere zurückspielen. */
export async function backupUpload(req: Request, env: Env) {
  const b = await readBody(req, 4e6), tabs = await schema(env);
  let id = String(b.id || '');
  if (!id) {
    const atMs = Number(b.atMs);
    if (b.format !== 'con-verwaltung-sicherung' || !Number.isFinite(atMs)) fail(400, 'Das ist keine Sicherungsdatei der Con-Verwaltung.');
    id = randomToken().slice(0, 16);
    await env.DB.batch([env.DB.prepare('DELETE FROM backups WHERE ready = 0'),
      env.DB.prepare("INSERT INTO backups (id, created_ms, kind, version, ready) VALUES (?, ?, 'datei', ?, 0)").bind(id, atMs, String(b.version || '').slice(0, 20))]);
  } else if (!(await env.DB.prepare('SELECT 1 AS x FROM backups WHERE id = ? AND ready = 0').bind(id).first())) fail(404, 'Das Hochladen wurde abgebrochen. Bitte noch einmal beginnen.');
  const parts = Array.isArray(b.parts) ? b.parts.slice(0, 20) as { tbl?: unknown; n?: unknown; cols?: unknown; data?: unknown }[] : [];
  const stmts = parts.flatMap(p => {
    const t = tabs.get(String(p.tbl)); if (!t) return []; // Tabelle gibt es nicht (mehr)
    let cols: unknown, data: unknown; try { cols = JSON.parse(String(p.cols)); data = JSON.parse(String(p.data)); } catch { fail(400, 'Die Sicherungsdatei ist beschädigt.'); }
    if (!Array.isArray(cols) || !cols.every(c => typeof c === 'string' && /^[a-z0-9_]{1,40}$/i.test(c)) || !Array.isArray(data) || !data.every(r => Array.isArray(r) && r.length === (cols as string[]).length)) fail(400, 'Die Sicherungsdatei ist beschädigt.');
    return [env.DB.prepare('INSERT INTO backup_parts (backup_id, tbl, n, cols, data) VALUES (?, ?, ?, ?, ?)').bind(id, t.name, Number(p.n) || 0, JSON.stringify(cols), JSON.stringify(data))];
  });
  if (stmts.length) await env.DB.batch(stmts);
  if (b.done !== true) return json({ id });
  await env.DB.prepare(`UPDATE backups SET ready = 1, bytes = (SELECT COALESCE(SUM(length(CAST(data AS BLOB))), 0) FROM backup_parts WHERE backup_id = ?1),
    row_count = (SELECT COALESCE(SUM(json_array_length(data)), 0) FROM backup_parts WHERE backup_id = ?1) WHERE id = ?1`).bind(id).run();
  return listBackups(env);
}
export async function deleteBackup(env: Env, id: string) { await row(env, id); await env.DB.prepare('DELETE FROM backups WHERE id = ?').bind(id).run(); return listBackups(env); }
