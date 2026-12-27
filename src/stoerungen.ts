import type { Env } from './env';
import { ApiError, dbBusy, json, readBody } from './http';
import { sha256Hex } from './crypto';
import { clientIp, takeTry } from './lock';
import pkg from '../package.json';

/**
 * Störungen: Was sonst nur in der Konsole stünde, sieht der Admin im Überblick – Abstürze im Browser, Serverfehler und gescheiterte
 * automatische Aufgaben. Gleiche Fehler zählen hoch. Ohne personenbezogene Angaben: Adressen, Texte in Anführungszeichen, Schlüssel und
 * lange Zahlen werden entfernt, gespeichert werden nur Bereich, Codestelle, Meldung, Version und Gerätetyp.
 */
export type Kind = 'browser' | 'server' | 'aufgabe';
const KEEP_MS = 60 * 864e5, MAX_ROWS = 200;
const VERSION: string = pkg.version;

export const cleanMessage = (v: unknown, max = 300) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ')
  .replace(/\b(?:https?|wss?|blob|chrome-extension|moz-extension):\/*[^\s)"'<>]+/gi, u => (/([A-Za-z0-9_-]+\.js)(?:\?[^:]*)?((?::\d+)*)/.exec(u) || ['', '…', '']).slice(1, 3).join(''))
  .replace(/[^\s@"'<>()„“”]+@[^\s@"'<>()„“”]+/g, '…')
  .replace(/"[^"]*"|„[^“”"]*[“”"]|“[^”]*”|«[^»]*»|`[^`]*`/g, '„…“')
  .replace(/'([^']*)'/g, (m, x: string) => (/^[A-Za-z_$][\w$.]{0,40}$/.test(x) ? m : "'…'"))
  .replace(/[A-Za-z0-9_-]{24,}|\+?\d[\d ./-]{5,}\d/g, '…').trim().slice(0, max);
/** Adresse ohne Con-Kürzel, IDs und Schlüssel. */
export const cleanPath = (p: string) => p.replace(/^\/api\//, '').replace(/^c\/[^/]+\//, '').split('/').map(x => (/^[a-zäöüß0-9-]{1,30}$/.test(x) && !/^[0-9a-f-]{16,}$/.test(x) && !/\d{4}/.test(x) ? x : '…')).join('/').slice(0, 80);

export async function report(env: Env, kind: Kind, place: string, error: unknown, device = '', version = VERSION, now = Date.now()) {
  try {
    const msg = dbBusy(error) ? 'Die Datenbank war kurz überlastet, weil sehr viel auf einmal gespeichert oder geladen wurde. Betroffene konnten es gleich noch einmal versuchen.' : cleanMessage(error instanceof Error ? (error.name && error.name !== 'Error' ? error.name + ': ' : '') + error.message : error) || 'Unbekannter Fehler';
    const where = place.slice(0, 120), id = (await sha256Hex(kind + '|' + where + '|' + msg)).slice(0, 24);
    await env.DB.prepare(`INSERT INTO incidents (id, kind, place, message, version, device, n, first_ms, last_ms)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?7 WHERE EXISTS (SELECT 1 FROM incidents WHERE id = ?1) OR (SELECT COUNT(*) FROM incidents) < ${MAX_ROWS}
      ON CONFLICT(id) DO UPDATE SET n = n + 1, last_ms = excluded.last_ms, version = excluded.version, device = CASE WHEN excluded.device = '' THEN device ELSE excluded.device END, done_ms = NULL`)
      .bind(id, kind, where, msg, version, device, now).run();
  } catch (e) { console.error('Störung festhalten', e); } // z. B. Datenbank selbst nicht erreichbar
}
/** Automatische Aufgabe gescheitert: in die Konsole und in die Liste. */
export async function taskFailed(env: Env, task: string, e: unknown) { console.error(task, e); await report(env, 'aufgabe', task, e); }

const deviceOf = (ua: string) => {
  const b = /Firefox|FxiOS/.test(ua) ? 'Firefox' : /EdgA?\/|EdgiOS/.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /OPR\//.test(ua) ? 'Opera' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Anderer Browser';
  return b + (/iPhone|iPad/.test(ua) ? ', iPhone/iPad' : /Android/.test(ua) ? ', Android' : ', Computer');
};
const AREAS = new Set(['Startseite', 'Pinnwand', 'Anmeldung', 'Verwaltung', 'Einstellungen', 'Impressum']);
/** Meldung aus dem Browser (public/stoerung.js), ohne Anmeldung. Höchstens 20 je Stunde und Anschluss; Antwort immer gleich. */
export async function browserReport(req: Request, env: Env) {
  const b = await readBody(req, 4000), ok = json({ ok: true });
  if (!(await takeTry(env, 'stoerung:' + clientIp(req), 20, 3600e3)).ok) return ok;
  const area = AREAS.has(String(b.area)) ? String(b.area) : 'Seite', at = /^[A-Za-z0-9_-]{1,40}\.(js|html)(:\d{1,6}){0,2}$/.test(String(b.at)) ? ' · ' + b.at : '';
  await report(env, 'browser', area + at, String(b.message ?? ''), deviceOf(req.headers.get('user-agent') || ''), /^\d+\.\d+\.\d+$/.test(String(b.version)) ? String(b.version) : '');
  return ok;
}

/** Lebenszeichen des Zeitplans (alle 20 Minuten) und alte Einträge aufräumen. */
export const heartbeat = (env: Env, now = Date.now()) => env.DB.batch([
  env.DB.prepare("INSERT INTO settings (key, value) VALUES ('cron_ms', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(String(now)),
  env.DB.prepare('DELETE FROM incidents WHERE last_ms < ?').bind(now - KEEP_MS),
]);
const lastRun = async (env: Env) => Number((await env.DB.prepare("SELECT value FROM settings WHERE key = 'cron_ms'").first<{ value: string }>())?.value) || null;
const stalled = (ms: number | null) => !!ms && Date.now() - ms > 2 * 36e5;

export async function listIncidents(env: Env) {
  const { results } = await env.DB.prepare('SELECT id, kind, place, message, version, device, n, first_ms AS firstMs, last_ms AS lastMs FROM incidents WHERE done_ms IS NULL ORDER BY last_ms DESC').all();
  const ms = await lastRun(env);
  return json({ incidents: results, lastRunMs: ms, stalled: stalled(ms), version: VERSION });
}
export async function doneIncidents(env: Env, id: string) {
  if (id && !/^[0-9a-f]{24}$/.test(id)) throw new ApiError(400, 'Ungültige Anfrage.');
  await env.DB.prepare('UPDATE incidents SET done_ms = ?1 WHERE done_ms IS NULL AND (?2 = \'\' OR id = ?2)').bind(Date.now(), id).run();
  return listIncidents(env);
}
/** Für „Zu erledigen“ im Überblick (nur Admins). */
export async function incidentTodo(env: Env): Promise<{ level: 'kritisch' | 'empfehlung'; text: string }[]> {
  const out: { level: 'kritisch' | 'empfehlung'; text: string }[] = [];
  if (stalled(await lastRun(env))) out.push({ level: 'kritisch', text: 'Die automatischen Aufgaben laufen seit über zwei Stunden nicht mehr (Mails, Erinnerungen, Sicherung).' });
  const r = await env.DB.prepare("SELECT SUM(kind != 'browser') AS s, SUM(kind = 'browser') AS b FROM incidents WHERE done_ms IS NULL").first<{ s: number | null; b: number | null }>();
  const s = r?.s || 0, b = r?.b || 0;
  if (s) out.push({ level: 'kritisch', text: s === 1 ? 'Eine Störung im Hintergrund ist aufgetreten.' : s + ' Störungen im Hintergrund sind aufgetreten.' });
  if (b) out.push({ level: 'empfehlung', text: b === 1 ? 'Bei jemandem ist ein Fehler auf der Seite aufgetreten.' : b + ' verschiedene Fehler sind auf der Seite aufgetreten.' });
  return out;
}
