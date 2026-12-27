import type { Env } from '../../env';
import { turboLeft } from '../../turbo';
import { modulesOf } from '../../modulkatalog';
import { nameModeOf } from '../../names';
import { seekersOf } from '../spielpartner/runde';
import { json, jsonText } from '../../http';
import { type ConRow, conFormStamp, mealStamp, orgaOf, range, boardClosed, settingsOf } from '../../con';
import { ApiError } from '../../http';
import { zonedParts } from '../../tz';
import type { TableRow } from './tables';
import { infosOf } from './extras';
import { pollsOf } from '../essen/meals';
import { quickButtons } from './quickpicks';

/** Aktivitäten, die auf den Karten erscheinen (das volle Protokoll bleibt in der Datenbank). */
const SHOWN = ['beigetreten', 'abgemeldet', 'hinzugefuegt', 'entfernt', 'nachgerueckt', 'warteliste', 'warteliste-entfernt', 'uebernommen', 'eroeffnet', 'bearbeitet', 'geschlossen', 'wieder-geoeffnet', 'erklaert', 'erklaert-nicht'];

export function publicCon(c: ConRow) {
  const r = range(c);
  return {
    slug: c.slug, name: c.name, subtitle: c.subtitle, firstDay: c.first_day, lastDay: c.last_day, startTime: c.start_time, endTime: c.end_time,
    timeZone: c.time_zone, status: c.status, days: r.days, startMs: r.startMs, endMs: r.endMs, overMs: r.overMs, fromMs: r.fromMs, toMs: r.toMs,
    tablesFromMs: r.tablesFromMs, signupOnlyDuring: r.settings.signupOnlyDuring, tablesFrom: r.settings.tablesFrom,
    modules: modulesOf(c), // wirksame Module: blendet Reiter und Knöpfe aus
    logoUrl: r.settings.logoUrl, faviconUrl: r.settings.faviconUrl, theme: r.settings.theme, tableFields: r.settings.tableFields, place: r.settings.place,
    quickPicks: modulesOf(c).schnellauswahl ? quickButtons(c) : [],
  };
}

/**
 * Pinnwand einer Con. Mit ?rev=N und unverändertem Stand nur {unchanged} (liest eine Zeile).
 * Unpersönlich: „Das bin ich“ ermittelt die App über die Personen-IDs ihrer Anmeldungen.
 */
export async function board(req: Request, env: Env, con: ConRow, url: URL) {
  if (con.status === 'draft' && !(await orgaOf(req, env, con)).orga) throw new ApiError(404, 'Diese Con gibt es nicht.');
  const known = url.searchParams.get('rev');
  if (known !== null && Number(known) === con.rev) return json({ unchanged: true, rev: con.rev, turboMs: turboLeft(con.turbo_until) || undefined });
  return jsonText(await boardText(env, con, await partOf(env, con)));
}

/**
 * Der große Teil der Pinnwand hängt nur vom Stand (rev) ab: Tische, Räume, Infos, Essensabfragen. Er wird je Stand einmal
 * zusammengestellt und danach aus dem Arbeitsspeicher beantwortet. Bedingung dafür: Wer etwas ändert, das hier vorkommt, zählt den
 * Stand hoch (bump) – in derselben oder einer späteren Anweisung, nie davor. Alles, was von der Uhrzeit oder von anderen Tabellen
 * abhängt (boardText), entsteht bei jeder Anfrage neu.
 * Nur Arbeitsspeicher, nie abgelegt: So bleibt nach dem Löschen einer Person oder Con nirgends eine Kopie mit Namen liegen.
 */
export type BoardPart = { con: string; rev: number; atMs: number; text: string; seekers: Awaited<ReturnType<typeof seekersOf>> };
export const PART_MAX_MS = 10 * 60e3; // Sicherheitsnetz: spätestens dann neu, auch bei gleichem Stand
/** Gilt der gemerkte Teil für diesen Stand noch? Der Stand wird nie kleiner (auch nicht beim Zurückspielen einer Sicherung). */
export const partFits = (p: BoardPart | null | undefined, conId: string, rev: number, now = Date.now()): p is BoardPart =>
  !!p && p.con === conId && p.rev >= rev && now >= p.atMs && now - p.atMs < PART_MAX_MS;
const parts = new Map<string, BoardPart>(); // je Con der neueste, für einige Cons
const MAX_CONS = 4;
async function partOf(env: Env, con: ConRow): Promise<BoardPart> {
  const hit = parts.get(con.id);
  if (partFits(hit, con.id, con.rev)) return hit;
  let part: BoardPart;
  // Das Live-Objekt der Con hat den neuesten Stand meist schon (es verteilt ihn an alle) und stellt ihn bei Andrang nur einmal zusammen
  try { part = await (env.HUB.get(env.HUB.idFromName(con.id)) as unknown as { boardPart(c: string, rev: number): Promise<BoardPart> }).boardPart(con.id, con.rev); }
  catch (e) { console.error('Pinnwand aus dem Live-Objekt', e); part = await buildPart(env, con); } // z. B. Grenze erreicht: dann selbst
  parts.delete(con.id); parts.set(con.id, part);
  if (parts.size > MAX_CONS) parts.delete(parts.keys().next().value!);
  return part;
}

/** Fertige Pinnwand als JSON-Text: der gemerkte Teil und dazu, was jetzt gilt. rev: Beide Teile sind mindestens auf diesem Stand. */
export async function boardText(env: Env, con: ConRow, part: BoardPart): Promise<string> {
  const now = Date.now();
  const fresh = {
    turboMs: turboLeft(con.turbo_until) || undefined,
    rev: Math.min(con.rev, part.rev), now, con: { ...publicCon(con), boardClosed: await boardClosed(env, con), boardClosedSetting: settingsOf(con).boardClosed ?? null, nameMode: nameModeOf(con), formStamp: conFormStamp(con), mealStamp: mealStamp(con) },
    seekers: part.seekers.filter(s => s.untilMs > now), // Spielpartner: „Ich suche eine Runde“ (mit Anzeigenamen)
  };
  return JSON.stringify(fresh).slice(0, -1) + ',' + part.text.slice(1);
}

/** Den Teil zusammenstellen, der nur vom Stand abhängt. con muss vorher gelesen sein: So ist der Inhalt nie älter als sein Stand. */
export async function buildPart(env: Env, con: ConRow): Promise<BoardPart> {
  const mods = modulesOf(con), needsOn = settingsOf(con).tableFields.explainer, atMs = Date.now();
  // Sortiert und zugeordnet wird hier, nicht in der Datenbank: Dort zählt jede sortierte oder verknüpfte Zeile noch einmal als gelesen (Tagesgrenze)
  const [tables, seats, people, acts, rooms, spots] = await env.DB.batch([
    env.DB.prepare("SELECT * FROM game_tables WHERE con_id = ? AND status != 'deleted'").bind(con.id),
    env.DB.prepare(`SELECT s.id, s.table_id, s.person_id, s.kind, s.comment, s.via, s.created_ms FROM game_tables t JOIN seats s ON s.table_id = t.id
                    WHERE t.con_id = ? AND t.status != 'deleted'`).bind(con.id),
    env.DB.prepare('SELECT id, name, nickname, (pin_hash IS NULL AND account_id IS NULL) AS manual FROM people WHERE con_id = ?').bind(con.id),
    env.DB.prepare(`SELECT table_id, action, person, actor, at_ms FROM activity WHERE con_id = ? AND table_id IS NOT NULL AND action IN (${SHOWN.map(() => '?').join(',')}) ORDER BY id DESC`)
      .bind(con.id, ...SHOWN),
    // Raumplan: nur Stand und Größe (das Bild selbst kommt einzeln über GET raumplan/<id>?v=<stand>)
    env.DB.prepare(`SELECT r.id, r.name, r.hint, p.rev AS planRev, p.w AS planW, p.h AS planH, (p.sketch IS NOT NULL) AS planSketch FROM rooms r LEFT JOIN room_plans p ON p.con_id = r.con_id AND p.room_id = r.id
      WHERE r.con_id = ? ORDER BY r.sort, r.name`).bind(con.id),
    env.DB.prepare('SELECT id, name, hint, room, x, y FROM table_spots WHERE con_id = ? ORDER BY sort, name').bind(con.id),
  ]);
  type Person = { id: string; name: string; nickname: string; manual: number };
  type SeatRow = { id: string; table_id: string; person_id: string; kind: string; comment: string; via: string; created_ms: number };
  type Seat = SeatRow & Person;
  const hostOf = new Map((people.results as Person[]).map(p => [p.id, p]));
  const cmp = (a: string | number, b: string | number) => a < b ? -1 : a > b ? 1 : 0;
  const byTable = new Map<string, Seat[]>();
  for (const s of (seats.results as SeatRow[]).sort((a, b) => cmp(a.created_ms, b.created_ms) || cmp(a.id, b.id))) {
    const p = hostOf.get(s.person_id); if (!p) continue;
    if (!byTable.has(s.table_id)) byTable.set(s.table_id, []);
    byTable.get(s.table_id)!.push({ ...p, ...s });
  }
  const actOf = new Map<string, { action: string; person: string; actor: string; atMs: number }[]>(); // je Tisch die letzten zehn, neueste zuerst
  for (const a of acts.results as { table_id: string; action: string; person: string; actor: string; at_ms: number }[]) {
    const l = actOf.get(a.table_id) || []; if (!l.length) actOf.set(a.table_id, l);
    if (l.length < 10) l.push({ action: a.action, person: a.person, actor: a.actor, atMs: a.at_ms });
  }
  for (const l of actOf.values()) l.sort((a, b) => b.atMs - a.atMs);
  const seat = (s: Seat) => ({ id: s.id, personId: s.person_id, name: s.name, nickname: s.nickname, comment: s.comment, manual: !!s.manual, viaHost: s.via === 'host' });
  const text = JSON.stringify({
    rooms: rooms.results, spots: spots.results, infos: await infosOf(env, con),
    meals: mods.essen ? await pollsOf(env, con, false, false) : [], // aktive Essensabfragen ohne Summen (die sieht nur die Orga)
    tables: (tables.results as TableRow[]).sort((a, b) => cmp(a.start_ms, b.start_ms) || cmp(a.game, b.game)).map(t => {
      const all = byTable.get(t.id) || [], h = hostOf.get(t.host_id), x = t.explainer_id ? hostOf.get(t.explainer_id) : undefined;
      let groups: string[][] | null = null, groupsCurrent = true;
      if (t.groups_json) {
        try {
          const g = JSON.parse(t.groups_json) as { groups: string[][]; sig: string };
          groups = g.groups; // Personen-IDs; die App setzt Namen ein
          groupsCurrent = g.sig === all.filter(s => s.kind === 'player').map(s => s.person_id).sort().join(',');
        } catch { /* kaputt = keine Gruppen */ }
      }
      return {
        id: t.id, day: t.day, clock: t.clock, startMs: t.start_ms, durationMin: t.duration_min, endMs: t.start_ms + t.duration_min * 60e3,
        ...(t.multi_day ? { multiDay: true, untilDay: zonedParts(t.start_ms + t.duration_min * 60e3, con.time_zone).date, untilClock: zonedParts(t.start_ms + t.duration_min * 60e3, con.time_zone).clock } : {}),
        game: t.game, room: t.room, spot: t.spot || '', extra: t.extra, extra2: t.extra2 || '', extra3: t.extra3 || '', level: t.level || '', explains: !!t.explains, wantsExplainer: !!t.explain_need, needsExplainer: needsOn && !!t.explain_need && !x, explainer: x ? { id: x.id, name: x.name, nickname: x.nickname } : null, maxPlayers: t.max_players, status: t.status, description: t.description, coLead: t.co_lead,
        host: h ? { id: h.id, name: h.name, nickname: h.nickname, manual: !!h.manual } : null,
        players: all.filter(s => s.kind === 'player').map(seat), waitlist: all.filter(s => s.kind === 'wait').map(seat),
        groups, groupsCurrent, activity: actOf.get(t.id) || [],
      };
    }),
  });
  return { con: con.id, rev: con.rev, atMs, text, seekers: mods.spielpartner ? await seekersOf(env, con) : [] };
}
