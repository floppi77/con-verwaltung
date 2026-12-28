import { money } from './currency';
import type { Env } from './env';
import { ApiError, json, readBody } from './http';
import { type ConRow, requireOrga, settingsOf } from './con';
import { line, multiline } from './rules';
import { plain } from './richtext';
import type { RegSettings } from './module/anmeldung/registration';
import { accountIn, addedTax, euro as euroDe, loadRegSettings, mealRule, singleNightPrice } from './module/anmeldung/registration';
import { type Lang, defaultLang, t, tf } from './i18n/i18n';
import { type Step, autoOf } from './purge';
import { accountPurgeText, accountPurgeYears } from './module/konten/frist';
import { privacyValues } from './datenschutz-werte';
import { accountOf, accountRows, payCard, payImageNote } from './girocode';
// @ts-ignore – reines JavaScript-Modul
import { withoutPayLines } from '../public/konto.js';
import { amountLinks, onlyTransfer, payWays, wayText, waysIn } from './zahlwege';
import { rules } from './land';
import englishNames from './i18n/placeholders.json';
// @ts-ignore – reines JavaScript-Modul (auch im Browser)
import { rateText } from '../public/steuer.js';

/**
 * Platzhalter für Rundmails und Einladungen ({Vorname}, {Con-Datum} …) und gespeicherte Textbausteine.
 * Vor dem Versand wird geprüft: unbekannte Platzhalter und leere Werte (z. B. kein Anmeldeschluss eingetragen,
 * Adresse ohne Vornamen) verhindern den Versand mit einer klaren Meldung – es geht keine halbe Mail raus.
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
/** rundmail, einladung; zusage (Zusage mit Zahlungsaufforderung) und warteliste (Absage mit Wartelistenplatz) aus der Anmeldeliste;
 *  seite = Texte der Anmeldung – nur in der Zahlungsinfo ist die persönliche Referenz erlaubt. */
export type Kind = 'rundmail' | 'einladung' | 'zusage' | 'warteliste' | 'seite';
/** Arten mit Textbausteinen (Mails) */
export const KINDS: Kind[] = ['rundmail', 'einladung', 'zusage', 'warteliste'];

/** optional: darf leer sein (Stelle trifft nicht zu) – dann fällt der Satzteil weg, keine Warnung „bleibt leer“. */
interface VarDef { key: string; label: string; person?: boolean; kinds: Kind[]; hint?: string; optional?: boolean }
const MAILS: Kind[] = KINDS, ALL: Kind[] = [...KINDS, 'seite'], REG: Kind[] = ['rundmail', 'zusage', 'warteliste'];
export const VARS: VarDef[] = [
  { key: 'Vorname', label: 'Vorname der Person', person: true, kinds: MAILS },
  { key: 'Nachname', label: 'Nachname der Person', person: true, kinds: MAILS },
  { key: 'Name', label: 'Vor- und Nachname', person: true, kinds: MAILS },
  { key: 'Nummer', label: 'Anmeldenummer (Verwendungszweck)', person: true, kinds: REG },
  { key: 'Verwendungszweck', label: 'Verwendungszweck der Überweisung (Anmeldenummer mit Kürzel, auf Wunsch mit Name)', person: true, kinds: ['rundmail', 'zusage', 'seite'] },
  { key: 'Betrag', label: 'Betrag der Anmeldung', person: true, kinds: ['rundmail', 'zusage'] },
  { key: 'Zahlung', label: 'Betrag, Verwendungszweck und Text zur Zahlung – bei Helfern und kostenlosen Anmeldungen „nichts zu überweisen“', person: true, kinds: ['rundmail', 'zusage'] },
  { key: 'Con', label: 'Name der Con', kinds: ALL },
  { key: 'Untertitel', label: 'Untertitel der Con', kinds: ALL, hint: 'Die Con hat keinen Untertitel (Con › Name & Aussehen).' },
  { key: 'Con-Ort', label: 'Ort der Con, z. B. „Jugendherberge Musterstadt“', kinds: ALL, hint: 'Es ist kein Ort eingetragen (Con › Ort & Zeitraum).' },
  { key: 'Jahr', label: 'Jahr der Con, z. B. 2027', kinds: ALL, hint: 'Für die Con ist kein Zeitraum eingetragen (Con › Ort & Zeitraum).' },
  { key: 'Con-Datum', label: 'Zeitraum, z. B. 25.–28. November 2027', kinds: ALL, hint: 'Für die Con ist kein Zeitraum eingetragen (Con › Ort & Zeitraum).' },
  { key: 'Startdatum', label: 'erster Tag, z. B. 25. November 2027', kinds: ALL, hint: 'Für die Con ist kein Zeitraum eingetragen (Con › Ort & Zeitraum).' },
  { key: 'Enddatum', label: 'letzter Tag, z. B. 28. November 2027', kinds: ALL, hint: 'Für die Con ist kein Zeitraum eingetragen (Con › Ort & Zeitraum).' },
  { key: 'Beginn', label: 'Beginn mit Wochentag und Uhrzeit, z. B. Donnerstag, 25. November 2027, 14:00 Uhr', kinds: ALL, hint: 'Für die Con ist kein Zeitraum eingetragen (Con › Ort & Zeitraum).' },
  { key: 'Ende', label: 'Ende mit Wochentag und Uhrzeit, z. B. Sonntag, 28. November 2027, 13:00 Uhr', kinds: ALL, hint: 'Für die Con ist kein Zeitraum eingetragen (Con › Ort & Zeitraum).' },
  { key: 'Anmeldestart', label: 'ab wann die Anmeldung offen ist, mit Uhrzeit', kinds: ALL, hint: 'Es ist kein Anmeldebeginn eingetragen (Anmeldung einrichten › Anmeldung › „Offen ab“).' },
  { key: 'Anmeldeschluss', label: 'Anmeldeschluss mit Uhrzeit', kinds: ['rundmail', 'einladung', 'seite'], hint: 'Es ist kein Anmeldeschluss eingetragen (Anmeldung einrichten › Anmeldeschluss).' },
  { key: 'Ändern-bis', label: 'bis wann Teilnehmende ihre Anmeldung selbst ändern können', kinds: ALL, hint: 'Es ist keine Frist zum Ändern eingetragen (Anmeldung einrichten › Anmeldung).' },
  { key: 'Für-alle-ab', label: 'ab wann die Anmeldung für alle offen ist (bei „Erst Einladung, dann alle“)', kinds: ALL, hint: 'Es gibt kein „Für alle offen ab“ (nur bei „Erst Einladung, dann alle“).' },
  { key: 'Preise', label: 'Preise für Übernachtung (je Zimmerart) und Tagesgäste, mit Verpflegung', kinds: ALL, hint: 'Es sind keine Preise eingetragen (Anmeldung einrichten › Preise).' },
  { key: 'Zahlungsinfo', label: 'Text zur Zahlung aus der Anmeldung', kinds: ['rundmail', 'zusage'], hint: 'Es gibt keinen Text zur Zahlung (Anmeldung einrichten › Zahlung; nur mit dem Modul „Preise & Zahlung“).' },
  { key: 'Info', label: 'Infotext der Anmeldung (Anfang)', kinds: ['einladung'], hint: 'Es gibt keinen Infotext (Anmeldung einrichten › Texte › Info).' },
  { key: 'Storno-Frist', label: 'Stornoregel (steht schon in {Zahlung}), z. B. „Stornierung bis 15. Oktober 2027, 23:59 Uhr kostenfrei. Danach …“', kinds: ['rundmail', 'einladung', 'zusage', 'seite'], hint: 'Es ist keine Frist eingetragen (Anmeldung einrichten › Anmeldung › „Kostenlos stornieren bis“; nur mit dem Modul „Preise & Zahlung“).' },
  { key: 'Anmeldelink', label: 'Adresse der Anmeldeseite', kinds: ['rundmail', 'seite'] },
  // Löschfristen aus „Daten nach der Con“ (automatisches Löschen) – stimmen so immer mit dem Fahrplan überein
  { key: 'Löschung sensible Daten', label: 'wann sensible Daten automatisch gelöscht werden, z. B. „3 Tage nach der Con (am 1. Dezember 2027)“', kinds: ['seite'], hint: 'Automatisches Löschen ist für diesen Schritt aus (Admin › Daten nach der Con). Dann die Frist selbst in den Text schreiben.' },
  { key: 'Löschung Nachrichten', label: 'wann private Nachrichten automatisch gelöscht werden', kinds: ['seite'], hint: 'Automatisches Löschen ist für diesen Schritt aus (Admin › Daten nach der Con). Dann die Frist selbst in den Text schreiben.' },
  { key: 'Löschung Anmeldedaten', label: 'wann die Anmeldedaten automatisch gelöscht werden', kinds: ['seite'], hint: 'Automatisches Löschen ist für diesen Schritt aus (Admin › Daten nach der Con). Dann die Frist selbst in den Text schreiben.' },
  { key: 'Löschung Pinnwand', label: 'wann die Pinnwand-Daten automatisch gelöscht werden', kinds: ['seite'], hint: 'Automatisches Löschen ist für diesen Schritt aus (Admin › Daten nach der Con). Dann die Frist selbst in den Text schreiben.' },
  { key: 'Pinnwand', label: 'Adresse der Pinnwand', kinds: ALL },
  // Satz zum Pinnwand-Konto aus Einstellungen › Teilnehmer-Konten (automatisch löschen nach X Jahren ohne Nutzung – oder nicht)
  { key: 'Löschung Konten', label: 'Satz, wie lange das Pinnwand-Konto bleibt (mit oder ohne automatisches Löschen)', kinds: ['seite'] },
  // Datenschutz: aus den Einstellungen statt [eckiger Klammern] (src/datenschutz-werte.ts)
  { key: 'Angaben Zimmer', label: 'Geschlecht/Rauchen bei Übernachtung – so, wie es abgefragt wird (sonst leer)', kinds: ['seite'], optional: true },
  { key: 'Angaben Tarif', label: 'Tarif mit den Namen der Tarife (ohne Tarife leer)', kinds: ['seite'], optional: true },
  { key: 'Angaben Rechnung', label: 'Rechnungsadresse und Rechnung unter „Das speichern wir“ (nur mit Modul „Rechnungen“)', kinds: ['seite'], optional: true },
  { key: 'Aufbewahrung Rechnungen', label: 'Satz zur Aufbewahrung der Rechnungen (nur mit Modul „Rechnungen“)', kinds: ['seite'], optional: true },
  { key: 'Tarif sensibel', label: '„, der gewählte Tarif“ (ohne Tarife leer)', kinds: ['seite'], optional: true },
  { key: 'Angaben Mitkochen', label: '„, ob du mitkochst …“ bei Selbstversorger-Cons (sonst leer)', kinds: ['seite'], optional: true },
  { key: 'Hinweis Mitkochen', label: 'Satz, wer Mitkochen und Bestellungen sieht (nur Selbstversorger-Cons)', kinds: ['seite'], optional: true },
  { key: 'Angaben Pinnwand-Name', label: 'welcher Name auf der Pinnwand abgefragt wird (Namensregel)', kinds: ['seite'] },
  { key: 'Anzeige Pinnwand-Name', label: 'wie man auf der Pinnwand erscheint (Namensregel)', kinds: ['seite'] },
  { key: 'Einladungs-Erinnerungen', label: 'Anzahl Erinnerungen bei „Erst Einladung, dann alle“ (sonst leer)', kinds: ['seite'], optional: true },
  { key: 'Mail-Anbieter', label: 'Anbieter des E-Mail-Versands', kinds: ['seite'], hint: 'Die App kennt den Anbieter nicht (kein Mailversand eingerichtet oder eigener SMTP-Server) – bitte den Anbieter selbst in den Text schreiben.' },
  { key: 'Standort Datenbank', label: 'wo die Datenbank liegt, z. B. „fest in der EU gespeichert“', kinds: ['seite'], hint: 'Die App kennt den Standort nicht. Bitte selbst in den Text schreiben; bei Cloudflare steht er unter „D1“ › Datenbank › „Jurisdiction“.' },
  { key: 'Zahlungsdienste', label: 'Satz zu PayPal, Wero und weiteren Zahlungswegen (nur, wenn ihr sie anbietet)', kinds: ['seite'], optional: true },
  { key: 'Löschung Archiv', label: 'Satz zum automatischen Löschen archivierter Cons (wenn eingeschaltet)', kinds: ['seite'], optional: true },
  { key: 'Löschung Protokoll', label: 'wann Protokolleinträge gelöscht werden, z. B. „nach 12 Monaten“', kinds: ['seite'] },
  { key: 'Löschung Sicherungen', label: 'wann Sicherungen gelöscht werden, z. B. „nach 7 Tagen“', kinds: ['seite'] },
  { key: 'Stand', label: '„Stand: Monat Jahr“ – wann der Datenschutztext zuletzt geändert wurde', kinds: ['seite'], optional: true },
];
const norm = (k: string) => k.toLowerCase().replace(/[\s_]/g, '-').replace(/^verwendungsweck$/, 'verwendungszweck');
const english: Record<string, string> = englishNames;
const BY = new Map<string, VarDef>();
for (const v of VARS) {
  BY.set(norm(v.key), v);
  BY.set(norm(english[v.key]), v);
}
const TOKEN = /\{([^{}\n]{1,40})\}/g;

/** Alle Platzhalter im Text (so geschrieben, wie sie dastehen). */
export const tokens = (t: string) => [...t.matchAll(TOKEN)].map(m => m[1]);
export const usesPerson = (texts: string[], keys: string[]) => texts.some(t => tokens(t).some(k => keys.includes(BY.get(norm(k))?.key || '')));

const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MON_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Betrag in der Sprache der Texte: „42,00 €“ bzw. „€42.00“ */
export const euroL = (c: number, L: Lang = 'de') => money(c, L);
const euro = euroDe;
/** „25.–28. November 2027“, „30. Oktober – 2. November 2027“ oder „25. November 2027“ (englisch: „25–28 November 2027“) */
export function conDate(con: ConRow, L: Lang = 'de'): string {
  if (!con.first_day || !con.last_day) return '';
  const [y1, m1, d1] = con.first_day.split('-').map(Number), [y2, m2, d2] = con.last_day.split('-').map(Number);
  if (L === 'en') {
    if (con.first_day === con.last_day) return d1 + ' ' + MON_EN[m1 - 1] + ' ' + y1;
    if (y1 === y2 && m1 === m2) return d1 + '–' + d2 + ' ' + MON_EN[m2 - 1] + ' ' + y2;
    return d1 + ' ' + MON_EN[m1 - 1] + (y1 !== y2 ? ' ' + y1 : '') + ' – ' + d2 + ' ' + MON_EN[m2 - 1] + ' ' + y2;
  }
  if (con.first_day === con.last_day) return d1 + '. ' + MON[m1 - 1] + ' ' + y1;
  if (y1 === y2 && m1 === m2) return d1 + '.–' + d2 + '. ' + MON[m2 - 1] + ' ' + y2;
  return d1 + '. ' + MON[m1 - 1] + (y1 !== y2 ? ' ' + y1 : '') + ' – ' + d2 + '. ' + MON[m2 - 1] + ' ' + y2;
}
const DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** „25. November 2027“; mit weekday „Donnerstag, 25. November 2027“ (englisch „Thursday, 25 November 2027“) */
const dayTxt = (d: string, weekday = false, L: Lang = 'de') => {
  if (!d) return '';
  const [y, m, dd] = d.split('-').map(Number), wd = new Date(Date.UTC(y, m - 1, dd)).getUTCDay();
  return L === 'en' ? (weekday ? DAYS_EN[wd] + ', ' : '') + dd + ' ' + MON_EN[m - 1] + ' ' + y : (weekday ? DAYS[wd] + ', ' : '') + dd + '. ' + MON[m - 1] + ' ' + y;
};
const stampTxt = (s: string, L: Lang = 'de') => { if (!s) return ''; const [d, t] = s.split(' '); return dayTxt(d, false, L) + ', ' + t + (L === 'en' ? '' : ' Uhr'); };
const clock = (t: string, L: Lang) => t + (L === 'en' ? '' : ' Uhr');
export const PURGE_VARS: Record<Step, string> = { sensitive: 'Löschung sensible Daten', messages: 'Löschung Nachrichten', regs: 'Löschung Anmeldedaten', board: 'Löschung Pinnwand' };
/** „3 Tage nach der Con (am 1. Dezember 2027)“ – läuft der Schritt nicht automatisch: „nach der Con von Hand“. */
export function purgeTexts(con: ConRow, L: Lang = 'de'): Record<string, string> {
  const auto = autoOf(con), out: Record<string, string> = {};
  for (const [k, key] of Object.entries(PURGE_VARS) as [Step, string][]) {
    const n = auto[k];
    if (!con.last_day) { out[key] = ''; continue; }
    // ohne Automatik löscht die Orga selbst: Das steht dann so im Text, statt dass der Satz eine Lücke hat
    if (!n) { out[key] = tf(k === 'board' ? 'nach der Con von Hand' : 'nach der Con von Hand, sobald wir sie nicht mehr brauchen', L); continue; }
    const d = new Date(Date.parse(con.last_day + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
    out[key] = tf(n === 1 ? '1 Tag nach der Con (am {*})' : '{*} Tage nach der Con (am {*})', L, ...(n === 1 ? [dayTxt(d, false, L)] : [n, dayTxt(d, false, L)]));
  }
  return out;
}
/** Stornoregel als Satz (leer = keine Frist eingetragen). */
export const cancelText = (s: RegSettings, L: Lang = 'de') => s.freeCancelUntil ? tf('Stornierung bis {*} kostenfrei.', L, stampTxt(s.freeCancelUntil, L)) + (s.cancelNote ? ' ' + s.cancelNote : '') : '';
const infoShort = (s: string) => s.length > 700 ? s.slice(0, 700).replace(/\s+\S*$/, '') + ' …' : s;

/** Zimmerart mit Preisen (für {Preise}) */
export interface PriceType { name: string; price_night: number; price_night_meals: number }
/** {Preise}: Übernachtung (ein Preis oder je Zimmerart) und Tagesgäste, mit den Regeln zur Verpflegung. */
export function pricesText(s: RegSettings, types: PriceType[], L: Lang = 'de'): string {
  const euro = (c: number) => euroL(c, L), T = (x: string, ...a: (string | number)[]) => tf(x, L, ...a);
  const one = (a: number, b: number, rule: string) => rule === 'optional' ? (a ? euro(a) : T('kostenlos')) + T(' (mit Verpflegung {*})', euro(b))
    : !a ? T('kostenlos') + (rule === 'required' ? T(', mit Verpflegung') : '') : euro(a) + (rule === 'required' ? T(' inkl. Verpflegung') : '');
  const out: string[] = [], night = mealRule(s, 'night'), day = mealRule(s, 'day');
  if (s.overnight) {
    if (singleNightPrice(s) || !types.length) out.push(T('Übernachtung pro Nacht: {*}', one(s.prices.night, s.prices.nightMeals, night)));
    else out.push(T('Übernachtung pro Nacht:'), ...types.map(t => '– ' + t.name + ': ' + one(t.price_night, t.price_night_meals, night)));
  }
  if (s.dayGuests) out.push(T(s.overnight ? 'Tagesgäste pro Tag: {*}' : 'Teilnahme pro Tag: {*}', one(s.prices.dayGuest, s.prices.dayGuestMeals, day)));
  if (addedTax(s)) out.push(T('Dazu kommt Sales Tax ({*}).', rateText(addedTax(s), L === 'en')));
  return out.join('\n');
}
/** Werte, die für die ganze Con gleich sind (leer = nicht eingetragen). Infotext und Zahlungsinfo mit ihren Platzhaltern ersetzt. */
export function conValues(con: ConRow, s: RegSettings, origin: string, types: PriceType[] = [], L: Lang = 'de'): Record<string, string> {
  const base: Record<string, string> = {
    'Con': con.name, 'Untertitel': con.subtitle || '', 'Con-Ort': settingsOf(con).place, 'Jahr': (con.first_day || '').slice(0, 4), 'Con-Datum': conDate(con, L),
    'Startdatum': dayTxt(con.first_day, false, L), 'Enddatum': dayTxt(con.last_day, false, L),
    'Beginn': con.first_day ? dayTxt(con.first_day, true, L) + (con.start_time ? ', ' + clock(con.start_time, L) : '') : '',
    'Ende': con.last_day ? dayTxt(con.last_day, true, L) + (con.end_time ? ', ' + clock(con.end_time, L) : '') : '',
    'Anmeldestart': stampTxt(s.opensAt, L), 'Anmeldeschluss': stampTxt(s.closesAt, L), 'Ändern-bis': stampTxt(s.editUntil, L),
    'Für-alle-ab': s.access === 'phase' ? stampTxt(s.publicFrom, L) : '', 'Preise': (s.overnight || s.dayGuests) ? pricesText(s, types, L) : '',
    'Storno-Frist': cancelText(s, L), 'Anmeldelink': origin + '/c/' + con.slug + '/anmeldung', 'Pinnwand': origin + '/c/' + con.slug,
    ...purgeTexts(con, L),
  };
  return { ...base, 'Zahlungsinfo': plain(withAccount(fillText(s.paymentText || '', base), s, L)), 'Info': infoShort(plain(fillText(s.infoText || '', base))) };
}
/** Zimmerarten mit Zimmern (für {Preise}) */
export const priceTypes = async (env: Env, con: ConRow) => (await env.DB.prepare(
  'SELECT t.name, t.price_night, t.price_night_meals FROM lodging_types t WHERE t.con_id = ? AND EXISTS (SELECT 1 FROM lodgings l WHERE l.type_id = t.id) ORDER BY t.sort, t.name').bind(con.id).all<PriceType>()).results;
/** conValues mit den Zimmerarten aus der Datenbank. */
/** Platzhalter füllen die Texte der Orga – in deren Sprache (Voreinstellung der Instanz). */
export const conVals = async (env: Env, con: ConRow, s: RegSettings, origin: string, L?: Lang): Promise<Record<string, string>> => {
  const lang = L ?? await defaultLang(env);
  const [types, years, privacy] = await Promise.all([priceTypes(env, con), accountPurgeYears(env), privacyValues(env, con, s, lang)]);
  return { ...conValues(con, s, origin, types, lang), 'Löschung Konten': accountPurgeText(years, lang), ...privacy };
};
/** Die Referenz nur im Zahlungstext der konkreten Anmeldung einsetzen, nie in öffentlichen Texten. */
export function paymentInfo(s: RegSettings, v: Record<string, string>, number: number, name = '', L: Lang = 'de') {
  return withAccount(fillText(s.paymentText || '', { ...v, Verwendungszweck: payRef(s, number, name) }), s, L);
}
/** Ist ein Konto hinterlegt und nennt der Text der Orga die IBAN nicht selbst, stehen Empfänger, IBAN und BIC darunter. */
export function withAccount(text: string, s: RegSettings, L: Lang = 'de') {
  const a = accountOf(s), more = wayText(s, text, L), join = (...x: string[]) => [text.trim() ? text.trimEnd() : '', ...x].filter(Boolean).join('\n\n');
  if (!a) return more.length ? join(...more) : text;
  // Nennt der Text der Orga das Konto schon selbst (IBAN bzw. Kontonummer samt Sort Code/Routingnummer), steht es nicht doppelt da
  const flat = text.replace(/[^A-Za-z0-9]/g, '').toUpperCase(), digits = (x?: string) => (x || '').replace(/\D/g, '');
  if (a.iban ? flat.includes(a.iban) : flat.includes(digits(a.account)) && flat.includes(digits(a.sort || a.routing))) return more.length ? join(...more) : text;
  // Mehrere Wege: jeder mit eigener Überschrift, damit klar ist, dass einer genügt
  return join((payWays(s, 0).length ? tf('Such dir einen Weg aus – einer genügt.', L) + '\n\n' + tf('Überweisung', L) + '\n' : '') + tf('Empfänger: {*}', L, a.holder) + accountRows(a).slice(1).map(([label, shown]) => '\n' + t(label, L) + ': ' + shown).join(''), ...more);
}
/** Text der Orga für „Meine Anmeldung“: Konto und Verwendungszweck stehen dort in der Box darunter und deshalb nicht noch einmal im Text. */
export function ownPayText(s: RegSettings, v: Record<string, string>, number: number, name = ''): string {
  const ref = payRef(s, number, name);
  return withoutPayLines(fillText(s.paymentText || '', { ...v, Verwendungszweck: ref }), accountOf(s), [ref]);
}
/** Anmeldungs-Einstellungen mit ersetzten Platzhaltern in Infotext, Datenschutz und Zahlungsinfo – für alles, was Teilnehmende sehen. */
export async function withTexts(env: Env, con: ConRow, s: RegSettings, origin: string, number?: number, name = ''): Promise<RegSettings> {
  const L = await defaultLang(env), v = await conVals(env, con, s, origin, L);
  return { ...s, infoText: fillText(s.infoText || '', v), privacyText: fillText(s.privacyText || '', v), ownPaymentText: number === undefined ? fillText(s.paymentText || '', v) : ownPayText(s, v, number, name), paymentText: number === undefined ? withAccount(fillText(s.paymentText || '', v), s, L) : paymentInfo(s, v, number, name, L) };
}
/** Tippfehler in einem Platzhalter: der ähnlichste, der hier geht (höchstens zwei Buchstaben daneben), sonst nur der Hinweis auf die Liste. */
function meant(k: string, ok: VarDef[]): string {
  const a = norm(k), dist = (x: string, y: string) => {
    let row = Array.from({ length: y.length + 1 }, (_, i) => i);
    for (let i = 1; i <= x.length; i++) { const next = [i]; for (let j = 1; j <= y.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); row = next; }
    return row[y.length];
  };
  const best = ok.map(v => ({ v, d: Math.min(dist(a, norm(v.key)), a.length > 2 && (norm(v.key).startsWith(a) || norm(v.key).split('-').includes(a)) ? 2 : 99) })).sort((x, y) => x.d - y.d)[0];
  return best && best.d <= 2 ? 'Meinst du {' + best.v.key + '}?' : 'Alle möglichen stehen beim Textfeld unter „Platzhalter“.';
}
/** Platzhalter in den Texten der Anmeldung prüfen (beim Speichern): unbekannte → Fehler. */
export function checkPageTexts(texts: { label: string; text: string }[]) {
  for (const t of texts) for (const k of tokens(t.text)) {
    const v = BY.get(norm(k));
    const allowed = (x: VarDef) => x.kinds.includes('seite') && (!x.person || t.label === 'Zahlungsinfo');
    if (!v || !allowed(v)) fail(400, t.label + ': unbekannter Platzhalter {' + k + '}. ' + meant(k, VARS.filter(allowed)));
  }
}
export type PersonVals = { Vorname?: string; Nachname?: string; Nummer?: string; Zweck?: string; Betrag?: string; Zahlung?: string };
export const personValues = (p: PersonVals): Record<string, string> => ({
  'Vorname': p.Vorname || '', 'Nachname': p.Nachname || '', 'Name': [p.Vorname, p.Nachname].filter(Boolean).join(' '), 'Nummer': p.Nummer || '', 'Betrag': p.Betrag || '',
  'Verwendungszweck': p.Zweck || p.Nummer || '',
  ...(p.Zahlung !== undefined ? { 'Zahlung': p.Zahlung } : {}),
});
/** Anmeldenummer, wie sie im Verwendungszweck steht (z. B. SC-0042). */
export const refNo = (s: { refPrefix: string }, n: number) => (s.refPrefix ? s.refPrefix + '-' : '') + String(n).padStart(4, '0');
/** Verwendungszweck der Überweisung: Anmeldenummer, auf Wunsch (Name im Verwendungszweck) mit dem Namen der anmeldenden Person. */
export const payRef = (s: { refPrefix: string; refName?: boolean }, n: number, name = '') => {
  const full = refNo(s, n) + (s.refName === true && name.trim() ? ' ' + name.trim() : '');
  return rules().pay === 'uk' && full.length > 18 ? refNo(s, n) : full; // Großbritannien: Das Referenzfeld der Banken fasst nur 18 Zeichen
};
/** Nennt der Zahlungstext der Orga den Verwendungszweck schon selbst ({Verwendungszweck})? Dann hängt die App ihn nicht noch einmal an. */
export const namesRef = (paymentText: string | null | undefined, ref: string) => !!ref && (paymentText || '').includes(ref);
/** Beispielperson für Vorschau, Probe und die Platzhalter-Knöpfe: Anna Beispiel, Nummer 42, 42 €. */
export const sampleName = (L: Lang = 'de') => 'Anna ' + (L === 'en' ? 'Example' : 'Beispiel');
export const samplePerson = (s: RegSettings, L: Lang = 'de') => personValues({ Vorname: 'Anna', Nachname: L === 'en' ? 'Example' : 'Beispiel', Nummer: refNo(s, 42), Zweck: payRef(s, 42, sampleName(L)), Betrag: euroL(4200, L),
  Zahlung: paymentBlock({ amount: 4200, amount_override: null, paid_ms: null }, payRef(s, 42, sampleName(L)), s, c => euroL(c, L), L) });
/** {Zahlung}: was zu überweisen ist – oder, bei Helfern / kostenlos / schon bezahlt, dass nichts zu tun ist. */
export function paymentBlock(r: { amount: number; amount_override: number | null; paid_ms: number | null; paid_amount?: number | null; helper?: number; ref_no?: number }, ref: string, s: RegSettings, euro: (c: number) => string, L: Lang = 'de'): string {
  // Modul „Preise & Zahlung“ aus: kostenlos – auch für Anmeldungen, die noch aus der Zeit mit Preisen einen Betrag haben
  const amount = s.payment === false ? 0 : r.amount_override ?? r.amount, T = (x: string, ...a: (string | number)[]) => tf(x, L, ...a);
  const own = namesRef(s.paymentText, ref), zweck = own ? '' : '\n' + T('Verwendungszweck: {*}', ref);
  if (r.paid_ms && s.payment !== false) {
    const rest = Math.max(0, amount - (r.paid_amount ?? amount)); // seit der Zahlung teurer geworden
    if (!rest) return T('Deine Zahlung ist schon bei uns eingegangen – danke!');
    return T(onlyTransfer(s) ? 'Deine erste Zahlung ist eingegangen. Durch eine Änderung sind noch {*} offen – bitte überweise sie.' : 'Deine erste Zahlung ist eingegangen. Durch eine Änderung sind noch {*} offen – bitte zahle sie nach.', euro(rest)) + zweck + (s.paymentText ? '\n\n' + amountLinks(s.paymentText, s, rest, r.ref_no ? refNo(s, r.ref_no) : '') : '');
  }
  const board = s.boardAccess !== false; // ohne Teilnehmer-Konten kein Pinnwand-Zugang per Mail
  if (r.helper || amount <= 0) return T(r.helper ? 'Als Helfer bist du kostenlos dabei' : 'Deine Teilnahme ist kostenlos') + T(' – du musst nichts überweisen.') + (board ? T(' Dein Zugang zur Pinnwand kommt in einer separaten E-Mail.') : '');
  // Mit eigenem Verwendungszweck ist der Text der Orga schon die ganze Anleitung („Bitte überweise …“) – davor steht dann nur der Betrag
  return T(own ? 'Fälliger Betrag: {*}' : onlyTransfer(s) ? 'Bitte überweise {*}.' : 'Bitte bezahle {*}.', euro(amount)) + zweck + (s.paymentText ? '\n\n' + amountLinks(s.paymentText, s, amount, r.ref_no ? refNo(s, r.ref_no) : '') : '') +
    '\n\n' + T(board ? 'Sobald deine Zahlung bei uns eingegangen ist, bekommst du eine Bestätigung mit deinem Zugang zur Pinnwand.' : 'Sobald deine Zahlung bei uns eingegangen ist, bekommst du eine Bestätigung.') + (cancelText(s, L) ? '\n\n' + cancelText(s, L) : '');
}

/**
 * Prüft Betreff und Text vor dem Versand. Unbekannte Platzhalter und leere Con-Werte → Fehler 400.
 * people: Werte je Empfänger (mit Bezeichnung für die Meldung); leere Personenwerte → Fehler mit Anzahl und Beispiel.
 */
export function checkTexts(kind: Kind, texts: string[], con: Record<string, string>, people: { who: string; vals: Record<string, string> }[] = []) {
  const allowed = VARS.filter(v => v.kinds.includes(kind));
  const used = new Map<string, VarDef>(), unknown: string[] = [];
  for (const t of texts) for (const k of tokens(t)) {
    const v = BY.get(norm(k));
    if (!v || !v.kinds.includes(kind)) { if (!unknown.includes(k)) unknown.push(k); } else used.set(v.key, v);
  }
  if (unknown.length) fail(400, 'Nicht verschickt: ' + (unknown.length === 1 ? 'Unbekannter Platzhalter ' : 'Unbekannte Platzhalter ') + unknown.map(k => '{' + k + '}').join(', ') +
    '. ' + meant(unknown[0], allowed));
  const problems: string[] = [];
  for (const v of used.values()) {
    if (v.person) {
      const miss = people.filter(p => !p.vals[v.key]);
      if (miss.length) problems.push('{' + v.key + '} fehlt bei ' + (miss.length === 1 ? '1 Empfänger' : miss.length + ' Empfängern') + ' (z. B. ' + miss[0].who + ') – ergänzen oder {' + v.key + '} aus dem Text nehmen');
    } else if (!con[v.key]) problems.push('{' + v.key + '} ist leer: ' + (v.hint || 'kein Wert eingetragen.'));
  }
  // je Punkt eine Zeile: jede wird für sich übersetzt
  const dot = (x: string) => x.replace(/\.$/, '') + '.';
  if (problems.length) fail(400, problems.length === 1 ? 'Nicht verschickt: ' + dot(problems[0]) : ['Nicht verschickt:', ...problems.map(dot)].join('\n'));
}

/** Platzhalter ersetzen (nach der Prüfung; Groß-/Kleinschreibung egal). */
/** Platzhalter der Con im Text, die mit diesen Werten leer blieben (persönliche zählen nicht). */
export function emptyUsed(t: string, vals: Record<string, string>): VarDef[] {
  const seen = new Set<string>(), out: VarDef[] = [];
  for (const k of tokens(t)) {
    const v = BY.get(norm(k));
    if (!v || v.person || v.optional || seen.has(v.key)) continue;
    seen.add(v.key); if (!vals[v.key]) out.push(v);
  }
  return out;
}
const fillOne = (t: string, vals: Record<string, string>) => t.replace(TOKEN, (all, k: string) => { const v = BY.get(norm(k)); return v ? (vals[v.key] ?? '') : all; });
/** Mehrzeiliger Ort in einer Zeile: „Jugendhof, Am Jugendhof 17, 27283 Verden“. */
const oneLine = (s: string) => s.split('\n').map(l => l.trim()).filter(Boolean).map((l, i, a) => i < a.length - 1 ? l.replace(/,+$/, '') : l).join(', ');
/** Zeile, in der nur ein Platzhalter steht (auch **fett**, *kursiv*, __unterstrichen__). */
const ALONE = /^(\s*[*_]*)\{([^{}]+)\}([*_]*)\s*$/;
/** Betreffzeilen: wie fillText, der Ort immer in einer Zeile. */
export const fillSubject = (t: string, vals: Record<string, string>) => fillText(t, { ...vals, 'Con-Ort': oneLine(vals['Con-Ort'] || '') });
/** Platzhalter ersetzen. Ein mehrzeiliger {Con-Ort} bleibt mehrzeilig, wenn er allein in seiner Zeile steht; im Satz stehen Kommas dazwischen.
 *  Eine Zeile mit Platzhaltern, von der danach nur ein Aufzählungszeichen (oder nichts) übrig bleibt, fällt weg –
 *  so verschwinden z. B. „• {Angaben Tarif}“ ohne Tarife oder „{Stand}“ ohne Datum. Leerzeilen, die schon vorher leer waren, bleiben. */
export const fillText = (t: string, vals: Record<string, string>) => {
  if (!t.includes('{')) return t;
  // Deutsche und englische Datenschutz-Vorlage: ohne optionalen Ort kein „in :“.
  if (!vals['Con-Ort']) t = t.replace(/(\(\{Con-(?:Datum|Date)\}\)) in \{Con-(?:Ort|Location)\}:/gi, '$1:');
  const place = (vals['Con-Ort'] || '').split('\n'), flat = place.length > 1 ? { ...vals, 'Con-Ort': oneLine(vals['Con-Ort']) } : vals;
  let dropped = false;
  const out = t.split('\n').flatMap(l => {
    if (!l.includes('{')) return [l];
    const only = place.length > 1 ? ALONE.exec(l) : null;
    if (only && BY.get(norm(only[2]))?.key === 'Con-Ort') return place.map(x => only[1] + x + only[3]);
    const f = fillOne(l, flat);
    if (f !== l && /^\s*([•\-–*]\s*)?$/.test(f)) { dropped = true; return []; }
    return [f];
  }).join('\n');
  return dropped ? out.replace(/\n{3,}/g, '\n\n') : out;
};

/** Orga: Vorschau der Anmeldungs-Texte mit den Angaben dieser Con – dazu, welche benutzten Platzhalter gerade leer wären. */
export async function pageTextPreview(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req);
  const t = { infoText: multiline(b.infoText, 5000), privacyText: multiline(b.privacyText, 12000), paymentText: multiline(b.paymentText, 1000) };
  checkPageTexts([{ label: 'Infotext', text: t.infoText }, { label: 'Datenschutz', text: t.privacyText }, { label: 'Zahlungsinfo', text: t.paymentText }]);
  const saved = await loadRegSettings(env, con), origin = new URL(req.url).origin, v = await conVals(env, con, saved, origin), L = await defaultLang(env);
  // Kürzel und „Name im Verwendungszweck“ aus dem Entwurf, damit die Vorschau auch Ungespeichertes zeigt
  const s = { ...saved, paymentText: t.paymentText, ...(b.refPrefix === undefined ? {} : { refPrefix: String(b.refPrefix).trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 10) }), ...(b.refName === undefined ? {} : { refName: b.refName === true }), ...accountIn(b, saved), ...waysIn(b, saved, false) };
  const pay = paymentInfo(s, v, 42, sampleName(L), L);
  // die ganze Zusage-Mail mit einer Beispielperson: Anrede, Zusage, Zahlung und der Hinweis mit dem persönlichen Link
  const vals = { ...v, ...samplePerson({ ...s, paymentText: plain(pay) }, L) };
  const mail = !b.mailBody ? null : { subject: fillSubject(line(b.mailSubject, 120, 'einen Betreff', false), vals),
    text: fillText(multiline(b.mailBody, 8000), vals) + (payCard(s, 4200, payRef(s, 42, sampleName(L)))?.qr && usesPerson([multiline(b.mailBody, 8000)], ['Zahlung', 'Zahlungsinfo']) ? '\n\n' + payImageNote(L) : '') + '\n\n—\n' + tf('Deine Anmeldung ansehen, ändern oder stornieren:', L) + '\n' + origin + '/c/' + con.slug + '/anmeldung#t=…\n' + tf('Diesen Link bitte nicht weitergeben.', L) };
  const empty = [...new Set(Object.values(t).flatMap(tokens).map(k => BY.get(norm(k))!).filter(x => !x.person && !x.optional && !v[x.key]).map(x => '{' + x.key + '} ist leer: ' + (x.hint || 'kein Wert eingetragen.')))];
  return json({ infoText: fillText(t.infoText, v), privacyText: fillText(t.privacyText, v), paymentText: pay, ownPaymentText: ownPayText(s, v, 42, sampleName(L)), mail, pay: payCard(s, 4500, payRef(s, 42, sampleName(L))), ways: payWays(s, 4500, refNo(s, 42)),
    exampleRef: usesPerson([t.paymentText], ['Verwendungszweck']), ref: payRef(s, 42, sampleName(L)), privacyOff: s.privacyOff === true, empty });
}

/* ---------- Textbausteine (für die ganze Instanz, damit sie bei der nächsten Con wieder da sind) ---------- */
interface TplRow { id: string; kind: Kind; name: string; subject: string; body: string; updated_ms: number }
async function listTemplates(env: Env) {
  const { results } = await env.DB.prepare('SELECT id, kind, name, subject, body, updated_ms FROM text_templates ORDER BY kind, name COLLATE NOCASE').all<TplRow>();
  return results.map(t => ({ id: t.id, kind: t.kind, name: t.name, subject: t.subject, body: t.body, updatedMs: t.updated_ms }));
}
/** Orga: gespeicherte Textbausteine und die Platzhalter je Art – mit Hinweis, welche für diese Con gerade leer wären. */
export async function templatesOverview(req: Request, env: Env, con: ConRow) {
  const who = await requireOrga(req, env, con);
  const origin = new URL(req.url).origin, s = await loadRegSettings(env, con);
  const [vals, templates] = await Promise.all([conVals(env, con, s, origin), listTemplates(env)]);
  vals.Zahlungsinfo = plain(paymentInfo(s, vals, 42, sampleName()));
  const person = samplePerson({ ...s, paymentText: vals.Zahlungsinfo });
  // value: was eingesetzt würde (persönliche Platzhalter mit der Beispielperson) – für die Vorschau beim Antippen eines Platzhalters
  // „Preise & Zahlung“ aus: keine Platzhalter für Preise, Zahlungstext und Stornoregel zur Auswahl
  const payOff = s.payment === false ? new Set(['Preise', 'Zahlungsinfo', 'Verwendungszweck', 'Storno-Frist']) : new Set<string>();
  const vars = Object.fromEntries([...KINDS, 'seite' as Kind].map(k => [k, VARS.filter(v => v.kinds.includes(k) && !payOff.has(v.key)).map(v => ({ key: v.key, english: english[v.key], label: v.label, person: !!v.person, paymentOnly: k === 'seite' && v.person,
    value: (v.person ? person[v.key] : vals[v.key]) || '', empty: !v.person && !v.optional && !vals[v.key] ? (v.hint || 'leer') : '' }))]));
  return json({ templates, vars, canEdit: who.admin }); // Textbausteine gelten für alle Cons: ändern und löschen nur Admins
}
/** Speichern (neu oder überschreiben; gleicher Name derselben Art = überschreiben). */
export async function templateSave(req: Request, env: Env, con: ConRow) {
  const who = await requireOrga(req, env, con);
  const b = await readBody(req);
  const kind = String(b.kind ?? '') as Kind;
  if (!KINDS.includes(kind)) fail(400, 'Unbekannte Art.');
  const name = line(b.name, 60, 'einen Namen für den Textbaustein');
  const subject = line(b.subject, 120, 'einen Betreff', false), body = multiline(b.body, 8000);
  if (!body.trim()) fail(400, 'Der Textbaustein ist leer.');
  const unknown = [...subject.matchAll(TOKEN), ...body.matchAll(TOKEN)].map(m => m[1]).filter(k => { const v = BY.get(norm(k)); return !v || !v.kinds.includes(kind); });
  if (unknown.length) fail(400, 'Unbekannter Platzhalter {' + unknown[0] + '}. ' + meant(unknown[0], VARS.filter(v => v.kinds.includes(kind))));
  const now = Date.now();
  const old = await env.DB.prepare('SELECT id FROM text_templates WHERE kind = ? AND name = ? COLLATE NOCASE').bind(kind, name).first<{ id: string }>();
  // Bausteine gelten für alle Cons dieser Instanz (z. B. die Zahlungsmail): vorhandene ändert nur ein Admin
  if (old && !who.admin) fail(403, 'Diesen Textbaustein gibt es schon, und er gilt für alle Cons – ändern kann ihn nur ein Admin. Speichere deinen Text unter einem anderen Namen.');
  if (old) await env.DB.prepare('UPDATE text_templates SET subject = ?, body = ?, updated_ms = ? WHERE id = ?').bind(subject, body, now, old.id).run();
  else {
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM text_templates').first<{ n: number }>();
    if ((n?.n || 0) >= 200) fail(409, 'Höchstens 200 Textbausteine – bitte alte löschen.');
    await env.DB.prepare('INSERT INTO text_templates (id, kind, name, subject, body, created_ms, updated_ms) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), kind, name, subject, body, now, now).run();
  }
  return json({ ok: true, replaced: !!old, templates: await listTemplates(env) });
}
export async function templateDelete(req: Request, env: Env, con: ConRow) {
  if (!(await requireOrga(req, env, con)).admin) fail(403, 'Textbausteine gelten für alle Cons – löschen kann sie nur ein Admin.');
  await env.DB.prepare('DELETE FROM text_templates WHERE id = ?').bind(String((await readBody(req)).id ?? '')).run();
  return json({ ok: true, templates: await listTemplates(env) });
}
