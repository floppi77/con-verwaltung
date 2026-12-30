import { erasedStmt } from '../../sicherung';
import { plain as stripFormat } from '../../richtext';
import { isDemo, mailMsg } from '../../demo/demo-basis';
import type { Env } from '../../env';
import { modulesOf, paidOk } from '../../modulkatalog';
import { usernameFree } from '../konten/accounts';
import { followMails, followNames, kickAccess, needOwnAccount, newMails, registrantBoardSession, revokeAccessStmts } from '../konten/accounts';
import { ApiError, json, needSeen, readBody } from '../../http';
import { type ConRow, type PersonRow as BoardPerson, boardClosed, bump, orgaOf, range, reauthLive, settingsOf } from '../../con';
import { identifyCore, sessionFor } from '../pinnwand/people';
import { boardNameOf, nameModeOf } from '../../names';
import { NICK_MAX, isDeleteWord, line, multiline } from '../../rules';
import { randomToken, sha256Hex } from '../../crypto';
import { guarded, persistent, savedOrThrow } from '../../folge';
import { attempt, checkLock, clientIp, recordFail, takeTry } from '../../lock';
import { EMAIL, mailBudget, mailCfg, needMail, sendMail, sendWithImage } from '../../mail';
import { PAY_IMAGE_NOTE, accountOf, payCard, payImage } from '../../girocode';
import { whenText, zonedMs } from '../../tz';
import { type Lang, keep, langOf, t, tf } from '../../i18n/i18n';
import { euroL, namesRef, payRef, withAccount, withTexts } from '../../textvars';
import { billingOf, cleanBilling, fireAuto } from '../rechnung/billing';
import type { Bill } from '../rechnung/leistung';
import { taxHold } from '../../euer';
import { type CostLine, type CostType, type RegSettings, addedTax, basePersonCost, euro, loadRegSettings, mealRule, netCost, personCost, singleNightPrice } from './registration';
import { type SignupPoll, presentDays, signupPolls } from '../essen/meals';
import { stampAnswers } from '../essen/antworten';
import { countMode } from '../essen/zaehlung';
import { type CookSettings, cookSettings, deleteCookStmt, modeOf, offerText, setEntryStmts } from '../selbstversorger/cooking';
import { daysText } from '../../tage';
import { ownChanges } from './buchung';
import { legalMail, payWayText, travelInfo, withdrawText } from './recht';
import { amountLinks, onlyWay, payWays, transferOn, wayChoice, wayIn, wayLines, wayName } from '../../zahlwege';
import { dateLocale } from '../../land';

/**
 * Anmeldung für Teilnehmende – Formulardaten, anmelden, „Meine Anmeldung“ (ansehen, ändern, stornieren),
 * Link neu anfordern. „Meine Anmeldung“ läuft über einen Schlüssel im Link (Kopfzeile x-reg), kein Passwort.
 * Wer wann angemeldet ist und wer auf der Warteliste steht, sieht nur die Orga; Geghostete sehen „Warteliste“.
 */
const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };
export const MAX_PERSONS = 6;
/**
 * seen: Gesamtpreis (Cent), den die Seite zuletzt gezeigt hat. Hat ein Admin die Preise geändert, während das Formular offen war, wird nichts gespeichert:
 * Verbindlich ist nur ein Betrag, den die Person vor dem Absenden gesehen hat. Seiten von vor dem Update schicken keinen Betrag mit, sie müssen neu laden, sobald es etwas kostet.
 */
export function priceSeen(req: Request, seen: unknown, now: number) {
  if (now > 0) needSeen(req, seen);
  if (seen !== undefined && seen !== null && Number(seen) !== now) fail(409, 'Der Preis hat sich gerade geändert. Es wurde nichts gespeichert. Bitte prüf den neuen Betrag und speichere dann noch einmal.', { priceChanged: true, amount: now });
}

/* ---------- Zustand der Anmeldung ---------- */
type RegState = 'disabled' | 'before' | 'open' | 'closed';
const at = (s: string, tz: string) => s ? zonedMs(s.slice(0, 10), s.slice(11), tz) : 0;
export function windowOf(s: RegSettings, con: ConRow) {
  const tz = con.time_zone, r = range(con);
  const opens = at(s.opensAt, tz), closes = at(s.closesAt, tz) || r.startMs, editUntil = at(s.editUntil, tz) || closes;
  return { opens, closes, editUntil };
}
export function stateOf(s: RegSettings, con: ConRow, now = Date.now()): RegState {
  if (!s.enabled) return 'disabled';
  const w = windowOf(s, con);
  if (w.opens && now < w.opens) return 'before';
  if (now >= w.closes) return 'closed';
  return 'open';
}
/* ---------- Stornoregel ---------- */
/** Kostenlos stornieren bis …; null = keine Regel eingestellt. */
export function cancelPolicy(s: RegSettings, con: ConRow, lang: Lang = 'de') {
  if (!s.freeCancelUntil) return null;
  const untilMs = at(s.freeCancelUntil, con.time_zone), untilText = whenText(untilMs, con.time_zone, lang);
  const note = s.cancelNote ? t(s.cancelNote, lang) : ''; // die Vorgabe gibt es auch auf Englisch, ein eigener Text bleibt, wie er ist
  return { untilMs, untilText, note, text: tf('Stornierung bis {*} kostenfrei.', lang, untilText) + (note ? ' ' + note : '') };
}
/**
 * Rückzahlung einer stornierten, bezahlten Anmeldung: due = vor der Frist storniert (fällig), late = danach (nicht garantiert),
 * open = keine Stornoregel (klärt die Orga), done = zurückgezahlt. null = nichts zurückzuzahlen.
 */
export type RefundState = 'due' | 'late' | 'open' | 'done';
/** Beim Stornieren festhalten, ob es noch kostenlos war (gilt dann, auch wenn die Orga die Frist später ändert). */
export const cancelFreeNow = (pol: ReturnType<typeof cancelPolicy>, now = Date.now()) => pol ? (now <= pol.untilMs ? 1 : 0) : null;
export function refundOf(r: { status: string; paid_ms: number | null; paid_amount: number | null; amount: number; amount_override: number | null; refund_ms?: number | null; refund_amount?: number | null; cancel_free?: number | null }): { state: RefundState; paid: number; amount: number | null; ms: number | null } | null {
  const paid = r.paid_amount ?? r.amount_override ?? r.amount;
  if (r.status !== 'cancelled' || !r.paid_ms || paid <= 0) return null;
  const state: RefundState = r.refund_ms ? 'done' : r.cancel_free === 1 ? 'due' : r.cancel_free === 0 ? 'late' : 'open';
  return { state, paid, amount: r.refund_amount ?? null, ms: r.refund_ms ?? null };
}
/**
 * Noch offener Betrag (Cent): ohne Zahlung der ganze Betrag; nach einer Zahlung der Rest, falls die Anmeldung seitdem
 * teurer wurde (Person dazu, anderer Tarif). Ohne festgehaltenen Zahlbetrag (Altbestand, Testdaten) gilt „alles bezahlt“.
 */
export function openAmount(r: { paid_ms: number | null; paid_amount?: number | null; amount: number; amount_override: number | null }) {
  const amount = r.amount_override ?? r.amount;
  return r.paid_ms ? Math.max(0, amount - (r.paid_amount ?? amount)) : amount;
}
/** Satz für Teilnehmende (Meine Anmeldung, Mail) – zur Rückzahlung nach dem Stornieren. */
export function refundText(rf: NonNullable<ReturnType<typeof refundOf>>, pol: ReturnType<typeof cancelPolicy>) {
  const paid = euro(rf.paid);
  if (rf.state === 'done') return 'Zurückgezahlt' + (rf.amount !== null ? ': ' + euro(rf.amount) : '') + '.';
  if (rf.state === 'due') return 'Du hast rechtzeitig storniert' + (pol ? ' (kostenfrei bis ' + pol.untilText + ')' : '') + '. Deine Zahlung über ' + paid + ' zahlt dir die Orga zurück.';
  if (rf.state === 'late') return (pol ? 'Die kostenlose Stornierung endete am ' + pol.untilText + '.' : 'Du hast nach der kostenlosen Frist storniert.') + ' Gezahlt: ' + paid + '.' + (pol?.note ? ' ' + pol.note : '') + ' Die Orga entscheidet und meldet sich.';
  return 'Gezahlt: ' + paid + '. Wegen einer Rückzahlung meldet sich die Orga.';
}
/** „Für alle offen ab“ als Zeitpunkt (0 = keiner, nur bei „erst mit Einladung“). */
export const publicFromMs = (s: RegSettings, con: ConRow) => s.access === 'phase' && s.publicFrom ? at(s.publicFrom, con.time_zone) : 0;
/** Nur mit Einladung (gerade jetzt)? „Erst mit Einladung“ endet zum Termin „für alle offen ab“. */
export function inviteOnly(s: RegSettings, con: ConRow, now = Date.now()) {
  if (s.access === 'invite') return true;
  return s.access === 'phase' && !!s.publicFrom && now < at(s.publicFrom, con.time_zone);
}
function inviteOnlyMsg(s: RegSettings, con: ConRow, lang: Lang = 'de') {
  return 'Die Anmeldung ist ' + (s.access === 'phase' && s.publicFrom ? 'zurzeit ' : '') + 'nur mit Einladung möglich. Bitte nutze den Link aus deiner Einladung.' +
    (s.access === 'phase' && s.publicFrom ? ' Für alle offen ab ' + whenText(at(s.publicFrom, con.time_zone), con.time_zone, lang) + '.' : '');
}
/** Einladung zu dieser Con aus dem Link (Kopfzeile x-invite) – und ob mit ihr schon jemand angemeldet ist. */
async function inviteOf(env: Env, con: ConRow, token: string) {
  if (!token || token.length < 20) return null;
  const inv = await env.DB.prepare("SELECT id, helper FROM invites WHERE (token_hash = ?1 OR remind_hash = ?1 OR instr(' ' || remind_hash || ' ', ' ' || ?1 || ' ') > 0) AND con_id = ?2").bind(await sha256Hex(token), con.id).first<{ id: string; helper: number }>();
  if (!inv) return null;
  const used = await env.DB.prepare("SELECT 1 AS x FROM registrations WHERE invite_id = ? AND status NOT IN ('cancelled', 'purged')").bind(inv.id).first();
  return { ...inv, used: !!used };
}
const STATE_MSG: Record<RegState, string> = {
  disabled: 'Die Anmeldung ist noch nicht freigeschaltet.',
  before: 'Die Anmeldung ist noch nicht geöffnet.',
  closed: 'Die Anmeldung ist geschlossen.',
  open: '',
};

/* ---------- Belegung ---------- */
export interface TypeRow extends CostType { beds: number; rooms: number; sort: number; capacity: number }
export async function typesOf(env: Env, con: ConRow): Promise<TypeRow[]> {
  return (await env.DB.prepare(`SELECT t.id, t.name, t.beds, t.price_night, t.price_night_meals, t.sort, (SELECT COUNT(*) FROM lodgings l WHERE l.type_id = t.id) AS rooms,
                                       (SELECT COALESCE(SUM(MIN(t.beds, COALESCE(l.beds, t.max_beds, t.beds))), 0) FROM lodgings l WHERE l.type_id = t.id) AS capacity
                                FROM lodging_types t WHERE t.con_id = ? ORDER BY t.sort, t.name`).bind(con.id).all<TypeRow>()).results;
}
/** Belegung: bestätigte Personen insgesamt, Übernachtung je Zimmerart und gesamt, Tagesgäste je Tag; Personen auf der Warteliste. */
export async function usage(env: Env, con: ConRow, exceptReg = '') {
  const r = (await env.DB.prepare(`SELECT p.stay, p.lodging_type_id AS t, p.days, g.status FROM registrants p JOIN registrations g ON g.id = p.registration_id
                                   WHERE p.con_id = ? AND g.status IN ('confirmed', 'waitlist') AND g.id != ?`).bind(con.id, exceptReg).all<{ stay: string; t: string | null; days: string; status: string }>()).results;
  const byType = new Map<string, number>(), byDay = new Map<string, number>();
  let people = 0, nights = 0, waiting = 0;
  for (const x of r) {
    if (x.status === 'waitlist') { waiting++; continue; }
    people++;
    if (x.stay === 'night') { nights++; if (x.t) byType.set(x.t, (byType.get(x.t) || 0) + 1); }
    else for (const d of JSON.parse(x.days || '[]') as string[]) byDay.set(d, (byDay.get(d) || 0) + 1);
  }
  return { people, byType, nights, byDay, waiting };
}
type Usage = Awaited<ReturnType<typeof usage>>;
/** Gesamtzahl Betten (alle Zimmer, mit eigener Bettenzahl je Zimmer). */
const allBeds = (types: Map<string, TypeRow> | TypeRow[]) => [...(types instanceof Map ? types.values() : types)].reduce((a, t) => a + t.capacity, 0);
/** Übernachtungsplätze der Con: die eingetragene Gesamtzahl, sonst die Belegung aller Zimmer. */
export function nightCapacity(s: Pick<RegSettings, 'nightPlaces'>, types: Map<string, TypeRow> | TypeRow[]) { return s.nightPlaces ?? allBeds(types); }

/* ---------- Eingaben prüfen ---------- */
export interface PersonIn {
  id?: string; firstName: string; lastName: string; nickname: string; email: string | null;
  /** Wunsch-Benutzername für das Teilnehmer-Konto (nur zum Einloggen, leer = Vorschlag) */
  usernameWish?: string;
  stay: 'day' | 'night'; days: string[]; lodgingTypeId: string | null; meals: boolean; diet: 'normal' | 'veg' | 'vegan';
  allergies: string; roommateWish: string; minor: boolean; guardian: string;
  /** wer aus der Anmeldung mit wem in ein Zimmer möchte: 0 = egal, 1–6 = Zimmer A–F (gleiche Zahl = zusammen, verschiedene = getrennt) */
  roomGroup: number;
  /** nur bei Übernachtung: Geschlecht (Pflicht) und Rauchen (freiwillig) – für die Zimmerverteilung */
  gender: '' | 'm' | 'w' | 'd'; smoker: '' | 'nein' | 'ja';
  /** Helfer, ohne Kosten: setzt nur die Orga (oder die Helfer-Einladung), nie das Formular */
  helper?: boolean;
  /** Beitrag aus der Zeit vor „Sensible Daten löschen“ (Cent) – ersetzt die Rechnung nach Preisen, weil der Tarif gelöscht ist */
  kept?: number;
  /** gewählter Tarif (id aus den Einstellungen, '' = Normalpreis) */
  tariffId: string;
  /** gewählter Zahlungsweg der Anmeldung (bei allen Personen gleich, '' = keiner gewählt): bestimmt den Rabatt */
  payWay?: string;
  /** Essensfrage bei der Anmeldung: Mahlzeit (slot id) → isst mit ja/nein */
  mealAnswers: Record<string, boolean>;
  /** Selbstversorger: Mahlzeit (slot id) → „Ich koche/bestelle mit – was?“ (Text) bzw. null = nicht */
  cookOffers: Record<string, string | null>;
  /** intern: was davon gespeichert wird (nach den Stichtags-Regeln) */
  cookSet?: { day: string; meal: string; kind: 'kochen' | 'bestellen'; text: string | null }[];
}
function personIn(raw: Record<string, unknown>, i: number, s: RegSettings, con: ConRow, types: Map<string, TypeRow>): PersonIn {
  const who = i === 0 ? '' : ' (Person ' + (i + 1) + ')';
  const firstName = line(raw.firstName, 40, 'den Vornamen' + who), lastName = line(raw.lastName, 40, 'den Nachnamen' + who);
  const nickname = line(raw.nickname, 8, 'den Nickname' + who, false);
  // Wunsch-Benutzername (nur mit Teilnehmer-Konten): Format hier, „frei?“ beim Speichern
  const wishRaw = String(raw.usernameWish ?? '').trim().toLowerCase();
  if (wishRaw && !/^[a-z0-9äöüß._-]{3,32}$/.test(wishRaw)) fail(400, 'Der Benutzername' + who + ' braucht 3 bis 32 Zeichen: Buchstaben, Ziffern, Punkt, Bindestrich oder Unterstrich, ohne Leerzeichen.');
  const usernameWish = modulesOf(con).konten ? wishRaw : '';
  if (!nickname && settingsOf(con).nameMode === 'nick') fail(400, 'Bitte einen Nickname eingeben' + who + '. Auf der Pinnwand dieser Con steht nur der Nickname.');
  const email = String(raw.email ?? '').trim();
  if (email && (!EMAIL.test(email) || email.length > 254)) fail(400, 'Bitte eine gültige E-Mail-Adresse eingeben' + who + '.');
  const stay = String(raw.stay) as 'day' | 'night';
  if (stay !== 'day' && stay !== 'night') fail(400, 'Bitte Tagesgast oder Übernachtung wählen' + who + '.');
  if (stay === 'day' && !s.dayGuests) fail(400, 'Tagesgäste sind bei dieser Con nicht vorgesehen.');
  if (stay === 'night' && !s.overnight) fail(400, 'Übernachtung wird bei dieser Con nicht angeboten.');
  const all = range(con).days.map(d => d.date), allowed = stay === 'night' ? all.slice(0, -1) : all;
  const days = [...new Set((Array.isArray(raw.days) ? raw.days : []).map(String))].filter(d => allowed.includes(d)).sort();
  if (!days.length) fail(400, (stay === 'night' ? 'Bitte mindestens eine Nacht wählen' : 'Bitte mindestens einen Tag wählen') + who + '.');
  let lodgingTypeId: string | null = null;
  if (stay === 'night' && s.roomChoice !== false) {
    lodgingTypeId = String(raw.lodgingTypeId ?? '');
    const t = types.get(lodgingTypeId);
    if (!t || !t.rooms) fail(400, 'Bitte eine Zimmerart wählen' + who + '.');
  }
  const rule = mealRule(s, stay), meals = rule === 'required' || (rule === 'optional' && raw.meals === true);
  let diet = String(raw.diet || 'normal') as PersonIn['diet'];
  if (!['normal', 'veg', 'vegan'].includes(diet) || (diet === 'veg' && !s.meals.veg) || (diet === 'vegan' && !s.meals.vegan)) diet = 'normal';
  // Minderjährige nur mit volljähriger Aufsichtsperson vor Ort (wenn die Orga das abfragt)
  const minor = s.minors && raw.minor === true;
  const guardian = minor ? line(raw.guardian, 80, 'die Aufsichtsperson' + who + ' (volljährig, vor Ort)') : '';
  // Zimmerverteilung: Geschlecht bei Übernachtung Pflicht („divers“ nur, wenn angeboten – oder schon so gespeichert), Rauchen freiwillig.
  // Fragt die Con das nicht ab: neue Personen ohne Angabe; schon gespeicherte Angaben bleiben beim Ändern (wie beim Zimmerwunsch).
  let gender: PersonIn['gender'] = '', smoker: PersonIn['smoker'] = '';
  if (stay === 'night') {
    gender = String(raw.gender ?? '') as PersonIn['gender'];
    if (s.askGender === false) gender = raw.id && ['m', 'w', 'd'].includes(gender) ? gender : '';
    else if (!(gender === 'm' || gender === 'w' || (gender === 'd' && (s.genderDiverse || !!raw.id)))) fail(400, 'Bitte das Geschlecht angeben' + who + '. Wir brauchen es für die Zimmerverteilung.');
    smoker = (s.askSmoker !== false || raw.id) && (raw.smoker === 'ja' || raw.smoker === 'nein') ? raw.smoker : '';
  }
  return {
    id: raw.id ? String(raw.id) : undefined, firstName, lastName, nickname, usernameWish, email: email || null, stay, days, lodgingTypeId, meals, diet,
    allergies: multiline(raw.allergies, 300), roommateWish: s.roommateWish === false && !raw.id ? '' : line(raw.roommateWish, 100, 'den Zimmerwunsch', false), minor, guardian, gender, smoker,
    roomGroup: stay === 'day' || (s.roommateWish === false && !raw.id) ? 0 : roomGroupIn(raw.roomGroup),
    // Tarif nur, wenn es ihn (noch) gibt – ein gelöschter fällt beim Ändern weg
    tariffId: (s.tariffs || []).some(t => t.id === raw.tariffId) ? String(raw.tariffId) : '',
    mealAnswers: answersIn(raw.mealAnswers),
    cookOffers: offersIn(raw.cookOffers),
  };
}
const roomGroupIn = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= 6 ? n : 0; };
/** Zimmeraufteilung vereinheitlichen: Tagesgäste 0; weniger als zwei Übernachtende → alle 0; sonst in Personenreihenfolge neu 1, 2, … */
export function normalizeRoomGroups(persons: Pick<PersonIn, 'stay' | 'roomGroup'>[]) {
  const alone = persons.filter(p => p.stay === 'night').length < 2, no = new Map<number, number>();
  for (const p of persons) {
    if (alone || p.stay !== 'night' || !p.roomGroup) { p.roomGroup = 0; continue; }
    if (!no.has(p.roomGroup)) no.set(p.roomGroup, no.size + 1);
    p.roomGroup = no.get(p.roomGroup)!;
  }
}
/** Antworten auf die Essensfrage: nur {„<uuid>“: true/false}. */
function answersIn(v: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 100)) if (/^[0-9a-f-]{36}$/.test(k) && typeof x === 'boolean') out[k] = x;
  return out;
}
/** „Ich koche/bestelle mit“: {„<uuid>“: Text oder null}. */
function offersIn(v: unknown): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 100)) if (/^[0-9a-f-]{36}$/.test(k)) out[k] = x === null || x === false ? null : offerText(x);
  return out;
}
/** Bis wann Teilnehmende eine Antwort ändern dürfen: „änderbar bis“ der Frage, höchstens bis „Ändern bis“ der Anmeldung; null = nur die Orga. */
const answerUntil = (q: SignupPoll, editUntil: number) => q.editUntilMs ? Math.min(q.editUntilMs, editUntil) : null;
/**
 * Essensfrage bei der Anmeldung anwenden. Neu: jede passende Mahlzeit (Tage der Person) ist Pflicht.
 * Ändern: vor dem Stichtag gilt die neue Antwort; danach bleibt die gespeicherte (nur die Orga ändert). Erste Antworten
 * (neue Person, neue Tage) sind immer möglich, aber nicht Pflicht. Antworten zu ausgeschalteten Fragen bleiben stehen.
 */
function applyMealAnswers(persons: PersonIn[], polls: SignupPoll[], editUntil: number, old?: Map<string, Record<string, boolean>>, cs?: CookSettings) {
  const now = Date.now(), activeSlots = new Set(polls.flatMap(q => q.slots.map(x => x.id)));
  persons.forEach((p, i) => {
    const prev = (p.id && old?.get(p.id)) || {}, here = presentDays(p), out: Record<string, boolean> = {};
    p.cookSet = [];
    for (const [k, v] of Object.entries(prev)) if (!activeSlots.has(k)) out[k] = v;
    for (const q of polls) for (const sl of q.slots) {
      if (!here.has(sl.day)) continue;
      const given = p.mealAnswers[sl.id], until = answerUntil(q, editUntil), open = until !== null && now < until;
      let fromInput = false;
      if (!old) {
        if (typeof given !== 'boolean') fail(400, 'Bitte bei „' + sl.label + '“ ja oder nein wählen, und zwar für ' + (p.firstName || (i ? 'Person ' + (i + 1) : 'dich')) + '.');
        out[sl.id] = given; fromInput = true;
      } else if (sl.id in prev && !open) out[sl.id] = prev[sl.id];
      else if (typeof given === 'boolean') { out[sl.id] = given; fromInput = true; }
      else if (sl.id in prev) out[sl.id] = prev[sl.id];
      // Selbstversorger: mitkochen/mitbestellen nur, wenn die Antwort jetzt gilt (vor dem Stichtag bzw. neu)
      const mode = cs ? modeOf(cs, sl.day, sl.meal) : null;
      if (fromInput && (mode === 'kochen' || mode === 'bestellen')) {
        if (!out[sl.id]) p.cookSet.push({ day: sl.day, meal: sl.meal, kind: mode, text: null });
        else if (sl.id in p.cookOffers) p.cookSet.push({ day: sl.day, meal: sl.meal, kind: mode, text: p.cookOffers[sl.id] });
      }
    }
    p.mealAnswers = out;
  });
}
function formIn(b: Record<string, unknown>, s: RegSettings, con: ConRow, types: Map<string, TypeRow>, oldInviteOk?: boolean) {
  const email = String(b.email ?? '').trim().toLowerCase();
  if (!email) fail(400, 'Bitte deine E-Mail-Adresse eingeben. Dorthin kommt die Bestätigung.');
  if (!EMAIL.test(email) || email.length > 254) fail(400, 'Bitte eine gültige E-Mail-Adresse eingeben.');
  const raw = Array.isArray(b.persons) ? b.persons as Record<string, unknown>[] : [];
  if (!raw.length) fail(400, 'Bitte mindestens eine Person anmelden.');
  if (raw.length > MAX_PERSONS) fail(400, 'Höchstens ' + MAX_PERSONS + ' Personen pro Anmeldung. Für mehr bitte eine zweite Anmeldung.');
  const persons = raw.map((p, i) => personIn(p || {}, i, s, con, types));
  normalizeRoomGroups(persons);
  // Einladungen zu künftigen Cons: aktiv Ja oder Nein (nichts vorausgewählt – sonst keine gültige Einwilligung)
  // beim Ändern: ohne Angabe bleibt die bisherige Antwort
  if (b.inviteOk === undefined && oldInviteOk !== undefined) b = { ...b, inviteOk: oldInviteOk };
  if (b.inviteOk !== true && b.inviteOk !== false) fail(400, 'Bitte angeben, ob wir dich zu künftigen Cons einladen dürfen (Ja oder Nein).');
  // Rechnungsadresse (freiwillig, nur bei eingeschaltetem Modul „Rechnungen“; ohne Angabe bleibt die bisherige)
  const billing = modulesOf(con).rechnung && s.payment !== false ? cleanBilling(b.billing) : undefined;
  return { email, persons, note: multiline(b.note, 1000), inviteOk: b.inviteOk === true, billing };
}
/** Reicht der Platz? Sonst Warteliste (bei neuer Anmeldung) bzw. Fehler (beim Ändern einer bestätigten).
 * had: bisherige Personen beim Ändern – hat die Orga bewusst überbucht, geht alles, was nicht mehr Platz braucht als vorher. */
export function fits(s: RegSettings, types: Map<string, TypeRow>, use: Usage, persons: PersonIn[], had: PersonIn[] = []) {
  const hadNight = had.filter(p => p.stay === 'night'), hadDay = (d: string) => had.filter(p => p.stay === 'day' && p.days.includes(d)).length;
  // Übernachtung: Betten je Zimmerart (mit Zimmerwahl) bzw. alle Plätze zusammen (ohne Zimmerwahl oder mit Gesamtzahl)
  const need = new Map<string, number>();
  for (const p of persons) if (p.stay === 'night' && p.lodgingTypeId) need.set(p.lodgingTypeId, (need.get(p.lodgingTypeId) || 0) + 1);
  if (s.nightPlaces == null) // mit Gesamtzahl keine Grenzen je Zimmerart
    for (const [t, n] of need) { if (n > hadNight.filter(p => p.lodgingTypeId === t).length && (use.byType.get(t) || 0) + n > (types.get(t)?.capacity || 0)) return false; }
  const nights = persons.filter(p => p.stay === 'night').length;
  if (nights > hadNight.length && use.nights + nights > nightCapacity(s, types)) return false;
  // Tagesgäste: je Tag höchstens maxDayGuests
  if (s.maxDayGuests !== null) {
    const add = new Map<string, number>();
    for (const p of persons) if (p.stay === 'day') for (const d of p.days) add.set(d, (add.get(d) || 0) + 1);
    for (const [d, n] of add) if (n > hadDay(d) && (use.byDay.get(d) || 0) + n > s.maxDayGuests) return false;
  }
  return true;
}
// Buchungen von vor dem Einschalten der Zimmerwahl haben keine Zimmerart, belegen aber ein Bett.
const nightsFull = (s: RegSettings, types: TypeRow[], use: Usage) =>
  use.nights >= nightCapacity(s, types) || (s.roomChoice !== false && s.nightPlaces == null && !types.some(t => (use.byType.get(t.id) || 0) < t.capacity));
/** Alle Plätze belegt: Übernachtung (Belegung der Zimmer) und Tagesgäste an allen Tagen – oder das jeweilige Angebot gibt es nicht. */
const allFull = (s: RegSettings, types: TypeRow[], use: Usage, days: string[]) =>
  (!s.overnight || nightsFull(s, types, use))
  && (!s.dayGuests || (s.maxDayGuests !== null && days.every(d => (use.byDay.get(d) || 0) >= s.maxDayGuests!)));
const OVERBOOKED_MSG = 'Es tut uns leid: Die Con ist ausgebucht, und auch die Warteliste ist voll. Eine Anmeldung ist deshalb nicht mehr möglich.';
/** Nur diese Auswahl passt nicht mehr (z. B. zu dritt bei zwei freien Plätzen) – die Con selbst ist noch nicht ausgebucht. */
const noFitMsg = (persons: number) => persons > 1 ? 'Für ' + persons + ' Personen reicht der Platz in eurer Auswahl nicht mehr, und auch die Warteliste ist voll. Mit weniger Personen, einer anderen Zimmerart oder anderen Tagen kann es noch klappen.'
  : 'Deine Auswahl ist ausgebucht, und auch die Warteliste ist voll. Bitte wähle etwas anderes oder schau später noch einmal vorbei.';
/** Plätze automatisch: Ist auch die Warteliste voll (bzw. gibt es keine), geht keine Anmeldung mehr. */
const waitlistFull = (s: RegSettings, use: Usage, add = 0) => s.maxWaitlist !== null && use.waiting + add > s.maxWaitlist;

const BUSY = 'Gerade melden sich sehr viele gleichzeitig an. Bitte noch einmal auf „Anmelden“ tippen.';

/* ---------- Kosten und Ansicht ---------- */
/** Kosten je Person. Helfer zahlen nichts (keine Zeilen); `waived` = was sie sonst gezahlt hätten (nur Vergleichswert). */
export const costOf = (s: RegSettings, types: Map<string, TypeRow>, persons: PersonIn[]) => {
  const sum = (x: { sum: number }[]) => x.reduce((a, l) => a + l.sum, 0);
  // Rabatt für den Zahlungsweg vor einer Steuer obendrauf (USA). Zahlt niemand, zählt er trotzdem mit: sonst fehlte er, wenn später doch jemand zahlt
  const none = allHelpers(persons), off = wayLines(s, persons.find(p => p.payWay)?.payWay || '', persons.map(p => p.kept != null ? 0 : sum(netCost(s, types, p))), persons.map(p => !none && !!p.helper), persons.some(p => p.kept != null));
  const full = persons.map((p, i) => p.kept != null ? [{ label: 'Beitrag laut Anmeldung', qty: 1, unit: p.kept, sum: p.kept }] : personCost(s, types, p, off[i] ? [{ label: off[i]!.label, qty: 1, unit: off[i]!.sum, sum: off[i]!.sum, tariff: true }] : [])), lines = full.map((l, i) => persons[i].helper ? [] : l);
  return { full, lines, each: full.map(sum), total: sum(lines.flat()), waived: sum(full.filter((_, i) => persons[i].helper).flat()) };
};
/** Angaben einer Person für die Aufteilung nach Leistungen und Steuersätzen (rechnung/leistung.ts). */
export const billOf = (s: RegSettings, types: Map<string, TypeRow>, p: PersonIn, lines: CostLine[]): Bill => {
  const rule = mealRule(s, p.stay); return { stay: p.stay, nights: p.days.length, type: p.lodgingTypeId || '', fed: rule === 'required' || (rule === 'optional' && !!p.meals), lines, base: basePersonCost(s, types, p), kept: p.kept != null };
};
/**
 * Vereinbarte Preise (registrations.agreed): Ändert jemand die Preisliste, gelten für bestehende Anmeldungen die bisherigen Preise weiter. Dann stehen hier die Kostenzeilen je Person,
 * für Rechnung, Auswertung und „Meine Anmeldung“. Sie zählen nur, solange Buchung (key) und Betrag (sum) dieselben sind: Wird neu gerechnet, gelten die jetzigen Preise.
 */
interface Agreed { key: string; sum: number; bills: Bill[] }
type Priced = { amount: number; waived?: number; agreed?: string | null };
const bookKey = (persons: PersonIn[]) => JSON.stringify([persons.find(p => p.payWay)?.payWay || '', ...persons.map(p => [p.stay, p.days.length, p.lodgingTypeId || '', p.meals ? 1 : 0, p.tariffId || '', p.kept ?? null])]);
/** Wie costOf, aber mit den vereinbarten Preisen, wenn sich die Preisliste seither geändert hat. bills: Angaben für die Aufteilung nach Leistung. */
export function pricedOf(reg: Priced, s: RegSettings, types: Map<string, TypeRow>, persons: PersonIn[]) {
  let a: Agreed | null = null; try { a = reg.agreed ? JSON.parse(reg.agreed) as Agreed : null; } catch { /* zählt nicht */ }
  if (!a || a.sum !== reg.amount + (reg.waived || 0) || a.key !== bookKey(persons)) { const c = costOf(s, types, persons); return { ...c, held: false, bills: persons.map((p, i) => billOf(s, types, p, c.lines[i])) }; }
  const sum = (x: { sum: number }[]) => x.reduce((n, l) => n + l.sum, 0), full = a.bills.map(b => b.lines), lines = full.map((l, i) => persons[i].helper ? [] : l);
  return { full, lines, each: full.map(sum), total: sum(lines.flat()), waived: sum(full.filter((_, i) => persons[i].helper).flat()), held: true, bills: a.bills.map((b, i) => ({ ...b, lines: lines[i] })) };
}
const agreedText = (reg: Priced, persons: PersonIn[], bills: Bill[]) => JSON.stringify({ key: bookKey(persons), sum: reg.amount + (reg.waived || 0), bills } satisfies Agreed);
/** Vereinbarte Preise ohne Tarif und Rabatt (sensible Daten gelöscht): je Person nur noch der feste Beitrag. fits: Er steht auch bei der Person (cost_kept). */
export const agreedWithout = (reg: Priced, persons: PersonIn[], c: ReturnType<typeof pricedOf>, fits: boolean) => agreedText(reg, persons.map((p, i) => ({ ...p, tariffId: '', kept: fits ? c.each[i] : p.kept })),
  c.bills.map((b, i) => ({ ...b, lines: [{ label: 'Beitrag laut Anmeldung', qty: 1, unit: c.each[i], sum: c.each[i] }], kept: true })));
/**
 * Neue Preisliste: vereinbarte Preise der Anmeldungen, für die sie etwas anderes ergäbe (id → registrations.agreed). Bezeichnungen allein zählen nicht, ebenso wenig, ob das Essen neuerdings
 * im Preis steckt: Das gilt auch für bestehende Anmeldungen (changed sagt, dass sich etwas geändert hat).
 */
export async function agreedPrices(env: Env, con: ConRow, next: { s?: RegSettings; types?: TypeRow[] }): Promise<{ agreed: Map<string, string>; changed: boolean }> {
  const out = new Map<string, string>(); let changed = false; const { results: regs } = await env.DB.prepare("SELECT id, amount, waived, agreed FROM registrations WHERE con_id = ? AND status != 'purged'").bind(con.id).all<Priced & { id: string }>();
  if (!regs.length) return { agreed: out, changed };
  const [s, types, rows] = await Promise.all([loadRegSettings(env, con), typesOf(env, con), env.DB.prepare('SELECT * FROM registrants WHERE con_id = ? ORDER BY registration_id, sort').bind(con.id).all<PersonRow & { registration_id: string }>()]);
  const now = new Map(types.map(t => [t.id, t])), then = new Map((next.types || types).map(t => [t.id, t])), of = new Map<string, PersonIn[]>();
  for (const p of rows.results) of.set(p.registration_id, [...(of.get(p.registration_id) || []), toIn(p)]);
  const plain = (bills: Bill[], fed: boolean) => JSON.stringify(bills, (k, v) => k === 'label' || (k === 'fed' && !fed) ? undefined : v);
  for (const reg of regs) {
    const persons = of.get(reg.id), was = persons && pricedOf(reg, s, now, persons); if (!was || was.held) continue;
    const c = costOf(next.s || s, then, persons), old = was.bills.map((b, i) => ({ ...b, lines: was.full[i] })), will = persons.map((p, i) => billOf(next.s || s, then, p, c.full[i]));
    if (plain(old, false) !== plain(will, false)) out.set(reg.id, agreedText(reg, persons.map(p => p.lodgingTypeId && !then.has(p.lodgingTypeId) ? { ...p, lodgingTypeId: null } : p), old)); // Zimmerart fällt weg: steht dann auch bei der Person nicht mehr
    changed ||= plain(old, true) !== plain(will, true);
  }
  return { agreed: out, changed };
}
/** Vereinbarte Preise speichern (derselbe Zug wie die neue Preisliste). */
export const agreedStmts = (env: Env, map: Map<string, string>): D1PreparedStatement[] => { const rows = [...map], out: D1PreparedStatement[] = [];
  for (let i = 0; i < rows.length; i += 200) out.push(env.DB.prepare(`UPDATE registrations SET agreed = (SELECT json_extract(j.value, '$[1]') FROM json_each(?1) j WHERE json_extract(j.value, '$[0]') = registrations.id)
    WHERE id IN (SELECT json_extract(value, '$[0]') FROM json_each(?1))`).bind(JSON.stringify(rows.slice(i, i + 200))));
  return out; };
/** Sind alle Personen Helfer, ist die ganze Anmeldung kostenlos (registrations.helper). */
export const allHelpers = (persons: Pick<PersonIn, 'helper'>[]) => persons.length > 0 && persons.every(p => p.helper);
/**
 * Beträge, wenn sich nur ändert, wer Helfer ist. Zahlen alle oder keiner, bleibt der Preis von der Anmeldung stehen;
 * bei einem Teil der Personen gelten die vereinbarten Preise, ohne solche die jetzigen (drift = die waren damals andere).
 */
export function helperSums(reg: Priced, s: RegSettings, types: Map<string, TypeRow>, persons: PersonIn[]) {
  const sum = reg.amount + (reg.waived || 0);
  if (allHelpers(persons)) return { total: 0, waived: sum, drift: false };
  if (!persons.some(p => p.helper)) return { total: sum, waived: 0, drift: false };
  const c = pricedOf(reg, s, types, persons);
  return { total: c.total, waived: c.waived, drift: c.total + c.waived !== sum };
}
export const refText = (s: RegSettings, n: number) => (s.refPrefix ? s.refPrefix + '-' : '') + String(n).padStart(4, '0');
const DIET: Record<string, string> = { normal: '', veg: 'vegetarisch', vegan: 'vegan' };
const dayTxt = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });

export interface RegRow { agreed?: string | null; id: string; con_id: string; ref_no: number; email: string; status: string; note: string; billing?: string; amount: number; amount_override: number | null; paid_ms: number | null; invite_ok: number; created_ms: number; helper?: number; waived?: number;
  status_ms: number; paid_amount: number | null; refund_ms?: number | null; refund_amount?: number | null; cancel_free?: number | null }
export interface PersonRow { id: string; first_name: string; last_name: string; nickname: string; username_wish?: string; email: string | null; stay: 'day' | 'night'; days: string; lodging_type_id: string | null; lodging_id: string | null; meals: number; diet: string; allergies: string; roommate_wish: string; room_group?: number; person_id: string | null; checked_in_ms: number | null; minor: number; guardian: string; helper?: number; account_id?: string | null; gender?: string; smoker?: string; meal_answers?: string; meal_answers_at?: string; tariff_id?: string; pay_way?: string; cost_kept?: number | null }
export const toIn = (r: PersonRow): PersonIn => ({ id: r.id, firstName: r.first_name, lastName: r.last_name, nickname: r.nickname, usernameWish: r.username_wish || '', email: r.email, stay: r.stay,
  days: JSON.parse(r.days || '[]'), lodgingTypeId: r.lodging_type_id, meals: !!r.meals, diet: r.diet as PersonIn['diet'], allergies: r.allergies, roommateWish: r.roommate_wish, roomGroup: r.room_group || 0,
  minor: !!r.minor, guardian: r.guardian || '', gender: (r.gender || '') as PersonIn['gender'], smoker: (r.smoker || '') as PersonIn['smoker'], tariffId: r.tariff_id || '', payWay: r.pay_way || '', mealAnswers: answersIn(JSON.parse(r.meal_answers || '{}')), cookOffers: {}, helper: !!r.helper, kept: r.cost_kept ?? undefined });

async function view(env: Env, con: ConRow, reg: RegRow, origin: string, lang: Lang = 'de') {
  const rowsLoad = env.DB.prepare('SELECT * FROM registrants WHERE registration_id = ? ORDER BY sort').bind(reg.id).all<PersonRow>();
  const payer = rowsLoad.then(r => r.results[0] ? r.results[0].first_name + ' ' + r.results[0].last_name : ''); // steht auf Wunsch im Verwendungszweck
  let all!: RegSettings; // alle Zahlungswege; s nennt nur den gewählten (nur der passt zum Betrag)
  const [s, types, rows, name] = await Promise.all([Promise.all([loadRegSettings(env, con), payer, rowsLoad]).then(([x, n, p]) => { all = x; return withTexts(env, con, onlyWay(x, p.results[0]?.pay_way || ''), origin, reg.ref_no, n); }), typesOf(env, con), rowsLoad, payer]);
  const tmap = new Map(types.map(t => [t.id, t])), persons = rows.results.map(toIn), w = windowOf(s, con);
  const c = pricedOf(reg, all, tmap, persons), way = persons[0]?.payWay || '', amount = s.payment === false ? 0 : reg.amount_override ?? reg.amount; // „Preise & Zahlung“ aus: kostenlos, auch bei altem Betrag
  const cs = cookSettings(con);
  const [cook, slotList] = cs.selfCater ? await Promise.all([
    env.DB.prepare(`SELECT who, day, meal, kind, text FROM cook_entries
      WHERE con_id = ? AND who IN (SELECT 'r:' || id FROM registrants WHERE registration_id = ?)`)
      .bind(con.id, reg.id).all<{ who: string; day: string; meal: string; kind: string; text: string }>().then(r => r.results),
    signupPolls(env, con, true).then(polls => polls.flatMap(q => q.slots)),
  ]) : [[], []];
  // Pinnwand-Verknüpfung je Person (Name auf der Pinnwand) und Vorschlag für neue
  const ids = rows.results.map(r => r.person_id).filter(Boolean) as string[];
  const withPw = new Set(rows.results.some(r => r.account_id) ? (await env.DB.prepare("SELECT r.id FROM registrants r JOIN accounts a ON a.id = r.account_id WHERE r.registration_id = ?1 AND (a.pw_hash != '' OR (a.last_login_ms > 0 AND r.sort > 0 AND a.email != ?2))").bind(reg.id, reg.email.trim().toLowerCase()).all<{ id: string }>()).results.map(r => r.id) : []);
  const linked = new Map<string, { id: string; name: string; nickname: string }>(ids.length ? (await env.DB.prepare('SELECT id, name, nickname FROM people WHERE id IN (' + ids.map(() => '?').join(',') + ')').bind(...ids).all<{ id: string; name: string; nickname: string }>()).results.map(p => [p.id, p] as const) : []);
  return {
    ref: refText(s, reg.ref_no), payRef: payRef(s, reg.ref_no, name), email: reg.email, note: reg.note, inviteOk: !!reg.invite_ok, createdMs: reg.created_ms,
    billing: modulesOf(con).rechnung ? billingOf(reg.billing) : null,
    invoices: modulesOf(con).rechnung ? (await env.DB.prepare("SELECT id, number, kind, json_extract(data,'$.phase') AS phase, total, variant, issued_ms, cancelled_by FROM invoices WHERE COALESCE(registration_id,advance_for) = ? ORDER BY issued_ms, seq").bind(reg.id).all<{ id: string; number: string; kind: string; phase: string; total: number; variant: string; issued_ms: number; cancelled_by: string | null }>()).results.map(x => ({ id: x.id, number: x.number, kind: x.kind, phase: x.phase, total: x.total, variant: x.variant, issuedMs: x.issued_ms, cancelled: !!x.cancelled_by })) : [],
    // Geghostete sehen einen normalen Wartelistenplatz
    status: reg.status === 'ghost' ? 'waitlist' : reg.status,
    persons: persons.map((p, i) => {
      const r = rows.results[i], b = r.person_id ? linked.get(r.person_id) : undefined;
      // Selbstversorger: eigene Koch-/Bestellangaben je Mahlzeit der Essensfrage (slot id → Text)
      const offers: Record<string, string> = {};
      for (const e of cook.filter(x => x.who === 'r:' + r.id && x.kind === modeOf(cs, x.day, x.meal))) {
        for (const sl of slotList) if (p.mealAnswers[sl.id] === true && sl.day === e.day && sl.meal === e.meal) offers[sl.id] = e.text;
      }
      return { ...p, cookOffers: offers, hasAccount: !!r.account_id, hasPassword: withPw.has(r.id), typeName: p.lodgingTypeId ? tmap.get(p.lodgingTypeId)?.name || '' : '', cost: c.lines[i],
        board: b ? { name: b.name, nickname: b.nickname } : null, boardSuggest: { name: boardNameOf(p.firstName, p.lastName), nickname: [...p.nickname].slice(0, NICK_MAX).join('') } };
    }),
    boardOk: reg.status === 'confirmed' && con.status !== 'archived' && modulesOf(con).konten,
    amount, amountText: euro(amount), linesMatch: reg.amount_override === null && c.total === reg.amount, priceHeld: c.held, agreed: s.payment !== false && reg.amount_override !== null && !reg.helper, helper: !!reg.helper,
    paid: !!reg.paid_ms, paymentText: (accountOf(s) || payWays(s, 0).length) && s.payment !== false && reg.status === 'confirmed' && !reg.helper && openAmount(reg) > 0 ? s.ownPaymentText || '' : s.paymentText, // Konto steht dann in der Box darunter
    pay: s.payment !== false && reg.status === 'confirmed' && !reg.helper ? payCard(s, openAmount(reg), payRef(s, reg.ref_no, name)) : null,
    ways: s.payment !== false && reg.status === 'confirmed' && !reg.helper && openAmount(reg) > 0 ? payWays(s, openAmount(reg), refText(s, reg.ref_no)) : [],
    // gewählter Zahlungsweg; bezahlt steht er fest
    payWay: way, payWayName: wayChoice(all).some(w => w.key === way) ? wayName(way, lang) : '', payWayFixed: !!reg.paid_ms,
    // Stornoregel: Text, ob gerade noch kostenlos; nach dem Stornieren: was mit dem Geld passiert
    cancelPolicy: (p => p ? { text: p.text, untilText: p.untilText, free: Date.now() <= p.untilMs, note: p.note } : null)(cancelPolicy(s, con, lang)),
    paidAmount: reg.paid_ms ? reg.paid_amount ?? amount : 0,
    // bezahlt, seitdem teurer geworden: Rest nachzahlen
    openAmount: reg.paid_ms && s.payment !== false && reg.status === 'confirmed' ? openAmount(reg) : 0,
    refund: (rf => rf ? { state: rf.state, text: refundText(rf, cancelPolicy(s, con, lang)) } : null)(refundOf(reg)),
    canEdit: reg.status !== 'cancelled' && Date.now() < w.editUntil, editUntilMs: w.editUntil, editUntilText: whenText(w.editUntil, con.time_zone, lang),
  };
}

/* ---------- Mail ---------- */
/** Wer angemeldet ist, mit Aufenthalt und Essen – je Person eine Zeile (Teile schon übersetzt bzw. Inhalt). */
function peopleLines(con: ConRow, s: Pick<RegSettings, 'overnight'>, v: Awaited<ReturnType<typeof view>>, L: Lang): string {
  const day = (d: string) => L === 'en' ? new Date(d + 'T12:00:00Z').toLocaleDateString(dateLocale(L), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : dayTxt(d);
  return v.persons.map(p => '• ' + keep(p.firstName + ' ' + p.lastName + (p.nickname ? ' (' + p.nickname + ')' : '')) + ': ' +
    [p.stay === 'night' ? p.typeName : tf(s.overnight ? 'Tagesgast' : 'Teilnahme', L), p.stay === 'night' ? tf(p.days.length === 1 ? '{*} Nacht' : '{*} Nächte', L, p.days.length) : daysText(p.days, day),
      p.meals ? tf('mit Essen', L) : '', DIET[p.diet] ? tf(DIET[p.diet], L) : '', p.minor ? tf('unter 18, Aufsicht: {*}', L, p.guardian) : '',
      p.helper && !v.helper && modulesOf(con).zahlung ? tf('als Helfer kostenlos', L) : ''].filter(Boolean).map(keep).join(', ')).join('\n'); // Teile schon übersetzt bzw. Inhalt
}
/** Zusage bei einer kostenpflichtigen Con: was gebucht ist, was es kostet und die Pflichthinweise – als Bestätigung des Vertrags. */
export async function contractText(env: Env, con: ConRow, regId: string, origin: string, L: Lang): Promise<string> {
  const reg = await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(regId).first<RegRow>();
  if (!reg || reg.helper || !modulesOf(con).zahlung) return '';
  const v = await view(env, con, reg, origin);
  if (!(v.amount > 0)) return '';
  const s = await loadRegSettings(env, con), legal = legalMail(s, L);
  return 'Deine Anmeldung ' + keep(v.ref) + ':\n' + peopleLines(con, s, v, L) + '\nGesamtpreis: ' + keep(euroL(v.amount, L)) + (v.payWayName ? '\nZahlungsart: ' + keep(wayName(v.payWay, L)) : '') + (legal ? '\n\n' + keep(legal) : '');
}

async function confirmMail(env: Env, con: ConRow, reg: RegRow, token: string, origin: string, kind: 'neu' | 'link' | 'geaendert' | 'storniert', L: Lang = 'de', changes: string[] = []) {
  if (!(await mailCfg(env)) || (await mailBudget(env)) <= 0) return false;
  // Feste Sätze werden beim Versand übersetzt (sendMail … L); keep(…) = Inhalt von Menschen, bleibt wie er ist
  const v = await view(env, con, reg, origin), link = origin + '/c/' + con.slug + '/anmeldung#t=' + token, cn = keep(con.name);
  const st = v.status === 'confirmed' ? 'Du bist angemeldet.' : v.status === 'waitlist' ? 'Du stehst auf der Warteliste. Wir melden uns, sobald ein Platz frei wird.'
    : v.status === 'pending' ? (!modulesOf(con).zahlung || !v.amount ? 'Deine Anmeldung ist eingegangen. Wir sichten alle Anmeldungen und melden uns per Mail mit einer Zusage oder mit einem Platz auf der Warteliste.'
      : 'Deine Anmeldung ist eingegangen. Wir sichten alle Anmeldungen und melden uns per Mail, entweder mit einer Zusage und den Infos zur Zahlung oder mit einem Platz auf der Warteliste.') : 'Diese Anmeldung ist storniert.';
  const pol = v.cancelPolicy ? 'Stornierung bis ' + v.cancelPolicy.untilText + ' kostenfrei.' + (v.cancelPolicy.note ? '\n' + keep(v.cancelPolicy.note) : '') : '';
  const rs = onlyWay(await loadRegSettings(env, con), v.payWay), legal = legalMail(rs, L); // Widerrufsrecht, Pauschalreise
  const people = peopleLines(con, rs, v, L);
  // schon (teilweise) gezahlt: statt der ganzen Summe nur den Rest verlangen
  const payText = amountLinks(v.pay || v.ways.length ? withAccount(v.paymentText, rs, L) : v.paymentText, rs, v.paid ? v.openAmount : v.amount, v.ref);
  const zweck = namesRef(payText, v.payRef) ? '' : '\nVerwendungszweck: ' + keep(v.payRef);
  const dueLines = !v.paid ? 'Betrag: ' + v.amountText + zweck + (payText ? '\n\n' + keep(stripFormat(payText)) : '')
    : v.openAmount > 0 ? 'Betrag: ' + v.amountText + '\nSchon gezahlt: ' + euro(v.paidAmount) + '\nNoch offen: ' + euro(v.openAmount) + zweck + (payText ? '\n\n' + keep(stripFormat(payText)) : '')
    : 'Betrag: ' + v.amountText + '\nDeine Zahlung ist schon bei uns eingegangen. Danke!';
  const image = v.pay && kind !== 'storniert' ? await payImage(rs, v.pay.cents, v.payRef) : null;
  const pay = (qr: boolean) => v.helper ? '\n\nAls Helfer bist du kostenlos dabei. Du musst nichts überweisen.' : v.status === 'confirmed' && v.amount > 0 ? '\n\n' + dueLines + (qr ? '\n\n' + PAY_IMAGE_NOTE : '') +
    (pol ? '\n\n' + pol : '') + (legal ? '\n\n' + keep(legal) : '') : '';
  if (kind === 'storniert') {
    const body = 'Hallo ' + keep(v.persons[0].firstName) + ',\n\ndeine Anmeldung ' + v.ref + ' für ' + cn + ' ist storniert. Dein Platz ist wieder frei.' +
      (v.refund ? '\n\n' + v.refund.text : '') + '\n\nDas warst nicht du? Dann melde dich bitte bei der Orga.';
    try { await sendMail(env, { kind: 'anmeldung', con: con.id }, reg.email, 'Anmeldung storniert · ' + cn, body, L); return true; } catch (e) { console.error('mail', e); return false; }
  }
  const head = kind === 'link' ? 'hier ist dein Link zu deiner Anmeldung.' : kind === 'geaendert' ? 'deine Anmeldung wurde geändert.' : 'danke für deine Anmeldung!';
  // Neu und noch nicht entschieden: reine Eingangsbestätigung – ohne Link und ohne Zahlungsinfos
  const plain = kind === 'neu' && v.status === 'pending';
  const body = (qr: boolean) => 'Hallo ' + keep(v.persons[0].firstName) + ',\n\n' + head + (changes.length ? '\n\nDas ist neu:\n' + changes.map(x => '• ' + keep(x)).join('\n') : '') + '\n\n' + st + '\n\nAnmeldung ' + v.ref + ':\n' + people + (plain ? '' : pay(qr) +
    '\n\nAnsehen, ändern oder stornieren (bis ' + v.editUntilText + '):\n' + link + '\n\nDiesen Link bitte nicht weitergeben. Wer ihn hat, kann die Anmeldung ändern.');
  try { await sendWithImage(env, { kind: 'anmeldung', con: con.id }, reg.email, (kind === 'link' ? 'Deine Anmeldung · ' : plain ? 'Anmeldung eingegangen · ' : 'Anmeldung ' + v.ref + (kind === 'geaendert' ? ' geändert: ' : ' · ')) + cn, body, L, plain ? null : image); return true; }
  catch (e) { console.error('mail', e); return false; }
}
const later = (env: Env, job: Promise<unknown>) => { if (env.CTX) env.CTX.waitUntil(job); else return job; };

/* ---------- Öffentlich ---------- */
export async function signupForm(req: Request, env: Env, con: ConRow) {
  const [s, types, use] = await Promise.all([loadRegSettings(env, con).then(x => withTexts(env, con, x, new URL(req.url).origin)), typesOf(env, con), usage(env, con)]);
  const r = range(con), w = windowOf(s, con), state = stateOf(s, con), cs = settingsOf(con), L = await langOf(req, env);
  const days = r.days.map(d => d.date), bedCount = nightCapacity(s, types);
  return json({
    con: { name: con.name, subtitle: con.subtitle, firstDay: con.first_day, lastDay: con.last_day, startTime: con.start_time, endTime: con.end_time,
      logoUrl: cs.logoUrl, startMs: r.startMs, endMs: r.endMs, timeZone: con.time_zone },
    state, message: STATE_MSG[state],
    cancelPolicy: cancelPolicy(s, con, L)?.text || '',
    // Rechtliches: Ort, Zahlungsart (zu Beginn), Widerrufshinweis und Pauschalreise-Formblatt (vor dem Absenden)
    place: String(cs.place || ''), payWay: payWayText(s, L), payChoice: wayChoice(s), withdrawText: withdrawText(s, L), travel: travelInfo(s, L),
    modules: modulesOf(con), // Pinnwand aus: kein „Zur Pinnwand“
    boardOpen: !(await boardClosed(env, con)), // Pinnwand nur für Angemeldete: „Zur Pinnwand“ erst mit Zugang
    // Einladungscon: ohne Einladungslink kein Formular, nur der Hinweis (mit „für alle offen ab“)
    inviteOnly: inviteOnly(s, con), inviteOnlyMessage: inviteOnlyMsg(s, con, L), access: s.access,
    publicFromText: s.access === 'phase' && s.publicFrom ? whenText(at(s.publicFrom, con.time_zone), con.time_zone, L) : '',
    opensMs: w.opens, opensText: w.opens ? whenText(w.opens, con.time_zone, L) : '', closesMs: w.closes, closesText: whenText(w.closes, con.time_zone, L),
    infoText: s.infoText, privacyText: s.privacyOff ? '' : s.privacyText, privacyOff: s.privacyOff === true,
    dayGuests: s.dayGuests, overnight: s.overnight, minors: s.minors, days, nights: days.slice(0, -1),
    meals: { night: mealRule(s, 'night'), day: mealRule(s, 'day'), fullDays: countMode(con) !== 'exact', veg: s.meals.veg, vegan: s.meals.vegan, kitchenNote: s.meals.offered ? s.meals.kitchenNote || '' : '' },
    prices: s.prices, salesTax: s.payment === false ? 0 : addedTax(s),
    lodgingTypes: types.filter(t => t.rooms > 0).map(t => ({ id: t.id, name: t.name, beds: t.beds, priceNight: t.price_night, priceNightMeals: t.price_night_meals,
      available: use.nights < bedCount && (use.byType.get(t.id) || 0) < t.capacity })),
    totalPlaces: s.nightPlaces != null, roomChoice: s.roomChoice !== false, singlePrice: singleNightPrice(s), genderDiverse: s.genderDiverse === true, roommateWish: s.roommateWish !== false, askGender: s.askGender !== false, askSmoker: s.askSmoker !== false,
    // Tarife/Ermäßigungen zur Auswahl (je Person höchstens einer)
    tariffs: (s.tariffs || []).map(t => ({ id: t.id, label: t.label, kind: t.kind, amount: t.amount, per: t.per, hint: t.hint })),
    // Selbstversorger: Art je Mahlzeit (kochen/bestellen/selbst) und Hinweise – für „Ich koche/bestelle mit“
    cooking: (cs => cs.selfCater ? { modes: cs.modes, notes: cs.notes } : null)(cookSettings(con)),
    // Essensfrage bei der Anmeldung (Pflicht für die passenden Tage); bis wann Antworten noch änderbar sind
    mealQuestions: (await signupPolls(env, con, true)).map(q => { const u = answerUntil(q, w.editUntil); return { id: q.id, title: q.title, note: q.note, slots: q.slots, editUntilMs: u, editUntilText: u ? whenText(u, con.time_zone) : '' }; }),
    // Plätze automatisch: was ist ausgebucht (→ Warteliste), und ist auch die Warteliste voll (→ keine Anmeldung mehr)?
    auto: s.admission === 'auto',
    // Rechnungsadresse im Formular (freiwillig), wenn das Modul „Rechnungen“ an ist und die Con etwas kostet
    invoicing: modulesOf(con).rechnung && s.payment !== false,
    nightsFull: s.overnight && nightsFull(s, types, use),
    dayFull: s.maxDayGuests === null ? [] : days.filter(d => (use.byDay.get(d) || 0) >= s.maxDayGuests!),
    waitlistFull: waitlistFull(s, use, 1), waitlistLeft: s.maxWaitlist === null ? null : Math.max(0, s.maxWaitlist - use.waiting),
    overbooked: s.admission === 'auto' && waitlistFull(s, use, 1) && allFull(s, types, use, days),
    full: s.admission === 'auto' && allFull(s, types, use, days),
    overbookedMessage: OVERBOOKED_MSG,
    maxPersons: MAX_PERSONS, mailReady: !!(await mailCfg(env)), nameMode: nameModeOf(con),
    demo: isDemo(env), // Hinweis „Es wird keine Mail verschickt“ im Formular und nach dem Anmelden
  });
}

export async function signup(req: Request, env: Env, con: ConRow) {
  const s = await loadRegSettings(env, con), state = stateOf(s, con), orga = (await orgaOf(req, env, con)).orga;
  if (state !== 'open' && !orga) fail(403, STATE_MSG[state]);
  // Einladung: nur bis zur ersten Anmeldung damit (nach einer Stornierung wieder frei); Pflicht, solange „nur mit Einladung“ gilt
  const inv = await inviteOf(env, con, req.headers.get('x-invite') || '');
  if (!orga && inviteOnly(s, con)) {
    if (!inv) fail(403, inviteOnlyMsg(s, con, await langOf(req, env)), { inviteOnly: true });
    if (inv!.used) fail(409, 'Mit dieser Einladung hat sich schon jemand angemeldet. Deine Anmeldung änderst du über den Link in deiner Bestätigung. Du kannst ihn dir auch unten neu schicken lassen.', { inviteUsed: true });
  }
  let invite = inv && !inv.used ? inv : null;
  const ipKey = 'reg-ip:' + con.id + ':' + clientIp(req);
  if (!orga) { await checkLock(env, ipKey, 'Zu viele Anmeldungen von diesem Gerät. Bitte später noch einmal versuchen.'); }
  const types = new Map((await typesOf(env, con)).map(x => [x.id, x])), body = await readBody(req);
  if (body.consent === false && !orga && modulesOf(con).anmeldung && s.privacyText) fail(400, 'Bitte den Datenschutzhinweis bestätigen.');
  const f = formIn(body, s, con, types);
  const cs = cookSettings(con);
  applyMealAnswers(f.persons, await signupPolls(env, con, true), windowOf(s, con).editUntil, undefined, cs);
  await checkWishes(env, f.persons);
  const dup = await env.DB.prepare("SELECT id FROM registrations WHERE con_id = ? AND email = ? AND status NOT IN ('cancelled', 'purged')").bind(con.id, f.email).first();
  if (dup) fail(409, 'Mit dieser E-Mail-Adresse gibt es schon eine Anmeldung. Über den Link in deiner Bestätigung kannst du sie ändern, oder lass dir den Link neu schicken.', { exists: true });
  if (!orga) await attempt(env, ipKey, 10, 3600e3, 'Zu viele Anmeldungen von diesem Gerät. Bitte später noch einmal versuchen.');
  // Plätze vergibt die Orga: erst „eingegangen“, Zusage oder Warteliste kommt später per Mail; sonst sofort angemeldet,
  // wenn voll auf die Warteliste – und ist auch die voll (oder gibt es keine), geht keine Anmeldung mehr (die Orga darf trotzdem eintragen)
  const { id, token, status, amount, helper, ref } = await guarded(env, con.id, BUSY, async guard => {
    // inzwischen kann jemand anderes gespeichert haben: Adresse, Einladung und Plätze mit dem neuen Stand prüfen
    if (await env.DB.prepare("SELECT 1 AS x FROM registrations WHERE con_id = ? AND email = ? AND status NOT IN ('cancelled', 'purged')").bind(con.id, f.email).first())
      fail(409, 'Mit dieser E-Mail-Adresse gibt es schon eine Anmeldung. Über den Link in deiner Bestätigung kannst du sie ändern, oder lass dir den Link neu schicken.', { exists: true });
    if (invite && (await env.DB.prepare("SELECT 1 AS x FROM registrations WHERE invite_id = ? AND status NOT IN ('cancelled', 'purged')").bind(invite.id).first())) {
      if (!orga && inviteOnly(s, con)) fail(409, 'Mit dieser Einladung hat sich schon jemand angemeldet. Deine Anmeldung änderst du über den Link in deiner Bestätigung. Du kannst ihn dir auch unten neu schicken lassen.', { inviteUsed: true });
      invite = null; // offene Anmeldung: ohne die schon benutzte Einladung (kein zweites Mal kostenlos)
    }
    const use = await usage(env, con);
    const status = s.admission === 'orga' ? 'pending' : fits(s, types, use, f.persons) ? 'confirmed' : 'waitlist';
    if (status === 'waitlist' && !orga && waitlistFull(s, use, f.persons.length)) {
      if (waitlistFull(s, use, 1) && allFull(s, [...types.values()], use, range(con).days.map(d => d.date))) fail(409, OVERBOOKED_MSG, { overbooked: true });
      fail(409, noFitMsg(f.persons.length));
    }
    const id = crypto.randomUUID(), token = randomToken(), hash = await sha256Hex(token), now = Date.now(), pids = f.persons.map(() => crypto.randomUUID());
    const way = wayIn(body.payWay, s, invite?.helper && f.persons.length === 1 ? '' : undefined); f.persons.forEach(p => { p.payWay = way; });
    // Über eine Helfer-Einladung angemeldet: Die eingeladene Person (steht im Formular zuerst) ist kostenlos dabei, Begleitpersonen zahlen normal.
    // Gilt nur mit dem Einladungslink dieser Con, nur für eine Anmeldung.
    f.persons.forEach((p, i) => { p.helper = i === 0 && !!invite?.helper; });
    const { total: amount, waived } = costOf(s, types, f.persons), helper = allHelpers(f.persons);
    priceSeen(req, body.priceSeen, s.payment === false ? 0 : amount);
    await savedOrThrow(() => env.DB.batch([
      ...guard,
      env.DB.prepare(`INSERT INTO registrations (id, con_id, ref_no, email, token_hash, status, note, amount, invite_ok, consent_ms, created_ms, updated_ms, status_ms, helper, waived, invite_id, billing)
                      SELECT ?1, ?2, MAX(COALESCE(MAX(ref_no), 0), (SELECT last_ref FROM cons WHERE id = ?2)) + 1, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?9, ?9, ?10, ?11, ?12, ?13 FROM registrations WHERE con_id = ?2`)
        .bind(id, con.id, f.email, hash, status, f.note, amount, f.inviteOk ? 1 : 0, now, helper ? 1 : 0, waived, invite?.id ?? null, f.billing ?? ''),
      ...f.persons.map((p, i) => insertPerson(env, con, id, i, p, { id: pids[i] })),
      ...f.persons.flatMap((p, i) => (p.cookSet || []).flatMap(c => setEntryStmts(env, con, 'r:' + pids[i], boardNameOf(p.firstName, p.lastName), c.day, c.meal, c.kind, c.text))),
      ...(f.persons.some(p => p.cookSet?.length) ? [bump(env, con.id)] : []), // wer was kocht, steht auf der Pinnwand
    ]), () => env.DB.prepare('SELECT 1 AS x FROM registrations WHERE id = ?').bind(id).first());
    const row = (await persistent(() => env.DB.prepare('SELECT ref_no FROM registrations WHERE id = ?').bind(id).first<{ ref_no: number }>()))!;
    return { id, token, status, amount, helper, ref: refText(s, row.ref_no) };
  });
  // Ab hier steht die Anmeldung: Eine kurz überlastete Datenbank darf nicht mehr „bitte noch einmal“ melden, sonst hieße es beim zweiten Mal „gibt es schon“
  const reg = (await persistent(() => env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(id).first<RegRow>()))!;
  const mailReady = !!(await persistent(() => mailCfg(env))), L = await langOf(req, env), origin = new URL(req.url).origin;
  later(env, persistent(() => confirmMail(env, con, reg, token, origin, 'neu', L), [500, 1500, 4000, 8000]));
  if (status === 'confirmed' && (amount === 0 || helper)) await kickAccess(env, origin); // kostenlos: Zugang gleich
  if (status === 'confirmed') await fireAuto(env, con, id, 'confirm', origin); // automatische Rechnung (nur mit Rechnungsadresse)
  return json({ ok: true, token, status, ref, mailReady }, 201);
}
/** Wunsch-Benutzernamen: noch frei? (Vergeben wird erst beim Anlegen des Kontos – ist er bis dahin weg, gibt es den Vorschlag.) */
async function checkWishes(env: Env, persons: PersonIn[]) {
  const seen = new Set<string>();
  for (const p of persons) {
    const u = p.usernameWish || ''; if (!u) continue;
    if (seen.has(u)) fail(409, 'Den Benutzernamen „' + u + '“ habt ihr zweimal gewählt. Bitte für jede Person einen eigenen.');
    seen.add(u);
    if (!(await usernameFree(env, u))) fail(409, 'Den Benutzernamen „' + u + '“ gibt es schon. Bitte einen anderen wählen (oder leer lassen).');
  }
}
/** Öffentlich: Ist ein Wunsch-Benutzername noch frei? (für die Prüfung beim Tippen im Anmeldeformular) */
export async function usernameCheck(req: Request, env: Env, con: ConRow, url: URL) {
  if (!modulesOf(con).konten) fail(404, 'Bei dieser Con gibt es keine Teilnehmer-Konten.');
  const ipKey = 'name-check:' + clientIp(req);
  await checkLock(env, ipKey, 'Zu viele Anfragen. Bitte kurz warten.');
  await attempt(env, ipKey, 120, 600e3, 'Zu viele Anfragen. Bitte kurz warten.'); // höchstens 120 Prüfungen in 10 Minuten je Gerät
  const u = String(url.searchParams.get('u') ?? '').trim().toLowerCase();
  if (!/^[a-z0-9äöüß._-]{3,32}$/.test(u)) return json({ ok: false, error: '3 bis 32 Zeichen: Buchstaben, Ziffern, Punkt, Bindestrich, Unterstrich' });
  return json({ ok: true, free: await usernameFree(env, u) });
}
export const insertPerson = (env: Env, con: ConRow, regId: string, i: number, p: PersonIn, keep: { id?: string; lodging_id?: string | null; person_id?: string | null; checked_in_ms?: number | null; account_id?: string | null; was?: PersonRow } = {}) =>
  env.DB.prepare(`INSERT INTO registrants (id, registration_id, con_id, sort, first_name, last_name, nickname, username_wish, email, stay, days, lodging_type_id, lodging_id, meals, diet, allergies, roommate_wish, person_id, checked_in_ms, minor, guardian, account_id, gender, smoker, meal_answers, tariff_id, helper, cost_kept, room_group, pay_way, meal_answers_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(keep.id || crypto.randomUUID(), regId, con.id, i, p.firstName, p.lastName, p.nickname, p.usernameWish || '', p.email, p.stay, JSON.stringify(p.days), p.lodgingTypeId,
      keep.lodging_id ?? null, p.meals ? 1 : 0, p.diet, p.allergies, p.roommateWish, keep.person_id ?? null, keep.checked_in_ms ?? null, p.minor ? 1 : 0, p.guardian, keep.account_id ?? null, p.gender, p.smoker, JSON.stringify(p.mealAnswers || {}), p.tariffId || '', p.helper ? 1 : 0, p.kept ?? null, p.roomGroup || 0, p.payWay || '', stampAnswers(p.mealAnswers || {}, keep.was));

/* ---------- „Meine Anmeldung“ ---------- */
export async function regOf(req: Request, env: Env, con: ConRow): Promise<RegRow> {
  const t = req.headers.get('x-reg') || '';
  const lk = 'reg-tok:' + clientIp(req);
  await checkLock(env, lk);
  // Link vom Gerät der Anmeldung oder aus einer Mail der Orga (Zusage/Warteliste) – beide gelten
  const h = t.length >= 20 ? await sha256Hex(t) : '';
  const r = h ? await env.DB.prepare('SELECT * FROM registrations WHERE (token_hash = ?1 OR mail_token_hash = ?1) AND con_id = ?2').bind(h, con.id).first<RegRow>() : null;
  if (!r) { await recordFail(env, lk, 10, 15 * 60e3); fail(404, 'Diese Anmeldung gibt es nicht (mehr). Bitte den Link aus der neuesten Bestätigungsmail benutzen.'); }
  return r!;
}
export async function myRegistration(req: Request, env: Env, con: ConRow) {
  return json(await view(env, con, await regOf(req, env, con), new URL(req.url).origin, await langOf(req, env)));
}

export async function updateRegistration(req: Request, env: Env, con: ConRow) {
  const body = await readBody(req);
  let counted = false; // bei einem zweiten Anlauf (jemand speicherte gleichzeitig) nicht noch einmal zählen
  const { reg, added, left, mails, old: before, names, changes } = await guarded(env, con.id, BUSY, async guard => {
    const reg = await regOf(req, env, con), s0 = await loadRegSettings(env, con), w = windowOf(s0, con);
    if (reg.status === 'cancelled') fail(409, 'Diese Anmeldung ist storniert.');
    if (Date.now() >= w.editUntil) fail(403, 'Ändern geht nicht mehr. Bitte wende dich an die Orga.');
    const types = new Map((await typesOf(env, con)).map(t => [t.id, t]));
    const old = (await env.DB.prepare('SELECT * FROM registrants WHERE registration_id = ?').bind(reg.id).all<PersonRow>()).results;
    const byId = new Map(old.map(o => [o.id, o]));
    // Übernachtung wird nicht (mehr) angeboten – ausgeschaltet oder Modul „Übernachtung & Zimmer“ aus –, die Anmeldung hat aber schon
    // Übernachtungen: die bleiben, wie sie sind; alles andere lässt sich weiter ändern
    const keepNights = !s0.overnight && old.some(o => o.stay === 'night');
    const s: RegSettings = keepNights ? { ...s0, overnight: true } : s0;
    const f = formIn(body, s, con, types, !!reg.invite_ok);
    // Zimmerwahl inzwischen aus: eine früher gewählte Zimmerart (und damit das zugewiesene Zimmer) bleibt stehen
    if (s.roomChoice === false) for (const p of f.persons) if (p.stay === 'night') p.lodgingTypeId = (p.id && byId.get(p.id)?.lodging_type_id) || null;
    if (keepNights) for (const p of f.persons) {
      if (p.stay !== 'night') continue;
      const o = p.id ? byId.get(p.id) : undefined, same = (a: string[], b: string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
      if (!o || o.stay !== 'night' || o.lodging_type_id !== p.lodgingTypeId || !same(JSON.parse(o.days || '[]'), p.days))
        fail(400, 'Übernachtung wird gerade nicht angeboten. Bestehende Übernachtungen bleiben, wie sie sind. Nächte oder Zimmer ändert die Orga.');
    }
    if (f.email !== reg.email) {
      const dup = await env.DB.prepare("SELECT id FROM registrations WHERE con_id = ? AND email = ? AND status NOT IN ('cancelled', 'purged') AND id != ?").bind(con.id, f.email, reg.id).first();
      if (dup) fail(409, 'Mit dieser E-Mail-Adresse gibt es schon eine andere Anmeldung.');
    }
    await checkWishes(env, f.persons.filter(p => { const o = p.id ? byId.get(p.id) : undefined; return !o || (!o.account_id && (o.username_wish || '') !== (p.usernameWish || '')); }));
    applyMealAnswers(f.persons, await signupPolls(env, con, true), w.editUntil, new Map(old.map(o => [o.id, JSON.parse(o.meal_answers || '{}') as Record<string, boolean>])), cookSettings(con));
    const pids = f.persons.map(p => (p.id && byId.has(p.id) ? p.id : crypto.randomUUID()));
    // Helfer bleibt, wen die Orga dazu gemacht hat; neue Begleitpersonen zahlen normal
    for (const p of f.persons) p.helper = !!(p.id && byId.get(p.id)?.helper);
    const oldWay = old[0]?.pay_way || '', way = reg.paid_ms ? oldWay : wayIn(body.payWay, s, oldWay); // bezahlt: Der Weg steht fest
    f.persons.forEach(p => { p.payWay = way; });
    // Gleiche Buchung, nur Name oder Ähnliches berichtigt: Der vereinbarte Betrag bleibt, auch wenn sich die Preise inzwischen geändert haben
    const booked = old.map(toIn), same = bookKey(booked) === bookKey(f.persons) && booked.every((p, i) => !!p.helper === !!f.persons[i].helper);
    const { total: amount, waived } = same ? { total: reg.amount, waived: reg.waived || 0 } : costOf(s, types, f.persons), helper = allHelpers(f.persons) ? 1 : 0, now = Date.now();
    priceSeen(req, body.priceSeen, s.payment === false ? 0 : helper || reg.helper ? amount : reg.amount_override ?? amount);
    // Entfernte Begleitpersonen: ihr Pinnwand-Zugang zu dieser Con endet (Konto bleibt)
    const keptIds = new Set(f.persons.map(p => p.id).filter(Boolean));
    const gone = old.filter(o => !keptIds.has(o.id) && o.person_id).map(o => o.person_id!);
    const added = f.persons.some(p => !(p.id && byId.has(p.id)));
    if (reg.status === 'waitlist' && f.persons.length > old.length && waitlistFull(s, await usage(env, con, reg.id), f.persons.length))
      fail(409, 'Die Warteliste ist voll, weitere Personen passen nicht mehr dazu. Eure Anmeldung bleibt, wie sie war.');
    // Bestätigte Anmeldung: Platz und Betten müssen weiter reichen (ohne die eigene Belegung gerechnet)
    if (reg.status === 'confirmed' && !fits(s, types, await usage(env, con, reg.id), keepNights ? f.persons.filter(p => p.stay !== 'night') : f.persons, old.map(toIn)))
      fail(409, 'Dafür ist kein Platz mehr frei (Personenzahl oder Zimmerart). Bitte wende dich an die Orga.');
    // Ist der Platz schon sicher, geht an jede neue Adresse gleich eine Zugangs-Mail. Begrenzt je Tag – sonst ließen sich darüber
    // beliebig viele Mails an Fremde schicken und das Tageskontingent aller aufbrauchen
    const mails = newMails(old, f.persons, reg.email, f.email);
    if (!counted && reg.status === 'confirmed' && modulesOf(con).konten && paidOk(con, reg)) {
      const fresh = new Set([...mails.map(m => m.mail), ...f.persons.filter(p => !(p.id && byId.has(p.id))).map(p => (p.email || f.email).toLowerCase())]);
      for (let i = 0; i < fresh.size; i++) if (!(await takeTry(env, 'zugang-neu:' + reg.id, 2 + f.persons.length, 864e5)).ok)
        fail(429, 'Für diese Anmeldung wurden heute schon mehrere neue E-Mail-Adressen oder Personen eingetragen. Bitte morgen noch einmal versuchen oder die Orga fragen.');
      counted = true;
    }
    await env.DB.batch([
      ...guard,
      ...(gone.length ? revokeAccessStmts(env, reg.id, gone) : []),
      env.DB.prepare('DELETE FROM registrants WHERE registration_id = ?').bind(reg.id),
      ...f.persons.map((p, i) => {
        const o = p.id ? byId.get(p.id) : undefined;
        // Zugewiesenes Zimmer bleibt, solange die Zimmerart gleich bleibt; die Pinnwand-Verknüpfung bleibt immer
        return insertPerson(env, con, reg.id, i, p, { id: pids[i], lodging_id: o && o.lodging_type_id === p.lodgingTypeId && p.stay === 'night' ? o.lodging_id : null, person_id: o?.person_id ?? null, checked_in_ms: o?.checked_in_ms ?? null, account_id: o?.account_id ?? null, was: o });
      }),
      // Neue Person in einer Anmeldung, deren Zugangs-Mail schon raus ist: Versand wieder vormerken (sonst bekäme sie nie einen Zugang)
      env.DB.prepare(`UPDATE registrations SET email = ?1, note = ?2, invite_ok = ?3, amount = ?4, updated_ms = ?5, access_sent_ms = CASE WHEN ?6 = 1 AND access_sent_ms > 1 THEN NULL ELSE access_sent_ms END, billing = COALESCE(?8, billing),
        waived = ?9, helper = ?10, amount_override = CASE WHEN ?10 = 1 OR helper = 1 THEN NULL ELSE amount_override END, agreed = CASE WHEN ?11 = 1 THEN agreed END WHERE id = ?7`).bind(f.email, f.note, f.inviteOk ? 1 : 0, amount, now, added ? 1 : 0, reg.id, f.billing ?? null, waived, helper, same ? 1 : 0),
      // Zahlungen aus früheren Monaten behalten in der Auswertung ihre Steuer
      ...(same || !reg.paid_ms ? [] : await taxHold(env, con, { reg: { id: reg.id, amount, amount_override: helper || reg.helper ? null : reg.amount_override, waived, agreed: null, persons: f.persons } })),
      // entfernte Personen: ihre Koch-/Bestelleinträge weg; übrige nach den Regeln der Essensfrage
      ...old.filter(o => !pids.includes(o.id)).map(o => env.DB.prepare('DELETE FROM cook_entries WHERE con_id = ? AND who = ?').bind(con.id, 'r:' + o.id)),
      ...f.persons.flatMap((p, i) => (p.cookSet || []).flatMap(c => setEntryStmts(env, con, 'r:' + pids[i], boardNameOf(p.firstName, p.lastName), c.day, c.meal, c.kind, c.text))),
      ...(f.persons.some(p => p.cookSet?.length) || old.some(o => !pids.includes(o.id)) ? [bump(env, con.id)] : []), // wer was kocht, steht auf der Pinnwand
    ]);
    const changes = ownChanges(old.map(toIn), f.persons.map((p, i) => ({ ...p, id: pids[i] })), [reg.email, f.email], [(reg.note || '') !== (f.note || '') && 'Bemerkung an die Orga', f.billing !== undefined && (reg.billing || '') !== f.billing && 'Rechnungsadresse', way !== oldWay && 'Zahlungsart', !!reg.invite_ok !== f.inviteOk && (f.inviteOk ? 'Einladungen zu künftigen Cons: ja' : 'Einladungen zu künftigen Cons: nein')].filter((x): x is string => !!x), { types, mealsOn: s.meals.offered || old.some(o => !!o.meals), pay: s.payment !== false, selfStay: !s.overnight }, await langOf(req, env));
    return { reg, added, left: gone.length, mails, old, changes, names: f.persons.map((p, i) => ({ id: pids[i], first: p.firstName, last: p.lastName })) };
  });
  if (left) await reauthLive(env, [con.id]); // Pinnwand-Zugang endet: Live-Verbindungen neu prüfen
  await followNames(env, con, before, names, reg.email);
  const moved = await followMails(env, con.id, reg.id, reg.email, mails); // eigene E-Mail-Adresse ergänzt oder berichtigt: Zugang geht (neu) dorthin
  if ((added || moved) && reg.status === 'confirmed') kickAccess(env, new URL(req.url).origin); // Zugang der neuen Person gleich schicken
  const fresh = (await persistent(() => env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(reg.id).first<RegRow>()))!;
  // Bestätigung mit dem neuen Stand – höchstens eine je Stunde und Anmeldung, damit mehrmaliges Speichern das Postfach nicht füllt
  const once = !changes.length ? null : await env.DB.prepare('INSERT INTO lockouts (key, fails, locked_until, last_ms) VALUES (?1, 1, 0, ?2) ON CONFLICT(key) DO UPDATE SET last_ms = ?2 WHERE last_ms < ?2 - 3600000').bind('reg-changed:' + reg.id, Date.now()).run().catch(() => null);
  if (once?.meta.changes) later(env, confirmMail(env, con, fresh, req.headers.get('x-reg') || '', new URL(req.url).origin, 'geaendert', await langOf(req, env), changes));
  return json(await view(env, con, fresh, new URL(req.url).origin, await langOf(req, env)));
}

export async function cancelRegistration(req: Request, env: Env, con: ConRow) {
  const reg = await regOf(req, env, con), s = await loadRegSettings(env, con);
  if (reg.status === 'cancelled') return json(await view(env, con, reg, new URL(req.url).origin, await langOf(req, env)));
  if (Date.now() >= windowOf(s, con).editUntil) fail(403, 'Stornieren geht nicht mehr über die Seite. Bitte wende dich an die Orga.');
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("UPDATE registrations SET status = 'cancelled', status_ms = ?, updated_ms = ?, cancel_free = ? WHERE id = ?").bind(now, now, cancelFreeNow(cancelPolicy(s, con), now), reg.id),
    env.DB.prepare('UPDATE registrants SET lodging_id = NULL WHERE registration_id = ?').bind(reg.id),
    ...revokeAccessStmts(env, reg.id),
  ]);
  const done = (await env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(reg.id).first<RegRow>())!;
  await reauthLive(env, [con.id]); // Pinnwand-Zugang endet: Live-Verbindungen neu prüfen
  later(env, confirmMail(env, con, done, '', new URL(req.url).origin, 'storniert', await langOf(req, env))); // Bestätigung, mit dem Satz zur Rückzahlung
  return json(await view(env, con, done, new URL(req.url).origin, await langOf(req, env)));
}

/**
 * Anmeldung samt Daten selbst löschen (Recht auf Löschung). Eine noch gültige Anmeldung wird dabei storniert.
 * Nicht möglich, wenn schon bezahlt ist (die Orga muss das klären) oder eine bestätigte Anmeldung nach der Änderungsfrist.
 */
export async function deleteRegistration(req: Request, env: Env, con: ConRow) {
  if (!isDeleteWord((await readBody(req)).confirm)) fail(400, 'Zur Bestätigung bitte LÖSCHEN eintippen.');
  await guarded(env, con.id, BUSY, async guard => {
    const reg = await regOf(req, env, con), s = await loadRegSettings(env, con);
    if (reg.paid_ms) fail(409, 'Deine Zahlung ist schon verbucht. Bitte wende dich an die Orga, damit sie das mit dir klärt.');
    if (reg.status === 'confirmed' && Date.now() >= windowOf(s, con).editUntil) fail(403, 'Die Frist zum Ändern und Stornieren ist vorbei. Bitte wende dich an die Orga.');
    await env.DB.batch([
      ...guard,
      env.DB.prepare('DELETE FROM mailing_recipients WHERE registration_id = ?').bind(reg.id),
      ...revokeAccessStmts(env, reg.id),
      deleteCookStmt(env, con.id, reg.id), // vor den Personen: über sie werden die Einträge gefunden
      env.DB.prepare('DELETE FROM registrants WHERE registration_id = ?').bind(reg.id),
      env.DB.prepare('DELETE FROM registrations WHERE id = ?').bind(reg.id),
      erasedStmt(env, reg.id), // kein Papierkorb, und keine Sicherung holt sie zurück
      bump(env, con.id), // Kocheinträge verschwinden von der Pinnwand
    ]);
  });
  await reauthLive(env, [con.id]);
  return json({ ok: true, deleted: true });
}

/** Link neu schicken: neuer Schlüssel (der alte Link gilt dann nicht mehr). Antwort immer gleich. */
export async function resendLink(req: Request, env: Env, con: ConRow, url: URL) {
  const email = String((await readBody(req)).email ?? '').trim().toLowerCase();
  if (!EMAIL.test(email)) fail(400, 'Bitte eine gültige E-Mail-Adresse eingeben.');
  await needMail(env);
  const ipKey = 'reg-link:' + clientIp(req);
  await checkLock(env, ipKey, 'Zu viele Anfragen. Bitte später noch einmal versuchen.');
  await attempt(env, ipKey, 5, 3600e3, 'Zu viele Anfragen. Bitte später noch einmal versuchen.');
  const done = json({ ok: true, message: mailMsg(env, 'Falls es mit dieser E-Mail-Adresse eine Anmeldung gibt, kommt gleich ein neuer Link. Der bisherige Link gilt dann nicht mehr.') });
  const reg = await env.DB.prepare("SELECT * FROM registrations WHERE con_id = ? AND email = ? AND status NOT IN ('cancelled', 'purged')").bind(con.id, email).first<RegRow>();
  if (!reg || !(await mailCfg(env))) return done;
  const token = randomToken(), hash = await sha256Hex(token), L = await langOf(req, env);
  const before = (reg as RegRow & { token_hash: string }).token_hash;
  await env.DB.prepare('UPDATE registrations SET token_hash = ? WHERE id = ?').bind(hash, reg.id).run();
  // Geht keine Mail raus (Versand gestört, Tageskontingent aufgebraucht), gilt der bisherige Link weiter
  const keepOld = () => env.DB.prepare('UPDATE registrations SET token_hash = ? WHERE id = ? AND token_hash = ?').bind(before, reg.id, hash).run();
  await later(env, confirmMail(env, con, reg, token, url.origin, 'link', L).catch(e => { console.error('mail', e); return false; }).then(async ok => { if (!ok) await keepOld(); }));
  return done;
}

/* ---------- Pinnwand-Zugang aus „Meine Anmeldung“ ---------- */
/**
 * Eine Person dieser Anmeldung bekommt Zugang zur Pinnwand (nur bestätigte Anmeldungen).
 *  - schon verknüpft: neue Anmeldung auf diesem Gerät, ohne PIN (der Anmelde-Link genügt als Ausweis – bei Konten nur, solange noch
 *    kein Passwort festgelegt ist, siehe needOwnAccount);
 *  - sonst wie „identify“ auf der Pinnwand: neuer Name + PIN, oder vorhandener Name mit seiner PIN, oder
 *    „ohne Handy“ eingetragener Name mit claim – danach ist die Pinnwand-Person mit der Anmeldung verknüpft.
 */
export async function boardAccess(req: Request, env: Env, con: ConRow) {
  const reg = await regOf(req, env, con);
  if (reg.status !== 'confirmed') fail(409, 'Auf die Pinnwand geht es, sobald deine Anmeldung bestätigt ist.');
  if (con.status === 'archived') fail(409, 'Diese Con ist archiviert.');
  const b = await readBody(req);
  const r = await env.DB.prepare('SELECT * FROM registrants WHERE id = ? AND registration_id = ?').bind(String(b.personId ?? ''), reg.id).first<PersonRow>();
  if (!r) return fail(404, 'Diese Person gehört nicht (mehr) zu deiner Anmeldung. Bitte die Seite neu laden.');
  if (r.person_id) {
    const p = await env.DB.prepare('SELECT * FROM people WHERE id = ? AND con_id = ?').bind(r.person_id, con.id).first<BoardPerson>();
    if (p) {
      if (p.account_id && p.account_id !== '-') await needOwnAccount(req, env, p.account_id, reg, r.first_name + ' ' + r.last_name);
      return json(await sessionFor(env, con, p));
    }
  }
  if (await boardClosed(env, con)) return json(await registrantBoardSession(req, env, con, reg.id, r.id)); // geschlossene Pinnwand: über das Konto
  // Name auf der Pinnwand nach dem Schema der Con: aus Vor- und Nachnamen der Anmeldung („Anna Al.“) bzw. Nickname
  const res = await identifyCore(req, env, con, nameModeOf(con) === 'frei' ? { name: b.name, nickname: b.nickname, pin: b.pin, claim: b.claim === true } : nameModeOf(con) === 'nick'
    ? { name: b.name || r.nickname, nickname: b.name || r.nickname, pin: b.pin, claim: b.claim === true }
    : { firstName: r.first_name, lastName: r.last_name, nickname: b.nickname ?? r.nickname, pin: b.pin, claim: b.claim === true });
  // Eine Pinnwand-Person gehört zu höchstens einer angemeldeten Person
  const other = await env.DB.prepare('SELECT 1 AS x FROM registrants WHERE person_id = ? AND id != ?').bind(res.person.id, r.id).first();
  if (other) {
    await env.DB.prepare('DELETE FROM person_sessions WHERE token_hash = ?').bind(await sha256Hex(res.token)).run();
    fail(409, '„' + res.person.name + '“ ist schon mit einer anderen Anmeldung verknüpft. Bitte einen anderen Namen wählen.');
  }
  await env.DB.prepare('UPDATE registrants SET person_id = ? WHERE id = ?').bind(res.person.id, r.id).run();
  return json({ token: res.token, person: res.person, created: res.created, claimed: !!res.claimed });
}

/** Für Rechnungen: die Kostenzeilen einer Anmeldung je Person (wie auf der Anmeldeseite) und was sonst zur Rechnung gehört. */
export async function registrationsForInvoice(env: Env, con: ConRow, ids: string[]) {
  const list = JSON.stringify(ids), IN = '(SELECT value FROM json_each(?))';
  const [s, types, regs, rows] = await Promise.all([loadRegSettings(env, con), typesOf(env, con),
    env.DB.prepare('SELECT * FROM registrations WHERE con_id = ? AND id IN ' + IN).bind(con.id, list).all<RegRow>(),
    env.DB.prepare('SELECT * FROM registrants WHERE registration_id IN ' + IN + ' ORDER BY registration_id, sort').bind(list).all<PersonRow & { registration_id: string }>()]);
  const tmap = new Map(types.map(t => [t.id, t])), of = new Map<string, PersonRow[]>();
  for (const p of rows.results) of.set(p.registration_id, [...(of.get(p.registration_id) || []), p]);
  return new Map(regs.results.map(reg => [reg.id, forInvoice(s, tmap, reg, of.get(reg.id) || [])]));
}
function forInvoice(s: Awaited<ReturnType<typeof loadRegSettings>>, tmap: Parameters<typeof billOf>[1], reg: RegRow, rows: PersonRow[]) {
  const persons = rows.map(toIn), c = pricedOf(reg, s, tmap, persons);
  const amount = s.payment === false ? 0 : reg.amount_override ?? reg.amount;
  const own = onlyWay(s, persons[0]?.payWay || ''), other = [...new Set(payWays(own, 0).map(w => w.name))]; // PayPal, Wero …: nennt die Rechnung neben dem Konto
  return { reg, ways: other.length ? { names: other.join(', '), only: !transferOn(own) } : undefined, ref: refText(s, reg.ref_no), amount, linesTotal: c.total, exact: reg.amount_override === null && c.total === amount,
    persons: persons.map((p, i) => ({ days: p.days, name: (p.firstName + ' ' + p.lastName).trim(), ...c.bills[i] })),
    firstPerson: rows[0] ? { name: (rows[0].first_name + ' ' + rows[0].last_name).trim() } : { name: '' } };
}
