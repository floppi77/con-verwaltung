import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, bump, range, requireOrga, settingsOf } from '../../con';
import { mealPlanOf } from '../essen/plan';
import { boardNameOf, nameModeOf } from '../../names';
import { line } from '../../rules';
import { UNITS, parseItems, parseSteps } from '../rezepte/recipes';
import { recipeAllergens } from '../rezepte/allergens';
export { UNITS };

/**
 * Selbstversorger-Cons: Die Orga legt je Mahlzeit fest, ob gemeinsam gekocht, bestellt oder „jeder für sich“ gegessen wird.
 * Teilnehmende melden sich in der Essensabfrage (Pinnwand) oder bei der Anmeldung zum Kochen („Ich koche mit – was?“)
 * oder geben ihren Bestellwunsch an; die Orga kann zusätzlich Kochteams einteilen. Rezepte mit Grundmenge für 1–4 Personen
 * ergeben die Einkaufsliste, hochgerechnet auf die Mitessenden (das rechnet die Verwaltung aus der Küchenzählung).
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
export const COOK_MEALS = ['fruehstueck', 'mittag', 'abend'] as const;
export type CookMeal = typeof COOK_MEALS[number];
export type MealMode = 'kochen' | 'bestellen' | 'selbst';
export const MODES: MealMode[] = ['kochen', 'bestellen', 'selbst'];
export interface CookSettings { selfCater: boolean; modes: Record<string, Partial<Record<CookMeal, MealMode>>>; notes: Record<string, Partial<Record<CookMeal, string>>> }

/** Einstellungen der Con (ohne Selbstversorger: alles aus). Ohne festgelegte Art gilt „gemeinsam kochen“. */
export function cookSettings(con: ConRow): CookSettings {
  const s = settingsOf(con) as unknown as { selfCater?: boolean; mealModes?: CookSettings['modes']; mealNotes?: CookSettings['notes'] };
  return { selfCater: s.selfCater === true, modes: s.mealModes || {}, notes: s.mealNotes || {} };
}
export const modeOf = (cs: CookSettings, day: string, meal: string): MealMode | null =>
  !cs.selfCater || !(COOK_MEALS as readonly string[]).includes(meal) ? null : (cs.modes[day]?.[meal as CookMeal] || 'kochen');

/** Eingaben für Art und Hinweis je Mahlzeit prüfen (aus dem Essensplan). */
export function cookInput(b: Record<string, unknown>, con: ConRow, prev: CookSettings): Partial<CookSettings> {
  const days = new Set(range(con).days.map(d => d.date)), out: Partial<CookSettings> = {};
  if (b.selfCater !== undefined) out.selfCater = b.selfCater === true;
  if (b.modes !== undefined) {
    const raw = (b.modes && typeof b.modes === 'object' ? b.modes : {}) as Record<string, Record<string, unknown>>, m: CookSettings['modes'] = {};
    for (const d of Object.keys(raw)) if (days.has(d)) for (const k of COOK_MEALS) { const v = String(raw[d]?.[k] ?? ''); if (MODES.includes(v as MealMode)) (m[d] ||= {})[k] = v as MealMode; }
    out.modes = m;
  } else out.modes = prev.modes;
  if (b.notes !== undefined) {
    const raw = (b.notes && typeof b.notes === 'object' ? b.notes : {}) as Record<string, Record<string, unknown>>, n: CookSettings['notes'] = {};
    for (const d of Object.keys(raw)) if (days.has(d)) for (const k of COOK_MEALS) { const v = line(raw[d]?.[k], 160, 'einen Hinweis', false); if (v) (n[d] ||= {})[k] = v; }
    out.notes = n;
  } else out.notes = prev.notes;
  return out;
}

interface Entry { id: string; day: string; meal: string; kind: 'kochen' | 'bestellen'; who: string; name: string; text: string; team: number; created_ms: number }
/** Nur Einträge zur aktuellen Mahlzeitart, von der Orga oder von noch vorhandenen bzw. bestätigten Personen. */
async function entriesOf(env: Env, con: ConRow, cs: CookSettings): Promise<Entry[]> {
  if (!cs.selfCater) return [];
  const { results } = await env.DB.prepare(`SELECT e.* FROM cook_entries e WHERE e.con_id = ?1 AND (
      e.who LIKE 'o:%'
      OR (e.who LIKE 'p:%' AND substr(e.who, 3) IN (SELECT id FROM people WHERE con_id = ?1))
      OR (e.who LIKE 'r:%' AND substr(e.who, 3) IN (SELECT p.id FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE g.con_id = ?1 AND g.status = 'confirmed')))
    ORDER BY e.day, e.meal, e.team DESC, e.created_ms`).bind(con.id).all<Entry>();
  return results.filter(e => modeOf(cs, e.day, e.meal) === e.kind);
}
/** Für die Pinnwand (Infos › Essen): Art, Hinweis, wer kocht was; Bestellungen nur als Zahl. */
export async function publicCooking(env: Env, con: ConRow) {
  const cs = cookSettings(con);
  if (!cs.selfCater) return { selfCater: false, modes: cs.modes, notes: cs.notes };
  const es = await entriesOf(env, con, cs);
  const rs = (await env.DB.prepare("SELECT * FROM cook_recipes WHERE con_id = ? AND day <> '' ORDER BY day, meal, sort, created_ms").bind(con.id).all<Recipe>()).results
    .filter(r => modeOf(cs, r.day, r.meal) === 'kochen').map(recipeOut);
  return { selfCater: true, modes: cs.modes, notes: cs.notes,
    recipes: rs.map(r => ({ day: r.day, meal: r.meal, title: r.title, target: r.target, allergens: r.allergens, maybe: r.maybe })),
    cooks: es.filter(e => e.kind === 'kochen').map(e => ({ day: e.day, meal: e.meal, name: e.name, text: e.text, team: !!e.team })),
    orders: Object.entries(es.filter(e => e.kind === 'bestellen').reduce((a, e) => { const k = e.day + '|' + e.meal; a[k] = (a[k] || 0) + 1; return a; }, {} as Record<string, number>)).map(([k, n]) => ({ day: k.split('|')[0], meal: k.split('|')[1], n })) };
}

/** Einträge einer Person (Pinnwand p:… oder Anmeldung r:…) für eine Mahlzeit setzen: Text = mitmachen, leer/null = nicht. */
export function setEntryStmts(env: Env, con: ConRow, who: string, name: string, day: string, meal: string, kind: 'kochen' | 'bestellen', text: string | null): D1PreparedStatement[] {
  if (text === null) return [env.DB.prepare('DELETE FROM cook_entries WHERE con_id = ? AND day = ? AND meal = ? AND kind = ? AND who = ?').bind(con.id, day, meal, kind, who)];
  return [env.DB.prepare(`INSERT INTO cook_entries (id, con_id, day, meal, kind, who, name, text, team, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      ON CONFLICT (con_id, day, meal, kind, who) DO UPDATE SET name = excluded.name, text = excluded.text`).bind(crypto.randomUUID(), con.id, day, meal, kind, who, name, text, Date.now())];
}
/** Anmeldung wird gelöscht: Koch- und Bestellangaben ihrer Personen mit (vor dem Löschen der Personen ausführen). */
export const deleteCookStmt = (env: Env, conId: string, regId: string) =>
  env.DB.prepare("DELETE FROM cook_entries WHERE con_id = ?1 AND who IN (SELECT 'r:' || id FROM registrants WHERE registration_id = ?2)").bind(conId, regId);
/** Text zum Kochen/Bestellen: leer heißt „mache mit, ohne Angabe“. */
export const offerText = (v: unknown) => line(v, 120, 'was du kochst bzw. bestellst', false);

/* ---------- Orga: Kochen & Einkaufen ---------- */
interface Recipe { id: string; day: string; meal: string; title: string; base: number; target: string; items: string; steps: string; note: string; source: string; sort: number; created_ms: number }
const TARGETS = ['alle', 'normal', 'veg', 'vegan', 'vegveg'];
const recipeOut = (r: Recipe) => { const items = JSON.parse(r.items || '[]');
  return { id: r.id, day: r.day, meal: r.meal, title: r.title, base: r.base, target: r.target, items, steps: JSON.parse(r.steps || '[]'), note: r.note || '', source: r.source || '', sort: r.sort, ...recipeAllergens(items) }; };

export async function cookingOverview(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  return json(await cookingData(env, con));
}
export async function cookingData(env: Env, con: ConRow) {
  const cs = cookSettings(con), plan = mealPlanOf(con);
  const es = await entriesOf(env, con, cs);
  const recipes = (await env.DB.prepare('SELECT * FROM cook_recipes WHERE con_id = ? ORDER BY day, meal, sort, created_ms').bind(con.id).all<Recipe>()).results;
  const slots = range(con).days.flatMap(d => COOK_MEALS.filter(m => (plan[d.date] || []).includes(m)).map(m => {
    const mode = modeOf(cs, d.date, m)!;
    return { day: d.date, meal: m, mode, note: cs.notes[d.date]?.[m] || '',
      cooks: es.filter(e => e.day === d.date && e.meal === m && e.kind === 'kochen').map(e => ({ id: e.id, name: e.name, text: e.text, team: !!e.team, source: e.who.slice(0, 1) })),
      orders: es.filter(e => e.day === d.date && e.meal === m && e.kind === 'bestellen').map(e => ({ id: e.id, name: e.name, text: e.text, source: e.who.slice(0, 1) })) };
  }));
  return { selfCater: cs.selfCater, slots, units: UNITS, recipes: recipes.map(recipeOut) };
}
interface TeamPerson { id: string; first_name: string; last_name: string; nickname: string; board_name: string | null }
function confirmedTeamPeople(env: Env, con: ConRow, ids: string[] | null = null) {
  return env.DB.prepare(`SELECT p.id, p.first_name, p.last_name, p.nickname, b.name AS board_name
    FROM registrants p JOIN registrations g ON g.id = p.registration_id
    LEFT JOIN people b ON b.id = p.person_id AND b.con_id = g.con_id
    WHERE g.con_id = ?1 AND g.status = 'confirmed' AND (?2 IS NULL OR p.id IN (SELECT value FROM json_each(?2)))
    ORDER BY p.last_name COLLATE NOCASE, p.first_name COLLATE NOCASE, p.id`)
    .bind(con.id, ids === null ? null : JSON.stringify(ids)).all<TeamPerson>();
}
/** Bestätigte Anmeldungen zur Auswahl; volle Namen sind nur für die Orga sichtbar. */
export async function cookingTeamPeople(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const { results } = await confirmedTeamPeople(env, con);
  return json({ people: results.map(p => ({ id: p.id, name: [p.first_name, p.last_name].join(' ').trim() + (p.nickname ? ' (' + p.nickname + ')' : '') })) });
}
async function teamName(env: Env, con: ConRow, b: Record<string, unknown>) {
  const free = line(b.name, 80, 'den Freitext fürs Kochteam', false), raw = b.personIds ?? [];
  if (!Array.isArray(raw) || raw.some(id => typeof id !== 'string' || id.length > 64)) return fail(400, 'Bitte Teilnehmende aus der Liste auswählen.');
  const ids = [...new Set<string>(raw)];
  if (!ids.length) return free || fail(400, 'Bitte Teilnehmende auswählen oder einen Namen eingeben.');
  if (ids.length > 50) return fail(400, 'Höchstens 50 Teilnehmende pro Kochteam.');
  const { results } = await confirmedTeamPeople(env, con, ids);
  if (results.length !== ids.length) return fail(409, 'Mindestens eine Person ist nicht mehr angemeldet. Bitte die Liste neu laden.');
  const nickOnly = nameModeOf(con) === 'nick';
  const names = results.map(p => nickOnly ? p.nickname || 'Teilnehmende Person' : p.board_name || boardNameOf(p.first_name, p.last_name));
  return (free ? free + ' – ' : '') + names.join(', ');
}
/** Orga: Kochteam aus der Teilnehmendenliste oder per Freitext, oder Bestelleintrag von Hand. */
export async function cookingAddEntry(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), day = String(b.day ?? ''), meal = String(b.meal ?? ''), kind = b.kind === 'bestellen' ? 'bestellen' : 'kochen';
  if (!range(con).days.some(d => d.date === day) || !(COOK_MEALS as readonly string[]).includes(meal)) fail(400, 'Unbekannte Mahlzeit.');
  if (modeOf(cookSettings(con), day, meal) !== kind) fail(400, kind === 'kochen' ? 'Für diese Mahlzeit wird nicht gemeinsam gekocht (Essen › Essensplan).' : 'Für diese Mahlzeit wird nicht bestellt (Essen › Essensplan).');
  const name = kind === 'kochen' ? await teamName(env, con, b) : line(b.name, 80, 'einen Namen'), text = offerText(b.text);
  await env.DB.batch([env.DB.prepare('INSERT INTO cook_entries (id, con_id, day, meal, kind, who, name, text, team, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), con.id, day, meal, kind, 'o:' + crypto.randomUUID(), name, text, kind === 'kochen' ? 1 : 0, Date.now()), bump(env, con.id)]);
  return json({ ok: true });
}
export async function cookingDeleteEntry(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const r = await env.DB.prepare('DELETE FROM cook_entries WHERE id = ? AND con_id = ?').bind(String((await readBody(req)).id ?? ''), con.id).run();
  if (!r.meta.changes) fail(404, 'Diesen Eintrag gibt es nicht mehr.');
  await bump(env, con.id).run();
  return json({ ok: true });
}
/** Orga: Rezept (für eine Mahlzeit) oder allgemeine Einkaufsliste (day leer) speichern. */
export async function cookingSaveRecipe(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), day = String(b.day ?? ''), meal = String(b.meal ?? ''), general = !day;
  if (!general && (!range(con).days.some(d => d.date === day) || !(COOK_MEALS as readonly string[]).includes(meal))) fail(400, 'Unbekannte Mahlzeit.');
  const title = line(b.title, 80, general ? 'einen Namen für die Liste' : 'einen Namen für das Rezept');
  const base = general ? 0 : Number(b.base);
  if (!general && ![1, 2, 3, 4].includes(base)) fail(400, 'Das Rezept ist für 1, 2, 3 oder 4 Personen.');
  const target = general ? 'alle' : String(b.target ?? 'alle');
  if (!TARGETS.includes(target)) fail(400, 'Für wen ist das Rezept? Bitte auswählen.');
  const items = parseItems(b.items);
  const steps = general ? [] : parseSteps(b.steps), note = general ? '' : line(b.note, 300, 'den Hinweis', false), source = line(b.source, 64, 'die Herkunft', false);
  const id = b.id ? String(b.id) : crypto.randomUUID();
  if (b.id) {
    const r = await env.DB.prepare('UPDATE cook_recipes SET day = ?, meal = ?, title = ?, base = ?, target = ?, items = ?, steps = ?, note = ? WHERE id = ? AND con_id = ?')
      .bind(day, general ? '' : meal, title, base, target, JSON.stringify(items), JSON.stringify(steps), note, id, con.id).run();
    if (!r.meta.changes) fail(404, 'Dieses Rezept gibt es nicht mehr.');
  } else await env.DB.prepare('INSERT INTO cook_recipes (id, con_id, day, meal, title, base, target, items, steps, note, source, sort, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)')
    .bind(id, con.id, day, general ? '' : meal, title, base, target, JSON.stringify(items), JSON.stringify(steps), note, source, Date.now()).run();
  await bump(env, con.id).run();
  return json({ ok: true, id });
}
export async function cookingDeleteRecipe(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const r = await env.DB.prepare('DELETE FROM cook_recipes WHERE id = ? AND con_id = ?').bind(String((await readBody(req)).id ?? ''), con.id).run();
  if (!r.meta.changes) fail(404, 'Dieses Rezept gibt es nicht mehr.');
  await bump(env, con.id).run();
  return json({ ok: true });
}
