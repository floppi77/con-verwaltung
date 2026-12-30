// @ts-ignore – reines JavaScript-Modul
import { RULES_DE } from '../../public/regeln-vorlage.js';
import { currency, symbol } from '../currency';
import type { Expense } from '../module/ausgaben/records';
import { DEMO_RECEIPT, DEMO_RECEIPT_HASH } from './bon-bild';
import { type DemoReceipt, type ReceiptLine, demoReceipt, demoTax } from './belege';
import { DEMO_PLAN, DEMO_PLAN_2, DEMO_SKETCH } from './raumplan-bild';
import type { Env } from '../env';
import { gameKey, nameKey } from '../rules';
import { datePlus, zonedMs } from '../tz';
import { sha256Hex } from '../crypto';
import { sealSecret } from '../mailsend';
import { defaultRegSettings } from '../module/anmeldung/registration';
import { BUILTINS } from '../module/pinnwand/quickpicks';

/**
 * Demo-Daten: eine laufende Con (gestern bis übermorgen – die Tage wandern mit, die Demo ist also immer „mitten in der Con“)
 * mit Anmeldungen, Zimmern, Spieltischen, Mitbringspielen, Wünschen, Flohmarkt und Mitteilungen, dazu ein Entwurf fürs nächste Mal.
 * Erzeugt nur Anweisungen (eine Batch = eine Abfrage, auch im kostenlosen Tarif); keine PIN-Hashes, damit es schnell geht.
 * E-Mails enden auf .invalid – an solche Adressen geht nie eine Mail.
 */
export const DEMO_SLUG = 'demo';
/** Pinnwand-Person des Demo-Admins: „Als Demo-Admin ausprobieren“ verbindet das Gerät damit (POST /api/demo/person). */
export const DEMO_PLAYER = { name: 'Demo-Admin', first: 'Demo', last: 'Admin' };
/** Fester Orga-Link der Demo: /c/demo?admin=<DEMO_ORGA_KEY> (die Demo ist ohnehin öffentlich). */
export const DEMO_ORGA_KEY = 'demo-orga-zum-ausprobieren';
/** Feste Küchen-Links der Demo: ohne und mit Namen (nur erfundene Personen). */
export const DEMO_KITCHEN_KEYS = [['demo-kueche-ohne-namen-ansehen', 'Küchenteam', 0], ['demo-kueche-mit-namen-ansehen', 'Küchenleitung', 1]] as const;
const TZ = 'Europe/Berlin';

/** Stand der Demo-Daten – erhöhen, wenn neue Funktionen Demo-Daten bekommen: Nach einem Update setzt sich die Demo dann beim
 *  nächsten Zeitplan-Lauf (alle 20 Minuten) von selbst neu auf, statt erst in der nächsten Nacht. */
export const DEMO_DATA_VERSION = '0.98.14';

/** Beleg als Base64 mit Prüfsumme, wie beim Hochladen */
async function receiptFile(r: DemoReceipt) {
  const bytes = demoReceipt(r);
  return { content: btoa(String.fromCharCode(...bytes)), hash: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>)), b => b.toString(16).padStart(2, '0')).join('') };
}
type DemoCost = Pick<Expense, 'category' | 'payee' | 'number' | 'date' | 'note' | 'amount'> & { status: 'paid' | 'open' | 'cancelled'; tax?: number; travel?: number; lines: ReceiptLine[]; kind?: DemoReceipt['kind']; photo?: boolean };
async function addCost(add: (sql: string, ...args: unknown[]) => void, conId: string, conName: string, now: number, c: DemoCost) {
  const id = crypto.randomUUID(), off = c.status === 'cancelled', paid = c.status === 'paid';
  const file = c.photo ? { content: DEMO_RECEIPT, hash: DEMO_RECEIPT_HASH } : await receiptFile({ ...c, open: c.status === 'open' });
  add(`INSERT INTO expenses (id,con_id,con_name,category,date,number,payee,note,amount,tax,travel,currency,paid_date,paid_recorded_ms,created_ms,cancelled_ms,cancel_reason,receipt,receipt_hash)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, conId, conName, c.category, c.date, c.number, c.payee, c.note, c.amount, c.tax ?? 0, c.travel ?? 0, currency(), paid ? c.date : '',
    paid ? now : null, now, off ? now : null, off ? 'Doppelt erfasst, nur MUSTER-A-09 zählt.' : '', c.photo ? 'jpg' : 'pdf', file.hash);
  add('INSERT INTO expense_files (expense_id,content) VALUES (?,?)', id, file.content);
}
/** Ausgaben der laufenden Demo-Con, jede mit Beleg. Die Helfer zahlen nichts; die Con zahlt für sie an die Herberge, die Küche und für die Anreise.
 *  Die Demo-Con berechnet keine Umsatzsteuer (Kleinunternehmer) und zieht keine Vorsteuer ab: „davon Umsatzsteuer“ bleibt leer, auch wenn sie auf dem Beleg steht. */
async function seedExpenses(add: (sql: string, ...args: unknown[]) => void, conId: string, today: string, now: number, team: string[]) {
  const at = (n: number) => datePlus(today, n), no = (n: string) => 'MUSTER-A-' + n, paid = 'paid' as const;
  const costs: DemoCost[] = [
    { number: no('01'), category: 'venue', payee: 'Jugendherberge Musterstadt', amount: 78000, date: at(-14), status: paid, travel: 60000, note: 'Saal und Gästezimmer, ohne die separat berechneten Helferzimmer.', lines: [['Gästezimmer mit Bettwäsche', 60000], ['Saal für vier Tage', 18000]] },
    { number: no('02'), category: 'insurance', payee: 'Muster-Assekuranz', amount: 4500, date: at(-10), status: paid, note: 'Veranstalterhaftpflicht für vier Tage.', lines: [['Veranstalterhaftpflicht für vier Tage', 4500]] },
    { number: no('03'), category: 'food', payee: 'Musterküche', amount: 24500, date: at(-4), status: paid, travel: 24500, note: 'Verpflegung der Gäste ohne Helferteam.', lines: [['Speisen für die Gäste, geliefert', 24500]] },
    { number: no('04'), category: 'materials', payee: 'Druckerei Spielstein', amount: 3750, date: at(-3), status: paid, note: 'Namensschilder und Tischpläne.', lines: [['Namensschilder', 1950], ['Tischpläne', 1800]] },
    { number: no('05'), category: 'helpers', payee: 'Jugendherberge Musterstadt', amount: 12000, date: at(-2), status: paid, note: `Helferzimmer für ${team.join(' und ')}: je drei Nächte, keine Teilnahmebeiträge.`, lines: team.map(n => ['Zimmer für ' + n + ', drei Nächte', 12000 / team.length]) },
    { number: no('06'), category: 'helpers', payee: 'Musterküche', amount: 4800, date: at(-1), status: paid, note: 'Verpflegung für zwei kostenlose Helfer, separat abgerechnet.', lines: [['Speisen für zwei Personen, geliefert', 4800]] },
    { number: no('07'), category: 'travel', payee: team[0], amount: 3600, date: at(0), status: paid, kind: 'trip', note: 'Helferfahrt zum Aufbau: Bahnticket erstattet.', lines: [['Bahnticket zum Aufbau', 3600]] },
    { number: no('08'), category: 'travel', payee: team[1], amount: 2400, date: at(-1), status: 'cancelled', kind: 'trip', note: 'Doppelt erfasste Fahrt zum Aufbau.', lines: [['Bus', 400], ['Regionalbahn', 2000]] },
    { number: no('09'), category: 'travel', payee: team[1], amount: 2400, date: at(-1), status: paid, kind: 'trip', note: 'Helferfahrt zum Aufbau: Bus und Regionalbahn erstattet.', lines: [['Bus', 400], ['Regionalbahn', 2000]] },
    { number: no('10'), category: 'other', payee: 'Hausservice Musterstadt', amount: 6500, date: at(0), status: 'open', note: 'Endreinigung nach der Con, Zahlung noch offen.', lines: [['Endreinigung von Saal und Küche', 6500]] },
    // Foto vom Musterbon: Empfänger, Nummer, Datum und Summe wie auf dem Bild
    ...(currency() === 'EUR' ? [{ number: '000123', category: 'food', payee: 'Markt Beispiel', amount: 1998, date: '2025-03-15', status: paid, photo: true, note: 'Einkauf im Supermarkt, Bon als Foto. Die Umsatzsteuer vom Bon (0,78 + 1,28 = 2,06 €) trägt nur ein, wer Vorsteuer abzieht. Die Demo-Con tut das nicht.', lines: [] } as DemoCost] : []),
    { number: 'Bon ' + today.split('-').reverse().join('.') + ' Nr. 1', category: 'food', payee: 'Bäckerei Krümelglück', amount: 1240, date: at(0), status: paid, kind: 'till', note: 'Brötchen fürs Frühstück. Auf dem Bon steht keine Nummer, deshalb das eigene Kürzel.', lines: [['25 Brötchen', 1000], ['3 Brezeln', 240]] },
  ];
  for (const c of costs) await addCost(add, conId, 'Demo-Con', now, c);
}

export async function demoSeed(env: Env, now = Date.now()): Promise<D1PreparedStatement[]> {
  const out: D1PreparedStatement[] = [];
  const add = (sql: string, ...v: unknown[]) => out.push(env.DB.prepare(sql).bind(...v));
  let seed = 2027;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const chance = (p: number) => rnd() < p;
  const id = () => crypto.randomUUID();
  // Räume und Tische behalten beim Zurücksetzen ihre Kennung: Wer die Pinnwand gerade offen hat, sieht weiter die Raumpläne (und Tisch-Links bleiben gültig)
  const fest = (kind: 'a' | 'b', i: number) => '00000000-0000-4000-8000-0000000' + kind + String(i + 1).padStart(4, '0');

  const today = new Date(now).toLocaleDateString('sv-SE', { timeZone: TZ });
  const days = [-1, 0, 1, 2].map(n => datePlus(today, n)), nights = days.slice(0, -1);
  const C = id(), C2 = id();
  // Essenszeiten mit Beginn und Ende (Essensplan „in einem Zeitraum“): zeigen die Infos, „Mein Plan“ und die Überschneidungs-Hinweise beim Mitspielen und Tisch eröffnen
  const essen: Record<string, Record<string, string>> = {};
  days.forEach((d, i) => { essen[d] = { ...(i ? { fruehstueck: '08:30–10:00', mittag: '12:30–13:30' } : {}), ...(i < 3 ? { abend: '18:30–19:30' } : {}) }; });
  // Automatisch löschen (läuft in der Demo nie – die Nacht setzt zurück): zeigt die Löschfristen im Datenschutztext
  const autoPurge = { sensitive: 3, messages: 14, regs: 90, board: 90 };
  // Essensplan (welche Mahlzeiten es gibt) und Speiseplan für zwei Abende
  const mealPlan = Object.fromEntries(days.map((d, i) => [d, [...(i ? ['fruehstueck', 'mittag'] : []), ...(i < 3 ? ['abend'] : [])]]));
  const menu = { [days[1]]: { abend: { normal: 'Gulasch mit Spätzle', veg: 'Pilzgulasch mit Spätzle', vegan: 'Linsen-Dal mit Reis' } },
    [days[2]]: { mittag: { normal: 'Lasagne', veg: 'Gemüselasagne', vegan: 'Gemüselasagne (vegan)' } } };
  // Tisch-Felder: Tisch aus der Liste, Schwierigkeit und „Ich erkläre die Regeln“ (Spielpartner finden)
  const settings = { theme: 'himmel-minze', boardClosed: false, tableFields: { spot: true, multiDayAll: true, level: true, explains: true, explainer: true, roomPlan: true }, essen, mealTimeMode: 'span', mealPlan, menu, autoPurge, printContact: 'Mia, Jonas oder Lea', place: 'Jugendherberge Musterstadt\nBurgweg 1\n12345 Musterstadt',
    boardRules: { text: RULES_DE, contact: 'orga@example.invalid (nur ein Beispiel)' },
    // Rechnungen: in der Demo eingeschaltet, alles ausdrücklich als MUSTER gekennzeichnet (Aussteller siehe unten)
    modules: { rechnung: true, ausgaben: true },
    // Die Aufteilung nach Leistung ruht ohne Umsatzsteuer; wer in der Demo „Mit Umsatzsteuer“ wählt, sieht sie gleich ausgefüllt
    rechnung: { variant: 'de', auto: 'confirm', approve: true, taxMode: 'none', taxRate: 19, nightRate: 7, margin: { rate: 19, stay: 2800, meals: 900 }, split: { night: { meals: { kind: 'fixed', amount: 1500, rate: 7, drinks: 3000, drinksRate: 19 } }, day: { meals: { kind: 'fixed', amount: 1200, rate: 7, drinks: 3000, drinksRate: 19 } } }, taxNote: 'MUSTER: Hier stünde z. B. der Hinweis „Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.“', dueDays: 14,
      intro: 'MUSTER-Rechnung mit erfundenen Daten. Bitte nichts überweisen. Vielen Dank für Ihre Anmeldung zur Demo-Con. Wir stellen Ihnen die Teilnahme wie folgt in Rechnung:', outro: 'Das ist nur ein Muster, damit du siehst, wie eine Rechnung aussieht.' } };
  add(`INSERT INTO cons (id, slug, name, subtitle, first_day, last_day, start_time, end_time, time_zone, status, settings, created_ms, rev)
       VALUES (?, ?, 'Demo-Con', 'Zum Ausprobieren, wird jede Nacht zurückgesetzt', ?, ?, '15:00', '14:00', ?, 'active', ?, ?, ?)`,
    C, DEMO_SLUG, days[0], days[3], TZ, JSON.stringify(settings), now, Math.floor(now / 1000)); // rev steigt mit jedem Zurücksetzen: offene Seiten übernehmen nur einen höheren Stand
  const summer = datePlus(today, 180);
  add(`INSERT INTO cons (id, slug, name, subtitle, first_day, last_day, start_time, end_time, time_zone, status, settings, created_ms, rev)
       VALUES (?, 'demo-sommer', 'Demo-Con Sommer', 'Entwurf fürs nächste Mal', ?, ?, '16:00', '14:00', ?, 'draft', '{}', ?, 1)`, C2, summer, datePlus(summer, 2), TZ, now);
  // Die Zimmer stehen noch nicht fest: Es zählt eine eingetragene Gesamtzahl
  add('INSERT OR REPLACE INTO reg_settings (con_id, data, updated_ms) VALUES (?, ?, ?)', C2, JSON.stringify({ ...defaultRegSettings({ slug: 'demo-sommer' }), overnight: true, nightPlaces: 40, dayGuests: true, maxDayGuests: 15 }), now);

  // Rechnungsaussteller der Demo (gilt für die Instanz; die Demo setzt ihn bei jedem Zurücksetzen neu): alles als MUSTER erkennbar
  add('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'land', JSON.stringify('DE'));
  add('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'rechtsform', JSON.stringify({ land: 'DE', form: 'ev', steuer: 'klein', gut: false, neu: { rechnung: true, datenschutz: false } }));
  add('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', 'rechnung_aussteller', JSON.stringify({ name: 'MUSTER – Demo-Verein e. V.', address: 'Musterweg 1\n12345 Musterstadt\nDeutschland', email: 'orga@demo-con.invalid', phone: '', website: '',
    taxNo: '00/000/00000 (Muster)', vatId: '', bank: 'Musterbank', iban: 'DE00 0000 0000 0000 0000 00', bic: 'MUSTDEXXXXX', footer: 'MUSTER – Demodaten, keine echte Rechnung', numberPrefix: 'MUSTER-{JJJJ}-' }));

  // Orga-Link (fester Schlüssel, siehe DEMO_ORGA_KEY)
  const enc = await sealSecret(env.SETUP_CODE, DEMO_ORGA_KEY, 'orga-link').catch(() => null);
  add('INSERT INTO orga_keys (key_hash, con_id, label, created_ms, key_enc) VALUES (?, ?, ?, ?, ?)', await sha256Hex(DEMO_ORGA_KEY), C, 'Demo-Orga', now, enc);
  for (const [k, label, names] of DEMO_KITCHEN_KEYS) add('INSERT INTO kitchen_keys (key_hash, con_id, label, names, created_ms, key_enc) VALUES (?, ?, ?, ?, ?, ?)', await sha256Hex(k), C, label, names, now, await sealSecret(env.SETUP_CODE, k, 'kuechen-link').catch(() => null));

  // Anmeldung: offen bis zum letzten Tag, Plätze vergibt die Orga, Verpflegung inklusive, zwei Tarife
  const rs = {
    ...defaultRegSettings({ slug: DEMO_SLUG }), enabled: true, closesAt: days[3] + ' 12:00', editUntil: days[3] + ' 12:00', maxDayGuests: 12, maxWaitlist: 6, refName: true, // Warteliste ist genau voll: Wer noch jemanden daraufsetzt, sieht die Warnung
    infoText: 'Willkommen zur Demo-Con! Hier kannst du alles ausprobieren: Anmeldungen, Zimmer, Tische. Jede Nacht wird alles zurückgesetzt.\n\n**Hier treffen wir uns:**\n{Con-Ort}',
    privacyText: 'Datenschutz (Beispiel für die Demo)\n\nWir speichern deine Anmeldung nur für die {Con} ({Con-Datum}). Fragen an orga@demo-con.invalid.\n\n• {Zahlungsdienste}\n\nWie lange wir speichern\n'
      + '• Sensible Angaben (Allergien, Ernährungsform, Bemerkung) löschen wir {Löschung sensible Daten}.\n• Private Nachrichten auf der Pinnwand löschen wir {Löschung Nachrichten}.\n'
      + '• Die übrigen Anmeldedaten löschen wir {Löschung Anmeldedaten}.\n• Pinnwand-Daten löschen wir {Löschung Pinnwand}.\n• Dein Pinnwand-Konto {Löschung Konten}\n\nDie Fristen setzt die App aus „Daten nach der Con“ ein.',
    paymentText: 'Bitte bezahle den Betrag bis eine Woche vor der Con (nur ein Beispiel, bitte nichts bezahlen, die Konten gibt es nicht).',
    payHolder: 'Demo-Verein', payIban: 'DE66 0000 0000 0000 0000 42', payBic: '',
    // Nur Adressen, die es nicht geben kann – ein PayPal.Me-Name würde zu einem echten Konto führen
    payPaypal: true, paypalTo: 'kasse@demo-con.invalid', payWero: true, weroTo: 'kasse@demo-con.invalid', payByCard: true, cardLink: 'https://zahlung.demo-con.invalid/karte', payOther: true, otherWays: [{ name: 'SEPA-Lastschrift', info: 'Das Mandat steht in der Zusage-Mail. Bitte unterschrieben zurückschicken.' }],
    wayDiscounts: { transfer: { kind: 'percent' as const, amount: 200 } }, // so fragt die Anmeldung nach der Zahlungsart
    meals: { offered: true, overnight: 'included' as const, dayGuests: 'optional' as const, veg: true, vegan: true, kitchenNote: 'Wir kochen mit Fleisch, vegetarisch und vegan. Glutenfrei geht nach Absprache. Spuren von Nüssen können wir nicht ausschließen.' },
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
  type P = { id: string; first: string; last: string; board: string; key: string; nick: string; stay: 'night' | 'day'; days: string[]; type: string | null; lodging: string | null; boardId?: string; tariff: string | null; helper?: boolean; roomGroup?: number; diet?: string };
  type G = { id: string; ref: number; persons: P[]; status: string; paid: boolean; helper: boolean; email: string; amount: number; waived: number; note: string };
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
  const priceOf = (p: P) => {
    const base = p.stay === 'night' ? p.days.length * TYPES[typeIds.indexOf(p.type!)].price : p.days.length * rs.prices.dayGuest;
    return p.tariff === 'kind' ? Math.round(base / 2) : p.tariff === 'verein' ? Math.max(0, base - 500 * p.days.length) : base;
  };
  const reg = (ps: P[], status: string) => {
    const amount = ps.reduce((a, p) => a + priceOf(p), 0);
    const email = (ps[0].first + '.' + ps[0].last).toLowerCase().replace(/ö/g, 'oe').replace(/[^a-z.]/g, '') + '@demo.invalid';
    const g: G = { id: id(), ref: ++ref, persons: ps, status, paid: false, helper: false, email, amount, waived: 0, note: chance(0.3) ? pick(NOTES) : '' };
    regs.push(g); return g;
  };
  const SIZES = [1, 2, 1, 3, 2, 1, 2, 1, 4, 1, 2, 1, 1, 2];
  SIZES.forEach((size, i) => {
    const pNights = i % 5 === 4 ? nights.slice(1) : nights, ps: P[] = [];
    const typeIdx = size >= 3 ? 2 : size === 2 ? 1 : i % 3 === 0 ? 0 : -1;
    for (let k = 0; k < size; k++) ps.push(person('night', pNights, typeIdx));
    if (size >= 3) { ps[size - 1].tariff = 'kind'; }
    if (i % 4 === 1) ps[0].tariff = 'verein';
    // Zimmeraufteilung zum Ausprobieren: ein Paar möchte getrennt wohnen, in der Vierergruppe wollen zwei zusammen
    if (i === 4) { ps[0].roomGroup = 1; ps[1].roomGroup = 2; }
    if (i === 8) { ps[0].roomGroup = 1; ps[1].roomGroup = 1; }
    reg(ps, 'x');
  });
  for (let i = 0; i < 7; i++) reg([person('day', i % 3 === 0 ? [days[1], days[2]] : [days[1 + (i % 2)]])], 'x');
  regs.forEach((g, i) => { g.status = i % 4 === 3 ? 'pending' : 'confirmed'; });
  const conf = regs.filter(g => g.status === 'confirmed');
  conf.forEach((g, i) => { g.paid = i % 5 !== 4; });
  // Helfer zahlen nichts; ihr regulärer Preis bleibt in waived für den Vergleich in der Finanzübersicht.
  const helpers = conf.filter(g => g.persons.length === 1 && g.persons[0].stay === 'night').slice(0, 2);
  helpers.forEach(g => { g.helper = true; g.persons[0].helper = true; g.waived = g.amount; g.amount = 0; g.paid = false; });
  await seedExpenses(add,C,today,now,helpers.map(g => g.persons[0].first+' '+g.persons[0].last));
  reg([person('night', nights)], 'waitlist'); reg([person('night', nights, 1)], 'waitlist'); reg([person('day', [days[2]])], 'cancelled');
  // Zimmer: Zugesagte mit Übernachtung bekommen ein Zimmer ihrer Art (Gruppen zusammen), ein paar bleiben offen
  for (const g of conf) {
    const ps = g.persons.filter(p => p.stay === 'night');
    if (!ps.length || chance(0.15)) continue;
    const taken: string[] = []; // wer getrennt wohnen möchte, bekommt je ein eigenes Zimmer
    for (const part of ps.some(p => p.roomGroup === 2) ? ps.map(p => [p]) : [ps]) {
      const room = lodg.find(l => l.type === part[0].type && l.left >= part.length && !taken.includes(l.id));
      if (room) { part.forEach(p => { p.lodging = room.id; }); room.left -= part.length; taken.push(room.id); }
    }
  }
  const boardPeople = conf.filter(g => g.paid || g.helper).flatMap(g => g.persons);
  // „Anmeldung bearbeiten“ zum Ausprobieren: eine bezahlte Übernachtung, die nach Absprache eine Nacht kürzer wird (ohne rnd())
  const shorter = conf.find(g => g.paid && !g.helper && g.persons.length === 1 && g.persons[0].stay === 'night' && g.persons[0].days.length > 1);
  if (shorter) shorter.note = 'Ich muss leider schon einen Tag früher nach Hause. Könnt ihr die letzte Nacht streichen?';
  for (const p of boardPeople) {
    p.boardId = id();
    add('INSERT INTO people (id, con_id, name, name_key, nickname, created_ms, first_name, last_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', p.boardId, C, p.board, p.key, p.nick, now, p.first, p.last);
  }
  // Die zweite Zahlung wird nach der Anzahlungsrechnung ergänzt. Die sechste bleibt zum Ausprobieren offen.
  const paid = conf.filter(g => g.paid && !g.helper && g.amount > 0);
  // Helfer je Person: eine Anmeldung zu zweit, nur die Begleitperson hilft und ist kostenlos dabei (hinter den Anmeldungen mit Rechnung)
  const mixed = paid.slice(6).find(g => g.persons.length === 2);
  if (mixed) { const p = mixed.persons[1]; p.helper = true; mixed.waived = priceOf(p); mixed.amount -= mixed.waived; }
  for (const g of regs) {
    const partial = g === paid[1] || g === paid[5];
    const created = now - Math.floor((3 + rnd() * 25) * 864e5), statusMs = created + 864e5, paidMs = g.paid ? created + 3 * 864e5 : null;
    add(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, note, orga_note, amount, waived, paid_ms, paid_amount, invite_ok, consent_ms, created_ms, updated_ms, status_ms, access_sent_ms, helper)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`,
      g.id, C, g.ref, g.email, 'demo-' + g.id, g.status, g.note, g.helper ? 'Hilft beim Auf- und Abbau.' : g === mixed ? mixed.persons[1].first + ' hilft beim Abbau und zahlt nichts, ' + mixed.persons[0].first + ' zahlt normal.' : g === shorter ? 'Abgesprochen, passt. Zum Ausprobieren: „Bearbeiten“, letzte Nacht abwählen, „Speichern und Hinweis schreiben“.' : '', g.amount, g.waived, paidMs, partial ? Math.floor(g.amount / 2) : null,
      created, created, created, g.status === 'pending' ? created : statusMs, g.paid || g.helper ? statusMs : null, g.helper ? 1 : 0);
    g.persons.forEach((p, i) => add(`INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, nickname, email, stay, days, lodging_type_id, lodging_id, meals, diet, allergies, roommate_wish, person_id, minor, guardian, gender, smoker, tariff_id, helper, room_group)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?)`,
      // jede zweite Begleitperson hat eine eigene Adresse: Ihr Zugang ginge direkt dorthin
      p.id, g.id, C, i, p.first, p.last, p.nick, i && g.ref % 2 && p.tariff !== 'kind' ? (p.first + '.' + p.last).toLowerCase().replace(/ö/g, 'oe').replace(/[^a-z.]/g, '') + '@demo.invalid' : null, p.stay, JSON.stringify(p.days), p.type, p.lodging, p.diet = chance(0.15) ? 'veg' : chance(0.06) ? 'vegan' : 'normal',
      chance(0.08) ? (g.ref % 2 ? 'Erdnüsse, Laktose' : 'Erdnüsse') : '', p.boardId ?? null, p.tariff === 'kind' ? 1 : 0, p.tariff === 'kind' ? g.persons[0].first + ' ' + g.persons[0].last : '',
      p.stay === 'night' ? (WOMEN.has(p.first) ? 'w' : 'm') : '', p.stay === 'night' ? (chance(0.15) ? 'ja' : 'nein') : '', p.tariff ?? '', p.helper ? 1 : 0, p.roomGroup ?? 0));
  }
  // Zugangs-Mails: alle verschickt, bis auf eine, deren Adresse der Mailanbieter abgelehnt hat (zum Ausprobieren von „Mail prüfen“)
  add('INSERT INTO access_mails (registrant_id, registration_id, sent_ms) SELECT r.id, g.id, g.access_sent_ms FROM registrants r JOIN registrations g ON g.id = r.registration_id WHERE g.con_id = ? AND g.access_sent_ms > 2', C);
  add(`UPDATE access_mails SET sent_ms = NULL, tries = 4 WHERE registrant_id = (SELECT r.id FROM registrants r JOIN registrations g ON g.id = r.registration_id
         WHERE g.con_id = ? AND g.status = 'confirmed' AND g.access_sent_ms > 2 AND r.sort = 1 AND r.email IS NOT NULL AND r.helper = 0 ORDER BY g.ref_no LIMIT 1)`, C);

  // Räume, Tische, Partien (jede Partie an einem freien Tisch)
  const ROOMS = ['Saal', 'Kaminzimmer', 'Wintergarten'], SPOTS = ['1', '2', '3', '4', '5', '6', 'Großer Tisch', '7', '8', '9', '10'];
  // Postausgang der Demo: eine Beispiel-Mail (Zusage an eine echte Demo-Anmeldung), damit „📬 Postausgang“ gleich etwas zeigt
  const mailTo = conf.find(g => !g.paid && !g.helper && g.amount > 0) || conf[0];
  if (mailTo) {
    const dd = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    const eur = (c: number) => (c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + symbol();
    const names = mailTo.persons.map(p => p.first + ' ' + p.last).join(', ');
    add('INSERT INTO demo_outbox (to_addr, subject, body, created_ms) VALUES (?, ?, ?, ?)', mailTo.email, 'Zusage: Deine Anmeldung zur Demo-Con (Nr. ' + mailTo.ref + ')',
      'Hallo ' + mailTo.persons[0].first + ',\n\nschön, dass du dabei bist! Deine Anmeldung zur Demo-Con ist bestätigt.\n\n'
      + 'Angemeldet: ' + names + '\nZeitraum: ' + dd(days[0]) + ' bis ' + dd(days[3]) + '\nBetrag: ' + eur(mailTo.amount) + '\n\n'
      + 'Bitte überweise den Betrag an: Demo-Verein, IBAN DE66 0000 0000 0000 0000 42 (nur ein Beispiel, bitte nichts überweisen).\n'
      + 'Verwendungszweck: Demo-Con Nr. ' + mailTo.ref + '\n\n'
      + 'Ändern oder stornieren kannst du deine Anmeldung über den Link aus deiner ersten Mail. Die Pinnwand mit allen Spieltischen findest du unter /c/' + DEMO_SLUG + '.\n\n'
      + 'Bis bald!\nDie Orga der Demo-Con\n\n'
      + '(Das ist eine Beispiel-Mail der Demo. Verschickt wird hier nichts, alle Mails landen in diesem Postausgang.)',
      now - 2 * 864e5);
  }
  const roomIds = ROOMS.map((_, i) => fest('a', i));
  ROOMS.forEach((r, i) => add('INSERT INTO rooms (id, con_id, name, name_key, hint, sort) VALUES (?, ?, ?, ?, ?, ?)', roomIds[i], C, r, nameKey(r), i === 2 ? 'ruhig' : '', i));
  // Saal als Raumskizze (im Editor bearbeitbar), Kaminzimmer als Foto mit sechs Tischen, Wintergarten ohne Plan.
  const SPOT_ROOM: Record<string, string> = { '1': 'Saal', '2': 'Saal', 'Großer Tisch': 'Saal', '3': 'Kaminzimmer', '4': 'Kaminzimmer', '7': 'Kaminzimmer', '8': 'Kaminzimmer', '9': 'Kaminzimmer', '10': 'Kaminzimmer', '5': 'Wintergarten', '6': 'Wintergarten' };
  // Saal: Mitte der Tische aus der Skizze (wie tableSpot in public/raumskizze.js: Rand 0,6 m um den Raum)
  const SK_W = DEMO_SKETCH.room.w + 1.2, SK_H = DEMO_SKETCH.room.h + 1.2;
  const fromSketch = (n: string): [number, number] => { const t = DEMO_SKETCH.items.find(i => i.t === 'table' && i.label === n)!;
    return [Math.round((t.x + 0.6) / SK_W * 10000) / 10000, Math.round((t.y + 0.6) / SK_H * 10000) / 10000]; };
  const XY: Record<string, [number, number]> = { '1': fromSketch('1'), '2': fromSketch('2'), 'Großer Tisch': fromSketch('Großer Tisch'),
    '3': [0.42, 0.59], '4': [0.16, 0.44], '7': [0.55, 0.41], '8': [0.34, 0.38], '9': [0.45, 0.355], '10': [0.615, 0.37] };
  const spotIds = new Map(SPOTS.map((s, i) => [s, fest('b', i)]));
  SPOTS.forEach((s, i) => add('INSERT INTO table_spots (id, con_id, name, name_key, hint, sort, room, x, y) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', spotIds.get(s), C, s, nameKey(s),
    s === 'Großer Tisch' ? 'bis 8 Personen' : '', i, SPOT_ROOM[s], XY[s]?.[0] ?? null, XY[s]?.[1] ?? null));
  const saalSketch = { ...DEMO_SKETCH, items: DEMO_SKETCH.items.map(i => i.t === 'table' ? { ...i, spot: spotIds.get(i.label!) ?? '' } : i) };
  add('INSERT INTO room_plans (con_id, room_id, image, type, w, h, rev, sketch) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', C, roomIds[0],
    Uint8Array.from(atob(DEMO_PLAN.b64), c => c.charCodeAt(0)), DEMO_PLAN.type, DEMO_PLAN.w, DEMO_PLAN.h, now, JSON.stringify(saalSketch));
  add('INSERT INTO room_plans (con_id, room_id, image, type, w, h, rev) VALUES (?, ?, ?, ?, ?, ?, ?)', C, roomIds[1],
    Uint8Array.from(atob(DEMO_PLAN_2.b64), c => c.charCodeAt(0)), DEMO_PLAN_2.type, DEMO_PLAN_2.w, DEMO_PLAN_2.h, now);
  const GAMES: [string, number, number][] = [['Azul', 4, 45], ['Die Burgen von Burgund', 4, 90], ['Flügelschlag', 5, 75], ['Brass: Birmingham', 4, 150], ['Codenames', 8, 30],
    ['Cascadia', 4, 45], ['Terraforming Mars', 5, 150], ['Heat', 6, 60], ['Arche Nova', 4, 150], ['Just One', 7, 30], ['Spirit Island', 4, 120], ['Carcassonne', 5, 45], ['Dune: Imperium', 4, 120]];
  const SLOTS: string[][] = [['19:30', '19:30', '20:00', '20:30'], ['10:00', '10:00', '10:30', '14:00', '15:30', '17:00', '17:00', '17:30', '20:00', '20:00', '20:15'],
    ['10:00', '10:00', '13:30', '16:00', '16:30', '20:00', '20:00', '20:30', '21:00'], ['10:00', '10:00', '10:30']];
  const LEVEL: Record<string, string> = { 'Azul': 'leicht', 'Codenames': 'leicht', 'Cascadia': 'leicht', 'Just One': 'leicht', 'Carcassonne': 'leicht', 'Die Burgen von Burgund': 'mittel',
    'Flügelschlag': 'mittel', 'Heat': 'mittel', 'Dune: Imperium': 'mittel', 'Brass: Birmingham': 'schwer', 'Terraforming Mars': 'schwer', 'Arche Nova': 'schwer', 'Spirit Island': 'schwer' };
  const tbl: { tid: string; day: string; start: number; game: string; max: number; host: typeof boardPeople[number]; players: typeof boardPeople; room: string; spot: string; dur: number; search: boolean }[] = [];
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
    const demoAzul = day === days[1] && game === 'Azul';
    const explains = chance(0.45) && !demoAzul;
    // jede zweite Partie ohne Erklärung sucht jemanden; bei jeder zweiten davon hat sich schon jemand gefunden (spielt nicht mit)
    const needs = demoAzul || (!explains && gi % 2 === 0), explainer = !demoAzul && needs && gi % 4 === 0 ? others[others.length - 1] : undefined;
    add(`INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, spot, extra, max_players, host_id, co_lead, description, status, created_ms, level, explains, explain_need, explainer_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, '', ?, 'open', ?, ?, ?, ?, ?)`, tid, C, day, clock, start, dur, game, room, spot, max, host.boardId,
      explains ? 'Erklärung inklusive, Neulinge willkommen.' : '', now, LEVEL[game] ?? '', explains ? 1 : 0, needs ? 1 : 0, explainer?.boardId ?? null);
    tbl.push({ tid, day, start, game, max, host, players, room, spot, dur, search: needs && !explainer });
    add("INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, 'player', '', 'self', ?)", id(), tid, host.boardId, now);
    players.forEach((p, i) => add("INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, 'player', '', 'self', ?)", id(), tid, p.boardId, now + 1 + i));
    wait.forEach((p, i) => add("INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, 'wait', '', 'self', ?)", id(), tid, p.boardId, now + 100 + i));
    add("INSERT INTO activity (con_id, table_id, action, person, actor, details, game, at_ms) VALUES (?, ?, 'eroeffnet', ?, ?, ?, ?, ?)",
      C, tid, host.board, host.board, [day + ' ' + clock, room, spot && 'Tisch ' + spot, max + ' Plätze · spielt mit'].filter(Boolean).join(' · '), game, now);
    if (explainer) add("INSERT INTO activity (con_id, table_id, action, person, actor, details, game, at_ms) VALUES (?, ?, 'erklaert', ?, ?, '', ?, ?)", C, tid, explainer.board, explainer.board, game, now);
  }));
  // Werwölfe von Düsterwald (Schnellauswahl): morgen Abend, der Ersteller leitet und spielt nicht mit. Nur wer da noch frei ist. Ohne rnd().
  {
    const day = days[2], start = zonedMs(day, '22:30', TZ), end = start + 60 * 60e3, tid = id(), w = BUILTINS.werwolf;
    const freeThen = boardPeople.filter(p => (p.stay === 'night' && p.days.includes(day)) && !tbl.some(t => t.start < end && t.start + t.dur * 60e3 > start && (t.host === p || t.players.includes(p))));
    const lead = freeThen[0], villagers = freeThen.slice(1, 11);
    if (lead) {
      add(`INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, spot, extra, max_players, host_id, co_lead, description, status, created_ms, level, explains)
           VALUES (?, ?, ?, '22:30', ?, 60, ?, 'Saal', '', '', ?, ?, '', ?, 'open', ?, 'leicht', 1)`, tid, C, day, start, w.title, w.maxPlayers, lead.boardId, w.description, now);
      villagers.forEach((p, i) => add("INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, 'player', ?, 'self', ?)", id(), tid, p.boardId, i === 1 ? 'Bin zum ersten Mal dabei' : '', now + 1 + i));
      add("INSERT INTO activity (con_id, table_id, action, person, actor, details, game, at_ms) VALUES (?, ?, 'eroeffnet', ?, ?, ?, ?, ?)", C, tid, lead.board, lead.board, day + ' 22:30 · Saal · ' + w.maxPlayers + ' Plätze', w.title, now);
      ([[lead, 'Wir spielen zwei bis drei kurze Runden. Wer neu ist: einfach dazusetzen!'], [villagers[0], 'Bin dabei! Spielen wir mit Seherin und Hexe?'],
        [lead, 'Ja, beide sind drin. Ab zwölf Leuten kommt noch Amor dazu.']] as [typeof lead | undefined, string][])
        .forEach(([p, text], j) => { if (p) add('INSERT INTO table_messages (id, table_id, person_id, text, created_ms) VALUES (?, ?, ?, ?, ?)', id(), tid, p.boardId, text, now - (75 - j * 12) * 60e3); });
    }
  }
  // Spielpartner: „Ich suche eine Runde“ – heute Abend, morgen und übermorgen; eine Person mit zwei Zeiten, zwei mit eigener Spielart
  const seekers: [number, number, string, string, string, string, string, number, number][] = [
    [3, 2, '10:00', '17:00', '["Koop","Familie"]', '', 'leicht', 1, 1], [3, 3, '10:00', '13:00', '["Familie"]', 'gern etwas Kurzes vor der Abreise', '', 1, 0],
    [5, 2, '14:00', '22:00', '["Strategie"]', '', 'schwer', 0, 0], [7, 1, '18:00', '23:30', '["Party","Kartenspiel"]', 'Bluffspiele', '', 0, 2],
    [9, 2, '19:00', '01:00', '["Strategie","Würfelspiel"]', 'Worker Placement', 'mittel', 0, 0]];
  seekers.forEach(([i, di, from, until, kinds, kindText, level, explain, extra]) => {
    const p = boardPeople[i]; if (!p) return;
    const f = zonedMs(days[di], from, TZ); let u = zonedMs(days[di], until, TZ); if (u <= f) u += 24 * 3600e3;
    add('INSERT INTO runde_gesucht (id, con_id, person_id, from_ms, until_ms, dur_min, kinds, kind_text, level, explain, extra, created_ms) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)',
      id(), C, p.boardId, f, u, kinds, kindText, level, explain, extra, now - 2 * 3600e3);
  });
  // … und eine Einladung: ein Tisch morgen in der Zeit der ersten Suchenden, mit freiem Platz
  const seeker0 = boardPeople[3], inv = seeker0 && tbl.find(t => t.day === days[2] && t.start >= zonedMs(days[2], '10:00', TZ) && t.start < zonedMs(days[2], '17:00', TZ)
    && t.players.length + 1 < t.max && t.host !== seeker0 && !t.players.includes(seeker0));
  if (inv) {
    add('INSERT INTO runde_einladung (table_id, person_id, con_id, at_ms) VALUES (?, ?, ?, ?)', inv.tid, seeker0.boardId, C, now - 3600e3);
    add('INSERT INTO direct_messages (id, con_id, from_id, to_id, topic, text, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?)', id(), C, inv.host.boardId, seeker0.boardId, 'Einladung: ' + inv.game,
      'Hast du Lust auf ' + inv.game + '? Morgen ' + new Date(inv.start).toLocaleTimeString('de-DE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) + ' · ' + [inv.room, inv.spot && 'Tisch ' + inv.spot].filter(Boolean).join(' · ')
        + ' – noch ' + (n => (n === 1 ? '1 Platz' : n + ' Plätze'))(inv.max - inv.players.length - 1) + ' frei. Auf der Pinnwand beim Tisch „Mitspielen“ tippen.', now - 3600e3);
  }
  // Tisch-Chats an den ersten Tischen von heute
  const CHAT = [['Ich bringe die Erweiterung mit, okay?', 'Klar, gern!'], ['Wir fangen pünktlich an, bitte 5 Minuten vorher da sein.', 'Bin schon im Raum.'],
    ['Kann jemand die Regeln erklären? Ich spiele es zum ersten Mal.', 'Mache ich, keine Sorge.']];
  tbl.filter(t => t.day === days[1] && t.players.length).slice(0, 3).forEach((t, k) => CHAT[k].forEach((text, j) =>
    add('INSERT INTO table_messages (id, table_id, person_id, text, created_ms) VALUES (?, ?, ?, ?, ?)', id(), t.tid, (j ? t.host : t.players[0]).boardId, text, now - (90 - k * 20 - j * 5) * 60e3)));
  // Eine offene Meldung zum Ansehen (Verwaltung › Pinnwand › Meldungen)
  const rep = tbl.filter(t => t.day === days[1] && t.players.length)[0];
  if (rep) add(`INSERT INTO reports (id, con_id, kind, target_id, excerpt, place, author_id, author_name, reason, text, reporter_name, reporter_email, created_ms) VALUES (?, ?, 'table', ?, ?, ?, ?, ?, 'spam', ?, ?, ?, ?)`,
    id(), C, rep.tid, rep.game, rep.day.slice(8) + '.' + rep.day.slice(5, 7) + '.', rep.host.boardId, rep.host.board, 'Nur ein Beispiel: So sieht eine Meldung aus.', 'Demo', 'demo-meldung@example.invalid', now - 40 * 60e3);
  // Angekommen (Check-in): Übernachtende mit Anreise gestern bis auf zwei Nachzügler, später Anreisende und Tagesgäste von heute,
  // sobald ihre Zeit vorbei ist. Nur Zugesagte, ohne rnd().
  let late = 0;
  conf.forEach(g => g.persons.forEach((p, i) => {
    const first = p.days[0];
    if (!first || first > days[1]) return;
    if (p.stay === 'night' && first === days[0] && late < 2 && (g.ref + i) % 7 === 3) { late++; return; }
    const at = zonedMs(first, p.stay === 'night' ? '15:00' : '10:00', TZ) + ((g.ref * 37 + i * 11) % 240) * 60e3;
    if (at <= now) add('UPDATE registrants SET checked_in_ms = ? WHERE id = ?', at, p.id);
  }));
  // Der Demo-Admin spielt mit: eigene Partien, Mitspielen, Warteliste, eine Suche, Favoriten, Spielnachrichten an.
  // Ohne rnd(), damit sich die übrigen Demo-Daten nicht verschieben.
  {
    const me = id(), seatAt = (tid: string, kind: 'player' | 'wait', k: number) =>
      add("INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, ?, '', 'self', ?)", id(), tid, me, kind, now + 500 + k);
    add('INSERT INTO people (id, con_id, name, name_key, nickname, created_ms, first_name, last_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      me, C, DEMO_PLAYER.name, nameKey(DEMO_PLAYER.name), '', now - 86400e3, DEMO_PLAYER.first, DEMO_PLAYER.last);
    const spotFor = (start: number, dur: number) => { const s = SPOTS.find(x => x !== 'Großer Tisch' && (busyUntil.get(x) ?? 0) <= start) ?? ''; if (s) busyUntil.set(s, start + dur * 60e3); return s; };
    // eigene Partien: gestern (vorbei), heute Abend und morgen Nachmittag (mit Regelerklärung)
    const OWN: [string, string, string, number, number, string, boolean][] = [[days[0], '21:00', 'Azul', 4, 45, 'leicht', false],
      [days[1], '21:30', 'Heat', 6, 60, 'mittel', false], [days[2], '14:30', 'Die Burgen von Burgund', 4, 90, 'mittel', true]];
    OWN.forEach(([day, clock, game, max, dur, level, explains], k) => {
      const tid = id(), start = zonedMs(day, clock, TZ), spot = spotFor(start, dur), room = spot ? SPOT_ROOM[spot] : 'Wintergarten';
      const others = boardPeople.filter(p => p.stay === 'night').slice(k * 3, k * 3 + (k === 2 ? 1 : 2));
      add(`INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, spot, extra, max_players, host_id, co_lead, description, status, created_ms, level, explains, explain_need)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, '', ?, 'open', ?, ?, ?, ?)`, tid, C, day, clock, start, dur, game, room, spot, max, me,
        explains ? 'Ich erkläre die Regeln, Neulinge willkommen.' : '', now - (3 - k) * 3600e3, level, explains ? 1 : 0, game === 'Heat' ? 1 : 0);
      seatAt(tid, 'player', k * 10);
      others.forEach((p, j) => add("INSERT INTO seats (id, table_id, person_id, kind, comment, via, created_ms) VALUES (?, ?, ?, 'player', '', 'self', ?)", id(), tid, p.boardId, now + 510 + k * 10 + j));
      add("INSERT INTO activity (con_id, table_id, action, person, actor, details, game, at_ms) VALUES (?, ?, 'eroeffnet', ?, ?, ?, ?, ?)",
        C, tid, DEMO_PLAYER.name, DEMO_PLAYER.name, [day + ' ' + clock, room, spot && 'Tisch ' + spot, max + ' Plätze · spielt mit'].filter(Boolean).join(' · '), game, now - (3 - k) * 3600e3);
      if (k === 1 && others[0]) add('INSERT INTO table_messages (id, table_id, person_id, text, created_ms) VALUES (?, ?, ?, ?, ?)', id(), tid, others[0].boardId, 'Bin dabei! Bringst du die Erweiterung mit?', now - 40 * 60e3);
      if (k === 2 && others[0]) [[others[0].boardId, 'Ich kenne das Spiel noch gar nicht. Ist das ein Problem?'], [me, 'Überhaupt nicht, ich erkläre alles in Ruhe.']]
        .forEach(([p, text], j) => add('INSERT INTO table_messages (id, table_id, person_id, text, created_ms) VALUES (?, ?, ?, ?, ?)', id(), tid, p, text, now - (55 - j * 9) * 60e3));
    });
    // Bei anderen mitspielen, aber vor der Regelerklärung bei Azul fertig sein.
    const azul = tbl.find(t => t.day === days[1] && t.game === 'Azul');
    const free = (t: typeof tbl[number]) => t.players.length + 1 < t.max;
    const join = [tbl.find(t => t.day === days[1] && t.start >= zonedMs(days[1], '17:00', TZ) && azul && t.start + t.dur * 60e3 <= azul.start && free(t)),
      tbl.find(t => t.day === days[2] && t.start < zonedMs(days[2], '12:00', TZ) && free(t))];
    join.forEach((t, k) => { if (t) { seatAt(t.tid, 'player', 40 + k); t.players.push({ boardId: me } as typeof boardPeople[number]); } });
    const full = tbl.find(t => t.day === days[2] && !free(t) && !join.includes(t));
    if (full) seatAt(full.tid, 'wait', 50);
    // Regeln erklären, ohne mitzuspielen: an einem Tisch, der noch jemanden sucht und in keine eigene Partie fällt – steht auch in „Mein Plan“
    const mine = [...OWN.map(([d, c, , , dur]) => [zonedMs(d, c, TZ), zonedMs(d, c, TZ) + dur * 60e3]), ...join.filter(t => !!t).map(t => [t!.start, t!.start + t!.dur * 60e3])];
    const teach = tbl.find(t => t.day === days[2] && t.search && t !== full && !join.includes(t) && !mine.some(([a, b]) => a < t.start + t.dur * 60e3 && b > t.start));
    for (const t of [azul, teach]) {
      if (!t) continue;
      add('UPDATE game_tables SET explainer_id = ? WHERE id = ?', me, t.tid);
      add("INSERT INTO activity (con_id, table_id, action, person, actor, details, game, at_ms) VALUES (?, ?, 'erklaert', ?, ?, '', ?, ?)", C, t.tid, DEMO_PLAYER.name, DEMO_PLAYER.name, t.game, now - 1200e3);
      t.search = false;
    }
    // Tisch-Chats an kommenden Partien (heute ab 19 Uhr, morgen, übermorgen): zuerst dort, wo der Demo-Admin mitspielt oder erklärt. Je Tisch ein Gespräch; H = Gastgeber, M = Mitspieler
    const TALK: Record<string, [('H' | 'M'), string][]> = {
      dabei: [['H', 'Ich baue eine Viertelstunde vorher auf, dann können wir pünktlich loslegen.'], ['M', 'Super, ich bringe Snacks mit!']],
      erklaert: [['H', 'Gute Nachricht: Jemand erklärt uns die Regeln!'], ['M', 'Klasse, dann traue ich mich auch.']],
      sucht: [['H', 'Kennt jemand die Regeln gut genug zum Erklären? Ich habe bisher nur ein Video gesehen.'], ['M', 'Leider nein, ich spiele es auch zum ersten Mal.'], ['H', 'Dann lasse ich „Regelerklärer benötigt“ an, vielleicht meldet sich noch jemand.']],
      voll: [['H', 'Wir sind komplett! Sagt bitte kurz Bescheid, falls ihr doch nicht könnt.'], ['M', 'Mache ich. Bin aber fest dabei.']] };
    const later = tbl.filter(t => t.start >= zonedMs(days[1], '19:00', TZ) && t.players.some(p => p.boardId !== me)), talked = new Set<string>();
    const talk = (t: typeof tbl[number] | undefined, kind: string, ago: number) => {
      if (!t || talked.has(t.tid)) return; talked.add(t.tid);
      const guest = t.players.find(p => p.boardId !== me); if (!guest) return;
      TALK[kind].forEach(([who, text], j) => add('INSERT INTO table_messages (id, table_id, person_id, text, created_ms) VALUES (?, ?, ?, ?, ?)', id(), t.tid, (who === 'H' ? t.host : guest).boardId, text, now - (ago - j * 7) * 60e3));
    };
    talk(azul, 'erklaert', 30); talk(teach, 'erklaert', 18); join.forEach((t, k) => talk(t, 'dabei', 150 + k * 25));
    later.filter(t => t.search).slice(0, 3).forEach((t, k) => talk(t, 'sucht', 200 + k * 35));
    later.filter(t => !free(t)).slice(0, 2).forEach((t, k) => talk(t, 'voll', 320 + k * 40));
    // Suche „Runde gesucht“: morgen 13–18 Uhr, Worker Placement, mittel, mit Regelerklärung (passend u. a. die eigene Burgund-Partie ausgenommen)
    add('INSERT INTO runde_gesucht (id, con_id, person_id, from_ms, until_ms, dur_min, kinds, kind_text, level, explain, extra, created_ms) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, 1, 0, ?)',
      id(), C, me, zonedMs(days[2], '13:00', TZ), zonedMs(days[2], '18:00', TZ), '["Strategie"]', 'Worker Placement', 'mittel', now - 3600e3);
    // Spielnachrichten an (Favorit neu/Platz frei, Erinnerung 30 Min.) und drei Favoriten
    add('INSERT INTO notify_prefs (person_id, con_id, fav_new, fav_free, remind_min, updated_ms) VALUES (?, ?, 1, 1, 30, ?)', me, C, now);
    ['Spirit Island', 'Arche Nova', 'Flügelschlag'].forEach(g => add('INSERT OR IGNORE INTO game_interest (con_id, title_key, person_id, created_ms) VALUES (?, ?, ?, ?)', C, gameKey(g), me, now));
    // eine Einladung zu einer passenden Partie in der Suchzeit, mit Direktnachricht
    const inv2 = tbl.find(t => t.day === days[2] && t.start >= zonedMs(days[2], '13:00', TZ) && t.start < zonedMs(days[2], '18:00', TZ) && free(t) && !t.players.some(p => p.boardId === me));
    if (inv2) {
      add('INSERT INTO runde_einladung (table_id, person_id, con_id, at_ms) VALUES (?, ?, ?, ?)', inv2.tid, me, C, now - 1800e3);
      add('INSERT INTO direct_messages (id, con_id, from_id, to_id, topic, text, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?)', id(), C, inv2.host.boardId, me, 'Einladung: ' + inv2.game,
        'Hast du Lust auf ' + inv2.game + '? Morgen ' + new Date(inv2.start).toLocaleTimeString('de-DE', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) + ' Uhr, es ist noch Platz. Auf der Pinnwand beim Tisch „Mitspielen“ tippen.', now - 1800e3);
    }
  }
  // Ein Dauerspiel über die ganze Con
  const bingo = id(), bingoHost = boardPeople[0];
  add(`INSERT INTO game_tables (id, con_id, day, clock, start_ms, duration_min, game, room, spot, extra, max_players, host_id, co_lead, description, status, created_ms, multi_day)
       VALUES (?, ?, ?, '18:00', ?, ?, 'Kennenlern-Bingo', 'Saal', '', '', 30, ?, '', 'Finde Leute, auf die die Felder passen. Auflösung am Sonntag beim Frühstück.', 'open', ?, 1)`,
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
  // Manche Spiele kommen mehrfach mit („2× mitgebracht“ in der Verwaltung und auf der Pinnwand)
  ([['Splendor', 1, true, ''], ['Splendor', 3, false, 'Duell-Ausgabe auch dabei'], ['Die Crew', 5, true, '']] as [string, number, boolean, string][]).forEach(([title, step, lend, note]) => {
    const p = bringers[(BRING.indexOf(title) + step) % bringers.length];
    add('INSERT INTO brought_games (id, con_id, person_id, title, title_key, lendable, note, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id(), C, p.boardId, title, gameKey(title), lend ? 1 : 0, note, now);
  });
  const WISHES: [string, number][] = [['Brass: Lancashire', 6], ['Gloomhaven: Die Pranken des Löwen', 4], ['Twilight Imperium', 3], ['Ticket to Ride Legacy', 2], ['Flamecraft', 1]];
  WISHES.forEach(([title, votes], i) => {
    const k = gameKey(title), fans = boardPeople.slice(i * 2, i * 2 + votes + 1);
    add('INSERT INTO game_wishes (con_id, title_key, title, person_id, created_ms) VALUES (?, ?, ?, ?, ?)', C, k, title, fans[0].boardId, now - i * 3600e3);
    fans.forEach(f => add('INSERT OR IGNORE INTO game_interest (con_id, title_key, person_id, created_ms) VALUES (?, ?, ?, ?)', C, k, f.boardId, now));
  });
  const MARKET: [string, string, string, string][] = [['Village (mit Erweiterung)', '20 ' + symbol(), 'gut', 'available'], ['Istanbul', '15 ' + symbol(), 'wie neu', 'reserved'], ['Kingdomino', '8 ' + symbol(), 'bespielt', 'sold'],
    ['Pandemic Legacy Season 1', 'VB', 'gespielt, komplett', 'available'], ['Sleeves, 300 Stück', '5 ' + symbol(), 'neu', 'available'], ['Russian Railroads', 'Tausch', 'gut', 'available']];
  MARKET.forEach(([title, price, cond, status], i) => {
    const mid = id(), seller = boardPeople[(i * 3) % boardPeople.length], buyer = boardPeople[(i * 3 + 1) % boardPeople.length];
    add(`INSERT INTO market_items (id, con_id, seller_id, title, price, condition, note, status, buyer_id, created_ms, updated_ms) VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?)`,
      mid, C, seller.boardId, title, price, cond, status, status === 'available' ? null : buyer.boardId, now, now);
    // Flohmarkt-Nachrichten: Anfrage und Antwort bei reserviert, eine offene Anfrage bei einem verfügbaren Angebot
    const chat: [typeof seller, string][] = status === 'reserved' ? [[buyer, 'Ich nehme es gern. Kann ich morgen beim Frühstück bar zahlen?'], [seller, 'Ja, passt. Ich lege es dir zurück.']]
      : i === 0 ? [[buyer, 'Ist die Erweiterung komplett? Dann würde ich es nehmen.']] : [];
    chat.forEach(([from, text], k) => add('INSERT INTO market_messages (id, item_id, buyer_id, from_id, text, created_ms) VALUES (?, ?, ?, ?, ?, ?)', id(), mid, buyer.boardId, from.boardId, text, now - (120 - k * 30) * 60e3));
  });
  // Direktnachrichten zwischen Teilnehmenden (Anlass wie auf der Pinnwand)
  const DM: [number, number, string, string][] = [[1, 2, 'Spiel: Root', 'Bringst du Root mit? Ich würde es gern mal ausprobieren.'], [2, 1, 'Spiel: Root', 'Ja, liegt im Kofferraum. Heute Abend?'],
    [4, 6, 'Runde gesucht', 'Wir sind morgen ab 14 Uhr zu dritt für Brass. Magst du dazukommen?']];
  DM.forEach(([a, b, topic, text], k) => { const fa = boardPeople[a], tb = boardPeople[b]; if (fa && tb) add('INSERT INTO direct_messages (id, con_id, from_id, to_id, topic, text, created_ms, read_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    id(), C, fa.boardId, tb.boardId, topic, text, now - (300 - k * 40) * 60e3, k < 2 ? now - (280 - k * 40) * 60e3 : null); });

  // Essen: Abfrage bei der Anmeldung (Abendessen am Anreisetag, Mittagessen am Abreisetag) mit Antworten, dazu Rückfragen auf der Pinnwand: Pizza statt Abendessen (gestern vorbei, morgen offen), Grillen zusätzlich, „Wer ist zum Frühstück da?“
  const qId = id(), qSlots = [[days[0], 'abend', 0.85], [days[3], 'mittag', 0.7]].map(([d, meal, share]) => ({ id: id(), day: d as string, meal: meal as string, share: share as number }));
  add('INSERT INTO meal_polls (id, con_id, title, active, open_from_ms, diets, note, created_ms, signup, edit_until_ms) VALUES (?, ?, ?, 1, 0, ?, ?, ?, 1, ?)',
    qId, C, 'Tag 1: Abendessen, Tag 4: Mittagessen', '', 'Manche kommen erst spät an oder reisen früher ab. So kocht die Küche nicht zu viel.', now - 30 * 864e5, zonedMs(days[2], '18:00', TZ));
  for (const sl of qSlots) add('INSERT INTO meal_slots (id, poll_id, day, meal, deadline_ms) VALUES (?, ?, ?, ?, ?)', sl.id, qId, sl.day, sl.meal, zonedMs(days[2], '18:00', TZ));
  regs.flatMap(g => g.persons).forEach((p, i) => {
    // wer an dem Tag da ist, hat geantwortet; Übernachtende sind auch am Abreisetag noch da
    const there = (d: string) => p.stay === 'night' ? p.days.includes(d) || p.days.includes(datePlus(d, -1)) : p.days.includes(d), asked = qSlots.filter(sl => there(sl.day));
    if (asked.length) add('UPDATE registrants SET meal_answers = ? WHERE id = ?', JSON.stringify(Object.fromEntries(asked.map(sl => [sl.id, (i % 7) / 7 < sl.share]))), p.id);
  });
  const pz = id(), pzSlots = [[days[0], zonedMs(days[0], '14:00', TZ)], [days[2], zonedMs(days[2], '12:00', TZ)]].map(([d, dl]) => ({ id: id(), day: d as string, dl: dl as number }));
  add('INSERT INTO meal_polls (id, con_id, title, active, open_from_ms, diets, note, created_ms, kind) VALUES (?, ?, ?, 1, 0, ?, ?, ?, \'statt\')',
    pz, C, 'Pizza statt Abendessen', 'veg,vegan', 'Wir bestellen gemeinsam beim Italiener um die Ecke. Wer lieber Pizza möchte, trägt sich ein.', now - 2 * 864e5);
  pzSlots.forEach(sl => add('INSERT INTO meal_slots (id, poll_id, day, meal, deadline_ms) VALUES (?, ?, ?, ?, ?)', sl.id, pz, sl.day, 'abend', sl.dl));
  boardPeople.filter(() => chance(0.35)).forEach((p, k) => {
    add('INSERT INTO meal_entries (poll_id, person_id, diet, note, updated_ms) VALUES (?, ?, ?, ?, ?)', pz, p.boardId, p.diet || 'normal', k === 2 ? 'ohne Oliven bitte' : '', now - 864e5);
    pzSlots.forEach((sl, j) => add('INSERT INTO ' + (j === 0 || chance(0.6) ? 'meal_choices' : 'meal_refusals') + ' (slot_id, person_id, created_ms) VALUES (?, ?, ?)', sl.id, p.boardId, now - 864e5));
  });
  const more = (title: string, note: string, kind: string, diets: string, d: string, meal: string, until: number, ago: number, share: number, yes: number) => {
    const pid = id(), sid = id();
    add('INSERT INTO meal_polls (id, con_id, title, active, open_from_ms, diets, note, created_ms, kind) VALUES (?, ?, ?, 1, 0, ?, ?, ?, ?)', pid, C, title, diets, note, now - ago, kind);
    add('INSERT INTO meal_slots (id, poll_id, day, meal, deadline_ms) VALUES (?, ?, ?, ?, ?)', sid, pid, d, meal, until);
    boardPeople.filter(p => (p.stay === 'night' || p.days.includes(d)) && chance(share)).forEach(p => {
      add('INSERT INTO meal_entries (poll_id, person_id, diet, note, updated_ms) VALUES (?, ?, ?, ?, ?)', pid, p.boardId, p.diet || 'normal', '', now - ago / 2);
      add('INSERT INTO ' + (chance(yes) ? 'meal_choices' : 'meal_refusals') + ' (slot_id, person_id, created_ms) VALUES (?, ?, ?)', sid, p.boardId, now - ago / 2);
    });
  };
  more('Grillen am Nachmittag', 'Wir werfen den Grill an, auch mit Gemüsespießen. Das Mittagessen gibt es trotzdem.', 'extra', 'veg,vegan', days[2], 'mittag', zonedMs(days[2], '11:00', TZ), 864e5, 0.5, 0.8);
  more('Frühstück am letzten Tag', 'Manche fahren schon ganz früh. Sag kurz Bescheid, damit wir nicht zu viel einkaufen.', 'mit', 'veg,vegan', days[3], 'fruehstueck', zonedMs(days[2], '20:00', TZ), 6 * 36e5, 0.4, 0.5);
  add('INSERT INTO messages (id, con_id, text, created_ms) VALUES (?, ?, ?, ?)', id(), C, 'Willkommen zur Demo-Con! 🎲 Schau dich in Ruhe um, jede Nacht wird alles zurückgesetzt.', now - 7200e3);
  add('INSERT INTO messages (id, con_id, text, created_ms) VALUES (?, ?, ?, ?)', id(), C, 'Das Abendessen gibt es heute um 18:30 im Wintergarten.', now - 1800e3);
  // Programm der Orga: steht in Infos, „Mein Plan“ und im Kalender-Abo
  const prog = (d: string, from: string, to: string, title: string, room: string, note: string) => {
    const s = zonedMs(d, from, TZ); let e = zonedMs(d, to, TZ); if (e <= s) e = zonedMs(datePlus(d, 1), to, TZ);
    add('INSERT INTO programme (id, con_id, title, day, start_ms, end_ms, room, note, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', id(), C, title, d, s, e, room, note, now);
  };
  prog(days[0], '17:00', '17:30', 'Begrüßung', 'Saal', 'Kurz das Wichtigste: Räume, Essen, Pinnwand');
  prog(days[1], '20:00', '22:00', 'Kneipenquiz', 'Wintergarten', 'Teams bis 6 Personen, Anmeldung am Orga-Tisch');
  prog(days[2], '10:00', '13:00', 'Azul-Turnier', 'Saal', '');
  prog(days[2], '23:00', '01:00', 'Werwolf-Nacht', 'Keller', '');
  // Kennzahlen zweier früherer Cons (Daten schon gelöscht) – zeigen Startseite › Einstellungen › Kennzahlen und den Vergleich
  const pastCon = (key: string, name: string, back: number, f: number) => {
    const past = datePlus(today, -back), pd = [0, 1, 2, 3].map(n => datePlus(past, n)), n = (x: number) => Math.round(x * f);
    const heat: Record<string, number> = {};
    pd.slice(0, 3).forEach((d, i) => { for (let h = 10; h < 24; h++) heat[d + ' ' + h] = n((h >= 14 && h <= 21 ? 30 : 12) * (i === 1 ? 1.3 : 1) + (h % 3) * 2); });
    const ms = now - (back - 65) * 864e5;
    add(`INSERT INTO con_kennzahlen (con_id, con_name, slug, first_day, last_day, time_zone, regs, regs_ms, board, board_ms, updated_ms) VALUES (?, ?, ?, ?, ?, 'Europe/Berlin', ?, ?, ?, ?, ?)`,
      key, name, key, pd[0], pd[3], JSON.stringify({ v: 2, persons: n(64), overnight: n(51), dayGuests: n(13), registrations: n(41), beds: n(56) + 4, roomUse: f < 0.33 ? 82 : 87,
        status: { confirmed: { regs: n(41) - 3, persons: n(64) }, pending: { regs: 0, persons: 0 }, waitlist: { regs: 1, persons: 2 }, cancelled: { regs: 2, persons: 3 } },
        paid: { due: n(41) - 5, paid: n(41) - 6 }, invites: { sent: n(90), reminded: n(38), registered: n(31), confirmed: n(29) },
        perDay: Object.fromEntries(pd.map((d, i) => [d, n([38, 60, 58, 44][i])])), perWeek: [4, 6, 3, 5, 9, 2, 0, 1, 7, '<3'].map(x => typeof x === 'number' && x >= 3 ? n(x) : x) }), ms,
      JSON.stringify({ v: 2, offered: n(690), minutes: n(14200), personMinutes: n(57400), longest: { game: 'Twilight Imperium', minutes: 420 }, biggest: { game: 'Kneipenquiz', players: n(48) }, gameCount: n(68), tables: n(142), withPlayers: n(137), full: n(96), seats: n(571), people: n(63), heat, rooms: { Saal: n(96.5), Wintergarten: n(61), Kaminzimmer: n(38.5) },
        games: [{ game: 'Kneipenquiz', tables: 4, players: n(48), want: 0 }, { game: 'Azul', tables: n(9), players: n(21), want: 6 }, { game: 'Clocktower', tables: 3, players: n(30), want: 11 },
          { game: 'Cascadia', tables: n(7), players: n(17), want: 4 }, { game: 'Ark Nova', tables: n(5), players: n(12), want: 9 }, { game: 'Splendor', tables: n(6), players: n(14), want: '<3' }],
        waitlist: { joined: n(38), promoted: n(21), longest: 5 } }), ms, ms);
  };
  // Änderungshistorie (Verwaltung › Con › Änderungshistorie): drei Einstellungen mit Vorher/Nachher – „nachher“ ist der jetzige Stand,
  // „Wiederherstellen“ geht also ohne Rückfrage
  const hist = (hAgo: number, kind: string, actor: string, area: string, action: string, detail: string, before: object, after: object) =>
    add(`INSERT INTO audit_log (ms, actor_kind, actor, con_id, con_name, area, action, detail, undo) VALUES (?, ?, ?, ?, 'Demo-Con', ?, ?, ?, ?)`,
      now - hAgo * 3600e3, kind, actor, C, area, action, detail, JSON.stringify({ kind: area === 'Pinnwand' ? 'places' : 'con', before, after }));
  hist(50, 'orga', 'Orga-Link „Theke“', 'Con', 'Con-Einstellungen gespeichert', 'Untertitel: „Zum Ausprobieren“ → „Zum Ausprobieren, wird jede Nacht zurückgesetzt“',
    { 'col.subtitle': 'Zum Ausprobieren' }, { 'col.subtitle': 'Zum Ausprobieren, wird jede Nacht zurückgesetzt' });
  const rooms = (hint3: string) => ROOMS.map((r, i) => ({ id: roomIds[i], name: r, hint: i === 2 ? hint3 : '' }));
  hist(26, 'admin', 'mia', 'Pinnwand', 'Raumliste gespeichert', '', { rooms: rooms('') }, { rooms: rooms('ruhig') });
  hist(3, 'orga', 'Orga-Link „Küche“', 'Con', 'Con-Einstellungen gespeichert', 'Ansprechpersonen (Aushang): „Mia oder Jonas“ → „Mia, Jonas oder Lea“',
    { 'set.printContact': 'Mia oder Jonas' }, { 'set.printContact': 'Mia, Jonas oder Lea' });

  // Statistiken › Mails: verschickte Mails der letzten Monate je Con und Art (nur Zahlen), davor die Startzeile „ab da gezählt“
  const mails = (con: string, kind: string, ago: number, n: number) => add('INSERT INTO mail_stats (day, con_id, kind, n) VALUES (?, ?, ?, ?) ON CONFLICT(day, con_id, kind) DO UPDATE SET n = n + excluded.n', datePlus(today, -ago), con, kind, n);
  mails('', 'start', 830, 0);
  // [Con, Tage von heute bis zum Con-Beginn zurück, Größe]
  ([['demo-vor-zwei-jahren', 730, 0.7], ['demo-vorjahr', 365, 0.85], ['demo-spieletag', 180, 0.3], [C, 1, 1]] as [string, number, number][]).forEach(([con, start, f]) => {
    ([['einladung', 90, 38], ['einladung', 89, 24], ['anmeldung', 75, 14], ['anmeldung', 52, 9], ['zusage', 48, 21], ['erinnerung', 34, 17], ['anmeldung', 27, 8], ['rechnung', 21, 6], ['zugang', 14, 23], ['rundmail', 8, 41], ['rundmail', 2, 39], ['auskunft', -12, 1]] as [string, number, number][])
      .forEach(([kind, before, n]) => { if (start + before >= 0) mails(con, kind, start + before, Math.max(1, Math.round(n * f))); });
  });
  [3, 40, 95, 160, 250, 330].forEach((ago, i) => mails('', 'sonstige', ago, 1 + i % 3));

  // passend zur Größe der Demo-Con: langsam gewachsen
  pastCon('demo-vorjahr', 'Demo-Con (Vorjahr)', 365, 0.36);
  pastCon('demo-vor-zwei-jahren', 'Demo-Con (vor zwei Jahren)', 730, 0.3);
  // Einnahmen und Ausgaben früherer Cons: füllen „Gewinn & Verlust“ (Kalender- und Geschäftsjahr) und „Daten für die Steuer“.
  // Das Vorjahr endet mit einem kleinen Gewinn und einer Rückzahlung, das Jahr davor mit einem Verlust.
  const pastMoney = async (key: string, name: string, back: number, paid: number[], refund: number, costs: [Expense['category'], string, number, number, string][], vat = false) => {
    const first = datePlus(today, -back), noon = (d: string) => zonedMs(d, '12:00', TZ);
    paid.forEach((amount, i) => {
      const p = regs[i % regs.length].persons[0], back2 = i === refund ? noon(datePlus(first, -9)) : null;
      add('INSERT INTO payment_records (id, con_id, con_name, ref, name, amount, paid_ms, refund_ms, refund_amount, created_ms, currency) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id(), key, name, 'DEMO-' + String(i + 1).padStart(4, '0'), p.first + ' ' + p.last, amount, noon(datePlus(first, -75 + i * 4)), back2, back2 ? amount : null, now, currency());
    });
    for (const [i, [category, payee, amount, offset, what]] of costs.entries()) {
      const date = datePlus(first, offset);
      await addCost(add, key, name, now, { category, payee, amount, date, number: 'MUSTER-' + date.slice(0, 4) + '-' + String(i + 1).padStart(2, '0'), note: '', status: 'paid', lines: [[what, amount]],
        kind: category === 'vat' ? 'tax' : category === 'travel' ? 'trip' : 'invoice', tax: vat ? demoTax(payee, amount) : 0 });
    }
  };
  await pastMoney('demo-vorjahr', 'Demo-Con (Vorjahr)', 365, [16800, 8400, 17600, 9200, 8400, 16800, 5400, 18400, 8400, 9200, 16800, 8400, 17600, 5400, 9200], 8,
    [['venue', 'Jugendherberge Musterstadt', 86000, -12, 'Saal und Gästezimmer'], ['food', 'Musterküche', 38500, 2, 'Speisen für die Gäste, geliefert'], ['helpers', 'Jugendherberge Musterstadt', 9600, 3, 'Zimmer für das Helferteam'], ['travel', 'Fahrtkosten Helferteam', 5200, 3, 'Fahrten des Helferteams'], ['insurance', 'Muster-Assekuranz', 4500, -40, 'Veranstalterhaftpflicht für vier Tage'], ['materials', 'Druckerei Spielstein', 3900, -6, 'Namensschilder und Tischpläne']]);
  await pastMoney('demo-vor-zwei-jahren', 'Demo-Con (vor zwei Jahren)', 730, [15600, 7800, 7800, 16200, 8600, 15600, 7800, 4900, 16200, 7800, 8600, 7800], -1,
    [['venue', 'Jugendherberge Musterstadt', 82000, -10, 'Saal und Gästezimmer'], ['food', 'Musterküche', 34200, 2, 'Speisen für die Gäste, geliefert'], ['materials', 'Spieleladen Würfelglück', 11800, -20, 'Spiele für die Spielesammlung'], ['insurance', 'Muster-Assekuranz', 4300, -38, 'Veranstalterhaftpflicht für vier Tage']]);
  // … und ein eintägiger Spieletag im letzten halben Jahr: So zeigt ein Jahr mehrere Cons nebeneinander. Er hat 19 % Umsatzsteuer
  // berechnet und Vorsteuer gezahlt – damit zeigt die Einnahmenüberschussrechnung (EÜR) auch die Steuerzeilen.
  await pastMoney('demo-spieletag', 'Demo-Spieletag', 180, [1500, 1500, 3000, 1500, 4500, 1500, 3000, 1500, 1500, 3000, 1500], -1,
    [['venue', 'Bürgerhaus Musterstadt', 12000, -8, 'Saalmiete für einen Tag'], ['food', 'Bäckerei Musterkorn', 4600, 0, 'Brötchen und Kuchen'], ['materials', 'Druckerei Spielstein', 1450, -5, 'Aushänge und Tischpläne'], ...(currency() === 'EUR' ? [['vat', 'Finanzamt Musterstadt', 3295, 40, 'Umsatzsteuer für den Spieletag'] as [Expense['category'], string, number, number, string]] : [])], true);

  // Warteliste mit mehreren Personen: zum Umsortieren mit dem Griff (Anmeldungen › Warteliste)
  ([[['Paula', 'Krämer']], [['Robin', 'Stein'], ['Kim', 'Stein']], [['Levin', 'Ott']]] as [string, string][][]).forEach((ps, i) => {
    const gid = id(), at = now - (9 - i * 3) * 864e5 - i * 37e5, type = Math.min(1, ps.length - 1);
    add(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, note, amount, invite_ok, consent_ms, created_ms, updated_ms, status_ms) VALUES (?, ?, ?, ?, ?, 'waitlist', ?, ?, 0, ?, ?, ?, ?)`,
      gid, C, ref + 1 + i, (ps[0][0] + '.' + ps[0][1]).toLowerCase().replace('ä', 'ae') + '@demo.invalid', 'demo-' + gid, i === 1 ? 'Wir kommen gern auch kurzfristig.' : '', ps.length * nights.length * TYPES[type].price, at, at, at, at + 36e5);
    ps.forEach((p, k) => add(`INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, stay, days, lodging_type_id, meals, diet, allergies, roommate_wish) VALUES (?, ?, ?, ?, ?, ?, 'night', ?, ?, 1, 'normal', '', '')`,
      id(), gid, C, k, p[0], p[1], JSON.stringify(nights), typeIds[type]));
  });

  // Papierkorb (Anmeldungen › Mehr Filter › Papierkorb): eine versehentlich gelöschte Anmeldung zum Zurückholen
  const lost = id(), lostAt = now - 6 * 864e5;
  add('INSERT INTO trash (id, con_id, label, data, deleted_ms, deleted_by) VALUES (?, ?, ?, ?, ?, ?)', lost, C, 'DEMO-' + String(ref + 4).padStart(4, '0') + ' · Finn Sandmann', JSON.stringify({
    registrations: [{ id: lost, con_id: C, ref_no: ref + 4, email: 'finn.sandmann@demo.invalid', token_hash: 'demo-' + lost, status: 'pending', note: 'Komme mit dem Zug.', amount: nights.length * TYPES[1].price, invite_ok: 0,
      consent_ms: lostAt, created_ms: lostAt, updated_ms: lostAt, status_ms: lostAt }],
    registrants: [{ id: id(), registration_id: lost, con_id: C, sort: 0, first_name: 'Finn', last_name: 'Sandmann', stay: 'night', days: JSON.stringify(nights), lodging_type_id: typeIds[1], meals: 1, diet: 'normal', allergies: '', roommate_wish: '' }],
  }), now - 5 * 3600e3, 'Admin');

  // Frühere Cons im Archiv: Anmeldungen sind schon gelöscht, übrig sind nur Name und E-Mail von allen, die wieder eingeladen werden möchten
  // (Stand wie nach „Daten nach der Con“). Füllt Einladungen › „Teilnehmende früherer Cons einladen“; Geld und Kennzahlen stehen oben getrennt.
  const GUESTS: [string, string][] = [['Hannah', 'Wolf'], ['Moritz', 'Adler'], ['Selma', 'Yildiz'], ['Oskar', 'Lindner'], ['Carla', 'Neumann'], ['Tarek', 'Haddad'], ['Ida', 'Sommer'], ['Bruno', 'Keller'],
    ['Nele', 'Petersen'], ['Anton', 'Vogt'], ['Mira', 'Schuster'], ['Kasper', 'Brandt'], ['Leonie', 'Roth'], ['Samuel', 'Fuchs'], ['Greta', 'Winkler'], ['Yusuf', 'Aydin'], ['Pia', 'Lorenz'], ['Henri', 'Busch']];
  const mail = (f: string, l: string) => (f + '.' + l).toLowerCase() + '@demo.invalid';
  // zwei aus der laufenden Demo-Con waren schon früher dabei: Sie werden beim Einladen übersprungen
  const known = conf.slice(0, 2).map(g => ({ f: g.persons[0].first, l: g.persons[0].last, m: g.email }));
  const pastInvites = (key: string, name: string, back: number, length: number, who: number[], knownN: number) => {
    const first = datePlus(today, -back), over = now - (back - 10) * 864e5;
    add(`INSERT INTO cons (id, slug, name, subtitle, first_day, last_day, start_time, end_time, time_zone, status, settings, created_ms, rev, archived_ms)
         VALUES (?, ?, ?, 'Vorbei, nur noch im Archiv', ?, ?, '15:00', '14:00', ?, 'archived', ?, ?, 1, ?)`, key, key, name, first, datePlus(first, length - 1), TZ,
      JSON.stringify(key === 'demo-spieletag' && currency() === 'EUR' ? { rechnung: { taxMode: 'rate', taxRate: 19 } } : {}), over - 120 * 864e5, over);
    add('INSERT OR REPLACE INTO reg_settings (con_id, data, updated_ms) VALUES (?, ?, ?)', key, JSON.stringify({ enabled: false, purgedMs: over + 80 * 864e5 }), over + 80 * 864e5);
    [...known.slice(0, knownN), ...who.map(i => ({ f: GUESTS[i][0], l: GUESTS[i][1], m: mail(...GUESTS[i]) }))].forEach((p, i) => {
      const rid = id(), at = over - (100 - i) * 864e5;
      add(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, note, orga_note, amount, invite_ok, consent_ms, created_ms, updated_ms, status_ms, access_sent_ms)
           VALUES (?, ?, ?, ?, ?, 'purged', '', '', 0, 1, ?, ?, ?, ?, 2)`, rid, key, i + 1, p.m, 'geloescht:' + rid, at, at, over + 80 * 864e5, at);
      add(`INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, stay, days, meals, diet, allergies, roommate_wish) VALUES (?, ?, ?, 0, ?, ?, 'night', '[]', 0, 'normal', '', '')`, id(), rid, key, p.f, p.l);
    });
  };
  // Einige waren mehrmals dabei: „Alle früheren Cons“ lädt sie trotzdem nur einmal ein
  pastInvites('demo-spieletag', 'Demo-Spieletag', 180, 1, [0, 1, 2, 3, 12, 13], 1);
  pastInvites('demo-vorjahr', 'Demo-Con (Vorjahr)', 365, 4, [0, 1, 4, 5, 6, 7, 8, 9, 14], 2);
  pastInvites('demo-vor-zwei-jahren', 'Demo-Con (vor zwei Jahren)', 730, 4, [0, 4, 5, 10, 11, 15], 0);
  // Einladungsliste aus einer ganz gelöschten Con, und eine Person, die keine Einladungen mehr möchte
  for (const i of [16, 17]) add('INSERT INTO invite_contacts (email, first_name, last_name, source_con, consent_ms, updated_ms) VALUES (?, ?, ?, ?, ?, ?)', mail(...GUESTS[i]), GUESTS[i][0], GUESTS[i][1], 'Demo-Con (gelöscht)', now - 1100 * 864e5, now - 900 * 864e5);
  add('INSERT INTO invite_optout (email, created_ms) VALUES (?, ?)', mail(...GUESTS[9]), now - 200 * 864e5);
  return out;
}
