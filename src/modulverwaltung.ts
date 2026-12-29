import type { Env } from './env';
import { ApiError, json, readBody } from './http';
import { type ConRow, bump, orgaOf, requireOrga } from './con';
import { DEFAULT_OFF, MODULE_IDS, MODULE_INFO, type ModuleId, deviations, effective, isModuleId, moduleChoice } from './modulkatalog';
import { note } from './module/protokoll/protokoll';
import { kickAccess } from './module/konten/accounts';
import { noticeState } from './finanz-hinweis';
import { loadRegSettings, regSettingsFrom } from './module/anmeldung/registration';
import { holdPrices } from './module/anmeldung/preisliste';

/** Verwaltung › Con › Module: Katalog mit Beschreibungen, eigene Wahl und was davon wirksam ist. */
export async function modulesGet(req: Request, env: Env, con: ConRow) {
  const o = await requireOrga(req, env, con);
  const choice = moduleChoice(con);
  return json({ catalog: MODULE_INFO, choice, active: effective(choice), canEdit: o.admin, notice: await noticeState(env) });
}

/** Module ein- und ausschalten (nur Admins). Gespeichert wird nur, was aus ist. Daten bleiben immer erhalten. */
export async function modulesSave(req: Request, env: Env, con: ConRow) {
  if (!(await orgaOf(req, env, con)).admin) throw new ApiError(403, 'Module schaltet nur ein Admin um.');
  const b = await readBody(req), raw = (b.modules && typeof b.modules === 'object' ? b.modules : {}) as Record<string, unknown>;
  const old = moduleChoice(con), choice = { ...old };
  for (const [k, v] of Object.entries(raw)) if (isModuleId(k)) choice[k] = DEFAULT_OFF.has(k) ? v === true : v !== false;
  const active = effective(choice);
  if (!active.pinnwand && !active.anmeldung) throw new ApiError(400, 'Mindestens „Pinnwand“ oder „Anmeldung“ muss an sein.');
  let s: Record<string, unknown> = {};
  try { s = JSON.parse(con.settings || '{}'); } catch { /* leer */ }
  const off = deviations(choice);
  if (Object.keys(off).length) s.modules = off; else delete s.modules;
  // Ohne „Preise & Zahlung“ oder „Übernachtung & Zimmer“ gelten andere Preise: Schon Vereinbartes und Gebuchtes bleibt
  const reg = { data: JSON.stringify(await loadRegSettings(env, con, true)) }, hold = await holdPrices(env, con, { s: regSettingsFrom({ ...con, settings: JSON.stringify(s) }, reg) });
  await env.DB.batch([env.DB.prepare('UPDATE cons SET settings = ? WHERE id = ?').bind(JSON.stringify(s), con.id), bump(env, con.id), ...hold]);
  // fürs Protokoll: welche Module an/aus
  const title = new Map(MODULE_INFO.map(m => [m.id, m.title]));
  for (const id of MODULE_IDS) if (old[id] !== choice[id]) note(env, title.get(id as ModuleId) + ': ' + (choice[id] ? 'aus → an' : 'an → aus'));
  // „Preise & Zahlung“ aus: Zugesagte bekommen ihren Pinnwand-Zugang jetzt gleich (sonst beim nächsten Zeitplan-Lauf)
  if (old.zahlung && !choice.zahlung && active.konten) await kickAccess(env, new URL(req.url).origin);
  return json({ ok: true, catalog: MODULE_INFO, choice, active, canEdit: true });
}
