import type { Env } from './env';
import { type ConRow, hashStamp, settingsOf } from './con';
import { datePlus, zonedMs, zonedParts } from './tz';
import { ApiError } from './http';

/**
 * Con auf andere Tage legen: Was hängt an den bisherigen Tagen (Tische, Programm, Essen, Anmeldungen), was läge danach außerhalb,
 * und was soll damit geschehen? Gefragt wird in einem Zug, umgesetzt wird erst mit der Antwort (move) beim Speichern.
 *   shift = um denselben Abstand wie der erste Con-Tag mitziehen, outside = nur Unpassendes löschen, all = alles löschen, keep = so lassen
 */
export type MoveHow = 'shift' | 'outside' | 'all' | 'keep';
export type MoveKey = 'tables' | 'programme' | 'food' | 'regs';
/** n: alle, out: läge außerhalb, left: läge auch nach dem Mitziehen außerhalb, must: „so lassen“ geht nicht, how: erlaubte Antworten, names: Beispiele (die außerhalb, sonst alle). */
export interface MoveGroup { key: MoveKey; n: number; out: number; left: number; must: boolean; how: MoveHow[]; names: string[] }
export interface MoveAsk { days: number; stamp: string; groups: MoveGroup[] }
export type MoveChoice = Partial<Record<MoveKey, MoveHow>>;
interface NewDates { firstDay: string; lastDay: string; timeZone: string }

/** Einstellungen, die je Con-Tag einen Eintrag haben. */
const DAY_MAPS = ['essen', 'mealPlan', 'menu', 'mealModes', 'mealNotes'] as const;
const OPEN_REGS = "g.status IN ('pending', 'confirmed', 'waitlist')";
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const filled = (v: unknown) => !!v && JSON.stringify(v) !== '{}' && JSON.stringify(v) !== '[]';

interface Found { tables: { id: string; out: boolean; left: boolean; over: boolean }[]; programme: { id: string; out: boolean; left: boolean }[]; ask: MoveAsk | null; must: { n: number; game: string } }

/** Was hängt an den alten Tagen? ask = null: nichts zu fragen. */
export async function moveCheck(env: Env, con: ConRow, c: NewDates): Promise<Found> {
  const off = daysBetween(con.first_day, c.firstDay), now = Date.now();
  if (c.firstDay === con.first_day && c.lastDay === con.last_day) return { tables: [], programme: [], ask: null, must: { n: 0, game: '' } };
  const inside = (d: string) => d >= c.firstDay && d <= c.lastDay;
  // Bestehende Tische stehen noch in der bisherigen Zeitzone (sie ziehen erst beim Speichern mit um)
  const fromMs = zonedMs(c.firstDay, '00:00', con.time_zone), toMs = zonedMs(c.lastDay, '24:00', con.time_zone);
  const [t, p, f, g] = await env.DB.batch([
    env.DB.prepare("SELECT id, game, day, start_ms, duration_min FROM game_tables WHERE con_id = ? AND status != 'deleted' ORDER BY start_ms").bind(con.id),
    env.DB.prepare('SELECT id, title, day FROM programme WHERE con_id = ? ORDER BY start_ms').bind(con.id),
    env.DB.prepare(`SELECT DISTINCT day FROM (SELECT s.day FROM meal_slots s JOIN meal_polls m ON m.id = s.poll_id WHERE m.con_id = ?1
      UNION ALL SELECT day FROM cook_entries WHERE con_id = ?1 UNION ALL SELECT day FROM cook_recipes WHERE con_id = ?1 AND day != '')`).bind(con.id),
    env.DB.prepare(`SELECT g.id, p.stay, p.days, (SELECT TRIM(first_name || ' ' || last_name) FROM registrants WHERE registration_id = g.id ORDER BY sort LIMIT 1) AS name
      FROM registrations g JOIN registrants p ON p.registration_id = g.id WHERE g.con_id = ? AND ${OPEN_REGS} ORDER BY g.ref_no`).bind(con.id),
  ]);
  const tables = (t.results as { id: string; game: string; day: string; start_ms: number; duration_min: number }[]).map(x => ({ id: x.id, name: x.game,
    out: x.start_ms < fromMs || x.start_ms > toMs || !inside(x.day), left: !inside(datePlus(x.day, off)), over: x.start_ms + x.duration_min * 60e3 <= now }));
  const programme = (p.results as { id: string; title: string; day: string }[]).map(x => ({ id: x.id, name: x.title, out: !inside(x.day), left: !inside(datePlus(x.day, off)) }));
  const s = settingsOf(con) as unknown as Record<string, Record<string, unknown> | null | undefined>;
  const food = [...new Set([...DAY_MAPS.flatMap(k => Object.entries(s[k] || {}).filter(([, v]) => filled(v)).map(([d]) => d)), ...(f.results as { day: string }[]).map(x => x.day)])].sort()
    .map(d => ({ name: d, out: !inside(d), left: !inside(datePlus(d, off)) }));
  // Anmeldungen: eine Nacht zählt mit dem Datum des Abends, der letzte Con-Tag hat keine
  const byReg = new Map<string, { name: string; out: boolean; left: boolean }>();
  for (const r of g.results as { id: string; stay: string; days: string; name: string }[]) {
    const fits = (d: string) => inside(d) && !(r.stay === 'night' && d === c.lastDay), days = JSON.parse(r.days || '[]') as string[], x = byReg.get(r.id) || { name: r.name, out: false, left: false };
    x.out ||= days.some(d => !fits(d)); x.left ||= days.some(d => !fits(datePlus(d, off))); byReg.set(r.id, x);
  }
  const block = tables.filter(x => x.out && !x.over);
  const group = (key: MoveKey, list: { name: string; out: boolean; left: boolean }[], del: MoveHow[], must = false): MoveGroup => {
    const out = list.filter(x => x.out).length;
    return { key, n: list.length, out, left: list.filter(x => x.left).length, must, names: (out ? list.filter(x => x.out) : list).slice(0, key === 'food' ? 14 : 4).map(x => x.name),
      how: [...(off ? ['shift' as const] : []), ...del.filter(h => h === 'all' || (out > 0 && !(out === list.length && del.includes('all')))), ...(must ? [] : ['keep' as const])] };
  };
  const all = [group('tables', tables, ['outside', 'all'], block.length > 0), group('programme', programme, ['outside', 'all']), group('food', food, ['outside']), group('regs', [...byReg.values()], [])];
  // Gleich lange Con an anderen Tagen: auch fragen, wenn alles noch hineinpasst (sonst stünde der Samstagstisch plötzlich am Freitag der Con)
  const moved = off !== 0 && daysBetween(con.first_day, con.last_day) === daysBetween(c.firstDay, c.lastDay);
  const groups = all.filter(x => x.n && (x.out || moved) && x.how.length > 1 || x.must);
  return { tables, programme, must: { n: block.length, game: block[0]?.name || '' },
    ask: groups.length ? { days: off, groups, stamp: hashStamp([c.firstDay, c.lastDay, groups.map(x => [x.key, x.n, x.out, x.left])]) } : null };
}

/** Antwort der Seite prüfen. Hat sich inzwischen etwas geändert (stamp), fragt der Server noch einmal, statt mehr zu löschen als angezeigt. */
export function moveChoice(raw: unknown, ask: MoveAsk): MoveChoice | null {
  const m = raw as { stamp?: unknown; how?: Record<string, unknown> } | undefined;
  if (!m || typeof m !== 'object' || m.stamp !== ask.stamp) return null;
  const out: MoveChoice = {};
  for (const g of ask.groups) {
    const h = String(m.how?.[g.key] ?? '') as MoveHow;
    if (!g.how.includes(h)) throw new ApiError(400, 'Bitte wähle, was mit den Einträgen außerhalb des neuen Zeitraums geschehen soll.');
    out[g.key] = h;
  }
  return out;
}

/** Kurzer Vermerk fürs Protokoll. */
export const moveLog = (ask: MoveAsk, how: MoveChoice) => ask.groups.map(g => {
  const what = { tables: 'Tische', programme: 'Programm', food: 'Essen', regs: 'Anmeldungen' }[g.key];
  return ', ' + what + ': ' + { shift: 'mitverschoben (' + (ask.days > 0 ? '+' : '') + ask.days + ' Tage)', outside: g.out + ' gelöscht', all: g.n + ' gelöscht', keep: 'unverändert' }[how[g.key] || 'keep'];
}).join('');

/** Zeitpunkte je Tabelle: ziehen bei anderer Zeitzone um (14:00 bleibt 14:00) und wandern beim Mitziehen um ganze Tage. */
const TIMES: [table: string, cols: string[], where: string, group: MoveKey][] = [
  ['game_tables', ['start_ms'], 'con_id = ?1', 'tables'], ['runde_gesucht', ['from_ms', 'until_ms'], 'con_id = ?1', 'tables'], ['programme', ['start_ms', 'end_ms'], 'con_id = ?1', 'programme'],
  ['meal_polls', ['open_from_ms', 'edit_until_ms'], 'con_id = ?1', 'food'], ['meal_slots', ['deadline_ms'], 'poll_id IN (SELECT id FROM meal_polls WHERE con_id = ?1)', 'food'],
];
async function timeStmts(env: Env, conId: string, from: string, to: string, days: (g: MoveKey) => number) {
  const out: D1PreparedStatement[] = [];
  for (const [table, cols, where, group] of TIMES) {
    const off = days(group); if (from === to && !off) continue;
    const rows = (await env.DB.prepare(`SELECT ${cols.join(', ')} FROM ${table} WHERE ${where}`).bind(conId).all<Record<string, number | null>>()).results;
    const map: Record<string, number> = {};
    for (const r of rows) for (const k of cols) { const ms = r[k]; if (ms && ms > 0) { const p = zonedParts(ms, from); map[ms] = zonedMs(datePlus(p.date, off), p.clock, to) + ms % 60e3; } }
    if (Object.keys(map).length) out.push(env.DB.prepare(`UPDATE ${table} SET ${cols.map(k => `${k} = COALESCE(json_extract(?2, '$."' || ${k} || '"'), ${k})`).join(', ')} WHERE ${where}`).bind(conId, JSON.stringify(map)));
  }
  return out;
}

/** Alle Änderungen für die gewählte Antwort. Reihenfolge zählt: erst löschen, dann Zeitpunkte, dann Tage. settings wird für den Essensplan mit geändert. */
export async function moveStmts(env: Env, con: ConRow, c: NewDates, found: Found, how: MoveChoice, settings: Record<string, unknown>) {
  const off = found.ask?.days || 0, id = con.id, by = (off < 0 ? '' : '+') + off + ' days', DB = env.DB;
  const pick = (list: { id: string; out: boolean; left: boolean }[], h?: MoveHow) => list.filter(x => h === 'all' || (h === 'outside' && x.out) || (h === 'shift' && x.left)).map(x => x.id);
  const gone = pick(found.tables, how.tables), noShow = pick(found.programme, how.programme), out: D1PreparedStatement[] = [];
  if (gone.length) out.push(DB.prepare("UPDATE game_tables SET status = 'deleted' WHERE con_id = ? AND id IN (SELECT value FROM json_each(?))").bind(id, JSON.stringify(gone)));
  if (noShow.length) out.push(DB.prepare('DELETE FROM programme WHERE con_id = ? AND id IN (SELECT value FROM json_each(?))').bind(id, JSON.stringify(noShow)));
  const POLLS = '(SELECT id FROM meal_polls WHERE con_id = ?1)'; // i18n-ok: SQL
  if (how.food === 'shift' || how.food === 'outside') {
    // Tage, die (auch nach dem Mitziehen) nicht zur Con gehören, fallen weg
    const d = how.food === 'shift' ? `date(day, '${by}')` : 'day';
    out.push(DB.prepare(`DELETE FROM meal_slots WHERE poll_id IN ${POLLS} AND ${d} NOT BETWEEN ?2 AND ?3`).bind(id, c.firstDay, c.lastDay),
      ...['cook_entries', 'cook_recipes'].map(t => DB.prepare(`DELETE FROM ${t} WHERE con_id = ?1 AND day != '' AND ${d} NOT BETWEEN ?2 AND ?3`).bind(id, c.firstDay, c.lastDay)),
      DB.prepare('DELETE FROM meal_polls WHERE con_id = ?1 AND NOT EXISTS (SELECT 1 FROM meal_slots s WHERE s.poll_id = meal_polls.id)').bind(id)); // Abfrage ohne eine einzige Mahlzeit
    for (const k of DAY_MAPS) {
      const m = settings[k]; if (!m || typeof m !== 'object') continue;
      settings[k] = Object.fromEntries(Object.entries(m).map(([day, v]) => [how.food === 'shift' ? datePlus(day, off) : day, v] as const).filter(([day]) => day >= c.firstDay && day <= c.lastDay));
    }
  }
  out.push(...await timeStmts(env, id, con.time_zone, c.timeZone, g => how[g] === 'shift' ? off : 0));
  if (how.tables === 'shift') out.push(DB.prepare(`UPDATE game_tables SET day = date(day, '${by}') WHERE con_id = ?`).bind(id));
  if (how.programme === 'shift') out.push(DB.prepare(`UPDATE programme SET day = date(day, '${by}') WHERE con_id = ?`).bind(id));
  // Je Tag und Mahlzeit gibt es nur einen Eintrag: über einen Zwischenwert, sonst stößt der neue Tag an den noch nicht verschobenen
  if (how.food === 'shift') for (const [t, where] of [['meal_slots', `poll_id IN ${POLLS}`], ['cook_entries', 'con_id = ?1'], ['cook_recipes', "con_id = ?1 AND day != ''"]]) {
    out.push(DB.prepare(`UPDATE ${t} SET day = '~' || date(day, '${by}') WHERE ${where}`).bind(id), DB.prepare(`UPDATE ${t} SET day = substr(day, 2) WHERE ${where} AND day LIKE '~%'`).bind(id));
  }
  if (how.regs === 'shift') out.push(
    // Auch stornierte Anmeldungen ziehen mit, damit sie nach dem Zurückholen passen. Beträge bleiben: Die Zahl der Nächte ändert sich nicht
    DB.prepare(`UPDATE registrants SET days = (SELECT json_group_array(d) FROM (SELECT date(value, '${by}') AS d FROM json_each(registrants.days) ORDER BY value)) WHERE con_id = ? AND days != '[]'`).bind(id),
    DB.prepare('UPDATE registrations SET updated_ms = ? WHERE con_id = ?').bind(Date.now(), id));
  return { stmts: out, gone };
}
