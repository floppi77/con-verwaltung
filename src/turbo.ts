import type { Env } from './env';
import { ApiError } from './http';

// Kein dauerhafter Schalter: auch ohne laufenden Zeitplan endet der Turbo von selbst.
export const TURBO_SQL = "SELECT CAST(value AS INTEGER) AS turbo_until FROM settings WHERE key='turbo_until'";
export const turboLeft = (until?: number | null, now = Date.now()) =>
  until && until > now && until <= now + 86400000 ? until - now : 0;

export async function turboStatus(env: Env) {
  const until = await env.DB.prepare(TURBO_SQL).first<number>('turbo_until');
  const now = Date.now();
  return { until: turboLeft(until, now) ? until! : 0, now };
}

export async function setTurbo(env: Env, hours: unknown) {
  if (typeof hours !== 'number' || ![0, 1, 4, 12, 24].includes(hours)) throw new ApiError(400, 'Ungültige Turbo-Dauer.');
  const now = Date.now(), until = hours ? now + hours * 3600000 : 0;
  if (until) await env.DB.prepare("INSERT INTO settings (key,value) VALUES ('turbo_until',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(String(until)).run();
  else await env.DB.prepare("DELETE FROM settings WHERE key='turbo_until'").run();
  return { until, now };
}

export const regularRun = (time: number) => new Date(time).getUTCMinutes() % 20 === 0;
