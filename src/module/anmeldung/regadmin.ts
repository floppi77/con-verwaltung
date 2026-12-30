import { onlyWay, wayChoice, wayName } from '../../zahlwege';
import { trashStmt } from '../../papierkorb';
// @ts-ignore – reines JavaScript-Modul der Oberfläche; „keine“ zählt überall gleich nicht als Allergie
import { hideNames, noAllergy } from '../../../public/allergiegruppen.js';
import { currency } from '../../currency';
import { billingOf, cleanBilling, fireAuto } from '../rechnung/billing';
import { staleInvoices, yearSums } from '../rechnung/rechnung';
import { plain } from '../../richtext';
import { keepPaymentsStmt } from '../../zahlungen';
import { guarded } from '../../folge';
import type { Env } from '../../env';
import { presentDays, signupPolls } from '../essen/meals';
import { type Answer, type Verdict, boardAnswers, stampAnswers, verdicts } from '../essen/antworten';
import { KITCHEN_MEALS, type KMeal, countMode, mealsOfStay } from '../essen/zaehlung';
import { accountsOfCon, failedAccess, kickAccess, revokeAccessStmts } from '../konten/accounts';
import { deleteCookStmt } from '../selbstversorger/cooking';
import { mailCfg as mailReady } from '../../mail';
import { ApiError, json, needSeen, readBody } from '../../http';
import { type ConRow, bump, range, requireDecider, requireOrga, settingsOf, DECIDE_ADMIN_MSG, PRICE_ADMIN_MSG, reauthLive } from '../../con';
import { line, multiline, nameKey } from '../../rules';
import { randomToken, sha256Hex } from '../../crypto';
import { mailBudget, mailCfg, sendWithImage } from '../../mail';
import { mealPlanOf } from '../essen/plan';
import { PAY_IMAGE_NOTE, payImage } from '../../girocode';
import { datePlus, whenText } from '../../tz';
import { type RegSettings, cents, centsSum, euro, loadRegSettings, mealRule, tariffEffect } from './registration';
import { cancelText, euroL, namesRef, payRef, withTexts } from '../../textvars';
import { type PersonRow, cancelFreeNow, cancelPolicy, contractText, costOf, helperSums, allHelpers, openAmount, refundOf, toIn, typesOf, refText } from './signup';
import { modulesOf, paidOk } from '../../modulkatalog';
import { type Lang, defaultLang, keep, langOf, t, tf } from '../../i18n/i18n';
import { note } from '../protokoll/protokoll';
import { paidSoFar, receivedMs } from './zahlung';
import { type EventRow, firstDay, paymentParts } from '../../geldfluss';
import { zonedParts } from '../../tz';
import { rememberSplit, taxHold, taxIfBack, taxOfPart, taxSplitOf } from '../../euer';
import { dateLocale } from '../../land';

/**
 * Anmeldungen verwalten (nur Orga) – Liste mit Summen, Status (Nachrücken wählt die Orga, Ghosten),
 * bezahlt, Betrag festsetzen, Orga-Bemerkung, Zimmer zuweisen, Check-in, löschen, CSV.
 */
const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };
const BUSY = 'Die Daten wurden gerade geändert. Bitte versuche es erneut.';
const STATUS = ['pending', 'confirmed', 'waitlist', 'ghost', 'cancelled'] as const;

interface Reg { agreed?: string | null; id: string; ref_no: number; email: string; status: string; note: string; orga_note: string; billing?: string; amount: number; amount_override: number | null;
  paid_ms: number | null; paid_amount: number | null; invite_ok: number; created_ms: number; updated_ms: number; status_ms: number; access_sent_ms?: number | null; helper?: number; waived?: number; invite_id?: string | null; refund_ms?: number | null; refund_amount?: number | null; cancel_free?: number | null; wait_sort?: number | null }
interface Per { id: string; registration_id: string; sort: number; first_name: string; last_name: string; nickname: string; email: string | null; stay: string; days: string;
  lodging_type_id: string | null; lodging_id: string | null; meals: number; diet: string; allergies: string; roommate_wish: string; room_group: number; checked_in_ms: number | null; person_id: string | null; minor: number; guardian: string; gender: string; smoker: string; meal_answers: string; tariff_id: string; pay_way: string; helper: number }

async function loadAll(env: Env, con: ConRow) {
  const [regs, pers, types, rooms, board] = await Promise.all([
    env.DB.prepare("SELECT * FROM registrations WHERE con_id = ? AND status != 'purged' ORDER BY created_ms").bind(con.id).all<Reg>(),
    env.DB.prepare("SELECT p.* FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.con_id = ? AND g.status != 'purged' ORDER BY p.registration_id, p.sort").bind(con.id).all<Per>(),
    env.DB.prepare('SELECT id, name, short, beds, sort FROM lodging_types WHERE con_id = ? ORDER BY sort, name').bind(con.id).all<{ id: string; name: string; short: string; beds: number; sort: number }>(),
    env.DB.prepare('SELECT l.id, l.type_id, l.label, l.sort, MIN(t.beds, COALESCE(l.beds, t.max_beds, t.beds)) AS beds, COALESCE(l.beds, t.max_beds, t.beds) AS max_beds FROM lodgings l JOIN lodging_types t ON t.id = l.type_id WHERE l.con_id = ? ORDER BY l.sort').bind(con.id).all<{ id: string; type_id: string; label: string; sort: number; beds: number; max_beds: number }>(),
    env.DB.prepare('SELECT id, name, nickname FROM people WHERE con_id = ?').bind(con.id).all<{ id: string; name: string; nickname: string }>(),
  ]);
  return { regs: regs.results, pers: pers.results, types: types.results, rooms: rooms.results, board: board.results };
}
const refOf = (prefix: string, n: number) => (prefix ? prefix + '-' : '') + String(n).padStart(4, '0');

/** Orga: alle Anmeldungen mit Personen, Zimmern und Summen. */
export async function regList(req: Request, env: Env, con: ConRow) {
  const who = await requireOrga(req, env, con);
  const [s, d, accts, missed, events] = await Promise.all([loadRegSettings(env, con), loadAll(env, con), accountsOfCon(env, con.id), failedAccess(env, con.id),
    env.DB.prepare('SELECT registration_id, paid, paid_ms, recorded_ms, details FROM payment_events WHERE con_id = ? ORDER BY seq').bind(con.id).all<EventRow>()]);
  const history = new Map<string, EventRow[]>();
  for (const e of events.results) {
    if (!history.has(e.registration_id)) history.set(e.registration_id, []);
    history.get(e.registration_id)!.push(e);
  }
  const statusOf = new Map(d.regs.map(r => [r.id, r.status]));
  const typeName = new Map(d.types.map(t => [t.id, t.name])), roomLabel = new Map(d.rooms.map(r => [r.id, r.label]));
  const tariffName = new Map((s.tariffs || []).map(t => [t.id, t.label + ' (' + tariffEffect(t) + ')']));
  const boardName = new Map(d.board.map(b => [b.id, b.name + (b.nickname ? ' (' + b.nickname + ')' : '')]));
  const byReg = new Map<string, Per[]>();
  for (const p of d.pers) { if (!byReg.has(p.registration_id)) byReg.set(p.registration_id, []); byReg.get(p.registration_id)!.push(p); }
  // Abgeschlossene Rückzahlungen, deren Anmeldung es noch gibt (zu viel Gezahltes, frühere Stornierung): was zusammen gebucht wurde, ist eine
  const returned = new Map<string, { at: number; amount: number; ms: number }[]>();
  for (const x of (await env.DB.prepare('SELECT registration_id AS id, created_ms AS at, SUM(amount) AS amount, MAX(refund_ms) AS ms FROM payment_records WHERE con_id = ? AND registration_id IS NOT NULL AND refund_ms IS NOT NULL AND refund_amount = amount GROUP BY registration_id, created_ms ORDER BY created_ms')
    .bind(con.id).all<{ id: string; at: number; amount: number; ms: number }>()).results) returned.set(x.id, [...(returned.get(x.id) || []), { at: x.at, amount: x.amount, ms: x.ms }]);
  const unpriced = who.admin ? await unpricedOf(env, con, s, d.regs, id => byReg.get(id) || []) : new Map<string, { total: number }>();
  const person = (p: Per) => ({
    id: p.id, firstName: p.first_name, lastName: p.last_name, nickname: p.nickname, email: p.email, stay: p.stay, days: JSON.parse(p.days || '[]'),
    lodgingTypeId: p.lodging_type_id, typeName: p.lodging_type_id ? typeName.get(p.lodging_type_id) || '' : '', lodgingId: p.lodging_id, roomLabel: p.lodging_id ? roomLabel.get(p.lodging_id) || '' : '',
    meals: !!p.meals, diet: p.diet, allergies: p.allergies, roommateWish: p.roommate_wish, roomGroup: p.room_group || 0, checkedInMs: p.checked_in_ms, minor: !!p.minor, guardian: p.guardian || '',
    gender: p.gender || '', smoker: p.smoker || '', mealAnswers: JSON.parse(p.meal_answers || '{}'),
    // Tarif: id und Name (gelöschter Tarif: „(gelöscht)“ – der Betrag bleibt, wie er war)
    helper: !!p.helper, // zahlt nichts; r.helper = alle Personen der Anmeldung
    tariffId: p.tariff_id || '', tariffLabel: p.tariff_id ? tariffName.get(p.tariff_id) || '(gelöschter Tarif)' : '',
    board: p.person_id ? boardName.get(p.person_id) || null : null, boardId: p.person_id,
    account: accts.get(p.id) || null,
  });
  const invoicing = !!who.admin && !!modulesOf(con).rechnung; // Rechnungsadressen sehen und ändern nur Admins
  const registrations = d.regs.map(r => ({
    ...(invoicing ? { billing: billingOf(r.billing) } : {}),
    id: r.id, ref: refOf(s.refPrefix, r.ref_no), refNo: r.ref_no, email: r.email, status: r.status, statusMs: r.status_ms, createdMs: r.created_ms, updatedMs: r.updated_ms,
    waitKey: r.wait_sort ?? r.created_ms, // Platz auf der Warteliste: nach Anmeldezeitpunkt, außer ein Admin hat umsortiert
    payWay: byReg.get(r.id)?.[0]?.pay_way || '', payWayName: wayName(byReg.get(r.id)?.[0]?.pay_way || '', 'de'), note: r.note, orgaNote: r.orga_note, amount: r.amount_override ?? r.amount, amountCalc: r.amount, amountOverride: r.amount_override,
    paymentParts: r.paid_ms ? paymentParts(paidSoFar(r), r.paid_ms, history.get(r.id) || []) : [],
    paidMs: r.paid_ms, paidAmount: r.paid_amount, moneySeen: moneyState(r), returned: returned.get(r.id) || [],
    // bezahlt und seitdem teurer bzw. billiger geworden
    open: r.paid_ms ? openAmount(r) : 0, over: r.paid_ms && r.paid_amount !== null ? Math.max(0, r.paid_amount - (r.amount_override ?? r.amount)) : 0, inviteOk: !!r.invite_ok, helper: !!r.helper, waived: r.waived || 0, invited: !!r.invite_id, persons: (byReg.get(r.id) || []).map(person),
    accessMs: r.access_sent_ms && r.access_sent_ms > 1 ? r.access_sent_ms : null, accessLegacy: r.access_sent_ms === 1,
    accessMissed: missed.get(r.id) || [], // Adressen, die der Mailanbieter abgelehnt hat
    // storniert und bezahlt: Rückzahlung fällig (vor der Frist), nicht garantiert (danach), offen (keine Regel) oder erledigt
    refund: refundOf(r),
  }));
  // Summen: nur bestätigte Anmeldungen zählen
  const conf = d.pers.filter(p => statusOf.get(p.registration_id) === 'confirmed');
  const r = range(con), days = r.days.map(x => x.date), nights = days.slice(0, -1);
  const perNight = nights.map(n => conf.filter(p => p.stay === 'night' && JSON.parse(p.days).includes(n)).length);
  const perDay = days.map(x => conf.filter(p => p.stay === 'day' && JSON.parse(p.days).includes(x)).length);
  const used = new Map<string, number>();
  for (const p of d.pers) if (p.lodging_id && statusOf.get(p.registration_id) !== 'cancelled') used.set(p.lodging_id, (used.get(p.lodging_id) || 0) + 1);
  const booked = new Map<string, number>();
  for (const p of conf) if (p.stay === 'night' && p.lodging_type_id) booked.set(p.lodging_type_id, (booked.get(p.lodging_type_id) || 0) + 1);
  const confRegs = d.regs.filter(x => x.status === 'confirmed'), due = confRegs.reduce((a, x) => a + (x.amount_override ?? x.amount), 0);
  const paid = confRegs.filter(x => x.paid_ms).reduce((a, x) => a + (x.paid_amount ?? x.amount_override ?? x.amount), 0);
  const persons = (st: string) => d.pers.filter(p => statusOf.get(p.registration_id) === st).length;
  return json({
    payChoice: wayChoice(s), payment: modulesOf(con).zahlung, // „Preise & Zahlung“ aus: Liste ohne Beträge und „bezahlt“
    refPrefix: s.refPrefix, nightPlaces: s.nightPlaces ?? d.rooms.reduce((a, r) => a + r.beds, 0), days, nights, timeZone: con.time_zone, conName: con.name, mailReady: !!(await mailReady(env)),
    accessOpen: d.regs.filter(x => x.access_sent_ms === 1 && x.status === 'confirmed' && paidOk(con, x)).length, // gelöschte haben 2
    invoicing, registrations, unpriced: [...unpriced].map(([id, c]) => ({ id, now: c.total })),
    maxDayGuests: s.maxDayGuests, maxWaitlist: s.maxWaitlist, trash: (await env.DB.prepare('SELECT COUNT(*) AS n FROM trash WHERE con_id = ?').bind(con.id).first<{ n: number }>())!.n, waitSorted: d.regs.some(r => r.status === 'waitlist' && r.wait_sort !== null), roomChoice: s.roomChoice !== false, genderDiverse: s.genderDiverse === true, askGender: s.askGender !== false, askSmoker: s.askSmoker !== false,
    tariffs: (s.tariffs || []).map(t => ({ id: t.id, label: t.label, effect: tariffEffect(t) })),
    mealQuestions: await signupPolls(env, con, false),
    // Was diese Con anbietet – für „Anmeldung bearbeiten“
    booking: { overnight: s.overnight !== false, dayGuests: !!s.dayGuests, nightMeals: mealRule(s, 'night'), dayMeals: mealRule(s, 'day'), veg: !!s.meals.veg, vegan: !!s.meals.vegan },
    lodgingTypes: d.types.map(t => ({ id: t.id, name: t.name, short: t.short, beds: t.beds, booked: booked.get(t.id) || 0,
      rooms: d.rooms.filter(x => x.type_id === t.id).map(x => ({ id: x.id, label: x.label, used: used.get(x.id) || 0, beds: x.beds, maxBeds: x.max_beds })) })),
    summary: {
      persons: { pending: persons('pending'), confirmed: persons('confirmed'), waitlist: persons('waitlist'), ghost: persons('ghost'), cancelled: persons('cancelled') },
      perNight, perDay,
      meals: { total: conf.filter(p => p.meals).length, veg: conf.filter(p => p.meals && p.diet === 'veg').length, vegan: conf.filter(p => p.meals && p.diet === 'vegan').length },
      noRoom: conf.filter(p => p.stay === 'night' && !p.lodging_id).length,
      // Übernachtung nach Geschlecht und Rauchen (für die Zimmer); „unbekannt“ = ältere Anmeldungen ohne Angabe
      genders: { m: conf.filter(p => p.stay === 'night' && p.gender === 'm').length, w: conf.filter(p => p.stay === 'night' && p.gender === 'w').length,
        d: conf.filter(p => p.stay === 'night' && p.gender === 'd').length, unknown: conf.filter(p => p.stay === 'night' && !p.gender).length },
      smokers: conf.filter(p => p.stay === 'night' && p.smoker === 'ja').length,
      checkedIn: conf.filter(p => p.checked_in_ms).length,
      money: { due, paid, open: confRegs.reduce((a, x) => a + openAmount(x), 0), openCount: confRegs.filter(x => openAmount(x) > 0).length },
      helpers: conf.filter(p => p.helper).length,
      allergies: conf.filter(p => p.allergies.trim()).length,
    },
  });
}

async function regRow(env: Env, con: ConRow, id: string) {
  return (await env.DB.prepare("SELECT * FROM registrations WHERE id = ? AND con_id = ? AND status != 'purged'").bind(id, con.id).first<Reg>()) || fail(404, 'Diese Anmeldung gibt es nicht mehr.');
}

/** Mail an die Person, wenn sie nachrückt – mit neuem Link (der alte gilt dann nicht mehr). */
async function promotedMail(env: Env, con: ConRow, reg: Reg, origin: string, previousStatus: string) {
  if (!(await mailCfg(env)) || (await mailBudget(env)) <= 0) return false;
  const who = await env.DB.prepare('SELECT first_name, last_name, pay_way FROM registrants WHERE registration_id = ? ORDER BY sort LIMIT 1').bind(reg.id).first<{ first_name: string; last_name: string; pay_way: string }>(), way = who?.pay_way || '';
  const first = who?.first_name || '', name = who ? who.first_name + ' ' + who.last_name : '';
  const s = await withTexts(env, con, onlyWay(await loadRegSettings(env, con), way), origin, reg.ref_no, name), token = randomToken();
  // eigener Mail-Link: der Link auf dem Gerät der Anmeldung bleibt gültig
  const hash = await sha256Hex(token), before = (await env.DB.prepare('SELECT mail_token_hash AS h FROM registrations WHERE id = ?').bind(reg.id).first<{ h: string | null }>())?.h ?? null;
  await env.DB.prepare('UPDATE registrations SET mail_token_hash = ? WHERE id = ?').bind(hash, reg.id).run();
  const amount = openAmount(reg), ref = refOf(s.refPrefix, reg.ref_no);
  // Von der Orga ausgelöst: Sprache der Instanz; feste Sätze werden beim Versand übersetzt, keep(…) bleibt
  const L = await defaultLang(env), cn = keep(con.name);
  const image = amount > 0 && !reg.helper ? await payImage(s, amount, payRef(s, reg.ref_no, name)) : null;
  const contract = await contractText(env, con, reg.id, origin, L);
  const body = (qr: boolean) => 'Hallo ' + keep(first) + ',\n\n' + (previousStatus === 'pending' ? 'gute Nachricht: Du bist bei „' + cn + '“ dabei' : 'gute Nachricht: Für „' + cn + '“ ist ein Platz frei geworden. Du bist jetzt angemeldet') + ' (' + ref + ').' +
    (reg.helper ? '\n\nAls Helfer bist du kostenlos dabei. Du musst nichts überweisen.' : '') +
    (amount > 0 && !reg.helper ? '\n\nBetrag: ' + keep(euroL(amount, L)) + (namesRef(s.paymentText, payRef(s, reg.ref_no, name)) ? '' : '\nVerwendungszweck: ' + keep(payRef(s, reg.ref_no, name))) + (s.paymentText ? '\n\n' + keep(plain(s.paymentText)) : '') + (qr ? '\n\n' + PAY_IMAGE_NOTE : '') + (cancelText(s, L) ? '\n\n' + keep(cancelText(s, L)) : '') : '') + (contract ? '\n\n' + contract : '') +
    '\n\nDeine Anmeldung ansehen oder ändern:\n' + origin + '/c/' + con.slug + '/anmeldung#t=' + token + '\n\nDiesen Link bitte nicht weitergeben.';
  try { await sendWithImage(env, { kind: 'zusage', con: con.id }, reg.email, 'Du bist dabei · ' + cn, body, L, image); return true; }
  catch (e) {
    console.error('mail', e); // keine Mail: der Link aus der letzten Mail gilt weiter
    await env.DB.prepare('UPDATE registrations SET mail_token_hash = ? WHERE id = ? AND mail_token_hash = ?').bind(before, reg.id, hash).run();
    return false;
  }
}

/** Gültige Rechnung zu dieser Anmeldung (Nummer) – für den Hinweis, dass sie nach einer Änderung nicht mehr stimmt. */
export const invoiceOf = async (env: Env, con: ConRow, regId: string) => !modulesOf(con).rechnung ? undefined
  : (await env.DB.prepare("SELECT number FROM invoices WHERE COALESCE(registration_id, advance_for) = ? AND kind = 'invoice' AND cancelled_by IS NULL ORDER BY seq DESC LIMIT 1").bind(regId).first<{ number: string }>())?.number;

/** Wer in der Anmeldung Helfer ist: Helfer zahlen nichts, alle übrigen normal. Liefert die Anweisungen, den neuen Betrag und Hinweise. */
async function helperChange(env: Env, con: ConRow, reg: Reg, lang: Lang, helps: (p: PersonRow) => boolean) {
  const [s, types, rows] = await Promise.all([loadRegSettings(env, con), typesOf(env, con), env.DB.prepare('SELECT * FROM registrants WHERE registration_id = ? ORDER BY sort').bind(reg.id).all<PersonRow>()]);
  const persons = rows.results.map(r => ({ ...toIn(r), helper: helps(r) })), all = allHelpers(persons);
  const sum = helperSums(reg, s, new Map(types.map(t => [t.id, t])), persons);
  // Ein von Hand festgelegter Betrag bleibt – außer es zahlt niemand (mehr)
  const fixed = all || reg.helper ? null : reg.amount_override, before = reg.amount_override ?? reg.amount, after = fixed ?? sum.total, warnings: string[] = [];
  if (s.payment !== false) {
    if (fixed !== null) warnings.push(tf('Der Betrag ist von Hand festgelegt und bleibt {*}.', lang, euroL(fixed, lang)));
    else if (sum.drift) warnings.push(tf('Die Preise haben sich seit der Anmeldung geändert. Gerechnet wurde mit den jetzigen.', lang));
    const inv = before !== after ? await invoiceOf(env, con, reg.id) : undefined;
    if (inv) warnings.push(tf('Es gibt schon die Rechnung {*} mit dem alten Betrag. Bitte stornieren und neu ausstellen.', lang, inv));
  }
  return { before, after, fixed: fixed !== null, warnings, stmts: [
    ...persons.map(p => env.DB.prepare('UPDATE registrants SET helper = ? WHERE id = ?').bind(p.helper ? 1 : 0, p.id)),
    env.DB.prepare('UPDATE registrations SET helper = ?, amount = ?, waived = ?, amount_override = ?, updated_ms = ? WHERE id = ?').bind(all ? 1 : 0, sum.total, sum.waived, fixed, Math.max(Date.now(), reg.updated_ms + 1), reg.id),
    ...(reg.paid_ms ? await taxHold(env, con, { reg: { id: reg.id, amount: sum.total, amount_override: fixed, waived: sum.waived, agreed: reg.agreed ?? null, persons } }) : []),
  ] };
}
/**
 * Anmeldungen über 0, die mit den jetzigen Preisen etwas kosten würden: Bei der Anmeldung war für ihre Teilnahmeart noch kein Preis eingetragen.
 * Helfer, festgelegte Beträge und behaltene Beiträge zählen nicht. Ergebnis: id → heutiger Preis.
 */
async function unpricedOf(env: Env, con: ConRow, s: RegSettings, regs: Reg[], perOf: (id: string) => Per[]) {
  const out = new Map<string, { total: number; waived: number }>();
  if (s.payment === false || !modulesOf(con).zahlung) return out;
  const zero = regs.filter(r => r.amount === 0 && r.amount_override === null && !r.helper && !r.waived && r.status !== 'cancelled' && r.status !== 'purged');
  if (!zero.length) return out;
  const types = new Map((await typesOf(env, con)).map(t => [t.id, t]));
  for (const r of zero) { const c = costOf(s, types, (perOf(r.id) as PersonRow[]).map(toIn)); if (c.total > 0) out.set(r.id, { total: c.total, waived: c.waived }); }
  return out;
}
/** Admin: solche Anmeldungen mit den jetzigen Preisen nachrechnen (keep: die 0 bewusst festlegen). Schon vermerkte Zahlungen bleiben, der neue Betrag ist dann offen. */
export async function regRecalc(req: Request, env: Env, con: ConRow) {
  if (!(await requireOrga(req, env, con)).admin) fail(403, PRICE_ADMIN_MSG);
  const b = await readBody(req), keep = b.keep === true;
  if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 500) fail(400, 'Bitte mindestens eine Anmeldung auswählen.');
  const want = new Set((b.ids as unknown[]).map(String));
  const r = await guarded(env, con.id, BUSY, async guard => {
    const [s, d] = await Promise.all([loadRegSettings(env, con), loadAll(env, con)]);
    const now = await unpricedOf(env, con, s, d.regs.filter(x => want.has(x.id)), id => d.pers.filter(p => p.registration_id === id)), rows = d.regs.filter(x => now.has(x.id));
    if (rows.length) await env.DB.batch([...guard, ...rows.map(x => { const c = now.get(x.id)!, at = Math.max(Date.now(), x.updated_ms + 1);
      return keep ? env.DB.prepare('UPDATE registrations SET amount_override = 0, updated_ms = ? WHERE id = ?').bind(at, x.id)
        // „bezahlt“ bei 0: eingegangen ist nichts, der neue Betrag muss als offen gelten
        : env.DB.prepare('UPDATE registrations SET amount = ?, waived = ?, agreed = NULL, paid_amount = CASE WHEN paid_ms IS NULL THEN paid_amount ELSE COALESCE(paid_amount, 0) END, updated_ms = ? WHERE id = ?').bind(c.total, c.waived, at, x.id); })]);
    return { count: rows.length, sum: keep ? 0 : rows.reduce((a, x) => a + now.get(x.id)!.total, 0) };
  });
  if (r.count) note(env, keep ? 'Betrag 0 festgelegt bei ' + r.count + ' Anmeldungen' : r.count + ' Anmeldungen mit den jetzigen Preisen nachgerechnet, zusammen ' + euroL(r.sum));
  return json({ ok: true, ...r });
}
/** „Helfer, ohne Kosten“ für eine Person der Anmeldung. */
export async function personHelper(req: Request, env: Env, con: ConRow, id: string) {
  if (!(await requireOrga(req, env, con)).admin) fail(403, PRICE_ADMIN_MSG);
  const b = await readBody(req), lang = await langOf(req, env);
  if (typeof b.helper !== 'boolean') fail(400, 'Helfer: ungültige Auswahl.');
  const r = await guarded(env, con.id, BUSY, async guard => {
    const p = await perRow(env, con, id), c = await helperChange(env, con, await regRow(env, con, p.registration_id), lang, x => x.id === p.id ? b.helper === true : !!x.helper);
    await env.DB.batch([...guard, ...c.stmts]);
    return c;
  });
  note(env, 'Helfer, ohne Kosten: ' + (b.helper ? 'ja' : 'nein'));
  if (r.before !== r.after) note(env, 'Betrag: ' + euroL(r.before) + ' → ' + euroL(r.after));
  await kickAccess(env, new URL(req.url).origin); // zahlt niemand mehr: Zugang gleich
  return json({ ok: true, amountText: euroL(r.after, lang), fixed: r.fixed, warnings: r.warnings });
}

/** Eingegangen und wieder zurückgezahlt: ein abgeschlossener Vorgang in den Zahlungsunterlagen (tax: Aufteilung auf Steuersätze, sofern nötig). */
async function returnedStmts(env: Env, con: ConRow, reg: Reg, amount: number, paidMs: number, refundMs: number, now: number, tax: string | null, layers: string | null) {
  const id = crypto.randomUUID();
  return [env.DB.prepare(`INSERT INTO payment_records (id, con_id, con_name, ref, name, amount, paid_ms, refund_ms, refund_amount, created_ms, currency, registration_id)
      VALUES (?, ?, ?, ?, COALESCE((SELECT TRIM(first_name || ' ' || last_name) FROM registrants WHERE registration_id = ? ORDER BY sort LIMIT 1), ''), ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, con.id, con.name, refOf((await loadRegSettings(env, con)).refPrefix, reg.ref_no), reg.id, amount, paidMs, refundMs, amount, now, currency(), reg.id),
    ...(tax ? [env.DB.prepare('INSERT INTO payment_tax (id, con_id, groups) VALUES (?, ?, ?)').bind(id, con.id, tax)] : []),
    // Anzahlungsrechnung oder festgehaltene Steuer: Der abgeschlossene Teil behält genau die Steuer, mit der er einging
    ...(layers ? [env.DB.prepare('INSERT INTO payment_tax_fixed (id, con_id, layers) VALUES (?, ?, ?)').bind(id, con.id, layers)] : [])];
}

/** `back` Cent als zurückgezahlt abschließen, genommen von der letzten Zahlung an rückwärts. Jede Zahlung behält ihren Tag. */
async function takeBack(env: Env, con: ConRow, reg: Reg, back: number, parts: { ms: number; amount: number }[], refundMs: number, now: number) {
  const [tax, exact] = [await taxSplitOf(env, con, reg.id), await taxOfPart(env, con, reg.id)], out: D1PreparedStatement[] = [];
  for (let rest = back, i = parts.length - 1, top = parts.reduce((a, p) => a + p.amount, 0); rest > 0 && i >= 0; i--) {
    const take = Math.min(rest, parts[i].amount); rest -= take;
    out.push(...await returnedStmts(env, con, reg, take, parts[i].ms, refundMs, now, tax, exact && JSON.stringify(exact(top - take, top)))); top -= take;
  }
  return out;
}
/** Verlauf der Zahlungen einer Anmeldung, älteste zuerst. */
const eventsOf = async (env: Env, regId: string) => (await env.DB.prepare('SELECT registration_id, paid, paid_ms, recorded_ms, details FROM payment_events WHERE registration_id = ? ORDER BY seq').bind(regId).all<EventRow>()).results;
/** Rückzahlung am Tag `sent`: Bis dahin müssen mindestens `amount` Cent eingegangen sein (0: alle genannten Zahlungen). Verglichen werden Tage in der Zeitzone der Con. */
function notBefore(con: ConRow, sent: number, parts: { ms: number; amount: number }[], amount: number) {
  const day = (ms: number) => zonedParts(ms, con.time_zone).date, show = (d: string) => d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4), back = day(sent), days = parts.map(p => day(p.ms)).sort();
  if (days[0] > back) fail(400, 'Bitte prüf den Tag bei „Überwiesen am“: Die Rückzahlung kann nicht vor dem Zahlungseingang am ' + show(days[0]) + ' liegen.');
  const there = parts.reduce((a, p) => a + (day(p.ms) <= back ? p.amount : 0), 0);
  if (amount && there < amount) fail(400, 'Bitte prüf den Tag bei „Überwiesen am“: Bis zum ' + show(back) + ' waren erst ' + euro(there) + ' eingegangen.');
}

/** Abgetrennte Rückzahlung (takeBack) wieder aufheben: Das Geld zählt wieder zur Anmeldung, jeder Teil an seinem Tag. Der Verlauf hält fest, was hier stand; er ist unveränderlich. */
async function undoRefund(env: Env, con: ConRow, reg: Reg, at: unknown, taxOk: boolean, before: number, first: number | null) {
  const { results } = await env.DB.prepare('SELECT id, amount, paid_ms, refund_ms, created_ms FROM payment_records WHERE con_id = ? AND registration_id = ? AND created_ms = ? AND refund_ms IS NOT NULL AND refund_amount = amount ORDER BY rowid DESC') // takeBack nimmt von der letzten Zahlung an rückwärts: umgekehrt stehen sie wieder in der alten Reihenfolge, kein Cent Steuer verrutscht
    .bind(con.id, reg.id, Number(at)).all<{ id: string; amount: number; paid_ms: number; refund_ms: number; created_ms: number }>();
  if (!results.length) fail(409, STALE, { stale: true });
  const ids = results.map(x => x.id), events = await eventsOf(env, reg.id);
  const stmts: D1PreparedStatement[] = []; let paid = before, ms = first;
  for (const x of results) {
    paid += x.amount; ms = ms === null ? x.paid_ms : Math.min(ms, x.paid_ms);
    const details = JSON.stringify({ received: x.paid_ms, undo: { amount: x.amount, refunded: x.refund_ms, recorded: x.created_ms } });
    events.push({ registration_id: reg.id, paid, paid_ms: ms, recorded_ms: Date.now(), details });
    stmts.push(env.DB.prepare('UPDATE registrations SET booking_details = ? WHERE id = ?').bind(details, reg.id),
      env.DB.prepare('UPDATE registrations SET paid_ms = ?, paid_amount = ? WHERE id = ?').bind(ms, paid, reg.id));
  }
  // Steuer und vorhandene Rechnungen mit genau dem Verlauf prüfen, den der Trigger gleich schreiben wird.
  const parts = paymentParts(paid, ms!, events), years = taxOk ? [] : await taxIfBack(env, con, reg.id, ids, parts);
  if (years.length) fail(409, 'Dadurch ändert sich die Umsatzsteuer auf bereits erfasste Zahlungen (' + yearSums(years) + '). Hast du diese Zeit schon gemeldet, klär das vorher mit deiner Steuerberatung. Trotzdem berichtigen?', { confirm: 'taxOk' });
  stmts.push(env.DB.prepare('UPDATE registrations SET booking_details = NULL, updated_ms = ? WHERE id = ?').bind(Date.now(), reg.id));
  for (const t of ['payment_records', 'payment_tax', 'payment_tax_fixed']) stmts.push(env.DB.prepare('DELETE FROM ' + t + ' WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)));
  return { stmts, paid, ms: ms!, parts };
}

/**
 * Stand von Zahlung, Rückzahlung, Betrag und Status als Text. Die Liste schickt ihn beim Buchen zurück: Passt er nicht mehr, hat jemand anderes (oder ein Doppelklick)
 * schon gebucht, oder die Buchung ist inzwischen teurer, billiger oder storniert. Dann entscheidet die Orga erst mit dem neuen Stand vor Augen.
 */
const STALE = 'Die Anmeldung oder ihre Zahlung wurde inzwischen geändert. Es wurde nichts gespeichert, die Liste zeigt jetzt den neuen Stand. Bitte prüf ihn und trag deine Änderung bei Bedarf noch einmal ein.';
const moneyState = (r: Pick<Reg, 'paid_ms' | 'paid_amount' | 'refund_ms' | 'refund_amount' | 'amount' | 'amount_override' | 'status'>) => [r.paid_ms, r.paid_amount, r.refund_ms, r.refund_amount, r.amount_override ?? r.amount, r.status].map(x => x ?? '').join('|');

const OTHER_MONEY = 'Die Rechnung {*} nennt andere Zahlungen, als jetzt vermerkt sind. Bitte prüf sie, storniere sie bei Bedarf und stell sie neu aus.';

/** Orga ändert eine Anmeldung: Status, bezahlt, Betrag, Bemerkung. Nachrücken nur hier – nie automatisch. */
export async function regUpdate(req: Request, env: Env, con: ConRow, id: string) {
  const who = await requireOrga(req, env, con), lang = await langOf(req, env);
  const b = await readBody(req);
  const { reg, warnings, saved } = await guarded(env, con.id, BUSY, async guard => {
    const reg = await regRow(env, con, id), now = Date.now(), stmts: D1PreparedStatement[] = [], warnings: string[] = [];
    // Stand der Zahlung nach den schon geprüften Schritten dieses Aufrufs: Ein Aufruf kann mehreres auf einmal ändern (Status, Betrag, Zahlung, Rückzahlung)
    const books = b.paid !== undefined || b.refunded !== undefined || b.overRefund !== undefined || b.undoRefund !== undefined;
    if (books) needSeen(req, b.moneySeen);
    if (books || b.amountOverride !== undefined) {
      if ((b.moneySeen !== undefined && b.moneySeen !== null && b.moneySeen !== moneyState(reg)) || (b.settle === true && b.openSeen !== undefined && b.openSeen !== openAmount(reg)))
        fail(409, STALE, { stale: true });
    }
    let history: EventRow[] | undefined;
    const historyOf = async () => history ??= await eventsOf(env, reg.id);
    const cur = { amount: reg.amount, amount_override: reg.amount_override, paid_ms: reg.paid_ms, paid_amount: reg.paid_amount, refund_ms: reg.refund_ms, refund_amount: reg.refund_amount };
    // Zusage, Warteliste, Ghosten entscheiden nur Admins; Stornieren darf die Orga
    if (b.status !== undefined && b.status !== reg.status && b.status !== 'cancelled' && !who.admin) fail(403, DECIDE_ADMIN_MSG);
    if ((b.helper !== undefined || b.amountOverride !== undefined) && !who.admin) fail(403, PRICE_ADMIN_MSG);
    if (b.billing !== undefined && !who.admin) fail(403, 'Rechnungsadressen ändern nur Admins.');
    if (b.billing !== undefined && !modulesOf(con).rechnung) fail(409, 'Das Modul „Rechnungen“ ist für diese Con ausgeschaltet.');
    if (b.status !== undefined && b.status !== reg.status) {
      const st = String(b.status);
      if (!(STATUS as readonly string[]).includes(st)) fail(400, 'Ungültiger Status.');
      if (reg.status === 'cancelled') {
        const dup = await env.DB.prepare("SELECT 1 FROM registrations WHERE con_id = ? AND email = ? AND status NOT IN ('cancelled', 'purged')").bind(con.id, reg.email).first();
        if (dup) fail(409, 'Mit dieser E-Mail-Adresse gibt es schon eine andere Anmeldung.');
        if (reg.refund_ms && reg.paid_ms) {
          // Den erstatteten Anteil abschließen. Nur der verbleibende Anteil gehört zur neuen Zusage.
          const paid = reg.paid_amount ?? reg.amount_override ?? reg.amount;
          const returned = reg.refund_amount ?? paid, balance = Math.max(0, paid - returned);
          const events = await historyOf(), parts = paymentParts(paid, reg.paid_ms, events), first = firstDay(parts, balance);
          if (returned > 0) {
            const details = JSON.stringify({ back: reg.refund_ms, at: now });
            stmts.push(...await takeBack(env, con, reg, Math.min(returned, paid), parts, reg.refund_ms, now),
              env.DB.prepare('UPDATE registrations SET booking_details = ? WHERE id = ?').bind(details, reg.id));
            events.push({ registration_id: reg.id, paid: balance, paid_ms: first, recorded_ms: now, details });
          }
          stmts.push(env.DB.prepare('UPDATE registrations SET paid_ms = ?, paid_amount = ?, refund_ms = NULL, refund_amount = NULL WHERE id = ?')
            .bind(first, balance || null, reg.id));
          if (returned > 0) stmts.push(env.DB.prepare('UPDATE registrations SET booking_details = NULL WHERE id = ?').bind(reg.id));
          cur.paid_ms = first; cur.paid_amount = balance || null;
        } else if (reg.refund_ms) stmts.push(env.DB.prepare('UPDATE registrations SET refund_ms = NULL, refund_amount = NULL WHERE id = ?').bind(reg.id)); // Rückzahlung ohne Zahlung (Altbestand): zählt nicht gegen eine neue Zahlung
        cur.refund_ms = cur.refund_amount = null;
      }
      // Storniert die Orga: gleiche Frist wie beim Selbststornieren (festgehalten); sonst gilt sie nicht mehr
      const free = st === 'cancelled' ? cancelFreeNow(cancelPolicy(await loadRegSettings(env, con), con), now) : null;
      stmts.push(env.DB.prepare('UPDATE registrations SET status = ?, status_ms = ?, updated_ms = ?, cancel_free = ?, wait_sort = NULL WHERE id = ?').bind(st, now, now, free, reg.id));
      if (st !== 'confirmed') stmts.push(env.DB.prepare('UPDATE registrants SET lodging_id = NULL WHERE registration_id = ?').bind(reg.id)); // Zimmer werden frei
      if (st === 'cancelled') {
        stmts.push(...revokeAccessStmts(env, reg.id)); // Pinnwand-Zugang dieser Con endet, das Konto bleibt
        const inv = await invoiceOf(env, con, reg.id);
        if (inv) warnings.push(tf('Es gibt noch die gültige Rechnung {*}. Bitte unter „Rechnungen“ stornieren.', lang, inv));
      } else if (reg.status === 'cancelled' && (await loadRegSettings(env, con)).roomChoice !== false) {
        // Zimmerart inzwischen gelöscht: die Person stünde ohne Zimmerart (und ohne Preis) da
        const { results: lost } = await env.DB.prepare("SELECT first_name || ' ' || last_name AS n FROM registrants WHERE registration_id = ? AND stay = 'night' AND lodging_type_id IS NULL ORDER BY sort").bind(reg.id).all<{ n: string }>();
        if (lost.length) warnings.push(tf('Die gebuchte Zimmerart gibt es nicht mehr: {*}. Bitte unter „Anmeldung ändern“ eine neue wählen.', lang, lost.map(x => x.n).join(', ')));
      }
      if (st === 'waitlist') warnings.push(...await waitlistWarnings(env, con, [reg.id], await langOf(req, env)));
      if (st === 'confirmed') {
        // Hinweis, wenn die Plätze laut Belegung überschritten werden – die Orga darf das bewusst
        warnings.push(...await capacityWarnings(env, con, [reg.id]));
      }
    }
    if (b.billing !== undefined) stmts.push(env.DB.prepare('UPDATE registrations SET billing = ?, updated_ms = ? WHERE id = ?').bind(cleanBilling(b.billing) ?? '', now, reg.id));
    if (b.orgaNote !== undefined) stmts.push(env.DB.prepare('UPDATE registrations SET orga_note = ? WHERE id = ?').bind(multiline(b.orgaNote, 2000), reg.id));
    if (b.helper !== undefined) { const c = await helperChange(env, con, reg, await langOf(req, env), () => !!b.helper); stmts.push(...c.stmts); warnings.push(...c.warnings); cur.amount = c.after; cur.amount_override = null; } // alle Personen auf einmal; einzeln: personHelper
    else if (b.amountOverride !== undefined) {
      const before = reg.amount_override ?? reg.amount, after = b.amountOverride === null || b.amountOverride === '' ? reg.amount : centsSum(b.amountOverride, 'Betrag'), inv = before !== after ? await invoiceOf(env, con, reg.id) : undefined;
      if (inv) warnings.push(tf('Es gibt schon die Rechnung {*} mit dem alten Betrag. Bitte stornieren und neu ausstellen.', lang, inv));
      const own = b.amountOverride === null || b.amountOverride === '' ? null : after;
      stmts.push(env.DB.prepare('UPDATE registrations SET amount_override = ? WHERE id = ?').bind(own, reg.id));
      if (reg.paid_ms && before !== after) stmts.push(...await taxHold(env, con, { reg: { id: reg.id, amount: reg.amount, amount_override: own, waived: reg.waived || 0, agreed: reg.agreed ?? null,
        persons: (await env.DB.prepare('SELECT * FROM registrants WHERE registration_id = ? ORDER BY sort').bind(reg.id).all<PersonRow>()).results.map(toIn) } }));
      cur.amount_override = after;
    }
    // „Eingegangen am“: Tag dieser einen Zahlung. paid_ms bleibt der Tag der ersten.
    const received = b.paid === true && b.paidOn !== undefined && b.paidOn !== '' ? receivedMs(b.paidOn, con.time_zone, now) : null;
    // Weniger als bisher ist eine Berichtigung, kein Eingang: Ein mitgeschickter Tag gehört dann zu keiner Zahlung
    const lower = received !== null && !!cur.paid_ms && b.paidAmount !== undefined && b.paidAmount !== null && b.paidAmount !== '' && centsSum(b.paidAmount, 'Bezahlter Betrag') < paidSoFar(cur);
    const details = JSON.stringify({ method: multiline(b.paymentMethod, 60), reference: multiline(b.paymentRef, 120), ...(received && !lower ? { received } : {}) });
    if (b.paid !== undefined || b.refunded !== undefined)
      stmts.push(env.DB.prepare('UPDATE registrations SET booking_details=? WHERE id=?').bind(details,reg.id));
    // Eine vermerkte Rückzahlung bleibt nur stehen, solange mindestens so viel eingegangen ist – sonst zöge Gewinn & Verlust Geld ab, das nie da war
    const backStays = !!cur.refund_ms && b.refunded === undefined; // wieder zugesagt: oben schon abgeschlossen
    if (b.paid !== undefined) {
      if (!b.paid && backStays) fail(409, 'Hier ist eine Rückzahlung vermerkt. Bitte zuerst bei „Zurückgezahlt“ den Haken wegnehmen, dann bei „Bezahlt“.');
      const amt = b.paidAmount === undefined || b.paidAmount === null || b.paidAmount === '' ? null : centsSum(b.paidAmount, 'Bezahlter Betrag');
      const sofar = paidSoFar(cur), due = cur.amount_override ?? cur.amount;
      if (b.paid && amt === 0 && due > 0) fail(400, 'Bitte trag ein, wie viel eingegangen ist. Ist noch nichts da, lass „Bezahlt“ aus.');
      if (received && cur.paid_ms && (amt === null || amt === sofar)) { // nur das Datum berichtigen: geht bei genau einer Zahlung
        if (paymentParts(sofar, cur.paid_ms, await historyOf()).length > 1) fail(409, 'Hier gab es mehrere Zahlungen. Welches Datum soll sich ändern? Bitte schalte „Bezahlt“ aus und erfasse die Zahlungen einzeln neu.');
      }
      // Ohne genannten Betrag: der schon gespeicherte, sonst der jetzige Betrag („settle“ = Nachzahlung erhalten: jetziger Betrag)
      const next = amt ?? (b.settle === true || !cur.paid_ms ? due : sofar);
      if (b.paid && backStays && cur.refund_amount != null && next < cur.refund_amount) fail(400, 'Zurückgezahlt sind schon ' + euro(cur.refund_amount) + '. Weniger kann nicht eingegangen sein. Bitte berichtige zuerst die Rückzahlung.');
      // Weniger als bisher: Der Tag einer weggefallenen Zahlung darf nicht stehen bleiben, sonst verschöbe er später die übrigen
      let less: number | null = null;
      if (b.paid && cur.paid_ms && next < sofar) {
        const parts = paymentParts(sofar, cur.paid_ms, await historyOf()), seen = b.partsSeen;
        // Auch bei gleicher Summe und gleichem ersten Tag kann eine spätere Rate inzwischen anders gebucht sein.
        if (seen !== undefined && (!Array.isArray(seen) || seen.length !== parts.length ||
          parts.some((p, i) => p.ms !== seen[i]?.ms || p.amount !== seen[i]?.amount))) fail(409, STALE, { stale: true });
        less = firstDay(parts, next);
      }
      const paidMs = !b.paid ? null : !cur.paid_ms ? received ?? now : less ?? (received === null ? cur.paid_ms : amt === null || amt === sofar ? received : Math.min(cur.paid_ms, received));
      stmts.push(env.DB.prepare('UPDATE registrations SET paid_ms = ?, paid_amount = ? WHERE id = ?').bind(paidMs, b.paid ? next : null, reg.id));
      // Rechnungen, die schon Zahlungen nennen: Passen Betrag und Tage nach dieser Buchung noch?
      const events = [...await historyOf(), { registration_id: reg.id, paid: b.paid ? next : 0, paid_ms: paidMs, recorded_ms: now, details }];
      for (const no of await staleInvoices(env, con, reg.id, paidMs ? paymentParts(next, paidMs, events) : []))
        warnings.push(tf(OTHER_MONEY, lang, no));
      cur.paid_ms = paidMs; cur.paid_amount = b.paid ? next : null;
      if (!b.paid) stmts.push(env.DB.prepare('DELETE FROM bank_bookings WHERE registration_id = ?').bind(reg.id)); // Zeilen aus dem Kontoauszug sind wieder frei
    }
    // Zu viel gezahlt, der Platz bleibt: Der zurücküberwiesene Teil wird als eigener Vorgang abgeschlossen (Eingang und Rückzahlung),
    // bei der Anmeldung bleibt stehen, was wirklich da ist. Genommen wird von der letzten Zahlung – wie bei jeder Korrektur nach unten (paymentParts).
    if (b.overRefund !== undefined) {
      const paid = paidSoFar(cur), over = cur.paid_ms ? paid - (cur.amount_override ?? cur.amount) : 0, back = centsSum(b.overRefund, 'Zurückgezahlter Betrag');
      if (reg.status !== 'confirmed' || b.status !== undefined || b.paid !== undefined || over <= 0) fail(409, 'Hier wurde nichts zu viel gezahlt.');
      if (back <= 0 || back > over) fail(400, 'Zurückgezahlt werden kann höchstens, was zu viel gezahlt wurde: ' + euro(over) + '.');
      const sent = b.refundedOn !== undefined && b.refundedOn !== '' ? receivedMs(b.refundedOn, con.time_zone, now) : now;
      const parts = paymentParts(paid, cur.paid_ms!, await historyOf());
      for (let rest = back, i = parts.length - 1; rest > 0; rest -= parts[i--].amount) notBefore(con, sent, [parts[i]], 0);
      stmts.push(...await takeBack(env, con, reg, back, parts, sent, now));
      stmts.push(env.DB.prepare('UPDATE registrations SET booking_details = ? WHERE id = ?').bind(JSON.stringify({ back: sent, at: now }), reg.id), // der Verlauf sagt, warum es weniger wird
        env.DB.prepare('UPDATE registrations SET paid_ms = ?, paid_amount = ?, updated_ms = ? WHERE id = ?').bind(firstDay(parts, paid - back), paid - back || null, now, reg.id),
        env.DB.prepare('UPDATE registrations SET booking_details = NULL WHERE id = ?').bind(reg.id));
      cur.paid_ms = firstDay(parts, paid - back); cur.paid_amount = paid - back || null;
    }
    // Rückzahlung war doppelt oder falsch eingetragen: aufheben statt mit einem erfundenen Eingang ausgleichen
    if (b.undoRefund !== undefined) {
      if (!who.admin) fail(403, 'Eine vermerkte Rückzahlung berichtigen nur Admins.');
      if (b.status !== undefined || b.paid !== undefined || b.refunded !== undefined || b.overRefund !== undefined) fail(400, 'Bitte berichtige die Rückzahlung einzeln.');
      if (cur.refund_ms) fail(409, 'Hier ist noch eine andere Rückzahlung vermerkt. Bitte nimm zuerst bei „Zurückgezahlt“ den Haken weg.');
      const old = paidSoFar(cur);
      const u = await undoRefund(env, con, reg, b.undoRefund, b.taxOk === true, old, cur.paid_ms);
      stmts.push(...u.stmts); cur.paid_ms = u.ms; cur.paid_amount = u.paid;
      for (const no of await staleInvoices(env, con, reg.id, u.parts)) warnings.push(tf(OTHER_MONEY, lang, no));
    }
    // Rückzahlung nach Stornierung vermerken (überweisen muss die Orga selbst)
    if (b.refunded !== undefined) {
      if (b.refunded && (b.status ?? reg.status) !== 'cancelled') fail(400, 'Eine Rückzahlung gibt es nur bei stornierten Anmeldungen.');
      if (b.refunded && !cur.paid_ms) fail(400, 'Hier ist keine Zahlung vermerkt, es gibt nichts zurückzuzahlen.');
      const amt = b.refundAmount === undefined || b.refundAmount === null || b.refundAmount === '' ? null : centsSum(b.refundAmount, 'Zurückgezahlter Betrag');
      if (b.refunded && amt === 0) fail(400, 'Eine Rückzahlung über 0 gibt es nicht. Behältst du den Beitrag, lass den Haken bei „Zurückgezahlt“ weg.');
      if (b.refunded && (amt ?? 0) > paidSoFar(cur)) fail(400, 'Zurückgezahlt werden kann höchstens, was eingegangen ist: ' + euro(paidSoFar(cur)) + '.');
      const sent = b.refunded && b.refundedOn !== undefined && b.refundedOn !== '' ? receivedMs(b.refundedOn, con.time_zone, now) : null; // „Überwiesen am“
      stmts.push(b.refunded ? env.DB.prepare('UPDATE registrations SET refund_ms = ?, refund_amount = ?, updated_ms = ? WHERE id = ?').bind(sent ?? cur.refund_ms ?? now, amt, now, reg.id)
        : env.DB.prepare('UPDATE registrations SET refund_ms = NULL, refund_amount = NULL, updated_ms = ? WHERE id = ?').bind(now, reg.id));
      cur.refund_ms = b.refunded ? sent ?? cur.refund_ms ?? now : null; cur.refund_amount = b.refunded ? amt : null;
    }
    // Geld kann erst zurück, wenn es da war: auch dann prüfen, wenn sich nur der Tag der Zahlung verschiebt. Ein Datum von früher, das niemand anfasst, bleibt.
    if (cur.refund_ms && cur.paid_ms && (b.refunded || b.paid === true)) {
      const events = await historyOf(), paid = paidSoFar(cur);
      if (b.paid === true) events.push({ registration_id: reg.id, paid, paid_ms: cur.paid_ms, recorded_ms: now, details }); // diese Zahlung steht noch nicht im Verlauf
      notBefore(con, cur.refund_ms, paymentParts(paid, cur.paid_ms, events), cur.refund_amount ?? paid);
    }
    if (b.paid !== undefined || b.refunded !== undefined)
      stmts.push(env.DB.prepare('UPDATE registrations SET booking_details=NULL WHERE id=?').bind(reg.id));
    if (!stmts.length) fail(400, 'Nichts zu ändern.');
    await env.DB.batch([...guard, ...stmts]);
    return { reg, warnings, saved: { ...cur, status: (b.status ?? reg.status) as Reg['status'] } };
  });
  let mailed: boolean | null = null;
  if (b.status === 'confirmed' && reg.status !== 'confirmed' && b.notify !== false) {
    const current = await regRow(env, con, reg.id);
    if (current.status === 'confirmed') mailed = await promotedMail(env, con, current, new URL(req.url).origin, reg.status);
  }
  if (b.status === 'cancelled' && reg.status !== 'cancelled') await reauthLive(env, [con.id]); // Zugang endet: Live neu prüfen
  await kickAccess(env, new URL(req.url).origin); // bestätigt + bezahlt → Zugangs-Mail
  // automatische Rechnung (je Con einstellbar): nach Zusage bzw. Zahlungseingang – nur mit Rechnungsadresse, im Hintergrund
  if (b.status === 'confirmed' && reg.status !== 'confirmed') await fireAuto(env, con, reg.id, 'confirm', new URL(req.url).origin);
  if (b.paid === true && (!reg.paid_ms || openAmount(reg) > 0)) await fireAuto(env, con, reg.id, 'paid', new URL(req.url).origin);
  // Eigene Änderung des Betrags: neuer Stand, damit ein Klick auf „Bezahlt“ gleich danach nicht an ihr scheitert
  return json({ ok: true, warnings, mailed, ...(b.paid !== undefined ? { paidAmount: saved.paid_amount } : {}),
    ...(b.amountOverride !== undefined ? { moneySeen: moneyState(saved) } : {}) });
}

/** Spam oder Testeintrag löschen: liegt noch 30 Tage im Papierkorb. */
export async function regDelete(req: Request, env: Env, con: ConRow, id: string) {
  const who = await requireOrga(req, env, con);
  const confirm = String((await readBody(req)).confirm ?? '');
  await guarded(env, con.id, BUSY, async guard => {
    const reg = await regRow(env, con, id);
    if (confirm !== String(reg.ref_no)) fail(400, 'Zum Löschen bitte die Nummer der Anmeldung bestätigen.');
    const p = await env.DB.prepare('SELECT first_name, last_name FROM registrants WHERE registration_id = ? ORDER BY sort LIMIT 1').bind(reg.id).first<{ first_name: string; last_name: string }>();
    await rememberSplit(env, con, reg.id);
    const label = refText(await loadRegSettings(env, con), reg.ref_no) + ' · ' + (p ? p.first_name + ' ' + p.last_name : reg.email);
    await env.DB.batch([
      ...guard, await trashStmt(env, con, reg.id, label, who.admin ? 'Admin' : 'Orga'), keepPaymentsStmt(env, con.id, reg.id), ...revokeAccessStmts(env, reg.id), deleteCookStmt(env, con.id, reg.id),
      env.DB.prepare('DELETE FROM registrants WHERE registration_id = ?').bind(reg.id),
      env.DB.prepare('DELETE FROM registrations WHERE id = ?').bind(reg.id),
      bump(env, con.id), // Kocheinträge verschwinden von der Pinnwand
    ]);
  });
  await reauthLive(env, [con.id]);
  return json({ ok: true });
}

async function perRow(env: Env, con: ConRow, id: string) {
  return (await env.DB.prepare('SELECT p.*, g.status FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.id = ? AND p.con_id = ?').bind(id, con.id)
    .first<Per & { status: string }>()) || fail(404, 'Diese Person gibt es nicht mehr.');
}

/** Zimmer zuweisen (oder mit null freigeben). Nur bestätigte Übernachtungsgäste; ein Zimmer hat so viele Plätze wie Betten. */
export async function assignRoom(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const b = await readBody(req);
  return guarded(env, con.id, BUSY, async guard => {
    const p = await perRow(env, con, id), room = b.lodgingId ? String(b.lodgingId) : null;
    if (room) {
      if (p.status !== 'confirmed') fail(409, 'Zimmer gibt es nur für bestätigte Anmeldungen.');
      if (p.stay !== 'night') fail(409, 'Tagesgäste bekommen kein Zimmer.');
      const r = await env.DB.prepare('SELECT l.id, l.label, l.type_id, COALESCE(l.beds, t.max_beds, t.beds) AS beds, MIN(t.beds, COALESCE(l.beds, t.max_beds, t.beds)) AS std, t.name FROM lodgings l JOIN lodging_types t ON t.id = l.type_id WHERE l.id = ? AND l.con_id = ?').bind(room, con.id)
        .first<{ id: string; label: string; type_id: string; beds: number; std: number; name: string }>() || fail(404, 'Dieses Zimmer gibt es nicht mehr.');
      const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.lodging_id = ? AND g.status != 'cancelled' AND p.id != ?`)
        .bind(room, p.id).first<{ n: number }>();
      if ((n?.n || 0) >= r!.beds) fail(409, 'Zimmer „' + r!.label + '“ ist schon voll (' + r!.beds + (r!.beds === 1 ? ' Bett' : ' Betten') + ').');
      const warn = p.lodging_type_id && p.lodging_type_id !== r!.type_id ? ['Gebucht war eine andere Zimmerart. Der Betrag ändert sich dadurch nicht.'] : [];
      if ((n?.n || 0) + 1 > r!.std) warn.push('„' + r!.label + '“ ist jetzt mit ' + ((n?.n || 0) + 1) + ' belegt, mehr als die übliche Belegung (' + r!.std + ').');
      await env.DB.batch([...guard, env.DB.prepare('UPDATE registrants SET lodging_id = ? WHERE id = ?').bind(room, p.id)]);
      return json({ ok: true, warnings: warn });
    }
    await env.DB.batch([...guard, env.DB.prepare('UPDATE registrants SET lodging_id = NULL WHERE id = ?').bind(p.id)]);
    return json({ ok: true, warnings: [] });
  });
}

/**
 * Hinweise, wenn bestätigte Anmeldungen plus die genannten die Plätze überschreiten (die Orga darf das bewusst):
 * Plätze laut Belegung je Zimmerart bzw. insgesamt (ohne Zimmerwahl), Tagesgäste je Tag.
 */
export async function capacityWarnings(env: Env, con: ConRow, regIds: string[]): Promise<string[]> {
  const s = await loadRegSettings(env, con), w: string[] = [];
  const { results: pers } = await env.DB.prepare(`SELECT p.stay, p.days, p.lodging_type_id AS t FROM registrants p JOIN registrations g ON g.id = p.registration_id
      WHERE p.con_id = ?1 AND (g.status = 'confirmed' OR g.id IN (SELECT value FROM json_each(?2)))`).bind(con.id, JSON.stringify(regIds)).all<{ stay: string; days: string; t: string | null }>();
  const { results: types } = await env.DB.prepare(`SELECT t.id, t.name, (SELECT COALESCE(SUM(MIN(t.beds, COALESCE(l.beds, t.max_beds, t.beds))), 0) FROM lodgings l WHERE l.type_id = t.id) AS cap
      FROM lodging_types t WHERE t.con_id = ?`).bind(con.id).all<{ id: string; name: string; cap: number }>();
  const nights = pers.filter(p => p.stay === 'night');
  if (s.nightPlaces != null) { if (nights.length > s.nightPlaces) w.push(s.nightPlaces === 1 ? 'Übernachtung ist damit überbucht (' + nights.length + ' von 1 Platz).' : 'Übernachtung ist damit überbucht (' + nights.length + ' von ' + s.nightPlaces + ' Plätzen).'); }
  else if (s.roomChoice === false || nights.some(p => !p.t)) { const cap = types.reduce((a, t) => a + t.cap, 0); if (nights.length > cap) w.push(cap === 1 ? 'Übernachtung ist damit überbucht (' + nights.length + ' von 1 Platz laut Belegung).' : 'Übernachtung ist damit überbucht (' + nights.length + ' von ' + cap + ' Plätzen laut Belegung).'); }
  if (s.roomChoice !== false && s.nightPlaces == null) for (const t of types) { const n = nights.filter(p => p.t === t.id).length; if (n > t.cap) w.push(t.cap === 1 ? '„' + t.name + '“ ist damit überbucht (' + n + ' von 1 Platz laut Belegung).' : '„' + t.name + '“ ist damit überbucht (' + n + ' von ' + t.cap + ' Plätzen laut Belegung).'); }
  if (s.maxDayGuests !== null) {
    const by = new Map<string, number>();
    for (const p of pers) if (p.stay === 'day') for (const d of JSON.parse(p.days || '[]') as string[]) by.set(d, (by.get(d) || 0) + 1);
    const over = [...by].filter(([, n]) => n > s.maxDayGuests!).sort();
    const list = () => over.map(([d, n]) => new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' }) + ' ' + n).join(', ');
    if (over.length) w.push(s.overnight ? 'Tagesgäste über der Grenze (' + s.maxDayGuests + ' pro Tag): ' + list() + '.'
      : 'Mehr als die Plätze pro Tag (' + s.maxDayGuests + ' pro Tag): ' + list() + '.');
  }
  return w;
}

/* ---------- Warteliste: Höchstzahl und Reihenfolge ---------- */
/** Hinweis, wenn mit diesen Anmeldungen mehr Personen auf der Warteliste stehen als eingestellt – Admins dürfen das bewusst. */
export async function waitlistWarnings(env: Env, con: ConRow, regIds: string[], lang: Lang = 'de'): Promise<string[]> {
  const { maxWaitlist: max } = await loadRegSettings(env, con);
  if (max === null) return [];
  const n = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM registrants p JOIN registrations g ON g.id = p.registration_id
      WHERE p.con_id = ?1 AND (g.status = 'waitlist' OR g.id IN (SELECT value FROM json_each(?2)))`).bind(con.id, JSON.stringify(regIds)).first<{ n: number }>())?.n || 0;
  return n <= max ? [] : [n === 1 ? tf('Auf der Warteliste steht damit 1 Person, eingestellt sind höchstens {*}.', lang, max) : tf('Auf der Warteliste stehen damit {*} Personen, eingestellt sind höchstens {*}.', lang, n, max)];
}
/**
 * Warteliste umsortieren (nur Admins): { id, before } setzt eine Anmeldung vor eine andere (before = null: ans Ende),
 * { reset: true } sortiert wieder nach Anmeldezeitpunkt. Die Plätze bekommen der Reihe nach die Anmeldezeitpunkte der Wartenden –
 * wer sich später anmeldet, landet so weiter hinten.
 */
export async function waitMove(req: Request, env: Env, con: ConRow) {
  await requireDecider(req, env, con);
  const b = await readBody(req);
  const moved = await guarded(env, con.id, BUSY, async guard => {
    if (b.reset === true) { await env.DB.batch([...guard, env.DB.prepare('UPDATE registrations SET wait_sort = NULL WHERE con_id = ? AND wait_sort IS NOT NULL').bind(con.id)]); return null; }
    const rows = (await env.DB.prepare("SELECT id, ref_no, created_ms FROM registrations WHERE con_id = ? AND status = 'waitlist' ORDER BY COALESCE(wait_sort, created_ms), ref_no")
      .bind(con.id).all<{ id: string; ref_no: number; created_ms: number }>()).results;
    const from = rows.findIndex(r => r.id === b.id);
    if (from < 0) fail(409, 'Diese Anmeldung steht nicht mehr auf der Warteliste. Bitte neu laden.');
    const me = rows[from], rest = rows.filter(r => r !== me), to = b.before == null ? rest.length : rest.findIndex(r => r.id === b.before);
    if (to < 0) fail(409, 'Die Warteliste hat sich inzwischen geändert. Bitte neu laden.');
    const order = [...rest.slice(0, to), me, ...rest.slice(to)], keys = rows.map(r => r.created_ms).sort((x, y) => x - y);
    for (let i = 1; i < keys.length; i++) keys[i] = Math.max(keys[i], keys[i - 1] + 1);
    await env.DB.batch([...guard, env.DB.prepare(`UPDATE registrations SET wait_sort = (SELECT json_extract(j.value, '$[1]') FROM json_each(?1) j WHERE json_extract(j.value, '$[0]') = registrations.id)
      WHERE con_id = ?2 AND status = 'waitlist'`).bind(JSON.stringify(order.map((r, i) => [r.id, r.created_ms === keys[i] ? null : keys[i]])), con.id)]);
    return { ref: refOf((await loadRegSettings(env, con)).refPrefix, me.ref_no), from: from + 1, to: to + 1 };
  });
  if (moved) note(env, moved.ref + ': Platz ' + moved.from + ' → ' + moved.to);
  return json({ ok: true, place: moved?.to ?? null });
}

/* ---------- Zimmer automatisch zuordnen: Vorschlag (nichts wird gespeichert) und Übernehmen ---------- */
interface RoomInfo { id: string; type_id: string; label: string; beds: number; max: number; used: number } // beds = übliche Belegung, max = Betten im Zimmer (von Hand bis hierhin)
/** Zimmerwunsch in Namen zerlegen: „Anna und Ben Becker, Clara“ → [„Anna“, „Ben Becker“, „Clara“]. */
const wishParts = (w: string) => w.split(/[,;/&+]|\bund\b|\bmit\b|\boder\b/i).map(x => x.trim()).filter(x => x.replace(/[^\p{L}]/gu, '').length >= 2);
/**
 * Vorschlag: Wer noch kein Zimmer hat (bestätigt, Übernachtung), kommt in ein Zimmer – Personen derselben Anmeldung und
 * gegenseitig/einseitig gewünschte Zimmerpartner zusammen, in die gebuchte Zimmerart (ohne Zimmerwahl: irgendeine),
 * bevorzugt zu schon eingeteilten Wunschpartnern, sonst in das Zimmer, das am knappsten passt. Wer nicht passt, steht unter „offen“.
 * Zimmeraufteilung innerhalb einer Anmeldung (room_group): gleiche Zahl möglichst zusammen, verschiedene Zahlen nie in ein Zimmer.
 */
export async function roomProposal(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const [s, d, L] = await Promise.all([loadRegSettings(env, con), loadAll(env, con), langOf(req, env)]);
  const tt = (key: string, ...a: (string | number)[]) => tf(key, L, ...a); // Gründe und Hinweise in der Sprache der Oberfläche (Namen bleiben, wie sie sind)
  const SAME = tt('gleiche Anmeldung');
  const status = new Map(d.regs.map(r => [r.id, r.status]));
  const people = d.pers.filter(p => status.get(p.registration_id) === 'confirmed' && p.stay === 'night');
  const used = new Map<string, number>();
  for (const p of d.pers) if (p.lodging_id && status.get(p.registration_id) !== 'cancelled') used.set(p.lodging_id, (used.get(p.lodging_id) || 0) + 1);
  const rooms: RoomInfo[] = d.rooms.map(r => ({ id: r.id, type_id: r.type_id, label: r.label, beds: r.beds, max: r.max_beds, used: used.get(r.id) || 0 })); // Belegung, nicht Bettenzahl
  const full = (p: Per) => p.first_name + ' ' + p.last_name;
  // Namen → Personen (voller Name, Nickname, Vorname + Anfang des Nachnamens, eindeutiger Vorname)
  const k = (x: string) => nameKey(x);
  const firstCount = new Map<string, number>();
  for (const p of people) firstCount.set(k(p.first_name), (firstCount.get(k(p.first_name)) || 0) + 1);
  const find = (part: string): Per[] => {
    const q = k(part);
    return people.filter(p => k(full(p)) === q || (p.nickname && k(p.nickname) === q) || (k(full(p)).startsWith(q) && q.startsWith(k(p.first_name)) && q.length > k(p.first_name).length)
      || (k(p.first_name) === q && firstCount.get(q) === 1));
  };
  // Gruppen (Union-Find): gleiche Anmeldung + Zimmerwünsche
  const parent = new Map(people.map(p => [p.id, p.id]));
  const root = (x: string): string => { let r = x; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(x, r); return r; };
  const join = (a: string, b: string) => { const ra = root(a), rb = root(b); if (ra !== rb) parent.set(ra, rb); };
  // Kind unter 18 mit Aufsichtsperson aus derselben Anmeldung: gehören immer in ein Zimmer („Aufsichtseinheit“)
  const guardianOf = new Map<string, string>(); // Kind → Aufsichtsperson
  for (const kid of people) {
    if (!kid.minor || !kid.guardian.trim()) continue;
    const q = k(kid.guardian), mates = people.filter(x => x.id !== kid.id && x.registration_id === kid.registration_id && !x.minor);
    const hit = mates.filter(x => k(full(x)) === q || (x.nickname && k(x.nickname) === q));
    const one = hit.length ? hit : mates.filter(x => k(x.first_name) === q || (k(full(x)).startsWith(q) && q.startsWith(k(x.first_name))));
    if (one.length === 1) { guardianOf.set(kid.id, one[0].id); }
  }
  // Zimmeraufteilung: wirksam ist beim Kind die Angabe der Aufsichtsperson – die beiden bleiben ohnehin zusammen
  const byId = new Map(people.map(p => [p.id, p]));
  const headOf = (p: Per) => guardianOf.get(p.id) || p.id;
  const groupOf = (p: Per) => byId.get(headOf(p))?.room_group || 0;
  /** „Getrennt“ gewünscht: gleiche Anmeldung, beide mit Angabe, verschiedene Zimmer – so hart wie das Geschlecht. */
  const apart = (a: Per, b: Per) => { if (a.registration_id !== b.registration_id) return false; const x = groupOf(a), y = groupOf(b); return !!x && !!y && x !== y; };
  /** „Zusammen“ gewünscht: gleiche Angabe (Aufsicht und Kind allein zählen nur, wenn beide sie selbst angegeben haben). */
  const together = (a: Per, b: Per) => a.id !== b.id && a.registration_id === b.registration_id && !!groupOf(a) && groupOf(a) === groupOf(b) && (headOf(a) !== headOf(b) || a.room_group === b.room_group);
  // Hat eine Anmeldung zwei oder mehr Zimmer angegeben, schließt sich „egal“ nur dem (bisher) kleinsten an
  const side = new Map<string, number>();
  for (const id of new Set(people.map(p => p.registration_id))) {
    const mine = people.filter(p => p.registration_id === id), size = new Map<number, number>();
    for (const p of mine) if (groupOf(p)) size.set(groupOf(p), (size.get(groupOf(p)) || 0) + 1);
    if (size.size < 2) continue;
    for (const p of mine) if (groupOf(p)) side.set(p.id, groupOf(p));
    for (const p of mine.filter(x => !groupOf(x) && !guardianOf.has(x.id))) {
      const to = [...size].sort((a, b) => a[1] - b[1] || a[0] - b[0])[0][0], unit = mine.filter(x => headOf(x) === p.id);
      for (const x of unit) side.set(x.id, to);
      size.set(to, size.get(to)! + unit.length);
    }
  }
  // Verbindungen mit Gewicht: Aufsicht 6, gemeinsames Zimmer 5, gleiche Anmeldung 3, eigener Wunsch 2, Wunsch eines anderen an mich 1
  const why = new Map<string, string>(), wished = new Map<string, string>(), edges = new Map<string, { id: string; w: number }[]>(people.map(p => [p.id, []]));
  const link = (a: string, b: string, wa: number, wb: number) => { join(a, b); edges.get(a)!.push({ id: b, w: wa }); edges.get(b)!.push({ id: a, w: wb }); };
  const TOGETHER = tt('gemeinsames Zimmer gewünscht'), separated = new Map<string, string>();
  for (const p of people) for (const q of people) if (p.id < q.id && p.registration_id === q.registration_id) {
    if (apart(p, q) || side.get(p.id) !== side.get(q.id)) continue;
    const w = together(p, q) ? 5 : 3;
    link(p.id, q.id, w, w);
    for (const x of [p, q]) if (why.get(x.id) !== TOGETHER) why.set(x.id, w === 5 ? TOGETHER : SAME);
  }
  // wer nur eine Trennung angegeben hat
  for (const p of people) {
    const others = people.filter(q => apart(p, q));
    if (others.length && !people.some(q => together(p, q))) { separated.set(p.id, tt('getrennt von {*} gewünscht', others.map(full).join(', '))); why.set(p.id, separated.get(p.id)!); }
  }
  for (const p of people) for (const part of wishParts(p.roommate_wish || '')) {
    const hits = find(part).filter(q => q.id !== p.id);
    if (hits.length === 1 && !apart(p, hits[0])) { link(p.id, hits[0].id, 2, 1); why.set(p.id, tt('Wunsch: {*}', full(hits[0]))); wished.set(p.id, hits[0].id); if (!why.has(hits[0].id)) { why.set(hits[0].id, tt('Wunsch von {*}', full(p))); wished.set(hits[0].id, p.id); } }
  }
  // Zimmerwunsch nach jemandem, der noch nicht bestätigt ist (Warteliste, noch offen): sein Bett möglichst freihalten und das sagen
  const unconfirmed = d.pers.filter(p => ['waitlist', 'pending'].includes(status.get(p.registration_id) || '') && p.stay === 'night');
  const waitFirst = new Map<string, number>();
  for (const p of unconfirmed) waitFirst.set(k(p.first_name), (waitFirst.get(k(p.first_name)) || 0) + 1);
  const findWaiting = (part: string): Per[] => {
    const q = k(part);
    return unconfirmed.filter(p => k(full(p)) === q || (p.nickname && k(p.nickname) === q) || (k(full(p)).startsWith(q) && q.startsWith(k(p.first_name)) && q.length > k(p.first_name).length)
      || (k(p.first_name) === q && waitFirst.get(q) === 1 && !find(part).length));
  };
  const waiting = new Map<string, Per[]>(); // Person → noch nicht bestätigte Wunschpartner
  for (const p of people) for (const part of wishParts(p.roommate_wish || '')) {
    if (find(part).filter(q => q.id !== p.id).length) continue;
    const hit = findWaiting(part).filter(q => q.id !== p.id);
    if (hit.length === 1) waiting.set(p.id, [...(waiting.get(p.id) || []), hit[0]]);
  }
  for (const [kid, head] of guardianOf) link(kid, head, 6, 6);
  /** Die Aufsichtseinheit, zu der jemand gehört (Aufsichtsperson mit ihren Kindern), sonst nur er selbst – nur aus den Übergebenen. */
  const unitOf = (p: Per, among: Per[]) => {
    const head = guardianOf.get(p.id) || p.id;
    return among.filter(x => x.id === head || guardianOf.get(x.id) === head);
  };
  const groups = new Map<string, Per[]>();
  for (const p of people) { const r = root(p.id); if (!groups.has(r)) groups.set(r, []); groups.get(r)!.push(p); }
  // Verteilen – erst mit Vorliebe „gleiches Rauchen“; bleibt dabei jemand offen, ohne diese Vorliebe noch einmal (Geschlecht geht vor Rauchen)
  const baseRooms = rooms;
  const allocate = (useSmoker: boolean) => {
    const rooms = baseRooms.map(r => ({ ...r }));
    const roomOf = new Map(people.filter(p => p.lodging_id).map(p => [p.id, p.lodging_id!]));
    const free = (r: RoomInfo) => r.beds - r.used;
    // Wer schon in welchem Zimmer ist (für „gleich zu gleich“: Geschlecht vor Rauchen)
    const inRoom = new Map<string, Per[]>(rooms.map(r => [r.id, []]));
    for (const p of d.pers) if (p.lodging_id && status.get(p.registration_id) === 'confirmed' && inRoom.has(p.lodging_id)) inRoom.get(p.lodging_id)!.push(p);
    /** Würde das Zimmer gemischt? Nur gegenüber Personen außerhalb der eigenen Gruppe (Familie, Wunschpartner dürfen gemischt sein); keine Angabe passt zu allem. */
    const mixes = (r: RoomInfo, ps: Per[], key: 'gender' | 'smoker', group: Set<string>, forSort = false) => {
      if (forSort && key === 'smoker' && !useSmoker) return 0;
      const there = new Set(inRoom.get(r.id)!.filter(o => !group.has(o.id)).map(o => o[key]).filter(Boolean));
      if (!there.size) return 0;
      for (const p of ps) if (p[key]) there.add(p[key]);
      return there.size > 1 ? 1 : 0;
    };
    /** Wohnt dort jemand, von dem die Person getrennt sein möchte? */
    const clash = (r: RoomInfo, p: Per) => inRoom.get(r.id)!.some(o => apart(p, o));
    /** Dürfen alle zusammen in dieses Zimmer (auch untereinander keine gewünschte Trennung)? */
    const allowed = (r: RoomInfo, ps: Per[]) => !ps.some(p => clash(r, p) || ps.some(q => apart(p, q)));
    const out: { personId: string; lodgingId: string; reason: string; note?: string }[] = [], open: { personId: string; reason: string }[] = [];
    // große Gruppen zuerst, damit sie zusammen bleiben
    // bei gleicher Größe zuerst Gruppen aus gemeinsamen Anmeldungen (Familien gehören zusammen, Wünsche sind „nur“ Wünsche);
    // danach nach Geschlecht und Rauchen sortiert, damit Gleiche nacheinander drankommen und dieselben Zimmer füllen
    const sameReg = (g: Per[]) => g.length - new Set(g.map(p => p.registration_id)).size;
    const sig = (g: Per[]) => g.map(p => (p.gender || 'z') + (p.smoker || 'z')).sort().join();
    const list = [...groups.values()].map(g => ({ g, todo: g.filter(p => !roomOf.has(p.id)) })).filter(x => x.todo.length)
      .sort((a, b) => b.todo.length - a.todo.length || sameReg(b.todo) - sameReg(a.todo) || sig(a.todo).localeCompare(sig(b.todo)));
    for (const { g, todo } of list) {
      // gebuchte Zimmerart: die häufigste in der Gruppe (ohne Zimmerwahl: egal)
      const counts = new Map<string, number>();
      for (const p of todo) if (p.lodging_type_id) counts.set(p.lodging_type_id, (counts.get(p.lodging_type_id) || 0) + 1);
      const type = s.roomChoice === false ? null : [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
      const ok = (r: RoomInfo) => !type || r.type_id === type;
      const members = new Set(g.map(p => p.id));
      // noch nicht bestätigte Wunschpartner der Gruppe: ihr Bett nach Möglichkeit freihalten (nur eine Vorliebe, nie ein Grund, jemanden offen zu lassen)
      const waits = [...new Set(todo.flatMap(p => (waiting.get(p.id) || []).map(q => q.id)))];
      const waitName = (p: Per) => (waiting.get(p.id) || []).map(full).join(', ');
      const place = (p: Per, r: RoomInfo, reason: string, note = '') => {
        r.used++; roomOf.set(p.id, r.id); inRoom.get(r.id)!.push(p);
        out.push({ personId: p.id, lodgingId: r.id, reason, note: [note, waitName(p) ? tt('Wunsch {*} steht noch auf der Warteliste', waitName(p)) + ' – ' + (r.beds > r.used ? tt('sein Bett bleibt frei') : r.max > r.used ? tt('nur mit Zusatzbett im Zimmer') : tt('das Zimmer ist dann voll')) : ''].filter(Boolean).join(' – ') });
      };
      // Reihenfolge entlang der Verbindungen (Anmeldung, Wunsch): wer direkt zusammengehört, steht nebeneinander und landet beim Aufteilen im selben Zimmer
      const left = new Set(todo.map(p => p.id)), order: Per[] = [];
      while (left.size) {
        const deg = (id: string) => edges.get(id)!.reduce((a, e) => a + e.w, 0);
        const start = todo.filter(p => left.has(p.id)).sort((a, b) => deg(b.id) - deg(a.id) || a.id.localeCompare(b.id))[0], queue = [start.id];
        left.delete(start.id);
        while (queue.length) {
          const id = queue.shift()!; order.push(todo.find(p => p.id === id)!);
          for (const n of edges.get(id)!.slice().sort((a, b) => b.w - a.w || a.id.localeCompare(b.id))) if (left.has(n.id)) { left.delete(n.id); queue.push(n.id); }
        }
      }
      let rest = order;
      // 0a) Aufsichtsperson, deren Kind schon ein Zimmer hat (von Hand eingeteilt): kommt dazu, auch auf ein Zusatzbett – aber nur samt ihren übrigen Kindern
      for (const p of [...rest]) {
        const kid = g.find(x => guardianOf.get(x.id) === p.id && roomOf.has(x.id)), r = kid && rooms.find(x => x.id === roomOf.get(kid.id)), all = rest.filter(x => x === p || guardianOf.get(x.id) === p.id);
        if (!r || r.max - r.used < all.length || !ok(r) || all.some(x => clash(r, x)) || mixes(r, all, 'gender', members)) continue;
        for (const x of all) place(x, r, why.get(x.id) || tt('Aufsichtsperson und Kind bleiben zusammen'), r.used >= r.beds ? tt('{*}/{*} belegt, {*} Betten im Zimmer', r.used + 1, r.beds, r.max) : '');
        rest = rest.filter(x => !all.includes(x));
      }
      // 0) Kind, dessen Aufsichtsperson schon ein Zimmer hat: kommt dazu (auch über die übliche Belegung hinaus, bis zur Bettenzahl im Zimmer)
      for (const kid of rest.filter(x => guardianOf.has(x.id) && roomOf.has(guardianOf.get(x.id)!))) {
        const r = rooms.find(x => x.id === roomOf.get(guardianOf.get(kid.id)!))!;
        if (r.max - r.used > 0 && ok(r) && !clash(r, kid)) { place(kid, r, why.get(kid.id) || tt('bei der Aufsichtsperson'), r.used > r.beds ? tt('Kind bei der Aufsichtsperson ({*}/{*} belegt, {*} Betten im Zimmer)', r.used, r.beds, r.max) : tt('Kind bei der Aufsichtsperson')); rest = rest.filter(x => x.id !== kid.id); }
      }
      // 1) zu schon eingeteilten Gruppenmitgliedern (Wunschpartner im Zimmer) – der Wunsch geht vor
      for (const rid of new Set(g.map(p => roomOf.get(p.id)).filter(Boolean) as string[])) {
        const r = rooms.find(x => x.id === rid)!;
        for (const p of [...rest]) {
          if (free(r) <= 0 || !ok(r)) break;
          if (!rest.includes(p)) continue; // kam schon mit seiner Aufsichtsperson bzw. seinem Kind dazu
          // Aufsichtsperson und Kind nur gemeinsam; gemeinsames Zimmer gewünscht und noch keiner davon hier: nicht einzeln dazusetzen, wenn nicht alle Platz haben
          const unit = unitOf(p, rest), bundle = rest.filter(x => unit.includes(x) || together(p, x));
          const room = unit.length > 1 ? r.max - r.used : free(r); // für ein Kind darf es wie in Schritt 0 ein Zusatzbett sein
          if (clash(r, p) || unit.length > room || (bundle.length > room && !inRoom.get(r.id)!.some(o => together(p, o)))) continue;
          for (const x of unit) place(x, r, why.get(x.id) || tt('zum Wunschpartner'));
          if (unit.length > 1 && r.used > r.beds) for (const x of out.slice(-unit.length)) x.note = [tt('Aufsichtsperson und Kind bleiben zusammen') + ' (' + tt('{*}/{*} belegt, {*} Betten im Zimmer', r.used, r.beds, r.max) + ')', x.note].filter(Boolean).join(' – ');
          rest = rest.filter(x => !unit.includes(x));
        }
      }
      // 2) ganze Gruppe in ein Zimmer: nie gemischtes Geschlecht, möglichst gleiches Rauchen, dann das knappste
      const fit = rooms.filter(r => ok(r) && free(r) >= rest.length && !mixes(r, rest, 'gender', members) && allowed(r, rest))
        .sort((a, b) => (free(a) < rest.length + waits.length ? 1 : 0) - (free(b) < rest.length + waits.length ? 1 : 0)
          || mixes(a, rest, 'smoker', members, true) - mixes(b, rest, 'smoker', members, true) || free(a) - free(b) || a.used - b.used || a.max - b.max)[0]; // bei Gleichstand das kleinere Zimmer: Familienzimmer bleiben für Familien frei
      if (rest.length && fit) {
        const note = mixes(fit, rest, 'smoker', members) ? ' ' + tt('(Rauchen gemischt, kein passendes Zimmer frei)') : '';
        for (const p of rest) place(p, fit, (why.get(p.id) || (rest.length > 1 ? tt('zusammen') : tt('freies Bett'))) + note);
        rest = [];
      }
      // 2b) Familie (eine Anmeldung mit Kind unter 18), die über die übliche Belegung hinausgeht: ein Zimmer, in das sie
      // zusammen passt (bis zur Bettenzahl im Zimmer, am liebsten leer) – die Orga sieht den Hinweis „3/2 belegt, 5 Betten im Zimmer“
      // Familie: eine Anmeldung mit Kind, bei der außer Aufsichtsperson(en) und Kindern höchstens noch eine weitere Person dabei ist (sonst: vermutlich Freunde, die getrennt wohnen können)
      const kernel = new Set(rest.filter(p => p.minor || [...guardianOf.values()].includes(p.id)).map(p => p.id));
      const fam = rest.length > 1 && new Set(rest.map(p => p.registration_id)).size === 1 && rest.some(p => p.minor) && rest.filter(p => !kernel.has(p.id)).length <= 1;
      if (fam) {
        const famFit = rooms.filter(r => ok(r) && r.max - r.used >= rest.length && !mixes(r, rest, 'gender', members) && allowed(r, rest))
          .sort((a, b) => (a.used > 0 ? 1 : 0) - (b.used > 0 ? 1 : 0) || b.max - a.max || mixes(a, rest, 'smoker', members, true) - mixes(b, rest, 'smoker', members, true))[0]; // am liebsten ein leeres Familienzimmer (die meisten Betten)
        if (famFit) {
          for (const p of rest) place(p, famFit, why.get(p.id) || tt('zusammen'));
          const o = out.slice(-rest.length), n = famFit.used;
          for (const x of o) x.note = [(n > famFit.beds ? tt('Familienzimmer: {*}/{*} belegt, {*} Betten im Zimmer', n, famFit.beds, famFit.max) : tt('Familie zusammen')), x.note].filter(Boolean).join(' – ');
          rest = [];
        }
      }
      // 3) sonst aufteilen, je Person: kein gemischtes Geschlecht, möglichst gleiches Rauchen, Zimmer mit den meisten freien Betten zuerst
      // (das angefangene Zimmer erst füllen, damit direkt Verbundene zusammenbleiben)
      const skipped: Per[] = [];
      let cur: RoomInfo | undefined;
      const done = new Set<string>();
      // Wer sich ein gemeinsames Zimmer wünscht, kommt zuerst dran (die größten Wünsche voran)
      const wanted = (p: Per) => rest.filter(x => together(p, x)).length;
      for (const p of [...rest].sort((a, b) => wanted(b) - wanted(a))) {
        if (done.has(p.id)) continue;
        // alle mit demselben Wunsch (samt Aufsicht und Kind) als Einheit in ein Zimmer mit genug freien Betten – sonst einzeln
        const bundle = rest.filter(x => !done.has(x.id) && (x.id === p.id || together(p, x)));
        const all = rest.filter(x => !done.has(x.id) && bundle.some(y => headOf(x) === headOf(y)));
        if (bundle.length > 1 && all.length > unitOf(p, rest).length) {
          const can = (x: RoomInfo) => ok(x) && free(x) >= all.length && !mixes(x, all, 'gender', members) && allowed(x, all);
          const r = cur && can(cur) ? cur : rooms.filter(can).sort((a, b) => mixes(a, all, 'smoker', members, true) - mixes(b, all, 'smoker', members, true) || free(a) - free(b) || a.max - b.max)[0];
          if (r) {
            cur = r;
            for (const x of all) { done.add(x.id); place(x, r, why.get(x.id) || tt('zusammen')); }
            continue;
          }
        }
        const u = unitOf(p, rest).filter(x => !done.has(x.id));
        for (const x of u) done.add(x.id);
        if (u.length > 1) {
          // Aufsichtsperson mit Kind/Kindern: nie trennen – erst in ein Zimmer mit genug freien Betten, sonst bis zur Bettenzahl im Zimmer
          const can = (x: RoomInfo, cap: number) => ok(x) && cap >= u.length && !mixes(x, u, 'gender', members) && allowed(x, u);
          let r = cur && can(cur, free(cur)) ? cur : rooms.filter(x => can(x, free(x)))
            .sort((a, b) => mixes(a, u, 'smoker', members, true) - mixes(b, u, 'smoker', members, true) || free(b) - free(a) || a.max - b.max)[0];
          if (!r) r = rooms.filter(x => can(x, x.max - x.used)).sort((a, b) => a.used - b.used || b.max - a.max)[0];
          if (r) {
            cur = r;
            for (const x of u) place(x, r, why.get(x.id) ? why.get(x.id) + ' – ' + tt('Gruppe passte in kein Zimmer zusammen') : tt('freies Bett'), tt('Aufsichtsperson und Kind bleiben zusammen'));
            if (r.used > r.beds) for (const x of out.slice(-u.length)) x.note += ' (' + tt('{*}/{*} belegt, {*} Betten im Zimmer', r.used, r.beds, r.max) + ')';
          } else skipped.push(...u);
          continue;
        }
        // Allein untergebracht: die selbst gebuchte Zimmerart, nicht die der Gruppe – außer direkt Verbundene sind schon im angefangenen Zimmer
        const own = (x: RoomInfo) => s.roomChoice === false || !p.lodging_type_id ? ok(x) : x.type_id === p.lodging_type_id;
        const linked = (x: RoomInfo) => inRoom.get(x.id)!.some(o => edges.get(p.id)!.some(e => e.id === o.id));
        const r = cur && free(cur) > 0 && !mixes(cur, [p], 'gender', members) && !clash(cur, p) && (own(cur) || linked(cur)) ? cur : rooms.filter(x => own(x) && free(x) > 0 && !mixes(x, [p], 'gender', members) && !clash(x, p))
          .sort((a, b) => mixes(a, [p], 'smoker', members, true) - mixes(b, [p], 'smoker', members, true) || free(b) - free(a) || a.max - b.max)[0];
        cur = r || cur;
        if (r) place(p, r, (why.get(p.id) ? why.get(p.id) + ' – ' + tt('Gruppe passte in kein Zimmer zusammen') : tt('freies Bett')) + (mixes(r, [p], 'smoker', members) ? ' ' + tt('(Rauchen gemischt)') : ''), '');
        else skipped.push(p);
      }
      const typeName = type ? '„' + (d.types.find(t => t.id === type)?.name || tt('der Zimmerart')) + '“' : '';
      for (const p of skipped) {
        const anyBed = rooms.some(x => ok(x) && free(x) > 0);
        // Lag es an der gewünschten Trennung? Dann die Namen derer nennen, in deren Zimmern sonst Platz wäre
        const u = unitOf(p, skipped);
        const blockers = [...new Set(rooms.filter(x => ok(x) && (u.length > 1 ? x.max - x.used >= u.length : free(x) > 0) && !mixes(x, u, 'gender', members))
          .flatMap(x => inRoom.get(x.id)!.filter(o => u.some(q => apart(q, o)))).map(full))];
        if (blockers.length) { open.push({ personId: p.id, reason: tt('möchte nicht mit {*} in ein Zimmer, sonst ist kein passendes Bett frei. Bitte von Hand entscheiden', blockers.join(', ')) }); continue; }
        open.push({ personId: p.id, reason: anyBed ? (typeName ? tt('freie Betten nur in Zimmern mit anderem Geschlecht ({*}), bitte von Hand entscheiden', typeName) : tt('freie Betten nur in Zimmern mit anderem Geschlecht, bitte von Hand entscheiden'))
          : (typeName ? tt('kein freies Bett mehr in {*}', typeName) : tt('kein freies Bett mehr')) });
      }
    }
    return { out, open };
  };
  let res = allocate(true);
  if (res.open.length) { const alt = allocate(false); if (alt.open.length < res.open.length) res = alt; }
  const { out, open } = res;
  // „gleiche Anmeldung“ unterscheidbar machen: mit wem (im selben Zimmer) und welche Anmeldenummer
  const regNo = new Map(d.regs.map(r => [r.id, refOf(s.refPrefix, r.ref_no)]));
  const roomNow = new Map(people.filter(p => p.lodging_id).map(p => [p.id, p.lodging_id!]));
  for (const x of out) roomNow.set(x.personId, x.lodgingId);
  for (const x of out) {
    const p = byId.get(x.personId)!;
    if (why.get(p.id) === separated.get(p.id) && separated.has(p.id)) x.reason = why.get(p.id)!; // ohne „Gruppe passte nicht“: die Trennung war gewollt
    // gemeinsames Zimmer: wer ist wirklich dabei, wer fehlt?
    const wishedFor = people.filter(q => together(p, q)), missing = wishedFor.filter(q => roomNow.get(q.id) !== x.lodgingId);
    const missed = missing.length ? tt('gemeinsames Zimmer gewünscht, passte aber nicht: ohne {*}', missing.map(full).join(', ')) : '';
    if (why.get(p.id) === TOGETHER) x.reason = missed || tt('gemeinsames Zimmer gewünscht mit {*}', wishedFor.map(full).join(', '));
    else if (missed) x.reason += ' – ' + missed;
    if (why.get(p.id) !== SAME) continue;
    const mates = people.filter(q => q.id !== p.id && q.registration_id === p.registration_id && side.get(q.id) === side.get(p.id) && !apart(p, q));
    const here = mates.filter(q => roomNow.get(q.id) === x.lodgingId).map(full), split = here.length < mates.length;
    x.reason = tt('gleiche Anmeldung {*}', regNo.get(p.registration_id)!) + (here.length ? ' ' + tt('mit {*}', here.join(', ')) : '') + (split ? ' – ' + (here.length ? tt('Gruppe passte nicht in ein Zimmer') : tt('Gruppe passte nicht in ein Zimmer, hier ohne die Übrigen der Anmeldung')) : '');
  }
  const typeOf = new Map(rooms.map(r => [r.id, r.type_id])), typeTxt = (id: string) => d.types.find(x => x.id === id)?.name || '';
  for (const x of out) {
    const p = byId.get(x.personId)!, mate = wished.get(p.id);
    // Wunschpartner in einem anderen Zimmer: nicht so tun, als wäre der Wunsch erfüllt
    if (mate && why.get(p.id) !== SAME && roomNow.get(mate) !== x.lodgingId) x.reason = tt('Zimmerwunsch nicht erfüllt: {*} kommt in ein anderes Zimmer', full(byId.get(mate)!));
    if (s.roomChoice !== false && p.lodging_type_id && typeOf.get(x.lodgingId) !== p.lodging_type_id) x.note = [tt('Achtung, gebucht ist {*}', typeTxt(p.lodging_type_id)), x.note].filter(Boolean).join(' – ');
  }
  for (const x of out) { if (x.note) x.reason += ' – ' + x.note; delete x.note; } // Hinweise (Familienzimmer, Wunschpartner auf der Warteliste) hinter den Grund
  return json({ proposal: out, open });
}
/** Vorschau vor einer Zusage: Hinweise, wenn die ausgewählten Anmeldungen die Plätze überschreiten würden. */
export async function capacityPreview(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const ids = (await readBody(req)).ids;
  return json({ warnings: await capacityWarnings(env, con, Array.isArray(ids) ? ids.map(String).slice(0, 1000) : []) });
}
/** Vorschlag (ggf. von der Orga geändert) übernehmen: alles oder nichts, Betten je Zimmer werden geprüft. */
export async function roomApply(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), items = Array.isArray(b.assignments) ? b.assignments as Record<string, unknown>[] : [];
  if (!items.length) fail(400, 'Nichts zu übernehmen.');
  if (items.length > 1000) fail(400, 'Zu viele auf einmal.');
  return guarded(env, con.id, BUSY, async guard => {
    const d = await loadAll(env, con), status = new Map(d.regs.map(r => [r.id, r.status]));
    const byId = new Map(d.pers.map(p => [p.id, p])), rooms = new Map(d.rooms.map(r => [r.id, r]));
    const next = new Map(d.pers.filter(p => status.get(p.registration_id) !== 'cancelled').map(p => [p.id, p.lodging_id]));
    for (const it of items) {
      const p = byId.get(String(it.personId ?? '')), room = it.lodgingId ? String(it.lodgingId) : null;
      if (!p || status.get(p.registration_id) !== 'confirmed' || p.stay !== 'night') fail(409, 'Eine Person ist nicht (mehr) bestätigt oder kein Übernachtungsgast. Bitte neu laden.');
      if (room && !rooms.has(room)) fail(404, 'Ein Zimmer gibt es nicht mehr. Bitte neu laden.');
      next.set(p!.id, room);
    }
    const count = new Map<string, number>();
    for (const r of next.values()) if (r) count.set(r, (count.get(r) || 0) + 1);
    for (const [r, n] of count) { const x = rooms.get(r)!; if (n > x.max_beds) fail(409, 'Zimmer „' + x.label + '“ hätte ' + n + ' Personen, aber nur ' + x.max_beds + (x.max_beds === 1 ? ' Bett' : ' Betten') + '.'); }
    const above = [...count].filter(([r, n]) => n > rooms.get(r)!.beds).map(([r, n]) => rooms.get(r)!.label + ' (' + n + ' statt ' + rooms.get(r)!.beds + ')');
    await env.DB.batch([...guard, ...items.map(it => env.DB.prepare('UPDATE registrants SET lodging_id = ? WHERE id = ? AND con_id = ?').bind(it.lodgingId ? String(it.lodgingId) : null, String(it.personId), con.id))]);
    return json({ ok: true, changed: items.length, warnings: above.length ? ['Über der üblichen Belegung: ' + above.join(', ') + '.'] : [] });
  });
}

/** Vor Ort: angekommen ja/nein. */
/** Orga: Antwort auf die Essensfrage bei der Anmeldung setzen (true/false) oder entfernen (null) – unabhängig von Stichtagen. */
export async function personMeal(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const p = await perRow(env, con, id), b = await readBody(req), slot = String(b.slotId ?? '');
  const meal = await env.DB.prepare('SELECT s.day, s.meal FROM meal_slots s JOIN meal_polls m ON m.id = s.poll_id WHERE s.id = ? AND m.con_id = ? AND m.signup = 1').bind(slot, con.id).first<{ day: string; meal: string }>();
  if (!meal) return fail(404, 'Diese Mahlzeit gibt es nicht (mehr).');
  const a = JSON.parse(p.meal_answers || '{}') as Record<string, boolean>;
  if (b.value === true || b.value === false) a[slot] = b.value; else delete a[slot];
  const update = env.DB.prepare('UPDATE registrants SET meal_answers = ?, meal_answers_at = ? WHERE id = ?').bind(JSON.stringify(a), stampAnswers(a, p), p.id);
  if (b.value === true) await update.run();
  else await env.DB.batch([update, env.DB.prepare('DELETE FROM cook_entries WHERE con_id = ? AND who = ? AND day = ? AND meal = ?')
    .bind(con.id, 'r:' + p.id, meal.day, meal.meal), bump(env, con.id)]);
  return json({ ok: true });
}
/** Admin: eine Allergie-Angabe löschen (z. B. Spaßeinträge) – aus der Anmeldung oder einem Hinweis in einer Essensabfrage. */
export async function deleteAllergy(req: Request, env: Env, con: ConRow) {
  if (!(await requireOrga(req, env, con)).admin) fail(403, 'Allergie-Angaben löscht nur ein Admin.');
  const b = await readBody(req), id = String(b.id ?? '');
  if (b.kind === 'poll') {
    const r = await env.DB.prepare(`UPDATE meal_entries SET note = '' WHERE poll_id = ? AND person_id = ? AND poll_id IN (SELECT id FROM meal_polls WHERE con_id = ?)`)
      .bind(String(b.poll ?? ''), id, con.id).run();
    if (!r.meta.changes) fail(404, 'Diesen Hinweis gibt es nicht mehr.');
  } else {
    const p = await perRow(env, con, id);
    await env.DB.prepare("UPDATE registrants SET allergies = '' WHERE id = ?").bind(p.id).run();
  }
  return json({ ok: true });
}
/** Admin: eine Allergie-Angabe berichtigen (falsch geschrieben, falsch erkannt, Name darin). was: der Text, den der Admin vor sich hatte – eine neuere Angabe der Person wird nie überschrieben. */
export async function changeAllergy(req: Request, env: Env, con: ConRow) {
  if (!(await requireOrga(req, env, con)).admin) fail(403, 'Allergie-Angaben ändert nur ein Admin.');
  const b = await readBody(req), id = String(b.id ?? ''), poll = b.kind === 'poll', was = String(b.was ?? '').trim();
  const text = poll ? line(b.text, 120, 'die Allergie-Angabe', false) : multiline(b.text, 300);
  if (!text) fail(400, 'Bitte die Allergie-Angabe eingeben. Zum Entfernen gibt es „Löschen“.');
  const r = poll
    ? await env.DB.prepare('UPDATE meal_entries SET note = ? WHERE poll_id = ? AND person_id = ? AND TRIM(note) = ? AND poll_id IN (SELECT id FROM meal_polls WHERE con_id = ?)').bind(text, String(b.poll ?? ''), id, was, con.id).run()
    : await env.DB.prepare('UPDATE registrants SET allergies = ? WHERE id = ? AND TRIM(allergies) = ?').bind(text, (await perRow(env, con, id)).id, was).run();
  if (!r.meta.changes) fail(409, 'Diese Angabe wurde inzwischen geändert oder gelöscht. Bitte neu laden.');
  return json({ ok: true });
}
export const GENDER: Record<string, string> = { m: 'männlich', w: 'weiblich', d: 'divers' }, SMOKER: Record<string, string> = { nein: 'Nichtraucher', ja: 'Raucher' };
/** Orga: Geschlecht, Rauchen und Tarif einer Person nachtragen oder ändern (z. B. bei älteren Anmeldungen ohne Angabe).
 *  Ein anderer Tarif rechnet den Betrag der Anmeldung neu (wie beim Ändern durch die Person) – außer bei von Hand festgelegtem Betrag; Helfer zahlen weiter nichts. */
export async function personFacts(req: Request, env: Env, con: ConRow, id: string) {
  const who = await requireOrga(req, env, con);
  const p = await perRow(env, con, id), b = await readBody(req), lang = await langOf(req, env);
  const gender = b.gender === undefined ? p.gender : String(b.gender), smoker = b.smoker === undefined ? p.smoker : String(b.smoker);
  if (!['', 'm', 'w', 'd'].includes(gender)) fail(400, 'Geschlecht: ungültige Auswahl.');
  if (!['', 'nein', 'ja'].includes(smoker)) fail(400, 'Rauchen: ungültige Auswahl.');
  if (b.tariffId === undefined || String(b.tariffId) === (p.tariff_id || '')) {
    await env.DB.prepare('UPDATE registrants SET gender = ?, smoker = ? WHERE id = ?').bind(gender, smoker, p.id).run();
    return json({ ok: true });
  }
  if (!who.admin) fail(403, PRICE_ADMIN_MSG); // der Tarif ändert den Preis
  const s = await loadRegSettings(env, con), tariffId = String(b.tariffId);
  if (tariffId && !(s.tariffs || []).some(t => t.id === tariffId)) fail(400, 'Diesen Tarif gibt es nicht (mehr).');
  // Tarif und Betrag in einem Schritt – sonst rechnet ein gleichzeitiger Helfer-Wechsel mit dem alten Stand
  const r = await guarded(env, con.id, BUSY, async guard => {
    const now = await perRow(env, con, id), reg = await regRow(env, con, now.registration_id);
    const [types, pers] = await Promise.all([typesOf(env, con), env.DB.prepare('SELECT * FROM registrants WHERE registration_id = ? ORDER BY sort').bind(reg.id).all<PersonRow>()]);
    const persons = pers.results.map(x => x.id === now.id ? { ...toIn(x), tariffId, kept: undefined } : toIn(x));
    const { total, waived } = costOf(s, new Map(types.map(t => [t.id, t])), persons);
    const fixed = reg.amount_override, before = fixed ?? reg.amount, after = fixed ?? total, warnings: string[] = [];
    if (s.payment !== false && before !== after) {
      const inv = await invoiceOf(env, con, reg.id), paid = reg.paid_ms ? reg.paid_amount ?? before : 0;
      if (inv) warnings.push(tf('Es gibt schon die Rechnung {*} mit dem alten Betrag. Bitte stornieren und neu ausstellen.', lang, inv));
      if (paid > after) warnings.push(tf('Schon bezahlt: {*}. Das sind {*} zu viel.', lang, euroL(paid, lang), euroL(paid - after, lang)));
    }
    await env.DB.batch([...guard,
      env.DB.prepare('UPDATE registrants SET gender = ?, smoker = ?, tariff_id = ?, cost_kept = NULL WHERE id = ?').bind(gender, smoker, tariffId, now.id),
      env.DB.prepare('UPDATE registrations SET amount = ?, waived = ?, agreed = NULL, updated_ms = ? WHERE id = ?').bind(total, waived, Math.max(Date.now(), reg.updated_ms + 1), reg.id),
      ...(reg.paid_ms ? await taxHold(env, con, { reg: { id: reg.id, amount: total, amount_override: fixed, waived, agreed: null, persons } }) : [])]);
    return { before, after, fixed: fixed !== null, warnings };
  });
  if (r.before !== r.after) note(env, 'Betrag: ' + euroL(r.before) + ' → ' + euroL(r.after));
  return json({ ok: true, amountText: euroL(r.after, lang), fixed: r.fixed, changed: r.before !== r.after, warnings: r.warnings });
}
export async function checkIn(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const b = await readBody(req);
  return guarded(env, con.id, BUSY, async guard => {
    const p = await perRow(env, con, id), on = b.in !== false;
    await env.DB.batch([...guard, env.DB.prepare('UPDATE registrants SET checked_in_ms = ? WHERE id = ?').bind(on ? (p.checked_in_ms || Date.now()) : null, p.id)]);
    return json({ ok: true });
  });
}

/* ---------- Küche: Essen je Tag und Mahlzeit ---------- */
/** Admin: genau nach An- und Abreise zählen oder in vollen Tagen. */
export async function setKitchenCount(req: Request, env: Env, con: ConRow) {
  if (!(await requireOrga(req, env, con)).admin) fail(403, 'Wie die Küche zählt, stellt nur ein Admin ein.');
  const b = await readBody(req); if (typeof b.full !== 'boolean') fail(400, 'Bitte wählen, wie gezählt werden soll.');
  if (b.full && !(await loadRegSettings(env, con)).meals.offered) fail(409, 'Volle Tage zählen geht nur, wenn die Anmeldung Essen anbietet.');
  await env.DB.batch([env.DB.prepare(`UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.mealCount', ?) WHERE id = ?`).bind(b.full ? 'days' : 'exact', con.id), bump(env, con.id)]);
  return json({ ok: true, fullDays: b.full });
}
/** Orga: Zählung für die Küche. */
export async function kitchen(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const lang = await langOf(req, env), d = await kitchenData(env, con, lang);
  // plain: Wortlaut mit verdeckten Namen und Kontaktdaten, für den Ausdruck ohne Namen und zur Kontrolle vor dem Weitergeben
  return json({ ...d, stampMs: Date.now(), allergies: d.allergies.map(({ words, ...a }) => ({ ...a, plain: hideNames(a.text, words, t('[verdeckt: bitte bei der Orga nachfragen]', lang), t('[Kontakt]', lang)) as string })) });
}
/** Zählung aus der Anmeldung (bestätigt, mit Essen) und den Rückfragen auf der Pinnwand; jede Person zählt je Mahlzeit höchstens einmal, ihre neueste Antwort gilt. words: Namen der Person, um sie im Freitext zu verdecken. */
export async function kitchenData(env: Env, con: ConRow, lang: Lang) {
  const [s, d] = await Promise.all([loadRegSettings(env, con), loadAll(env, con)]);
  const plan = mealPlanOf(con), offered = (day: string, m: KMeal) => (plan[day] || []).includes(m), mode = countMode(con), full = s.meals.offered && mode !== 'exact', byHand = s.meals.offered && mode === 'days';
  /**
   * total = reg − off − moved + plus. reg: isst laut Anmeldung (samt ihrer Essensfrage), off: auf der Pinnwand abgemeldet, moved: isst laut Rückfrage etwas anderes,
   * plus: kommt nur durch die Pinnwand dazu. no: hat schon bei der Anmeldung „Nein“ gesagt, open: dort noch keine Antwort (zählt mit).
   */
  type Sum = { total: number; normal: number; veg: number; vegan: number };
  type Cell = Sum & { reg: number; off: number; moved: number; plus: number; no: number; open: number };
  const zero: Cell = { total: 0, normal: 0, veg: 0, vegan: 0, reg: 0, off: 0, moved: 0, plus: 0, no: 0, open: 0 };
  const cells = new Map<string, Cell>(), eating = new Map<string, Set<string>>(), eaters = new Set<string>();
  const cell = (k: string) => { if (!cells.has(k)) cells.set(k, { ...zero }); return cells.get(k)!; };
  const count = (c: Sum, diet: string) => { c.total++; c[diet === 'veg' || diet === 'vegan' ? diet : 'normal']++; };
  const add = (key: string, diet: string, who: string) => { eaters.add(who); if (!eating.has(key)) eating.set(key, new Set()); eating.get(key)!.add(who); count(cell(key), diet); };
  const status = new Map(d.regs.map(r => [r.id, r.status]));
  // Essensfrage bei der Anmeldung: welche Mahlzeiten sie betrifft und was jemand dazu gesagt hat (eine Zusage genügt)
  const sq = await signupPolls(env, con, true), slotOf = new Map(sq.flatMap(q => q.slots.map(x => [x.id, x] as const)));
  const slotMeals = (sl: { day: string; meal: string }) => sl.meal === 'ganztag' ? KITCHEN_MEALS.filter(m => offered(sl.day, m)) : [sl.meal as KMeal];
  const asked = new Set([...slotOf.values()].flatMap(sl => slotMeals(sl).map(m => sl.day + '|' + m)));
  const said = (p: { meal_answers: string; meal_answers_at?: string }) => {
    const out = new Map<string, { yes: boolean; at: number }>(), at = JSON.parse(p.meal_answers_at || '{}') as Record<string, number>;
    for (const [id, yes] of Object.entries(JSON.parse(p.meal_answers || '{}') as Record<string, boolean>)) {
      const sl = slotOf.get(id); if (!sl) continue;
      for (const m of slotMeals(sl)) { const key = sl.day + '|' + m, old = out.get(key); out.set(key, { yes: !!old?.yes || yes, at: Math.max(old?.at || 0, at[id] || 0) }); }
    }
    return out;
  };
  const mealsFor = (p: { stay: string; days: string }) => mealsOfStay(con, { stay: p.stay, days: JSON.parse(p.days || '[]') }, offered);
  // Rückfragen auf der Pinnwand: Die neueste Antwort gilt, auch gegenüber der Anmeldung. Solche ohne festgelegte Art zählen wie früher: gar nicht, wenn volle Tage von Hand gewählt sind
  const answers = await boardAnswers(env, con), choices = answers.filter(a => a.yes);
  const board = verdicts(answers.filter(a => a.kind || !byHand), slotMeals);
  /** Ernährungsform einer Zusage: die gewählte. Bietet die Rückfrage die Form aus der Anmeldung gar nicht an, bleibt es bei der aus der Anmeldung. */
  const dietOf = (a: Answer, reg: string | null) => reg === null || reg === 'normal' || a.diets.split(',').includes(reg) ? a.diet : reg;
  const regDiet = new Map<string, string>();
  for (const p of d.pers) {
    if (status.get(p.registration_id) !== 'confirmed') continue;
    const rule = s.meals.offered ? mealRule(s, p.stay as 'day' | 'night') : 'none', eats = rule === 'required' || (rule === 'optional' && !!p.meals);
    const own = new Set(eats ? mealsFor(p).map(([day, m]) => day + '|' + m) : []), ans = said(p), who = p.person_id || p.id, diet = s.meals.offered ? p.diet : 'normal';
    for (const key of own) if (asked.has(key) && !ans.has(key)) cell(key).open++;
    for (const [key, x] of ans) { if (x.yes) own.add(key); else if (own.delete(key)) cell(key).no++; }
    const mine = p.person_id && board.get(p.person_id) || new Map<string, Verdict>();
    for (const [key, v] of mine) if ((ans.get(key)?.at || 0) > v.a.at) mine.delete(key); // danach in der Anmeldung geändert
    if (p.person_id) regDiet.set(p.person_id, diet);
    for (const key of own) {
      const v = mine.get(key); cell(key).reg++;
      if (!v || v.how === 'in') add(key, v && v.a.kind ? dietOf(v.a, diet) : diet, who);
      else cell(key)[v.how === 'out' ? 'off' : 'moved']++;
    }
    for (const [key, v] of mine) if (v.how === 'in' && !own.has(key)) { cell(key).plus++; add(key, dietOf(v.a, s.meals.offered ? diet : null), who); }
  }
  for (const [person, mine] of board) if (!regDiet.has(person)) for (const [key, v] of mine) if (v.how === 'in') { cell(key).plus++; add(key, v.a.diet, person); }
  // „Stattdessen“ und „zusätzlich“: eigene Zahlen je Rückfrage und Mahlzeit. Bei „stattdessen“ zählt nur, wessen neueste Antwort das ist
  const extras = new Map<string, Sum & { who: Set<string> }>();
  for (const a of choices) {
    if (a.kind !== 'statt' && a.kind !== 'extra') continue;
    if (a.kind === 'statt') { const ms = slotMeals(a); if (ms.length && !ms.some(m => board.get(a.person_id)?.get(a.day + '|' + m)?.a === a)) continue; }
    if (!extras.has(a.slot_id)) extras.set(a.slot_id, { total: 0, normal: 0, veg: 0, vegan: 0, who: new Set() });
    const x = extras.get(a.slot_id)!; count(x, dietOf(a, regDiet.get(a.person_id) ?? null)); x.who.add(a.person_id); eaters.add(a.person_id);
  }
  const { results: extraSlots } = await env.DB.prepare(`SELECT s.id, s.day, s.meal, m.title, m.kind FROM meal_slots s JOIN meal_polls m ON m.id = s.poll_id
     WHERE m.con_id = ? AND m.active = 1 AND m.signup = 0 AND m.kind IN ('statt', 'extra') ORDER BY m.created_ms`).bind(con.id).all<{ id: string; day: string; meal: string; title: string; kind: string }>();
  // Volle Tage von Hand gewählt: Wer nur in einer Rückfrage ohne festgelegte Art steht, fehlt in der Zählung – das nennt die Oberfläche
  const pollOnly = byHand ? new Set(choices.filter(c => !c.kind).map(c => c.person_id).filter(w => !eaters.has(w))).size : 0;
  // Allergien: aus bestätigten Anmeldungen und aus Hinweisen in aktiven Essensabfragen – für die Küche gut sichtbar
  const loc = dateLocale(lang), longCon = Date.parse(con.last_day) - Date.parse(con.first_day) >= 7 * 864e5,
    wd = (x: string) => new Date(x + 'T12:00:00Z').toLocaleDateString(loc, { weekday: 'short', ...(longCon ? { day: 'numeric', month: 'numeric' } as const : {}), timeZone: 'UTC' }); // über eine Woche: Wochentage kommen doppelt vor
  const DI: Record<string, string> = { veg: t('vegetarisch', lang), vegan: t('vegan', lang) };
  /** Tage, an denen jemand laut Essensabfrage mitisst (nur Anzeige; der Ausdruck nimmt info). */
  const pollDays = (person: string, poll?: string) => [...new Set(choices.filter(c => c.person_id === person && (!poll || c.poll_id === poll)).map(c => c.day))].sort().map(wd).join(', ');
  const allergies: { who: string; eats: boolean; words: string[]; when?: string; name: string; text: string; info: string; ref: { kind: 'reg' | 'poll'; id: string; poll?: string } }[] = [];
  for (const p of d.pers) {
    if (status.get(p.registration_id) !== 'confirmed' || noAllergy(p.allergies)) continue;
    const days: string[] = JSON.parse(p.days || '[]');
    allergies.push({ who: p.person_id || p.id, eats: eaters.has(p.person_id || p.id), words: d.pers.filter(x => x.registration_id === p.registration_id).flatMap(x => [x.first_name, x.last_name, x.nickname || '']).flatMap(x => x.split(/[\s-]+/)), name: p.first_name + ' ' + p.last_name + (p.nickname ? ' (' + p.nickname + ')' : ''), text: p.allergies.trim(),
      info: [p.stay === 'night' ? t('Übernachtung', lang) : t('Tagesgast', lang), days.length ? days.map(wd).join(', ') : '',
        s.meals.offered ? (p.meals || mealRule(s, p.stay as 'day' | 'night') === 'required' ? t('mit Essen', lang) : t('ohne Essen', lang)) : '', DI[p.diet] || ''].filter(Boolean).join(' · '),
      ref: { kind: 'reg', id: p.id } });
  }
  const { results: notes } = await env.DB.prepare(`SELECT p.name, e.note, e.poll_id, e.person_id FROM meal_entries e JOIN meal_polls m ON m.id = e.poll_id JOIN people p ON p.id = e.person_id
     WHERE m.con_id = ? AND m.active = 1 AND trim(e.note) != ''`).bind(con.id).all<{ name: string; note: string; poll_id: string; person_id: string }>();
  for (const n of notes) if (!noAllergy(n.note)) allergies.push({ who: n.person_id, eats: eaters.has(n.person_id), words: n.name.split(/[\s-]+/), when: pollDays(n.person_id, n.poll_id), name: n.name, text: n.note.trim(), info: t('Hinweis aus einer Rückfrage zum Essen', lang), ref: { kind: 'poll', id: n.person_id, poll: n.poll_id } });
  allergies.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  // Vegetarisch / vegan mit Namen (Anmeldung mit Essen und aktive Essensabfragen), damit die Küche weiß, für wen
  const diets: { who: string; name: string; diet: 'veg' | 'vegan'; info: string; when?: string }[] = [];
  const dietKey = new Set<string>();
  for (const p of d.pers) {
    if (status.get(p.registration_id) !== 'confirmed' || (p.diet !== 'veg' && p.diet !== 'vegan')) continue;
    if (s.meals.offered && !(p.meals || mealRule(s, p.stay as 'day' | 'night') === 'required')) continue;
    const days: string[] = JSON.parse(p.days || '[]');
    diets.push({ who: p.person_id || p.id, name: p.first_name + ' ' + p.last_name + (p.nickname ? ' (' + p.nickname + ')' : ''), diet: p.diet, info: (p.stay === 'night' ? t('Übernachtung', lang) : t('Tagesgast', lang)) + (days.length ? ' · ' + days.map(wd).join(', ') : '') });
    if (p.person_id) dietKey.add(p.person_id);
  }
  const { results: pollDiets } = await env.DB.prepare(`SELECT DISTINCT p.id, p.name, e.diet FROM meal_entries e JOIN meal_polls m ON m.id = e.poll_id JOIN people p ON p.id = e.person_id
     WHERE m.con_id = ? AND m.active = 1 AND e.diet IN ('veg', 'vegan')`).bind(con.id).all<{ id: string; name: string; diet: 'veg' | 'vegan' }>();
  for (const x of pollDiets) if (!dietKey.has(x.id) && eaters.has(x.id)) diets.push({ who: x.id, name: x.name, diet: x.diet, when: pollDays(x.id), info: t('aus einer Rückfrage zum Essen', lang) });
  diets.sort((a, b) => a.diet.localeCompare(b.diet) || a.name.localeCompare(b.name, 'de'));
  // special: wer mit Allergie oder vegetarisch/vegan bei genau dieser Mahlzeit mitisst (Kennungen wie in allergies/diets)
  const marked = new Set([...allergies, ...diets].map(x => x.who));
  return {
    planSet: !!(settingsOf(con) as unknown as { mealPlan?: unknown }).mealPlan, regMeals: s.meals.offered, fullDays: full, pollOnly, eaters: eaters.size, allergies, diets,
    days: range(con).days.map(x => ({ date: x.date, meals: KITCHEN_MEALS.map(m => ({ meal: m, offered: offered(x.date, m), ...(cells.get(x.date + '|' + m) || zero),
      special: [...(eating.get(x.date + '|' + m) || [])].filter(w => marked.has(w)) })),
      extras: extraSlots.filter(e => e.day === x.date).map(e => { const n = extras.get(e.id); return { id: e.id, title: e.title, meal: e.meal, kind: e.kind, total: n?.total || 0, normal: n?.normal || 0, veg: n?.veg || 0, vegan: n?.vegan || 0,
        special: [...(n?.who || [])].filter(w => marked.has(w)) }; }) })),
  };
}

/** Orga: angemeldete Person mit einer Pinnwand-Person verknüpfen (personId) oder lösen (null). */
export async function linkBoard(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const p = await perRow(env, con, id), want = (await readBody(req)).personId;
  if (want === null || want === '') {
    await env.DB.prepare('UPDATE registrants SET person_id = NULL WHERE id = ?').bind(p.id).run();
    return json({ ok: true });
  }
  const b = await env.DB.prepare('SELECT id, name FROM people WHERE id = ? AND con_id = ?').bind(String(want), con.id).first<{ id: string; name: string }>();
  if (!b) return fail(404, 'Diese Pinnwand-Person gibt es nicht (mehr).');
  const other = await env.DB.prepare('SELECT first_name, last_name FROM registrants WHERE person_id = ? AND id != ?').bind(b.id, p.id).first<{ first_name: string; last_name: string }>();
  if (other) fail(409, '„' + b.name + '“ ist schon mit ' + other.first_name + ' ' + other.last_name + ' verknüpft.');
  await env.DB.prepare('UPDATE registrants SET person_id = ? WHERE id = ?').bind(b.id, p.id).run();
  return json({ ok: true });
}

/** CSV für Haus, Küche, Kasse (Semikolon, UTF-8 mit BOM – öffnet sich in Excel direkt richtig). */
export async function regCsv(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const [s, d] = await Promise.all([loadRegSettings(env, con), loadAll(env, con)]);
  const reg = new Map(d.regs.map(r => [r.id, r])), typeName = new Map(d.types.map(t => [t.id, t.name])), roomLabel = new Map(d.rooms.map(r => [r.id, r.label]));
  const ST: Record<string, string> = { pending: 'zu entscheiden', confirmed: 'Platz zugesagt', waitlist: 'Warteliste', ghost: 'geghostet', cancelled: 'storniert' };
  const qSlots = (await signupPolls(env, con, false)).flatMap(q => q.slots.map(x => ({ id: x.id, label: q.title + ': ' + x.label })));
  const DI: Record<string, string> = { normal: '', veg: 'vegetarisch', vegan: 'vegan' };
  const esc = (v: unknown) => { let t = String(v ?? ''); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const ways = d.pers.some(p => p.pay_way);
  const rows = [['Nummer', 'Status', 'Angemeldet am', 'Vorname', 'Nachname', 'Nickname', 'E-Mail', 'Art', 'Tage/Nächte', 'Zimmerart', 'Zimmer', 'Essen', 'Ernährung', 'Allergien',
    'Zimmerwunsch', 'Zimmeraufteilung', 'Geschlecht', 'Rauchen', ...(s.tariffs?.length || d.pers.some(p => p.tariff_id) ? ['Tarif'] : []), ...(ways ? ['Zahlungsart'] : []), ...qSlots.map(x => x.label), 'Unter 18', 'Aufsichtsperson', 'Helfer (ohne Kosten)', 'Betrag Anmeldung (' + currency() + ')', 'Bezahlt', 'Bemerkung', 'Orga-Bemerkung', 'Einladungen ok']];
  for (const p of d.pers) {
    const r = reg.get(p.registration_id)!, first = p.sort === 0;
    rows.push([refOf(s.refPrefix, r.ref_no), ST[r.status] || r.status, whenText(r.created_ms, con.time_zone), p.first_name, p.last_name, p.nickname, p.email || (first ? r.email : ''),
      p.stay === 'night' ? 'Übernachtung' : 'Tagesgast', JSON.parse(p.days).join(', '), p.lodging_type_id ? typeName.get(p.lodging_type_id) || '' : '', p.lodging_id ? roomLabel.get(p.lodging_id) || '' : '',
      p.meals ? 'ja' : 'nein', DI[p.diet] ?? p.diet, p.allergies, p.roommate_wish, p.room_group ? String.fromCharCode(64 + p.room_group) : '', GENDER[p.gender] || '', SMOKER[p.smoker] || '', ...(s.tariffs?.length || d.pers.some(p => p.tariff_id) ? [p.tariff_id ? (s.tariffs || []).find(t => t.id === p.tariff_id)?.label || '(gelöschter Tarif)' : ''] : []), ...(ways ? [first ? wayName(p.pay_way, 'de') : ''] : []), ...qSlots.map(x => { const v = (JSON.parse(p.meal_answers || '{}') as Record<string, boolean>)[x.id]; return v === true ? 'ja' : v === false ? 'nein' : ''; }), p.minor ? 'ja' : '', p.guardian, p.helper ? 'ja' : '',
      first ? ((r.amount_override ?? r.amount) / 100).toFixed(2).replace('.', ',') : '', first ? (r.paid_ms ? (openAmount(r) ? 'teilweise' : 'ja') : 'nein') : '', first ? r.note : '', first ? r.orga_note : '', first ? (r.invite_ok ? 'ja' : 'nein') : '']);
  }
  const csv = '﻿' + rows.map(r => r.map(esc).join(';')).join('\r\n') + '\r\n';
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="anmeldungen-' + con.slug + '.csv"', 'cache-control': 'no-store' } });
}
