import type { Env } from './env';
import { accountsOfCon, kickAccess, revokeAccessStmts } from './accounts';
import { mailCfg as mailReady } from './mail';
import { ApiError, json, readBody } from './http';
import { type ConRow, range, requireOrga, settingsOf } from './con';
import { multiline } from './rules';
import { randomToken, sha256Hex } from './crypto';
import { mailBudget, mailCfg, sendMail } from './mail';
import { datePlus, whenText } from './tz';
import { cents, euro, loadRegSettings, mealRule } from './registration';

/**
 * Phase 9c: Anmeldungen verwalten (nur Orga) – Liste mit Summen, Status (Nachrücken wählt die Orga, Ghosten),
 * bezahlt, Betrag festsetzen, Orga-Bemerkung, Zimmer zuweisen, Check-in, löschen, CSV.
 */
const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };
const STATUS = ['pending', 'confirmed', 'waitlist', 'ghost', 'cancelled'] as const;

interface Reg { id: string; ref_no: number; email: string; status: string; note: string; orga_note: string; amount: number; amount_override: number | null;
  paid_ms: number | null; paid_amount: number | null; invite_ok: number; created_ms: number; updated_ms: number; status_ms: number; access_sent_ms?: number | null; helper?: number }
interface Per { id: string; registration_id: string; sort: number; first_name: string; last_name: string; nickname: string; email: string | null; stay: string; days: string;
  lodging_type_id: string | null; lodging_id: string | null; meals: number; diet: string; allergies: string; roommate_wish: string; checked_in_ms: number | null; person_id: string | null; minor: number; guardian: string }

async function loadAll(env: Env, con: ConRow) {
  const [regs, pers, types, rooms, board] = await Promise.all([
    env.DB.prepare("SELECT * FROM registrations WHERE con_id = ? AND status != 'purged' ORDER BY created_ms").bind(con.id).all<Reg>(),
    env.DB.prepare("SELECT p.* FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.con_id = ? AND g.status != 'purged' ORDER BY p.registration_id, p.sort").bind(con.id).all<Per>(),
    env.DB.prepare('SELECT id, name, short, beds, sort FROM lodging_types WHERE con_id = ? ORDER BY sort, name').bind(con.id).all<{ id: string; name: string; short: string; beds: number; sort: number }>(),
    env.DB.prepare('SELECT id, type_id, label, sort FROM lodgings WHERE con_id = ? ORDER BY sort').bind(con.id).all<{ id: string; type_id: string; label: string; sort: number }>(),
    env.DB.prepare('SELECT id, name, nickname FROM people WHERE con_id = ?').bind(con.id).all<{ id: string; name: string; nickname: string }>(),
  ]);
  return { regs: regs.results, pers: pers.results, types: types.results, rooms: rooms.results, board: board.results };
}
const refOf = (prefix: string, n: number) => (prefix ? prefix + '-' : '') + String(n).padStart(4, '0');

/** Orga: alle Anmeldungen mit Personen, Zimmern und Summen. */
export async function regList(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const [s, d, accts] = await Promise.all([loadRegSettings(env, con), loadAll(env, con), accountsOfCon(env, con.id)]);
  const statusOf = new Map(d.regs.map(r => [r.id, r.status]));
  const typeName = new Map(d.types.map(t => [t.id, t.name])), roomLabel = new Map(d.rooms.map(r => [r.id, r.label]));
  const boardName = new Map(d.board.map(b => [b.id, b.name + (b.nickname ? ' (' + b.nickname + ')' : '')]));
  const byReg = new Map<string, Per[]>();
  for (const p of d.pers) { if (!byReg.has(p.registration_id)) byReg.set(p.registration_id, []); byReg.get(p.registration_id)!.push(p); }
  const person = (p: Per) => ({
    id: p.id, firstName: p.first_name, lastName: p.last_name, nickname: p.nickname, email: p.email, stay: p.stay, days: JSON.parse(p.days || '[]'),
    lodgingTypeId: p.lodging_type_id, typeName: p.lodging_type_id ? typeName.get(p.lodging_type_id) || '' : '', lodgingId: p.lodging_id, roomLabel: p.lodging_id ? roomLabel.get(p.lodging_id) || '' : '',
    meals: !!p.meals, diet: p.diet, allergies: p.allergies, roommateWish: p.roommate_wish, checkedInMs: p.checked_in_ms, minor: !!p.minor, guardian: p.guardian || '',
    board: p.person_id ? boardName.get(p.person_id) || null : null, boardId: p.person_id,
    account: accts.get(p.id) || null,
  });
  const registrations = d.regs.map(r => ({
    id: r.id, ref: refOf(s.refPrefix, r.ref_no), refNo: r.ref_no, email: r.email, status: r.status, statusMs: r.status_ms, createdMs: r.created_ms, updatedMs: r.updated_ms,
    note: r.note, orgaNote: r.orga_note, amount: r.amount_override ?? r.amount, amountCalc: r.amount, amountOverride: r.amount_override,
    paidMs: r.paid_ms, paidAmount: r.paid_amount, inviteOk: !!r.invite_ok, helper: !!r.helper, persons: (byReg.get(r.id) || []).map(person),
    accessMs: r.access_sent_ms && r.access_sent_ms > 1 ? r.access_sent_ms : null, accessLegacy: r.access_sent_ms === 1,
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
    refPrefix: s.refPrefix, maxPeople: s.maxPeople, days, nights, timeZone: con.time_zone, conName: con.name, mailReady: !!(await mailReady(env)),
    accessOpen: d.regs.filter(x => x.access_sent_ms === 1 && x.status === 'confirmed' && (x.paid_ms !== null || (x.amount_override ?? x.amount) === 0)).length, // gelöschte haben 2
    registrations,
    lodgingTypes: d.types.map(t => ({ id: t.id, name: t.name, short: t.short, beds: t.beds, booked: booked.get(t.id) || 0,
      rooms: d.rooms.filter(x => x.type_id === t.id).map(x => ({ id: x.id, label: x.label, used: used.get(x.id) || 0 })) })),
    summary: {
      persons: { pending: persons('pending'), confirmed: persons('confirmed'), waitlist: persons('waitlist'), ghost: persons('ghost'), cancelled: persons('cancelled') },
      perNight, perDay,
      meals: { total: conf.filter(p => p.meals).length, veg: conf.filter(p => p.meals && p.diet === 'veg').length, vegan: conf.filter(p => p.meals && p.diet === 'vegan').length },
      noRoom: conf.filter(p => p.stay === 'night' && !p.lodging_id).length,
      checkedIn: conf.filter(p => p.checked_in_ms).length,
      money: { due, paid, open: due - paid, openCount: confRegs.filter(x => !x.paid_ms && (x.amount_override ?? x.amount) > 0).length },
      helpers: d.pers.filter(p => statusOf.get(p.registration_id) === 'confirmed' && d.regs.find(x => x.id === p.registration_id)?.helper).length,
      allergies: conf.filter(p => p.allergies.trim()).length,
    },
  });
}

async function regRow(env: Env, con: ConRow, id: string) {
  return (await env.DB.prepare("SELECT * FROM registrations WHERE id = ? AND con_id = ? AND status != 'purged'").bind(id, con.id).first<Reg>()) || fail(404, 'Diese Anmeldung gibt es nicht mehr.');
}

/** Mail an die Person, wenn sie nachrückt – mit neuem Link (der alte gilt dann nicht mehr). */
async function promotedMail(env: Env, con: ConRow, reg: Reg, origin: string) {
  if (!(await mailCfg(env)) || (await mailBudget(env)) <= 0) return false;
  const s = await loadRegSettings(env, con), token = randomToken();
  // eigener Mail-Link: der Link auf dem Gerät der Anmeldung bleibt gültig
  await env.DB.prepare('UPDATE registrations SET mail_token_hash = ? WHERE id = ?').bind(await sha256Hex(token), reg.id).run();
  const first = (await env.DB.prepare('SELECT first_name FROM registrants WHERE registration_id = ? ORDER BY sort LIMIT 1').bind(reg.id).first<{ first_name: string }>())?.first_name || '';
  const amount = reg.amount_override ?? reg.amount, ref = refOf(s.refPrefix, reg.ref_no);
  const body = 'Hallo ' + first + ',\n\ngute Nachricht: ' + (reg.status === 'pending' ? 'Du bist bei „' + con.name + '“ dabei' : 'Für „' + con.name + '“ ist ein Platz frei geworden – du bist jetzt angemeldet') + ' (' + ref + ').' +
    (reg.helper ? '\n\nAls Helfer bist du kostenlos dabei – du musst nichts überweisen.' : '') +
    (amount > 0 ? '\n\nBetrag: ' + euro(amount) + '\nVerwendungszweck: ' + ref + (s.paymentText ? '\n\n' + s.paymentText : '') : '') +
    '\n\nDeine Anmeldung ansehen oder ändern:\n' + origin + '/c/' + con.slug + '/anmeldung#t=' + token + '\n\nDiesen Link bitte nicht weitergeben.';
  try { await sendMail(env, reg.email, 'Du bist dabei – ' + con.name, body); return true; } catch (e) { console.error('mail', e); return false; }
}

/** Orga ändert eine Anmeldung: Status, bezahlt, Betrag, Bemerkung. Nachrücken nur hier – nie automatisch. */
export async function regUpdate(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const reg = await regRow(env, con, id), b = await readBody(req), now = Date.now(), stmts: D1PreparedStatement[] = [], warnings: string[] = [];
  let mailed: boolean | null = null;
  if (b.status !== undefined && b.status !== reg.status) {
    const st = String(b.status);
    if (!(STATUS as readonly string[]).includes(st)) fail(400, 'Ungültiger Status.');
    stmts.push(env.DB.prepare('UPDATE registrations SET status = ?, status_ms = ?, updated_ms = ? WHERE id = ?').bind(st, now, now, reg.id));
    if (st !== 'confirmed') stmts.push(env.DB.prepare('UPDATE registrants SET lodging_id = NULL WHERE registration_id = ?').bind(reg.id)); // Zimmer werden frei
    if (st === 'cancelled') stmts.push(...revokeAccessStmts(env, reg.id)); // Pinnwand-Zugang dieser Con endet, das Konto bleibt
    if (st === 'confirmed') {
      // Hinweis, wenn die Höchstzahl oder Betten überschritten werden – die Orga darf das bewusst
      const s = await loadRegSettings(env, con);
      const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.con_id = ? AND g.status = 'confirmed'`).bind(con.id).first<{ n: number }>();
      const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM registrants WHERE registration_id = ?').bind(reg.id).first<{ n: number }>();
      if (s.maxPeople !== null && (n?.n || 0) + (mine?.n || 0) > s.maxPeople) warnings.push('Damit sind es mehr Teilnehmende als die Höchstzahl (' + s.maxPeople + ').');
      const over = await env.DB.prepare(`SELECT t.name, t.beds * (SELECT COUNT(*) FROM lodgings l WHERE l.type_id = t.id) AS cap,
          (SELECT COUNT(*) FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.lodging_type_id = t.id AND p.stay = 'night' AND (g.status = 'confirmed' OR g.id = ?2)) AS used
        FROM lodging_types t WHERE t.con_id = ?1`).bind(con.id, reg.id).all<{ name: string; cap: number; used: number }>();
      for (const o of over.results) if (o.used > o.cap) warnings.push('„' + o.name + '“ ist damit überbucht (' + o.used + ' von ' + o.cap + ' Betten).');
    }
  }
  if (b.orgaNote !== undefined) stmts.push(env.DB.prepare('UPDATE registrations SET orga_note = ? WHERE id = ?').bind(multiline(b.orgaNote, 2000), reg.id));
  if (b.helper !== undefined) stmts.push(env.DB.prepare('UPDATE registrations SET helper = ?, amount_override = ?, updated_ms = ? WHERE id = ?').bind(b.helper ? 1 : 0, b.helper ? 0 : null, now, reg.id)); // Helfer: kostenlos
  else if (b.amountOverride !== undefined) stmts.push(env.DB.prepare('UPDATE registrations SET amount_override = ? WHERE id = ?').bind(b.amountOverride === null || b.amountOverride === '' ? null : cents(b.amountOverride, 'Betrag'), reg.id));
  if (b.paid !== undefined) {
    const amt = b.paidAmount === undefined || b.paidAmount === null || b.paidAmount === '' ? null : cents(b.paidAmount, 'Bezahlter Betrag');
    stmts.push(b.paid ? env.DB.prepare('UPDATE registrations SET paid_ms = ?, paid_amount = ? WHERE id = ?').bind(reg.paid_ms || now, amt, reg.id)
      : env.DB.prepare('UPDATE registrations SET paid_ms = NULL, paid_amount = NULL WHERE id = ?').bind(reg.id));
  }
  if (!stmts.length) fail(400, 'Nichts zu ändern.');
  await env.DB.batch(stmts);
  if (b.status === 'confirmed' && reg.status !== 'confirmed' && b.notify !== false) mailed = await promotedMail(env, con, reg, new URL(req.url).origin);
  await kickAccess(env, new URL(req.url).origin); // bestätigt + bezahlt → Zugangs-Mail
  return json({ ok: true, warnings, mailed });
}

/** Spam oder Testeintrag endgültig entfernen. */
export async function regDelete(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const reg = await regRow(env, con, id);
  if (String((await readBody(req)).confirm ?? '') !== String(reg.ref_no)) fail(400, 'Zum Löschen bitte die Nummer der Anmeldung bestätigen.');
  await env.DB.batch([...revokeAccessStmts(env, reg.id), env.DB.prepare('DELETE FROM registrants WHERE registration_id = ?').bind(reg.id), env.DB.prepare('DELETE FROM registrations WHERE id = ?').bind(reg.id)]);
  return json({ ok: true });
}

async function perRow(env: Env, con: ConRow, id: string) {
  return (await env.DB.prepare('SELECT p.*, g.status FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.id = ? AND p.con_id = ?').bind(id, con.id)
    .first<Per & { status: string }>()) || fail(404, 'Diese Person gibt es nicht mehr.');
}

/** Zimmer zuweisen (oder mit null freigeben). Nur bestätigte Übernachtungsgäste; ein Zimmer hat so viele Plätze wie Betten. */
export async function assignRoom(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const p = await perRow(env, con, id), b = await readBody(req), room = b.lodgingId ? String(b.lodgingId) : null;
  if (room) {
    if (p.status !== 'confirmed') fail(409, 'Zimmer gibt es nur für bestätigte Anmeldungen.');
    if (p.stay !== 'night') fail(409, 'Tagesgäste bekommen kein Zimmer.');
    const r = await env.DB.prepare('SELECT l.id, l.label, l.type_id, t.beds, t.name FROM lodgings l JOIN lodging_types t ON t.id = l.type_id WHERE l.id = ? AND l.con_id = ?').bind(room, con.id)
      .first<{ id: string; label: string; type_id: string; beds: number; name: string }>() || fail(404, 'Dieses Zimmer gibt es nicht mehr.');
    const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.lodging_id = ? AND g.status != 'cancelled' AND p.id != ?`)
      .bind(room, p.id).first<{ n: number }>();
    if ((n?.n || 0) >= r!.beds) fail(409, 'Zimmer „' + r!.label + '“ ist schon voll (' + r!.beds + (r!.beds === 1 ? ' Bett' : ' Betten') + ').');
    const warn = p.lodging_type_id && p.lodging_type_id !== r!.type_id ? ['Gebucht war eine andere Zimmerart – der Betrag ändert sich dadurch nicht.'] : [];
    await env.DB.prepare('UPDATE registrants SET lodging_id = ? WHERE id = ?').bind(room, p.id).run();
    return json({ ok: true, warnings: warn });
  }
  await env.DB.prepare('UPDATE registrants SET lodging_id = NULL WHERE id = ?').bind(p.id).run();
  return json({ ok: true, warnings: [] });
}

/** Vor Ort: angekommen ja/nein. */
export async function checkIn(req: Request, env: Env, con: ConRow, id: string) {
  await requireOrga(req, env, con);
  const p = await perRow(env, con, id), on = (await readBody(req)).in !== false;
  await env.DB.prepare('UPDATE registrants SET checked_in_ms = ? WHERE id = ?').bind(on ? (p.checked_in_ms || Date.now()) : null, p.id).run();
  return json({ ok: true });
}

/* ---------- Küche: Essen je Tag und Mahlzeit ---------- */
export const KITCHEN_MEALS = ['fruehstueck', 'mittag', 'abend'] as const;
type KMeal = typeof KITCHEN_MEALS[number];
/**
 * Welche Mahlzeiten eine angemeldete Person mit Essen bekommt (nur angebotene):
 *  - Tagesgast: alle Mahlzeiten seiner Tage;
 *  - Übernachtung: Abendessen am Anreisetag, an vollen Tagen alle, Frühstück am Abreisetag.
 */
export function coveredMeals(p: { stay: string; days: string[] }, offered: (d: string, m: KMeal) => boolean): [string, KMeal][] {
  const out: [string, KMeal][] = [];
  if (p.stay !== 'night') { for (const d of p.days) for (const m of KITCHEN_MEALS) if (offered(d, m)) out.push([d, m]); return out; }
  const nights = new Set(p.days), all = [...new Set([...p.days, ...p.days.map(d => datePlus(d, 1))])].sort();
  for (const d of all) {
    const here = nights.has(d), before = nights.has(datePlus(d, -1));
    const ms: KMeal[] = here && before ? [...KITCHEN_MEALS] : here ? ['abend'] : before ? ['fruehstueck'] : [];
    for (const m of ms) if (offered(d, m)) out.push([d, m]);
  }
  return out;
}
/** Orga: Zählung für die Küche – aus der Anmeldung (bestätigt, mit Essen) plus aktive Essensabfragen, ohne doppelt zu zählen. */
export async function kitchen(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const [s, d] = await Promise.all([loadRegSettings(env, con), loadAll(env, con)]);
  const plan = (settingsOf(con) as unknown as { mealPlan?: Record<string, string[]> | null }).mealPlan || null;
  const offered = (day: string, m: KMeal) => !plan || (plan[day] || []).includes(m);
  type Cell = { total: number; normal: number; veg: number; vegan: number; poll: number };
  const cells = new Map<string, Cell>(), covered = new Set<string>();
  const add = (day: string, m: string, diet: string, poll: boolean) => {
    const k = day + '|' + m; if (!cells.has(k)) cells.set(k, { total: 0, normal: 0, veg: 0, vegan: 0, poll: 0 });
    const c = cells.get(k)!; c.total++; c[(diet === 'veg' || diet === 'vegan' ? diet : 'normal') as 'normal' | 'veg' | 'vegan']++; if (poll) c.poll++;
  };
  const status = new Map(d.regs.map(r => [r.id, r.status]));
  if (s.meals.offered) for (const p of d.pers) {
    if (status.get(p.registration_id) !== 'confirmed') continue;
    const rule = mealRule(s, p.stay as 'day' | 'night');
    if (!(rule === 'required' || (rule === 'optional' && p.meals))) continue;
    for (const [day, m] of coveredMeals({ stay: p.stay, days: JSON.parse(p.days || '[]') }, offered)) {
      add(day, m, p.diet, false);
      if (p.person_id) covered.add(p.person_id + '|' + day + '|' + m);
    }
  }
  const { results: choices } = await env.DB.prepare(
    `SELECT s.day, s.meal, c.person_id, coalesce(e.diet, 'normal') AS diet FROM meal_choices c JOIN meal_slots s ON s.id = c.slot_id
     JOIN meal_polls m ON m.id = s.poll_id LEFT JOIN meal_entries e ON e.poll_id = s.poll_id AND e.person_id = c.person_id
     WHERE m.con_id = ? AND m.active = 1`).bind(con.id).all<{ day: string; meal: string; person_id: string; diet: string }>();
  for (const c of choices) {
    const ms = c.meal === 'ganztag' ? KITCHEN_MEALS.filter(m => offered(c.day, m)) : [c.meal as KMeal];
    for (const m of ms) if (!covered.has(c.person_id + '|' + c.day + '|' + m)) add(c.day, m, c.diet, true);
  }
  const zero = { total: 0, normal: 0, veg: 0, vegan: 0, poll: 0 };
  // Allergien: aus bestätigten Anmeldungen und aus Hinweisen in aktiven Essensabfragen – für die Küche gut sichtbar
  const DI: Record<string, string> = { veg: 'vegetarisch', vegan: 'vegan' };
  const allergies: { name: string; text: string; info: string }[] = [];
  for (const p of d.pers) {
    if (status.get(p.registration_id) !== 'confirmed' || !p.allergies.trim()) continue;
    const days: string[] = JSON.parse(p.days || '[]');
    allergies.push({ name: p.first_name + ' ' + p.last_name + (p.nickname ? ' (' + p.nickname + ')' : ''), text: p.allergies.trim(),
      info: [p.stay === 'night' ? 'Übernachtung' : 'Tagesgast', days.length ? days.map(x => new Date(x + 'T12:00:00Z').toLocaleDateString('de-DE', { weekday: 'short', timeZone: 'UTC' })).join(', ') : '',
        s.meals.offered ? (p.meals || mealRule(s, p.stay as 'day' | 'night') === 'required' ? 'mit Essen' : 'ohne Essen') : '', DI[p.diet] || ''].filter(Boolean).join(' · ') });
  }
  const { results: notes } = await env.DB.prepare(`SELECT p.name, e.note FROM meal_entries e JOIN meal_polls m ON m.id = e.poll_id JOIN people p ON p.id = e.person_id
     WHERE m.con_id = ? AND m.active = 1 AND trim(e.note) != ''`).bind(con.id).all<{ name: string; note: string }>();
  for (const n of notes) allergies.push({ name: n.name, text: n.note.trim(), info: 'Hinweis aus der Essensabfrage' });
  allergies.sort((a, b) => a.name.localeCompare(b.name, 'de'));
  // Vegetarisch / vegan mit Namen (Anmeldung mit Essen und aktive Essensabfragen), damit die Küche weiß, für wen
  const diets: { name: string; diet: 'veg' | 'vegan'; info: string }[] = [];
  const dietKey = new Set<string>();
  for (const p of d.pers) {
    if (status.get(p.registration_id) !== 'confirmed' || (p.diet !== 'veg' && p.diet !== 'vegan')) continue;
    if (s.meals.offered && !(p.meals || mealRule(s, p.stay as 'day' | 'night') === 'required')) continue;
    const days: string[] = JSON.parse(p.days || '[]');
    diets.push({ name: p.first_name + ' ' + p.last_name + (p.nickname ? ' (' + p.nickname + ')' : ''), diet: p.diet, info: (p.stay === 'night' ? 'Übernachtung' : 'Tagesgast') + (days.length ? ' · ' + days.map(x => new Date(x + 'T12:00:00Z').toLocaleDateString('de-DE', { weekday: 'short', timeZone: 'UTC' })).join(', ') : '') });
    if (p.person_id) dietKey.add(p.person_id);
  }
  const { results: pollDiets } = await env.DB.prepare(`SELECT DISTINCT p.id, p.name, e.diet FROM meal_entries e JOIN meal_polls m ON m.id = e.poll_id JOIN people p ON p.id = e.person_id
     WHERE m.con_id = ? AND m.active = 1 AND e.diet IN ('veg', 'vegan')`).bind(con.id).all<{ id: string; name: string; diet: 'veg' | 'vegan' }>();
  for (const x of pollDiets) if (!dietKey.has(x.id)) diets.push({ name: x.name, diet: x.diet, info: 'aus der Essensabfrage' });
  diets.sort((a, b) => a.diet.localeCompare(b.diet) || a.name.localeCompare(b.name, 'de'));
  return json({
    planSet: !!plan, regMeals: s.meals.offered, allergies, diets,
    days: range(con).days.map(x => ({ date: x.date, meals: KITCHEN_MEALS.map(m => ({ meal: m, offered: offered(x.date, m), ...(cells.get(x.date + '|' + m) || zero) })) })),
  });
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
  const ST: Record<string, string> = { confirmed: 'angemeldet', waitlist: 'Warteliste', ghost: 'geghostet', cancelled: 'storniert' };
  const DI: Record<string, string> = { normal: '', veg: 'vegetarisch', vegan: 'vegan' };
  const esc = (v: unknown) => { let t = String(v ?? ''); if (/^[=+\-@]/.test(t)) t = "'" + t; return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const rows = [['Nummer', 'Status', 'Angemeldet am', 'Vorname', 'Nachname', 'Nickname', 'E-Mail', 'Art', 'Tage/Nächte', 'Zimmerart', 'Zimmer', 'Essen', 'Ernährung', 'Allergien',
    'Zimmerwunsch', 'Unter 18', 'Aufsichtsperson', 'Helfer (ohne Kosten)', 'Betrag Anmeldung', 'Bezahlt', 'Bemerkung', 'Orga-Bemerkung', 'Einladungen ok']];
  for (const p of d.pers) {
    const r = reg.get(p.registration_id)!, first = p.sort === 0;
    rows.push([refOf(s.refPrefix, r.ref_no), ST[r.status] || r.status, whenText(r.created_ms, con.time_zone), p.first_name, p.last_name, p.nickname, p.email || (first ? r.email : ''),
      p.stay === 'night' ? 'Übernachtung' : 'Tagesgast', JSON.parse(p.days).join(', '), p.lodging_type_id ? typeName.get(p.lodging_type_id) || '' : '', p.lodging_id ? roomLabel.get(p.lodging_id) || '' : '',
      p.meals ? 'ja' : 'nein', DI[p.diet] ?? p.diet, p.allergies, p.roommate_wish, p.minor ? 'ja' : '', p.guardian, r.helper ? 'ja' : '',
      first ? ((r.amount_override ?? r.amount) / 100).toFixed(2).replace('.', ',') : '', first ? (r.paid_ms ? 'ja' : 'nein') : '', first ? r.note : '', first ? r.orga_note : '', first ? (r.invite_ok ? 'ja' : 'nein') : '']);
  }
  const csv = '﻿' + rows.map(r => r.map(esc).join(';')).join('\r\n') + '\r\n';
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="anmeldungen-' + con.slug + '.csv"', 'cache-control': 'no-store' } });
}
