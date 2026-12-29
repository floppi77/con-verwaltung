import type { Env } from '../../env';
import { type ConRow, PAST_ADMIN_MSG, bump, endTooSoon, movesIntoPast, requireOrga, settingsOf } from '../../con';
import { zonedMs } from '../../tz';
import { ApiError, json, readBody } from '../../http';
import { CON_LABELS, restorePlaces } from '../../orga';
import { REG_LABELS, loadRegSettings, regSettingsFrom } from '../anmeldung/registration';
import { holdPrices } from '../anmeldung/preisliste';
import { DEMO_BLOCKED_MSG, DEMO_USER, isDemo } from '../../demo/demo-basis';
import { type Lang, langOf, t, tf } from '../../i18n/i18n';

/** Zeile aus dem Protokoll („Untertitel: „A“ → „B““) übersetzen: Bezeichnung und an/aus/leer ja, Texte in „…“ nie. */
const val = (v: string, lang: Lang) => lang !== 'en' ? v : /^„[\s\S]*“$/.test(v) ? '“' + v.slice(1, -1) + '”' : t(v, lang);
function detailLine(line: string, lang: Lang): string {
  if (lang !== 'en') return line;
  const m = line.match(/^(.+?): ([\s\S]*) → ([\s\S]*)$/);
  if (m) return t(m[1], lang) + ': ' + val(m[2], lang) + ' → ' + val(m[3], lang);
  const g = line.match(/^(.+?): geändert$/);
  if (g) return t(g[1], lang) + ': ' + t('geändert', lang);
  return t(line, lang);
}

/**
 * Änderungshistorie mit „Wiederherstellen“. Für Einstellungen – nie für Anmeldungen oder Personen – merkt sich das
 * Protokoll den Stand vor und nach einer Änderung, aber nur die Teile, die sich geändert haben (z. B. nur der Essensplan).
 * „Wiederherstellen“ schreibt genau diese Teile zurück. Hat sie seitdem jemand anders geändert, fragt die App erst nach.
 * Sehen und nutzen: Admins und Orga-Links der Con (Verwaltung › Admin › Änderungshistorie).
 */
export type UndoKind = 'con' | 'reg' | 'places';
type State = Record<string, unknown>;
export interface Undo { kind: UndoKind; before: State; after: State }

const CON_COLS = ['name', 'subtitle', 'first_day', 'last_day', 'start_time', 'end_time'] as const;
const SECRET = /pass|secret|token|code|key|hash|salt|smtp|api/i;
/** Marker für „gab es vorher nicht“ (Einstellung fehlte) – beim Wiederherstellen wird sie entfernt. */
const ABSENT = { $absent: true };
const isAbsent = (v: unknown) => !!v && typeof v === 'object' && (v as Record<string, unknown>).$absent === true;
/** Vergleich unabhängig von der Reihenfolge der Schlüssel (Speichern baut Einstellungen teils neu zusammen). */
const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(k => [k, (x as Record<string, unknown>)[k]])) : x) ?? 'undefined';
const parse = (s: string | null | undefined): Record<string, unknown> => { try { const v = JSON.parse(s || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };

/** Jetziger Stand der Einstellungen einer Art, flach: „col.name“, „set.essen“, „reg.prices“, „rooms“, „spots“. */
export async function readState(env: Env, conId: string, kind: UndoKind): Promise<State> {
  const out: State = {};
  if (kind === 'con') {
    const r = await env.DB.prepare(`SELECT ${CON_COLS.join(', ')}, settings FROM cons WHERE id = ?`).bind(conId).first<Record<string, string>>();
    if (!r) return out;
    for (const c of CON_COLS) out['col.' + c] = r[c] ?? '';
    // Wie das Formular vergleichen: fehlende und explizite Standardwerte sind gleich.
    for (const [k, v] of Object.entries(settingsOf({ settings: r.settings }))) if (!SECRET.test(k) && k !== 'endMovedMs') out['set.' + k] = v;
  } else if (kind === 'reg') {
    const r = await env.DB.prepare('SELECT data FROM reg_settings WHERE con_id = ?').bind(conId).first<{ data: string }>();
    for (const [k, v] of Object.entries(parse(r?.data))) if (!SECRET.test(k)) out['reg.' + k] = v;
  } else {
    // mit id: beim Wiederherstellen werden umbenannte Einträge zurückbenannt (Partien und Tische ziehen mit)
    out.rooms = (await env.DB.prepare('SELECT id, name, hint FROM rooms WHERE con_id = ? ORDER BY sort, name').bind(conId).all<{ id: string; name: string; hint: string }>()).results
      .map(r => ({ id: r.id, name: r.name, hint: r.hint }));
    out.spots = (await env.DB.prepare('SELECT id, name, hint, room FROM table_spots WHERE con_id = ? ORDER BY sort, name').bind(conId).all<{ id: string; name: string; hint: string; room: string }>()).results
      .map(r => ({ id: r.id, name: r.name, hint: r.hint, room: r.room }));
  }
  return out;
}

/** Nur die geänderten Teile (vorher/nachher); null = nichts geändert. */
export function diffState(kind: UndoKind, a: State, b: State): Undo | null {
  const before: State = {}, after: State = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (stable(a[k]) === stable(b[k])) continue;
    before[k] = k in a ? a[k] : ABSENT;
    after[k] = k in b ? b[k] : ABSENT;
  }
  return Object.keys(before).length ? { kind, before, after } : null;
}

/** Teile zurückschreiben (Werte aus „vorher“ bzw. dem jetzigen Stand beim Rückgängig-Rückgängig). */
async function writeState(env: Env, conId: string, kind: UndoKind, part: State) {
  const stmts: D1PreparedStatement[] = [], conRow = () => env.DB.prepare('SELECT * FROM cons WHERE id = ?').bind(conId).first<ConRow>();
  if (kind === 'con') {
    const r = await env.DB.prepare('SELECT settings FROM cons WHERE id = ?').bind(conId).first<{ settings: string }>();
    const s = parse(r?.settings), cols: string[] = [], vals: unknown[] = [];
    for (const [k, v] of Object.entries(part)) {
      if (k.startsWith('col.') && (CON_COLS as readonly string[]).includes(k.slice(4))) { cols.push(k.slice(4) + ' = ?'); vals.push(isAbsent(v) ? '' : v); }
      else if (k.startsWith('set.')) { if (isAbsent(v)) delete s[k.slice(4)]; else s[k.slice(4)] = v; }
    }
    stmts.push(env.DB.prepare(`UPDATE cons SET ${[...cols, 'settings = ?'].join(', ')} WHERE id = ?`).bind(...vals, JSON.stringify(s), conId));
    if ('set.modules' in part) { const con = (await conRow())!; stmts.push(...await holdPrices(env, con, { s: regSettingsFrom({ ...con, settings: JSON.stringify(s) }, { data: JSON.stringify(await loadRegSettings(env, con, true)) }) })); }
  } else if (kind === 'reg') {
    const r = await env.DB.prepare('SELECT data FROM reg_settings WHERE con_id = ?').bind(conId).first<{ data: string }>();
    const d = parse(r?.data);
    for (const [k, v] of Object.entries(part)) if (k.startsWith('reg.')) { if (isAbsent(v)) delete d[k.slice(4)]; else d[k.slice(4)] = v; }
    stmts.push(env.DB.prepare('INSERT INTO reg_settings (con_id, data, updated_ms) VALUES (?, ?, ?) ON CONFLICT (con_id) DO UPDATE SET data = excluded.data, updated_ms = excluded.updated_ms')
      .bind(conId, JSON.stringify(d), Date.now()));
    const con = (await conRow())!; stmts.push(...await holdPrices(env, con, { s: regSettingsFrom(con, { data: JSON.stringify(d) }) }));
  } else {
    const con = await conRow();
    if (!con) return;
    const list = (v: unknown) => (Array.isArray(v) ? v : []) as { id?: string; name: string; hint?: string; room?: string }[];
    if ('rooms' in part) await restorePlaces(env, con, 'rooms', list(part.rooms));
    if ('spots' in part) await restorePlaces(env, con, 'spots', list(part.spots));
    return; // zählt rev selbst hoch
  }
  stmts.push(bump(env, conId));
  await env.DB.batch(stmts);
}

/** Bezeichnung eines Teils für Rückfragen und die Anzeige. */
const LABEL: Record<string, string> = {
  'col.name': 'Name der Con', 'col.subtitle': 'Untertitel', 'col.first_day': 'Erster Tag', 'col.last_day': 'Letzter Tag', 'col.start_time': 'Beginn', 'col.end_time': 'Ende',
  'set.essen': 'Essenszeiten', 'set.mealPlan': 'Essensplan', 'set.menu': 'Speiseplan', 'set.mealCount': 'Zählung der Küche', 'set.modules': 'Module', 'set.quickPicks': 'Schnellauswahl',
  'set.tableFields': 'Felder beim Tisch eröffnen', 'set.look': 'Aussehen', 'set.boardClosed': 'Pinnwand nur für Angemeldete', 'set.printContact': 'Ansprechpersonen (Aushang)', rooms: 'Raumliste', spots: 'Tischliste',
};
const REG_PART: Record<string, string> = { meals: 'Verpflegung', prices: 'Preise', tariffs: 'Tarife', admission: 'Zusage', questions: 'Eigene Fragen', texts: 'Texte', mails: 'Mailtexte', privacyStand: 'Stand des Datenschutztextes' };
/** Bezeichnung wie in der Verwaltung; unbekannte Einstellungen allgemein (nie interne Schlüssel zeigen). */
export const partLabel = (k: string) => LABEL[k]
  || (k.startsWith('reg.') ? 'Anmeldung: ' + (REG_PART[k.slice(4)] || REG_LABELS[k.slice(4)] || 'weitere Einstellung') : '')
  || (k.startsWith('set.') ? CON_LABELS[k.slice(4)] || 'Weitere Einstellung' : k);

/** Diese Teile ändern nur Admins (wie beim Speichern) – also auch nur Admins stellen sie wieder her: alles zur Anmeldung, Eckdaten und Aussehen der Con, Module, Rechnungen. */
const ADMIN_ONLY = /^(reg|col)\.|^set\.(modules|theme|look|logoUrl|faviconUrl|place|rechnung.*|invoice.*)$/;
const adminOnly = (u: Undo) => Object.keys(u.before || {}).some(k => ADMIN_ONLY.test(k));
/** Jetziger Wert für die Rückfrage (nur einfache Werte; Listen und Gruppen nur mit Namen). */
const nowText = (v: unknown): string => {
  if (v === true) return 'an'; if (v === false) return 'aus';
  if (v === null || v === undefined || v === '' || isAbsent(v)) return 'leer';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string' && v.length <= 60 && !v.includes('\n')) return '„' + v + '“';
  return '';
};

/** GET orga/historie: Einstellungsänderungen dieser Con mit „Wiederherstellen“ (Admins und Orga-Links). */
export async function listHistory(req: Request, env: Env, con: ConRow) {
  const who = await requireOrga(req, env, con), lang = await langOf(req, env);
  const rows = (await env.DB.prepare(`SELECT id, ms, actor_kind, actor, area, action, detail, undo, restored_ms FROM audit_log
      WHERE con_id = ? AND undo IS NOT NULL ORDER BY id DESC LIMIT 200`).bind(con.id)
    .all<{ id: number; ms: number; actor_kind: string; actor: string; area: string; action: string; detail: string; undo: string; restored_ms: number | null }>()).results;
  return json({ entries: rows.map(r => {
    const u = parse(r.undo) as unknown as Undo;
    // gespeichert ist Deutsch; übersetzt wird beim Abrufen (Namen von Orga-Links und Texte in „…“ bleiben, wie sie sind)
    // Demo: keine Namen echter Admins
    const name = isDemo(env) && r.actor_kind === 'admin' && r.actor !== DEMO_USER ? 'Admin' : r.actor;
    return { id: r.id, ms: r.ms, actor: t(name, lang), actorKind: r.actor_kind, area: r.area, action: t(r.action, lang),
      detail: (r.detail || '').split('\n').map(l => detailLine(l, lang)).join('\n'), restoredMs: r.restored_ms,
      parts: [...new Set(Object.keys(u.before || {}).map(k => t(partLabel(k), lang)))], canRestore: who.admin || !adminOnly(u) };
  }) });
}

/** POST orga/historie/wiederherstellen {id, force}: Teile auf „vorher“ zurücksetzen; geändert seitdem → 409 mit Rückfrage. */
export async function restoreHistory(req: Request, env: Env, con: ConRow, log: (u: Undo, action: string) => Promise<number>) {
  const who = await requireOrga(req, env, con);
  const b = await readBody(req), id = Number(b.id);
  const r = await env.DB.prepare('SELECT id, ms, action, undo FROM audit_log WHERE id = ? AND con_id = ? AND undo IS NOT NULL').bind(id, con.id)
    .first<{ id: number; ms: number; action: string; undo: string }>();
  if (!r) throw new ApiError(404, 'Diesen Eintrag gibt es nicht (mehr).');
  const u = parse(r.undo) as unknown as Undo, now = await readState(env, con.id, u.kind);
  // Demo: Module umschalten ist dort gesperrt – auch nicht über den Umweg Wiederherstellen
  if (isDemo(env) && 'set.modules' in u.before) throw new ApiError(403, DEMO_BLOCKED_MSG, { demo: true });
  if (adminOnly(u) && !who.admin) throw new ApiError(403, 'Diesen Eintrag stellt nur ein Admin wieder her (Einrichtung der Con oder der Anmeldung).');
  const keys = Object.keys(u.before);
  const changed = keys.filter(k => stable(k in now ? now[k] : ABSENT) !== stable(u.after[k]));
  if (changed.length && b.force !== true) {
    const lang = await langOf(req, env), parts = [...new Set(changed.map(k => t(partLabel(k), lang)))];
    // mit dem jetzigen Wert, wo er sich kurz zeigen lässt
    const txt = [...new Set(changed.map(k => { const v = val(nowText(now[k]), lang); return t(partLabel(k), lang) + (v ? tf(' (jetzt {*})', lang, v) : ''); }))];
    return json({ error: tf('Seitdem wurde schon wieder geändert: {*}. Trotzdem auf den Stand vor dieser Änderung zurücksetzen?', lang, txt.join(', ')), conflict: true, parts }, 409);
  }
  // Zielstand: „gab es nicht“ heißt weglassen – daraus der Eintrag fürs Protokoll (selbst wieder rückgängig zu machen)
  const target: State = { ...now };
  for (const k of keys) { if (isAbsent(u.before[k])) delete target[k]; else target[k] = u.before[k]; }
  const back = diffState(u.kind, now, target);
  // Wiederherstellen eines früheren Zeitraums: für ein Ende in der Vergangenheit gilt dasselbe wie beim Speichern
  let past = false;
  if (u.kind === 'con' && ('col.last_day' in u.before || 'col.end_time' in u.before)) {
    const day = String(u.before['col.last_day'] ?? con.last_day), time = String(u.before['col.end_time'] ?? con.end_time);
    const oldEnd = zonedMs(con.last_day, con.end_time, con.time_zone), newEnd = zonedMs(day, time, con.time_zone);
    const auto = Object.keys((settingsOf(con) as unknown as { autoPurge?: object }).autoPurge || {}).length > 0;
    if (!who.admin && endTooSoon(oldEnd, newEnd, auto)) throw new ApiError(403, PAST_ADMIN_MSG);
    past = movesIntoPast(oldEnd, newEnd);
  }
  await writeState(env, con.id, u.kind, u.before);
  if (past) await env.DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.endMovedMs', ?) WHERE id = ?").bind(Date.now(), con.id).run();
  await env.DB.prepare('UPDATE audit_log SET restored_ms = ? WHERE id = ?').bind(Date.now(), r.id).run();
  const when = new Date(r.ms).toLocaleString('de-DE', { timeZone: con.time_zone, day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  // id des neuen Eintrags: damit bietet die Verwaltung gleich „Rückgängig“ an (= diesen Eintrag wiederherstellen)
  // eine Wiederherstellung zurücknehmen heißt „Rückgängig gemacht“ – kein „Wiederhergestellt: Wiederhergestellt: …“
  const orig = /^Wiederhergestellt: (.*) \(vom [^)]*\)$/.exec(r.action)?.[1];
  const title = orig != null ? 'Rückgängig gemacht: ' + orig : 'Wiederhergestellt: ' + r.action.replace(/^Rückgängig gemacht: /, '') + ' (vom ' + when + ')';
  const undoId = back ? await log(back, title) : 0;
  return json({ ok: true, undoId });
}
