import type { Env } from '../env';
import { gameKey, nameKey } from '../rules';
import { datePlus, zonedMs } from '../tz';
import { sha256Hex } from '../crypto';
import { sealSecret } from '../mailsend';
import { defaultRegSettings } from '../module/anmeldung/registration';

/**
 * Demo-Daten: eine laufende Con (gestern bis übermorgen – die Tage wandern mit, die Demo ist also immer „mitten in der Con“)
 * mit Anmeldungen, Zimmern, Spieltischen, Mitbringspielen, Wünschen, Flohmarkt und Mitteilungen, dazu ein Entwurf fürs nächste Mal.
 * Erzeugt nur Anweisungen (eine Batch = eine Abfrage, auch im kostenlosen Tarif); keine PIN-Hashes, damit es schnell geht.
 * Vorbild: tools/testdaten. E-Mails enden auf .invalid – an solche Adressen geht nie eine Mail.
 */
export const DEMO_SLUG = 'demo';
/** Fester Orga-Link der Demo: /c/demo?admin=<DEMO_ORGA_KEY> (die Demo ist ohnehin öffentlich). */
export const DEMO_ORGA_KEY = 'demo-orga-zum-ausprobieren';
const TZ = 'Europe/Berlin';

export async function demoSeed(env: Env, now = Date.now()): Promise<D1PreparedStatement[]> {
  const out: D1PreparedStatement[] = [];
  const add = (sql: string, ...v: unknown[]) => out.push(env.DB.prepare(sql).bind(...v));
  let seed = 2027;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const chance = (p: number) => rnd() < p;
  const id = () => crypto.randomUUID();

  const today = new Date(now).toLocaleDateString('sv-SE', { timeZone: TZ });
  const days = [-1, 0, 1, 2].map(n => datePlus(today, n)), nights = days.slice(0, -1);
  const C = id(), C2 = id();
  // Essenszeiten: zeigen die Infos und die Überschneidungs-Hinweise beim Mitspielen und Tisch eröffnen
  const essen: Record<string, Record<string, string>> = {};
  days.forEach((d, i) => { essen[d] = { ...(i ? { fruehstueck: '8:30–10:00 Uhr', mittag: '12:30 Uhr' } : {}), ...(i < 3 ? { abend: '18:30–19:30 Uhr' } : {}) }; });
  // Automatisch löschen (läuft in der Demo nie – die Nacht setzt zurück): zeigt die Löschfristen im Datenschutztext
  const autoPurge = { sensitive: 3, messages: 14, regs: 90, board: 90 };
  const settings = { boardClosed: false, tableFields: { spot: true, multiDayAll: true }, essen, autoPurge, printContact: 'Mia, Jonas oder Lea' };
  add(`INSERT INTO cons (id, slug, name, subtitle, first_day, last_day, start_time, end_time, time_zone, status, settings, created_ms, rev)
       VALUES (?, ?, 'Demo-Con', 'Zum Ausprobieren – wird jede Nacht zurückgesetzt', ?, ?, '15:00', '14:00', ?, 'active', ?, ?, 1)`,
    C, DEMO_SLUG, days[0], days[3], TZ, JSON.stringify(settings), now);
  const summer = datePlus(today, 180);
  add(`INSERT INTO cons (id, slug, name, subtitle, first_day, last_day, start_time, end_time, time_zone, status, settings, created_ms, rev)
       VALUES (?, 'demo-sommer', 'Demo-Con Sommer', 'Entwurf fürs nächste Mal', ?, ?, '16:00', '14:00', ?, 'draft', '{}', ?, 1)`, C2, summer, datePlus(summer, 2), TZ, now);

  // Orga-Link (fester Schlüssel, siehe DEMO_ORGA_KEY)
  const enc = await sealSecret(env.SETUP_CODE, DEMO_ORGA_KEY, 'orga-link').catch(() => null);
  add('INSERT INTO orga_keys (key_hash, con_id, label, created_ms, key_enc) VALUES (?, ?, ?, ?, ?)', await sha256Hex(DEMO_ORGA_KEY), C, 'Demo-Orga', now, enc);

  // Anmeldung: offen bis zum letzten Tag, Plätze vergibt die Orga, Verpflegung inklusive, zwei Tarife
  const rs = {
    ...defaultRegSettings({ slug: DEMO_SLUG }), enabled: true, closesAt: days[3] + ' 12:00', editUntil: days[3] + ' 12:00', maxDayGuests: 12,
    infoText: 'Willkommen zur Demo-Con! Hier kannst du alles ausprobieren – Anmeldungen, Zimmer, Tische. Jede Nacht wird alles zurückgesetzt.',
    privacyText: 'Datenschutz (Beispiel für die Demo)\n\nWir speichern deine Anmeldung nur für die {Con} ({Con-Datum}). Fragen an orga@demo-con.invalid.\n\nWie lange wir speichern\n'
      + '• Sensible Angaben (Allergien, Ernährungsform, Bemerkung) löschen wir {Löschung sensible Daten}.\n• Private Nachrichten auf der Pinnwand löschen wir {Löschung Nachrichten}.\n'
      + '• Die übrigen Anmeldedaten löschen wir {Löschung Anmeldedaten}.\n• Pinnwand-Daten löschen wir {Löschung Pinnwand}.\n\nDie Fristen setzt die App aus „Daten nach der Con“ ein.',
    paymentText: 'Bitte überweise den Betrag an: Demo-Verein, IBAN DE00 0000 0000 0000 0000 00 (nur ein Beispiel – bitte nichts überweisen).',
    meals: { offered: true, overnight: 'included' as const, dayGuests: 'optional' as const, veg: true, vegan: true },
    prices: { dayGuest: 1000, dayGuestMeals: 2200, night: 0, nightMeals: 0 },
    tariffs: [{ id: 'kind', label: 'Kind 6–13 Jahre', kind: 'percent' as const, amount: 50, per: 'unit' as const, hint: '' },
      { id: 'verein', label: 'Vereinsmitglied', kind: 'fixed' as const, amount: 500, per: 'unit' as const, hint: 'Bitte die Mitgliedsnummer unten bei „Bemerkung an die Orga“ angeben' }],
  };
  add('INSERT OR REPLACE INTO reg_settings (con_id, data, updated_ms) VALUES (?, ?, ?)', C, JSON.stringify(rs), now);
  const TYPES = [{ name: 'Einzelzimmer', short: 'EZ', beds: 1, price: 5200, rooms: 5 }, { name: 'Doppelzimmer', short: 'DZ', beds: 2, price: 4200, rooms: 6 },
    { name: 'Mehrbettzimmer', short: 'MBZ', beds: 4, price: 3200, rooms: 3 }];
  const lodg: { id: string; type: string; beds: number; left: number; label: string }[] = [];
  const typeIds = TYPES.map((t, i) => {
    const tid = id();
    add('INSERT INTO lodging_types (id, con_id, name, short, beds, price_night, price_night_meals, sort) VALUES (?, ?, ?, ?, ?, ?, 0, ?)', tid, C, t.name, t.short, t.beds, t.price, i);
    for (let n = 1; n <= t.rooms; n++) {
      const l = { id: id(), type: tid, beds: t.beds, left: t.beds, label: t.short + ' ' + n };
      lodg.push(l);
      add('INSERT INTO lodgings (id, con_id, type_id, label, label_key, sort, beds) VALUES (?, ?, ?, ?, ?, ?, NULL)', l.id, C, tid, l.label, nameKey(l.label), n);
    }
    return tid;
  });

  // Personen und Anmeldungen
  const FIRST = ['Anna', 'Ben', 'Clara', 'David', 'Eva', 'Felix', 'Greta', 'Hannes', 'Ida', 'Jonas', 'Katrin', 'Lukas', 'Mara', 'Niklas', 'Olga', 'Paul', 'Rieke', 'Simon',
    'Tanja', 'Ulf', 'Vera', 'Wolfgang', 'Yvonne', 'Zeno', 'Bettina', 'Carsten', 'Doris', 'Emil', 'Frieda', 'Gregor', 'Heike', 'Igor', 'Jana', 'Kai', 'Lena', 'Moritz'];
  const LAST = ['Albers', 'Brandt', 'Conrad', 'Dietz', 'Ebert', 'Fuchs', 'Graf', 'Hoffmann', 'Jansen', 'Keller', 'Lorenz', 'Möller', 'Nowak', 'Otto', 'Peters', 'Roth', 'Sauer', 'Thiele', 'Vogt', 'Winter'];
  const WOMEN = new Set(['Anna', 'Clara', 'Eva', 'Greta', 'Ida', 'Katrin', 'Mara', 'Olga', 'Rieke', 'Tanja', 'Vera', 'Yvonne', 'Bettina', 'Doris', 'Frieda', 'Heike', 'Jana', 'Lena']);
  const NICKS = ['Würfelkönig', 'Meeple', 'Kniffel', 'Joker', 'Strategin'];
  type P = { id: string; first: string; last: string; board: string; key: string; nick: string; stay: 'night' | 'day'; days: string[]; type: string | null; lodging: string | null; boardId?: string; tariff: string | null };
  type G = { id: string; ref: number; persons: P[]; status: string; paid: boolean; helper: boolean; email: string; amount: number; note: string };
  const taken = new Set<string>(); let fi = 0;
  const person = (stay: P['stay'], pDays: string[], typeIdx = -1): P => {
    const first = FIRST[fi++ % FIRST.length]; let last: string, key: string;
    do { last = pick(LAST); key = nameKey(first + ' ' + last.slice(0, 2) + '.'); } while (taken.has(key));
    taken.add(key);
    return { id: id(), first, last, board: first + ' ' + last.slice(0, 2) + '.', key, nick: chance(0.15) ? pick(NICKS) : '', stay, days: pDays,
      type: stay === 'night' ? typeIds[typeIdx >= 0 ? typeIdx : Math.floor(rnd() * 3)] : null, lodging: null, tariff: null };
  };
  const regs: G[] = []; let ref = 0;
  const NOTES = ['Komme erst gegen 21 Uhr.', 'Bringe meinen Tisch-Organizer mit.', 'Kann beim Aufbau helfen.', ''];
  const reg = (ps: P[], status: string) => {
    const amount = ps.reduce((a, p) => {
      const base = p.stay === 'night' ? p.days.length * TYPES[typeIds.indexOf(p.type!)].price : p.days.length * rs.prices.dayGuest;
      return a + (p.tariff === 'kind' ? Math.round(base / 2) : p.tariff === 'verein' ? Math.max(0, base - 500 * p.days.length) : base);
    }, 0);
    const email = (ps[0].first + '.' + ps[0].last).toLowerCase().replace(/ö/g, 'oe').replace(/[^a-z.]/g, '') + '@demo.invalid';
    const g: G = { id: id(), ref: ++ref, persons: ps, status, paid: false, helper: false, email, amount, note: chance(0.3) ? pick(NOTES) : '' };
    regs.push(g); return g;
  };
  const SIZES = [1, 2, 1, 3, 2, 1, 2, 1, 4, 1, 2, 1, 1, 2];
  SIZES.forEach((size, i) => {
    const pNights = i % 5 === 4 ? nights.slice(1) : nights, ps: P[] = [];
    const typeIdx = size >= 3 ? 2 : size === 2 ? 1 : i % 3 === 0 ? 0 : -1;
    for (let k = 0; k < size; k++) ps.push(person('night', pNights, typeIdx));
    if (size >= 3) { ps[size - 1].tariff = 'kind'; }
    if (i % 4 === 1) ps[0].tariff = 'verein';
    reg(ps, 'x');
  });
  for (let i = 0; i < 7; i++) reg([person('day', i % 3 === 0 ? [days[1], days[2]] : [days[1 + (i % 2)]])], 'x');
  regs.forEach((g, i) => { g.status = i % 4 === 3 ? 'pending' : 'confirmed'; });
  const conf = regs.filter(g => g.status === 'confirmed');
  conf.forEach((g, i) => { g.paid = i % 5 !== 4; });
  conf.filter(g => g.persons.length === 1).slice(0, 2).forEach(g => { g.helper = true; g.paid = false; g.amount = 0; });
  reg([person('night', nights)], 'waitlist'); reg([person('night', nights, 1)], 'waitlist'); reg([person('day', [days[2]])], 'cancelled');
  // Zimmer: Zugesagte mit Übernachtung bekommen ein Zimmer ihrer Art (Gruppen zusammen), ein paar bleiben offen
  for (const g of conf) {
    const ps = g.persons.filter(p => p.stay === 'night');
    if (!ps.length || chance(0.15)) continue;
    const room = lodg.find(l => l.type === ps[0].type && l.left >= ps.length);
    if (room) { ps.forEach(p => { p.lodging = room.id; }); room.left -= ps.length; }
  }
  const boardPeople = conf.filter(g => g.paid || g.helper).flatMap(g => g.persons);
  for (const p of boardPeople) {
    p.boardId = id();
    add('INSERT INTO people (id, con_id, name, name_key, nickname, created_ms, first_name, last_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', p.boardId, C, p.board, p.key, p.nick, now, p.first, p.last);
  }
  for (const g of regs) {
    const created = now - Math.floor((3 + rnd() * 25) * 864e5), statusMs = created + 864e5, paidMs = g.paid ? created + 3 * 864e5 : null;
    add(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, note, orga_note, amount, amount_override, paid_ms, invite_ok, consent_ms, created_ms, updated_ms, status_ms, access_sent_ms, helper)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`,
      g.id, C, g.ref, g.email, 'demo-' + g.id, g.status, g.note, g.helper ? 'Hilft beim Auf- und Abbau.' : '', g.amount, g.helper ? 0 : null, paidMs,
      created, created, created, g.status === 'pending' ? created : statusMs, g.paid || g.helper ? statusMs : null, g.helper ? 1 : 0);
    g.persons.forEach((p, i) => add(`INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, nickname, stay, days, lodging_type_id, lodging_id, meals, diet, allergies, roommate_wish, person_id, minor, guardian, gender, smoker, tariff_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, '', ?, ?, ?, ?, ?, ?)`,
      p.id, g.id, C, i, p.first, p.last, p.nick, p.stay, JSON.stringify(p.days), p.type, p.lodging, chance(0.15) ? 'veg' : chance(0.06) ? 'vegan' : 'normal',
      chance(0.08) ? 'Erdnüsse' : '', p.boardId ?? null, p.tariff === 'kind' ? 1 : 0, p.tariff === 'kind' ? g.persons[0].first + ' ' + g.persons[0].last : '',
      p.stay === 'night' ? (WOMEN.has(p.first) ? 'w' : 'm') : '', p.stay === 'night' ? (chance(0.15) ? 'ja' : 'nein') : '', p.tariff ?? ''));
  }

  // Räume, Tische, Partien (jede Partie an einem freien Tisch)
  const ROOMS = ['Saal', 'Kaminzimmer', 'Wintergarten'], SPOTS = ['1', '2', '3', '4', '5', '6', 'Großer Tisch'];
  ROOMS.forEach((r, i) => add('INSERT INTO rooms (id, con_id, name, name_key, hint, sort) VALUES (?, ?, ?, ?, ?, ?)', id(), C, r, nameKey(r), i === 2 ? 'ruhig' : '', i));
  // Raum je Tisch (Raumübersicht): Saal 1, 2 und der große Tisch, Kaminzimmer 3 und 4, Wintergarten 5 und 6
  const SPOT_ROOM: Record<string, string> = { '1': 'Saal', '2': 'Saal', 'Großer Tisch': 'Saal', '3': 'Kaminzimmer', '4': 'Kaminzimmer', '5': 'Wintergarten', '6': 'Wintergarten' };
  SPOTS.forEach((s, i) => add('INSERT INTO table_spots (id, con_id, name, name_key, hint, sort, room) VALUES (?, ?, ?, ?, ?, ?, ?)', id(), C, s, nameKey(s), s === 'Großer Tisch' ? 'bis 8 Personen' : '', i, SPOT_ROOM[s]));
  const GAMES: [string, number, number][] = [['Azul', 4, 45], ['Die Burgen von Burgund', 4, 90], ['Flügelschlag', 5, 75], ['Brass: Birmingham', 4, 150], ['Codenames', 8, 30],
    ['Cascadia', 4, 45], ['Terraforming Mars', 5, 150], ['Heat', 6, 60], ['Arche Nova', 4, 150], ['Just One', 7, 30], ['Spirit Island', 4, 120], ['Carcassonne', 5, 45], ['Dune: Imperium', 4, 120]];
  const SLOTS: string[][] = [['19:30', '19:30', '20:00', '20:30'], ['10:00', '10:00', '10:30', '14:00', '15:30', '17:00', '17:00', '17:30', '20:00', '20:00', '20:15'],
    ['10:00', '10:00', '13:30', '16:00', '16:30', '20:00', '20:00', '20:30', '21:00'], ['10:00', '10:00', '10:30']];
  const busyUntil = new Map<string, number>();
  let gi = 0;
  days.forEach((day, di) => SLOTS[di].forEach(clock => {
    const [game, max, dur] = GAMES[gi++ % GAMES.length], here = boardPeople.filter(p => p.stay === 'night' || p.days.includes(day));
    if (here.length < 3) return;
    const start = zonedMs(day, clock, TZ), spot = SPOTS.find(s => (busyUntil.get(s) ?? 0) <= start && (max < 8 || s === 'Großer Tisch')) ?? '';
    if (spot) busyUntil.set(spot, start + dur * 60e3);
    const host = pick(here), others = here.filter(p => p !== host).sort(() => rnd() - 0.5);
    const fill = Math.min(others.length, max - 1, Math.max(1, Math.round((max - 1) * (0.4 + rnd() * 0.7))));
    const players = others.slice(0, fill), wait = fill === max - 1 && chance(0.6) ? others.slice(fill, fill + 1 + Math.floor(rnd() * 2)) : [];
    const tid = id(), room = spot ? SPOT_ROOM[spot] : max >= 8 ? 'Saal' : pick(ROOMS);
    add(`INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, spot, extra, max_players, host_id, co_lead, description, status, created_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, '', ?, 'open', ?)`, tid, C, day, clock, start, dur, game, room, spot, max, host.boardId, chance(0.4) ? 'Erklärung inklusive, Neulinge willkommen.' : '', now);
    add("INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, 'player', '', 'self', ?)", id(), tid, host.boardId, now);
    players.forEach((p, i) => add("INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, 'player', '', 'self', ?)", id(), tid, p.boardId, now + 1 + i));
    wait.forEach((p, i) => add("INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, 'wait', '', 'self', ?)", id(), tid, p.boardId, now + 100 + i));
    add("INSERT INTO activity (con_id, table_id, action, person, actor, details, game, at_ms) VALUES (?, ?, 'eroeffnet', ?, ?, ?, ?, ?)",
      C, tid, host.board, host.board, [day + ' ' + clock, room, spot && 'Tisch ' + spot, max + ' Plätze · spielt mit'].filter(Boolean).join(' · '), game, now);
  }));
  // Spielpartner: zwei suchen morgen eine Runde (eine davon zum ersten Mal auf einer Con, mit Regelerklärung)
  const seekers: [number, string, string, string, string, number, number][] = [[3, '10:00', '17:00', '["Koop","Familie"]', 'leicht', 1, 1], [5, '14:00', '22:00', '["Strategie"]', 'schwer', 0, 0]];
  seekers.forEach(([i, from, until, kinds, level, explain, extra]) => { const p = boardPeople[i]; if (p) add('INSERT INTO runde_gesucht (id, con_id, person_id, from_ms, until_ms, dur_min, kinds, level, explain, extra, created_ms) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)',
    id(), C, p.boardId, zonedMs(days[2], from, TZ), zonedMs(days[2], until, TZ), kinds, level, explain, extra, now); });
  // Ein Dauerspiel über die ganze Con
  const bingo = id(), bingoHost = boardPeople[0];
  add(`INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, spot, extra, max_players, host_id, co_lead, description, status, created_ms, multi_day)
       VALUES (?, ?, ?, '18:00', ?, ?, 'Kennenlern-Bingo', 'Saal', '', '', 30, ?, '', 'Finde Leute, auf die die Felder passen – Auflösung am Sonntag beim Frühstück.', 'open', ?, 1)`,
    bingo, C, days[0], zonedMs(days[0], '18:00', TZ), Math.round((zonedMs(days[3], '10:00', TZ) - zonedMs(days[0], '18:00', TZ)) / 60e3), bingoHost.boardId, now);
  boardPeople.slice(0, 9).forEach((p, i) => add("INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, 'player', '', 'self', ?)", id(), bingo, p.boardId, now + i));

  // Mitbringspiele mit „Will ich spielen“, Wunschspiele, Flohmarkt, Mitteilungen
  const BRING = ['Root', 'Everdell', 'Scythe', 'Patchwork', 'Splendor', 'Hanabi', 'Concordia', 'Orléans', 'Great Western Trail', 'Die Crew', 'Lost Ruins of Arnak', 'Mysterium'];
  const bringers = boardPeople.slice().sort(() => rnd() - 0.5).slice(0, 6);
  BRING.forEach((title, i) => {
    const p = bringers[i % bringers.length], k = gameKey(title);
    add('INSERT INTO brought_games (id, con_id, person_id, title, title_key, lendable, note, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id(), C, p.boardId, title, k, chance(0.5) ? 1 : 0, chance(0.3) ? 'mit Erweiterung' : '', now);
    boardPeople.filter(x => x !== p && chance(0.15)).forEach(fan => add('INSERT OR IGNORE INTO game_interest (con_id, title_key, person_id, created_ms) VALUES (?, ?, ?, ?)', C, k, fan.boardId, now));
  });
  const WISHES: [string, number][] = [['Brass: Lancashire', 6], ['Gloomhaven: Die Pranken des Löwen', 4], ['Twilight Imperium', 3], ['Ticket to Ride Legacy', 2], ['Flamecraft', 1]];
  WISHES.forEach(([title, votes], i) => {
    const k = gameKey(title), fans = boardPeople.slice(i * 2, i * 2 + votes + 1);
    add('INSERT INTO game_wishes (con_id, title_key, title, person_id, created_ms) VALUES (?, ?, ?, ?, ?)', C, k, title, fans[0].boardId, now - i * 3600e3);
    fans.forEach(f => add('INSERT OR IGNORE INTO game_interest (con_id, title_key, person_id, created_ms) VALUES (?, ?, ?, ?)', C, k, f.boardId, now));
  });
  const MARKET: [string, string, string, string][] = [['Village (mit Erweiterung)', '20 €', 'gut', 'available'], ['Istanbul', '15 €', 'wie neu', 'reserved'], ['Kingdomino', '8 €', 'bespielt', 'sold'],
    ['Pandemic Legacy Season 1', 'VB', 'gespielt, komplett', 'available'], ['Sleeves, 300 Stück', '5 €', 'neu', 'available'], ['Russian Railroads', 'Tausch', 'gut', 'available']];
  MARKET.forEach(([title, price, cond, status], i) => add(`INSERT INTO market_items (id, con_id, seller_id, title, price, condition, note, status, buyer_id, created_ms, updated_ms) VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?)`,
    id(), C, boardPeople[(i * 3) % boardPeople.length].boardId, title, price, cond, status, status === 'available' ? null : boardPeople[(i * 3 + 1) % boardPeople.length].boardId, now, now));
  add('INSERT INTO messages (id, con_id, text, created_ms) VALUES (?, ?, ?, ?)', id(), C, 'Willkommen zur Demo-Con! 🎲 Schau dich in Ruhe um – jede Nacht wird alles zurückgesetzt.', now - 7200e3);
  add('INSERT INTO messages (id, con_id, text, created_ms) VALUES (?, ?, ?, ?)', id(), C, 'Das Abendessen gibt es heute um 18:30 im Wintergarten.', now - 1800e3);
  // Programm der Orga: steht in Infos, „Mein Plan“ und im Kalender-Abo
  const prog = (d: string, from: string, to: string, title: string, room: string, note: string) => {
    const s = zonedMs(d, from, TZ); let e = zonedMs(d, to, TZ); if (e <= s) e = zonedMs(datePlus(d, 1), to, TZ);
    add('INSERT INTO programme (id, con_id, title, day, start_ms, end_ms, room, note, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', id(), C, title, d, s, e, room, note, now);
  };
  prog(days[0], '17:00', '17:30', 'Begrüßung', 'Saal', 'Kurz das Wichtigste: Räume, Essen, Pinnwand');
  prog(days[1], '20:00', '22:00', 'Kneipenquiz', 'Wintergarten', 'Teams bis 6 Personen – Anmeldung am Orga-Tisch');
  prog(days[2], '10:00', '13:00', 'Azul-Turnier', 'Saal', '');
  prog(days[2], '23:00', '01:00', 'Werwolf-Nacht', 'Keller', '');
  // Kennzahlen einer früheren (schon gelöschten) Con – zeigt Startseite › Einstellungen › Kennzahlen
  const past = datePlus(today, -365), pd = [0, 1, 2, 3].map(n => datePlus(past, n));
  const heat: Record<string, number> = {};
  pd.slice(0, 3).forEach((d, i) => { for (let h = 10; h < 24; h++) heat[d + ' ' + h] = Math.round((h >= 14 && h <= 21 ? 30 : 12) * (i === 1 ? 1.3 : 1) + (h % 3) * 2); });
  add(`INSERT INTO con_kennzahlen (con_id, con_name, slug, first_day, last_day, time_zone, regs, regs_ms, board, board_ms, updated_ms) VALUES ('demo-vorjahr', 'Demo-Con (Vorjahr)', 'demo-vorjahr', ?, ?, 'Europe/Berlin', ?, ?, ?, ?, ?)`,
    pd[0], pd[3], JSON.stringify({ v: 1, persons: 64, overnight: 51, dayGuests: 13, registrations: 41, beds: 56, roomUse: 91, perDay: Object.fromEntries(pd.map((d, i) => [d, [38, 60, 58, 44][i]])),
      perWeek: [4, 6, 3, 5, 9, 2, 0, 1, 7, '<3'] }), now - 300 * 864e5,
    JSON.stringify({ v: 1, tables: 142, withPlayers: 137, full: 96, seats: 571, people: 63, heat, rooms: { Saal: 96.5, Wintergarten: 61, Kaminzimmer: 38.5 },
      games: [{ game: 'Kneipenquiz', tables: 4, players: 48, want: 0 }, { game: 'Azul', tables: 9, players: 21, want: 6 }, { game: 'Clocktower', tables: 3, players: 30, want: 11 },
        { game: 'Cascadia', tables: 7, players: 17, want: 4 }, { game: 'Ark Nova', tables: 5, players: 12, want: 9 }, { game: 'Splendor', tables: 6, players: 14, want: '<3' }],
      waitlist: { joined: 38, promoted: 21, longest: 5 } }), now - 300 * 864e5, now - 300 * 864e5);
  return out;
}
