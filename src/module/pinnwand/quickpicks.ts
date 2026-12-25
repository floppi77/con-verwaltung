import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, STALE_LIST, bump, hashStamp, requireOrga, settingsOf } from '../../con';
import { MAX_DESCRIPTION, MAX_QUIZ, line, multiline, nameKey } from '../../rules';

/**
 * Schnellauswahl beim Tisch eröffnen (je Con, Orga und Admin): eingebaute Spiele an/aus und eigene Titel mit Symbol
 * und Standardwerten (Dauer, Plätze, Beschreibung, spielt der Ersteller mit).
 *  - Kneipenquiz und Blood on the Clocktower haben eigene Regeln (bis 100 Plätze, Gruppen, Mit-Leitung) – sie hängen am Namen.
 *  - Fillergames: kleine Spiele, während man auf andere wartet (1 Std., 6 Plätze).
 *  - Werwölfe von Düsterwald: 1 Std., 18 Plätze, wer eröffnet, leitet das Spiel (kein eigener Platz).
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
export const ICONS = ['🎲', '🃏', '♟️', '🧩', '🎯', '🏰', '🐉', '🚀', '🌍', '🚂', '🍻', '🩸', '🕵️', '🧙', '⚔️', '🎭', '🎨', '🎵', '🌱', '🐺', '👑', '💎', '🔥', '⭐'];
export const BUILTINS = {
  quiz: { title: 'Kneipenquiz', label: 'Quiz', icon: '🍻', hint: 'bis 100 Plätze, Gruppen auslosen, Mit-Leitung' },
  botc: { title: 'Blood on the Clocktower', label: 'BotC', icon: '🩸', hint: '15 Plätze, Mit-Leitung (Erzähler)' },
  filler: { title: 'Fillergames', label: 'Filler', icon: '🃏', hint: '1 Std., 6 Plätze', durationMin: 60, maxPlayers: 6, description: 'Kleine Spiele, während auf andere Mitspieler gewartet wird.', hostPlays: true },
  werwolf: { title: 'Werwölfe von Düsterwald', label: 'Werwölfe', icon: '🐺', hint: '1 Std., 18 Plätze, Ersteller leitet das Spiel', durationMin: 60, maxPlayers: 18, description: 'Dorf gegen Werwölfe, ab 8 Personen plus Spielleitung. Meist mehrere kurze Runden hintereinander.', hostPlays: false },
} as const;
type BuiltinKey = keyof typeof BUILTINS;
export interface QuickPick { id: string; title: string; icon: string; durationMin: number; maxPlayers: number; description: string; hostPlays: boolean }
export interface QuickPicks { builtins: Record<BuiltinKey, boolean>; custom: QuickPick[] }
export const MAX_CUSTOM = 16;

export function quickPicksOf(c: ConRow): QuickPicks {
  const raw = (settingsOf(c) as unknown as { quickPicks?: Partial<QuickPicks> }).quickPicks || {};
  const b = (raw.builtins || {}) as Partial<Record<BuiltinKey, boolean>>;
  return {
    builtins: { quiz: b.quiz !== false, botc: b.botc !== false, filler: b.filler !== false, werwolf: b.werwolf !== false },
    custom: Array.isArray(raw.custom) ? raw.custom.slice(0, MAX_CUSTOM) : [],
  };
}
/** Für die Pinnwand: die Knöpfe in Reihenfolge (eingebaute zuerst). */
/** Ist das Spiel ein eigener Titel aus der Schnellauswahl dieser Con? (Dann bis zu 100 Plätze.) */
export const isCustomPick = (c: ConRow, game: string) => { const k = nameKey(game); return !!k && quickPicksOf(c).custom.some(p => nameKey(p.title) === k); };
export function quickButtons(c: ConRow) {
  // label: kurzer Knopftext (spart Platz); title: Spielname, der eingetragen wird (Sonderregeln hängen am Namen)
  const q = quickPicksOf(c), out: { key: string; title: string; label?: string; icon: string; durationMin?: number; maxPlayers?: number; description?: string; hostPlays?: boolean }[] = [];
  if (q.builtins.quiz) out.push({ key: 'quiz', title: BUILTINS.quiz.title, label: BUILTINS.quiz.label, icon: BUILTINS.quiz.icon });
  if (q.builtins.botc) out.push({ key: 'botc', title: BUILTINS.botc.title, label: BUILTINS.botc.label, icon: BUILTINS.botc.icon });
  // Hat die Con schon einen eigenen Eintrag mit demselben Titel, gilt der (kein doppelter Knopf)
  for (const key of ['filler', 'werwolf'] as const) {
    const f = BUILTINS[key];
    if (q.builtins[key] && !q.custom.some(p => nameKey(p.title) === nameKey(f.title))) out.push({ key, title: f.title, label: f.label, icon: f.icon, durationMin: f.durationMin, maxPlayers: f.maxPlayers, description: f.description, hostPlays: f.hostPlays });
  }
  for (const p of q.custom) out.push({ key: p.id, title: p.title, icon: p.icon, durationMin: p.durationMin, maxPlayers: p.maxPlayers, description: p.description, hostPlays: p.hostPlays });
  return out;
}

function pickIn(v: Record<string, unknown>, i: number): QuickPick {
  const no = ' (' + (i + 1) + '. eigene Schnellauswahl)';
  const title = line(v.title, 60, 'den Titel' + no);
  if (/kneipen\s*-?\s*quiz|pub\s*-?\s*quiz|clocktower/i.test(title)) fail(400, '„' + title + '“ gibt es schon als eingebaute Schnellauswahl – dort einschalten.');
  const icon = String(v.icon ?? '🎲');
  if (!ICONS.includes(icon)) fail(400, 'Bitte ein Symbol aus der Auswahl wählen' + no + '.');
  const durationMin = Number(v.durationMin);
  if (!Number.isInteger(durationMin) || durationMin < 30 || durationMin > 300 || durationMin % 30) fail(400, 'Dauer' + no + ': 30 Minuten bis 5 Stunden in halben Stunden.');
  const maxPlayers = Number(v.maxPlayers);
  if (!Number.isInteger(maxPlayers) || maxPlayers < 1 || maxPlayers > MAX_QUIZ) fail(400, 'Plätze' + no + ': 1 bis ' + MAX_QUIZ + '.');
  const id = /^[a-z0-9-]{6,40}$/.test(String(v.id ?? '')) ? String(v.id) : crypto.randomUUID();
  return { id, title, icon, durationMin, maxPlayers, description: multiline(v.description, MAX_DESCRIPTION), hostPlays: v.hostPlays !== false };
}

/** Orga: Schnellauswahl lesen (mit Symbolen und den eingebauten Spielen zur Erklärung). */
export async function quickPicksGet(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  return json({ ...quickPicksOf(con), stamp: hashStamp(quickPicksOf(con)), icons: ICONS, builtinInfo: BUILTINS, maxCustom: MAX_CUSTOM, maxPlayers: MAX_QUIZ });
}
/** Orga: Schnellauswahl speichern (ganz: eingebaute an/aus und alle eigenen Titel in Reihenfolge). */
export async function quickPicksSave(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), bi = (b.builtins || {}) as Record<string, unknown>;
  if (b.stamp !== undefined && String(b.stamp) !== hashStamp(quickPicksOf(con))) throw new ApiError(409, STALE_LIST, { stale: true });
  const custom = Array.isArray(b.custom) ? b.custom as Record<string, unknown>[] : [];
  if (custom.length > MAX_CUSTOM) fail(400, 'Höchstens ' + MAX_CUSTOM + ' eigene Titel.');
  const picks = custom.map(pickIn), seen = new Set<string>();
  for (const p of picks) { const k = p.title.toLowerCase(); if (seen.has(k)) fail(400, '„' + p.title + '“ steht doppelt in der Liste.'); seen.add(k); }
  const q: QuickPicks = { builtins: { quiz: bi.quiz !== false, botc: bi.botc !== false, filler: bi.filler !== false, werwolf: bi.werwolf !== false }, custom: picks };
  await env.DB.batch([
    env.DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.quickPicks', json(?)) WHERE id = ?").bind(JSON.stringify(q), con.id),
    bump(env, con.id),
  ]);
  return json({ ok: true, ...q, stamp: hashStamp(q) });
}
