/*
 * Rechtsform und Steuerstatus des Veranstalters (Einstellungen › Land & Recht, Einrichtungsassistent). Regeln: public/rechtsform.js.
 * Gespeichert wird die Angabe samt dem, was für neue Cons gelten soll. Übernommen wird nur, was der Admin angehakt hat, und nie etwas,
 * das in einer Con schon eingestellt ist. Gilt nur für das Land, für das sie gemacht wurde.
 */
import type { Env } from './env';
import { ApiError } from './http';
import { land } from './land';
// @ts-ignore – reines JavaScript-Modul, gemeinsam mit der Oberfläche
import { rechnungVorgabe, sauber } from '../public/rechtsform.js';

export interface Rechtsform { land: string; form: string; steuer: '' | 'klein' | 'regel' | 'frei' | 'offen'; gut: boolean; neu: { rechnung: boolean; datenschutz: boolean } }
const KEY = 'rechtsform';

export async function loadForm(env: Env): Promise<Rechtsform | null> {
  const v = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(KEY).first<string>('value');
  try {
    const x = JSON.parse(v || 'null'); if (!x || x.land !== land()) return null;
    const s = sauber(land(), x); return s && { ...s, neu: { rechnung: x.neu?.rechnung === true, datenschutz: x.neu?.datenschutz === true } };
  } catch { return null; }
}
/** Rechnungseinstellungen, die der Steuerstatus vorschlägt. Teilangabe: cfgOf ergänzt den Rest aus den Vorgaben des Landes. */
const invoiceDefaults = (f: Pick<Rechtsform, 'land' | 'steuer'>) => rechnungVorgabe(f.land, f.steuer) as Record<string, unknown> | null;
/** Cons, deren Rechnungseinstellungen noch niemand angefasst hat und die noch keine Rechnung haben. Archivierte bleiben, wie sie sind. */
const UNSET = "c.status <> 'archived' AND json_type(COALESCE(NULLIF(c.settings, ''), '{}'), '$.rechnung') IS NULL AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.con_id = c.id)";
export const consWithoutTax = async (env: Env): Promise<string[]> =>
  (await env.DB.prepare(`SELECT c.name FROM cons c WHERE ${UNSET} ORDER BY c.first_day, c.name`).all<{ name: string }>()).results.map(x => x.name);

/** take: angehakte Vorschläge (impressum, rechnung, datenschutz). Alles in einem Zug, damit nichts halb übernommen wird. */
export async function saveForm(env: Env, b: Record<string, unknown>): Promise<void> {
  const s = sauber(land(), b) as Omit<Rechtsform, 'neu'> | null;
  if (!s) throw new ApiError(400, 'Bitte eine Rechtsform aus der Liste wählen.');
  const take = new Set(Array.isArray(b.take) ? b.take : []), privat = s.form === 'privat', cfg = invoiceDefaults(s);
  const neu = { rechnung: take.has('rechnung') && !!cfg, datenschutz: take.has('datenschutz') && privat };
  const put = (key: string, v: unknown) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(v));
  const stmts = [put(KEY, { ...s, neu })];
  if (take.has('impressum')) stmts.push(put('impressum_off', privat));
  if (neu.rechnung) stmts.push(env.DB.prepare(`UPDATE cons AS c SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.rechnung', json(?)), rev = rev + 1 WHERE ${UNSET}`).bind(JSON.stringify(cfg)));
  await env.DB.batch(stmts);
}

/** Neue Con: Vorgaben eintragen, wo sie selbst (z. B. aus einer Vorlage) noch nichts mitbringt. Gehört in denselben Zug wie das Anlegen. */
export async function newConDefaults(env: Env, conId: string): Promise<D1PreparedStatement[]> {
  const f = await loadForm(env), out: D1PreparedStatement[] = [], cfg = f?.neu.rechnung ? invoiceDefaults(f) : null;
  if (cfg) out.push(env.DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.rechnung', json(?)) WHERE id = ? AND json_type(COALESCE(NULLIF(settings, ''), '{}'), '$.rechnung') IS NULL").bind(JSON.stringify(cfg), conId));
  if (f?.neu.datenschutz) out.push(env.DB.prepare("INSERT INTO reg_settings (con_id, data, updated_ms) VALUES (?, '{\"privacyOff\":true}', ?) ON CONFLICT(con_id) DO UPDATE SET data = json_set(data, '$.privacyOff', json('true')) WHERE json_type(data, '$.privacyOff') IS NULL AND COALESCE(json_extract(data, '$.privacyText'), '') = ''").bind(conId, Date.now()));
  return out;
}
