import type { Env } from './env';
import { ApiError } from './http';

/** Absender-IP für Sperren (Cloudflare setzt die Kopfzeile). */
export const clientIp = (req: Request) => req.headers.get('cf-connecting-ip') || 'unbekannt';

export async function checkLock(env: Env, key: string, msg?: string) {
  const r = await env.DB.prepare('SELECT locked_until FROM lockouts WHERE key = ?').bind(key).first<{ locked_until: number }>();
  const left = r ? r.locked_until - Date.now() : 0;
  if (left > 0) throw new ApiError(429, msg || 'Zu viele Fehlversuche. Bitte in ' + Math.ceil(left / 60e3) + ' Minuten noch einmal versuchen.');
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
export const clearFails = (env: Env, key: string) => env.DB.prepare('DELETE FROM lockouts WHERE key = ?').bind(key).run();
