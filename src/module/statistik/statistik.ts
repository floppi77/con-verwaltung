import type { Env } from '../../env';
import { modulesOf } from '../../modulkatalog';
import { ApiError, json, readBody } from '../../http';
import { sha256Hex } from '../../crypto';
import { type ConRow, type PersonRow, bump, logStmt, personOf, range, requireOrga, settingsOf } from '../../con';
import { gameKey, line, multiline, nameKey, personName, nickname as nickInput } from '../../rules';
import { findPerson } from '../pinnwand/people';
import { findByFull, freeDisplayName, fullNameIn, nameModeOf } from '../../names';
import { logPromoted, waitIds, type TableRow } from '../pinnwand/tables';
import { cookInput, cookSettings, publicCooking } from '../selbstversorger/cooking';

const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };


/** Modul „Statistik“. */
/** Alle Partien der Con kompakt; die App rechnet daraus Ranglisten. Personen über ihre ID (je Con eindeutig), Spiele über den Namen. */
export async function stats(_req: Request, env: Env, con: ConRow) {
  const r = range(con);
  const [tables, seats] = await env.DB.batch([
    env.DB.prepare("SELECT t.id, t.day, t.clock, t.start_ms, t.room, t.game, t.host_id, p.name AS host_name FROM game_tables t JOIN people p ON p.id = t.host_id WHERE t.con_id = ? AND t.status != 'deleted' AND t.start_ms >= ? AND t.start_ms <= ? ORDER BY t.start_ms").bind(con.id, r.fromMs, r.toMs),
    env.DB.prepare("SELECT s.table_id, s.person_id, p.name FROM seats s JOIN game_tables t ON t.id = s.table_id JOIN people p ON p.id = s.person_id WHERE t.con_id = ? AND t.status != 'deleted' AND s.kind = 'player'").bind(con.id),
  ]);
  const games: { name: string }[] = [], gi = new Map<string, number>(), people: { id: string; name: string }[] = [], pi = new Map<string, number>();
  const game = (n: string) => { const k = gameKey(n); if (!gi.has(k)) { gi.set(k, games.length); games.push({ name: n }); } return gi.get(k)!; };
  const person = (id: string, name: string) => { if (!pi.has(id)) { pi.set(id, people.length); people.push({ id, name }); } return pi.get(id)!; };
  const byTable = new Map<string, number[]>();
  for (const s of seats.results as { table_id: string; person_id: string; name: string }[]) {
    if (!byTable.has(s.table_id)) byTable.set(s.table_id, []);
    byTable.get(s.table_id)!.push(person(s.person_id, s.name));
  }
  const matches = (tables.results as { id: string; day: string; clock: string; start_ms: number; room: string; game: string; host_id: string; host_name: string }[]).map(t => {
    const p = byTable.get(t.id) || [];
    return { tag: t.day, uhrzeit: t.clock, startMs: t.start_ms, raum: t.room, g: game(t.game), host: person(t.host_id, t.host_name), p, n: p.length };
  });
  return json({ fromMs: r.fromMs, toMs: r.toMs, now: Date.now(), games, people, matches });
}

/* ================= Kalenderdatei ================= */
