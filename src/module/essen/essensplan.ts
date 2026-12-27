import type { Env } from '../../env';
import { modulesOf } from '../../modulkatalog';
import { ApiError, json, readBody } from '../../http';
import { sha256Hex } from '../../crypto';
import { type ConRow, type PersonRow, STALE_LIST, bump, logStmt, mealStamp, mealStampOf, personOf, range, requireOrga, settingsOf } from '../../con';
import { line, multiline, nameKey, personName, nickname as nickInput } from '../../rules';
import { findPerson } from '../pinnwand/people';
import { findByFull, freeDisplayName, fullNameIn, nameModeOf } from '../../names';
import { logPromoted, waitIds, type TableRow } from '../pinnwand/tables';
import { cookInput, cookSettings, publicCooking } from '../selbstversorger/cooking';
import { MEALS, infosOf } from '../pinnwand/extras';
import { MEAL_LABEL, hasClock, mealTimeMode } from '../pinnwand/programm';
import { langOf, t, tf } from '../../i18n/i18n';

const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };


/** Modul „Essen“: Essensplan der Con (Zeiten, Mahlzeiten je Tag, Gerichte). */
/** Was es zu essen gibt: {'2027-11-25': {abend: {normal: 'Gulasch', veg: 'Linsen', vegan: '…'}}} – leere Einträge fallen weg. */
export type Menu = Record<string, Record<string, Partial<Record<'normal' | 'veg' | 'vegan', string>>>>;
const DIETS = ['normal', 'veg', 'vegan'] as const;
function menuInput(raw: unknown, days: Set<string>): Menu {
  const out: Menu = {}, r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Record<string, Record<string, unknown>>>;
  for (const d of Object.keys(r)) {
    if (!days.has(d)) continue;
    for (const m of MEALS) for (const k of DIETS) {
      const v = line(r[d]?.[m]?.[k], 120, 'ein Gericht', false);
      if (v) ((out[d] ||= {})[m] ||= {})[k] = v;
    }
  }
  return out;
}
/** Essenszeiten: {'2027-11-25': {fruehstueck:'08:00–10:00', mittag:'', abend:''}, …}; leer = „noch offen“.
 *  plan (freiwillig): welche Mahlzeiten es an welchem Con-Tag gibt, {'2027-11-25': ['abend'], …}; null = alle an allen Tagen. */
export async function saveMeals(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const body = await readBody(req);
  if (body.stamp !== undefined && String(body.stamp) !== mealStamp(con)) throw new ApiError(409, STALE_LIST, { stale: true });
  const essen = body.essen as Record<string, Record<string, unknown>> | undefined;
  let plan = (settingsOf(con) as unknown as { mealPlan?: Record<string, string[]> | null }).mealPlan ?? null;
  if (body.plan !== undefined) {
    if (body.plan === null) plan = null;
    else {
      const days = new Set(range(con).days.map(d => d.date)), raw = body.plan as Record<string, unknown>;
      if (typeof raw !== 'object' || Array.isArray(raw)) fail(400, 'Ungültiger Essensplan.');
      plan = {};
      for (const d of days) {
        const v = Array.isArray(raw[d]) ? (raw[d] as unknown[]).map(String) : [];
        plan[d] = MEALS.filter(m => v.includes(m));
      }
    }
  }
  const clean: Record<string, Record<string, string>> = {}, unread: string[] = [], lang = await langOf(req, env);
  for (const d of Object.keys(essen || {})) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) fail(400, 'Ungültiges Datum bei den Essenszeiten.');
    const row: Record<string, string> = {};
    for (const m of MEALS) {
      const v = line(essen![d]?.[m], 60, 'eine Essenszeit', false); if (!v) continue;
      row[m] = v;
      if (hasClock(v)) continue;
      const what = t(MEAL_LABEL[m], lang) + ', ' + d.slice(8) + '.' + d.slice(5, 7) + '.: „' + v + '“';
      if (/^\D{0,4}\d{1,2}[:.]\d{2}/.test(v) || /^\d+$/.test(v)) fail(400, tf('{*} ist keine Uhrzeit. Bitte so eintragen: 12:30.', lang, what)); // Tippfehler wie 25:00
      unread.push(what); // Text wie „nach dem Turnier“ ist erlaubt
    }
    if (Object.keys(row).length) clean[d] = row;
  }
  const prev = settingsOf(con) as unknown as { menu?: Menu };
  const menu = body.menu === undefined ? prev.menu || {} : menuInput(body.menu, new Set(range(con).days.map(d => d.date)));
  // Selbstversorger: Schalter, Art je Mahlzeit (kochen/bestellen/selbst) und Hinweis
  const cs = cookInput(body, con, cookSettings(con)), prevCs = cookSettings(con);
  // Zeitpunkt oder Zeitraum: nur diese zwei Werte; nicht mitgeschickt bleibt die bisherige Einstellung
  const timeMode = body.timeMode === 'point' || body.timeMode === 'span' ? body.timeMode : mealTimeMode({ ...(settingsOf(con) as unknown as Record<string, unknown>), essen: clean });
  const s = { ...settingsOf(con), essen: clean, mealPlan: plan, menu, mealTimeMode: timeMode, selfCater: cs.selfCater ?? prevCs.selfCater, mealModes: cs.modes, mealNotes: cs.notes };
  await env.DB.batch([env.DB.prepare('UPDATE cons SET settings = ? WHERE id = ?').bind(JSON.stringify(s), con.id), bump(env, con.id)]);
  return json({ warnings: unread.length ? [tf('Ohne Uhrzeit steht die Mahlzeit nicht in „Mein Plan“ und im Kalender: {*}', lang, unread.join(' · '))] : [], meldungen: (await infosOf(env, con)).meldungen, essen: clean, plan, menu, timeMode, selfCater: s.selfCater, modes: s.mealModes, notes: s.mealNotes, stamp: mealStampOf(s as unknown as Record<string, unknown>) });
}
