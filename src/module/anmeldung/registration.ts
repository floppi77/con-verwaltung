import { taxChange } from '../../euer';
import { loadForm } from '../../rechtsform';
import { isDemo } from '../../demo/demo-basis';
import { currency, money, symbol } from '../../currency';
import { EMPTY_TRAVEL, type Travel, type Withdrawal, travelIn, withdrawIn } from './recht';
import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, range, requireOrga, settingsOf } from '../../con';
import { line, multiline, nameKey } from '../../rules';
import { whenText, zonedMs } from '../../tz';
import { nightCapacity, typesOf } from './signup';
import { holdPrices } from './preisliste';
import { type Lang, langOf, tf } from '../../i18n/i18n';
import { reminderInfo } from '../einladungen/invites';
import { noteChanges } from '../protokoll/protokoll';
import { modulesOf } from '../../modulkatalog';
import { checkPageTexts } from '../../textvars';
import { NO_ACCOUNT, cleanAccountNo, cleanRouting, cleanSortCode, ibanOk, ibansIn, ibanText, isQrIban } from '../../girocode';
import { rules } from '../../land';
import { NO_WAYS, type PayDiscount, wayName, waysIn } from '../../zahlwege';
// @ts-ignore – reines JavaScript-Modul (auch im Browser)
import { splitOn, taxOn, taxRateIn } from '../../../public/steuer.js';

/**
 * Con-Anmeldung – Einstellungen, Zimmerarten/Zimmer, Kostenberechnung.
 * Geldbeträge immer in Cent (ganze Zahlen). Zeiten als „JJJJ-MM-TT HH:MM“ in der Zeitzone der Con.
 */
const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };

export type MealsOvernight = 'included' | 'optional' | 'none';
export type MealsDay = 'none' | 'optional' | 'required';
export interface RegSettings {
  enabled: boolean;
  opensAt: string; closesAt: string; editUntil: string;
  /** Plätze: Übernachtung = Belegung der Zimmer (Zimmerarten), Tagesgäste = maxDayGuests je Tag (leer = unbegrenzt). */
  maxDayGuests: number | null;
  /** Übernachtungsplätze als Gesamtzahl (null = aus den Zimmern berechnet). Gesetzt: keine Zimmerwahl, Zimmer können später kommen. */
  nightPlaces: number | null;
  /** Plätze automatisch: so viele Personen dürfen auf die Warteliste (null = unbegrenzt, 0 = keine Warteliste); danach ist die Anmeldung zu. */
  maxWaitlist: number | null;
  /** Zimmerart bei der Anmeldung wählen (Standard). Aus: nur „Übernachtung“ + Zimmerwunsch, Preis pro Nacht unten, die Orga ordnet zu. */
  roomChoice: boolean;
  /** Übernachtungspreis je Zimmerart (Standard) oder ein Preis für alle (prices.night). Ohne Zimmerwahl gilt immer ein Preis. */
  priceByType: boolean;
  /** Geschlecht „divers“ zur Auswahl anbieten (schaltet nur ein Admin um); männlich/weiblich gibt es immer bei Übernachtung. */
  genderDiverse: boolean;
  /** Bei Übernachtung Zimmerwünsche abfragen: Wunsch-Zimmerpartner und bei mehreren Personen, wer mit wem (Standard an; umschalten nur Admins) */
  roommateWish: boolean;
  /** Bei Übernachtung Geschlecht (Pflicht) bzw. Rauchen (freiwillig) abfragen – für die Zimmerverteilung (Standard an; umschalten nur Admins).
   *  Aus: Feld fehlt, nichts wird gespeichert (Datensparsamkeit, z. B. wenn nie Fremde zusammen in ein Zimmer kommen). */
  askGender: boolean; askSmoker: boolean;
  infoText: string; privacyText: string; paymentText: string; refPrefix: string;
  /** Konto für Überweisungen: für den Zahl-QR-Code und die Kopier-Knöpfe (IBAN in Vierergruppen gespeichert) */
  payHolder?: string; payIban?: string; payBic?: string; payAddress?: string; paySort?: string; payRouting?: string; payAccount?: string;
  /** Angebotene Zahlungswege (src/zahlwege.ts): Überweisung (Vorgabe an), PayPal, Wero, eigene */
  payTransfer?: boolean; payPaypal?: boolean; paypalTo?: string; payWero?: boolean; weroTo?: string; weroLink?: string; payByCard?: boolean; cardLink?: string; payOther?: boolean; otherWays?: { name: string; info: string }[]; wayDiscounts?: Record<string, PayDiscount>;
  /** nur beim Ausliefern (withTexts): Zahlungsinfo der Orga ohne die angehängten Kontodaten */
  ownPaymentText?: string;
  /** Verwendungszweck mit dem Namen der anmeldenden Person („SPIEL27-0042 Anna Beispiel“), sonst nur die Nummer */
  refName: boolean;
  /** rein private Veranstaltung: kein Datenschutzhinweis auf der Anmeldeseite, keine Bestätigung */
  privacyOff?: boolean;
  /** Monat der letzten Änderung am Datenschutztext (JJJJ-MM) – für {Stand} */
  privacyStand?: string;
  dayGuests: boolean; overnight: boolean;
  /** „unter 18“ abfragen; Minderjährige nur mit Aufsichtsperson */
  minors: boolean;
  /** kitchenNote: Hinweis der Küche auf der Anmeldeseite (was sie leisten kann und was nicht), leer = keiner */
  meals: { offered: boolean; overnight: MealsOvernight; dayGuests: MealsDay; veg: boolean; vegan: boolean; kitchenNote?: string };
  /** Preise in Cent, je Fall genau ein Feld: ohne Verpflegung (night, dayGuest) – bei „immer dabei“ inkl. Verpflegung –
   *  und bei „wählbar“ zusätzlich mit Verpflegung (nightMeals, dayGuestMeals). Je Zimmerart entsprechend price_night / price_night_meals. */
  prices: { dayGuest: number; dayGuestMeals: number; night: number; nightMeals: number };
  /** USA: Sales Tax in Prozent, die auf die Preise aufgeschlagen wird (0 = keine). Wirkt nur mit „Land des Veranstalters“ USA, siehe addedTax(). */
  salesTax?: number;
  /** Tarife/Ermäßigungen (frei benannt, beliebig viele, leer = keine): jede Person wählt bei der Anmeldung höchstens einen. */
  tariffs: Tariff[];
  /** Plätze vergibt die Orga (Standard): neue Anmeldungen sind erst „eingegangen“; „auto“: sofort angemeldet bzw. Warteliste, wenn voll. */
  admission: 'orga' | 'auto';
  /** Wer darf sich anmelden? all = alle mit der Adresse, invite = nur mit Einladungslink,
   *  phase = erst nur mit Einladung, ab publicFrom für alle. Die Orga darf immer eintragen. */
  access: RegAccess;
  /** nur bei access = phase: ab wann alle sich anmelden dürfen („JJJJ-MM-TT HH:MM“, Zeitzone der Con) */
  publicFrom: string;
  /** nur bei access = phase: so viele Tage vor „für alle offen“ Eingeladene ohne Anmeldung per Mail erinnern – mehrere möglich,
   *  absteigend sortiert (leer = keine Erinnerung). Früher eine Zahl; remindList() liest beides. */
  remindDays: number[];
  /** Stornoregel: bis dahin kostenlos stornieren („JJJJ-MM-TT HH:MM“, leer = keine Regel) und was danach gilt */
  freeCancelUntil: string; cancelNote: string;
  /** Rechtliches (recht.ts): Zahlungsart zu Beginn der Anmeldung, Hinweis zum Widerrufsrecht (automatisch nach Land, eigener Text oder keiner), Pauschalreise */
  payWay?: string; withdraw?: Withdrawal; withdrawText?: string; travel?: Travel;
  /** nur wirksam geladen, nie gespeichert: gibt es Pinnwand-Zugänge (Modul „Teilnehmer-Konten“)? Für Mailtexte. */
  boardAccess?: boolean;
  /** nur wirksam geladen, nie gespeichert: Modul „Preise & Zahlung“ an? Aus: alles kostenlos, kein Zahlungstext, keine Stornoregel. */
  payment?: boolean;
}
/** Ein Tarif: Ermäßigung in Prozent vom Preis der Person oder als fester Betrag (Cent) – pro Nacht/Tag oder einmal. */
export interface Tariff { id: string; label: string; kind: 'percent' | 'fixed'; amount: number; per: 'unit' | 'once'; hint: string }
export const MAX_TARIFFS = 20;
export const DEFAULT_CANCEL_NOTE = 'Danach ist eine Rückzahlung nicht garantiert.';
export const REMIND_DAYS = [1, 2, 3, 7] as const;
/** Erinnerungen als Liste: alte Einzelzahl (0 = keine) oder Liste; doppelte raus, absteigend (früheste Erinnerung zuerst). */
export function remindList(v: unknown): number[] {
  const a = Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v];
  return [...new Set(a.map(Number).filter(n => n !== 0))].sort((x, y) => y - x);
}
export type RegAccess = 'all' | 'invite' | 'phase';
const defaultRefPrefix = (slug: string) => slug.replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase();
export const defaultRegSettings = (con: Pick<ConRow, 'slug'>): RegSettings => ({
  enabled: false, opensAt: '', closesAt: '', editUntil: '', maxDayGuests: null, nightPlaces: null, maxWaitlist: null, roomChoice: true, priceByType: true, genderDiverse: false, roommateWish: true, askGender: true, askSmoker: true,
  infoText: '', privacyText: '', paymentText: '', refPrefix: defaultRefPrefix(con.slug), refName: false,
  dayGuests: true, overnight: true, minors: true,
  meals: { offered: false, overnight: 'included', dayGuests: 'optional', veg: false, vegan: false, kitchenNote: '' },
  prices: { dayGuest: 0, dayGuestMeals: 0, night: 0, nightMeals: 0 },
  tariffs: [],
  admission: 'orga',
  access: 'all', publicFrom: '', remindDays: [2], freeCancelUntil: '', cancelNote: DEFAULT_CANCEL_NOTE, payWay: '', withdraw: 'auto', withdrawText: '', travel: EMPTY_TRAVEL, ...NO_WAYS,
});

/** raw: so wie gespeichert (für die Verwaltung); sonst wirksam, d. h. mit den Folgen ausgeschalteter Module. */
export async function loadRegSettings(env: Env, con: ConRow, raw = false): Promise<RegSettings> {
  return regSettingsFrom(con, await env.DB.prepare('SELECT data FROM reg_settings WHERE con_id = ?').bind(con.id).first<{ data: string }>(), raw);
}
/** Wirksame Einstellungen mehrerer Cons mit einer einzigen Abfrage (Startseite), Schlüssel = Con-ID. */
export async function loadRegSettingsOf(env: Env, cons: ConRow[]): Promise<Map<string, RegSettings>> {
  if (!cons.length) return new Map();
  const { results } = await env.DB.prepare('SELECT con_id, data FROM reg_settings WHERE con_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(cons.map(c => c.id))).all<{ con_id: string; data: string }>();
  const rows = new Map(results.map(x => [x.con_id, x]));
  return new Map(cons.map(c => [c.id, regSettingsFrom(c, rows.get(c.id) || null)]));
}
export function regSettingsFrom(con: ConRow, r: { data: string } | null, raw = false): RegSettings {
  const d = defaultRegSettings(con);
  let out = d;
  if (r) {
    try {
      const s = JSON.parse(r.data);
      const { mealsDay: _old, ...prices } = s.prices || {}; // „Verpflegung pro Tag“ gibt es nicht mehr (Migration 0027)
      out = { ...d, ...s, meals: { ...d.meals, ...(s.meals || {}) }, prices: { ...d.prices, ...prices } };
      out.remindDays = remindList(out.remindDays);
    } catch { out = d; }
  }
  if (raw) return out;
  // Wirksam: Modul „Übernachtung & Zimmer“ aus → nur Tagesgäste; „Einladungen“ aus → Anmeldung für alle;
  // „Preise & Zahlung“ aus → alle Preise 0, keine Tarife, kein Zahlungstext, keine Stornoregel (neue Anmeldungen kosten nichts).
  // Die gespeicherte Einstellung bleibt für später erhalten.
  const mods = modulesOf(con);
  return { ...out, ...(mods.zimmer ? {} : { overnight: false, dayGuests: true }), ...(mods.einladungen ? {} : { access: 'all' as const }),
    ...(mods.zahlung ? {} : { prices: { dayGuest: 0, dayGuestMeals: 0, night: 0, nightMeals: 0 }, priceByType: false, tariffs: [], paymentText: '', ...NO_ACCOUNT, ...NO_WAYS, freeCancelUntil: '', cancelNote: '' }),
    boardAccess: mods.konten, payment: mods.zahlung };
}

/** Konto für Überweisungen aus der Eingabe; fehlt ein Feld (ältere Oberfläche), bleibt der gespeicherte Wert. */
export function accountIn(input: Record<string, unknown>, old: RegSettings) {
  const had = Object.fromEntries(Object.keys(NO_ACCOUNT).map(k => [k, old[k as keyof typeof NO_ACCOUNT] || ''])) as typeof NO_ACCOUNT;
  if (Object.keys(NO_ACCOUNT).every(k => input[k] === undefined)) return had;
  const b: Record<string, unknown> = { ...had, ...Object.fromEntries(Object.keys(NO_ACCOUNT).filter(k => input[k] !== undefined).map(k => [k, input[k]])) };
  const raw = String(b.payIban ?? '').replace(/[\s-]/g, '').toUpperCase(), holder = line(b.payHolder, 70, 'den Kontoinhaber', false), bic = String(b.payBic ?? '').replace(/\s/g, '').toUpperCase();
  if (raw && !ibanOk(raw)) fail(400, 'Die IBAN stimmt nicht. Bitte prüf sie noch einmal.');
  if (isQrIban(raw)) fail(400, 'Das ist eine QR-IBAN. Bitte die normale IBAN des Kontos eintragen, sonst lehnt die Bank die Zahlung ab.');
  const paySort = cleanSortCode(b.paySort), payRouting = cleanRouting(b.payRouting), payAccount = cleanAccountNo(b.payAccount);
  const payAddress = multiline(b.payAddress, 200).trim();
  if (payAccount && !paySort && !payRouting) fail(400, rules().pay === 'us' ? 'Zur Kontonummer gehört die Routingnummer.' : 'Zur Kontonummer gehört der Sort Code.');
  if ((paySort || payRouting) && !payAccount) fail(400, 'Bitte auch die Kontonummer eintragen.');
  if ((raw || payAccount) && !holder) fail(400, 'Bitte auch den Kontoinhaber eintragen.');
  if (bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)) fail(400, 'Der BIC hat 8 oder 11 Zeichen.');
  return { payHolder: holder, payIban: ibanText(raw), payBic: bic, payAddress, paySort, payRouting, payAccount };
}

const ACCESS_TXT: Record<string, string> = { all: 'Alle', invite: 'Nur mit Einladung', phase: 'Erst Einladung, dann alle' };
/** Bezeichnungen der Einstellungen fürs Protokoll (wie in der Verwaltung). */
export const REG_LABELS: Record<string, string> = {
  enabled: 'Anmeldung ist offen', opensAt: 'Offen ab', closesAt: 'Anmeldeschluss', editUntil: 'Ändern und Stornieren bis',
  maxDayGuests: 'Tagesgäste pro Tag', nightPlaces: 'Übernachtungsplätze (Gesamtzahl)', maxWaitlist: 'Warteliste höchstens', roomChoice: 'Zimmerart bei der Anmeldung wählen', priceByType: 'Preis je Zimmerart',
  genderDiverse: 'Geschlecht „divers“', roommateWish: 'Zimmerwünsche abfragen', askGender: 'Geschlecht abfragen', askSmoker: 'Rauchen abfragen', privacyOff: 'Kein Datenschutzhinweis (private Veranstaltung)', infoText: 'Infotext', privacyText: 'Datenschutzhinweis', paymentText: 'Zahlungsinfo', payHolder: 'Kontoinhaber', payIban: 'IBAN', payBic: 'BIC', payTransfer: 'Zahlungsweg Überweisung', payPaypal: 'Zahlungsweg PayPal', paypalTo: 'PayPal-Name oder -Adresse', payWero: 'Zahlungsweg Wero', weroTo: 'Wero-Nummer oder -Adresse', weroLink: 'Wero-Zahlungslink', payByCard: 'Zahlungsweg Karte', cardLink: 'Zahlungslink für Karte', wayDiscounts: 'Rabatt je Zahlungsweg', payOther: 'Weiterer Zahlungsweg', otherWays: 'Weitere Zahlungswege', refPrefix: 'Kürzel Verwendungszweck', refName: 'Name im Verwendungszweck',
  dayGuests: 'Tagesgäste', overnight: 'Übernachtung', minors: '„Unter 18“ abfragen', 'meals.offered': 'Verpflegung angeboten', 'meals.overnight': 'Verpflegung bei Übernachtung',
  'meals.dayGuests': 'Verpflegung für Tagesgäste', 'meals.veg': 'Vegetarisch', 'meals.vegan': 'Vegan', 'meals.kitchenNote': 'Hinweis der Küche', 'prices.dayGuest': 'Preis Tagesgast|€', 'prices.dayGuestMeals': 'Preis Tagesgast mit Verpflegung|€',
  'prices.night': 'Preis pro Nacht|€', 'prices.nightMeals': 'Preis pro Nacht mit Verpflegung|€', tariffs: 'Tarife', salesTax: 'Sales Tax (%)', admission: 'Plätze vergibt die Orga',
  access: 'Wer darf sich anmelden', publicFrom: 'Für alle offen ab', remindDays: 'Erinnerung (Tage vorher)', freeCancelUntil: 'Kostenlos stornieren bis', cancelNote: 'Danach gilt', payWay: 'Zahlungsart', withdraw: 'Hinweis zum Widerrufsrecht', withdrawText: 'Eigener Hinweis zum Widerrufsrecht', 'travel.status': 'Pauschalreise', 'travel.organiser': 'Reiseveranstalter', 'travel.insurerName': 'Absicherer', 'travel.insurerAddress': 'Anschrift des Absicherers', 'travel.insurerPhone': 'Telefon des Absicherers', 'travel.insurerEmail': 'E-Mail des Absicherers', 'travel.certificate': 'Sicherungsschein', 'travel.contact': 'Notruf oder Kontaktstelle', 'travel.minPeople': 'Mindestteilnehmerzahl', 'travel.minUntil': 'Absage bis', 'travel.mobility': 'Eignung bei eingeschränkter Mobilität', 'travel.entry': 'Einreise und Gesundheit', 'travel.noAdvance': 'Keine Zahlung vor dem Ende der Con',
  
};

/* ---------- Prüfen ---------- */
const MAX_CENTS = 1_000_000; // 10.000 €
/** Betrag einer ganzen Anmeldung (Zahlung, fester Betrag): Mehrere Personen kommen zusammen über die Grenze für einen Einzelpreis. */
export const centsSum = (v: unknown, label: string) => cents(v, label, 10_000_000);
export function cents(v: unknown, label: string, max = MAX_CENTS): number {
  if (v === '' || v == null) return 0;
  const n = typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v.trim())) ? Number(v) : NaN; // kein true, kein „1e4“
  if (!Number.isInteger(n) || n < 0 || n > max) fail(400, max > MAX_CENTS ? label + ': bitte einen Betrag zwischen 0 und 100.000 ' + symbol() + ' angeben.' : label + ': bitte einen Betrag zwischen 0 und 10.000 ' + symbol() + ' angeben.');
  return n;
}
function stamp(v: unknown, label: string): string {
  const t = String(v ?? '').trim().replace('T', ' ');
  if (!t) return '';
  const m = t.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/);
  if (!m || Number.isNaN(Date.parse(m[1] + 'T' + m[2] + ':00Z'))) fail(400, label + ': bitte Datum und Uhrzeit wählen.');
  return m![1] + ' ' + m![2];
}
const stampMs = (s: string, tz: string) => s ? zonedMs(s.slice(0, 10), s.slice(11), tz) : 0;
const pick = <T extends string>(v: unknown, list: readonly T[], label: string): T => {
  const s = String(v ?? '') as T;
  if (!list.includes(s)) fail(400, label + ': ungültige Auswahl.');
  return s;
};

/** Tarife prüfen; eine schon vorhandene id bleibt (Umbenennen behält die Auswahl der Angemeldeten), sonst neue id. */
function tariffsIn(v: unknown, old: Tariff[]): Tariff[] {
  const a = Array.isArray(v) ? v : [];
  if (a.length > MAX_TARIFFS) fail(400, 'Höchstens ' + MAX_TARIFFS + ' Tarife.');
  const known = new Set(old.map(t => t.id)), seen = new Set<string>();
  return a.map((x: Record<string, unknown>, i) => {
    const label = line(x?.label, 40, 'einen Namen für Tarif ' + (i + 1));
    if (seen.has(nameKey(label))) fail(400, 'Den Tarif „' + label + '“ gibt es zweimal.');
    seen.add(nameKey(label));
    const kind = pick(x.kind, ['percent', 'fixed'] as const, 'Tarif „' + label + '“');
    const amount = kind === 'percent' ? Number(x.amount) : cents(x.amount, 'Tarif „' + label + '“');
    if (kind === 'percent' && (!Number.isInteger(amount) || amount < 1 || amount > 100)) fail(400, 'Tarif „' + label + '“: bitte 1 bis 100 % angeben.');
    if (kind === 'fixed' && !amount) fail(400, 'Tarif „' + label + '“: bitte einen Betrag angeben.');
    const per = kind === 'percent' ? 'unit' : pick(x.per ?? 'unit', ['unit', 'once'] as const, 'Tarif „' + label + '“');
    const id = typeof x.id === 'string' && known.has(x.id) ? x.id : crypto.randomUUID();
    return { id, label, kind, amount, per, hint: line(x.hint, 120, 'den Hinweis', false) };
  });
}
/** „−50 %“, „−5,00 € pro Nacht/Tag“, „−10,00 € einmal“ */
export const tariffEffect = (t: Tariff) => t.kind === 'percent' ? '−' + t.amount + ' %' : '−' + euro(t.amount) + (t.per === 'once' ? ' einmal' : ' pro Nacht/Tag');

export function regSettingsInput(b: Record<string, unknown>, con: ConRow, old: RegSettings): RegSettings {
  const m = (b.meals || {}) as Record<string, unknown>, p = (b.prices || {}) as Record<string, unknown>;
  const s: RegSettings = {
    enabled: b.enabled === true,
    opensAt: stamp(b.opensAt, 'Anmeldung offen ab'),
    closesAt: stamp(b.closesAt, 'Anmeldeschluss'),
    editUntil: stamp(b.editUntil, 'Ändern und Stornieren bis'),
    maxDayGuests: b.maxDayGuests === undefined ? old.maxDayGuests ?? null : b.maxDayGuests === '' || b.maxDayGuests === null ? null : Number(b.maxDayGuests),
    nightPlaces: b.nightPlaces === undefined ? old.nightPlaces ?? null : b.nightPlaces === '' || b.nightPlaces === null ? null : Number(b.nightPlaces),
    maxWaitlist: b.maxWaitlist === undefined ? old.maxWaitlist ?? null : b.maxWaitlist === '' || b.maxWaitlist === null ? null : Number(b.maxWaitlist),
    roomChoice: b.roomChoice === undefined ? old.roomChoice !== false : b.roomChoice !== false,
    priceByType: b.priceByType === undefined ? old.priceByType !== false : b.priceByType !== false,
    genderDiverse: b.genderDiverse === undefined ? old.genderDiverse === true : b.genderDiverse === true,
    roommateWish: b.roommateWish === undefined ? old.roommateWish !== false : b.roommateWish !== false,
    askGender: b.askGender === undefined ? old.askGender !== false : b.askGender !== false,
    askSmoker: b.askSmoker === undefined ? old.askSmoker !== false : b.askSmoker !== false,
    infoText: multiline(b.infoText, 5000),
    privacyOff: b.privacyOff === undefined ? old.privacyOff === true : b.privacyOff === true,
    privacyStand: multiline(b.privacyText, 12000) !== (old.privacyText || '') ? new Date().toISOString().slice(0, 7) : old.privacyStand || '',
    privacyText: multiline(b.privacyText, 12000), // ganze Datenschutzerklärung passt hinein (Vorlage: docs/Datenschutz-Vorlage.md)
    paymentText: multiline(b.paymentText, 1000),
    ...accountIn(b, old), ...waysIn(b, old, modulesOf(con).zahlung !== false),
    refPrefix: String(b.refPrefix ?? old.refPrefix).trim().toUpperCase(),
    refName: b.refName === undefined ? old.refName === true : b.refName === true,
    dayGuests: b.dayGuests !== false,
    overnight: b.overnight !== false,
    minors: b.minors !== false,
    meals: {
      offered: m.offered === true,
      overnight: pick(m.overnight ?? 'included', ['included', 'optional', 'none'] as const, 'Verpflegung bei Übernachtung'),
      dayGuests: pick(m.dayGuests ?? 'optional', ['none', 'optional', 'required'] as const, 'Verpflegung für Tagesgäste'),
      veg: m.veg === true, vegan: m.vegan === true,
      kitchenNote: m.kitchenNote === undefined ? old.meals.kitchenNote || '' : multiline(m.kitchenNote, 600),
    },
    prices: { dayGuest: cents(p.dayGuest === undefined ? old.prices.dayGuest : p.dayGuest, 'Preis Tagesgast'),
      dayGuestMeals: cents(p.dayGuestMeals === undefined ? old.prices.dayGuestMeals : p.dayGuestMeals, 'Preis Tagesgast mit Verpflegung'),
      night: cents(p.night === undefined ? old.prices.night : p.night, 'Preis pro Nacht'),
      nightMeals: cents(p.nightMeals === undefined ? old.prices.nightMeals : p.nightMeals, 'Preis pro Nacht mit Verpflegung') },
    salesTax: b.salesTax === undefined ? old.salesTax || 0 : taxRateIn(b.salesTax) ?? fail(400, 'Sales Tax: bitte einen Satz von 0 bis 25 % angeben (höchstens vier Nachkommastellen).'),
    tariffs: b.tariffs === undefined ? old.tariffs || [] : tariffsIn(b.tariffs, old.tariffs || []),
    admission: b.admission === undefined ? (old.admission === 'auto' ? 'auto' : 'orga') : b.admission === 'auto' ? 'auto' : 'orga',
    access: b.access === undefined ? old.access || 'all' : pick(b.access, ['all', 'invite', 'phase'] as const, 'Wer darf sich anmelden?'),
    publicFrom: b.publicFrom === undefined ? old.publicFrom || '' : stamp(b.publicFrom, 'Für alle offen ab'),
    remindDays: b.remindDays === undefined ? remindList(old.remindDays ?? [2]) : remindList(b.remindDays),
    freeCancelUntil: b.freeCancelUntil === undefined ? old.freeCancelUntil || '' : stamp(b.freeCancelUntil, 'Kostenlos stornieren bis'),
    cancelNote: b.cancelNote === undefined ? old.cancelNote ?? DEFAULT_CANCEL_NOTE : multiline(b.cancelNote, 300).trim(),
    payWay: b.payWay === undefined ? old.payWay || '' : line(b.payWay, 120, 'die Zahlungsart', false),
    withdraw: withdrawIn(b.withdraw, old.withdraw), withdrawText: b.withdrawText === undefined ? old.withdrawText || '' : multiline(b.withdrawText, 1000).trim(),
    travel: travelIn(b.travel, old.travel, con),
  };
  if (s.withdraw === 'own' && !s.withdrawText) fail(400, 'Bitte den eigenen Hinweis zum Widerrufsrecht eintragen oder „Automatisch“ wählen.');
  if (s.access !== 'phase') s.publicFrom = '';
  if (s.maxDayGuests !== null && (!Number.isInteger(s.maxDayGuests) || s.maxDayGuests < 0 || s.maxDayGuests > 5000)) fail(400, s.overnight ? 'Tagesgäste pro Tag: bitte eine Zahl von 0 bis 5000 oder leer lassen.' : 'Plätze pro Tag: bitte eine Zahl von 0 bis 5000 oder leer lassen.');
  if (s.nightPlaces !== null) {
    if (!Number.isInteger(s.nightPlaces) || s.nightPlaces < 1 || s.nightPlaces > 5000) fail(400, 'Übernachtungsplätze: bitte eine Zahl von 1 bis 5000 oder leer lassen.');
    s.roomChoice = false; // ohne feste Zimmer keine Zimmerwahl; bleibt auch so gespeichert (kein stiller Preiswechsel beim Zurückwechseln)
  }
  if (s.maxWaitlist !== null && (!Number.isInteger(s.maxWaitlist) || s.maxWaitlist < 0 || s.maxWaitlist > 5000)) fail(400, 'Warteliste: bitte eine Zahl von 0 (keine Warteliste) bis 5000 oder leer lassen (unbegrenzt).');
  if (!/^[A-Z0-9-]{0,10}$/.test(s.refPrefix)) fail(400, 'Anfang des Verwendungszwecks: höchstens 10 Zeichen, nur Buchstaben, Ziffern und Bindestrich.');
  if (!s.dayGuests && !s.overnight) fail(400, 'Bitte Tagesgäste, Übernachtung oder beides anbieten.');
  const tz = con.time_zone;
  if (s.opensAt && s.closesAt && stampMs(s.closesAt, tz) <= stampMs(s.opensAt, tz)) fail(400, 'Der Anmeldeschluss muss nach dem Beginn der Anmeldung liegen.');
  if (s.freeCancelUntil && old.payment !== false) { // ohne „Preise & Zahlung“ gibt es das Feld nicht
    // Nach „Ändern und Stornieren bis“ storniert niemand mehr selbst – eine spätere Frist wäre irreführend
    const edit = s.editUntil || s.closesAt;
    if (edit && stampMs(s.freeCancelUntil, tz) > stampMs(edit, tz)) fail(400, '„Kostenlos stornieren bis“ darf nicht nach „Ändern und Stornieren bis“ liegen' + (s.editUntil ? '' : ' (leer = Anmeldeschluss)') + '.');
    if (!edit && stampMs(s.freeCancelUntil, tz) > zonedMs(con.first_day, con.start_time || '00:00', tz)) fail(400, '„Kostenlos stornieren bis“ darf nicht nach dem Beginn der Con liegen.');
  }
  if (s.remindDays.some(n => !(REMIND_DAYS as readonly number[]).includes(n))) fail(400, 'Erinnerung: ungültige Auswahl.');
  if (s.access === 'phase') {
    if (!s.publicFrom) fail(400, 'Bitte angeben, ab wann die Anmeldung für alle offen ist.');
    if (s.opensAt && stampMs(s.publicFrom, tz) <= stampMs(s.opensAt, tz)) fail(400, '„Für alle offen ab“ muss nach „Offen ab“ liegen, sonst gibt es keine Zeit nur für Eingeladene.');
    if (s.closesAt && stampMs(s.publicFrom, tz) >= stampMs(s.closesAt, tz)) fail(400, '„Für alle offen ab“ muss vor dem Anmeldeschluss liegen.');
  }
  return s;
}

/** Hinweise für die Orga (blockieren nichts). */
export function regWarnings(s: RegSettings, types: { beds: number; count: number; name?: string; priceNight?: number; priceNightMeals?: number }[]): string[] {
  const w: string[] = [];
  const fromRooms = s.overnight && s.nightPlaces == null; // mit Gesamtzahl dürfen die Zimmer später kommen
  if (fromRooms && !types.length) w.push('Übernachtung ist angeboten, aber es gibt noch keine Zimmerart. Damit gibt es 0 Plätze mit Übernachtung.');
  if (fromRooms && types.length && !types.some(t => t.count > 0)) w.push('Die Zimmerarten haben noch keine Zimmer (Anzahl 0). Damit gibt es 0 Plätze mit Übernachtung.');
  const nightRule = mealRule(s, 'night'), dayRule = mealRule(s, 'day'), pay = s.payment !== false;
  if (pay && s.overnight && singleNightPrice(s) && !s.prices.night) w.push('Preis pro Nacht (Anmeldung einrichten › Preise) steht noch auf 0 ' + symbol() + '.');
  if (pay && s.dayGuests && !s.prices.dayGuest)
    w.push(s.overnight ? 'Preis für Tagesgäste steht noch auf 0 ' + symbol() + ' (Verpflegung & Preise). Ihre Anmeldungen kosten dann nichts und bekommen keine Rechnung.'
      : 'Preis für die Teilnahme steht noch auf 0 ' + symbol() + ' (Verpflegung & Preise). Anmeldungen kosten dann nichts und bekommen keine Rechnung.');
  // Preis je Zimmerart: eine Art ohne Preis, während andere etwas kosten – wahrscheinlich vergessen
  if (pay && s.overnight && !singleNightPrice(s)) {
    const withRooms = types.filter(t => t.count > 0), free = withRooms.filter(t => !t.priceNight);
    if (free.length && free.length < withRooms.length) w.push('Preis pro Nacht fehlt bei ' + free.map(t => t.name).join(', ') + ' (Anmeldung einrichten › Preise). Andere Zimmerarten kosten etwas.');
  }
  if (pay && s.overnight && nightRule === 'optional') {
    if (singleNightPrice(s) ? !s.prices.nightMeals : types.some(t => t.count > 0 && !t.priceNightMeals))
      w.push('Übernachtung mit Verpflegung: ' + (singleNightPrice(s) ? 'der Preis fehlt' : 'Preis fehlt bei ' + types.filter(t => t.count > 0 && !t.priceNightMeals).map(t => t.name).join(', ')) + ' (Verpflegung & Preise).');
  }
  if (pay && s.dayGuests && dayRule === 'optional' && !s.prices.dayGuestMeals) w.push(s.overnight ? 'Tagesgast mit Verpflegung: der Preis fehlt (Verpflegung & Preise).' : 'Teilnahme mit Verpflegung: der Preis fehlt (Verpflegung & Preise).');
  if (s.meals.offered && !s.meals.veg && !s.meals.vegan) w.push('Verpflegung ohne vegetarische oder vegane Auswahl. Gewollt?');
  if (s.privacyOff) { /* private Veranstaltung: ohne Datenschutzhinweis */ }
  else if (s.enabled && !s.privacyText) w.push('Es fehlt ein Datenschutztext für die Anmeldeseite.');
  else if (/\[[^\]\n]{2,}\]/.test(s.privacyText)) w.push('Im Datenschutztext stehen noch Stellen in [eckigen Klammern] aus der Vorlage (Anmeldung einrichten › Texte).');
  return w;
}

/* ---------- Kosten ---------- */
export interface CostType { id: string; name: string; price_night: number; price_night_meals: number }
export interface CostPerson { stay: 'day' | 'night'; days: string[]; lodgingTypeId?: string | null; meals?: boolean; tariffId?: string }
/** tariff: Ermäßigungszeile (sum negativ); tax: aufgeschlagene Steuer (USA) */
export interface CostLine { label: string; qty: number; unit: number; sum: number; tariff?: boolean; tax?: boolean }
/** Satz, der auf die Preise aufgeschlagen wird: nur in den USA, sonst 0 (dort sind alle Preise Endpreise). */
export const addedTax = (s: Pick<RegSettings, 'salesTax'>): number => (rules().tax as { addOn?: boolean }).addOn && s.salesTax ? s.salesTax : 0;

/** Muss die Person Verpflegung haben, darf sie wählen, oder gibt es keine? */
export function mealRule(s: RegSettings, stay: 'day' | 'night'): 'none' | 'optional' | 'required' {
  if (!s.meals.offered) return 'none';
  if (stay === 'night') return s.meals.overnight === 'included' ? 'required' : s.meals.overnight === 'none' ? 'none' : 'optional';
  return s.meals.dayGuests;
}

/** Ein Übernachtungspreis für alle: ohne Zimmerwahl immer, sonst wenn so eingestellt. */
export const singleNightPrice = (s: Pick<RegSettings, 'roomChoice' | 'priceByType'>) => s.roomChoice === false || s.priceByType === false;

/** Kostenzeilen einer Person: Preis, Ermäßigung und (nur USA) die aufgeschlagene Steuer als eigene Zeile. */
export function personCost(s: RegSettings, types: Map<string, CostType>, p: CostPerson, off: CostLine[] = []): CostLine[] {
  const lines = [...netCost(s, types, p), ...off], rate = addedTax(s), tax = taxOn(lines.reduce((a, l) => a + l.sum, 0), rate);
  return tax > 0 ? [...lines, { label: 'Sales Tax', qty: 1, unit: tax, sum: tax, tax: true }] : lines;
}
/** Preis der Person mit Tarif: Ermäßigung als eigene Zeile, höchstens so viel wie der Preis (nie unter 0). */
export function netCost(s: RegSettings, types: Map<string, CostType>, p: CostPerson): CostLine[] {
  const base = basePersonCost(s, types, p), t = p.tariffId ? (s.tariffs || []).find(x => x.id === p.tariffId) : undefined;
  if (!t || !base.length) return base;
  const n = base[0].qty, sum = base.reduce((a, l) => a + l.sum, 0);
  const off = Math.min(sum, t.kind === 'percent' ? Math.round(sum * t.amount / 100) : t.per === 'once' ? t.amount : n * t.amount);
  return off > 0 ? [...base, { label: t.label + ' (' + tariffEffect(t) + ')', qty: 1, unit: -off, sum: -off, tariff: true }] : base;
}
export function basePersonCost(s: RegSettings, types: Map<string, CostType>, p: CostPerson): CostLine[] {
  const n = p.days.length, rule = mealRule(s, p.stay), chosen = rule === 'optional' && !!p.meals;
  if (!n) return [];
  // „immer dabei“: der Preis enthält die Verpflegung; „wählbar“: eigener Preis mit Verpflegung
  const what = rule === 'required' ? ' inkl. Verpflegung' : chosen ? ' mit Verpflegung' : '';
  const line = (label: string, unit: number): CostLine[] => [{ label, qty: n, unit, sum: n * unit }];
  if (p.stay === 'night') {
    if (singleNightPrice(s)) return line('Übernachtung' + what + ' pro Nacht', chosen ? s.prices.nightMeals : s.prices.night);
    const t = p.lodgingTypeId ? types.get(p.lodgingTypeId) : undefined;
    if (!t) return [];
    return line(t.name + what + ' pro Nacht', chosen ? t.price_night_meals : t.price_night);
  }
  // ohne eigene Übernachtung gibt es keine „Tagesgäste“, nur Teilnehmende
  return line((s.overnight ? 'Tagesgast' : 'Teilnahme') + what + ' pro Tag', chosen ? s.prices.dayGuestMeals : s.prices.dayGuest);
}
export function registrationCost(s: RegSettings, types: Map<string, CostType>, persons: CostPerson[]) {
  const per = persons.map(p => personCost(s, types, p));
  return { persons: per, total: per.flat().reduce((a, l) => a + l.sum, 0) };
}
export const euro = (c: number) => money(c);

/* ---------- Zimmerarten und Zimmer ---------- */
interface TypeRow { id: string; con_id: string; name: string; short: string; beds: number; max_beds: number | null; price_night: number; price_night_meals: number; sort: number }
interface RoomRow { id: string; type_id: string; label: string; label_key: string; sort: number; beds: number | null }

async function typesWithRooms(env: Env, con: ConRow) {
  const [types, rooms, occ] = await Promise.all([
    env.DB.prepare('SELECT * FROM lodging_types WHERE con_id = ? ORDER BY sort, name').bind(con.id).all<TypeRow>(),
    env.DB.prepare('SELECT id, type_id, label, label_key, sort, beds FROM lodgings WHERE con_id = ? ORDER BY sort').bind(con.id).all<RoomRow>(),
    env.DB.prepare(`SELECT r.lodging_id AS id, COUNT(*) AS n FROM registrants r JOIN registrations g ON g.id = r.registration_id
                    WHERE r.con_id = ? AND r.lodging_id IS NOT NULL AND g.status != 'cancelled' GROUP BY r.lodging_id`).bind(con.id).all<{ id: string; n: number }>(),
  ]);
  const used = new Map(occ.results.map(o => [o.id, o.n]));
  return types.results.map(t => {
    // beds = Belegung (Standard, höchstens so viele wie Betten im Zimmer), maxBeds = Betten im Zimmer (von Hand bis hierhin belegbar)
    const max = t.max_beds ?? t.beds;
    const rs = rooms.results.filter(r => r.type_id === t.id).map(r => ({ id: r.id, label: r.label, occupied: used.get(r.id) || 0, beds: Math.min(t.beds, r.beds ?? max), maxBeds: r.beds ?? max, bedsOwn: r.beds }));
    return { id: t.id, name: t.name, short: t.short, beds: t.beds, maxBeds: max, count: rs.length, capacity: rs.reduce((a, r) => a + r.beds, 0), priceNight: t.price_night, priceNightMeals: t.price_night_meals, sort: t.sort, rooms: rs };
  });
}

/** mode/split: Rechnungseinstellungen der Con (Standard: ohne Steuer). form/status: Rechtsform und Steuerstatus der Instanz, '' = nicht angegeben. */
async function taxHint(env: Env, con: ConRow) {
  const r = (settingsOf(con) as unknown as { rechnung?: { taxMode?: string; split?: unknown } }).rechnung || {}, f = await loadForm(env);
  return { mode: r.taxMode === 'rate' || r.taxMode === 'margin' ? r.taxMode : 'none', split: splitOn(r.split) as boolean, form: f?.form || '', status: f?.steuer || '' };
}
/** Nur für Admins. Auch Cons ohne gespeicherte Einstellungen haben schon eine Vorsilbe. */
async function prefixWarnings(env: Env, con: ConRow, prefix: string, lang: Lang): Promise<string[]> {
  const { results } = await env.DB.prepare(`SELECT c.name, c.slug,
      CASE WHEN json_valid(r.data) THEN json_extract(r.data, '$.refPrefix') END AS prefix
    FROM cons c LEFT JOIN reg_settings r ON r.con_id = c.id WHERE c.id != ? ORDER BY c.name, c.slug`)
    .bind(con.id).all<{ name: string; slug: string; prefix: string | null }>();
  return results.filter(c => (c.prefix ?? defaultRefPrefix(c.slug)) === prefix)
    .map(c => tf('Bei {*} ist der Anfang des Verwendungszwecks gleich. Prüfe bei Überweisungen, zu welcher Con sie gehören.', lang, c.name + ' (' + c.slug + ')'));
}

/** Orga: alles für die Einstellungen der Anmeldung auf einen Blick. */
export async function getRegAdmin(req: Request, env: Env, con: ConRow) {
  const { admin } = await requireOrga(req, env, con);
  const [row, types, counts, lang] = await Promise.all([
    env.DB.prepare('SELECT data, updated_ms FROM reg_settings WHERE con_id = ?').bind(con.id).first<{ data: string; updated_ms: number }>(),
    typesWithRooms(env, con),
    env.DB.prepare(`SELECT g.status, COUNT(*) AS n FROM registrants r JOIN registrations g ON g.id = r.registration_id WHERE r.con_id = ? GROUP BY g.status`).bind(con.id).all<{ status: string; n: number }>(),
    langOf(req, env),
  ]);
  const r = range(con), days = r.days.map(d => d.date);
  // Einstellungen, Hinweise und Zeitstempel müssen auch bei gleichzeitiger Bearbeitung zusammenpassen.
  const settings = regSettingsFrom(con, row, true), effective = regSettingsFrom(con, row);
  const warnings = regWarnings(effective, types);
  if (admin) warnings.push(...await prefixWarnings(env, con, settings.refPrefix, lang));
  return json({ demo: isDemo(env),
    stamp: row?.updated_ms || 0, // Stand der Einstellungen: beim Speichern mitschicken (veraltete Seiten abweisen)
    con: { name: con.name, slug: con.slug, logoUrl: settingsOf(con).logoUrl, begin: con.first_day + ' ' + (con.start_time || '00:00'), status: con.status },
    // Hinweise nach den wirksamen Einstellungen: Modul „Übernachtung & Zimmer“ aus → keine Zimmerwarnung, „Preise & Zahlung“ aus → keine Preiswarnung
    settings, lodgingTypes: types, warnings,
    days, nights: days.slice(0, -1), timeZone: con.time_zone,
    counts: Object.fromEntries(counts.results.map(c => [c.status, c.n])),
    // Erinnerung vor „für alle offen“: wann, wie viele Eingeladene ohne Anmeldung noch offen, wie viele schon erinnert
    reminder: await reminderInfo(env, con, settings),
    // Admins: Steuer dieser Con und Angaben aus „Land & Recht“, für den Hinweis unter „Preise“
    ...(admin ? { tax: await taxHint(env, con) } : {}),
    // wirksame Module: die Verwaltung blendet Bereiche ausgeschalteter Module aus
    modules: modulesOf(con),
    // was Teilnehmende gerade sehen (gespeicherter Stand, mit Modulen und Zeitraum)
    regStatus: regStatusOf(effective, con, lang),
  });
}

/** Wirksamer Stand der Anmeldung in einem Satz – für die Zeile unter „Anmeldung ist offen“. */
function regStatusOf(s: RegSettings, con: ConRow, L: Lang = 'de', now = Date.now()) {
  const tz = con.time_zone, r = range(con), at = (v: string) => v ? zonedMs(v.slice(0, 10), v.slice(11), tz) : 0, w = (ms: number) => whenText(ms, tz, L);
  const opens = at(s.opensAt), closes = at(s.closesAt) || r.startMs, pub = s.access === 'phase' ? at(s.publicFrom) : 0;
  const state = !s.enabled ? 'disabled' : opens && now < opens ? 'before' : now >= closes ? 'closed' : 'open';
  const until = s.closesAt ? tf('bis {*}', L, w(closes)) : tf('bis zum Beginn der Con', L);
  const who = s.access === 'invite' ? tf(' · nur mit Einladung', L)
    : s.access === 'phase' && pub && now < pub ? tf(' · zurzeit nur mit Einladung, für alle ab {*}', L, w(pub)) : '';
  const draft = con.status === 'draft' ? tf(' Die Con ist noch ein Entwurf: Die Anmeldeseite ist erst nach dem Veröffentlichen erreichbar.', L) : '';
  const text = state === 'disabled' ? tf('Gerade aus: Niemand sieht das Formular.', L)
    : state === 'before' ? tf('Eingeschaltet, öffnet am {*} ({*}){*}.', L, w(opens), until, who)
    : state === 'closed' ? (s.closesAt ? tf('Geschlossen: Anmeldeschluss war {*}.', L, w(closes)) : tf('Geschlossen: Die Con hat begonnen.', L))
    : tf('Gerade offen {*}{*}.', L, until, who);
  return { state, text: text + draft };
}

const regStamp = async (env: Env, conId: string) => (await env.DB.prepare('SELECT updated_ms FROM reg_settings WHERE con_id = ?').bind(conId).first<{ updated_ms: number }>())?.updated_ms || 0;
const STALE_REG = 'Die Einstellungen der Anmeldung wurden inzwischen geändert (von jemand anderem oder auf einem anderen Gerät). Bitte die Seite neu laden und die Änderung noch einmal machen.';

export async function saveRegSettings(req: Request, env: Env, con: ConRow) {
  const who = await requireOrga(req, env, con), at = await regStamp(env, con.id), old = await loadRegSettings(env, con, true), b = await readBody(req);
  // Seite mit altem Stand: nicht still die neueren Preise oder „Anmeldung offen“ zurücksetzen
  if (b.stamp !== undefined && Number(b.stamp) !== at) throw new ApiError(409, STALE_REG, { stale: true });
  const s = regSettingsInput(b, con, old);
  const purged = (old as unknown as { purgedMs?: number }).purgedMs; // Vermerk „Anmeldedaten gelöscht“ bleibt
  if (purged) (s as unknown as { purgedMs?: number }).purgedMs = purged;
  // Zwei verschiedene Konten im selben Text: Die Überweisung könnte auf dem falschen landen
  if (s.payIban && ibansIn(s.paymentText).some(x => x !== s.payIban!.replace(/\s/g, ''))) fail(400, 'In der Zahlungsinfo steht eine andere IBAN als im Feld „IBAN“. Bitte angleichen, sonst geht Geld aufs falsche Konto.');
  checkPageTexts([{ label: 'Infotext', text: s.infoText }, { label: 'Datenschutz', text: s.privacyText }, { label: 'Zahlungsinfo', text: s.paymentText }]);
  if (s.genderDiverse !== (old.genderDiverse === true) && !who.admin) fail(403, '„Divers“ anbieten oder nicht entscheidet ein Admin.');
  if (s.roommateWish !== (old.roommateWish !== false) && !who.admin) fail(403, 'Ob Zimmerwünsche abgefragt werden, entscheidet ein Admin.');
  if (s.askGender !== (old.askGender !== false) && !who.admin) fail(403, 'Ob nach dem Geschlecht gefragt wird, entscheidet ein Admin.');
  if (s.askSmoker !== (old.askSmoker !== false) && !who.admin) fail(403, 'Ob nach dem Rauchen gefragt wird, entscheidet ein Admin.');
  // nur speichern, wenn der Stand noch der gelesene ist (auch bei gleichzeitigem Speichern)
  const [written] = await env.DB.batch([env.DB.prepare('INSERT INTO reg_settings (con_id, data, updated_ms) VALUES (?1, ?2, ?3) ON CONFLICT (con_id) DO UPDATE SET data = excluded.data, updated_ms = excluded.updated_ms WHERE reg_settings.updated_ms = ?4')
    .bind(con.id, JSON.stringify(s), Math.max(Date.now(), at + 1), at), ...await holdPrices(env, con, { s: regSettingsFrom(con, { data: JSON.stringify(s) }) })]);
  if (!written.meta.changes) throw new ApiError(409, STALE_REG, { stale: true });
  // USA: Rechnungen und Auswertungen rechnen mit demselben Satz wie die Anmeldung
  if (addedTax(s) !== addedTax(old)) {
    const tax = addedTax(s) ? { taxMode: 'rate', taxRate: addedTax(s), dayRate: null, nightRate: null, split: null } : { taxMode: 'none' }, all = JSON.parse(con.settings || '{}');
    // Wer schon gezahlt hat, hat den alten Satz gezahlt: Bisherige Zahlungen behalten ihre Steuer
    const change = await taxChange(env, con.id, JSON.stringify({ ...all, rechnung: Object.fromEntries(Object.entries({ ...all.rechnung, ...tax }).filter(([, v]) => v !== null)) }));
    await env.DB.batch([env.DB.prepare("UPDATE cons SET settings = json_patch(COALESCE(NULLIF(settings, ''), '{}'), ?), rev = rev + 1 WHERE id = ?").bind(JSON.stringify({ rechnung: tax }), con.id), ...(change ? change.stmts('new') : [])]);
  }
  // fürs Protokoll – Auswahlwerte so, wie sie in der Verwaltung heißen
  const readable = (x: RegSettings) => ({ ...x, tariffs: (x.tariffs || []).map(t => t.label + ' (' + tariffEffect(t) + ')').join(', ') || 'keine', otherWays: (x.otherWays || []).map(w => w.name + ': ' + w.info).join(', ') || 'keine', wayDiscounts: Object.entries(x.wayDiscounts || {}).map(([k, a]) => wayName(k, 'de') + ' −' + (a.kind === 'percent' ? String(a.amount / 100).replace('.', ',') + ' %' : euro(a.amount))).join(', ') || 'keiner', admission: x.admission !== 'auto', access: ACCESS_TXT[x.access] || x.access }) as unknown as Record<string, unknown>;
  noteChanges(env, readable(old), readable(s), REG_LABELS);
  const res = await getRegAdmin(req, env, con), warnings: string[] = [], lang = await langOf(req, env);
  // Angebot abgeschaltet, das schon jemand gebucht hat: Diese Anmeldungen bleiben, wie sie sind
  const booked = async (where: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE g.con_id = ? AND g.status IN ('pending', 'confirmed', 'waitlist') AND ${where}`).bind(con.id).first<{ n: number }>())?.n || 0;
  const off = async (was: boolean, is: boolean, where: string, one: string, many: string) => { if (!was || is) return; const n = await booked(where); if (n) warnings.push(tf(n === 1 ? one : many, lang, ...(n === 1 ? [] : [n]))); };
  await off(old.overnight, s.overnight, "p.stay = 'night'", 'Übernachtung ist jetzt aus. Eine Person hat aber schon eine gebucht. Ihre Anmeldung bleibt, wie sie ist.', 'Übernachtung ist jetzt aus. {*} Personen haben aber schon eine gebucht. Ihre Anmeldungen bleiben, wie sie sind.');
  await off(old.dayGuests, s.dayGuests, "p.stay != 'night'", 'Tagesgäste sind jetzt aus. Eine Person ist aber schon so angemeldet. Ihre Anmeldung bleibt, wie sie ist.', 'Tagesgäste sind jetzt aus. {*} Personen sind aber schon so angemeldet. Ihre Anmeldungen bleiben, wie sie sind.');
  const over = await overNights(env, con, await loadRegSettings(env, con), lang);
  if (over) warnings.push(over);
  if (!warnings.length) return res;
  const data = await res.json() as { warnings: string[] };
  return json({ ...data, warnings: [...warnings, ...data.warnings] });
}

/** Mehr zugesagte Übernachtungen als Plätze? Nur ein Hinweis: Zusagen bleiben, neue Anmeldungen kommen auf die Warteliste. */
async function overNights(env: Env, con: ConRow, s: RegSettings, lang: Lang): Promise<string> {
  if (!s.overnight) return '';
  const places = nightCapacity(s, await typesOf(env, con));
  const n = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE g.con_id = ? AND g.status = 'confirmed' AND p.stay = 'night'`).bind(con.id).first<{ n: number }>())?.n || 0;
  return n <= places ? '' : n === 1 ? tf('Zugesagt ist 1 Person mit Übernachtung, Plätze gibt es jetzt {*}. Alle Zusagen bleiben.', lang, places) : tf('Zugesagt sind {*} Personen mit Übernachtung, Plätze gibt es jetzt {*}. Alle Zusagen bleiben.', lang, n, places);
}

/** Antwort nach Änderungen an den Zimmern: Hinweis „mehr zugesagt als Plätze“ – nur, wenn die Zimmer die Plätze bestimmen. */
async function afterRooms(req: Request, env: Env, con: ConRow) {
  const res = await getRegAdmin(req, env, con), s = await loadRegSettings(env, con);
  const over = s.nightPlaces == null ? await overNights(env, con, s, await langOf(req, env)) : '';
  if (!over) return res;
  const d = await res.json() as { warnings: string[] };
  return json({ ...d, warnings: [...d.warnings, over], over });
}

/** Zimmerart anlegen oder ändern; die Anzahl legt Zimmer an oder entfernt freie Zimmer (von hinten). */
export async function saveLodgingType(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), id = b.id ? String(b.id) : '';
  const name = line(b.name, 40, 'einen Namen für die Zimmerart');
  const short = line(b.short || name.slice(0, 3), 8, 'ein Kürzel');
  const beds = Number(b.beds), count = Number(b.count), maxBeds = b.maxBeds === undefined || b.maxBeds === '' || b.maxBeds === null ? beds : Number(b.maxBeds);
  if (!Number.isInteger(beds) || beds < 1 || beds > 30) fail(400, 'Belegung (Personen pro Zimmer): bitte 1 bis 30.');
  if (!Number.isInteger(maxBeds) || maxBeds < beds || maxBeds > 30) fail(400, 'Betten im Zimmer: mindestens so viele wie die Belegung (' + beds + '), höchstens 30.');
  if (!Number.isInteger(count) || count < 0 || count > 500) fail(400, 'Anzahl Zimmer: bitte 0 bis 500.');
  // Preise kommen aus „Verpflegung & Preise“; fehlen sie (Zimmerart bearbeitet), bleiben die alten
  const all = await typesWithRooms(env, con), old = id ? all.find(x => x.id === id) : undefined;
  const priceNight = b.priceNight === undefined ? (old?.priceNight ?? 0) : cents(b.priceNight, 'Preis pro Nacht');
  const priceNightMeals = b.priceNightMeals === undefined ? (old?.priceNightMeals ?? 0) : cents(b.priceNightMeals, 'Preis pro Nacht mit Essen');
  if (all.some(t => t.id !== id && nameKey(t.name) === nameKey(name))) fail(409, 'Diese Zimmerart gibt es schon.');
  const stmts: D1PreparedStatement[] = [];
  let typeId = id, rooms: { id: string; label: string; occupied: number; bedsOwn: number | null }[] = [], sort = all.length;
  if (id) {
    const t = all.find(x => x.id === id) || fail(404, 'Diese Zimmerart gibt es nicht mehr.');
    rooms = t.rooms; sort = t.sort;
    const fullest = Math.max(0, ...rooms.filter(r => r.bedsOwn == null).map(r => r.occupied));
    if (maxBeds < fullest) fail(409, 'Ein Zimmer dieser Art ist schon mit ' + fullest + ' Personen belegt. Weniger Betten geht nicht.');
    stmts.push(env.DB.prepare('UPDATE lodging_types SET name = ?, short = ?, beds = ?, max_beds = ?, price_night = ?, price_night_meals = ? WHERE id = ?').bind(name, short, beds, maxBeds === beds ? null : maxBeds, priceNight, priceNightMeals, id));
  } else {
    typeId = crypto.randomUUID();
    stmts.push(env.DB.prepare('INSERT INTO lodging_types (id, con_id, name, short, beds, max_beds, price_night, price_night_meals, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(typeId, con.id, name, short, beds, maxBeds === beds ? null : maxBeds, priceNight, priceNightMeals, sort));
  }
  if (count < rooms.length) {
    const drop = rooms.slice(count);
    const busy = drop.filter(r => r.occupied).length;
    if (busy) fail(409, busy === 1 ? 'Ein Zimmer, das wegfallen würde, ist belegt. Bitte erst die Personen umziehen.' : busy + ' Zimmer, die wegfallen würden, sind belegt. Bitte erst die Personen umziehen.');
    for (const r of drop) stmts.push(env.DB.prepare('DELETE FROM lodgings WHERE id = ?').bind(r.id));
  } else if (count > rooms.length) {
    const taken = new Set(all.flatMap(t => t.rooms.map(r => nameKey(r.label))));
    let n = 1, maxSort = rooms.length;
    for (let i = rooms.length; i < count; i++) {
      let label = short + ' ' + n;
      while (taken.has(nameKey(label))) label = short + ' ' + ++n;
      taken.add(nameKey(label)); n++;
      stmts.push(env.DB.prepare('INSERT INTO lodgings (id, con_id, type_id, label, label_key, sort) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(crypto.randomUUID(), con.id, typeId, label, nameKey(label), maxSort++));
    }
  }
  if (old && (old.priceNight !== priceNight || old.priceNightMeals !== priceNightMeals)) stmts.push(...await holdPrices(env, con, { types: (await typesOf(env, con)).map(t => t.id === id ? { ...t, price_night: priceNight, price_night_meals: priceNightMeals } : t) }));
  await env.DB.batch(stmts);
  return afterRooms(req, env, con);
}

export async function deleteLodgingType(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  if (!(await env.DB.prepare('SELECT id FROM lodging_types WHERE id = ? AND con_id = ?').bind(id, con.id).first())) fail(404, 'Diese Zimmerart gibt es nicht mehr.');
  const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM registrants r JOIN registrations g ON g.id = r.registration_id
                                  WHERE r.lodging_type_id = ? AND g.status != 'cancelled'`).bind(id).first<{ n: number }>();
  if (n?.n) fail(409, n.n === 1 ? 'Eine Person hat diese Zimmerart gebucht.' : n.n + ' Personen haben diese Zimmerart gebucht.');
  // Stornierte Anmeldungen mit einbehaltenem Geld brauchen ihren Preis für die Auswertung weiter
  await env.DB.batch([env.DB.prepare('DELETE FROM lodgings WHERE type_id = ?').bind(id), env.DB.prepare('DELETE FROM lodging_types WHERE id = ?').bind(id), ...await holdPrices(env, con, { types: (await typesOf(env, con)).filter(t => t.id !== id) })]);
  return afterRooms(req, env, con);
}

/** Zimmer umbenennen („DZ 3“ → „Haus B 104“) und/oder eigene Bettenzahl (leer = Standard der Zimmerart, z. B. Mehrbettzimmer mit 4). */
export async function renameLodging(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const b = await readBody(req);
  const room = await env.DB.prepare('SELECT l.id, l.label, COALESCE(t.max_beds, t.beds) AS typeBeds FROM lodgings l JOIN lodging_types t ON t.id = l.type_id WHERE l.id = ? AND l.con_id = ?').bind(id, con.id)
    .first<{ id: string; label: string; typeBeds: number }>() || fail(404, 'Dieses Zimmer gibt es nicht mehr.');
  if (b.label !== undefined) {
    const label = line(b.label, 30, 'eine Zimmernummer oder einen Namen');
    const clash = await env.DB.prepare('SELECT id FROM lodgings WHERE con_id = ? AND label_key = ? AND id != ?').bind(con.id, nameKey(label), id).first();
    if (clash) fail(409, 'Ein Zimmer mit diesem Namen gibt es schon.');
    await env.DB.prepare('UPDATE lodgings SET label = ?, label_key = ? WHERE id = ?').bind(label, nameKey(label), id).run();
  }
  if (b.beds !== undefined) {
    const beds = b.beds === null || b.beds === '' ? null : Number(b.beds);
    if (beds !== null && (!Number.isInteger(beds) || beds < 1 || beds > 30)) fail(400, 'Betten in diesem Zimmer: 1 bis 30 (leer = wie die Zimmerart).');
    const used = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.lodging_id = ? AND g.status != 'cancelled'`)
      .bind(id).first<{ n: number }>())?.n || 0;
    if (used > (beds ?? room!.typeBeds)) fail(409, 'In „' + room!.label + '“ sind schon ' + used + ' Personen. Erst im Zimmerplan umverteilen.');
    await env.DB.prepare('UPDATE lodgings SET beds = ? WHERE id = ?').bind(beds === room!.typeBeds ? null : beds, id).run();
  }
  return b.beds === undefined ? getRegAdmin(req, env, con) : afterRooms(req, env, con);
}
