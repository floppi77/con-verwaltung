import { wayIn, wayName } from '../../zahlwege';
import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, bump, range, reauthLive, requireOrga } from '../../con';
import { guarded } from '../../folge';
import { datePlus } from '../../tz';
import { EMAIL, mailCfg } from '../../mail';
import { line } from '../../rules';
import { modulesOf } from '../../modulkatalog';
import { boardNameOf } from '../../names';
import { type Lang, defaultLang, langOf, tf } from '../../i18n/i18n';
import { euroL } from '../../textvars';
import { presentDays, signupPolls } from '../essen/meals';
import { followMails, followNames, kickAccess, mailMoves, newMails, revokeAccessStmts } from '../konten/accounts';
import { note } from '../protokoll/protokoll';
import { type RegSettings, loadRegSettings, mealRule } from './registration';
import { taxHold } from '../../euer';
import { type PersonIn, type PersonRow, type RegRow, type TypeRow, MAX_PERSONS, allHelpers, costOf, fits, helperSums, insertPerson, normalizeRoomGroups, openAmount, priceSeen, refText, toIn, typesOf, usage } from './signup';
import { capacityWarnings, invoiceOf } from './regadmin';
import { daysText } from '../../tage';
import { dateLocale } from '../../land';

/**
 * Admin ändert eine Anmeldung (z. B. nach Absprache: eine Nacht weniger, andere Zimmerart, Begleitperson kommt nicht mit).
 * Anders als beim Ändern durch die Person selbst: keine Frist, zu wenig Platz ist nur ein Hinweis, und was die Con inzwischen
 * nicht mehr anbietet oder abfragt, darf unverändert stehen bleiben. Verschickt wird hier nichts – die Antwort enthält einen
 * fertigen Mailtext mit „vorher → jetzt“, den der Admin prüft, anpasst und dann abschickt (POST …/mail).
 */
const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };
const BUSY = 'Die Daten wurden gerade geändert. Bitte versuche es erneut.';
export const BOOKING_ADMIN_MSG = 'Anmeldungen bearbeiten nur Admins.';
const blank: PersonIn = { firstName: '', lastName: '', nickname: '', email: null, stay: 'night', days: [], lodgingTypeId: null, meals: false, diet: 'normal', allergies: '', roommateWish: '', roomGroup: 0,
  minor: false, guardian: '', gender: '', smoker: '', tariffId: '', mealAnswers: {}, cookOffers: {}, helper: false };
const sameDays = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();
/** Ändert sich etwas, das Plätze oder Preis betrifft? (Helfer oder nicht ändert nur den Preis.) */
const sameBooking = (a: PersonIn, b: PersonIn) => a.stay === b.stay && sameDays(a.days, b.days) && a.lodgingTypeId === b.lodgingTypeId && a.meals === b.meals;

function personOf(raw: Record<string, unknown>, i: number, old: PersonIn | undefined, s: RegSettings, con: ConRow, types: Map<string, TypeRow>): PersonIn {
  const p: PersonIn = { ...(old || blank) }, who = ' (Person ' + (i + 1) + ')', has = (k: string) => raw[k] !== undefined;
  // Unveränderte Angaben nicht neu prüfen: Ältere Anmeldungen dürfen z. B. einen Nickname über 8 Zeichen haben
  const changed = (k: 'firstName' | 'lastName' | 'nickname' | 'email') => has(k) && (!old || String(raw[k] ?? '').trim() !== (old[k] || ''));
  if (changed('firstName') || !old) p.firstName = line(raw.firstName, 40, 'den Vornamen' + who);
  if (changed('lastName') || !old) p.lastName = line(raw.lastName, 40, 'den Nachnamen' + who);
  if (changed('nickname')) p.nickname = line(raw.nickname, 8, 'den Nickname' + who, false);
  if (changed('email')) {
    const mail = String(raw.email ?? '').trim();
    if (mail && (!EMAIL.test(mail) || mail.length > 254)) fail(400, 'Bitte eine gültige E-Mail-Adresse eingeben' + who + '.');
    p.email = mail || null;
  }
  if (has('stay')) {
    const stay = String(raw.stay);
    if (stay !== 'day' && stay !== 'night') return fail(400, 'Bitte Tagesgast oder Übernachtung wählen' + who + '.');
    p.stay = stay;
  }
  const moved = !old || old.stay !== p.stay;
  if (moved && p.stay === 'day' && !s.dayGuests) fail(400, 'Tagesgäste sind bei dieser Con nicht vorgesehen.');
  if (moved && p.stay === 'night' && !s.overnight) fail(400, 'Übernachtung wird bei dieser Con nicht angeboten.');
  const all = range(con).days.map(d => d.date), allowed = new Set([...(p.stay === 'night' ? all.slice(0, -1) : all), ...(old && !moved ? old.days : [])]);
  if (has('days') || moved) p.days = [...new Set((Array.isArray(raw.days) ? raw.days : []).map(String))].filter(d => allowed.has(d)).sort();
  if (!p.days.length) fail(400, (p.stay === 'night' ? 'Bitte mindestens eine Nacht wählen' : 'Bitte mindestens einen Tag wählen') + who + '. Kommt die Person gar nicht, stornieren oder entfernen.');
  if (p.stay === 'day') { p.lodgingTypeId = null; p.gender = ''; p.smoker = ''; p.roomGroup = 0; }
  else if (s.roomChoice !== false && (has('lodgingTypeId') || moved)) {
    const id = raw.lodgingTypeId ? String(raw.lodgingTypeId) : null;
    // unverändert darf auch eine fehlende oder inzwischen gelöschte Zimmerart bleiben
    if (moved || id !== old!.lodgingTypeId) { const t = id ? types.get(id) : undefined; if (!t || !t.rooms) fail(400, 'Bitte eine Zimmerart wählen' + who + '.'); }
    p.lodgingTypeId = id;
  }
  const rule = mealRule(s, p.stay);
  if (rule === 'optional') { if (has('meals') || moved) p.meals = raw.meals === true; }
  else if (moved || !sameDays(old!.days, p.days)) p.meals = rule === 'required';
  if (has('diet')) {
    const diet = String(raw.diet);
    if (diet === 'normal' || diet === old?.diet || (diet === 'veg' && s.meals.veg) || (diet === 'vegan' && s.meals.vegan)) p.diet = diet as PersonIn['diet'];
  }
  if (has('helper')) p.helper = raw.helper === true;
  if (old && !sameBooking(old, p)) p.kept = undefined; // andere Nächte, Zimmerart oder Verpflegung: mit den jetzigen Preisen
  return p;
}

/* ---------- Beschreibung „vorher → jetzt“ ---------- */
const dayText = (d: string, L: Lang) => new Date(d + 'T12:00:00Z').toLocaleDateString(dateLocale(L), { weekday: 'short', day: 'numeric', month: L === 'en' ? 'short' : 'numeric', timeZone: 'UTC' });
/** „Do., 21.1. – So., 24.1. (3 Nächte)“; mit Lücke „Nächte ab Do., 21.1. und Sa., 23.1.“ */
export function stayText(p: Pick<PersonIn, 'stay' | 'days'>, L: Lang, selfStay = false): string {
  const days = [...p.days].sort(), list = days.map(d => dayText(d, L));
  const and = list.length > 1 ? list.slice(0, -1).join(', ') + tf(' und ', L) + list[list.length - 1] : list[0] || '';
  if (p.stay === 'day') return days.length > 2 ? tf(selfStay ? 'Teilnahme' : 'Tagesgast', L) + ' ' + daysText(days, d => dayText(d, L)) : tf(selfStay ? 'Teilnahme am {*}' : 'Tagesgast am {*}', L, and);
  const run = days.every((d, i) => !i || datePlus(days[i - 1], 1) === d);
  return run ? dayText(days[0], L) + ' – ' + dayText(datePlus(days[days.length - 1], 1), L) + ' (' + tf(days.length === 1 ? '{*} Nacht' : '{*} Nächte', L, days.length) + ')' : tf('Nächte ab {*}', L, and);
}
const DIET: Record<string, string> = { normal: '', veg: 'vegetarisch', vegan: 'vegan' };
const mealText = (p: PersonIn, L: Lang) => p.meals ? tf('mit Essen', L) + (DIET[p.diet] ? ' (' + tf(DIET[p.diet], L) + ')' : '') : tf('ohne Essen', L);
const nameOf = (p: PersonIn) => p.firstName + ' ' + p.lastName + (p.nickname ? ' (' + p.nickname + ')' : '');
type Ctx = { types: Map<string, TypeRow>; mealsOn: boolean; pay: boolean; selfStay: boolean };
const typeText = (c: Ctx, id: string | null, L: Lang) => (id && c.types.get(id)?.name) || tf('ohne Zimmerart', L);
export const bookingText = (p: PersonIn, c: Ctx, L: Lang) => [p.stay === 'night' && p.lodgingTypeId ? typeText(c, p.lodgingTypeId, L) : '', stayText(p, L, c.selfStay), c.mealsOn ? mealText(p, L) : '', p.helper ? tf(c.pay ? 'als Helfer kostenlos' : 'als Helfer', L) : ''].filter(Boolean).join(', ');
export function changesOf(old: PersonIn[], next: PersonIn[], mail: [string, string], c: Ctx, L: Lang): string[] {
  const out: string[] = [], byId = new Map(old.map(p => [p.id, p])), kept = new Set(next.map(p => p.id));
  if (mail[0] !== mail[1]) out.push(tf('E-Mail der Anmeldung: {*} → {*}', L, mail[0], mail[1]));
  for (const p of next) {
    const o = p.id ? byId.get(p.id) : undefined, n = nameOf(p);
    if (!o) { out.push(tf('{*} ist neu dabei: {*}', L, n, bookingText(p, c, L))); continue; }
    if (nameOf(o) !== n) out.push(tf('Name: {*} → {*}', L, nameOf(o), n));
    if ((o.email || '') !== (p.email || '')) out.push(tf('{*} · E-Mail: {*} → {*}', L, n, o.email || '–', p.email || '–'));
    if (o.stay !== p.stay || !sameDays(o.days, p.days)) out.push(tf('{*} · Aufenthalt: {*} → {*}', L, n, stayText(o, L, c.selfStay), stayText(p, L, c.selfStay)));
    if (p.stay === 'night' && o.lodgingTypeId !== p.lodgingTypeId) out.push(o.stay === 'night' ? tf('{*} · Zimmerart: {*} → {*}', L, n, typeText(c, o.lodgingTypeId, L), typeText(c, p.lodgingTypeId, L)) : tf('{*} · Zimmerart: {*}', L, n, typeText(c, p.lodgingTypeId, L)));
    if (o.meals !== p.meals || (p.meals && o.diet !== p.diet)) out.push(tf('{*} · Essen: {*} → {*}', L, n, mealText(o, L), mealText(p, L)));
    if (!o.helper !== !p.helper) out.push(tf(p.helper ? (c.pay ? '{*} ist jetzt als Helfer kostenlos dabei' : '{*} ist jetzt als Helfer dabei') : (c.pay ? '{*} zahlt wieder normal (nicht mehr Helfer)' : '{*} ist nicht mehr Helfer'), L, n));
  }
  for (const o of old) if (!kept.has(o.id)) out.push(tf('{*} ist nicht mehr dabei', L, nameOf(o)));
  return out;
}

/** „Zimmeraufteilung: Zimmer A: Tina, Max · Egal: Lea“ bzw. „Zimmeraufteilung: egal“ */
function splitLine(persons: PersonIn[], L: Lang): string {
  const night = persons.filter(p => p.stay === 'night'), used = [...new Set(night.map(p => p.roomGroup || 0))].sort((a, b) => (a || 9) - (b || 9));
  if (!used.some(Boolean)) return tf('Zimmeraufteilung: egal', L);
  return tf('Zimmeraufteilung: {*}', L, used.map(g => (g ? tf('Zimmer', L) + ' ' + String.fromCharCode(64 + g) : tf('Egal', L)) + ': ' + night.filter(p => (p.roomGroup || 0) === g).map(p => p.firstName).join(', ')).join(' · '));
}
/** Was Teilnehmende selbst geändert haben. other: Bezeichnungen, die für die ganze Anmeldung gelten (Bemerkung, Rechnungsadresse …). Persönliches (Allergien, Geschlecht, Rauchen, Wünsche) nur dem Namen nach, nie mit Inhalt – die Mail kann auch andere erreichen. */
export function ownChanges(old: PersonIn[], next: PersonIn[], mail: [string, string], other: string[], c: Ctx, L: Lang): string[] {
  const out = changesOf(old, next, mail, c, L), was = new Map(old.map(p => [p.id, p])), key = (p: PersonIn[]) => JSON.stringify(p.filter(x => x.stay === 'night' && was.has(x.id)).map(x => [x.id, x.roomGroup || 0]).sort());
  const answers = (p: PersonIn) => JSON.stringify(Object.entries(p.mealAnswers || {}).sort());
  if (key(old) !== key(next)) out.push(splitLine(next, L));
  for (const p of next) {
    const o = p.id ? was.get(p.id) : undefined; if (!o) continue;
    const parts = [(o.allergies || '') !== (p.allergies || '') && 'Allergien', (o.roommateWish || '') !== (p.roommateWish || '') && 'Zimmerwunsch', o.gender !== p.gender && 'Geschlecht', o.smoker !== p.smoker && 'Rauchen',
      (o.tariffId || '') !== (p.tariffId || '') && 'Tarif', answers(o) !== answers(p) && 'Antworten zu Mahlzeiten', (!o.minor !== !p.minor || (o.guardian || '') !== (p.guardian || '')) && 'Unter 18', (o.usernameWish || '') !== (p.usernameWish || '') && 'Benutzername'].filter((x): x is string => !!x);
    if (parts.length) out.push(tf('{*} · geändert: {*}', L, nameOf(p), parts.map(x => tf(x, L)).join(', ')));
  }
  return [...out, ...other.map(x => tf(x, L))];
}

/** Vorbereiteter Text an die Person: was sich geändert hat, wie die Anmeldung jetzt aussieht und was zu zahlen ist. */
function mailText(reg: RegRow, help: { was: boolean; now: boolean }, before: number, after: number, changes: string[], persons: PersonIn[], c: Ctx, s: RegSettings, booking: boolean, L: Lang) {
  const T = (x: string, ...a: (string | number)[]) => tf(x, L, ...a), pay = s.payment !== false, paid = reg.paid_ms ? reg.paid_amount ?? before : 0;
  const free = help.was && help.now; // alle Personen Helfer, vorher wie jetzt: kein Wort über Geld
  const money = !pay || free ? '' : before !== after ? T('Neuer Betrag: {*} (bisher {*})', euroL(after, L), euroL(before, L)) : '';
  // Zahlungsaufforderung nur mit Zusage – sonst nur der neue Betrag, noch nichts überweisen
  const todo = reg.status !== 'confirmed' ? (reg.status === 'pending' ? T('Das ist noch keine Zusage: Wir melden uns, sobald wir über deine Anmeldung entschieden haben.') : T('Du stehst weiter auf der Warteliste. Wir melden uns, sobald ein Platz frei wird.'))
      + (pay && after > 0 ? ' ' + T('Bitte überweise vorher noch nichts.') : '')
    : !pay ? '' : paid > after && !free ? T('Du hast schon {*} gezahlt, das sind {*} zu viel. Wegen der Erstattung melden wir uns bei dir.', euroL(paid, L), euroL(paid - after, L))
    : help.now ? (free ? '' : T('Als Helfer bist du kostenlos dabei') + T(' (du musst nichts überweisen).'))
    : booking && after > 0 && (after !== before || !reg.paid_ms) ? '{Zahlung}' : '';
  return { subject: T('{Con}: Deine Anmeldung {Nummer} wurde geändert'),
    body: [T('Hallo {Vorname},'), T('wir haben deine Anmeldung {Nummer} wie besprochen geändert.'),
      T('Das ist neu:') + '\n' + changes.map(x => '• ' + x).join('\n'),
      T('So sieht deine Anmeldung jetzt aus:') + '\n' + persons.map(p => '• ' + nameOf(p) + ': ' + bookingText(p, c, L)).join('\n'),
      money, todo, T('Stimmt etwas nicht? Dann antworte uns bitte bald.'), T('Viele Grüße\nDie Orga')].filter(Boolean).join('\n\n') };
}

async function change(req: Request, env: Env, con: ConRow, id: string, save: boolean) {
  const who = await requireOrga(req, env, con);
  if (!who.admin) fail(403, BOOKING_ADMIN_MSG);
  const b = await readBody(req), lang = await langOf(req, env), L = await defaultLang(env);
  const raw = (Array.isArray(b.persons) ? b.persons : []) as Record<string, unknown>[];
  if (!raw.length) fail(400, 'Mindestens eine Person bleibt in der Anmeldung. Kommt niemand mehr, bitte stornieren.');
  if (raw.length > MAX_PERSONS) fail(400, 'Höchstens ' + MAX_PERSONS + ' Personen pro Anmeldung. Für mehr bitte eine zweite Anmeldung.');
  const done = await guarded(env, con.id, BUSY, async guard => {
    const reg = await env.DB.prepare("SELECT * FROM registrations WHERE id = ? AND con_id = ? AND status != 'purged'").bind(id, con.id).first<RegRow & { updated_ms: number }>();
    if (!reg) return fail(404, 'Diese Anmeldung gibt es nicht mehr.');
    if (reg.status === 'cancelled') fail(409, 'Diese Anmeldung ist storniert. Zum Bearbeiten erst wieder auf die Warteliste setzen.');
    if (b.updatedMs !== undefined && Number(b.updatedMs) !== Number(reg.updated_ms)) fail(409, 'Diese Anmeldung wurde inzwischen geändert. Bitte die Liste neu laden und noch einmal bearbeiten.', { stale: true });
    const s = await loadRegSettings(env, con), types = new Map((await typesOf(env, con)).map(t => [t.id, t]));
    const rows = (await env.DB.prepare('SELECT * FROM registrants WHERE registration_id = ? ORDER BY sort').bind(reg.id).all<PersonRow>()).results;
    const byId = new Map(rows.map(r => [r.id, r])), old = rows.map(toIn), oldIn = new Map(old.map(p => [p.id, p]));
    for (const p of raw) if (p?.id && !byId.has(String(p.id))) fail(409, 'Diese Anmeldung wurde inzwischen geändert. Bitte die Liste neu laden und noch einmal bearbeiten.', { stale: true });
    const ids = raw.map(p => p?.id ? String(p.id) : crypto.randomUUID());
    if (new Set(ids).size !== ids.length) fail(400, 'Eine Person steht doppelt in der Anmeldung.');
    const next = raw.map((p, i) => ({ ...personOf(p || {}, i, p?.id ? oldIn.get(String(p.id)) : undefined, s, con, types), id: ids[i] }));
    normalizeRoomGroups(next); // z. B. nur noch eine Übernachtung: keine Zimmeraufteilung mehr
    const oldWay = old[0]?.payWay || '', way = b.payWay === undefined ? oldWay : wayIn(b.payWay, s, oldWay), wayNew = way !== oldWay;
    next.forEach(p => { p.payWay = way; });
    const email = b.email === undefined ? reg.email : String(b.email ?? '').trim().toLowerCase();
    if (!EMAIL.test(email) || email.length > 254) fail(400, 'Bitte eine gültige E-Mail-Adresse eingeben.');
    if (email !== reg.email && await env.DB.prepare("SELECT 1 FROM registrations WHERE con_id = ? AND email = ? AND status NOT IN ('cancelled', 'purged') AND id != ?").bind(con.id, email, reg.id).first())
      fail(409, 'Mit dieser E-Mail-Adresse gibt es schon eine andere Anmeldung.');

    const gone = rows.filter(r => !ids.includes(r.id)), added = next.some(p => !byId.has(p.id!));
    const places = added || gone.length > 0 || next.some(p => !sameBooking(oldIn.get(p.id)!, p));
    const booking = places || wayNew || next.some(p => !oldIn.get(p.id)!.helper !== !p.helper), help = { was: !!reg.helper, now: allHelpers(next) };
    // Betrag nur neu rechnen, wenn sich Nächte, Tage, Zimmerart, Essen oder Personen ändern (sonst bliebe ein Tippfehler im Namen nicht folgenlos)
    const sums = places || wayNew ? costOf(s, types, next) : booking ? helperSums(reg, s, types, next) : { total: reg.amount, waived: reg.waived || 0 }, calc = sums.total;
    // Von Hand festgelegt bleibt festgelegt – außer es zahlt niemand (mehr)
    const fixed = help.now || help.was ? null : reg.amount_override;
    const payOn = s.payment !== false, before = payOn ? reg.amount_override ?? reg.amount : 0, after = payOn ? fixed ?? calc : 0;
    if (save) priceSeen(req, b.priceSeen, after); // seit der Vorschau geänderte Preise: erst neu ansehen
    const ctx: Ctx = { types, selfStay: !s.overnight, pay: payOn, mealsOn: s.meals.offered || old.some(p => p.meals) };
    const changes = (l: Lang) => [...changesOf(old, next, [reg.email, email], ctx, l), ...(wayNew ? [oldWay ? tf('Zahlungsart: {*} → {*}', l, wayName(oldWay, l), wayName(way, l)) : tf('Zahlungsart: {*}', l, wayName(way, l))] : [])];
    if (save && !changes('de').length) fail(400, 'Es wurde nichts geändert.');

    const warnings: string[] = [], W = (x: string, ...a: (string | number)[]) => warnings.push(tf(x, lang, ...a));
    if (booking && payOn && fixed !== null) W('Der Betrag ist von Hand festgelegt und bleibt {*}.', euroL(fixed, lang));
    // Dieselbe Buchung wie bisher, mit den jetzigen Preisen gerechnet: Weicht sie ab, haben sich die Preise geändert
    const oldCost = places || wayNew ? costOf(s, types, old) : null, drift = 'drift' in sums ? sums.drift : !!oldCost && oldCost.total + oldCost.waived !== reg.amount + (reg.waived || 0);
    if (payOn && fixed === null && drift) W('Die Preise haben sich seit der Anmeldung geändert. Gerechnet wurde mit den jetzigen.');
    for (const p of next) if (booking && p.tariffId && !(s.tariffs || []).some(t => t.id === p.tariffId)) W('Den Tarif von {*} gibt es nicht mehr. Gerechnet wird mit dem Normalpreis.', nameOf(p));
    // Fürs Zimmer nötig: Teilnehmende müssen es angeben, beim Bearbeiten fällt es sonst niemandem auf
    if (s.askGender !== false) for (const p of next) if (p.stay === 'night' && !p.gender && oldIn.get(p.id)?.stay !== 'night') W('Bei {*} fehlt noch das Geschlecht für die Zimmerverteilung. Bitte trag es in der Anmeldung nach.', nameOf(p));
    // Schon gemeldete Zeiträume verschieben sich durch eine geänderte Buchung nicht
    const hold = booking ? await taxHold(env, con, { reg: { id: reg.id, amount: calc, amount_override: fixed, waived: sums.waived, agreed: places || wayNew ? null : reg.agreed ?? null, persons: next } }) : [];
    if (hold.length) W('Zahlungen aus früheren Monaten behalten in der Auswertung ihre bisherige Steuer. Die nächste Rechnung rechnet die ganze Anmeldung mit der neuen Buchung ab.');
    const inv = before !== after ? await invoiceOf(env, con, reg.id) : undefined;
    if (inv) W('Es gibt schon die Rechnung {*} mit dem alten Betrag. Bitte stornieren und neu ausstellen.', inv);
    // Antworten auf Essensfragen und Koch-/Bestelleinträge an Tagen, an denen die Person nicht mehr da ist, fallen weg
    const slots = (await signupPolls(env, con, false)).flatMap(q => q.slots);
    for (const p of next) { const here = presentDays(p); p.mealAnswers = Object.fromEntries(Object.entries(p.mealAnswers).filter(([k]) => { const sl = slots.find(x => x.id === k); return !sl || here.has(sl.day); })); }
    const roomLost = next.filter(p => { const o = byId.get(p.id!); return !!o?.lodging_id && !(p.stay === 'night' && o.lodging_type_id === p.lodgingTypeId); });
    for (const p of roomLost) W('{*} verliert das zugewiesene Zimmer. Bitte weise im Zimmerplan neu zu.', nameOf(p));
    if (!save && places && reg.status === 'confirmed' && !fits(s, types, await usage(env, con, reg.id), next)) W('Laut Belegung reichen die Plätze dafür nicht. Du kannst trotzdem speichern.');

    // Zugang und neue Anmelde-Links gehen mit an die neue Adresse
    const mails = newMails(old, next, reg.email, email);
    if (!save && modulesOf(con).konten && await mailCfg(env)) for (const m of await mailMoves(env, reg.id, reg.email, mails, true)) {
      const n = m.first + ' ' + m.last;
      if (!m.ok) W('{*} hat das Konto schon aus einer anderen Anmeldung. Neue Anmelde-Links gehen weiter an {*}.', n, m.was);
      else if (m.pw) W('Neue Anmelde-Links für {*} gehen künftig an {*}.', n, m.mail);
      else if (reg.status === 'confirmed') W('{*} bekommt den Zugang zur Pinnwand nach dem Speichern per Mail an {*}.', n, m.mail);
    }

    const mail = mailText(reg, help, before, after, changes(L), next, ctx, s, booking, L);
    const out = { changes: changes(lang), booking, before, after, fixed: fixed !== null, warnings, mail, status: reg.status, email };
    if (!save) return { ...out, reg, added, places, mails, was: rows, names: next.map(p => ({ id: p.id!, first: p.firstName, last: p.lastName })) };
    const now = Math.max(Date.now(), Number(reg.updated_ms) + 1), boards = gone.map(r => r.person_id).filter(Boolean) as string[];
    await env.DB.batch([
      ...guard,
      // Entfernte Begleitpersonen: ihr Pinnwand-Zugang zu dieser Con endet (Konto bleibt)
      ...(boards.length ? revokeAccessStmts(env, reg.id, boards) : []),
      env.DB.prepare('DELETE FROM registrants WHERE registration_id = ?').bind(reg.id),
      ...next.map((p, i) => { const o = byId.get(p.id!); return insertPerson(env, con, reg.id, i, p, { id: p.id, lodging_id: o && !roomLost.includes(p) ? o.lodging_id : null, person_id: o?.person_id ?? null, checked_in_ms: o?.checked_in_ms ?? null, account_id: o?.account_id ?? null, was: o }); }),
      env.DB.prepare('UPDATE registrations SET email = ?1, amount = ?2, updated_ms = ?3, access_sent_ms = CASE WHEN ?4 = 1 AND access_sent_ms > 1 THEN NULL ELSE access_sent_ms END, waived = ?6, helper = ?7, amount_override = ?8, agreed = CASE WHEN ?9 = 1 THEN NULL ELSE agreed END WHERE id = ?5')
        .bind(email, calc, now, added ? 1 : 0, reg.id, sums.waived, help.now ? 1 : 0, fixed, places || wayNew ? 1 : 0),
      ...hold,
      ...gone.map(r => env.DB.prepare('DELETE FROM cook_entries WHERE con_id = ? AND who = ?').bind(con.id, 'r:' + r.id)),
      ...next.filter(p => byId.has(p.id!)).flatMap(p => [
        env.DB.prepare('DELETE FROM cook_entries WHERE con_id = ? AND who = ? AND day NOT IN (SELECT value FROM json_each(?))').bind(con.id, 'r:' + p.id, JSON.stringify([...presentDays(p)])),
        env.DB.prepare('UPDATE cook_entries SET name = ? WHERE con_id = ? AND who = ?').bind(boardNameOf(p.firstName, p.lastName), con.id, 'r:' + p.id)]),
      bump(env, con.id),
    ]);
    for (const x of changes('de')) note(env, x);
    if (before !== after) note(env, 'Betrag: ' + euroL(before) + ' → ' + euroL(after));
    return { ...out, reg, added, places, mails, was: rows, names: next.map(p => ({ id: p.id!, first: p.firstName, last: p.lastName })) };
  });
  const { reg, added, places, mails, was, names, ...out } = done;
  if (!save) return json(out);
  if (reg.status === 'confirmed' && places) out.warnings.push(...await capacityWarnings(env, con, [reg.id]));
  await reauthLive(env, [con.id]);
  await followNames(env, con, was, names); // berichtigter Name: Pinnwand und Konto ziehen mit
  const moved = await followMails(env, con.id, reg.id, reg.email, mails, true);
  if ((added || out.booking || moved) && reg.status === 'confirmed') kickAccess(env, new URL(req.url).origin); // Zugang der neuen Person gleich schicken
  const fresh = (await env.DB.prepare('SELECT paid_ms, paid_amount, amount, amount_override FROM registrations WHERE id = ?').bind(id).first<Parameters<typeof openAmount>[0]>())!;
  return json({ ok: true, ...out, open: openAmount(fresh), mailReady: !!(await mailCfg(env)) });
}
/** Nur ausrechnen: Änderungen, neuer Betrag, Hinweise. Speichert nichts. */
export const bookingPreview = (req: Request, env: Env, con: ConRow, id: string) => change(req, env, con, id, false);
export const bookingSave = (req: Request, env: Env, con: ConRow, id: string) => change(req, env, con, id, true);
