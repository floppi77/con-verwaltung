import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, requireOrga } from '../../con';
import { line } from '../../rules';
import { ALLERGENS, ALLERGEN_RULES, allergenList, allergensFor, recipeAllergens } from './allergens';
import { langOf } from '../../i18n/i18n';
import EN from '../../data/rezepte.en.json';
import DATA from '../../data/rezepte.json';

/**
 * Rezeptsammlung (für alle Cons der Instanz): 20 mitgelieferte Vorlagen (Fleisch, vegetarisch, vegan) plus eigene Rezepte.
 * Vorlagen lassen sich ändern (Kopie in recipe_library mit builtin = 1), ausblenden und wiederherstellen.
 * Aus der Sammlung übernimmt Kochen & Einkaufen ein Rezept in eine Mahlzeit – mit Zutaten, Allergenen und Zubereitung.
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
export const UNITS = ['g', 'kg', 'ml', 'l', 'Stück', 'Packung', 'Dose', 'Glas', 'Flasche', 'Bund', 'EL', 'TL', 'Prise', 'Handvoll', 'nach Bedarf'];
export const DIETS = ['fleisch', 'vegetarisch', 'vegan'] as const;
export interface Item { name: string; amount: number | null; unit: string; allergens: string[]; maybe: string[]; pantry: boolean }
interface LibRecipe { id: string; title: string; category: string; diet: string; minutes: number; base: number; items: Item[]; steps: string[]; note: string }
interface LibRow { id: string; title: string; category: string; diet: string; minutes: number; base: number; items: string; steps: string; note: string; builtin: number; hidden: number; updated_ms: number }

/** Vorlagen aus dem Code; Allergene der Quelle plus die Allergen-Tabelle (lieber eins zu viel als zu wenig). */
const BUILTIN: LibRecipe[] = (DATA.recipes as unknown as LibRecipe[]).map(r => ({ ...r, items: r.items.map(it => {
  const t = allergensFor(it.name), a = [...new Set([...it.allergens, ...t.allergens])];
  return { ...it, allergens: allergenList(a)!, maybe: allergenList([...it.maybe, ...t.maybe].filter(x => !a.includes(x)))! };
}) }));
// Erst nach der Allergenberechnung übersetzen. Mengen, Einheiten und Kennungen bleiben sprachunabhängig.
const englishText: Record<string, Pick<LibRecipe, 'title' | 'category' | 'steps' | 'note'>> = EN.recipes;
const ingredients: Record<string, string> = EN.ingredients;
const BUILTIN_EN = BUILTIN.map(r => ({ ...r, ...englishText[r.id],
  items: r.items.map(it => ({ ...it, name: ingredients[it.name] ?? it.name })) }));
const BUILTIN_IDS = new Set(BUILTIN.map(r => r.id));

/** Zutaten prüfen. Ohne mitgeschickte Allergene ergänzt die Allergen-Tabelle sie aus dem Namen. */
export function parseItems(v: unknown, max = 80): Item[] {
  const raw = Array.isArray(v) ? v as Record<string, unknown>[] : [];
  if (raw.length > max) fail(400, 'Höchstens ' + max + ' Zutaten.');
  return raw.map((x, i) => {
    x = x && typeof x === 'object' ? x : {};
    const name = line(x.name, 80, 'die Zutat in Zeile ' + (i + 1), false);
    if (!name) return null;
    const unit = UNITS.includes(String(x.unit)) ? String(x.unit) : 'Stück';
    let amount = x.amount === '' || x.amount === null || x.amount === undefined ? null : Number(String(x.amount).replace(',', '.'));
    if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 100000)) fail(400, 'Menge bei „' + name + '“: bitte eine Zahl.');
    if (unit === 'nach Bedarf') amount = null;
    const t = allergensFor(name), a = allergenList(x.allergens) ?? t.allergens;
    const m = (allergenList(x.maybe) ?? t.maybe).filter(k => !a.includes(k));
    return { name, amount, unit, allergens: a, maybe: m, pantry: x.pantry === true };
  }).filter((x): x is Item => !!x);
}
/** Zubereitung: Liste oder Text mit einem Schritt pro Zeile. */
export function parseSteps(v: unknown): string[] {
  const raw = Array.isArray(v) ? v.map(String) : String(v ?? '').split('\n');
  const steps = raw.map(s => s.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/^\s*(\d+[.)]|[-•*])\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (steps.length > 30) fail(400, 'Höchstens 30 Schritte.');
  for (const s of steps) if ([...s].length > 400) fail(400, 'Ein Schritt ist zu lang (max. 400 Zeichen).');
  return steps;
}
const withAllergens = <T extends { items: Item[] }>(r: T) => ({ ...r, ...recipeAllergens(r.items) });
const fromRow = (r: LibRow): LibRecipe => ({ id: r.id, title: r.title, category: r.category, diet: r.diet, minutes: r.minutes, base: r.base,
  items: JSON.parse(r.items || '[]'), steps: JSON.parse(r.steps || '[]'), note: r.note });

async function rows(env: Env) { return (await env.DB.prepare('SELECT * FROM recipe_library').all<LibRow>()).results; }

/** Orga: die ganze Sammlung mit Allergen-Datenbank und Kochanleitung. */
export async function libraryList(req: Request, env: Env, con: ConRow) {
  const who = await requireOrga(req, env, con);
  const rs = await rows(env), byId = new Map(rs.map(r => [r.id, r]));
  const recipes: (LibRecipe & { builtin: boolean; modified: boolean })[] = [], hidden: { id: string; title: string }[] = [];
  const lang = await langOf(req, env);
  for (const b of lang === 'en' ? BUILTIN_EN : BUILTIN) {
    const o = byId.get(b.id);
    if (o?.hidden) hidden.push({ id: b.id, title: b.title });
    else recipes.push({ ...(o ? fromRow(o) : b), builtin: true, modified: !!o });
  }
  for (const r of rs) if (!r.builtin && !BUILTIN_IDS.has(r.id)) recipes.push({ ...fromRow(r), builtin: false, modified: false });
  recipes.sort((a, b) => a.title.localeCompare(b.title, lang));
  return json({ canEdit: who.admin, recipes: recipes.map(withAllergens), hidden, units: UNITS, allergens: ALLERGENS, rules: ALLERGEN_RULES, guide: lang === 'en' ? EN.guide : DATA.guide });
}

/** Orga: Rezept der Sammlung speichern (neu, eigenes ändern oder eine Vorlage anpassen). */
/** Die Sammlung gilt für alle Cons: neue Rezepte darf jede Orga anlegen, vorhandene ändert nur ein Admin. */
const ADMIN_RECIPES = 'Die Rezeptsammlung gilt für alle Cons – vorhandene Rezepte ändern, ausblenden oder löschen kann nur ein Admin. Lege stattdessen eine Kopie an.';
export async function librarySave(req: Request, env: Env, con: ConRow) {
  const who = await requireOrga(req, env, con);
  const b = await readBody(req);
  if (b.id && !who.admin) throw new ApiError(403, ADMIN_RECIPES);
  const title = line(b.title, 80, 'einen Namen für das Rezept'), category = line(b.category, 40, 'die Kategorie', false);
  const diet = String(b.diet ?? '');
  if (!(DIETS as readonly string[]).includes(diet)) fail(400, 'Bitte wählen: mit Fleisch, vegetarisch oder vegan.');
  const minutes = Math.round(Number(b.minutes || 0));
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440) fail(400, 'Zeit in Minuten: 0 bis 1440.');
  const base = Number(b.base);
  if (![1, 2, 3, 4].includes(base)) fail(400, 'Das Rezept ist für 1, 2, 3 oder 4 Personen.');
  const items = parseItems(b.items), steps = parseSteps(b.steps), note = line(b.note, 300, 'den Hinweis', false);
  if (!items.length) fail(400, 'Bitte mindestens eine Zutat eintragen.');
  const now = Date.now(), given = b.id ? String(b.id) : '', builtin = BUILTIN_IDS.has(given);
  const vals = [title, category, diet, minutes, base, JSON.stringify(items), JSON.stringify(steps), note];
  let id = given;
  if (builtin) await env.DB.prepare(`INSERT INTO recipe_library (id, title, category, diet, minutes, base, items, steps, note, builtin, hidden, created_ms, updated_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?) ON CONFLICT (id) DO UPDATE SET title = excluded.title, category = excluded.category, diet = excluded.diet,
      minutes = excluded.minutes, base = excluded.base, items = excluded.items, steps = excluded.steps, note = excluded.note, hidden = 0, updated_ms = excluded.updated_ms`)
    .bind(id, ...vals, now, now).run();
  else if (given) {
    const r = await env.DB.prepare('UPDATE recipe_library SET title = ?, category = ?, diet = ?, minutes = ?, base = ?, items = ?, steps = ?, note = ?, updated_ms = ? WHERE id = ? AND builtin = 0')
      .bind(...vals, now, id).run();
    if (!r.meta.changes) fail(404, 'Dieses Rezept gibt es nicht mehr.');
  } else {
    if ((await env.DB.prepare('SELECT COUNT(*) AS n FROM recipe_library WHERE builtin = 0').first<{ n: number }>())!.n >= 500) fail(400, 'Höchstens 500 eigene Rezepte.');
    id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO recipe_library (id, title, category, diet, minutes, base, items, steps, note, builtin, hidden, created_ms, updated_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)')
      .bind(id, ...vals, now, now).run();
  }
  return json({ ok: true, id });
}

/** Orga: eigenes Rezept löschen bzw. eine Vorlage ausblenden. */
export async function libraryDelete(req: Request, env: Env, con: ConRow) {
  if (!(await requireOrga(req, env, con)).admin) throw new ApiError(403, ADMIN_RECIPES);
  const id = String((await readBody(req)).id ?? ''), now = Date.now();
  if (BUILTIN_IDS.has(id)) {
    const b = BUILTIN.find(r => r.id === id)!;
    await env.DB.prepare(`INSERT INTO recipe_library (id, title, category, diet, minutes, base, items, steps, note, builtin, hidden, created_ms, updated_ms)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?) ON CONFLICT (id) DO UPDATE SET hidden = 1, updated_ms = excluded.updated_ms`)
      .bind(id, b.title, b.category, b.diet, b.minutes, b.base, JSON.stringify(b.items), JSON.stringify(b.steps), b.note, now, now).run();
  } else {
    const r = await env.DB.prepare('DELETE FROM recipe_library WHERE id = ? AND builtin = 0').bind(id).run();
    if (!r.meta.changes) fail(404, 'Dieses Rezept gibt es nicht mehr.');
  }
  return json({ ok: true });
}

/** Orga: Vorlage wie ausgeliefert wiederherstellen (auch wieder einblenden). */
export async function libraryReset(req: Request, env: Env, con: ConRow) {
  if (!(await requireOrga(req, env, con)).admin) throw new ApiError(403, ADMIN_RECIPES);
  const id = String((await readBody(req)).id ?? '');
  if (!BUILTIN_IDS.has(id)) fail(400, 'Nur mitgelieferte Vorlagen lassen sich wiederherstellen.');
  await env.DB.prepare('DELETE FROM recipe_library WHERE id = ? AND builtin = 1').bind(id).run();
  return json({ ok: true });
}
