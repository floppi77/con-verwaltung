import type { Env } from './env';
import { ApiError } from './http';
import { isDemo } from './demo/demo-basis';

// Unix-ms für befristete Laufzeiten. Nur die ausdrückliche Auswahl „Unbegrenzt“ schreibt -1.
const UNLIMITED = -1, DAY = 86400000;
export const TURBO_SQL = "SELECT CAST(value AS INTEGER) AS turbo_until FROM settings WHERE key='turbo_until'";
export function turboLeft(until?: number | null, now = Date.now()) {
  // Für die Pinnwand bei jedem Kontakt erneuern, statt einen endlosen Timer zu setzen.
  if (until === UNLIMITED) return DAY;
  return until && until > now && until <= now + 14 * DAY ? until - now : 0;
}

function status(value: number | null, now: number) {
  const unlimited = value === UNLIMITED;
  return { until: !unlimited && value && turboLeft(value, now) ? value : 0, unlimited, now };
}

export async function turboStatus(env: Env) {
  const until = await env.DB.prepare(TURBO_SQL).first<number>('turbo_until');
  return status(until, Date.now());
}

export async function setTurbo(env: Env, hours: unknown) {
  // Auch echte Admins der Demo dürfen nur einen bereits laufenden Turbo stoppen.
  if (isDemo(env) && hours !== 0) throw new ApiError(403, 'In der Demo lässt sich der Datenbank-Turbo nicht einschalten.');
  if (hours !== 'unlimited' && (typeof hours !== 'number' || ![0, 1, 24, 48, 96, 168, 336].includes(hours))) throw new ApiError(400, 'Ungültige Turbo-Dauer.');
  const now = Date.now(), until = hours === 'unlimited' ? UNLIMITED : hours ? now + hours * 3600000 : 0;
  if (until) await env.DB.prepare("INSERT INTO settings (key,value) VALUES ('turbo_until',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(String(until)).run();
  else await env.DB.prepare("DELETE FROM settings WHERE key='turbo_until'").run();
  return status(until, now);
}

export const regularRun = (time: number) => new Date(time).getUTCMinutes() % 20 === 0;
