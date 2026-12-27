// Beispieldaten für statistik.pw.mjs, nach dem Vertrag von GET /api/admin/statistik.
const con = (id, name, firstDay, lastDay, persons, tables, o = {}) => ({ id, name, firstDay, lastDay, state: 'archived', running: false, future: false, persons, tables, ...o });
const cons = [con('d', 'Frühlingscon', '2027-04-02', '2027-04-04', 210, 12, { state: 'active', future: true }), con('b', 'Sommercon', '2026-07-10', '2026-07-12', 640, 118),
  con('a', 'Winterspiele', '2025-12-05', '2025-12-07', 434, 96), con('c', 'Testcon', '2025-05-01', '2025-05-02', null, null, { state: 'deleted' })];
const hours = [1, 0, 0, 0, 0, 0, 2, 5, 9, 14, 18, 21, 30, 24, 19, 22, 26, 31, 44, 58, 71, 52, 30, 8];
const regs = {
  registrations: 610, persons: 1500,
  status: { confirmed: { regs: 520, persons: 1284 }, pending: { regs: 20, persons: 41 }, waitlist: { regs: 30, persons: 75 }, cancelled: { regs: 40, persons: 100 } },
  overnight: 800, dayGuests: 484, perDay: null, beds: 500, bedsUsed: 400, paid: { due: 100, paid: 90 }, returning: 312,
  weeks: [12, 18, 25, 30, 22, 19, 16, 14, 17, 21, 24, 28, 33, 40, 60, 45, 38, 31, 27, 20, 15, 9, 4, 2],
  medianLeadDays: 98, medianAnswerHours: 52, medianPayDays: 6, hours, weekdays: [80, 72, 65, 70, 90, 130, 103], liveCons: 3, savedCons: 1, lostCons: 0,
};
const board = {
  tables: 226, withPlayers: 210, full: 90, offered: 1200, seats: 900, people: 540, minutes: 1284 * 60, personMinutes: 5400 * 60, perDay: null,
  startHours: [3, 1, 0, 0, 0, 0, 0, 0, 2, 8, 22, 30, 18, 25, 31, 27, 19, 16, 24, 33, 28, 14, 9, 5],
  games: [['Die Siedler von Catan', 18, 70], ['Flügelschlag', 15, 58], ['Blood on the Clocktower', 11, 130], ['Arche Nova', 9, 31], ['Brass: Birmingham', 8, 29], ['Cascadia', 7, 22]].map(([name, tables, players]) => ({ name, tables, players })),
  gameCount: 143, longest: { game: 'Twilight Imperium', minutes: 570 }, biggest: { game: 'Blood on the Clocktower', players: 18 }, latest: { game: 'Werwölfe', clock: '03:30' },
  longestName: { game: 'Die Legenden von Andor: Die Reise in den Norden', chars: 46 }, waitJoined: 80, waitPromoted: 33, chat: 2150, direct: 402, marketItems: 64, marketSold: 41, brought: 280, wishes: 95, changes: 3870,
  liveCons: 3, savedCons: 0, lostCons: 0,
};
const mails = {
  total: 3210, byKind: [['anmeldung', 900], ['zusage', 780], ['einladung', 620], ['rundmail', 500], ['zugang', 250], ['erinnerung', 90], ['rechnung', 60], ['auskunft', 3], ['sonstige', 7]].map(([kind, n]) => ({ kind, n })),
  months: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map((m, i) => ({ month: '2026-' + m, n: [40, 0, 120, 310, 520, 610, 700, 90, 80, 260, 300, 180][i] })),
  best: { day: '2026-06-14', n: 212 }, since: '2026-12-27',
};
export const alle = { atMs: Date.UTC(2026, 11, 27, 14, 30), all: true, selected: ['d', 'b', 'a', 'c'], cons, regs, invites: { sent: 200, reminded: 60, registered: 150, confirmed: 120 }, board, mails };
export const eine = {
  ...alle, all: false, selected: ['b'],
  regs: { ...regs, perDay: [{ date: '2026-07-10', n: 410 }, { date: '2026-07-11', n: 640 }, { date: '2026-07-12', n: 380 }], savedCons: 0 },
  board: { ...board, perDay: [{ date: '2026-07-10', n: 34 }, { date: '2026-07-11', n: 61 }, { date: '2026-07-12', n: 23 }] },
};
export const leer = { atMs: alle.atMs, all: true, selected: [], cons: [], regs: null, invites: null, board: null, mails: { total: 0, byKind: [], months: [], best: null, since: '2026-12-27' } };
/** Wie die Schnittstelle: alles oder genau die verlangten Cons. */
export const antwort = q => (q === 'all' ? alle : { ...(q.includes(',') ? alle : eine), all: false, selected: q.split(',') });
const BIG = 12345678, LONG = 'Allerallerlängste Brettspiel- und Rollenspieltage Niedersachsen-Süd mit Übernachtung', WORD = 'Donaudampfschifffahrtsgesellschaftskapitänsmützenspiel';
const big = v => (Array.isArray(v) ? v.map(big) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ['month', 'date', 'day', 'since', 'atMs', 'clock', 'medianLeadDays'].includes(k) ? x : big(x)])) : typeof v === 'number' && v > 3 ? v * 9871 : v);
export const riesig = {
  ...big(alle), selected: alle.selected, cons: cons.map((c, i) => ({ ...c, name: i % 2 ? WORD : LONG, persons: BIG - i, tables: BIG })),
  board: { ...big(board), games: board.games.map((g, i) => ({ name: i ? LONG : WORD, tables: BIG - i, players: BIG })), longest: { game: WORD, minutes: BIG }, biggest: { game: LONG, players: BIG }, latest: { game: WORD, clock: '05:59' }, longestName: { game: WORD, chars: 120 } },
};
