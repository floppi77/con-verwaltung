import type { Env } from '../../env';
import { turboLeft } from '../../turbo';
import { modulesOf } from '../../modulkatalog';
import { nameModeOf } from '../../names';
import { seekersOf } from '../spielpartner/runde';
import { json } from '../../http';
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
  return json(await buildBoard(env, con));
}

/** Pinnwand-Daten (für Abruf und für das Live-Signal, das sie an alle verbundenen Geräte schickt). */
export async function buildBoard(env: Env, con: ConRow) {
  const mods = modulesOf(con), needsOn = settingsOf(con).tableFields.explainer;
  const [tables, seats, hosts, acts, rooms, spots, market] = await env.DB.batch([
    env.DB.prepare("SELECT * FROM game_tables WHERE con_id = ? AND status != 'deleted' ORDER BY start_ms, game").bind(con.id),
    env.DB.prepare(`SELECT s.id, s.table_id, s.person_id, s.kind, s.comment, s.via, s.created_ms, p.name, p.nickname, (p.pin_hash IS NULL AND p.account_id IS NULL) AS manual
                    FROM seats s JOIN game_tables t ON t.id = s.table_id JOIN people p ON p.id = s.person_id
                    WHERE t.con_id = ? AND t.status != 'deleted' ORDER BY s.created_ms, s.id`).bind(con.id),
    env.DB.prepare("SELECT DISTINCT p.id, p.name, p.nickname, (p.pin_hash IS NULL AND p.account_id IS NULL) AS manual FROM people p JOIN game_tables t ON p.id IN (t.host_id, t.explainer_id) WHERE t.con_id = ? AND t.status != 'deleted'").bind(con.id),
    env.DB.prepare(`SELECT table_id, action, person, actor, at_ms FROM (
                      SELECT a.*, ROW_NUMBER() OVER (PARTITION BY table_id ORDER BY id DESC) AS rn FROM activity a
                      WHERE con_id = ? AND table_id IS NOT NULL AND action IN (${SHOWN.map(() => '?').join(',')})) WHERE rn <= 10 ORDER BY table_id, at_ms DESC`)
      .bind(con.id, ...SHOWN),
    // Raumplan: nur Stand und Größe (das Bild selbst kommt einzeln über GET raumplan/<id>?v=<stand>)
    env.DB.prepare(`SELECT r.id, r.name, r.hint, p.rev AS planRev, p.w AS planW, p.h AS planH, (p.sketch IS NOT NULL) AS planSketch FROM rooms r LEFT JOIN room_plans p ON p.con_id = r.con_id AND p.room_id = r.id
      WHERE r.con_id = ? ORDER BY r.sort, r.name`).bind(con.id),
    env.DB.prepare('SELECT id, name, hint, room, x, y FROM table_spots WHERE con_id = ? ORDER BY sort, name').bind(con.id),
    // Stempel für Flohmarkt-Nachrichten: Ändert er sich, fragt die App ihr Postfach ab (sonst nicht).
    env.DB.prepare(`SELECT (SELECT COUNT(*) FROM market_messages mm JOIN market_items mi ON mi.id = mm.item_id WHERE mi.con_id = ?1)
                         + (SELECT COUNT(*) FROM direct_messages WHERE con_id = ?1) AS n,
                       max(coalesce((SELECT MAX(mm.created_ms) FROM market_messages mm JOIN market_items mi ON mi.id = mm.item_id WHERE mi.con_id = ?1), 0),
                           coalesce((SELECT MAX(created_ms) FROM direct_messages WHERE con_id = ?1), 0)) AS last`).bind(con.id),
  ]);
  const ms = (market.results as { n: number; last: number | null }[])[0];
  type Seat = { id: string; table_id: string; person_id: string; kind: string; comment: string; via: string; created_ms: number; name: string; nickname: string; manual: number };
  const byTable = new Map<string, Seat[]>();
  for (const s of seats.results as Seat[]) { if (!byTable.has(s.table_id)) byTable.set(s.table_id, []); byTable.get(s.table_id)!.push(s); }
  const hostOf = new Map((hosts.results as { id: string; name: string; nickname: string; manual: number }[]).map(h => [h.id, h]));
  const actOf = new Map<string, unknown[]>();
  for (const a of acts.results as { table_id: string; action: string; person: string; actor: string; at_ms: number }[]) {
    if (!actOf.has(a.table_id)) actOf.set(a.table_id, []);
    actOf.get(a.table_id)!.push({ action: a.action, person: a.person, actor: a.actor, atMs: a.at_ms });
  }
  const seat = (s: Seat) => ({ id: s.id, personId: s.person_id, name: s.name, nickname: s.nickname, comment: s.comment, manual: !!s.manual, viaHost: s.via === 'host' });
  return {
    turboMs: turboLeft(con.turbo_until) || undefined,
    rev: con.rev, now: Date.now(), con: { ...publicCon(con), boardClosed: await boardClosed(env, con), boardClosedSetting: settingsOf(con).boardClosed ?? null, nameMode: nameModeOf(con), formStamp: conFormStamp(con), mealStamp: mealStamp(con) }, rooms: rooms.results, spots: spots.results, infos: await infosOf(env, con),
    meals: mods.essen ? await pollsOf(env, con, false, false) : [],
    seekers: mods.spielpartner ? await seekersOf(env, con) : [], // Spielpartner: „Ich suche eine Runde“ (mit Anzeigenamen) // aktive Essensabfragen ohne Summen (die sieht nur die Orga)
    marketStamp: mods.flohmarkt ? (ms?.n || 0) + ':' + (ms?.last || 0) : '',
    tables: (tables.results as TableRow[]).map(t => {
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
  };
}
