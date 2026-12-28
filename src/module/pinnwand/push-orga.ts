/*
 * Push an Orga und Admins: „Neue Meldung“. Ein Gerät gehört zur Anmeldung an der Verwaltung (sessions), nicht zu einer Person der Pinnwand.
 * Admins bekommen Meldungen aller Cons, ein Orga-Link nur die seiner Con; Datenschutz-Beschwerden gehen nur an Admins (wie in der Liste).
 */
import type { Env } from '../../env';
import { ApiError, bearer, json, readBody } from '../../http';
import { type ConRow, requireOrga } from '../../con';
import { sha256Hex } from '../../crypto';
import { defaultLang, tf } from '../../i18n/i18n';
import { isDemo } from '../../demo/demo-basis';
import { type PushSub, isPushService, pushSubs } from './push';

const PER_LOGIN = 3, MAX_DEVICES = 30; // je Anmeldung (Browser wechseln ihre Adresse) und je Versand (Unteranfragen im kostenlosen Tarif)

/** Dieses Gerät an- oder abmelden oder nachsehen, ob es angemeldet ist. */
export async function staffPush(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), token = await sha256Hex(bearer(req)), endpoint = String(b.endpoint ?? ''), keys = (b.keys || {}) as { p256dh?: string; auth?: string };
  if (b.action === 'on') {
    if (isDemo(env)) throw new ApiError(403, 'In der Demo gibt es keine Benachrichtigungen für die Orga.');
    if (endpoint.length > 1000 || !keys.p256dh || !keys.auth) throw new ApiError(400, 'Ungültiges Push-Abo.');
    if (!isPushService(endpoint)) throw new ApiError(400, 'Dieser Browser nutzt einen unbekannten Benachrichtigungsdienst – bitte Chrome, Firefox, Safari oder Edge verwenden.');
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO staff_push (endpoint, token_hash, p256dh, auth, created_ms) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(endpoint, token_hash) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, created_ms = excluded.created_ms`).bind(endpoint, token, String(keys.p256dh), String(keys.auth), Date.now()),
      env.DB.prepare('DELETE FROM staff_push WHERE token_hash = ?1 AND rowid NOT IN (SELECT rowid FROM staff_push WHERE token_hash = ?1 ORDER BY created_ms DESC, rowid DESC LIMIT ?2)').bind(token, PER_LOGIN),
    ]);
  } else if (b.action === 'off') await env.DB.prepare('DELETE FROM staff_push WHERE endpoint = ? AND token_hash = ?').bind(endpoint, token).run();
  else if (b.action !== 'check') throw new ApiError(400, 'Ungültige Aktion.');
  return json({ on: !!(await env.DB.prepare('SELECT 1 AS x FROM staff_push WHERE endpoint = ? AND token_hash = ?').bind(endpoint, token).first()) });
}

/** Neue Meldung: Push an alle angemeldeten Geräte mit Zugang. Kein Wortlaut und kein Name – das steht sonst auf dem Sperrbildschirm. */
export async function reportPush(env: Env, con: ConRow, id: string, privacy: boolean, urgent: boolean) {
  try {
    // Dieselben Bedingungen wie orgaOf(): gültige Sitzung, Admin mit Passwort bzw. Orga-Link dieser Con
    const { results } = await env.DB.prepare(`SELECT p.endpoint, MIN(p.token_hash) AS token_hash, p.p256dh, p.auth FROM staff_push p JOIN sessions s ON s.token_hash = p.token_hash
        LEFT JOIN admins a ON s.kind = 'admin' AND a.id = COALESCE(s.admin_id, 1) AND a.pw_hash != ''
        WHERE s.expires_ms > ?1 AND (a.id IS NOT NULL OR (?2 = 0 AND s.kind = 'orga' AND s.con_id = ?3))
        GROUP BY p.endpoint ORDER BY MAX(p.created_ms) DESC LIMIT ?4`).bind(Date.now(), privacy ? 1 : 0, con.id, MAX_DEVICES).all<PushSub>();
    if (!results.length) return;
    const L = await defaultLang(env), origin = env.ORIGIN || '';
    const job = pushSubs(env, results, { title: privacy ? tf('🔒 Datenschutz-Beschwerde: {*}', L, con.name) : urgent ? tf('🚩 Dringende Meldung: {*}', L, con.name) : tf('🚩 Neue Meldung: {*}', L, con.name),
      body: urgent ? tf('Bitte sofort ansehen.', L) : tf('Bitte bald ansehen.', L), url: origin + '/c/' + con.slug + '/verwaltung#meldungen', tag: 'meldung-' + id.slice(0, 8) }, origin, 'staff_push');
    if (env.CTX) env.CTX.waitUntil(job); else await job;
  } catch (e) { console.error('reportPush', e); }
}
