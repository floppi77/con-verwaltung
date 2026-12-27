import { TAX_SQL } from './geldfluss';
import { rememberSplit } from './euer';
import type { Env } from './env';
import { ApiError, json, readBody } from './http';
import { type ConRow, orgaOf, range } from './con';
import { modulesOf } from './modulkatalog';
import { gameKey } from './rules';
import { zonedParts } from './tz';
import { presentDays } from './module/essen/meals';
import { doneMs } from './purge';
import { logSystem } from './module/protokoll/protokoll';

/**
 * Kennzahlen einer Con – nur Zahlen, keine Personen, Namen oder IDs.
 * Zwei Teile, jeder wird gesichert, solange seine Quelle noch da ist:
 *  - Anmeldung (vor „Anmeldedaten löschen“): Teilnehmende, je Tag, Übernachtung/Tagesgäste, Zimmerauslastung, Anmeldungen je Woche.
 *  - Pinnwand (vor „Pinnwand-Daten löschen“, nur mit Modul Pinnwand und Tischen): Tische, Plätze je Stunde, Räume, Spiele, Wartelisten.
 * Ist ein Teil schon gelöscht, bleibt sein gesicherter Stand. Die Zahlen bleiben, auch wenn die Con gelöscht wird, bis ein Admin sie löscht.
 */
type Num = number | '<3';
/** Kleine Zahlen, die auf einzelne Personen schließen lassen könnten (je Spiel, je Tag, je Woche): 1 und 2 als „<3“ */
const few = (n: number): Num => n > 0 && n < 3 ? '<3' : n;
const parseDays = (s: string) => { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v.map(String) : []; } catch { return []; } };

export async function regsPart(env: Env, con: ConRow) {
  const r = range(con);
  const persons = (await env.DB.prepare(`SELECT p.stay, p.days, p.lodging_id FROM registrants p JOIN registrations g ON g.id = p.registration_id
    WHERE p.con_id = ? AND g.status = 'confirmed'`).bind(con.id).all<{ stay: string; days: string; lodging_id: string | null }>()).results;
  // Anmeldungen je Woche vor Beginn (0 = letzte Woche davor): alles außer „ghost“ (von der Orga angelegt) und schon gelöschten
  const created = (await env.DB.prepare("SELECT created_ms FROM registrations WHERE con_id = ? AND status NOT IN ('ghost', 'purged')").bind(con.id).all<{ created_ms: number }>()).results;
  if (!persons.length && !created.length) return null;
  const perDay: Record<string, Num> = {}, count = new Map<string, number>();
  for (const p of persons) for (const d of presentDays({ stay: p.stay, days: parseDays(p.days) })) count.set(d, (count.get(d) || 0) + 1);
  for (const d of r.days) perDay[d.date] = few(count.get(d.date) || 0);
  const weeks = new Map<number, number>();
  // Woche 0 enthält auch Anmeldungen nach Beginn (z. B. Tagesgäste an der Kasse)
  for (const c of created) { const w = Math.max(0, Math.floor((r.startMs - c.created_ms) / (7 * 864e5))); weeks.set(w, (weeks.get(w) || 0) + 1); }
  const maxW = Math.max(0, ...weeks.keys());
  // Betten wie im Zimmerplan (Belegung je Zimmer höchstens die der Zimmerart)
  const [types, rooms] = await Promise.all([
    env.DB.prepare('SELECT id, beds, max_beds FROM lodging_types WHERE con_id = ?').bind(con.id).all<{ id: string; beds: number; max_beds: number | null }>(),
    env.DB.prepare('SELECT type_id, beds FROM lodgings WHERE con_id = ?').bind(con.id).all<{ type_id: string; beds: number | null }>(),
  ]);
  const byType = new Map(types.results.map(t => [t.id, t]));
  const beds = rooms.results.reduce((a, x) => { const t = byType.get(x.type_id); return a + (t ? Math.min(t.beds, x.beds ?? t.max_beds ?? t.beds) : 0); }, 0);
  const inRoom = persons.filter(p => p.lodging_id).length;
  // Für die Statistiken: Stand je Status, Zahlung und Einladungen (nur Anzahlen)
  const status = Object.fromEntries(['confirmed', 'pending', 'waitlist', 'cancelled'].map(s => [s, { regs: 0, persons: 0 }]));
  for (const x of (await env.DB.prepare(`SELECT g.status, COUNT(DISTINCT g.id) AS regs, COUNT(p.id) AS persons FROM registrations g LEFT JOIN registrants p ON p.registration_id = g.id
    WHERE g.con_id = ? AND g.status NOT IN ('ghost', 'purged') GROUP BY g.status`).bind(con.id).all<{ status: string; regs: number; persons: number }>()).results)
    if (status[x.status]) status[x.status] = { regs: x.regs, persons: x.persons };
  const paid = modulesOf(con).zahlung ? await env.DB.prepare("SELECT COUNT(*) AS due, COUNT(paid_ms) AS paid FROM registrations WHERE con_id = ? AND status = 'confirmed' AND COALESCE(amount_override, amount) > 0")
    .bind(con.id).first<{ due: number; paid: number }>() : null;
  const registered = (cond: string) => `SUM(EXISTS (SELECT 1 FROM registrations r WHERE r.con_id = i.con_id AND (r.email = i.email OR r.invite_id = i.id) AND ${cond}))`;
  const inv = await env.DB.prepare(`SELECT COUNT(*) AS sent, COUNT(i.reminded_ms) AS reminded, ${registered("r.status NOT IN ('cancelled', 'purged')")} AS registered, ${registered("r.status = 'confirmed'")} AS confirmed
    FROM invites i WHERE i.con_id = ? AND i.status IN ('sent', 'link')`).bind(con.id).first<{ sent: number; reminded: number; registered: number; confirmed: number }>();
  return {
    v: 2,
    status, paid, invites: inv?.sent ? inv : null,
    persons: persons.length,
    overnight: persons.filter(p => p.stay === 'night').length,
    dayGuests: persons.filter(p => p.stay !== 'night').length,
    perDay,
    registrations: created.length,
    perWeek: Array.from({ length: maxW + 1 }, (_, w) => few(weeks.get(w) || 0)), // [letzte Woche vor Beginn, die davor, …]
    beds, roomUse: beds ? Math.round(inRoom / beds * 100) : null,
  };
}

export async function boardPart(env: Env, con: ConRow) {
  if (!modulesOf(con).pinnwand) return null;
  const tz = range(con).tz;
  const tables = (await env.DB.prepare("SELECT id, game, room, start_ms, duration_min, max_players, multi_day FROM game_tables WHERE con_id = ? AND status != 'deleted'")
    .bind(con.id).all<{ id: string; game: string; room: string; start_ms: number; duration_min: number; max_players: number; multi_day: number }>()).results;
  if (!tables.length) return null;
  const seats = (await env.DB.prepare(`SELECT s.table_id, s.person_id, s.kind FROM seats s JOIN game_tables t ON t.id = s.table_id WHERE t.con_id = ? AND t.status != 'deleted'`)
    .bind(con.id).all<{ table_id: string; person_id: string; kind: string }>()).results;
  const players = new Map<string, string[]>();
  for (const s of seats) if (s.kind === 'player') (players.get(s.table_id) || players.set(s.table_id, []).get(s.table_id)!).push(s.person_id);
  const n = (id: string) => players.get(id)?.length || 0;

  // Plätze je Stunde („2027-11-26 15“ → belegte Plätze in dieser Stunde), ohne Dauerspiele; Räume in Stunden
  const heat: Record<string, number> = {}, roomMin = new Map<string, number>();
  for (const t of tables) {
    if (t.multi_day) continue;
    if (t.room) roomMin.set(t.room, (roomMin.get(t.room) || 0) + t.duration_min);
    const k = n(t.id); if (!k) continue;
    for (let ms = t.start_ms - t.start_ms % 3600e3; ms < t.start_ms + t.duration_min * 60e3; ms += 3600e3) {
      const p = zonedParts(ms, tz), key = p.date + ' ' + String(p.h).padStart(2, '0');
      heat[key] = (heat[key] || 0) + k;
    }
  }
  // Spiele: Partien, verschiedene Spielende, „Will ich spielen“
  const games = new Map<string, { name: string; tables: number; people: Set<string> }>();
  for (const t of tables) {
    const k = gameKey(t.game), g = games.get(k) || games.set(k, { name: t.game, tables: 0, people: new Set() }).get(k)!;
    g.tables++; for (const p of players.get(t.id) || []) g.people.add(p);
  }
  const interest = new Map((await env.DB.prepare('SELECT title_key, COUNT(*) AS n FROM game_interest WHERE con_id = ? GROUP BY title_key').bind(con.id)
    .all<{ title_key: string; n: number }>()).results.map(x => [x.title_key, x.n]));
  const top = [...games.entries()].sort((a, b) => b[1].tables - a[1].tables || b[1].people.size - a[1].people.size || a[1].name.localeCompare(b[1].name, 'de')).slice(0, 30)
    .map(([k, g]) => ({ game: g.name, tables: g.tables, players: few(g.people.size), want: few(interest.get(k) || 0) }));
  // Wartelisten aus dem Verlauf (nur Anzahlen, keine Namen); „wie lang“ = größte Warteliste an einem Tisch
  const act = (await env.DB.prepare("SELECT action, COUNT(*) AS n FROM activity WHERE con_id = ? AND action IN ('warteliste', 'nachgerueckt') GROUP BY action").bind(con.id)
    .all<{ action: string; n: number }>()).results;
  // Spielzeit: nur Partien mit Mitspielenden, ohne tagübergreifende
  const played = tables.filter(t => !t.multi_day && n(t.id) > 0);
  const longest = [...played].sort((a, b) => b.duration_min - a.duration_min)[0], biggest = [...tables].sort((a, b) => n(b.id) - n(a.id))[0];
  const waits = seats.filter(s => s.kind === 'wait'), perTable = new Map<string, number>();
  for (const s of waits) perTable.set(s.table_id, (perTable.get(s.table_id) || 0) + 1);
  return {
    v: 2,
    offered: tables.reduce((a, t) => a + t.max_players, 0),
    minutes: played.reduce((a, t) => a + t.duration_min, 0),
    personMinutes: played.reduce((a, t) => a + t.duration_min * n(t.id), 0),
    longest: longest ? { game: longest.game, minutes: longest.duration_min } : null,
    biggest: n(biggest.id) ? { game: biggest.game, players: n(biggest.id) } : null,
    gameCount: games.size,
    tables: tables.length,
    withPlayers: tables.filter(t => n(t.id) > 0).length,
    full: tables.filter(t => n(t.id) >= t.max_players).length,
    seats: tables.reduce((a, t) => a + n(t.id), 0),
    people: new Set(seats.filter(s => s.kind === 'player').map(s => s.person_id)).size,
    heat,
    rooms: Object.fromEntries([...roomMin.entries()].sort((a, b) => b[1] - a[1]).map(([room, min]) => [room, Math.round(min / 6) / 10])),
    games: top,
    waitlist: {
      joined: few(act.find(a => a.action === 'warteliste')?.n || 0),
      promoted: few(act.find(a => a.action === 'nachgerueckt')?.n || 0),
      longest: Math.max(0, ...perTable.values()),
    },
  };
}

/** Sichern, was noch da ist: jeder Teil nur, solange seine Daten nicht gelöscht sind (sonst bleibt der alte Stand). */
export async function captureStats(env: Env, con: ConRow, only?: 'regs' | 'board', demo = false) {
  const endMs = range(con).endMs, now = Date.now();
  if (now < endMs && !demo) return false; // vor dem Ende (Test- oder importierte Daten) nichts sichern – außer in der Demo (Stand jetzt)
  const regsOk = only !== 'board' && modulesOf(con).anmeldung && (demo || (await doneMs(env, con, 'regs')) < endMs);
  const boardOk = only !== 'regs' && (demo || (await doneMs(env, con, 'board')) < endMs);
  const regs = regsOk ? await regsPart(env, con) : null, board = boardOk ? await boardPart(env, con) : null;
  if (!regs && !board) return false;
  await env.DB.prepare(`INSERT INTO con_kennzahlen (con_id, con_name, slug, first_day, last_day, time_zone, regs, regs_ms, board, board_ms, updated_ms)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
    ON CONFLICT(con_id) DO UPDATE SET con_name = excluded.con_name, slug = excluded.slug, first_day = excluded.first_day, last_day = excluded.last_day, time_zone = excluded.time_zone,
      regs = COALESCE(excluded.regs, regs), regs_ms = COALESCE(excluded.regs_ms, regs_ms), board = COALESCE(excluded.board, board), board_ms = COALESCE(excluded.board_ms, board_ms),
      updated_ms = excluded.updated_ms`)
    .bind(con.id, con.name, con.slug, con.first_day, con.last_day, con.time_zone, regs ? JSON.stringify(regs) : null, regs ? now : null,
      board ? JSON.stringify(board) : null, board ? now : null, now).run();
  return true;
}

/** Steuersätze der Con festhalten: Zahlungsunterlagen überdauern die Con, die Einnahmenüberschussrechnung (euer.ts) braucht dann noch den Satz. */
const rememberTax = (env: Env, con: ConRow) => env.DB.prepare(`INSERT INTO con_kennzahlen (con_id, con_name, slug, first_day, last_day, time_zone, updated_ms, tax)
    SELECT id, name, slug, first_day, last_day, time_zone, ?2, ${TAX_SQL} FROM cons WHERE id = ?1 AND EXISTS (SELECT 1 FROM registrations WHERE con_id = ?1 AND paid_ms IS NOT NULL UNION SELECT 1 FROM payment_records WHERE con_id = ?1)
    ON CONFLICT(con_id) DO UPDATE SET tax = excluded.tax`).bind(con.id, Date.now()).run();

/** Vor dem Löschen: sichern, was geht – scheitert das (z. B. Tabelle fehlt, weil die Migration noch nicht lief), wird trotzdem gelöscht.
 *  Die Kennzahlen sind freiwillig, das Löschen verspricht der Datenschutztext. */
export async function captureSafe(env: Env, con: ConRow, only?: 'regs' | 'board') {
  try { await captureStats(env, con, only); }
  catch (e) {
    console.error('Kennzahlen', con.slug, e);
    try { await logSystem(env, 'Daten nach der Con', 'Kennzahlen konnten nicht gesichert werden', String((e as Error)?.message || e).slice(0, 200), { id: con.id, name: con.name }); } catch { /* Protokoll ist zweitrangig */ }
  }
}
/** Vor dem Löschen einer ganzen Con: Steuersatz festhalten (immer) und Kennzahlen sichern, was noch da ist (nur nach dem Ende). */
export async function captureBeforeDelete(env: Env, conId: string) {
  const con = await env.DB.prepare('SELECT * FROM cons WHERE id = ?').bind(conId).first<ConRow>().catch(() => null);
  if (!con) return;
  await rememberSplit(env, con);
  await rememberTax(env, con).catch(e => console.error('Steuersatz', con.slug, e)); // sonst steht der Satz in der EÜR als „ungeklärt“
  await captureSafe(env, con);
}

interface StatRow { con_id: string; con_name: string; slug: string; first_day: string; last_day: string; regs: string | null; regs_ms: number | null; board: string | null; board_ms: number | null; updated_ms: number }
const rowOut = (r: StatRow) => ({ conId: r.con_id, conName: r.con_name, slug: r.slug, firstDay: r.first_day, lastDay: r.last_day,
  regs: r.regs ? JSON.parse(r.regs) : null, regsMs: r.regs_ms, board: r.board ? JSON.parse(r.board) : null, boardMs: r.board_ms, updatedMs: r.updated_ms });

/** Admin (Daten nach der Con): gesicherte Kennzahlen dieser Con ansehen (GET) oder jetzt sichern (POST). */
export async function conStats(req: Request, env: Env, con: ConRow) {
  if (!(await orgaOf(req, env, con)).admin) throw new ApiError(403, 'Nur für Admins.');
  if (req.method === 'POST') {
    if (Date.now() < range(con).endMs) throw new ApiError(409, 'Kennzahlen gibt es erst nach dem Ende der Con.');
    if (!(await captureStats(env, con))) throw new ApiError(409, 'Es gibt nichts mehr zu sichern – Anmelde- und Pinnwand-Daten sind schon gelöscht oder leer.');
  }
  const r = await env.DB.prepare('SELECT * FROM con_kennzahlen WHERE con_id = ? AND (regs IS NOT NULL OR board IS NOT NULL)').bind(con.id).first<StatRow>();
  return json({ stats: r ? rowOut(r) : null });
}
/** Admin (Startseite › Einstellungen): alle gesicherten Kennzahlen, auch von gelöschten Cons. */
export async function listStats(env: Env) {
  const { results } = await env.DB.prepare('SELECT * FROM con_kennzahlen WHERE regs IS NOT NULL OR board IS NOT NULL ORDER BY first_day DESC').all<StatRow>();
  const live = new Set((await env.DB.prepare('SELECT id FROM cons').all<{ id: string }>()).results.map(x => x.id));
  return json({ stats: results.map(r => ({ ...rowOut(r), deleted: !live.has(r.con_id) })) });
}
export async function deleteStats(req: Request, env: Env) {
  const id = String((await readBody(req)).conId ?? '');
  if (!id) throw new ApiError(400, 'Welche Kennzahlen?');
  // Der Steuersatz bleibt, solange es Zahlungen gibt: Den braucht die Einnahmenüberschussrechnung
  await env.DB.batch([env.DB.prepare('UPDATE con_kennzahlen SET regs = NULL, regs_ms = NULL, board = NULL, board_ms = NULL WHERE con_id = ?').bind(id), env.DB.prepare('DELETE FROM con_kennzahlen WHERE con_id = ? AND tax IS NULL').bind(id)]);
  return listStats(env);
}
