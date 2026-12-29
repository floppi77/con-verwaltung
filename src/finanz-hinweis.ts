import type { Env } from './env';
import { ApiError, json } from './http';
import { isDemo } from './demo/demo-basis';
import { actorOf, note } from './module/protokoll/protokoll';
import pkg from '../package.json';

/**
 * Hinweis zu den Finanzfunktionen: Wer die Steuer einordnet und wer Rechnungen und Auswertungen prüft. Einmal je Instanz und Fassung des Textes,
 * mit Name, Zeitpunkt und Version der App. Er klärt auf und ist kein Vertrag; die App wird auch kostenlos genutzt, ohne dass jemand etwas kauft.
 *  - Ohne Bestätigung entsteht keine Rechnung, auch keine automatische (rechnungCreate, auto.ts). Stornieren geht immer.
 *  - Auswertungen und Steuerdaten bleiben abrufbar: Das Finanzamt kann sie jederzeit verlangen. Dort steht der Hinweis nur oben auf der Seite.
 */
const KEY = 'rechnungHinweis'; // Name aus 0.98.6, damals nur für Rechnungen
export const NOTICE = 2; // Fassung: erhöhen, wenn sich der Text in public/finanz-hinweis.js inhaltlich ändert. Dann fragt die App noch einmal.
interface Notice { v: number; ms: number; by: string; app: string }
const notices = async (env: Env): Promise<Notice[]> => { try { return JSON.parse(await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(KEY).first<string>('value') || '[]'); } catch { return []; } };

/** Stand für die Oberfläche. null: Die Demo fragt nicht. */
export async function noticeState(env: Env) {
  if (isDemo(env)) return null;
  const seen = (await notices(env)).filter(n => n.v === NOTICE).pop();
  return { v: NOTICE, seen: seen ? { ms: seen.ms, by: seen.by, app: seen.app } : null };
}
export const noticeOk = async (env: Env) => isDemo(env) || (await notices(env)).some(n => n.v === NOTICE);
export async function requireNotice(env: Env) {
  if (!(await noticeOk(env))) throw new ApiError(409, 'Bevor die App Rechnungen erstellt, bestätigt ein Admin den Hinweis zu den Finanzfunktionen. Er steht unter „Rechnungen“. Siehst du ihn dort nicht, lade die Seite neu.', { notice: true });
}
/** Bestätigen. Der Aufrufer hat schon geprüft, dass ein Admin angemeldet ist. */
export async function confirmNotice(req: Request, env: Env, b: Record<string, unknown>) {
  if (b.ok !== true || b.v !== NOTICE) throw new ApiError(400, 'Bitte lies den Hinweis und setz den Haken. Hat er sich geändert, lade die Seite neu.');
  const entry: Notice = { v: NOTICE, ms: Date.now(), by: (await actorOf(req, env))?.name || 'Admin', app: pkg.version };
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES (?1, json_array(json(?2))) ON CONFLICT(key) DO UPDATE SET value = json_insert(value, '$[#]', json(?2))").bind(KEY, JSON.stringify(entry)).run();
  note(env, 'Fassung ' + NOTICE + ' des Hinweises, Version ' + pkg.version);
  return json({ ok: true, notice: { v: NOTICE, seen: { ms: entry.ms, by: entry.by, app: entry.app } } }, 201);
}
