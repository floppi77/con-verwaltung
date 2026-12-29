import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, bump, runBump, display, orgaOf, personOf, range, requireOrga, when, PLAN_ADMIN_MSG } from '../../con';
import { cookSettings, modeOf, offerText, setEntryStmts } from '../selbstversorger/cooking';
import { line } from '../../rules';
import { datePlus, zonedMs } from '../../tz';
import { loadRegSettings, mealRule } from '../anmeldung/registration';
import { modulesOf } from '../../modulkatalog';
import { defaultLang, langOf, tf } from '../../i18n/i18n';
import { whenText } from '../../tz';
import { POLL_KINDS, type PollKind } from './antworten';
import { countMode } from './zaehlung';

/**
 * Rückfragen zum Essen (in Mitteilungen auf der Pinnwand): Die Orga legt fest, was die Antwort für die Küche bedeutet (Art, siehe antworten.ts), welche Mahlzeiten an welchen Tagen abgefragt werden, ab wann die Abfrage offen ist
 * (auch vor Con-Beginn) und welche Ernährungsformen angeboten werden. Jede Mahlzeit hat ihren eigenen Schluss
 * (Standard: 21 Uhr am Vortag). Öffentlich sind nur Summen; Namen sieht die Orga.
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
export const MEALS = { ganztag: 'Ganzer Tag', fruehstueck: 'Frühstück', mittag: 'Mittagessen', abend: 'Abendessen' } as const;
type Meal = keyof typeof MEALS;
const DIETS = ['veg', 'vegan'];
const DEFAULT_DEADLINE = '21:00';

interface Poll { id: string; con_id: string; title: string; active: number; open_from_ms: number; diets: string; note: string; created_ms: number; signup?: number; edit_until_ms?: number | null; kind?: PollKind }
interface Slot { id: string; poll_id: string; day: string; meal: Meal; deadline_ms: number }
const dietsOf = (p: Poll) => p.diets ? p.diets.split(',').filter(d => DIETS.includes(d)) : [];
const slotLabel = (s: Pick<Slot, 'meal' | 'day'>) => MEALS[s.meal] + ' ' + s.day.slice(8, 10) + '.' + s.day.slice(5, 7) + '.';

/** „Tag 1: Abendessen, Tag 4: Mittagessen“ */
const pollName = (slots: Pick<Slot, 'meal' | 'day'>[], days: string[]) => slots.slice(0, 60).map(s => [days.indexOf(String(s.day)), String(s.meal)] as const).filter(([d, m]) => d >= 0 && m in MEALS)
  .sort((a, b) => a[0] - b[0] || Object.keys(MEALS).indexOf(a[1]) - Object.keys(MEALS).indexOf(b[1])).map(([d, m]) => 'Tag ' + (d + 1) + ': ' + MEALS[m as Meal]).join(', ').slice(0, 80);

/** counts=false: ohne Summen (für alle); Summen und Namen sieht nur die Orga. */
export async function pollsOf(env: Env, con: ConRow, all: boolean, withCounts = true) {
  // nur Abfragen der Pinnwand – die Essensfrage bei der Anmeldung (signup = 1) erscheint hier nie
  const polls = (await env.DB.prepare(`SELECT * FROM meal_polls WHERE con_id = ? AND signup = 0 ${all ? '' : 'AND active = 1'} ORDER BY created_ms`).bind(con.id).all<Poll>()).results;
  if (!polls.length) return [];
  const ids = polls.map(p => p.id), qs = ids.map(() => '?').join(',');
  const [slots, counts] = await env.DB.batch([ // ohne Summen (Pinnwand) auch nicht zählen: Das läse je Person und Mahlzeit eine Zeile
    env.DB.prepare(`SELECT * FROM meal_slots WHERE poll_id IN (${qs}) ORDER BY day, CASE meal WHEN 'ganztag' THEN 0 WHEN 'fruehstueck' THEN 1 WHEN 'mittag' THEN 2 ELSE 3 END`).bind(...ids),
    ...(!withCounts ? [] : [env.DB.prepare(`SELECT c.slot_id, coalesce(e.diet, 'normal') AS diet, COUNT(*) AS n FROM meal_choices c JOIN meal_slots s ON s.id = c.slot_id
                    LEFT JOIN meal_entries e ON e.poll_id = s.poll_id AND e.person_id = c.person_id WHERE s.poll_id IN (${qs}) GROUP BY c.slot_id, diet`).bind(...ids)]),
  ]);
  const cnt = new Map<string, Record<string, number>>();
  for (const c of (counts?.results || []) as { slot_id: string; diet: string; n: number }[]) {
    const m = cnt.get(c.slot_id) || { total: 0, normal: 0, veg: 0, vegan: 0 };
    m[c.diet] = (m[c.diet] || 0) + c.n; m.total += c.n; cnt.set(c.slot_id, m);
  }
  return polls.map(p => ({
    id: p.id, title: p.title, kind: p.kind || '', active: !!p.active, openFromMs: p.open_from_ms, diets: dietsOf(p), note: p.note,
    slots: (slots.results as Slot[]).filter(s => s.poll_id === p.id).map(s => ({ id: s.id, day: s.day, meal: s.meal, label: slotLabel(s), deadlineMs: s.deadline_ms, ...(withCounts ? { counts: cnt.get(s.id) || { total: 0, normal: 0, veg: 0, vegan: 0 } } : {}) })),
  }));
}

/** Öffentlich: aktive Abfragen mit Summen je Mahlzeit (Orga sieht auch inaktive). */
export async function listMeals(req: Request, env: Env, con: ConRow) {
  const orga = (await orgaOf(req, env, con)).orga;
  return json({ polls: await pollsOf(env, con, orga, orga), meals: MEALS });
}

/** Eigene Antworten der handelnden Person. */
export async function myMeals(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!;
  const [entries, choices] = await env.DB.batch([
    env.DB.prepare('SELECT e.poll_id, e.diet, e.note FROM meal_entries e JOIN meal_polls m ON m.id = e.poll_id WHERE m.con_id = ? AND e.person_id = ?').bind(con.id, p.id),
    env.DB.prepare('SELECT c.slot_id FROM meal_choices c JOIN meal_slots s ON s.id = c.slot_id JOIN meal_polls m ON m.id = s.poll_id WHERE m.con_id = ? AND c.person_id = ?').bind(con.id, p.id),
  ]);
  const cook = (await env.DB.prepare('SELECT day, meal, kind, text FROM cook_entries WHERE con_id = ? AND who = ?').bind(con.id, 'p:' + p.id).all<{ day: string; meal: string; kind: string; text: string }>()).results;
  return json({ entries: entries.results, slots: (choices.results as { slot_id: string }[]).map(c => c.slot_id), registration: await regMeals(env, con, p.id), present: await presentOf(env, con, p.id), cook });
}
/** Tage, an denen die angemeldete Person da ist (null: keine Anmeldung verknüpft) – nur dort sind Mahlzeiten vorab angehakt. */
async function presentOf(env: Env, con: ConRow, personId: string): Promise<string[] | null> {
  const r = await env.DB.prepare("SELECT p.stay, p.days FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.person_id = ? AND p.con_id = ? AND g.status NOT IN ('cancelled', 'purged')")
    .bind(personId, con.id).first<{ stay: 'day' | 'night'; days: string }>();
  return r ? [...presentDays({ stay: r.stay, days: JSON.parse(r.days || '[]') as string[] })] : null;
}
/** Essen laut Anmeldung für eine verknüpfte Pinnwand-Person (nur bestätigt und nur, wenn die Anmeldung Essen anbietet). Nie öffentlich. */
async function regMeals(env: Env, con: ConRow, personId: string) {
  const r = await env.DB.prepare(`SELECT p.stay, p.days, p.meals, p.diet FROM registrants p JOIN registrations g ON g.id = p.registration_id
     WHERE p.person_id = ? AND p.con_id = ? AND g.status = 'confirmed'`).bind(personId, con.id).first<{ stay: 'day' | 'night'; days: string; meals: number; diet: string }>();
  if (!r) return null;
  const s = await loadRegSettings(env, con), rule = mealRule(s, r.stay);
  if (rule === 'none') return null;
  return { stay: r.stay, days: JSON.parse(r.days || '[]') as string[], meals: rule === 'required' || !!r.meals, diet: r.diet || 'normal' };
}

/** Antworten: gewählte Mahlzeiten, Ernährungsform, Hinweis. Nach dem Schluss einer Mahlzeit ändert sie nur die Orga. */
export async function answerMeal(req: Request, env: Env, con: ConRow, pollId: string) {
  const p = (await personOf(req, env, con))!, orga = (await orgaOf(req, env, con)).orga, r = range(con), now = Date.now();
  const poll = await env.DB.prepare('SELECT * FROM meal_polls WHERE id = ? AND con_id = ? AND signup = 0').bind(pollId, con.id).first<Poll>();
  if (!poll || (!poll.active && !orga)) fail(404, 'Diese Rückfrage zum Essen gibt es nicht (mehr).');
  if (!orga && poll!.open_from_ms > now) fail(403, 'Die Rückfrage zum Essen öffnet am ' + when(poll!.open_from_ms, r) + '.');
  const b = await readBody(req);
  const diet = String(b.diet || 'normal');
  if (diet !== 'normal' && !dietsOf(poll!).includes(diet)) fail(400, 'Diese Ernährungsform wird hier nicht angeboten.');
  const note = line(b.note, 120, 'einen Hinweis', false);
  const want = new Set(Array.isArray(b.slots) ? b.slots.map(String) : []);
  const slots = (await env.DB.prepare('SELECT * FROM meal_slots WHERE poll_id = ?').bind(poll!.id).all<Slot>()).results;
  const have = new Set((await env.DB.prepare('SELECT c.slot_id FROM meal_choices c JOIN meal_slots s ON s.id = c.slot_id WHERE s.poll_id = ? AND c.person_id = ?').bind(poll!.id, p.id).all<{ slot_id: string }>()).results.map(x => x.slot_id));
  for (const id of want) if (!slots.some(s => s.id === id)) fail(400, 'Unbekannte Mahlzeit. Bitte die Seite aktualisieren.');
  const stmts: D1PreparedStatement[] = [];
  for (const s of slots) {
    const w = want.has(s.id), h = have.has(s.id);
    if (w === h) {
      // Bestätigt oder zum ersten Mal abgesagt: zählt als neue Antwort, solange noch geantwortet werden kann
      if (orga || now < s.deadline_ms) stmts.push(env.DB.prepare(`INSERT INTO ${w ? 'meal_choices' : 'meal_refusals'} (slot_id, person_id, created_ms) VALUES (?1, ?2, ?3) ON CONFLICT (slot_id, person_id) DO UPDATE SET created_ms = ?3`).bind(s.id, p.id, now));
      continue;
    }
    if (!orga && now >= s.deadline_ms) fail(409, 'Für ' + slotLabel(s) + ' ist der Schluss vorbei (' + when(s.deadline_ms, r) + '). Änderungen bitte bei der Orga.');
    const [on, off] = w ? ['meal_choices', 'meal_refusals'] : ['meal_refusals', 'meal_choices'];
    stmts.push(env.DB.prepare(`INSERT OR REPLACE INTO ${on} (slot_id, person_id, created_ms) VALUES (?, ?, ?)`).bind(s.id, p.id, now), env.DB.prepare(`DELETE FROM ${off} WHERE slot_id = ? AND person_id = ?`).bind(s.id, p.id));
  }
  // Ernährungsform zählt für alle Mahlzeiten; nach einem Schluss nicht mehr ändern (sonst verschieben sich die Zahlen der Küche)
  const old = await env.DB.prepare('SELECT diet FROM meal_entries WHERE poll_id = ? AND person_id = ?').bind(poll!.id, p.id).first<{ diet: string }>();
  if (old && old.diet !== diet && !orga && slots.some(s => have.has(s.id) && now >= s.deadline_ms)) fail(409, 'Die Ernährungsform kann nach dem ersten Schluss nur die Orga ändern.');
  // Auch „isst nicht mit“ bleibt als Antwort gespeichert (ohne Mahlzeiten, Ernährungsform und Hinweis) – sonst käme die Abfrage nach dem Neuladen wieder
  stmts.push(env.DB.prepare(`INSERT INTO meal_entries (poll_id, person_id, diet, note, updated_ms) VALUES (?, ?, ?, ?, ?)
                      ON CONFLICT(poll_id, person_id) DO UPDATE SET diet = excluded.diet, note = excluded.note, updated_ms = excluded.updated_ms`).bind(poll!.id, p.id, want.size ? diet : 'normal', want.size ? note : '', now));
  // Selbstversorger: „Ich koche mit – was?“ bzw. „Ich bestelle mit – was?“ je gewählter Mahlzeit (abgewählt: Eintrag weg)
  const cs = cookSettings(con), cook = (b.cook && typeof b.cook === 'object' ? b.cook : {}) as Record<string, unknown>, order = (b.order && typeof b.order === 'object' ? b.order : {}) as Record<string, unknown>;
  if (cs.selfCater) for (const s of slots) {
    const mode = modeOf(cs, s.day, s.meal); if (mode !== 'kochen' && mode !== 'bestellen') continue;
    if (!orga && now >= s.deadline_ms) continue;
    const src = mode === 'kochen' ? cook : order;
    const text = want.has(s.id) && s.id in src && src[s.id] !== null && src[s.id] !== false ? offerText(src[s.id]) : null;
    if (want.has(s.id) && !(s.id in src)) continue; // nichts dazu gesagt: bisherigen Eintrag lassen
    stmts.push(...setEntryStmts(env, con, 'p:' + p.id, display(p.name, p.nickname), s.day, s.meal, mode, text));
  }
  stmts.push(bump(env, con.id));
  await env.DB.batch(stmts);
  return json({ ok: true, count: want.size });
}

/* ---------- Orga ---------- */
function stamp(v: unknown, label: string, tz: string): number {
  const m = String(v ?? '').trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})$/);
  if (!m) fail(400, 'Bitte Datum und Uhrzeit für ' + label + ' wählen.');
  return zonedMs(m![1], m![2], tz);
}
/** Abfrage anlegen oder ändern. Bestehende Mahlzeiten (gleicher Tag + Mahlzeit) behalten ihre Antworten. */
export async function saveMealPoll(req: Request, env: Env, con: ConRow) {
  const who = await requireOrga(req, env, con);
  const b = await readBody(req), r = range(con);
  if (b.signup === true && !who.admin) fail(403, PLAN_ADMIN_MSG); // gehört zur Anmeldung (Verpflegung & Preise)
  // Abfrage bei der Anmeldung: kommt ohne Titel aus; der Name nennt Tage und Mahlzeiten (nach Tagen der Con gezählt, damit er in Vorlagen und nach dem Verschieben stimmt)
  const auto = b.signup === true && !String(b.title ?? '').trim();
  const title = auto ? pollName(Array.isArray(b.slots) ? b.slots as Slot[] : [], r.days.map(d => d.date)) : line(b.title, 80, 'einen Titel');
  const note = line(b.note, 300, 'einen Hinweis', false);
  const diets = (Array.isArray(b.diets) ? b.diets.map(String) : []).filter((d: string) => DIETS.includes(d));
  const openFrom = b.openFrom ? stamp(b.openFrom, '„offen ab“', r.tz) : 0;
  // Essensfrage bei der Anmeldung: kein „offen ab“, keine Pinnwand; „änderbar bis“ freiwillig (leer = nur die Orga ändert)
  const signup = b.signup === true;
  if (!signup && b.kind !== undefined && !(POLL_KINDS as readonly unknown[]).includes(b.kind)) fail(400, 'Bitte wähle, was die Antwort für die Küche bedeutet.');
  const editUntil = b.editUntil ? stamp(b.editUntil, '„änderbar bis“', r.tz) : null;
  const raw = Array.isArray(b.slots) ? b.slots as Record<string, unknown>[] : [];
  if (!raw.length) fail(400, 'Bitte mindestens eine Mahlzeit auswählen.');
  if (raw.length > 60) fail(400, 'Höchstens 60 Mahlzeiten je Rückfrage.');
  const slots = raw.map(s => {
    const day = String(s.day ?? ''), meal = String(s.meal ?? '') as Meal;
    if (!r.days.some(d => d.date === day)) fail(400, 'Bitte nur Tage der Con wählen.');
    if (!(meal in MEALS)) fail(400, 'Unbekannte Mahlzeit.');
    const deadline = signup ? (editUntil ?? r.endMs) : s.deadline ? stamp(s.deadline, 'den Schluss von ' + MEALS[meal], r.tz) : zonedMs(datePlus(day, -1), DEFAULT_DEADLINE, r.tz);
    return { day, meal, deadline };
  });
  const keys = slots.map(s => s.day + s.meal);
  if (new Set(keys).size !== keys.length) fail(400, 'Jede Mahlzeit nur einmal auswählen.');
  const warnings: string[] = [], nowMs = Date.now(), lang = await langOf(req, env);
  if (!signup && b.active !== false) {
    const lastEnd = Math.max(...slots.map(s => s.deadline)), before = slots.filter(s => s.deadline <= Math.max(nowMs, openFrom));
    if (openFrom && lastEnd <= openFrom) fail(400, 'Die Rückfrage öffnet erst, wenn der Schluss für alle Mahlzeiten schon vorbei ist. Bitte „Offen ab“ oder den Schluss ändern.');
    if (before.length) warnings.push(before.length === slots.length ? tf('Der Schluss ist für alle Mahlzeiten schon vorbei. Deshalb erscheint die Rückfrage nicht auf der Pinnwand.', lang)
      : tf('Hier kann sich niemand mehr eintragen, weil der Schluss vorbei ist: {*}.', lang, before.map(s => tf(slotLabel(s), lang)).join(', ')));
  }
  let id = b.id ? String(b.id) : '';
  const stmts: D1PreparedStatement[] = [];
  let wasActive = false;
  if (id) {
    const ex = await env.DB.prepare('SELECT id, active, signup, kind FROM meal_polls WHERE id = ? AND con_id = ?').bind(id, con.id).first<{ id: string; active: number; signup: number; kind: string }>();
    if (!ex) fail(404, 'Diese Rückfrage zum Essen gibt es nicht mehr.');
    wasActive = !!ex!.active;
    if (!!ex!.signup !== signup) fail(400, 'Eine Rückfrage auf der Pinnwand lässt sich nicht in eine Frage bei der Anmeldung umwandeln (und umgekehrt).');
    stmts.push(env.DB.prepare('UPDATE meal_polls SET title = ?, active = ?, open_from_ms = ?, diets = ?, note = ?, edit_until_ms = ?, kind = ? WHERE id = ?').bind(title, b.active === false ? 0 : 1, signup ? 0 : openFrom, signup ? '' : diets.join(','), note, signup ? editUntil : null, signup ? '' : b.kind ?? ex!.kind, id));
    const old = (await env.DB.prepare('SELECT id, day, meal FROM meal_slots WHERE poll_id = ?').bind(id).all<{ id: string; day: string; meal: string }>()).results;
    for (const o of old) if (!keys.includes(o.day + o.meal)) stmts.push(env.DB.prepare('DELETE FROM meal_slots WHERE id = ?').bind(o.id));
    for (const s of slots) {
      const o = old.find(x => x.day === s.day && x.meal === s.meal);
      stmts.push(o ? env.DB.prepare('UPDATE meal_slots SET deadline_ms = ? WHERE id = ?').bind(s.deadline, o.id)
                   : env.DB.prepare('INSERT INTO meal_slots (id, poll_id, day, meal, deadline_ms) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), id, s.day, s.meal, s.deadline));
    }
  } else {
    id = crypto.randomUUID();
    stmts.push(env.DB.prepare('INSERT INTO meal_polls (id, con_id, title, active, open_from_ms, diets, note, created_ms, signup, edit_until_ms, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, con.id, title, b.active === false ? 0 : 1, signup ? 0 : openFrom, signup ? '' : diets.join(','), note, Date.now(), signup ? 1 : 0, signup ? editUntil : null, signup ? '' : b.kind ?? ''));
    for (const s of slots) stmts.push(env.DB.prepare('INSERT INTO meal_slots (id, poll_id, day, meal, deadline_ms) VALUES (?, ?, ?, ?, ?)').bind(crypto.randomUUID(), id, s.day, s.meal, s.deadline));
  }
  stmts.push(bump(env, con.id));
  await env.DB.batch(stmts);
  // Neu eingeschaltet: Push an alle mit Benachrichtigungen – sofort oder ab „offen ab“ (nicht für die Frage bei der Anmeldung)
  if (b.active !== false && !wasActive && !signup) {
    try {
      const origin = env.ORIGIN || new URL(req.url).origin, first = Math.min(...slots.map(s => s.deadline)), L = await defaultLang(env);
      const hub = env.HUB.get(env.HUB.idFromName(con.id)) as unknown as { pushAll(c: string, m: { title: string; body: string; url: string; tag?: string }, o: string, x: { at?: number; pollId?: string }): Promise<void> };
      await hub.pushAll(con.id, { title: '🍽️ ' + title, body: (note ? note + ' ' : tf(b.kind === 'statt' || b.kind === 'extra' ? 'Bist du dabei?' : 'Isst du mit?', L) + ' ') + tf('Eintragen bis {*}.', L, whenText(first, r.tz, L)), url: origin + '/c/' + con.slug, tag: 'essen' },
        origin, { at: openFrom || undefined, pollId: id });
    } catch (e) { console.error('push essen', e); }
  }
  return json({ ok: true, id, warnings });
}

export async function deleteMealPoll(req: Request, env: Env, con: ConRow, id: string) {
  const who = await requireOrga(req, env, con);
  if (!who.admin && await env.DB.prepare('SELECT 1 FROM meal_polls WHERE id = ? AND con_id = ? AND signup = 1').bind(id, con.id).first()) fail(403, PLAN_ADMIN_MSG);
  const r = await runBump(env, con.id, env.DB.prepare('DELETE FROM meal_polls WHERE id = ? AND con_id = ?').bind(id, con.id));
  if (!r.meta.changes) fail(404, 'Diese Rückfrage zum Essen gibt es nicht mehr.');
  return json({ ok: true });
}

/** Orga: Auswertung mit Namen je Mahlzeit (für die Küche). */
export async function mealReport(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const poll = await env.DB.prepare('SELECT * FROM meal_polls WHERE id = ? AND con_id = ? AND signup = 0').bind(id, con.id).first<Poll>();
  if (!poll) fail(404, 'Diese Rückfrage zum Essen gibt es nicht mehr.');
  const { results } = await env.DB.prepare(
    `SELECT s.id AS slot_id, p.name, p.nickname, coalesce(e.diet, 'normal') AS diet, coalesce(e.note, '') AS note
     FROM meal_choices c JOIN meal_slots s ON s.id = c.slot_id JOIN people p ON p.id = c.person_id
     LEFT JOIN meal_entries e ON e.poll_id = s.poll_id AND e.person_id = c.person_id
     WHERE s.poll_id = ? ORDER BY p.name_key`).bind(id).all<{ slot_id: string; name: string; nickname: string; diet: string; note: string }>();
  const polls = await pollsOf(env, con, true), pl = polls.find(x => x.id === id)!;
  return json({ poll: pl, people: results.map(x => ({ slotId: x.slot_id, name: x.name, nickname: x.nickname, diet: x.diet, note: x.note })) });
}

/* ---------- Essensfrage bei der Anmeldung (Verpflegung & Preise) ---------- */
export interface SignupPoll { id: string; title: string; note: string; active: boolean; editUntilMs: number | null; slots: { id: string; day: string; meal: Meal; label: string }[] }
/** Fragen bei der Anmeldung (activeOnly: nur eingeschaltete). */
export async function signupPolls(env: Env, con: ConRow, activeOnly: boolean): Promise<SignupPoll[]> {
  if (!modulesOf(con).essen) return []; // Essen aus: keine Essensfragen in der Anmeldung
  const polls = (await env.DB.prepare(`SELECT * FROM meal_polls WHERE con_id = ? AND signup = 1 ${activeOnly ? 'AND active = 1' : ''} ORDER BY created_ms`).bind(con.id).all<Poll>()).results;
  if (!polls.length) return [];
  const ids = polls.map(p => p.id);
  const slots = (await env.DB.prepare(`SELECT * FROM meal_slots WHERE poll_id IN (${ids.map(() => '?').join(',')}) ORDER BY day, CASE meal WHEN 'ganztag' THEN 0 WHEN 'fruehstueck' THEN 1 WHEN 'mittag' THEN 2 ELSE 3 END`).bind(...ids).all<Slot>()).results;
  return polls.map(p => ({ id: p.id, title: p.title, note: p.note, active: !!p.active, editUntilMs: p.edit_until_ms ?? null,
    slots: slots.filter(s => s.poll_id === p.id).map(s => ({ id: s.id, day: s.day, meal: s.meal, label: slotLabel(s) })) }));
}
/** An welchen Tagen ist eine Person da? Tagesgast: ihre Tage; Übernachtung: Nächte plus der Morgen danach (An- und Abreisetag). */
export function presentDays(p: { stay: string; days: string[] }): Set<string> {
  return new Set(p.stay === 'night' ? [...p.days, ...p.days.map(d => datePlus(d, 1))] : p.days);
}
/** Orga: Fragen bei der Anmeldung mit Antworten (bestätigte Anmeldungen) je Mahlzeit, mit Namen. */
export async function signupPollsOverview(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const polls = await signupPolls(env, con, false);
  const { results: pers } = await env.DB.prepare(`SELECT p.first_name, p.last_name, p.meal_answers, g.status FROM registrants p JOIN registrations g ON g.id = p.registration_id
     WHERE p.con_id = ? AND g.status IN ('confirmed', 'pending', 'waitlist')`).bind(con.id).all<{ first_name: string; last_name: string; meal_answers: string; status: string }>();
  const out = polls.map(p => ({ ...p, slots: p.slots.map(sl => {
    const yes: string[] = [], no: string[] = []; let waiting = 0; // waiting: beantwortet, aber noch ohne Zusage
    for (const x of pers) {
      const a = (JSON.parse(x.meal_answers || '{}') as Record<string, boolean>)[sl.id];
      if (x.status !== 'confirmed') { if (typeof a === 'boolean') waiting++; continue; }
      if (a === true) yes.push(x.first_name + ' ' + x.last_name); else if (a === false) no.push(x.first_name + ' ' + x.last_name);
    }
    return { ...sl, yes: yes.sort((a, b) => a.localeCompare(b, 'de')), no: no.length, waiting };
  }) }));
  return json({ polls: out, meals: MEALS, fullDays: countMode(con) !== 'exact' });
}
