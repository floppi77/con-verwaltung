import type { Env } from './env';
import { ApiError } from './http';

/** Absender-IP für Sperren (Cloudflare setzt die Kopfzeile). */
export const clientIp = (req: Request) => req.headers.get('cf-connecting-ip') || 'unbekannt';

/** „… in 5 Minuten“, „… in einer Minute“ */
const tooMany = (until: number) => { const m = Math.max(1, Math.ceil((until - Date.now()) / 60e3));
  return m === 1 ? 'Zu viele Fehlversuche. Bitte in einer Minute noch einmal versuchen.' : 'Zu viele Fehlversuche. Bitte in ' + m + ' Minuten noch einmal versuchen.'; };

export async function checkLock(env: Env, key: string, msg?: string) {
  const r = await env.DB.prepare('SELECT locked_until FROM lockouts WHERE key = ?').bind(key).first<{ locked_until: number }>();
  const left = r ? r.locked_until - Date.now() : 0;
  if (left > 0) throw new ApiError(429, msg || tooMany(r!.locked_until));
}
/** Fehlversuch zählen; ab max gesperrt für lockMs. Liefert die verbleibenden Versuche. */
export async function recordFail(env: Env, key: string, max = 5, lockMs = 15 * 60e3): Promise<number> {
  const now = Date.now();
  const r = await env.DB.prepare(
    `INSERT INTO lockouts (key, fails, locked_until, last_ms) VALUES (?1, 1, 0, ?2)
     ON CONFLICT(key) DO UPDATE SET fails = fails + 1, last_ms = ?2 RETURNING fails`).bind(key, now).first<{ fails: number }>();
  const fails = r?.fails ?? 1;
  if (fails >= max) await env.DB.prepare('UPDATE lockouts SET fails = 0, locked_until = ? WHERE key = ?').bind(now + lockMs, key).run();
  return Math.max(0, max - fails);
}
/**
 * Einen Versuch belegen – zählen und prüfen in einem Schritt, damit gleichzeitige Anfragen nicht alle „noch frei“ sehen.
 * Immer VOR dem Prüfen von Passwort, PIN oder Code aufrufen (bzw. vor der gezählten Aktion). Höchstens max Versuche,
 * dann lockMs gesperrt. War der Versuch erfolgreich: clearFails (Zähler weg) oder giveBack (nur diesen zurückgeben).
 */
export async function takeTry(env: Env, key: string, max = 5, lockMs = 15 * 60e3): Promise<{ ok: boolean; left: number; lockedUntil: number }> {
  const now = Date.now();
  const r = (await env.DB.prepare(
    `INSERT INTO lockouts (key, fails, locked_until, last_ms) VALUES (?1, 1, 0, ?2)
     ON CONFLICT(key) DO UPDATE SET fails = CASE WHEN locked_until > ?2 THEN 0 ELSE fails + 1 END, last_ms = ?2 RETURNING fails, locked_until`)
    .bind(key, now).first<{ fails: number; locked_until: number }>())!;
  if (r.locked_until > now) return { ok: false, left: 0, lockedUntil: r.locked_until };
  if (r.fails >= max) await env.DB.prepare('UPDATE lockouts SET fails = 0, locked_until = ? WHERE key = ?').bind(now + lockMs, key).run();
  return { ok: r.fails <= max, left: Math.max(0, max - r.fails), lockedUntil: now + lockMs };
}
/** takeTry, das bei Sperre mit 429 abbricht. Liefert die verbleibenden Versuche. */
export async function attempt(env: Env, key: string, max = 5, lockMs = 15 * 60e3, msg?: string): Promise<number> {
  const t = await takeTry(env, key, max, lockMs);
  if (!t.ok) throw new ApiError(429, msg || tooMany(t.lockedUntil));
  return t.left;
}
/** Einen belegten Versuch zurückgeben (er war in Ordnung bzw. ist nicht zustande gekommen), ohne die übrigen zu vergessen. */
export const giveBack = (env: Env, key: string, max = 5) => env.DB.prepare(
  'UPDATE lockouts SET fails = CASE WHEN locked_until > ?2 THEN ?3 - 1 ELSE MAX(fails - 1, 0) END, locked_until = 0 WHERE key = ?1').bind(key, Date.now(), max).run();
export const clearFails = (env: Env, key: string) => env.DB.prepare('DELETE FROM lockouts WHERE key = ?').bind(key).run();
