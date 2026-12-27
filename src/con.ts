import type { Env } from './env';
import { captureBeforeDelete } from './kennzahlen';
import { ApiError, bearer } from './http';
import { sha256Hex } from './crypto';
import { clearPrefixStmt } from './lock';
import { datePlus, whenText, zonedMs } from './tz';
import { themeOf } from './theme';
import { modulesOf } from './modulkatalog';
import { isDemo } from './demo/demo-basis';
import { touchAccount, touchAdmin } from './module/konten/aktiv';
import { keepPaymentsStmt } from './zahlungen';
import { keepNoStmts, notRevoked } from './einwilligung';
import { TURBO_SQL } from './turbo';

export interface ConRow {
  turbo_until?: number | null;
  id: string; slug: string; name: string; subtitle: string; first_day: string; last_day: string;
  start_time: string; end_time: string; time_zone: string; status: string; settings: string; rev: number;
  /** seit wann im Archiv (ms), sonst null */
  archived_ms?: number | null;
  /** nur berechnet (asArchived): fällig, in der Datenbank aber noch aktiv */
  due?: boolean;
}
export interface ConSettings {
  /** Mitspielen/Warteliste nur zwischen Beginn und Ende (Orga immer). Standard an. */
  signupOnlyDuring: boolean;
  /** Tische eröffnen erst ab „JJJJ-MM-TT HH:MM“ (leer = sofort). */
  tablesFrom: string;
  /** Aussehen: Logo und Favicon (https-Adressen, leer = Standard). */
  logoUrl: string;
  faviconUrl: string;
  /** Farbschema: Vorlage (gruen, blau …) oder #rrggbb. */
  theme: string;
  /** Ort der Con (z. B. „Jugendherberge Musterstadt“, auch mehrzeilig als Adresse) – für {Con-Ort} in Texten und Mails; leer = nicht angegeben. */
  place: string;
  /** Felder beim Tisch eröffnen: Raum, Dauer, Hinweise an/aus; eigenes Feld mit Beschriftung (z. B. „Tisch-Nr.“). */
  tableFields: TableFields;
  /** Pinnwand nur für Angemeldete (true), für alle (false), automatisch (fehlt: zu, sobald die Con Anmeldungen hat). */
  boardClosed?: boolean;
  /** Essenszeiten je Datum. */
  essen?: Record<string, Record<string, string>>;
  /** Admin hat die Con nach dem automatischen Archivieren bewusst wieder aktiv gesetzt: nicht erneut archivieren. */
  keepActive?: boolean;
  /** Namen auf der Pinnwand: Vor- + Nachname („Anna Al.“, Standard) oder nur Nicknamen. */
  nameMode?: 'voll' | 'nick' | 'frei';
}
export interface ExtraField { on: boolean; label: string; required: boolean }
export interface TableFields { room: boolean;
  /** Feld „Tisch“: Auswahl aus der Tischliste (Standard aus) */
  spot: boolean; duration: boolean; description: boolean; extra: ExtraField; extra2: ExtraField; extra3: ExtraField;
  /** Dauerspiele (über mehrere Tage) dürfen alle eröffnen – sonst nur Orga/Admin */
  multiDayAll: boolean;
  /** Standardfelder für „Spielpartner finden“: Schwierigkeit, „Ich erkläre die Regeln“ (Standard aus) */
  level: boolean; explains: boolean;
  /** „Regelerklärer benötigt“: Hinweis auf der Karte, dort trägt sich jemand zum Erklären ein (Standard aus) */
  explainer: boolean;
  /** Raumpläne (für Fortgeschrittene): Bild je Raum mit platzierten Tischen in der Raumübersicht (Standard aus) */
  roomPlan: boolean }
/** Wirksame Felder beim Tisch eröffnen: Modul „Räume & Tische“ aus → ohne Raum, Tisch und Raumpläne (gespeichert bleibt die Einstellung). */
export function liveTableFields(c: Pick<ConRow, 'settings'>): TableFields {
  const F = settingsOf(c).tableFields;
  return modulesOf(c).raeume ? F : { ...F, room: false, spot: false, roomPlan: false };
}
/** Die drei eigenen Felder (Spalten in game_tables, Schlüssel in tableFields) */
export const EXTRA_KEYS = ['extra', 'extra2', 'extra3'] as const;
export type ExtraKey = typeof EXTRA_KEYS[number];
export function tableFieldsOf(v: unknown): TableFields {
  const f = (v && typeof v === 'object' ? v : {}) as Record<string, any>;
  const one = (raw: unknown): ExtraField => {
    const x = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>, label = typeof x.label === 'string' ? x.label.trim().slice(0, 20) : '';
    return { on: x.on === true && !!label, label, required: x.required === true };
  };
  return { room: f.room !== false, spot: f.spot === true, duration: f.duration !== false, description: f.description !== false, extra: one(f.extra), extra2: one(f.extra2), extra3: one(f.extra3), multiDayAll: f.multiDayAll === true, level: f.level === true, explains: f.explains === true, explainer: f.explainer === true, roomPlan: f.roomPlan === true };
}
/** Eigene Felder eines Tisches als „Beschriftung Wert“ (nur ausgefüllte; ausgeschaltete Felder zeigen ihren alten Wert weiter). */
export const extrasText = (F: TableFields, t: Record<string, unknown>) =>
  EXTRA_KEYS.map(k => t[k] ? (F[k].label ? F[k].label + ' ' : '') + t[k] : '').filter(Boolean).join(' · ');
export const OVER_AFTER_MS = 3600e3;     // eine Stunde nach Ende: „Die Con ist vorbei“
export const ARCHIVE_AFTER_MS = 3600e3;  // Partie eine Stunde nach ihrem Ende ins Archiv

export function settingsOf(c: Pick<ConRow, 'settings'>): ConSettings {
  let s: Partial<ConSettings> = {};
  try { s = JSON.parse(c.settings || '{}'); } catch { /* Standard */ }
  const str = (v: unknown) => typeof v === 'string' ? v : '';
  return { ...s, signupOnlyDuring: s.signupOnlyDuring !== false, tablesFrom: str(s.tablesFrom), logoUrl: str(s.logoUrl), faviconUrl: str(s.faviconUrl), theme: themeOf(s.theme), place: str(s.place), tableFields: tableFieldsOf(s.tableFields) };
}
/**
 * Ist die Pinnwand geschlossen (nur Personen mit Konto aus einer bezahlten Anmeldung und von der Orga angelegte)?
 * Automatisch: zu, sobald die Anmeldung offen ist oder es (nicht gelöschte, nicht stornierte) Anmeldungen gibt – und danach auch,
 * wenn die Anmeldedaten nach der Con gelöscht wurden.
 */
export async function boardClosed(env: Env, c: ConRow): Promise<boolean> {
  if (!modulesOf(c).konten) return false; // ohne Teilnehmer-Konten kann sich niemand mit Benutzername anmelden
  const s = settingsOf(c);
  if (typeof s.boardClosed === 'boolean') return s.boardClosed;
  const any = await env.DB.prepare("SELECT 1 AS x FROM registrations WHERE con_id = ? AND status IN ('confirmed', 'waitlist', 'pending') LIMIT 1").bind(c.id).first();
  if (any) return true;
  const r = await env.DB.prepare('SELECT data FROM reg_settings WHERE con_id = ?').bind(c.id).first<{ data: string }>();
  // Nach der Con gelöschte Anmeldungen: bleibt zu – sonst stünden Namen und Tische plötzlich für alle offen, bis auch die Pinnwand-Daten weg sind
  try { const s = r ? JSON.parse(r.data) as { enabled?: boolean; purgedMs?: number } : {}; return !!s.enabled || afterEnd(c, s.purgedMs); } catch { return false; }
}
/** „Daten nach der Con“: Schritt nach dem Ende der Con gelaufen? (Vor dem Ende gelöschte Testdaten zählen nicht – dann geht es normal weiter.) */
const afterEnd = (c: ConRow, purgedMs?: number) => { const end = range(c).endMs; return !!purgedMs && purgedMs >= end && Date.now() >= end; };
export const GONE_MSG = 'Diese Con ist vorbei und ihre Pinnwand-Daten sind gelöscht – neue Einträge gibt es hier nicht mehr.';
/** Pinnwand-Daten nach der Con gelöscht: Es legt sich niemand mehr neu an (sonst käme Gelöschtes über Konto oder PIN zurück). */
export const boardGone = (c: ConRow) => afterEnd(c, (settingsOf(c) as unknown as { boardPurgedMs?: number }).boardPurgedMs);
export function needBoard(c: ConRow) { if (boardGone(c)) throw new ApiError(410, GONE_MSG); }
/** Private Nachrichten nach der Con gelöscht: keine neuen mehr. */
export function needMessages(c: ConRow) {
  if (afterEnd(c, (settingsOf(c) as unknown as { messagesPurgedMs?: number }).messagesPurgedMs)) throw new ApiError(410, 'Diese Con ist vorbei und ihre privaten Nachrichten sind gelöscht – neue lassen sich hier nicht mehr schreiben.');
}
/**
 * Darf diese Anfrage die Pinnwand ansehen? Offene Pinnwand: alle. Geschlossene („nur für Angemeldete“): Orga und Admins
 * sowie Personen dieser Con mit gültiger Anmeldung (Kopfzeile x-viewer, bis zu 5 Schlüssel der auf dem Gerät gespeicherten Personen).
 * Die Live-Verbindung prüft dasselbe selbst (hub.ts, auth).
 */
export async function viewerOk(req: Request, env: Env, con: ConRow): Promise<boolean> {
  if (!(await boardClosed(env, con))) return true;
  return authViewer(req, env, con);
}
/** Berechtigt unabhängig vom Zustand der Pinnwand: Orga/Admin oder gültige Anmeldung einer Person dieser Con. */
export async function authViewer(req: Request, env: Env, con: ConRow): Promise<boolean> {
  if ((await orgaOf(req, env, con)).orga) return true;
  const raw = req.headers.get('x-viewer') || req.headers.get('x-person') || '';
  for (const t of raw.split(',').map(s => s.trim()).filter(s => s.length >= 20).slice(0, 5)) {
    const v = await env.DB.prepare('SELECT p.account_id FROM person_sessions s JOIN people p ON p.id = s.person_id WHERE s.token_hash = ? AND s.con_id = ?').bind(await sha256Hex(t), con.id).first<{ account_id: string | null }>();
    if (v) { await touchAccount(env, v.account_id); return true; } // Mitlesen mit Konto = Konto aktiv
  }
  return false;
}
/** Zugang beendet: Live-Verbindungen dieser Cons neu prüfen lassen (Geräte verbinden sich neu). Nur bei geschlossener Pinnwand –
 *  bei offener darf ohnehin jeder mitlesen. Fehler hier halten nichts auf. */
export async function reauthLive(env: Env, conIds: string[]) {
  for (const id of [...new Set(conIds)]) {
    try {
      const c = await env.DB.prepare('SELECT * FROM cons WHERE id = ?').bind(id).first<ConRow>();
      if (!c || !(await boardClosed(env, c))) continue;
      await (env.HUB.get(env.HUB.idFromName(id)) as unknown as { reauth(): Promise<number> }).reauth();
    } catch (e) { console.error('reauth', e); }
  }
}
/** Wie reauthLive, für alle Cons (z. B. wenn ein Admin entfernt wird: Admin-Sitzungen gelten überall). */
export async function reauthAllLive(env: Env) {
  const ids = (await env.DB.prepare('SELECT id FROM cons').all<{ id: string }>()).results.map(r => r.id);
  await reauthLive(env, ids);
}
export const CLOSED_VIEW_MSG = 'Diese Pinnwand sehen nur angemeldete Teilnehmende. Bitte einloggen.';
/** Name + PIN auf der geschlossenen Pinnwand: dieselbe Antwort, egal ob es den Namen gibt. */
export const CLOSED_PIN_MSG = 'Name oder PIN stimmt nicht. Diese Pinnwand ist nur für angemeldete Teilnehmende: Bitte öffne den Link aus deiner Zugangs-Mail oder lass dir hier einen neuen schicken. Mit Name und PIN geht es nur für Personen, die die Orga angelegt hat.';
/** Nur das Ende der Con – ohne die übrigen Zeitpunkte von range() auszurechnen (Listen mit vielen Cons). */
export const endMsOf = (c: Pick<ConRow, 'last_day' | 'end_time' | 'time_zone'>) => zonedMs(c.last_day, c.end_time, c.time_zone);
export function range(c: ConRow) {
  const s = settingsOf(c), tz = c.time_zone, days: { date: string; wd: number }[] = [];
  for (let d = c.first_day; d <= c.last_day; d = datePlus(d, 1)) days.push({ date: d, wd: new Date(d + 'T12:00:00Z').getUTCDay() });
  const endMs = zonedMs(c.last_day, c.end_time, tz);
  return {
    tz, days, settings: s,
    fromMs: zonedMs(c.first_day, '00:00', tz), toMs: zonedMs(c.last_day, '24:00', tz),
    startMs: zonedMs(c.first_day, c.start_time, tz), endMs, overMs: endMs + OVER_AFTER_MS,
    tablesFromMs: s.tablesFrom ? zonedMs(s.tablesFrom.slice(0, 10), s.tablesFrom.slice(11), tz) : 0,
  };
}
export type Range = ReturnType<typeof range>;
export const when = (ms: number, r: Range) => whenText(ms, r.tz);

export async function loadCon(env: Env, slug: string, board = false): Promise<ConRow> {
  const sql = board ? `SELECT *, (${TURBO_SQL}) AS turbo_until FROM cons WHERE slug = ?` : 'SELECT * FROM cons WHERE slug = ?';
  const c = await env.DB.prepare(sql).bind(String(slug).toLowerCase()).first<ConRow>();
  if (!c) throw new ApiError(404, 'Diese Con gibt es nicht.');
  return asArchived(env, c);
}

/* ---------- Vergangen → archiviert ---------- */
/** Eine Woche nach dem Ende wird eine Con archiviert: Dann sieht sie nur noch der Admin. */
export const ARCHIVE_CON_AFTER_MS = 7 * 864e5;
/** Wann eine aktive Con archiviert wird (null: nie automatisch – Entwurf, schon archiviert oder bewusst wieder aktiv). */
export function archiveAtMs(c: ConRow): number | null {
  if (c.status !== 'active' || settingsOf(c).keepActive) return null;
  return endMsOf(c) + ARCHIVE_CON_AFTER_MS;
}
export const dueForArchive = (c: ConRow, now = Date.now()) => { const at = archiveAtMs(c); return at !== null && now >= at; };
/** Fällige Cons gelten sofort als archiviert. Lesen schreibt nichts, das macht allein der Wartungslauf (autoArchive); Demo: nie. */
export const asArchived = (env: Env, c: ConRow): ConRow =>
  !isDemo(env) && dueForArchive(c) ? { ...c, status: 'archived', archived_ms: c.archived_ms ?? Date.now(), due: true } : c;
// rev: Wurde die Con seit dem Lesen geändert (z. B. Ende verschoben), entscheidet erst der nächste Lauf
const archiveStmt = (env: Env, c: ConRow) => env.DB.prepare("UPDATE cons SET status = 'archived', archived_ms = ?, rev = rev + 1 WHERE id = ? AND status = 'active' AND rev = ?").bind(Date.now(), c.id, c.rev);
/** Alle fälligen Cons archivieren (Zeitplan). */
export async function autoArchive(env: Env): Promise<number> {
  if (isDemo(env)) return 0; // Demo: nichts archivieren (sonst ginge es über ein Datum in der Vergangenheit doch); die Nacht setzt ohnehin zurück
  // Vorauswahl großzügig (Zeitzonen von UTC−12 bis UTC+14); die genaue Frist prüft dueForArchive
  const { results } = await env.DB.prepare("SELECT * FROM cons WHERE status = 'active' AND last_day < ?").bind(new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10)).all<ConRow>();
  const due = results.filter(c => dueForArchive(c));
  if (!due.length) return 0;
  return (await env.DB.batch(due.map(c => archiveStmt(env, c)))).filter(r => r.meta.changes).length;
}
export const ARCHIVED_MSG = 'Diese Con ist vorbei. Ihre Daten sind nicht mehr einsehbar.';

/* ---------- Archivierte Cons automatisch löschen (auf Wunsch eines Admins) ---------- */
/** Nach wie vielen Monaten im Archiv eine Con gelöscht wird (0 = nie, Standard). */
export async function archiveDeleteMonths(env: Env): Promise<number> {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'archive_delete_months'").first<{ value: string }>();
  const n = Number(r?.value || 0);
  return Number.isInteger(n) && n > 0 ? n : 0;
}
/** Löschtermin einer archivierten Con (null: wird nicht automatisch gelöscht). */
export function deleteAtMs(c: Pick<ConRow, 'status'> & { archived_ms?: number | null }, months: number): number | null {
  if (!months || c.status !== 'archived' || !c.archived_ms) return null;
  const d = new Date(c.archived_ms); d.setUTCMonth(d.getUTCMonth() + months);
  return d.getTime();
}
/** Con endgültig löschen – mit allen Anmeldungen, Tischen, Personen, Nachrichten (Konten der Teilnehmenden bleiben).
 *  Wer zu künftigen Cons eingeladen werden möchte, bleibt vorher mit Name und E-Mail in der Einladungsliste (invite_contacts). */
export function deleteConStmts(env: Env, id: string): D1PreparedStatement[] {
  return [
    keepPaymentsStmt(env, id), // Zahlungsunterlagen überleben das Löschen der Con
    ...keepNoStmts(env, id),
    env.DB.prepare(`INSERT INTO invite_contacts (email, first_name, last_name, nickname, source_con, consent_ms, updated_ms)
        SELECT r.email, COALESCE(p.first_name, ''), COALESCE(p.last_name, ''), COALESCE(p.nickname, ''), c.name, MAX(r.consent_ms), ?2
        FROM registrations r JOIN cons c ON c.id = r.con_id LEFT JOIN registrants p ON p.registration_id = r.id AND p.sort = 0
        WHERE r.con_id = ?1 AND r.invite_ok = 1 AND r.status IN ('confirmed', 'waitlist', 'pending', 'purged') AND ${notRevoked('r.email', 'r.created_ms')} AND r.email NOT IN (SELECT email FROM invite_optout)
        GROUP BY r.email
        ON CONFLICT (email) DO UPDATE SET first_name = excluded.first_name, last_name = excluded.last_name, nickname = excluded.nickname,
          source_con = excluded.source_con, consent_ms = excluded.consent_ms, updated_ms = excluded.updated_ms WHERE excluded.consent_ms >= invite_contacts.consent_ms`).bind(id, Date.now()),
    env.DB.prepare('DELETE FROM mailing_recipients WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM mailings WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM registrants WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM registrations WHERE con_id = ?').bind(id),
    env.DB.prepare("DELETE FROM reg_guard WHERE con_id = ?1 OR con_id = 'tisch:' || ?1 OR (con_id > 'tisch:' || ?1 || ':' AND con_id < 'tisch:' || ?1 || ';')").bind(id), // je Tisch: tisch:<con>:<tisch>
    env.DB.prepare('DELETE FROM lodgings WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM lodging_types WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM reg_settings WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM trash WHERE con_id = ?').bind(id), // die ganze Con steckt noch bis zu 7 Tage in der Sicherung, danach fallen auch Monatssicherungen mit ihr weg (scrubBackups)
    env.DB.prepare('DELETE FROM activity WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM seen WHERE con_id = ?').bind(id),
    env.DB.prepare("DELETE FROM sessions WHERE kind = 'orga' AND con_id = ?").bind(id),
    ...['pin:', 'pinday:', 'orga:'].map(k => clearPrefixStmt(env, k + id + ':')),
    // Reihenfolge wegen Verweisen: erst Nachrichten/Plätze/Tische, dann Personen, zuletzt die Con
    env.DB.prepare('DELETE FROM direct_messages WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM market_items WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM game_wishes WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM game_interest WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM brought_games WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM runde_einladung WHERE con_id = ?').bind(id), // vor den Tischen (Fremdschlüssel)
    env.DB.prepare('DELETE FROM game_tables WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM calendar_keys WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM notify_prefs WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM runde_gesucht WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM programme WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM people WHERE con_id = ?').bind(id),
    env.DB.prepare('DELETE FROM cons WHERE id = ?').bind(id),
  ];
}
/** Zeitplan: archivierte Cons löschen, deren Löschtermin vorbei ist (nur wenn ein Admin das eingeschaltet hat). */
export async function autoDeleteArchived(env: Env, now = Date.now()): Promise<string[]> {
  const months = await archiveDeleteMonths(env);
  if (!months) return [];
  const { results } = await env.DB.prepare("SELECT id, slug, status, archived_ms FROM cons WHERE status = 'archived' AND archived_ms IS NOT NULL").all<{ id: string; slug: string; status: string; archived_ms: number }>();
  const due = results.filter(c => { const at = deleteAtMs(c, months); return at !== null && now >= at; });
  for (const c of due) { await captureBeforeDelete(env, c.id); await env.DB.batch(deleteConStmts(env, c.id)); }
  return due.map(c => c.slug);
}

/** Orga-Recht für diese Con: Admin der Instanz oder Orga-Zugang der Con. */
export async function orgaOf(req: Request, env: Env, con: ConRow): Promise<{ admin: boolean; orga: boolean }> {
  const t = bearer(req);
  if (!t) return { admin: false, orga: false };
  // Admin-Sitzung zählt nur, solange der Admin noch existiert und ein Passwort hat (entfernte Admins: sofort raus)
  const r = await env.DB.prepare(`SELECT s.kind, s.con_id, a.id AS admin_id FROM sessions s
      LEFT JOIN admins a ON s.kind = 'admin' AND a.id = COALESCE(s.admin_id, 1) AND a.pw_hash != ''
      WHERE s.token_hash = ? AND s.expires_ms > ?`)
    .bind(await sha256Hex(t), Date.now()).first<{ kind: string; con_id: string | null; admin_id: number | null }>();
  const admin = r?.kind === 'admin' && !!r.admin_id;
  if (admin) await touchAdmin(env, r!.admin_id!);
  return { admin, orga: admin || (r?.kind === 'orga' && r.con_id === con.id) };
}
export async function requireOrga(req: Request, env: Env, con: ConRow) {
  const o = await orgaOf(req, env, con);
  if (!o.orga) throw new ApiError(401, 'Nur für die Orga dieser Con.');
  return o;
}
/** Vorplanung ist Sache der Admins, die Orga hilft vor Ort: diese Adressen (unter /api/c/<kürzel>/) sind für Orga-Links zu. */
const PLANNING = /^orga\/(regeln$|einladungen(\/|$)|rechnungen(\/|$)|anmeldung\/(einstellungen|texte-vorschau|plaetze-vorschau|zimmerarten(\/|$)|zimmer\/))/;
export const PLAN_ADMIN_MSG = 'Das machen nur Admins: Con und Anmeldung einrichten, Preise, Rechnungen und Einladungen.';
export const PRICE_ADMIN_MSG = 'Beträge, Tarife und „Helfer, ohne Kosten“ legen nur Admins fest.';
export async function guardPlanning(req: Request, env: Env, con: ConRow, rest: string) {
  if (PLANNING.test(rest) && !(await requireOrga(req, env, con)).admin) throw new ApiError(403, PLAN_ADMIN_MSG);
}
/** Zusage, Warteliste, Nachrücken, Ghosten: nur Admins (nicht über einen Orga-Link). */
export const DECIDE_ADMIN_MSG = 'Zusage und Warteliste vergeben nur Admins.';
export async function requireDecider(req: Request, env: Env, con: ConRow) {
  const o = await requireOrga(req, env, con);
  if (!o.admin) throw new ApiError(403, DECIDE_ADMIN_MSG);
  return o;
}

export interface PersonRow { id: string; con_id: string; name: string; name_key: string; nickname: string; pin_hash: string | null; pin_salt: string | null; email: string | null; account_id?: string | null; first_name?: string; last_name?: string; }
/** Handelnde Person (Kopfzeile x-person). */
export async function personOf(req: Request, env: Env, con: ConRow, required = true): Promise<(PersonRow & { tokenHash: string }) | null> {
  const t = (req.headers.get('x-person') || '').trim();
  if (!t) { if (required) throw new ApiError(401, 'Bitte zuerst mit Name und PIN anmelden.'); return null; }
  const h = await sha256Hex(t);
  const p = await env.DB.prepare(
    `SELECT p.* FROM person_sessions s JOIN people p ON p.id = s.person_id WHERE s.token_hash = ? AND s.con_id = ?`).bind(h, con.id).first<PersonRow>();
  if (!p) { if (required) throw new ApiError(401, 'Deine Anmeldung gilt nicht mehr. Bitte mit Name und PIN neu anmelden.', { relogin: true }); return null; }
  await touchAccount(env, p.account_id); // Pinnwand mit Konto benutzt = Konto aktiv (für „nach X Jahren ohne Nutzung löschen“)
  return { ...p, tokenHash: h };
}

/** Stand der Pinnwand hochzählen. Gehört zu jeder Änderung an etwas, das buildPart (board.ts) zeigt – sonst bleibt die Anzeige alt. */
export const bump = (env: Env, conId: string) => env.DB.prepare('UPDATE cons SET rev = rev + 1 WHERE id = ?').bind(conId);
/** Eine einzelne Änderung samt Hochzählen: beides oder nichts, auch wenn die Datenbank dazwischen abbricht. */
export const runBump = async (env: Env, conId: string, stmt: D1PreparedStatement) => (await env.DB.batch([stmt, bump(env, conId)]))[0];
export const logStmt = (env: Env, a: { con: string; table?: string | null; action: string; person?: string; actor?: string; details?: string; game?: string }) =>
  env.DB.prepare('INSERT INTO activity (con_id, table_id, action, person, actor, details, game, at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(a.con, a.table ?? null, a.action, a.person ?? '', a.actor ?? '', a.details ?? '', a.game ?? '', Date.now());

/** Darstellung „Name (Nick)“. */
export const display = (name: string, nick: string) => nick ? name + ' (' + nick + ')' : name;

/** Wird das Ende nachträglich in die Vergangenheit gelegt? Dann griffen Archivieren und automatisches Löschen sofort.
 *  (Eine Minute Spielraum: das Formular zeigt „24:00“ als 23:59.) */
export const movesIntoPast = (oldEndMs: number, newEndMs: number, now = Date.now()) => newEndMs < now && oldEndMs - newEndMs > 60e3;
/** Darf nur ein Admin: das Ende so weit vorziehen, dass die Con vorbei ist – bei eingeschaltetem automatischen Löschen auch schon,
 *  wenn sie dann in weniger als einer Woche endet (sonst ließe sich das Löschen über „Ende in einer Stunde“ auslösen). */
export const endTooSoon = (oldEndMs: number, newEndMs: number, autoDelete: boolean, now = Date.now()) =>
  oldEndMs - newEndMs > 60e3 && newEndMs < now + (autoDelete ? 7 * 864e5 : 0);
export const PAST_ADMIN_MSG = 'Das Ende so weit vorzuziehen, kann nur ein Admin: Die Con wäre vorbei oder – bei eingeschaltetem automatischen Löschen – in weniger als einer Woche zu Ende, und dann würden die Daten gelöscht.';

/**
 * Prüfwert der Felder, die das Con-Formular der Verwaltung speichert (Name, Zeitraum, „Tische ab“, Felder, Aussehen).
 * Die Verwaltung schickt ihn beim Speichern mit; passt er nicht mehr, hat inzwischen jemand anderes (oder das
 * Zurücksetzen der Demo) etwas geändert – dann wird nicht still mit dem alten Stand der Seite überschrieben.
 */
export function conFormStamp(con: ConRow): string {
  const s = settingsOf(con);
  return hashStamp([con.name, con.subtitle, con.first_day, con.last_day, con.start_time, con.end_time,
    s.signupOnlyDuring, s.tablesFrom, s.logoUrl, s.faviconUrl, s.theme, s.tableFields, s.place, con.time_zone]);
}
/** Kurzer Prüfwert eines Stands (für „Seite ist veraltet“-Prüfungen). */
export function hashStamp(value: unknown): string {
  const v = JSON.stringify(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < v.length; i++) { h ^= v.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + '.' + v.length.toString(36);
}
/** Stand von Essenszeiten, Mahlzeiten je Tag, Speiseplan und Koch-Einstellungen (Essensplan der Verwaltung). */
export const mealStamp = (con: ConRow) => mealStampOf(settingsOf(con) as unknown as Record<string, unknown>);
export function mealStampOf(s: Record<string, unknown>): string {
  return hashStamp([s.essen ?? null, s.mealPlan ?? null, s.menu ?? null, s.mealTimeMode ?? null, s.selfCater ?? null, s.mealModes ?? null, s.mealNotes ?? null]);
}
export const STALE_LIST = 'Diese Liste wurde inzwischen geändert (von jemand anderem oder auf einem anderen Gerät). Bitte die Seite neu laden und die Änderung noch einmal machen.';
