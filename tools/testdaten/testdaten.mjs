#!/usr/bin/env node
// Testdaten für eine Con: Anmeldungen (bis ca. 80 % Belegung), Pinnwand-Personen, Tische, Mitbringspiele, Flohmarkt –
// und restloses Löschen. Alles trägt die Kennung „7e57da7e-0000-…“ (IDs) bzw. „@testdaten.invalid“ (E-Mails);
// an .invalid-Adressen schickt die App nie eine Mail.
//
//   node tools/testdaten/testdaten.mjs erzeugen <con-kürzel> --local <persist-ordner>
//   node tools/testdaten/testdaten.mjs loeschen <con-kürzel> --remote
//   node tools/testdaten/testdaten.mjs zaehlen  <con-kürzel> --remote      (was ist da? ändert nichts)
//
// --remote schreibt in die Live-Datenbank (wrangler.local.jsonc) – nur nach Absprache.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [cmd, slug, where, dir] = process.argv.slice(2);
if (!['erzeugen', 'loeschen', 'zaehlen'].includes(cmd) || !slug || !(where === '--remote' || (where === '--local' && dir))) {
  console.error('Aufruf: testdaten.mjs erzeugen|loeschen|zaehlen <con-kürzel> --remote | --local <persist-ordner>'); process.exit(2);
}
const target = where === '--remote' ? ['--remote'] : ['--local', '--persist-to', dir];
const wr = (...a) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '-c', 'wrangler.local.jsonc', ...target, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const q = sql => { const t = wr('--json', '--command', sql); return JSON.parse(t.slice(t.indexOf('['))).flatMap(r => r.results || []); };
const run = sql => { const d = mkdtempSync(join(tmpdir(), 'testdaten-')), f = join(d, 'x.sql'); writeFileSync(f, sql); try { wr('--file', f); } finally { rmSync(d, { recursive: true, force: true }); } };
const s = v => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";

const con = q(`SELECT * FROM cons WHERE slug = ${s(slug)}`)[0];
if (!con) { console.error('Con „' + slug + '“ gibt es nicht.'); process.exit(1); }
const C = con.id, MARK = 'testdaten:' + C;
const PREFIX = '7e57da7e-0000-';
// Mengen, an denen alles hängt: Testkonten, Testpersonen (auch beim Durchspielen über „bezahlt“ entstandene), Testtische, Testanmeldungen
const TA = `(SELECT id FROM accounts WHERE email LIKE '%@testdaten.invalid')`;
const TP = `(SELECT id FROM people WHERE id LIKE '7e57da7e-0000-%' OR account_id IN ${TA})`;
const TT = `(SELECT id FROM game_tables WHERE id LIKE '7e57da7e-0000-%' OR host_id IN ${TP})`;
const TR = `(SELECT id FROM registrations WHERE id LIKE '7e57da7e-0000-%' OR email LIKE '%@testdaten.invalid')`;

// ---------- zählen ----------
function counts() {
  return q(`SELECT
    (SELECT COUNT(*) FROM registrations WHERE id IN ${TR}) AS anmeldungen,
    (SELECT COUNT(*) FROM registrants WHERE id LIKE '7e57da7e-0000-%' OR registration_id IN ${TR}) AS personen,
    (SELECT COUNT(*) FROM people WHERE id IN ${TP}) AS pinnwand,
    (SELECT COUNT(*) FROM game_tables WHERE id IN ${TT}) AS tische,
    (SELECT COUNT(*) FROM seats WHERE id LIKE '7e57da7e-0000-%' OR table_id IN ${TT} OR person_id IN ${TP}) AS plaetze,
    (SELECT COUNT(*) FROM table_messages WHERE table_id IN ${TT} OR person_id IN ${TP}) AS tischchat,
    (SELECT COUNT(*) FROM table_reads WHERE table_id IN ${TT} OR person_id IN ${TP}) AS tischgelesen,
    (SELECT COUNT(*) FROM brought_games WHERE person_id IN ${TP}) AS mitbringspiele,
    (SELECT COUNT(*) FROM market_items WHERE seller_id IN ${TP} OR buyer_id IN ${TP}) AS flohmarkt,
    (SELECT COUNT(*) FROM market_messages WHERE buyer_id IN ${TP} OR from_id IN ${TP} OR item_id IN (SELECT id FROM market_items WHERE seller_id IN ${TP})) AS flohmarktnachrichten,
    (SELECT COUNT(*) FROM direct_messages WHERE from_id IN ${TP} OR to_id IN ${TP}) AS direktnachrichten,
    (SELECT COUNT(*) FROM game_interest WHERE person_id IN ${TP}) AS interesse,
    (SELECT COUNT(*) FROM meal_entries WHERE person_id IN ${TP}) + (SELECT COUNT(*) FROM meal_choices WHERE person_id IN ${TP}) AS essen,
    (SELECT COUNT(*) FROM person_sessions WHERE person_id IN ${TP}) + (SELECT COUNT(*) FROM push_subs WHERE person_id IN ${TP}) AS sitzungen,
    (SELECT COUNT(*) FROM account_sessions WHERE account_id IN ${TA}) AS kontositzungen,
    (SELECT COUNT(*) FROM activity WHERE table_id LIKE '7e57da7e-0000-%') AS verlauf,
    (SELECT COUNT(*) FROM accounts WHERE email LIKE '%@testdaten.invalid') AS konten,
    (SELECT COUNT(*) FROM mailing_recipients WHERE registration_id LIKE '7e57da7e-0000-%' OR email LIKE '%@testdaten.invalid') AS mailempfaenger,
    (SELECT COUNT(*) FROM invites WHERE email LIKE '%@testdaten.invalid') AS einladungen,
    (SELECT COUNT(*) FROM settings WHERE key = ${s(MARK)}) AS markierung`)[0];
}
if (cmd === 'zaehlen') { console.log(counts()); process.exit(0); }

// ---------- löschen ----------
if (cmd === 'loeschen') {
  const mark = q(`SELECT value FROM settings WHERE key = ${s(MARK)}`)[0];
  const T = mark ? JSON.parse(mark.value).createdMs : null;
  run(`
-- Verlauf: Testtische; dazu alles, was nach dem Anlegen mit Testpersonen geschah
DELETE FROM activity WHERE con_id = ${s(C)} AND (table_id LIKE '7e57da7e-0000-%'${T ? ` OR (at_ms >= ${T} AND (person IN (SELECT name FROM people WHERE id IN ${TP}) OR actor IN (SELECT name FROM people WHERE id IN ${TP})))` : ''});
-- Mails an Testanmeldungen (Zusage, Warteliste, Rundmail), dann leer gewordene Mailaufträge seit dem Anlegen
DELETE FROM mailing_recipients WHERE registration_id LIKE '7e57da7e-0000-%' OR email LIKE '%@testdaten.invalid';
${T ? `DELETE FROM mailings WHERE con_id = ${s(C)} AND created_ms >= ${T} AND NOT EXISTS (SELECT 1 FROM mailing_recipients r WHERE r.mailing_id = mailings.id);` : ''}
DELETE FROM invites WHERE email LIKE '%@testdaten.invalid';
-- Flohmarkt: echte Angebote, die eine Testperson reserviert hat, wieder frei
UPDATE market_items SET buyer_id = NULL, status = 'available' WHERE buyer_id IN ${TP} AND seller_id NOT IN ${TP};
-- alles, was an Testtischen und Testpersonen hängt – ausdrücklich, nicht nur über die Kaskade
DELETE FROM table_messages WHERE table_id IN ${TT} OR person_id IN ${TP};
DELETE FROM table_reads WHERE table_id IN ${TT} OR person_id IN ${TP};
DELETE FROM seats WHERE table_id IN ${TT} OR person_id IN ${TP};
DELETE FROM market_messages WHERE buyer_id IN ${TP} OR from_id IN ${TP} OR item_id IN (SELECT id FROM market_items WHERE seller_id IN ${TP});
DELETE FROM market_items WHERE seller_id IN ${TP};
DELETE FROM direct_messages WHERE from_id IN ${TP} OR to_id IN ${TP};
DELETE FROM brought_games WHERE person_id IN ${TP};
DELETE FROM game_interest WHERE person_id IN ${TP};
DELETE FROM meal_entries WHERE person_id IN ${TP};
DELETE FROM meal_choices WHERE person_id IN ${TP};
DELETE FROM push_subs WHERE person_id IN ${TP};
DELETE FROM person_sessions WHERE person_id IN ${TP};
DELETE FROM account_sessions WHERE account_id IN ${TA};
-- Tische der Testpersonen
DELETE FROM game_tables WHERE id IN ${TT};
-- Anmeldungen mit ihren Personen (Zimmer, Ankunft)
DELETE FROM registrants WHERE id LIKE '7e57da7e-0000-%' OR registration_id IN ${TR};
DELETE FROM registrations WHERE id IN ${TR};
-- Pinnwand-Personen und Testkonten
DELETE FROM people WHERE id IN ${TP};
DELETE FROM accounts WHERE id IN ${TA};
DELETE FROM settings WHERE key = ${s(MARK)};
UPDATE cons SET rev = rev + 1 WHERE id = ${s(C)};
`);
  const left = counts(), rest = Object.entries(left).filter(([, v]) => v);
  console.log(rest.length ? 'ACHTUNG, Reste: ' + JSON.stringify(Object.fromEntries(rest)) : 'Testdaten restlos gelöscht.');
  process.exit(rest.length ? 1 : 0);
}

// ---------- erzeugen ----------
if (q(`SELECT 1 AS x FROM settings WHERE key = ${s(MARK)}`).length) { console.error('Es gibt schon Testdaten für diese Con – erst löschen.'); process.exit(1); }
let seed = 2027;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = a => a[Math.floor(rnd() * a.length)];
const chance = p => rnd() < p;
const hex = n => Array.from({ length: n }, () => Math.floor(rnd() * 16).toString(16)).join('');
// UUID-Form (die App prüft das Format), erkennbar am festen Anfang „7e57da7e-0000-“ (≈ „testdate“)
const id = () => PREFIX + '4' + hex(3) + '-8' + hex(3) + '-' + hex(12);
const nameKey = x => { const plain = String(x).trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE'); return plain.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '') || plain; };

const rs = JSON.parse(q(`SELECT data FROM reg_settings WHERE con_id = ${s(C)}`)[0]?.data || '{}');
const prices = rs.prices || { dayGuest: 0, dayGuestMeals: 0, night: 0, nightMeals: 0 };
const meals = rs.meals || { offered: false };
const days = []; for (let d = new Date(con.first_day + 'T12:00:00Z'); d <= new Date(con.last_day + 'T12:00:00Z'); d = new Date(+d + 864e5)) days.push(d.toISOString().slice(0, 10));
const nights = days.slice(0, -1);
const types = q(`SELECT t.id, t.name, t.price_night, t.price_night_meals, SUM(MIN(t.beds, COALESCE(l.beds, t.max_beds, t.beds))) AS cap
  FROM lodging_types t JOIN lodgings l ON l.type_id = t.id WHERE t.con_id = ${s(C)} GROUP BY t.id ORDER BY t.sort`);
const nightCap = types.reduce((a, t) => a + t.cap, 0);
const roomChoice = rs.roomChoice !== false, single = !roomChoice || rs.priceByType === false;
const used = q(`SELECT p.stay, p.days FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE g.con_id = ${s(C)} AND g.status IN ('confirmed', 'pending')`);
const usedNight = used.filter(p => p.stay === 'night').length;
const usedDay = new Map(days.map(d => [d, 0])); for (const p of used) if (p.stay === 'day') for (const d of JSON.parse(p.days)) usedDay.set(d, (usedDay.get(d) || 0) + 1);
const dayCap = rs.maxDayGuests ?? 10;
const nightTarget = Math.max(0, Math.round(nightCap * 0.8) - usedNight);
const dayTarget = new Map(days.map(d => [d, Math.max(0, Math.round(dayCap * 0.8) - (usedDay.get(d) || 0))]));
const rooms = q(`SELECT name FROM rooms WHERE con_id = ${s(C)} ORDER BY sort`).map(r => r.name);
const taken = new Set(q(`SELECT name_key FROM people WHERE con_id = ${s(C)}`).map(r => r.name_key));
let refNo = q(`SELECT COALESCE(MAX(ref_no), 0) AS m FROM registrations WHERE con_id = ${s(C)}`)[0].m;
const now = Date.now();

const FIRST = ['Anna', 'Ben', 'Clara', 'David', 'Eva', 'Felix', 'Greta', 'Hannes', 'Ida', 'Jonas', 'Katrin', 'Lukas', 'Mara', 'Niklas', 'Olga', 'Paul', 'Rieke', 'Simon', 'Tanja', 'Ulf',
  'Vera', 'Wolfgang', 'Yvonne', 'Zeno', 'Bettina', 'Carsten', 'Doris', 'Emil', 'Frieda', 'Gregor', 'Heike', 'Igor', 'Jana', 'Kai', 'Lena', 'Moritz', 'Nele', 'Oskar', 'Petra', 'Ralf',
  'Sabine', 'Timo', 'Ute', 'Volker', 'Wiebke', 'Xaver', 'Anke', 'Bernd', 'Carla', 'Dirk', 'Elke', 'Frank', 'Gisela', 'Holger', 'Inga', 'Jörg'];
const LAST = ['Albers', 'Brandt', 'Conrad', 'Dietz', 'Ebert', 'Fuchs', 'Graf', 'Hoffmann', 'Ilgner', 'Jansen', 'Keller', 'Lorenz', 'Möller', 'Nowak', 'Otto', 'Peters', 'Quast', 'Roth', 'Sauer',
  'Thiele', 'Ullrich', 'Vogt', 'Winter', 'Zander', 'Bauer', 'Engel', 'Frank', 'Haas', 'Kühn', 'Lang', 'Mayer', 'Neumann', 'Pohl', 'Ritter', 'Schulz', 'Wagner'];
const WOMEN = new Set(['Anna', 'Clara', 'Eva', 'Greta', 'Ida', 'Katrin', 'Mara', 'Olga', 'Rieke', 'Tanja', 'Vera', 'Yvonne', 'Bettina', 'Doris', 'Frieda', 'Heike', 'Jana', 'Lena', 'Nele', 'Petra',
  'Sabine', 'Ute', 'Wiebke', 'Anke', 'Carla', 'Elke', 'Gisela', 'Inga']);
const NICKS = ['Würfelkönig', 'Meeple', 'Kniffel', 'Joker', 'Hobbit', 'Zocker', 'Strategin', 'Pöppel'];
let fi = 0;
const newName = () => { const f = FIRST[fi++ % FIRST.length]; let l, k; do { l = pick(LAST); k = nameKey(f + ' ' + l.slice(0, 2) + '.'); } while (taken.has(k)); taken.add(k); return { first: f, last: l, board: f + ' ' + l.slice(0, 2) + '.', key: k }; };

const regs = [], persons = [];
const ALLERGIES = ['Erdnüsse', 'Laktoseintoleranz', 'Gluten (Zöliakie)'];
const NOTES = ['Komme erst gegen 21 Uhr.', 'Bringe meinen Tisch-Organizer mit.', 'Kann beim Aufbau helfen.', 'Bitte ruhiges Zimmer, wenn möglich.', ''];
function person(stay, pDays, x = {}) {
  const n = newName();
  return { id: id(), first: n.first, last: n.last, board: n.board, key: n.key, nickname: chance(0.15) ? pick(NICKS) : '', stay, days: pDays,
    typeId: roomChoice && stay === 'night' ? pick(types).id : null, meals: meals.offered ? 1 : 0, diet: meals.veg && chance(0.1) ? 'veg' : 'normal', allergies: '', wish: '', minor: 0, guardian: '',
    // Übernachtung: Geschlecht (nach Vorname), Rauchen freiwillig (ca. 15 % Raucher, 55 % Nichtraucher, sonst keine Angabe)
    gender: stay === 'night' ? (WOMEN.has(n.first) ? 'w' : 'm') : '', smoker: stay === 'night' ? (chance(0.15) ? 'ja' : chance(0.65) ? 'nein' : '') : '', ...x };
}
function cost(p) {
  // wie die App: „immer dabei“ = Preis inkl. Verpflegung, „wählbar“ = Preis mit Verpflegung, sonst ohne
  const n = p.days.length, rule = !meals.offered ? 'none' : p.stay === 'night' ? (meals.overnight === 'optional' ? 'optional' : meals.overnight === 'none' ? 'none' : 'required') : (meals.dayGuests || 'none');
  const withMeals = rule === 'optional' && p.meals;
  if (p.stay === 'day') return n * (withMeals ? prices.dayGuestMeals || 0 : prices.dayGuest || 0);
  if (single) return n * (withMeals ? prices.nightMeals || 0 : prices.night || 0);
  const t = types.find(x => x.id === p.typeId) || types[0];
  return n * (withMeals ? t.price_night_meals : t.price_night);
}
function reg(ps, status) {
  const g = { id: id(), ref: ++refNo, persons: ps, status, created: now - Math.floor(rnd() * 20 * 864e5), note: chance(0.25) ? pick(NOTES) : '', orgaNote: '' };
  g.email = (ps[0].first + '.' + ps[0].last).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z.]/g, '') + '@testdaten.invalid';
  g.amount = ps.reduce((a, p) => a + cost(p), 0);
  regs.push(g); persons.push(...ps); return g;
}

// Übernachtung: Einzelne, Paare, Familien, eine Vierergruppe – meist alle Nächte, manche später
const SIZES = [1, 2, 1, 3, 1, 2, 4, 1, 2, 1, 1, 2, 1, 3, 1, 2, 1, 1, 2, 1];
let nightLeft = nightTarget, si = 0;
while (nightLeft > 0) {
  const size = Math.min(SIZES[si++ % SIZES.length], nightLeft), nn = chance(0.8) ? nights : nights.slice(1);
  const ps = [];
  for (let i = 0; i < size; i++) ps.push(person('night', nn));
  if (size >= 3) { // Familie mit Kind (gleicher Nachname, wenn der Pinnwand-Name frei ist)
    const kid = ps[size - 1], k = nameKey(kid.first + ' ' + ps[0].last.slice(0, 2) + '.');
    if (!taken.has(k)) { taken.delete(kid.key); taken.add(k); kid.last = ps[0].last; kid.key = k; kid.board = kid.first + ' ' + kid.last.slice(0, 2) + '.'; }
    kid.minor = 1; kid.guardian = ps[0].first + ' ' + ps[0].last;
  }
  reg(ps, 'x'); nightLeft -= size;
}
// Tagesgäste: je Tag bis zum Ziel, meist 1 Tag, manchmal 2
const dayNeed = new Map(dayTarget);
while ([...dayNeed.values()].some(v => v > 0)) {
  const open = days.filter(d => dayNeed.get(d) > 0), d1 = pick(open), i1 = days.indexOf(d1);
  const pDays = [d1]; const d2 = days[i1 + 1];
  if (d2 && dayNeed.get(d2) > 0 && chance(0.35)) pDays.push(d2);
  const size = chance(0.2) && pDays.every(d => dayNeed.get(d) > 1) ? 2 : 1, ps = [];
  for (let i = 0; i < size; i++) ps.push(person('day', pDays));
  for (const d of pDays) dayNeed.set(d, dayNeed.get(d) - size);
  reg(ps, 'x');
}
// Status: ca. 65 % zugesagt (davon gut die Hälfte bezahlt, zwei Helfer), der Rest eingegangen
regs.forEach((g, i) => { g.status = i % 3 === 2 ? 'pending' : 'confirmed'; });
const conf = regs.filter(g => g.status === 'confirmed');
conf.forEach((g, i) => { if (i % 5 !== 4) g.paid = true; });
conf.filter(g => g.persons.length === 1).slice(0, 2).forEach(g => { g.helper = true; g.paid = false; g.orgaNote = 'Hilft beim Auf- und Abbau.'; });
// zusätzlich: zwei auf der Warteliste, eine storniert (zählen nicht zu den 80 %)
reg([person('night', nights)], 'waitlist'); reg([person('night', nights)], 'waitlist'); reg([person('day', [days[1]])], 'cancelled');
// Allergien selten, Zimmerwünsche manchmal (teils gegenseitig)
for (const a of ALLERGIES) { const p = pick(persons.filter(x => !x.allergies)); p.allergies = a; }
const singlesNight = regs.filter(g => g.persons.length === 1 && g.persons[0].stay === 'night').map(g => g.persons[0]);
for (let i = 0; i + 1 < singlesNight.length; i += 3) { const a = singlesNight[i], b = singlesNight[i + 1]; a.wish = b.first + ' ' + b.last; if (chance(0.6)) b.wish = a.first + ' ' + a.last; }
const lone = singlesNight.filter(p => !p.wish); if (lone[0]) lone[0].wish = 'gern mit Nichtschnarchern';

// Pinnwand: wer zugesagt und bezahlt hat (oder Helfer), ist verknüpft
const boardPeople = regs.filter(g => g.status === 'confirmed' && (g.paid || g.helper)).flatMap(g => g.persons);
const sql = [];
sql.push(`INSERT INTO settings (key, value) VALUES (${s(MARK)}, ${s(JSON.stringify({ createdMs: now, con: slug }))});`);
for (const p of boardPeople) {
  p.boardId = id();
  sql.push(`INSERT INTO people (id, con_id, name, name_key, nickname, pin_hash, pin_salt, email, created_ms, first_name, last_name) VALUES (${s(p.boardId)}, ${s(C)}, ${s(p.board)}, ${s(p.key)}, ${s(p.nickname)}, NULL, NULL, NULL, ${now}, ${s(p.first)}, ${s(p.last)});`);
}
for (const g of regs) {
  const paidMs = g.paid ? g.created + 3 * 864e5 : null, statusMs = g.status === 'pending' ? g.created : g.created + 864e5;
  sql.push(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, note, orga_note, amount, waived, paid_ms, paid_amount, invite_ok, consent_ms, created_ms, updated_ms, status_ms, access_sent_ms, helper)
    VALUES (${s(g.id)}, ${s(C)}, ${g.ref}, ${s(g.email)}, ${s('testdaten-' + hex(56))}, ${s(g.status)}, ${s(g.note)}, ${s(g.orgaNote)}, ${g.helper ? 0 : g.amount}, ${g.helper ? g.amount : 0}, ${paidMs ?? 'NULL'}, NULL, 0, ${g.created}, ${g.created}, ${statusMs}, ${statusMs}, ${g.paid || g.helper ? statusMs + 3 * 864e5 : 'NULL'}, ${g.helper ? 1 : 0});`);
  g.persons.forEach((p, i) => sql.push(`INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, nickname, email, stay, days, lodging_type_id, lodging_id, meals, diet, allergies, roommate_wish, person_id, minor, guardian, gender, smoker, helper)
    VALUES (${s(p.id)}, ${s(g.id)}, ${s(C)}, ${i}, ${s(p.first)}, ${s(p.last)}, ${s(p.nickname)}, NULL, ${s(p.stay)}, ${s(JSON.stringify(p.days))}, ${s(p.typeId)}, NULL, ${p.meals}, ${s(p.diet)}, ${s(p.allergies)}, ${s(p.wish)}, ${s(p.boardId ?? null)}, ${p.minor}, ${s(p.guardian)}, ${s(p.gender)}, ${s(p.smoker)}, ${g.helper ? 1 : 0});`));
}
// Tische: über alle Con-Tage, in den Räumen der Con, teils voll mit Warteliste
const GAMES = [['Azul', 4, 45], ['Die Burgen von Burgund', 4, 90], ['Flügelschlag', 5, 75], ['Brass: Birmingham', 4, 150], ['Codenames', 8, 30], ['Cascadia', 4, 45],
  ['Terraforming Mars', 5, 150], ['Kaskadia', 4, 45], ['Heat', 6, 60], ['Arche Nova', 4, 150], ['Just One', 7, 30], ['Spirit Island', 4, 120], ['Carcassonne', 5, 45], ['Dune: Imperium', 4, 120]];
// Mehrere Tische zur selben Zeit und innerhalb derselben Stunde (z. B. 17:00, 17:00, 17:30) – die Pinnwand fasst je volle Stunde zusammen
const SLOTS = { 0: ['19:30', '19:30', '20:00', '20:30'], 1: ['10:00', '10:00', '10:30', '14:00', '15:30', '17:00', '17:00', '17:30', '17:45', '20:00', '20:00', '20:15'],
  2: ['10:00', '10:00', '13:30', '16:00', '16:30', '20:00', '20:00', '20:30', '21:00'], 3: ['10:00', '10:00', '10:30'] };
const startMs = (day, clock) => { const [h, m] = clock.split(':').map(Number), [y, mo, d] = day.split('-').map(Number); return Date.UTC(y, mo - 1, d, h, m) - (mo >= 4 && mo <= 10 ? 2 : 1) * 3600e3; };
let gi = 0;
const tables = [];
days.forEach((day, di) => (SLOTS[Math.min(di, 3)] || []).forEach(clock => {
  if (di === days.length - 1 && clock > '11:00') return;
  const [game, max, dur] = GAMES[gi++ % GAMES.length], here = boardPeople.filter(p => p.stay === 'night' || p.days.includes(day));
  if (here.length < 3) return;
  const host = pick(here), others = here.filter(p => p !== host), fill = Math.min(others.length, Math.max(1, Math.round((max - 1) * (0.4 + rnd() * 0.7))));
  const t = { id: id(), day, clock, game, max, dur, host, room: rooms.length ? pick(rooms) : '', players: [], wait: [] };
  const shuffled = others.slice().sort(() => rnd() - 0.5);
  t.players = shuffled.slice(0, Math.min(fill, max - 1));
  if (t.players.length === max - 1 && chance(0.6)) t.wait = shuffled.slice(max - 1, max - 1 + 1 + Math.floor(rnd() * 2));
  tables.push(t);
}));
for (const t of tables) {
  const ms = startMs(t.day, t.clock);
  sql.push(`INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, extra, max_players, host_id, co_lead, description, status, created_ms)
    VALUES (${s(t.id)}, ${s(C)}, ${s(t.day)}, ${s(t.clock)}, ${ms}, ${t.dur}, ${s(t.game)}, ${s(t.room)}, '', ${t.max}, ${s(t.host.boardId)}, '', ${s(chance(0.4) ? 'Erklärung inklusive, Neulinge willkommen.' : '')}, 'open', ${now});`);
  sql.push(`INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (${s(id())}, ${s(t.id)}, ${s(t.host.boardId)}, 'player', '', 'self', ${now});`);
  t.players.forEach((p, i) => sql.push(`INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (${s(id())}, ${s(t.id)}, ${s(p.boardId)}, 'player', '', 'self', ${now + 1 + i});`));
  t.wait.forEach((p, i) => sql.push(`INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (${s(id())}, ${s(t.id)}, ${s(p.boardId)}, 'wait', '', 'self', ${now + 100 + i});`));
  sql.push(`INSERT INTO activity (con_id, table_id, action, person, actor, details, game, at_ms) VALUES (${s(C)}, ${s(t.id)}, 'eroeffnet', ${s(t.host.board)}, ${s(t.host.board)}, ${s(t.day + ' ' + t.clock + ' · ' + t.room + ' · ' + t.max + ' Plätze · spielt mit')}, ${s(t.game)}, ${now});`);
}
// Mitbringspiele, Interesse, Flohmarkt
const BRING = ['Root', 'Wingspan', 'Everdell', 'Scythe', 'Patchwork', 'Splendor', 'Hanabi', 'Ark Nova', 'Concordia', 'Orléans', 'Tzolk\'in', 'Great Western Trail', 'Paleo', 'Die Crew', 'Lost Ruins of Arnak', 'Mysterium'];
const bringers = boardPeople.slice().sort(() => rnd() - 0.5).slice(0, 7);
let bi = 0;
for (const p of bringers) for (let k = 0, n = 1 + Math.floor(rnd() * 3); k < n && bi < BRING.length; k++, bi++) {
  const title = BRING[bi];
  sql.push(`INSERT INTO brought_games (id, con_id, person_id, title, title_key, lendable, note, created_ms) VALUES (${s(id())}, ${s(C)}, ${s(p.boardId)}, ${s(title)}, ${s(nameKey(title))}, ${chance(0.5) ? 1 : 0}, ${s(chance(0.3) ? 'mit Erweiterung' : '')}, ${now});`);
  for (const fan of boardPeople.filter(x => x !== p && chance(0.12))) sql.push(`INSERT OR IGNORE INTO game_interest (con_id, title_key, person_id, created_ms) VALUES (${s(C)}, ${s(nameKey(title))}, ${s(fan.boardId)}, ${now});`);
}
const MARKET = [['Village (mit Erweiterung)', '20 €', 'gut'], ['Istanbul', '15 €', 'wie neu'], ['Kingdomino', '8 €', 'bespielt'], ['Pandemic Legacy S1', 'VB', 'gespielt, komplett'], ['Sleeves, 300 Stück', '5 €', 'neu'], ['Russian Railroads', 'Tausch', 'gut']];
const sellers = boardPeople.slice().sort(() => rnd() - 0.5);
if (sellers.length >= 7) MARKET.forEach(([title, price, cond], i) => {
  const seller = sellers[i % 4], status = i === 1 ? 'reserved' : i === 2 ? 'sold' : 'available', buyer = status === 'available' ? null : sellers[4 + i].boardId;
  sql.push(`INSERT INTO market_items (id, con_id, seller_id, title, price, condition, note, status, buyer_id, created_ms, updated_ms) VALUES (${s(id())}, ${s(C)}, ${s(seller.boardId)}, ${s(title)}, ${s(price)}, ${s(cond)}, '', ${s(status)}, ${s(buyer)}, ${now}, ${now});`);
});
sql.push(`UPDATE cons SET rev = rev + 1 WHERE id = ${s(C)};`);
run(sql.join('\n'));

const nightP = persons.filter(p => p.stay === 'night' && regs.find(g => g.persons.includes(p)).status !== 'waitlist').length;
console.log('Testdaten für ' + con.name + ': ' + regs.length + ' Anmeldungen mit ' + persons.length + ' Personen (' +
  regs.filter(g => g.status === 'confirmed').length + ' zugesagt, ' + regs.filter(g => g.status === 'pending').length + ' eingegangen, 2 Warteliste, 1 storniert).');
console.log('Übernachtung: ' + (usedNight + nightP) + ' von ' + nightCap + ' Plätzen (mit Eingegangenen); Tagesgäste je Tag: ' + days.map(d => d.slice(5) + ' ' + ((usedDay.get(d) || 0) + (dayTarget.get(d) || 0)) + '/' + dayCap).join(', ') + '.');
console.log('Pinnwand: ' + boardPeople.length + ' Personen, ' + tables.length + ' Tische, ' + bi + ' Mitbringspiele, ' + MARKET.length + ' Flohmarkt-Angebote.');
console.log(counts());
