import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, personOf } from '../../con';
import { gameKey } from '../../rules';
import { modulesOf } from '../../modulkatalog';
import { whenText } from '../../tz';
import { dateLocale } from '../../land';
import { defaultLang, tf } from '../../i18n/i18n';
import { pushTo } from './push';
import type { TableRow } from './tables';

/** Ort einer Partie: „Großer Saal · Tisch 3“ (ein Tisch, der mit einer Ziffer beginnt, bekommt das Wort davor – wie auf der Karte). */
export const placeText = (t: { room: string; spot?: string | null }, L: 'de' | 'en') => [t.room, t.spot && /^\d/.test(t.spot) ? tf('Tisch {*}', L, t.spot) : t.spot].filter(Boolean).join(' · ');

/* Benachrichtigungen je Person: Favoriten (= „Will ich spielen“ und Wunschspiele) und Erinnerung vor eigenen Partien.
 * Standard ist aus. Nachrücken, Mitteilungen der Orga, Essensabfragen und „Wunschspiel kommt mit“ bleiben unabhängig davon an. */

export type NotifyPrefs = { favNew: boolean; favFree: boolean; remindMin: 0 | 30 | 60 };
const NONE: NotifyPrefs = { favNew: false, favFree: false, remindMin: 0 };
const FAV_GAP_MS = 3600e3; // höchstens eine Favoriten-Nachricht je Spiel und Stunde
const REM_BATCH = 20;      // Erinnerungen je Alarm (Free-Plan: höchstens 50 Unteranfragen je Aufruf)

export async function prefsOf(env: Env, personId: string): Promise<NotifyPrefs> {
  const r = await env.DB.prepare('SELECT fav_new, fav_free, remind_min FROM notify_prefs WHERE person_id = ?').bind(personId)
    .first<{ fav_new: number; fav_free: number; remind_min: number }>();
  return r ? { favNew: !!r.fav_new, favFree: !!r.fav_free, remindMin: (r.remind_min === 30 || r.remind_min === 60 ? r.remind_min : 0) } : { ...NONE };
}
export async function getNotifyPrefs(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  return json({ ...(await prefsOf(env, p.id)), favorites: !!modulesOf(con).spiele });
}
export async function setNotifyPrefs(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!, b = await readBody(req);
  const m = Number(b.remindMin), remind = m === 30 || m === 60 ? m : 0;
  if (b.remindMin !== undefined && remind !== m && m !== 0) throw new ApiError(400, 'Erinnerung: aus, 30 oder 60 Minuten.');
  await env.DB.prepare(`INSERT INTO notify_prefs (person_id, con_id, fav_new, fav_free, remind_min, updated_ms) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(person_id) DO UPDATE SET fav_new = excluded.fav_new, fav_free = excluded.fav_free, remind_min = excluded.remind_min, updated_ms = excluded.updated_ms`)
    .bind(p.id, con.id, b.favNew === true ? 1 : 0, b.favFree === true ? 1 : 0, remind, Date.now()).run();
  if (remind) await kickReminders(env, con.id);
  return json({ ok: true, ...(await prefsOf(env, p.id)) });
}

/* ---------- Favoriten: neuer Tisch bzw. Platz frei ---------- */
/** Push an alle, die das Spiel als Favorit haben und diese Art eingeschaltet haben – außer `exclude` (Gastgeber, Sitzende, Wartende).
 *  Je Person höchstens eine Nachricht je Spiel und Stunde (über alle Tische und beide Arten). Fehler nie nach außen. */
export async function favoritePush(env: Env, con: ConRow, t: TableRow, kind: 'new' | 'free', exclude: string[] = []) {
  try {
    if (!modulesOf(con).spiele) return 0;
    const key = gameKey(t.game);
    if (!key) return 0;
    const col = kind === 'new' ? 'fav_new' : 'fav_free';
    const { results } = await env.DB.prepare(`SELECT i.person_id FROM game_interest i JOIN notify_prefs n ON n.person_id = i.person_id
        WHERE i.con_id = ?1 AND i.title_key = ?2 AND n.${col} = 1
          AND i.person_id != ?3 AND i.person_id NOT IN (SELECT person_id FROM seats WHERE table_id = ?4)`)
      .bind(con.id, key, t.host_id, t.id).all<{ person_id: string }>();
    const now = Date.now(), lk = (id: string) => 'fav:' + id + ':' + key;
    let ids = results.map(r => r.person_id).filter(id => !exclude.includes(id));
    // Mengenbremse je Person: wer in der letzten Stunde schon eine Nachricht zu diesem Spiel bekam, bekommt keine weitere
    const recent = new Set<string>();
    for (let i = 0; i < ids.length; i += 90) {
      const part = ids.slice(i, i + 90).map(lk);
      const { results: l } = await env.DB.prepare(`SELECT key FROM lockouts WHERE last_ms > ? AND key IN (${part.map(() => '?').join(',')})`).bind(now - FAV_GAP_MS, ...part).all<{ key: string }>();
      l.forEach(r => recent.add(r.key));
    }
    ids = ids.filter(id => !recent.has(lk(id)));
    if (!ids.length) return 0;
    const up = env.DB.prepare('INSERT INTO lockouts (key, fails, locked_until, last_ms) VALUES (?, 0, 0, ?) ON CONFLICT(key) DO UPDATE SET last_ms = excluded.last_ms');
    for (let i = 0; i < ids.length; i += 50) await env.DB.batch(ids.slice(i, i + 50).map(id => up.bind(lk(id), now)));
    const L = await defaultLang(env), origin = env.ORIGIN || '';
    const where = [whenText(t.start_ms, con.time_zone, L), placeText(t, L)].filter(Boolean).join(' · ');
    const job = pushTo(env, ids, {
      title: kind === 'new' ? tf('⭐ Neuer Tisch: {*}', L, t.game) : tf('⭐ Platz frei: {*}', L, t.game), body: where,
      url: origin + '/c/' + con.slug + '?t=' + encodeURIComponent(t.id), tag: 'favorit-' + key.slice(0, 20) }, origin);
    if (env.CTX) env.CTX.waitUntil(job); else await job;
    return ids.length;
  } catch (e) { console.error('favoritePush', e); return 0; }
}
/** Nach Abmelden/Entfernen/mehr Plätzen: ist (nach dem Nachrücken) wirklich ein Platz frei und die Partie noch nicht vorbei? */
export async function seatFreed(env: Env, con: ConRow, tableId: string) {
  const t = await env.DB.prepare("SELECT * FROM game_tables WHERE id = ? AND con_id = ? AND status = 'open'").bind(tableId, con.id).first<TableRow>();
  if (!t || t.start_ms + t.duration_min * 60e3 <= Date.now()) return 0;
  const c = await env.DB.prepare("SELECT COUNT(*) AS n FROM seats WHERE table_id = ? AND kind = 'player'").bind(t.id).first<{ n: number }>();
  if ((c?.n || 0) >= t.max_players) return 0;
  return favoritePush(env, con, t, 'free');
}

/** Regelerklärer gefunden: Push an alle am Tisch (Mitspielende und wer eröffnet hat, ohne Warteliste) – außer der Person, die erklärt. */
export async function explainerPush(env: Env, con: ConRow, t: TableRow, explainerId: string) {
  try {
    const { results } = await env.DB.prepare("SELECT person_id FROM seats WHERE table_id = ? AND kind = 'player'").bind(t.id).all<{ person_id: string }>();
    const ids = [...new Set([t.host_id, ...results.map(r => r.person_id)])].filter(id => id !== explainerId);
    if (!ids.length) return 0;
    const who = await env.DB.prepare('SELECT name FROM people WHERE id = ?').bind(explainerId).first<{ name: string }>();
    const L = await defaultLang(env), origin = env.ORIGIN || '';
    const job = pushTo(env, ids, { title: tf('📖 Regelerklärer gefunden: {*}', L, t.game),
      body: [tf('{*} erklärt die Regeln.', L, who?.name || ''), [whenText(t.start_ms, con.time_zone, L), placeText(t, L)].filter(Boolean).join(' · ')].join('\n'),
      url: origin + '/c/' + con.slug + '?t=' + encodeURIComponent(t.id), tag: 'regeln-' + t.id }, origin);
    if (env.CTX) env.CTX.waitUntil(job); else await job;
    return ids.length;
  } catch (e) { console.error('explainerPush', e); return 0; }
}

/** Partie verlegt (now = neuer Stand) oder gelöscht (now = null): Push an alle, die damit rechnen – Mitspielende, Warteliste, Regelerklärer
 *  und wer eröffnet hat – außer an die Person, die es geändert hat. In der offenen Pinnwand sagt es checkMoves (00-kern.js). */
export async function changePush(env: Env, con: ConRow, t: TableRow, now: TableRow | null, by: string) {
  try {
    if (t.start_ms + t.duration_min * 60e3 <= Date.now()) return 0; // war schon vorbei
    if (now && now.start_ms === t.start_ms && now.room === t.room && (now.spot || '') === (t.spot || '')) return 0;
    const { results } = await env.DB.prepare('SELECT person_id FROM seats WHERE table_id = ?').bind(t.id).all<{ person_id: string }>();
    const ids = [...new Set([t.host_id, t.explainer_id, ...results.map(r => r.person_id)])].filter((id): id is string => !!id && id !== by);
    if (!ids.length) return 0;
    const L = await defaultLang(env), origin = env.ORIGIN || '', x = now || t, where = [whenText(x.start_ms, con.time_zone, L), placeText(x, L)].filter(Boolean).join(' · ');
    const job = pushTo(env, ids, { title: now ? tf('🔁 Verlegt: {*}', L, x.game) : tf('❌ Abgesagt: {*}', L, x.game), body: now ? tf('Jetzt: {*}', L, where) : where,
      url: origin + '/c/' + con.slug + (now ? '?t=' + encodeURIComponent(t.id) : ''), tag: 'tisch-' + t.id }, origin);
    if (env.CTX) env.CTX.waitUntil(job); else await job;
    return ids.length;
  } catch (e) { console.error('changePush', e); return 0; }
}

/** Die Con liegt auf anderen Tagen: eine Nachricht an alle mit Benachrichtigungen, statt je Partie eine. */
export async function movedPush(env: Env, con: ConRow, shifted: boolean, gone: boolean) {
  try {
    const L = await defaultLang(env), origin = env.ORIGIN || '', day = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString(dateLocale(L), { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });
    const body = tf('Neuer Zeitraum: {*} bis {*}.', L, day(con.first_day), day(con.last_day)) + ' '
      + tf(!shifted ? 'Partien fallen weg. Bitte sieh in „Mein Plan“ nach.' : gone ? 'Die Partien ziehen mit, einzelne fallen weg. Bitte sieh in „Mein Plan“ nach.' : 'Die Partien ziehen mit. Bitte sieh in „Mein Plan“ nach.', L);
    const hub = env.HUB.get(env.HUB.idFromName(con.id)) as unknown as { pushAll(c: string, m: { title: string; body: string; url: string; tag?: string }, o: string, x: object): Promise<void> };
    await hub.pushAll(con.id, { title: tf('📅 Verschoben: {*}', L, con.name), body, url: origin + '/c/' + con.slug, tag: 'umzug' }, origin, {});
  } catch (e) { console.error('movedPush', e); }
}

/** Von der Leitung aus einer Partie genommen: Push an die betroffene Person (nicht, wenn sie es selbst war). */
export async function removedPush(env: Env, con: ConRow, t: TableRow, personId: string, by: string) {
  try {
    if (personId === by || t.start_ms + t.duration_min * 60e3 <= Date.now()) return;
    const L = await defaultLang(env), origin = env.ORIGIN || '';
    const job = pushTo(env, [personId], { title: tf('Nicht mehr eingetragen: {*}', L, t.game), body: [whenText(t.start_ms, con.time_zone, L), placeText(t, L)].filter(Boolean).join(' · '),
      url: origin + '/c/' + con.slug + '?t=' + encodeURIComponent(t.id), tag: 'tisch-' + t.id }, origin);
    if (env.CTX) env.CTX.waitUntil(job); else await job;
  } catch (e) { console.error('removedPush', e); }
}

/* ---------- Erinnerung vor eigenen Partien (Wecker im Live-Objekt der Con) ----------
 * Die Zeitpunkte stehen nicht im Speicher: Sie werden bei jedem Alarm aus der Datenbank berechnet. Verlegte, gelöschte oder
 * verlassene Partien brauchen deshalb kein Aufräumen. Eigene Partien: mitspielen (nicht Warteliste), Tisch eröffnet oder zum Regelerklären eingetragen.
 * Erinnert wird nur, wer schon vor dem Erinnerungszeitpunkt dabei war (wer kurz vorher einsteigt, weiß es ja). */
const MINE = `SELECT s.person_id, t.id AS table_id, t.start_ms, t.game, t.room, t.spot, n.remind_min, s.created_ms AS since
    FROM seats s JOIN game_tables t ON t.id = s.table_id JOIN notify_prefs n ON n.person_id = s.person_id
    WHERE t.con_id = ?1 AND t.status != 'deleted' AND s.kind = 'player' AND n.remind_min > 0
  UNION ALL SELECT t.host_id, t.id, t.start_ms, t.game, t.room, t.spot, n.remind_min, t.created_ms
    FROM game_tables t JOIN notify_prefs n ON n.person_id = t.host_id
    WHERE t.con_id = ?1 AND t.status != 'deleted' AND n.remind_min > 0
  UNION ALL SELECT t.explainer_id, t.id, t.start_ms, t.game, t.room, t.spot, n.remind_min, COALESCE(t.explainer_ms, t.created_ms)
    FROM game_tables t JOIN notify_prefs n ON n.person_id = t.explainer_id
    WHERE t.con_id = ?1 AND t.status != 'deleted' AND n.remind_min > 0`;
type Due = { person_id: string; table_id: string; start_ms: number; game: string; room: string; spot: string; remind_min: number; since: number };

/** Nächster Erinnerungszeitpunkt nach `now` (oder null). */
export async function nextReminderMs(env: Env, conId: string, now: number): Promise<number | null> {
  const r = await env.DB.prepare(`SELECT MIN(start_ms - remind_min * 60000) AS next FROM (${MINE}) WHERE start_ms - remind_min * 60000 > ?2`)
    .bind(conId, now).first<{ next: number | null }>();
  return r?.next ?? null;
}
/** Fällige Erinnerungen: Zeitpunkt erreicht, Partie hat noch nicht begonnen. */
export async function dueReminders(env: Env, conId: string, now: number): Promise<Due[]> {
  const { results } = await env.DB.prepare(`SELECT * FROM (${MINE}) WHERE start_ms - remind_min * 60000 <= ?2 AND start_ms > ?2
      AND since < start_ms - remind_min * 60000 ORDER BY start_ms LIMIT 200`).bind(conId, now).all<Due>();
  const seen = new Set<string>();
  return results.filter(r => { const k = r.person_id + ':' + r.table_id; if (seen.has(k)) return false; seen.add(k); return true; });
}
/** Eine Erinnerung verschicken (Text in der Sprache der Instanz). */
export async function sendReminder(env: Env, con: { slug: string; time_zone: string }, d: Due, now: number) {
  const L = await defaultLang(env), origin = env.ORIGIN || '', min = Math.max(1, Math.round((d.start_ms - now) / 60e3));
  return pushTo(env, [d.person_id], {
    title: tf('⏰ In {*} Min.: {*}', L, String(min), d.game), body: [whenText(d.start_ms, con.time_zone, L), placeText(d, L)].filter(Boolean).join(' · '),
    url: origin + '/c/' + con.slug + '?t=' + encodeURIComponent(d.table_id), tag: 'erinnerung' }, origin);
}
export const REMINDER_BATCH = REM_BATCH;

/** Live-Objekt der Con wecken: Es merkt sich die Con und stellt den Wecker auf die nächste Erinnerung (falls früher als der aktuelle). */
export async function kickReminders(env: Env, conId: string) {
  try { await (env.HUB.get(env.HUB.idFromName(conId)) as unknown as { kickReminders(c: string): Promise<void> }).kickReminders(conId); }
  catch (e) { console.error('kickReminders', e); }
}
/** Sicherheitsnetz im 20-Minuten-Takt: alle Cons mit eingeschalteten Erinnerungen, die noch nicht vorbei sind. */
export async function kickAllReminders(env: Env) {
  const { results } = await env.DB.prepare(`SELECT DISTINCT n.con_id FROM notify_prefs n JOIN cons c ON c.id = n.con_id
      WHERE n.remind_min > 0 AND c.status != 'archived' LIMIT 50`).all<{ con_id: string }>();
  for (const r of results) await kickReminders(env, r.con_id);
}
