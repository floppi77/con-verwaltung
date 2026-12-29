import { wayName } from '../../zahlwege';
import { billingOf } from '../rechnung/billing';
import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, requireOrga } from '../../con';
import { mailBudget, mailCfg, sendMail } from '../../mail';
import { conDate, refNo, withTexts } from '../../textvars';
import { euro, loadRegSettings } from './registration';
import { GENDER, SMOKER } from './regadmin';
import { MEALS, signupPolls } from '../essen/meals';
import { type Lang, defaultLang, keep } from '../../i18n/i18n';
import { plain } from '../../richtext';
import { matchKey } from '../konten/accounts';
import { dateLocale } from '../../land';

/*
 * Datenauskunft nach Art. 15 DSGVO: alles, was die Con-Verwaltung zu einer Person gespeichert hat, als Text –
 * erst als Vorschau für den Admin, dann per Mail an eine Adresse, die zur Anmeldung gehört.
 *  - An die Anmelde-Adresse: die ganze Anmeldung (die Person sieht sie ohnehin unter „Meine Anmeldung“),
 *    dazu Pinnwand und Konto für sich und für Begleitpersonen ohne eigene E-Mail-Adresse.
 *  - An die eigene Adresse einer Begleitperson: nur deren Angaben, Pinnwand und Konto.
 *  - Selbst angefordert (selbstauskunft.ts): nur genau eine Person – E-Mail-Adresse und Name müssen beide passen.
 * Immer gilt: Konten nur, wenn ihre eigene Adresse die Empfänger-Adresse ist, und Pinnwand-Einträge nur zu solchen Konten oder ohne
 * Konto. Eine Anmeldung kann mit einem Konto verknüpft sein, das jemand anderem gehört (gleicher Name, später geänderte Adresse).
 * Nie dabei: Prüfwerte von Passwort und PIN, Zwei-Faktor-Schlüssel, persönliche Links, Push-Schlüssel und
 * Nachrichten anderer (von empfangenen Nachrichten nur die Anzahl).
 */

const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
const MAX_MSG = 300; // je Art höchstens so viele eigene Nachrichten im Wortlaut
const ST: Record<string, string> = { pending: 'eingegangen (noch keine Zusage)', confirmed: 'angemeldet', waitlist: 'Warteliste', ghost: 'geghostet', cancelled: 'storniert' };
const DI: Record<string, string> = { normal: 'normal', veg: 'vegetarisch', vegan: 'vegan' };

interface Reg { billing?: string; id: string; con_id: string; ref_no: number; email: string; status: string; note: string; orga_note: string; amount: number; amount_override: number | null;
  paid_ms: number | null; paid_amount: number | null; invite_ok: number; consent_ms: number | null; created_ms: number; helper: number; refund_ms: number | null; refund_amount: number | null }
interface Person { id: string; registration_id: string; con_id: string; sort: number; first_name: string; last_name: string; nickname: string; email: string | null; stay: string; days: string;
  lodging_type_id: string | null; lodging_id: string | null; meals: number; diet: string; allergies: string; roommate_wish: string; room_group: number; person_id: string | null; checked_in_ms: number | null;
  minor: number; guardian: string; account_id: string | null; gender: string; smoker: string; meal_answers: string; username_wish: string; tariff_id: string; pay_way: string; helper: number }

const all = async <T>(env: Env, sql: string, ...v: unknown[]) => (await env.DB.prepare(sql).bind(...v).all<T>()).results;
/** 2027-01-05 → 5.1.2027 */
const dd = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) ? +d.slice(8) + '.' + +d.slice(5, 7) + '.' + d.slice(0, 4) : d;
/** Von Menschen Geschriebenes (Namen, Nachrichten, Notizen): bleibt in der englischen Mail unübersetzt. */
const own = (v: unknown) => (v === null || v === undefined || v === '' ? '' : keep(String(v)));
/** Für die Vorschau: Text ohne die Markierungen für die Übersetzung. */
export const shown = <T extends { subject: string; text: string }>(r: T): T => ({ ...r, subject: r.subject.replace(/[\uE000\uE001]/g, ''), text: r.text.replace(/[\uE000\uE001]/g, '') });
const OWN = new Set(['Nickname', 'Zimmerart', 'Zimmer', 'Zimmerwunsch', 'Allergien und Unverträglichkeiten', 'Gewünschter Benutzername', 'Deine Bemerkung an die Orga', 'Notiz der Orga zu deiner Anmeldung', 'Name auf der Pinnwand', 'Vor- und Nachname', 'Benutzername', '„Will ich spielen“']);
const val = (v: unknown) => (v === null || v === undefined || v === '' ? '–' : String(v));

/** Text der Auskunft und Empfänger – für Vorschau und Versand gleich. */
async function build(req: Request, env: Env, con: ConRow, regId: string, toRaw: unknown) {
  const o = await requireOrga(req, env, con);
  if (!o.admin) fail(403, 'Die Datenauskunft verschicken nur Admins.');
  const reg = await env.DB.prepare("SELECT * FROM registrations WHERE id = ? AND con_id = ? AND status != 'purged'").bind(regId, con.id).first<Reg>();
  if (!reg) return fail(404, 'Diese Anmeldung gibt es nicht mehr.');
  const inReg = await all<Person>(env, 'SELECT * FROM registrants WHERE registration_id = ? ORDER BY sort', reg.id);
  const to = String(toRaw ?? reg.email).trim().toLowerCase();
  const main = to === reg.email.toLowerCase();
  const self = main ? inReg[0] : inReg.find(p => (p.email || '').toLowerCase() === to);
  if (!self) fail(400, 'Die Auskunft geht nur an eine Adresse, die zu dieser Anmeldung gehört.');

  return compose(env, con, new URL(req.url).origin, to, self!.first_name, main && inReg.some(p => p.sort > 0 && !!p.email), null, await defaultLang(env));
}

/** Genau eine Person: Name wie in Konto bzw. Anmeldung, dazu das Konto, wenn sie darüber angemeldet ist. */
export interface Who { first: string; last: string; accountId?: string }
interface Account { id: string; username: string; first_name: string; last_name: string; nickname: string; email: string; match_key: string; pw_hash: string; totp_secret: string; created_ms: number; last_login_ms: number | null; last_active_ms: number | null }
interface Board { id: string; con_id: string; name: string; nickname: string; first_name: string; last_name: string; email: string | null; account_id: string | null; pin_hash: string | null; created_ms: number }

/** Was gehört in die Auskunft an diese Adresse? Mit who nur das, was zu genau dieser Person gehört. */
async function pick(env: Env, to: string, who: Who | null) {
  const key = who ? matchKey(to, who.first, who.last) : '';
  const same = (p: { first_name: string; last_name: string; account_id?: string | null }) => !who || matchKey(to, p.first_name, p.last_name) === key || (!!who.accountId && p.account_id === who.accountId);
  const eq = (x: string | null) => (x || '').toLowerCase() === to;
  // Anmeldungen (alle Cons): eigene mit dieser Adresse, dazu solche, in denen die Adresse als Begleitperson steht
  let mainRegs = await all<Reg>(env, "SELECT * FROM registrations WHERE lower(email) = ? AND status != 'purged' ORDER BY created_ms", to);
  let asCompanion = await all<Person>(env, `SELECT p.* FROM registrants p JOIN registrations g ON g.id = p.registration_id
    WHERE lower(p.email) = ?1 AND lower(g.email) != ?1 AND g.status != 'purged' ORDER BY g.created_ms`, to);
  const regs = [...mainRegs, ...(asCompanion.length ? await all<Reg>(env, 'SELECT * FROM registrations WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(asCompanion.map(p => p.registration_id))) : [])];
  const regOf = new Map(regs.map(r => [r.id, r]));
  const persons = regs.length ? await all<Person>(env, 'SELECT * FROM registrants WHERE registration_id IN (SELECT value FROM json_each(?)) ORDER BY sort', JSON.stringify(regs.map(r => r.id))) : [];
  // wessen Pinnwand und Konto: die Person selbst und (bei der Anmelde-Adresse) Begleitpersonen ohne eigene Adresse
  const covered = persons.filter(p => (p.email ? eq(p.email) : eq(regOf.get(p.registration_id)!.email)) && same(p));
  if (who) {
    mainRegs = mainRegs.filter(r => covered.some(p => p.registration_id === r.id && p.sort === 0));
    asCompanion = covered.filter(p => p.sort > 0);
  }
  const ids = new Set(covered.map(p => p.account_id));
  const accounts = (await all<Account>(env, `SELECT id, username, first_name, last_name, nickname, email, match_key, pw_hash, totp_secret, created_ms, last_login_ms, last_active_ms FROM accounts WHERE lower(email) = ?`, to))
    .filter(a => !who || a.id === who.accountId || (!who.accountId && (a.match_key === key || ids.has(a.id))));
  const aIds = new Set(accounts.map(a => a.id)), pIds = covered.map(p => p.person_id).filter(Boolean);
  const people = (await all<Board>(env, `SELECT id, con_id, name, nickname, first_name, last_name, email, account_id, pin_hash, created_ms FROM people
      WHERE lower(email) = ?1 OR id IN (SELECT value FROM json_each(?2)) OR account_id IN (SELECT value FROM json_each(?3)) ORDER BY created_ms`, to, JSON.stringify(pIds), JSON.stringify([...aIds])))
    .filter(p => p.account_id && p.account_id !== '-' ? aIds.has(p.account_id) : pIds.includes(p.id) || same(p));
  return { mainRegs, asCompanion, regs, persons, accounts, people };
}

const REP: Record<string, string> = { open: 'noch nicht entschieden', removed: 'entfernt', kept: 'blieb stehen', answered: 'beantwortet' };
/** Text der Auskunft. who = nur diese eine Person (selbst angefordert), null = alles zur Adresse (Admin). */
export async function compose(env: Env, con: ConRow, origin: string, to: string, first: string, companions: boolean, who: Who | null, lang: Lang = 'de') {
  const tz = con.time_zone || 'Europe/Berlin';
  const when = (ms: number | null | undefined) => ms ? new Date(ms).toLocaleString(dateLocale(lang), { timeZone: tz, day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + (lang === 'en' ? '' : ' Uhr') : '–';
  const inst = await env.DB.prepare("SELECT value FROM settings WHERE key = 'instance_name'").first<{ value: string }>();
  const instName = inst ? JSON.parse(inst.value) as string : 'Con-Verwaltung';
  const { mainRegs, asCompanion, regs, persons, accounts, people } = await pick(env, to, who);
  const conIds = [...new Set([con.id, ...regs.map(r => r.con_id), ...people.map(p => p.con_id)])], inCons = JSON.stringify(conIds);
  const cons = new Map((await all<ConRow>(env, 'SELECT * FROM cons WHERE id IN (SELECT value FROM json_each(?))', inCons)).map(c => [c.id, c]));
  const cfg = new Map<string, ReturnType<typeof loadRegSettings>>();
  const regCfg = (c: ConRow) => { if (!cfg.has(c.id)) cfg.set(c.id, loadRegSettings(env, c)); return cfg.get(c.id)!; };
  const conName = (id: string) => { const c = cons.get(id); return c ? own(c.name + ' (' + conDate(c, lang) + ')') : 'eine gelöschte Con'; };

  const L: string[] = [];
  const h = (t: string) => { L.push('', '', '=== ' + t + ' ==='); };
  const row = (k: string, v: unknown) => { L.push(k + ': ' + val(OWN.has(k.trim()) ? own(v) : v)); };
  L.push('Hallo' + (first ? ' ' + own(first) : '') + ',', '',
    'du hast Auskunft über deine bei uns gespeicherten Daten verlangt. Hier steht alles, was wir auf unserer Seite („' + own(instName) + '“) zu dir gespeichert haben, Stand ' + when(Date.now()) + '.' +
    (!companions ? '' : who ? ' Pinnwand und Konto deiner Begleitpersonen sind nicht dabei: Diese Auskunft bekommt jede Person nur selbst.' : ' Begleitpersonen mit eigener E-Mail-Adresse bekommen ihre Pinnwand- und Konto-Daten auf Wunsch selbst.'));

  // --- Anmeldungen
  h('Anmeldungen');
  if (!mainRegs.length && !asCompanion.length) L.push('Keine.');
  const pollsOf = new Map<string, Map<string, string>>();
  const slotLabel = async (c: ConRow) => {
    if (!pollsOf.has(c.id)) pollsOf.set(c.id, new Map((await signupPolls(env, c, false)).flatMap(q => q.slots.map(x => [x.id, q.title + ': ' + x.label] as [string, string]))));
    return pollsOf.get(c.id)!;
  };
  const types = new Map((await all<{ id: string; name: string }>(env, `SELECT id, name FROM lodging_types WHERE con_id IN (SELECT value FROM json_each(?))`, inCons)).map(t => [t.id, t.name]));
  const rooms = new Map((await all<{ id: string; label: string }>(env, `SELECT id, label FROM lodgings WHERE con_id IN (SELECT value FROM json_each(?))`, inCons)).map(t => [t.id, t.label]));
  /** Kochen & Einkaufen: eigene Zusagen und Bestellwünsche (who = 'r:<Anmeldeperson>' oder 'p:<Pinnwand-Person>'). */
  const cook = await all<{ who: string; day: string; meal: string; kind: string; text: string }>(env, 'SELECT who, day, meal, kind, text FROM cook_entries WHERE who IN (SELECT value FROM json_each(?)) ORDER BY day, meal',
    JSON.stringify([...persons.map(p => 'r:' + p.id), ...people.map(p => 'p:' + p.id)]));
  const cookRows = (id: string, pad: string) => {
    for (const e of cook.filter(x => x.who === id))
      row(pad + (e.kind === 'kochen' ? 'Kocht mit' : 'Bestellt mit'), dd(e.day) + ' ' + (MEALS[e.meal as keyof typeof MEALS] || e.meal) + (e.text ? ' – ' + own(e.text) : ''));
  };
  /** „zusammen mit …; getrennt von …“ (nur Personen derselben Anmeldung); ohne Namen (Begleitperson) nur die Anzahl. */
  const roomSplit = (p: Person, names: boolean) => {
    const mates = p.room_group ? persons.filter(x => x.registration_id === p.registration_id && x.id !== p.id && x.room_group) : [];
    const part = (list: Person[], word: string) => !list.length ? ''
      : names ? word + ' ' + list.map(x => own([x.first_name, x.last_name].filter(Boolean).join(' '))).join(', ')
      : word + ' ' + list.length + (list.length === 1 ? ' weiteren Person dieser Anmeldung' : ' weiteren Personen dieser Anmeldung');
    return [part(mates.filter(x => x.room_group === p.room_group), 'zusammen mit'), part(mates.filter(x => x.room_group !== p.room_group), 'getrennt von')].filter(Boolean).join('; ');
  };
  const personBlock = async (p: Person, c: ConRow | undefined, label: string, regEmail = '', names = true) => {
    L.push('', label + ': ' + own([p.first_name, p.last_name].filter(Boolean).join(' ')));
    row('  Nickname', p.nickname); row('  E-Mail-Adresse', p.email || (p.sort === 0 ? regEmail : ''));
    row('  Art', p.stay === 'night' ? 'Übernachtung' : 'Tagesgast');
    row('  ' + (p.stay === 'night' ? 'Nächte' : 'Tage'), (JSON.parse(p.days || '[]') as string[]).map(dd).join(', '));
    if (p.stay === 'night') { row('  Zimmerart', p.lodging_type_id ? types.get(p.lodging_type_id) : ''); row('  Zimmer', p.lodging_id ? rooms.get(p.lodging_id) : ''); row('  Zimmerwunsch', p.roommate_wish); const split = roomSplit(p, names); if (split) row('  Zimmeraufteilung', split); }
    row('  Verpflegung', p.meals ? 'ja' : 'nein'); row('  Ernährungsform', DI[p.diet] || p.diet); row('  Allergien und Unverträglichkeiten', p.allergies);
    if (p.stay === 'night') { row('  Geschlecht', GENDER[p.gender] || ''); row('  Rauchen', SMOKER[p.smoker] || ''); }
    if (p.tariff_id) row('  Tarif/Ermäßigung', (c && (await regCfg(c)).tariffs?.find(t => t.id === p.tariff_id)?.label) || '(Tarif inzwischen gelöscht)');
    if (p.pay_way && p.sort === 0) row('  Gewählte Zahlungsart', wayName(p.pay_way, 'de'));
    if (p.helper) row('  Helfer, ohne Kosten', 'ja');
    row('  Unter 18', p.minor ? 'ja, Aufsichtsperson: ' + (p.guardian || '–') : 'nein');
    const ans = Object.entries(JSON.parse(p.meal_answers || '{}') as Record<string, boolean>);
    if (ans.length && c) { const lb = await slotLabel(c); L.push('  Antworten zu Mahlzeiten: ' + ans.map(([k, v]) => (lb.get(k) || 'Mahlzeit') + ' – ' + (v ? 'ja' : 'nein')).join('; ')); }
    cookRows('r:' + p.id, '  ');
    if (p.username_wish) row('  Gewünschter Benutzername', p.username_wish);
    row('  Vor Ort angekommen', p.checked_in_ms ? when(p.checked_in_ms) : 'nein');
  };
  const invoices = mainRegs.length ? await all<{ reg: string; number: string; kind: string; issued_ms: number; total: number }>(env, `SELECT COALESCE(registration_id, advance_for) AS reg, number, kind, issued_ms, total FROM invoices
    WHERE COALESCE(registration_id, advance_for) IN (SELECT value FROM json_each(?)) ORDER BY issued_ms, seq`, JSON.stringify(mainRegs.map(r => r.id))) : [];
  for (const r of mainRegs) {
    const c = cons.get(r.con_id), s = c ? await regCfg(c) : null, cs = c ? JSON.parse(c.settings || '{}') as { sensitivePurgedMs?: number } : {};
    L.push('', '--- ' + conName(r.con_id) + ' · Anmeldung ' + (s ? refNo(s, r.ref_no) : r.ref_no) + ' ---');
    row('Status', ST[r.status] || r.status); row('Angemeldet am', when(r.created_ms)); row('E-Mail-Adresse', r.email);
    row('Datenschutzhinweis bestätigt', when(r.consent_ms)); row('Einladungen zu künftigen Cons', r.invite_ok ? 'ja' : 'nein');
    if (r.helper) row('Helfer, ohne Kosten', 'ja'); else row('Betrag', euro(r.amount_override ?? r.amount));
    row('Bezahlt', r.paid_ms ? 'ja, am ' + when(r.paid_ms) + (r.paid_amount != null ? ' (' + euro(r.paid_amount) + ')' : '') : 'nein');
    if (r.refund_ms) row('Zurückgezahlt', when(r.refund_ms) + (r.refund_amount != null ? ' (' + euro(r.refund_amount) + ')' : ''));
    row('Deine Bemerkung an die Orga', r.note); row('Notiz der Orga zu deiner Anmeldung', r.orga_note);
    const bil = billingOf(r.billing);
    if (bil) row('Rechnungsadresse', [own([bil.company, bil.name, bil.address.replace(/\s*\n\s*/g, ', ')].filter(Boolean).join(', ')), bil.vatId && 'USt-IdNr. ' + bil.vatId, bil.reference && 'Referenz ' + bil.reference].filter(Boolean).join(', '));
    for (const inv of invoices.filter(x => x.reg === r.id))
      row(inv.kind === 'cancellation' ? 'Stornorechnung' : 'Rechnung', inv.number + ' vom ' + when(inv.issued_ms) + ', ' + euro(inv.total));
    if (cs.sensitivePurgedMs) L.push('Sensible Angaben (z. B. Allergien, Ernährungsform, Rauchen, Tarif, Bemerkung) wurden am ' + when(cs.sensitivePurgedMs) + ' gelöscht.');
    let i = 0;
    for (const p of persons.filter(x => x.registration_id === r.id)) {
      const label = p.sort === 0 ? 'Du' : 'Begleitperson ' + (++i);
      // Selbst angefordert: Wer eine eigene Adresse hat, bekommt die eigenen Angaben nur selbst
      if (who && p.sort > 0 && p.email && p.email.toLowerCase() !== to) L.push('', label + ': ' + own([p.first_name, p.last_name].filter(Boolean).join(' ')) + ' (hat eine eigene E-Mail-Adresse und bekommt die eigene Auskunft selbst)');
      else await personBlock(p, c, label, r.email);
    }
  }
  for (const p of asCompanion) {
    const r = regs.find(x => x.id === p.registration_id); if (!r) continue;
    const c = cons.get(r.con_id), s = c ? await regCfg(c) : null;
    L.push('', '--- ' + conName(r.con_id) + ' · als Begleitperson in Anmeldung ' + (s ? refNo(s, r.ref_no) : r.ref_no) + ' ---');
    row('Status', ST[r.status] || r.status);
    await personBlock(p, c, 'Du', '', false);
  }

  // --- Pinnwand
  h('Spieltisch-Pinnwand');
  if (!people.length) L.push('Keine Einträge.');
  // Alle Abfragen zur Pinnwand in einem Rutsch: Kostenlos erlaubt die Datenbank nur 50 je Aufruf, bei mehreren Cons wären es sonst mehr
  const Q = {
    tables: "SELECT day, clock, game, room, description, (SELECT s.comment FROM seats s WHERE s.table_id = game_tables.id AND s.person_id = game_tables.host_id LIMIT 1) AS self FROM game_tables WHERE host_id = ? ORDER BY start_ms",
    expl: 'SELECT day, clock, game FROM game_tables WHERE explainer_id = ? ORDER BY start_ms',
    seats: 'SELECT s.kind, s.comment, t.day, t.clock, t.game FROM seats s JOIN game_tables t ON t.id = s.table_id WHERE s.person_id = ? AND t.host_id != s.person_id ORDER BY t.start_ms',
    chat: 'SELECT m.text, m.created_ms, t.game AS ctx FROM table_messages m JOIN game_tables t ON t.id = m.table_id WHERE m.person_id = ? ORDER BY m.created_ms LIMIT ' + (MAX_MSG + 1),
    dm: 'SELECT text, created_ms, topic AS ctx FROM direct_messages WHERE from_id = ? ORDER BY created_ms LIMIT ' + (MAX_MSG + 1),
    market: 'SELECT m.text, m.created_ms, i.title AS ctx FROM market_messages m JOIN market_items i ON i.id = m.item_id WHERE m.from_id = ? ORDER BY m.created_ms LIMIT ' + (MAX_MSG + 1),
    got: `SELECT (SELECT COUNT(*) FROM direct_messages WHERE to_id = ?1) AS dm,
      (SELECT COUNT(*) FROM market_messages m JOIN market_items i ON i.id = m.item_id WHERE m.from_id != ?1 AND (i.seller_id = ?1 OR m.buyer_id = ?1)) AS mk`,
    items: 'SELECT title, price, condition, note, status FROM market_items WHERE seller_id = ? ORDER BY created_ms',
    games: 'SELECT title, lendable, note FROM brought_games WHERE person_id = ? ORDER BY title',
    wishes: 'SELECT title FROM game_wishes WHERE person_id = ? ORDER BY title',
    want: `SELECT COALESCE((SELECT b.title FROM brought_games b WHERE b.con_id = i.con_id AND b.title_key = i.title_key LIMIT 1),
        (SELECT w.title FROM game_wishes w WHERE w.con_id = i.con_id AND w.title_key = i.title_key), i.title_key) AS title
      FROM game_interest i WHERE i.person_id = ? ORDER BY title`,
    meals: `SELECT q.title, e.diet, e.note, EXISTS (SELECT 1 FROM meal_choices c JOIN meal_slots s ON s.id = c.slot_id WHERE s.poll_id = e.poll_id AND c.person_id = e.person_id) AS eats
      FROM meal_entries e JOIN meal_polls q ON q.id = e.poll_id WHERE e.person_id = ?`,
    picks: 'SELECT q.title, s.day, s.meal FROM meal_choices c JOIN meal_slots s ON s.id = c.slot_id JOIN meal_polls q ON q.id = s.poll_id WHERE c.person_id = ? ORDER BY s.day',
    refused: 'SELECT q.title, s.day, s.meal FROM meal_refusals c JOIN meal_slots s ON s.id = c.slot_id JOIN meal_polls q ON q.id = s.poll_id WHERE c.person_id = ? ORDER BY s.day',
    push: 'SELECT COUNT(*) AS n FROM push_subs WHERE person_id = ?',
    prefs: 'SELECT fav_new, fav_free, remind_min FROM notify_prefs WHERE person_id = ?',
    cal: 'SELECT created_ms, fetched_ms FROM calendar_keys WHERE person_id = ?',
    rep: 'SELECT excerpt, created_ms, status, decision, statement FROM reports WHERE author_id = ? ORDER BY created_ms',
    sks: 'SELECT from_ms, until_ms, kinds, kind_text FROM runde_gesucht WHERE person_id = ? ORDER BY from_ms',
  };
  const keys = Object.keys(Q) as (keyof typeof Q)[];
  const found = people.length ? await env.DB.batch(people.flatMap(p => keys.map(k => env.DB.prepare(Q[k]).bind(p.id)))) : [];
  for (const [n, p] of people.entries()) {
    const rows = <T>(k: keyof typeof Q) => found[n * keys.length + keys.indexOf(k)].results as T[];
    L.push('', '--- ' + conName(p.con_id) + ' ---');
    row('Name auf der Pinnwand', p.name); row('Nickname', p.nickname); row('Vor- und Nachname', [p.first_name, p.last_name].filter(Boolean).join(' '));
    row('E-Mail-Adresse für „PIN vergessen“', p.email); row('PIN', p.pin_hash ? 'gesetzt (nur als Prüfwert gespeichert, nicht lesbar)' : 'keine'); row('Angelegt am', when(p.created_ms));
    const tables = rows<{ day: string; clock: string; game: string; room: string; description: string; self: string | null }>('tables');
    if (tables.length) { L.push('Eröffnete Tische:'); for (const t of tables) L.push('  • ' + dd(t.day) + ' ' + t.clock + ' – ' + own(t.game + (t.room ? ' (' + t.room + ')' : '') + (t.description ? ': ' + t.description : '')) + (t.self !== null ? ' – spielt selbst mit' + (t.self ? ', Kommentar: ' + own(t.self) : '') : '')); }
    const expl = rows<{ day: string; clock: string; game: string }>('expl');
    if (expl.length) { L.push('Zum Regelerklären eingetragen:'); for (const t of expl) L.push('  • ' + dd(t.day) + ' ' + t.clock + ' – ' + own(t.game)); }
    const seats = rows<{ kind: string; comment: string; day: string; clock: string; game: string }>('seats');
    if (seats.length) { L.push('Mitgespielt bzw. Warteliste:'); for (const x of seats) L.push('  • ' + dd(x.day) + ' ' + x.clock + ' – ' + own(x.game) + (x.kind === 'wait' ? ' (Warteliste)' : '') + (x.comment ? ' – Kommentar: ' + own(x.comment) : '')); }
    const msgs = (title: string, k: keyof typeof Q) => {
      const r = rows<{ text: string; created_ms: number; ctx: string }>(k);
      if (!r.length) return;
      L.push(title + ' (' + (r.length > MAX_MSG ? 'mehr als ' + MAX_MSG + ', hier die ersten ' + MAX_MSG : r.length) + '):');
      for (const m of r.slice(0, MAX_MSG)) L.push('  • ' + when(m.created_ms) + (m.ctx ? ' – ' + own(m.ctx) : '') + ': ' + own(m.text.replace(/\s*\n\s*/g, ' / ')));
    };
    msgs('Deine Nachrichten im Tisch-Chat', 'chat');
    msgs('Deine Direktnachrichten', 'dm');
    msgs('Deine Flohmarkt-Nachrichten', 'market');
    const got = rows<{ dm: number; mk: number }>('got')[0];
    if (got && (got.dm || got.mk)) row('Bekommene Nachrichten (nur die Anzahl, denn sie stammen von anderen)', [got.dm ? got.dm + (got.dm === 1 ? ' Direktnachricht' : ' Direktnachrichten') : '', got.mk ? got.mk + (got.mk === 1 ? ' Flohmarkt-Nachricht' : ' Flohmarkt-Nachrichten') : ''].filter(Boolean).join(', '));
    const items = rows<{ title: string; price: string; condition: string; note: string; status: string }>('items');
    if (items.length) { L.push('Flohmarkt-Angebote:'); for (const x of items) L.push('  • ' + own(x.title) + (x.price ? ' – ' + x.price : '') + (x.condition ? ', ' + x.condition : '') + (x.note ? ', ' + own(x.note) : '') + ' (' + ({ available: 'zu haben', reserved: 'reserviert', sold: 'verkauft' }[x.status] || x.status) + ')'); }
    const games = rows<{ title: string; lendable: number; note: string }>('games');
    if (games.length) { L.push('Mitgebrachte Spiele:'); for (const g of games) L.push('  • ' + own(g.title) + (g.lendable ? ' (verleihbar)' : '') + (g.note ? ' – ' + own(g.note) : '')); }
    const wishes = rows<{ title: string }>('wishes');
    if (wishes.length) { L.push('Gewünschte Spiele (Wunschspiele):'); for (const w of wishes) L.push('  • ' + own(w.title)); }
    const want = rows<{ title: string }>('want');
    if (want.length) row('„Will ich spielen“', want.map(w => w.title).join(', '));
    const meals = rows<{ title: string; diet: string; note: string; eats: number }>('meals');
    for (const m of meals) row('Rückfrage zum Essen „' + own(m.title) + '“', (m.eats ? 'Ernährungsform ' + (DI[m.diet] || m.diet) : 'abgesagt') + (m.note ? ', Hinweis: ' + own(m.note) : ''));
    const picks = rows<{ title: string; day: string; meal: string }>('picks');
    if (picks.length) row('Angemeldet zu Mahlzeiten', picks.map(x => dd(x.day) + ' ' + (MEALS[x.meal as keyof typeof MEALS] || x.meal)).join(', '));
    const refused = rows<{ title: string; day: string; meal: string }>('refused');
    if (refused.length) row('Abgesagte Mahlzeiten', refused.map(x => dd(x.day) + ' ' + (MEALS[x.meal as keyof typeof MEALS] || x.meal) + ' (' + own(x.title) + ')').join(', '));
    cookRows('p:' + p.id, '');
    const push = rows<{ n: number }>('push')[0];
    if (push?.n) row('Push-Benachrichtigungen', 'auf ' + push.n + (push.n === 1 ? ' Gerät' : ' Geräten') + ' eingeschaltet (gespeichert ist nur eine technische Adresse des Browsers)');
    const np = rows<{ fav_new: number; fav_free: number; remind_min: number }>('prefs')[0];
    if (np && (np.fav_new || np.fav_free || np.remind_min)) row('Benachrichtigungen nach Wahl', [np.fav_new ? 'neuer Tisch mit Favorit' : '', np.fav_free ? 'Platz frei bei Favorit' : '',
      np.remind_min ? 'Erinnerung ' + np.remind_min + ' Minuten vor eigenen Partien' : ''].filter(Boolean).join(', '));
    const sks = rows<{ from_ms: number; until_ms: number; kinds: string; kind_text: string }>('sks');
    const skKinds = (sk: { kinds: string; kind_text: string }) => { let k: string[] = []; try { k = JSON.parse(sk.kinds); } catch { /* leer */ } return [...k, sk.kind_text].filter(Boolean).join(', '); };
    if (sks.length) row('Sucht eine Runde', sks.map(sk => { const k = skKinds(sk), span = when(sk.from_ms) + ' bis ' + when(sk.until_ms); return k ? span + ' (' + k + ')' : span; }).join('; ')
      + ' (für alle auf der Pinnwand mit Anzeigenamen sichtbar)');
    // Meldungen gegen eigene Beiträge – ohne die Person, die gemeldet hat
    const rep = rows<{ excerpt: string; created_ms: number; status: string; decision: string; statement: string }>('rep');
    if (rep.length) { L.push('Gemeldete Beiträge von dir:'); for (const x of rep) L.push('  • ' + when(x.created_ms) + ': ' + own(x.excerpt.replace(/\s*\n\s*/g, ' / ')) + ' – ' + REP[x.status === 'open' ? 'open' : x.decision] + (x.statement ? ', Begründung: ' + own(x.statement.replace(/\s*\n\s*/g, ' / ')) : '')); }
    const cal = rows<{ created_ms: number; fetched_ms: number | null }>('cal')[0];
    if (cal) row('Kalender-Abo', 'eingerichtet am ' + when(cal.created_ms) + (cal.fetched_ms ? ', zuletzt vom Kalender abgerufen am ' + when(cal.fetched_ms) : '')
      + ' (gespeichert ist nur ein Prüfwert des geheimen Schlüssels)');
  }

  // Selbst Gemeldetes und Datenschutz-Beschwerden unter dieser Adresse
  const mineRep = await all<{ text: string; reason: string; kind: string; created_ms: number; status: string; decision: string; statement: string }>(env,
    'SELECT text, reason, kind, created_ms, status, decision, statement FROM reports WHERE lower(reporter_email) = ? ORDER BY created_ms', to);
  if (mineRep.length) {
    h('Meldungen und Beschwerden von dir');
    for (const x of mineRep) L.push('  • ' + when(x.created_ms) + ' – ' + (x.kind === 'privacy' ? 'Datenschutz-Beschwerde' : 'Meldung eines Beitrags') + (x.text ? ': ' + own(x.text.replace(/\s*\n\s*/g, ' / ')) : '')
      + ' – ' + REP[x.status === 'open' ? 'open' : x.decision] + (x.statement ? ', Begründung: ' + own(x.statement.replace(/\s*\n\s*/g, ' / ')) : ''));
  }

  // --- Konto
  h('Teilnehmer-Konto');
  if (!accounts.length) L.push('Keins.');
  for (const a of accounts) {
    L.push('');
    row('Benutzername', a.username); row('Vor- und Nachname', [a.first_name, a.last_name].filter(Boolean).join(' ')); row('Nickname', a.nickname); row('E-Mail-Adresse', a.email);
    row('Passwort', a.pw_hash ? 'gesetzt (nur als Prüfwert gespeichert, nicht lesbar)' : 'noch nicht festgelegt');
    row('Zwei-Faktor-Anmeldung', a.totp_secret ? 'an' : 'aus'); row('Angelegt am', when(a.created_ms)); row('Zuletzt angemeldet', when(a.last_login_ms)); row('Zuletzt aktiv', when(a.last_active_ms));
  }

  // --- Einladungen
  h('Einladungen');
  const contact = await env.DB.prepare('SELECT first_name, last_name, source_con, consent_ms FROM invite_contacts WHERE email = ?').bind(to).first<{ first_name: string; last_name: string; source_con: string; consent_ms: number }>();
  const optout = await env.DB.prepare('SELECT created_ms FROM invite_optout WHERE email = ?').bind(to).first<{ created_ms: number }>();
  const sent = await all<{ con_id: string; sent_ms: number | null; created_ms: number }>(env, "SELECT con_id, sent_ms, created_ms FROM invites WHERE lower(email) = ? AND status = 'sent' ORDER BY created_ms", to);
  const listed = contact && (!who || !contact.first_name || matchKey(to, contact.first_name, contact.last_name) === matchKey(to, who.first, who.last));
  if (listed) L.push('Einladungsliste: ' + [contact.first_name, contact.last_name].filter(Boolean).join(' ') + ', ' + to + ', eingewilligt am ' + when(contact.consent_ms) + (contact.source_con ? ' (bei ' + contact.source_con + ')' : ''));
  if (optout) L.push('Von Einladungen abgemeldet am ' + when(optout.created_ms) + '. Wir laden dich nicht mehr ein.');
  if (sent.length) L.push('Bekommene Einladungen: ' + sent.map(x => conName(x.con_id) + ' am ' + when(x.sent_ms || x.created_ms)).join('; '));
  if (!listed && !optout && !sent.length) L.push('Keine.');

  // --- Sonst
  h('Außerdem');
  L.push('• Nach falschen PIN- oder Passworteingaben speichern wir kurz die IP-Adresse, um weitere Versuche zu sperren, höchstens bis 24 Stunden nach Ablauf der Sperre.',
    '• Änderungen der Orga an deiner Anmeldung (z. B. „bezahlt“, Zimmer) stehen mit Name und Anmeldenummer im Protokoll, das nur Admins sehen. Die Einträge werden automatisch gelöscht.',
    '• Mails an dich laufen über unseren Mail-Versand; die Mails selbst bewahrt die Con-Verwaltung nicht auf.');

  // --- Zwecke, Empfänger, Speicherdauer, Rechte: der Datenschutzhinweis der Con
  const s = await withTexts(env, con, await regCfg(con), origin);
  h('Zwecke, Empfänger, Speicherdauer und deine Rechte');
  L.push(own(plain(s.privacyText).trim()) || 'Siehe den Datenschutzhinweis auf der Anmeldeseite.');
  L.push('', 'Fragen, Berichtigung oder Löschung: Antworte einfach auf diese Mail.');

  return { to, subject: 'Auskunft über deine gespeicherten Daten: ' + own(instName), text: L.join('\n') };
}

/** Vorschau für den Admin (wird nicht verschickt und nicht protokolliert). */
export async function dataReportPreview(req: Request, env: Env, con: ConRow, regId: string) {
  const b = await readBody(req), r = await build(req, env, con, regId, b.to);
  return json({ ...shown(r), mailReady: !!(await mailCfg(env)) });
}
/** Verschicken (landet im Protokoll). */
export async function dataReportSend(req: Request, env: Env, con: ConRow, regId: string) {
  const b = await readBody(req), r = await build(req, env, con, regId, b.to);
  if (!(await mailCfg(env))) fail(409, 'Der E-Mail-Versand ist noch nicht eingerichtet.');
  if ((await mailBudget(env)) <= 0) fail(429, 'Das Tageskontingent für Mails ist aufgebraucht. Bitte morgen noch einmal.');
  await sendMail(env, { kind: 'auskunft', con: con.id }, r.to, r.subject, r.text, await defaultLang(env)); // feste Bezeichnungen in der Sprache der Instanz
  return json({ ok: true, to: r.to });
}
