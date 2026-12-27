import type { Env } from './env';
import { type ConRow, asArchived, range, settingsOf } from './con';
import { modulesOf } from './modulkatalog';
import { gameKey } from './rules';
import { presentDays } from './module/essen/meals';
import { datePlus, zonedParts } from './tz';
import { usageZone } from './zaehler';

/**
 * Statistiken (Admins): nur Zahlen, Spiel- und Con-Namen – nie Personen. Live, solange die Daten da sind, sonst aus den gesicherten
 * Kennzahlen (kennzahlen.ts); nie beides. Jede Tabelle wird höchstens einmal gelesen, in einem einzigen batch().
 */
const DAY = 864e5;
const num = (v: unknown) => typeof v === 'number' ? v : 0; // „<3“ zählt in Summen nicht mit
const median = (v: number[], digits = 0) => {
  if (!v.length) return null;
  v.sort((a, b) => a - b);
  const m = v.length >> 1, x = v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2, f = 10 ** digits;
  return Math.round(x * f) / f;
};
const parse = (s: string | null | undefined): any => { try { return s ? JSON.parse(s) : null; } catch { return null; } };

interface Saved { con_id: string; con_name: string; slug: string; first_day: string; last_day: string; regs: string | null; board: string | null }
interface Reg { id: string; con_id: string; status: string; email: string; invite_id: string | null; created_ms: number; status_ms: number; paid_ms: number | null; due: number }
interface Group { con_id: string; status: string; stay: string; days: string; n: number; lodged: number; back: number; earliest: string | null }
interface Table { con_id: string; day: string; game: string; start_ms: number; duration_min: number; max_players: number; multi_day: number; players: number; who: string | null }
type Count = { con_id: string; n: number };

const QUERIES = {
  cons: 'SELECT * FROM cons',
  saved: 'SELECT con_id, con_name, slug, first_day, last_day, regs, board FROM con_kennzahlen WHERE regs IS NOT NULL OR board IS NOT NULL',
  purged: "SELECT con_id FROM reg_settings WHERE json_extract(data, '$.purgedMs') > 0",
  regs: "SELECT id, con_id, status, email, invite_id, created_ms, status_ms, paid_ms, COALESCE(amount_override, amount) > 0 AS due FROM registrations WHERE status != 'purged'",
  // Personen je Con, Status und Aufenthalt; back: Konto war schon bei einer früheren Con dabei
  persons: `WITH x AS MATERIALIZED (SELECT p.con_id, c.first_day, g.status, p.stay, p.days, p.lodging_id, p.account_id FROM registrants p
      JOIN registrations g ON g.id = p.registration_id JOIN cons c ON c.id = p.con_id WHERE g.status NOT IN ('ghost', 'purged')),
    acc AS MATERIALIZED (SELECT account_id, MIN(first_day) AS first FROM (SELECT account_id, first_day FROM x WHERE status = 'confirmed'
      UNION ALL SELECT p.account_id, c.first_day FROM people p JOIN cons c ON c.id = p.con_id) WHERE account_id IS NOT NULL GROUP BY account_id)
    SELECT x.con_id, x.status, x.stay, x.days, COUNT(*) AS n, COUNT(x.lodging_id) AS lodged, COUNT(CASE WHEN acc.first < x.first_day THEN 1 END) AS back,
      (SELECT MIN(first) FROM acc) AS earliest FROM x LEFT JOIN acc ON acc.account_id = x.account_id GROUP BY x.con_id, x.status, x.stay, x.days`,
  beds: 'SELECT l.con_id, SUM(MIN(t.beds, COALESCE(l.beds, t.max_beds, t.beds))) AS n FROM lodgings l JOIN lodging_types t ON t.id = l.type_id GROUP BY l.con_id',
  invites: "SELECT id, con_id, email, reminded_ms IS NOT NULL AS reminded FROM invites WHERE status IN ('sent', 'link')",
  tables: `SELECT t.con_id, t.day, t.game, t.start_ms, t.duration_min, t.max_players, t.multi_day, COUNT(CASE WHEN s.kind = 'player' THEN 1 END) AS players,
      group_concat(CASE WHEN s.kind = 'player' THEN s.person_id END) AS who FROM game_tables t LEFT JOIN seats s ON s.table_id = t.id WHERE t.status != 'deleted' GROUP BY t.id`,
  activity: `SELECT con_id, COUNT(*) AS n, COUNT(CASE WHEN action = 'warteliste' THEN 1 END) AS joined, COUNT(CASE WHEN action = 'nachgerueckt' THEN 1 END) AS promoted FROM activity GROUP BY con_id`,
  chat: 'SELECT t.con_id, COUNT(*) AS n FROM table_messages m JOIN game_tables t ON t.id = m.table_id GROUP BY t.con_id',
  direct: 'SELECT con_id, COUNT(*) AS n FROM direct_messages GROUP BY con_id',
  market: "SELECT con_id, COUNT(*) AS n, COUNT(CASE WHEN status = 'sold' THEN 1 END) AS sold FROM market_items GROUP BY con_id",
  brought: 'SELECT con_id, COUNT(*) AS n FROM brought_games GROUP BY con_id',
  wishes: 'SELECT con_id, COUNT(*) AS n FROM game_wishes GROUP BY con_id',
};
type Rows = { cons: ConRow[]; saved: Saved[]; purged: { con_id: string }[]; regs: Reg[]; persons: Group[]; beds: Count[];
  invites: { id: string; con_id: string; email: string; reminded: number }[]; tables: Table[]; activity: (Count & { joined: number; promoted: number })[];
  chat: Count[]; direct: Count[]; market: (Count & { sold: number })[]; brought: Count[]; wishes: Count[] };

const by = <T extends { con_id: string }>(list: T[]) => {
  const m = new Map<string, T[]>();
  for (const x of list) (m.get(x.con_id) || m.set(x.con_id, []).get(x.con_id)!).push(x);
  return m;
};

export async function statistik(env: Env, param: string | null, now = Date.now()) {
  const names = Object.keys(QUERIES) as (keyof typeof QUERIES)[];
  const result = await env.DB.batch(names.map(k => env.DB.prepare(QUERIES[k])));
  const q = Object.fromEntries(names.map((k, i) => [k, result[i].results])) as unknown as Rows;
  const saved = new Map(q.saved.map(s => [s.con_id, { ...s, r: parse(s.regs), b: parse(s.board) }]));
  const live = new Map(q.cons.map(c => [c.id, asArchived(env, c)]));
  const regsBy = by(q.regs), personsBy = by(q.persons), invitesBy = by(q.invites), tablesBy = by(q.tables);
  const purged = new Set(q.purged.map(x => x.con_id));

  // Herkunft je Con und Teil: live, gesichert, verloren oder nichts davon
  const info = [...new Set([...live.keys(), ...saved.keys()])].map(id => {
    const c = live.get(id), s = saved.get(id), mod = c ? modulesOf(c) : null, r = c ? range(c) : null;
    const liveRegs = !!mod?.anmeldung && (regsBy.get(id) || []).some(x => x.status !== 'ghost');
    const liveBoard = !!mod?.pinnwand && !!tablesBy.get(id);
    const regs = liveRegs ? 'live' : s?.r ? 'saved' : c && purged.has(id) ? 'lost' : null;
    const board = liveBoard ? 'live' : s?.b ? 'saved' : c && (settingsOf(c) as unknown as { boardPurgedMs?: number }).boardPurgedMs ? 'lost' : null;
    const confirmed = (personsBy.get(id) || []).reduce((a, g) => a + (g.status === 'confirmed' ? g.n : 0), 0);
    return {
      id, c, s, r, mod, regs, board,
      out: {
        id, name: c?.name ?? s!.con_name, slug: c?.slug ?? s!.slug, firstDay: c?.first_day ?? s!.first_day, lastDay: c?.last_day ?? s!.last_day,
        state: c ? c.status : 'deleted', running: !!r && now >= r.startMs && now < r.endMs, future: !!r && now < r.startMs,
        persons: regs === 'saved' ? num(s!.r.persons) : regs === 'lost' || !mod?.anmeldung ? null : confirmed,
        tables: c && !mod!.pinnwand ? null : board === 'saved' ? num(s!.b.tables) : board === 'lost' ? null : (tablesBy.get(id)?.length || 0),
      },
    };
  }).sort((a, b) => b.out.firstDay.localeCompare(a.out.firstDay) || a.out.name.localeCompare(b.out.name, 'de'));

  const wanted = new Set((param && param !== 'all' ? param.split(',') : []));
  let sel = info.filter(x => wanted.has(x.id));
  const all = !sel.length;
  if (all) sel = info;
  const one = sel.length === 1 ? sel[0] : null;

  /* ---------- Anmeldung ---------- */
  const status = { confirmed: { regs: 0, persons: 0 }, pending: { regs: 0, persons: 0 }, waitlist: { regs: 0, persons: 0 }, cancelled: { regs: 0, persons: 0 } };
  const R = { registrations: 0, persons: 0, status, overnight: 0, dayGuests: 0, beds: 0, bedsUsed: 0, liveCons: 0, savedCons: 0, lostCons: 0 };
  const paid = { due: 0, paid: 0 }, inv = { sent: 0, reminded: 0, registered: 0, confirmed: 0 };
  let hasPaid = false, returning = 0, mayReturn = false;
  const weeks: number[] = [], hours = Array<number>(24).fill(0), weekdays = Array<number>(7).fill(0), lead: number[] = [], answer: number[] = [], pay: number[] = [];
  const perDay = new Map<string, number>();
  const beds = new Map(q.beds.map(x => [x.con_id, x.n]));
  const earliest = q.persons[0]?.earliest ?? null;
  // Ortszeit als Date, dessen UTC-Felder die Uhr der Con zeigen. Die Zeitverschiebung wird je Tag nur einmal bestimmt (Rechenzeit!), an Tagen mit Zeitumstellung genau
  const offsets = new Map<string, number>();
  const offsetAt = (ms: number, tz: string) => { const p = zonedParts(ms, tz); return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) - Math.floor(ms / 6e4) * 6e4; };
  const dayOffset = (day: number, tz: string) => { const key = tz + day; let o = offsets.get(key); if (o === undefined) offsets.set(key, o = offsetAt(day * DAY, tz)); return o; };
  const clock = (ms: number, tz: string) => {
    const day = Math.floor(ms / DAY), o = dayOffset(day, tz);
    return new Date(ms + (o === dayOffset(day + 1, tz) ? o : offsetAt(ms, tz)));
  };
  for (const x of sel) {
    const regs = regsBy.get(x.id) || [];
    // Einladungen stehen nur in der Tabelle, solange sie nicht gelöscht sind
    const invites = x.mod?.anmeldung ? invitesBy.get(x.id) : undefined;
    if (invites) {
      const mails = new Set<string>(), ids = new Set<string>(), okMails = new Set<string>(), okIds = new Set<string>();
      for (const g of regs) {
        if (g.status === 'cancelled') continue;
        mails.add(g.email); if (g.invite_id) ids.add(g.invite_id);
        if (g.status === 'confirmed') { okMails.add(g.email); if (g.invite_id) okIds.add(g.invite_id); }
      }
      for (const i of invites) {
        inv.sent++; inv.reminded += i.reminded;
        if (mails.has(i.email) || ids.has(i.id)) inv.registered++;
        if (okMails.has(i.email) || okIds.has(i.id)) inv.confirmed++;
      }
    }
    if (x.regs === 'lost') R.lostCons++;
    if (x.regs === 'saved') {
      const s = x.s!.r;
      R.savedCons++;
      R.registrations += num(s.registrations); R.overnight += num(s.overnight); R.dayGuests += num(s.dayGuests);
      R.beds += num(s.beds); R.bedsUsed += Math.round(num(s.roomUse) * num(s.beds) / 100);
      if (s.status) for (const k of Object.keys(status) as (keyof typeof status)[]) { status[k].regs += num(s.status[k]?.regs); status[k].persons += num(s.status[k]?.persons); R.persons += num(s.status[k]?.persons); }
      else { status.confirmed.persons += num(s.persons); R.persons += num(s.persons); } // alte Stände kennen nur die Zugesagten
      if (s.paid) { hasPaid = true; paid.due += num(s.paid.due); paid.paid += num(s.paid.paid); }
      if (s.invites && !invites) for (const k of Object.keys(inv) as (keyof typeof inv)[]) inv[k] += num(s.invites[k]);
      if (one) for (const [date, n] of Object.entries(s.perDay || {})) perDay.set(date, num(n));
    }
    if (x.regs !== 'live') continue;
    R.liveCons++;
    const c = x.c!, r = x.r!;
    if (x.mod!.zahlung) hasPaid = true;
    if (earliest && earliest < c.first_day) mayReturn = true;
    if (one) for (const d of r.days) perDay.set(d.date, 0);
    R.beds += beds.get(x.id) || 0;
    for (const g of personsBy.get(x.id) || []) {
      const st = status[g.status as keyof typeof status];
      R.persons += g.n;
      if (st) st.persons += g.n;
      if (g.status !== 'confirmed') continue;
      if (g.stay === 'night') R.overnight += g.n; else R.dayGuests += g.n;
      R.bedsUsed += g.lodged;
      returning += g.back;
      if (one) {
        for (const d of presentDays({ stay: g.stay, days: parse(g.days) || [] })) if (perDay.has(d)) perDay.set(d, perDay.get(d)! + g.n);
      }
    }
    for (const g of regs) {
      if (g.status === 'ghost') continue;
      R.registrations++;
      const st = status[g.status as keyof typeof status];
      if (st) st.regs++;
      const w = Math.max(0, Math.floor((r.startMs - g.created_ms) / (7 * DAY)));
      weeks[w] = (weeks[w] || 0) + 1;
      lead.push(Math.max(0, (r.startMs - g.created_ms) / DAY));
      const p = clock(g.created_ms, c.time_zone);
      hours[p.getUTCHours()]++;
      weekdays[(p.getUTCDay() + 6) % 7]++;
      if (g.status !== 'confirmed') continue;
      if (g.status_ms - g.created_ms > 60000) answer.push((g.status_ms - g.created_ms) / 36e5);
      if (g.paid_ms !== null && g.paid_ms >= g.status_ms) pay.push((g.paid_ms - g.status_ms) / DAY);
      if (x.mod!.zahlung && g.due) { paid.due++; if (g.paid_ms !== null) paid.paid++; }
    }
  }
  const regsOut = R.liveCons + R.savedCons + R.lostCons ? {
    ...R, perDay: one && perDay.size ? [...perDay].sort().map(([date, n]) => ({ date, n })) : null,
    paid: hasPaid ? paid : null, returning: mayReturn ? returning : null,
    weeks: Array.from(weeks, v => v || 0), medianLeadDays: median(lead), medianAnswerHours: median(answer, 1), medianPayDays: median(pay), hours, weekdays,
  } : null;

  /* ---------- Pinnwand ---------- */
  const B = { tables: 0, withPlayers: 0, full: 0, offered: 0, seats: 0, people: 0, minutes: 0, personMinutes: 0,
    waitJoined: 0, waitPromoted: 0, chat: 0, direct: 0, marketItems: 0, marketSold: 0, brought: 0, wishes: 0, changes: 0, liveCons: 0, savedCons: 0, lostCons: 0 };
  const startHours = Array<number>(24).fill(0), tableDays = new Map<string, number>();
  const games = new Map<string, { name: string; tables: number; players: number; who: Set<string> }>();
  const game = (name: string) => { const k = gameKey(name); return games.get(k) || games.set(k, { name, tables: 0, players: 0, who: new Set() }).get(k)!; };
  let more = 0; // Spiele, die in gesicherten Ständen nicht mehr einzeln stehen
  let longest: { game: string; minutes: number } | null = null, biggest: { game: string; players: number } | null = null;
  let latest: { game: string; clock: string; at: number } | null = null, longestName: { game: string; chars: number } | null = null;
  const takeLongest = (g: { game: string; minutes: number } | null) => { if (g && g.minutes > (longest?.minutes || 0)) longest = { game: g.game, minutes: g.minutes }; };
  const takeBiggest = (g: { game: string; players: number } | null) => { if (g && g.players > (biggest?.players || 0)) biggest = { game: g.game, players: g.players }; };
  const takeName = (name: string) => { const chars = [...name].length; if (chars > (longestName?.chars || 0)) longestName = { game: name, chars }; };
  const counts = Object.fromEntries((['activity', 'chat', 'direct', 'market', 'brought', 'wishes'] as const).map(k => [k, new Map((q[k] as Count[]).map(x => [x.con_id, x]))]));
  let extra = false;
  for (const x of sel) {
    if (x.board === 'lost') B.lostCons++;
    if (x.board === 'saved') {
      const s = x.s!.b;
      B.savedCons++;
      for (const k of ['tables', 'withPlayers', 'full', 'offered', 'seats', 'people', 'minutes', 'personMinutes'] as const) B[k] += num(s[k]);
      B.waitJoined += num(s.waitlist?.joined); B.waitPromoted += num(s.waitlist?.promoted);
      for (const g of s.games || []) { const t = game(g.game); t.tables += num(g.tables); t.players += num(g.players); takeName(g.game); }
      more += Math.max(0, num(s.gameCount) - (s.games || []).length);
      takeLongest(s.longest); takeBiggest(s.biggest);
    }
    if (!x.mod?.pinnwand) continue;
    const a = counts.activity.get(x.id) as Rows['activity'][number] | undefined, m = counts.market.get(x.id) as Rows['market'][number] | undefined;
    const n = (k: string) => (counts[k].get(x.id) as Count | undefined)?.n || 0;
    B.changes += n('activity'); B.waitJoined += a?.joined || 0; B.waitPromoted += a?.promoted || 0;
    B.chat += n('chat'); B.direct += n('direct'); B.marketItems += n('market'); B.marketSold += m?.sold || 0; B.brought += n('brought'); B.wishes += n('wishes');
    if (n('activity') + n('chat') + n('direct') + n('market') + n('brought') + n('wishes')) extra = true;
    if (x.board !== 'live') continue;
    B.liveCons++;
    const c = x.c!, people = new Set<string>();
    if (one) for (const d of x.r!.days) tableDays.set(d.date, 0);
    for (const t of tablesBy.get(x.id) || []) {
      const who = t.who ? t.who.split(',') : [];
      B.tables++; B.seats += t.players; B.offered += t.max_players;
      if (t.players) B.withPlayers++;
      if (t.players >= t.max_players) B.full++;
      const g = game(t.game);
      g.tables++;
      for (const p of who) { people.add(p); g.who.add(p); }
      takeBiggest({ game: t.game, players: t.players }); takeName(t.game);
      if (tableDays.has(t.day)) tableDays.set(t.day, tableDays.get(t.day)! + 1);
      if (t.multi_day) continue;
      if (t.players) { B.minutes += t.duration_min; B.personMinutes += t.duration_min * t.players; takeLongest({ game: t.game, minutes: t.duration_min }); }
      const p = clock(t.start_ms, c.time_zone), min = p.getUTCHours() * 60 + p.getUTCMinutes(), at = min < 360 ? min + 1440 : min; // nach Mitternacht zählt als später
      startHours[p.getUTCHours()]++;
      if (!latest || at > latest.at) latest = { game: t.game, clock: p.toISOString().slice(11, 16), at };
    }
    B.people += people.size;
  }
  const late = latest as { game: string; clock: string } | null;
  const boardOut = B.liveCons + B.savedCons + B.lostCons || extra ? {
    ...B,
    perDay: one && tableDays.size ? [...tableDays].map(([date, n]) => ({ date, n })) : null,
    startHours,
    games: [...games.values()].map(g => ({ name: g.name, tables: g.tables, players: g.players + g.who.size }))
      .sort((a, b) => b.tables - a.tables || b.players - a.players || a.name.localeCompare(b.name, 'de')).slice(0, 10),
    gameCount: games.size + more,
    longest, biggest, latest: late && { game: late.game, clock: late.clock }, longestName,
  } : null;

  return {
    atMs: now, all, selected: sel.map(x => x.id), cons: info.map(x => x.out), regs: regsOut,
    invites: inv.sent ? inv : null, board: boardOut,
    mails: await mailStats(env, all ? null : sel.map(x => x.id), now),
  };
}

/** Verschickte Mails: bei „alle Cons“ auch die ohne Con; sonst nur die gewählten. Die Startzeile zählt immer mit. */
async function mailStats(env: Env, ids: string[] | null, now: number) {
  const stmt = env.DB.prepare('SELECT day, kind, SUM(n) AS n FROM mail_stats' + (ids ? " WHERE kind = 'start' OR con_id IN (SELECT value FROM json_each(?))" : '') + ' GROUP BY day, kind ORDER BY day');
  const { results } = await (ids ? stmt.bind(JSON.stringify(ids)) : stmt).all<{ day: string; kind: string; n: number }>();
  const today = zonedParts(now, await usageZone(env)).date;
  const kinds = new Map<string, number>(), days = new Map<string, number>(), months = new Map<string, number>();
  let total = 0, since = '';
  for (const r of results) {
    if (r.kind === 'start') { since ||= r.day; continue; }
    total += r.n;
    kinds.set(r.kind, (kinds.get(r.kind) || 0) + r.n);
    days.set(r.day, (days.get(r.day) || 0) + r.n);
    months.set(r.day.slice(0, 7), (months.get(r.day.slice(0, 7)) || 0) + r.n);
  }
  let best: { day: string; n: number } | null = null;
  for (const [day, n] of days) if (n > (best?.n || 0)) best = { day, n };
  const last: string[] = [];
  for (let d = today.slice(0, 8) + '01'; last.length < 12; d = datePlus(d, -1).slice(0, 8) + '01') last.unshift(d.slice(0, 7));
  return {
    total,
    byKind: [...kinds].filter(([, n]) => n > 0).map(([kind, n]) => ({ kind, n })).sort((a, b) => b.n - a.n || a.kind.localeCompare(b.kind)),
    months: last.map(month => ({ month, n: months.get(month) || 0 })),
    best, since: since || results[0]?.day || today, // ohne Startzeile (alte Sicherung zurückgespielt): ab der ersten gezählten Mail
  };
}
