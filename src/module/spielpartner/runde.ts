import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, bump, orgaOf, personOf, range } from '../../con';
import { zonedMs, whenText } from '../../tz';
import { line } from '../../rules';
import { defaultLang, tf } from '../../i18n/i18n';
import { pushTo } from '../pinnwand/push';
import { LEVELS } from '../pinnwand/tables';
import { placeText } from '../pinnwand/benachrichtigungen';

/**
 * Spielpartner finden: „Ich suche eine Runde“ (je Person mehrere Zeiten, ohne Überschneidung), sichtbar mit Anzeigenamen für alle auf
 * der Pinnwand. Der Eintrag läuft am Ende der Verfügbarkeit ab; wer in dieser Zeit irgendwo mitspielt, ist raus.
 * Wer einen Tisch eröffnet hat (oder die Orga), lädt Suchende ein: Push und eine Direktnachricht, je Tisch und Person einmal.
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
export const KINDS = ['Strategie', 'Familie', 'Party', 'Koop', 'Kartenspiel', 'Rätsel', 'Rollenspiel', 'Würfelspiel'];
const MAX_WINDOW_MS = 24 * 3600e3, MAX_PER_PERSON = 6;

export interface Seeker { id: string; person_id: string; name: string; nickname: string; from_ms: number; until_ms: number; dur_min: number; kinds: string; kind_text: string; level: string; explain: number; extra: number }
/** Aktive Einträge einer Con (für die Pinnwand). */
export async function seekersOf(env: Env, con: ConRow) {
  const { results } = await env.DB.prepare(`SELECT r.*, p.name, p.nickname FROM runde_gesucht r JOIN people p ON p.id = r.person_id
    WHERE r.con_id = ? AND r.until_ms > ? ORDER BY r.from_ms, p.name`).bind(con.id, Date.now()).all<Seeker>();
  return results.map(r => {
    let kinds: string[] = []; try { kinds = JSON.parse(r.kinds); } catch { /* leer */ }
    return { id: r.id, personId: r.person_id, name: r.name, nickname: r.nickname, fromMs: r.from_ms, untilMs: r.until_ms, durMin: r.dur_min, kinds, kindText: r.kind_text || '', level: r.level, explain: !!r.explain, extra: r.extra };
  });
}

/** Eintrag anlegen oder ändern (mit id: diesen eigenen Eintrag): Tag, von–bis (Uhrzeit), Dauer, Spielarten, Schwierigkeit, Regelerklärung, wie viele mitkommen. */
export async function saveSeek(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!, b = await readBody(req), r = range(con), now = Date.now();
  const day = String(b.day ?? '');
  if (!r.days.some(d => d.date === day)) fail(400, 'Bitte einen Tag der Con wählen.');
  const clock = (v: unknown) => { const s = String(v ?? ''); if (!/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(s)) fail(400, 'Bitte eine Uhrzeit wie 15:00 eingeben.'); return s; };
  const fromMs = zonedMs(day, clock(b.from), r.tz);
  let untilMs = zonedMs(day, clock(b.until), r.tz);
  if (untilMs <= fromMs) untilMs += 24 * 3600e3; // bis nach Mitternacht
  if (untilMs - fromMs > MAX_WINDOW_MS) fail(400, 'Bitte höchstens 24 Stunden am Stück.');
  if (untilMs <= now) fail(400, 'Diese Zeit ist schon vorbei.');
  if (fromMs >= r.overMs || untilMs <= r.startMs) fail(400, 'Bitte eine Zeit während der Con wählen.');
  const dur = Number(b.durMin ?? 0);
  if (!(dur === 0 || (Number.isInteger(dur) && dur >= 15 && dur <= 600))) fail(400, 'Ungültige Dauer.');
  const kinds = Array.isArray(b.kinds) ? [...new Set(b.kinds.map(String))] : [];
  if (kinds.some(k => !KINDS.includes(k))) fail(400, 'Unbekannte Spielart.');
  const kindText = line(b.kindText ?? '', 60, 'die eigene Spielart', false);
  const level = String(b.level ?? '');
  if (!LEVELS.includes(level)) fail(400, 'Ungültige Schwierigkeit.');
  const extra = Number(b.extra ?? 0);
  if (!(Number.isInteger(extra) && extra >= 0 && extra <= 5)) fail(400, 'Mitkommen können höchstens 5 weitere Personen.');
  const id = b.id ? String(b.id) : '';
  const { results: own } = await env.DB.prepare('SELECT id, from_ms, until_ms FROM runde_gesucht WHERE person_id = ? AND con_id = ? AND until_ms > ?')
    .bind(p.id, con.id, now).all<{ id: string; from_ms: number; until_ms: number }>();
  if (id && !own.some(o => o.id === id)) fail(404, 'Diese Suche gibt es nicht (mehr).');
  if (own.some(o => o.id !== id && o.from_ms < untilMs && o.until_ms > fromMs)) fail(409, 'Zu dieser Zeit suchst du schon eine Runde – bitte die Zeiten nicht überschneiden.');
  if (!id && own.length >= MAX_PER_PERSON) fail(400, 'Höchstens 6 Suchen gleichzeitig.');
  const vals = [fromMs, untilMs, dur, JSON.stringify(kinds), kindText, level, b.explain === true ? 1 : 0, extra] as const;
  await env.DB.batch([
    id ? env.DB.prepare('UPDATE runde_gesucht SET from_ms = ?, until_ms = ?, dur_min = ?, kinds = ?, kind_text = ?, level = ?, explain = ?, extra = ? WHERE id = ? AND person_id = ?').bind(...vals, id, p.id)
      : env.DB.prepare('INSERT INTO runde_gesucht (id, con_id, person_id, from_ms, until_ms, dur_min, kinds, kind_text, level, explain, extra, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(crypto.randomUUID(), con.id, p.id, ...vals, now),
    bump(env, con.id),
  ]);
  return json({ ok: true });
}

/** Suche beenden: eine (id) oder alle eigenen. */
export async function endSeek(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!, b = await readBody(req).catch(() => ({} as Record<string, unknown>));
  const del = b.id ? env.DB.prepare('DELETE FROM runde_gesucht WHERE id = ? AND person_id = ? AND con_id = ?').bind(String(b.id), p.id, con.id)
    : env.DB.prepare('DELETE FROM runde_gesucht WHERE person_id = ? AND con_id = ?').bind(p.id, con.id);
  await env.DB.batch([del, bump(env, con.id)]);
  return json({ ok: true });
}

/** GET runde/einladungen?tisch=<id>: wer zu diesem Tisch schon eingeladen ist (nur wer ihn eröffnet hat oder die Orga). */
export async function invitedTo(req: Request, env: Env, con: ConRow) {
  const t = await env.DB.prepare('SELECT id, host_id FROM game_tables WHERE id = ? AND con_id = ?').bind(new URL(req.url).searchParams.get('tisch') || '', con.id).first<{ id: string; host_id: string }>();
  if (!t) fail(404, 'Diesen Tisch gibt es nicht (mehr), oder er ist geschlossen.');
  const o = await orgaOf(req, env, con), p = await personOf(req, env, con, false);
  if (!o.orga && p?.id !== t!.host_id) fail(403, 'Einladen kann nur, wer den Tisch eröffnet hat (oder die Orga).');
  const { results } = await env.DB.prepare('SELECT person_id FROM runde_einladung WHERE table_id = ?').bind(t!.id).all<{ person_id: string }>();
  return json({ personIds: results.map(r => r.person_id) });
}

/** Einladen: nur wer den Tisch eröffnet hat oder die Orga; nur Suchende, deren Zeit zur Partie passt und die dort noch nicht sitzen. */
export async function inviteSeekers(req: Request, env: Env, con: ConRow) {
  const b = await readBody(req), now = Date.now();
  const t = await env.DB.prepare("SELECT * FROM game_tables WHERE id = ? AND con_id = ? AND status = 'open'").bind(String(b.tableId ?? ''), con.id)
    .first<{ id: string; game: string; host_id: string; start_ms: number; duration_min: number; max_players: number; room: string; spot: string }>();
  if (!t) fail(404, 'Diesen Tisch gibt es nicht (mehr), oder er ist geschlossen.');
  const o = await orgaOf(req, env, con), p = await personOf(req, env, con, false);
  if (!o.orga && p?.id !== t!.host_id) fail(403, 'Einladen kann nur, wer den Tisch eröffnet hat (oder die Orga).');
  if (t!.start_ms + t!.duration_min * 60e3 <= now) fail(400, 'Diese Partie ist schon vorbei.');
  const seated = await env.DB.prepare("SELECT COUNT(*) AS n FROM seats WHERE table_id = ? AND kind = 'player'").bind(t!.id).first<{ n: number }>();
  if ((seated?.n || 0) >= t!.max_players) fail(409, 'Der Tisch ist schon voll.');
  const ids = Array.isArray(b.personIds) ? [...new Set(b.personIds.map(String))].slice(0, 30) : [];
  if (!ids.length) fail(400, 'Bitte mindestens eine Person wählen.');
  const ph = ids.map(() => '?').join(',');
  // passend: Partie beginnt in ihrer Zeit, sitzt/wartet dort noch nicht, noch nicht eingeladen
  const { results } = await env.DB.prepare(`SELECT r.person_id FROM runde_gesucht r WHERE r.con_id = ? AND r.person_id IN (${ph}) AND r.until_ms > ?
      AND r.from_ms <= ? AND r.until_ms > ?
      AND r.person_id NOT IN (SELECT person_id FROM seats WHERE table_id = ?)
      AND r.person_id NOT IN (SELECT person_id FROM runde_einladung WHERE table_id = ?)`)
    .bind(con.id, ...ids, now, t!.start_ms, t!.start_ms, t!.id, t!.id).all<{ person_id: string }>();
  const to = results.map(r => r.person_id);
  if (!to.length) return json({ ok: true, invited: 0 });
  const L = await defaultLang(env), origin = env.ORIGIN || '';
  const where = [whenText(t!.start_ms, con.time_zone, L), placeText(t!, L)].filter(Boolean).join(' · ');
  const free = t!.max_players - (seated?.n || 0), from = p?.id || t!.host_id;
  const text = free === 1 ? tf('Hast du Lust auf {*}? {*} – noch 1 Platz frei. Auf der Pinnwand beim Tisch „Mitspielen“ tippen.', L, t!.game, where)
    : tf('Hast du Lust auf {*}? {*} – noch {*} Plätze frei. Auf der Pinnwand beim Tisch „Mitspielen“ tippen.', L, t!.game, where, String(free));
  // Zwei gleichzeitige Anfragen (Doppeltipp, zweites Gerät): Nachricht und Push nur, wenn diese Anfrage die Einladung wirklich anlegt
  const saved = await env.DB.batch<{ person_id: string }>([
    // Direktnachricht, damit es auch ohne Push ankommt (nicht an sich selbst)
    ...to.filter(id => id !== from).map(id => env.DB.prepare(`INSERT INTO direct_messages (id, con_id, from_id, to_id, topic, text, created_ms)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE NOT EXISTS (SELECT 1 FROM runde_einladung WHERE table_id = ?8 AND person_id = ?4)`)
      .bind(crypto.randomUUID(), con.id, from, id, line(tf('Einladung: {*}', L, t!.game), 80, 'einen Anlass', false), text, now, t!.id)),
    ...to.map(id => env.DB.prepare('INSERT OR IGNORE INTO runde_einladung (table_id, person_id, con_id, at_ms) VALUES (?, ?, ?, ?) RETURNING person_id').bind(t!.id, id, con.id, now)),
    bump(env, con.id),
  ]);
  const fresh = saved.flatMap(r => (r.results || []).map(x => x.person_id)).filter(Boolean);
  if (!fresh.length) return json({ ok: true, invited: 0 });
  const job = pushTo(env, fresh, { title: tf('🎲 Einladung: {*}', L, t!.game), body: where, url: origin + '/c/' + con.slug + '?t=' + encodeURIComponent(t!.id), tag: 'runde-' + t!.id.slice(0, 8) }, origin);
  if (env.CTX) env.CTX.waitUntil(job); else await job;
  const res = json({ ok: true, invited: fresh.length }); res.headers.set('x-notify', fresh.filter(id => id !== from).join(',')); // offene Pinnwand der Eingeladenen: neue Nachricht sofort zeigen
  return res;
}

/** Wer in seiner gesuchten Zeit irgendwo mitspielt, sucht nicht mehr. */
export const foundStmt = (env: Env, personId: string, startMs: number) =>
  env.DB.prepare('DELETE FROM runde_gesucht WHERE person_id = ? AND from_ms <= ? AND until_ms > ?').bind(personId, startMs, startMs);
/** Abgelaufene Einträge löschen (Zeitplan). */
export const pruneSeeks = (env: Env) => env.DB.prepare('DELETE FROM runde_gesucht WHERE until_ms < ?').bind(Date.now() - 3600e3).run();
