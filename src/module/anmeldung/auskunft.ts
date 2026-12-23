import { billingOf } from '../rechnung/billing';
import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import { type ConRow, requireOrga } from '../../con';
import { mailBudget, mailCfg, sendMail } from '../../mail';
import { conDate, refNo, withTexts } from '../../textvars';
import { euro, loadRegSettings } from './registration';
import { GENDER, SMOKER } from './regadmin';
import { MEALS, signupPolls } from '../essen/meals';
import { defaultLang } from '../../i18n/i18n';
import { plain } from '../../richtext';

/*
 * Datenauskunft nach Art. 15 DSGVO: alles, was die Con-Verwaltung zu einer Person gespeichert hat, als Text –
 * erst als Vorschau für den Admin, dann per Mail an eine Adresse, die zur Anmeldung gehört.
 *  - An die Anmelde-Adresse: die ganze Anmeldung (die Person sieht sie ohnehin unter „Meine Anmeldung“),
 *    dazu Pinnwand und Konto für sich und für Begleitpersonen ohne eigene E-Mail-Adresse.
 *  - An die eigene Adresse einer Begleitperson: nur deren Angaben, Pinnwand und Konto.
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
  lodging_type_id: string | null; lodging_id: string | null; meals: number; diet: string; allergies: string; roommate_wish: string; person_id: string | null; checked_in_ms: number | null;
  minor: number; guardian: string; account_id: string | null; gender: string; smoker: string; meal_answers: string; username_wish: string; tariff_id: string; helper: number }

const all = async <T>(env: Env, sql: string, ...v: unknown[]) => (await env.DB.prepare(sql).bind(...v).all<T>()).results;
const marks = (n: number) => Array(n).fill('?').join(', ');
/** 2027-01-05 → 5.1.2027 */
const dd = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) ? +d.slice(8) + '.' + +d.slice(5, 7) + '.' + d.slice(0, 4) : d;
const val = (v: unknown) => (v === null || v === undefined || v === '' ? '–' : String(v));

/** Text der Auskunft und Empfänger – für Vorschau und Versand gleich. */
async function build(req: Request, env: Env, con: ConRow, regId: string, toRaw: unknown) {
  const o = await requireOrga(req, env, con);
  if (!o.admin) fail(403, 'Die Datenauskunft verschicken nur Admins.');
  const reg = await env.DB.prepare("SELECT * FROM registrations WHERE id = ? AND con_id = ? AND status != 'purged'").bind(regId, con.id).first<Reg>();
  if (!reg) return fail(404, 'Diese Anmeldung gibt es nicht mehr.');
  const own = await all<Person>(env, 'SELECT * FROM registrants WHERE registration_id = ? ORDER BY sort', reg.id);
  const to = String(toRaw ?? reg.email).trim().toLowerCase();
  const main = to === reg.email.toLowerCase();
  const self = main ? own[0] : own.find(p => (p.email || '').toLowerCase() === to);
  if (!self) fail(400, 'Die Auskunft geht nur an eine Adresse, die zu dieser Anmeldung gehört.');

  const tz = con.time_zone || 'Europe/Berlin';
  const when = (ms: number | null | undefined) => ms ? new Date(ms).toLocaleString('de-DE', { timeZone: tz, day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' Uhr' : '–';
  const inst = await env.DB.prepare("SELECT value FROM settings WHERE key = 'instance_name'").first<{ value: string }>();
  const instName = inst ? JSON.parse(inst.value) as string : 'Con-Verwaltung';

  // Anmeldungen (alle Cons): eigene mit dieser Adresse, dazu solche, in denen die Adresse als Begleitperson steht
  const mainRegs = await all<Reg>(env, "SELECT * FROM registrations WHERE lower(email) = ? AND status != 'purged' ORDER BY created_ms", to);
  const asCompanion = await all<Person>(env, `SELECT p.* FROM registrants p JOIN registrations g ON g.id = p.registration_id
    WHERE lower(p.email) = ? AND lower(g.email) != ? AND g.status != 'purged' ORDER BY g.created_ms`, to, to);
  const compRegs = asCompanion.length ? await all<Reg>(env, `SELECT * FROM registrations WHERE id IN (${marks(asCompanion.length)})`, ...asCompanion.map(p => p.registration_id)) : [];
  const regIds = [...mainRegs.map(r => r.id), ...compRegs.map(r => r.id)];
  const persons = regIds.length ? await all<Person>(env, `SELECT * FROM registrants WHERE registration_id IN (${marks(regIds.length)}) ORDER BY sort`, ...regIds) : [];
  const conIds = [...new Set([...mainRegs, ...compRegs].map(r => r.con_id).concat(con.id))];
  const cons = new Map((await all<ConRow>(env, `SELECT * FROM cons WHERE id IN (${marks(conIds.length)})`, ...conIds)).map(c => [c.id, c]));

  // wessen Pinnwand und Konto: die Person selbst und (bei der Anmelde-Adresse) Begleitpersonen ohne eigene Adresse
  const mineP = (p: Person, r: Reg) => (p.email || '').toLowerCase() === to || (!p.email && r.email.toLowerCase() === to);
  const regOf = new Map([...mainRegs, ...compRegs].map(r => [r.id, r]));
  const covered = persons.filter(p => mineP(p, regOf.get(p.registration_id)!));
  const accIds = [...new Set(covered.map(p => p.account_id).filter(Boolean) as string[])];
  const accounts = await all<{ id: string; username: string; first_name: string; last_name: string; nickname: string; email: string; pw_hash: string; totp_secret: string; created_ms: number; last_login_ms: number | null; last_active_ms: number | null }>(env,
    `SELECT id, username, first_name, last_name, nickname, email, pw_hash, totp_secret, created_ms, last_login_ms, last_active_ms FROM accounts WHERE lower(email) = ?${accIds.length ? ` OR id IN (${marks(accIds.length)})` : ''}`, to, ...accIds);
  const pIds = [...new Set(covered.map(p => p.person_id).filter(Boolean) as string[])], aIds = accounts.map(a => a.id);
  const people = await all<{ id: string; con_id: string; name: string; nickname: string; first_name: string; last_name: string; email: string | null; pin_hash: string | null; created_ms: number }>(env,
    `SELECT id, con_id, name, nickname, first_name, last_name, email, pin_hash, created_ms FROM people WHERE lower(email) = ?` +
    (pIds.length ? ` OR id IN (${marks(pIds.length)})` : '') + (aIds.length ? ` OR account_id IN (${marks(aIds.length)})` : '') + ' ORDER BY created_ms', to, ...pIds, ...aIds);
  for (const p of people) if (!cons.has(p.con_id)) { const c = await env.DB.prepare('SELECT * FROM cons WHERE id = ?').bind(p.con_id).first<ConRow>(); if (c) cons.set(c.id, c); }
  const conName = (id: string) => { const c = cons.get(id); return c ? c.name + ' (' + conDate(c) + ')' : 'eine gelöschte Con'; };

  const L: string[] = [];
  const h = (t: string) => { L.push('', '', '=== ' + t + ' ==='); };
  const row = (k: string, v: unknown) => { L.push(k + ': ' + val(v)); };
  const first = self!.first_name || '';
  L.push('Hallo' + (first ? ' ' + first : '') + ',', '',
    'du hast Auskunft über deine bei uns gespeicherten Daten verlangt (Art. 15 DSGVO). Hier steht alles, was wir in unserer Con-Verwaltung („' + instName + '“) zu dir gespeichert haben – Stand ' + when(Date.now()) + '.' +
    (main && own.some(p => p.sort > 0 && p.email) ? ' Begleitpersonen mit eigener E-Mail-Adresse bekommen ihre Pinnwand- und Konto-Daten auf Wunsch selbst.' : ''));

  // --- Anmeldungen
  h('Anmeldungen');
  if (!mainRegs.length && !asCompanion.length) L.push('Keine.');
  const pollsOf = new Map<string, Map<string, string>>();
  const slotLabel = async (c: ConRow) => {
    if (!pollsOf.has(c.id)) pollsOf.set(c.id, new Map((await signupPolls(env, c, false)).flatMap(q => q.slots.map(x => [x.id, q.title + ': ' + x.label] as [string, string]))));
    return pollsOf.get(c.id)!;
  };
  const types = new Map((await all<{ id: string; name: string }>(env, `SELECT id, name FROM lodging_types WHERE con_id IN (${marks(conIds.length)})`, ...conIds)).map(t => [t.id, t.name]));
  const rooms = new Map((await all<{ id: string; label: string }>(env, `SELECT id, label FROM lodgings WHERE con_id IN (${marks(conIds.length)})`, ...conIds)).map(t => [t.id, t.label]));
  /** Kochen & Einkaufen: eigene Zusagen und Bestellwünsche (who = 'r:<Anmeldeperson>' oder 'p:<Pinnwand-Person>'). */
  const cookRows = async (who: string, pad: string) => {
    for (const e of await all<{ day: string; meal: string; kind: string; text: string }>(env, 'SELECT day, meal, kind, text FROM cook_entries WHERE who = ? ORDER BY day, meal', who))
      row(pad + (e.kind === 'kochen' ? 'Kocht mit' : 'Bestellt mit'), dd(e.day) + ' ' + (MEALS[e.meal as keyof typeof MEALS] || e.meal) + (e.text ? ' – ' + e.text : ''));
  };
  const personBlock = async (p: Person, c: ConRow | undefined, label: string, regEmail = '') => {
    L.push('', label + ': ' + [p.first_name, p.last_name].filter(Boolean).join(' '));
    row('  Nickname', p.nickname); row('  E-Mail-Adresse', p.email || (p.sort === 0 ? regEmail : ''));
    row('  Art', p.stay === 'night' ? 'Übernachtung' : 'Tagesgast');
    row('  ' + (p.stay === 'night' ? 'Nächte' : 'Tage'), (JSON.parse(p.days || '[]') as string[]).map(dd).join(', '));
    if (p.stay === 'night') { row('  Zimmerart', p.lodging_type_id ? types.get(p.lodging_type_id) : ''); row('  Zimmer', p.lodging_id ? rooms.get(p.lodging_id) : ''); row('  Zimmerwunsch', p.roommate_wish); }
    row('  Verpflegung', p.meals ? 'ja' : 'nein'); row('  Ernährungsform', DI[p.diet] || p.diet); row('  Allergien und Unverträglichkeiten', p.allergies);
    if (p.stay === 'night') { row('  Geschlecht', GENDER[p.gender] || ''); row('  Rauchen', SMOKER[p.smoker] || ''); }
    if (p.tariff_id) row('  Tarif/Ermäßigung', (c && (await loadRegSettings(env, c)).tariffs?.find(t => t.id === p.tariff_id)?.label) || '(Tarif inzwischen gelöscht)');
    if (p.helper) row('  Helfer, ohne Kosten', 'ja');
    row('  Unter 18', p.minor ? 'ja, Aufsichtsperson: ' + (p.guardian || '–') : 'nein');
    const ans = Object.entries(JSON.parse(p.meal_answers || '{}') as Record<string, boolean>);
    if (ans.length && c) { const lb = await slotLabel(c); L.push('  Antworten zu Mahlzeiten: ' + ans.map(([k, v]) => (lb.get(k) || 'Mahlzeit') + ' – ' + (v ? 'ja' : 'nein')).join('; ')); }
    await cookRows('r:' + p.id, '  ');
    if (p.username_wish) row('  Gewünschter Benutzername', p.username_wish);
    row('  Vor Ort angekommen', p.checked_in_ms ? when(p.checked_in_ms) : 'nein');
  };
  for (const r of mainRegs) {
    const c = cons.get(r.con_id), s = c ? await loadRegSettings(env, c) : null, cs = c ? JSON.parse(c.settings || '{}') as { sensitivePurgedMs?: number } : {};
    L.push('', '--- ' + conName(r.con_id) + ' – Anmeldung ' + (s ? refNo(s, r.ref_no) : r.ref_no) + ' ---');
    row('Status', ST[r.status] || r.status); row('Angemeldet am', when(r.created_ms)); row('E-Mail-Adresse', r.email);
    row('Datenschutzhinweis bestätigt', when(r.consent_ms)); row('Einladungen zu künftigen Cons', r.invite_ok ? 'ja' : 'nein');
    if (r.helper) row('Helfer, ohne Kosten', 'ja'); else row('Betrag', euro(r.amount_override ?? r.amount));
    row('Bezahlt', r.paid_ms ? 'ja, am ' + when(r.paid_ms) + (r.paid_amount != null ? ' (' + euro(r.paid_amount) + ')' : '') : 'nein');
    if (r.refund_ms) row('Zurückgezahlt', when(r.refund_ms) + (r.refund_amount != null ? ' (' + euro(r.refund_amount) + ')' : ''));
    row('Deine Bemerkung an die Orga', r.note); row('Notiz der Orga zu deiner Anmeldung', r.orga_note);
    const bil = billingOf(r.billing);
    if (bil) row('Rechnungsadresse', [bil.company, bil.name, bil.address.replace(/\s*\n\s*/g, ', '), bil.vatId && 'USt-IdNr. ' + bil.vatId, bil.reference && 'Referenz ' + bil.reference].filter(Boolean).join(', '));
    for (const inv of await all<{ number: string; kind: string; issued_ms: number; total: number }>(env, 'SELECT number, kind, issued_ms, total FROM invoices WHERE COALESCE(registration_id,advance_for) = ? ORDER BY issued_ms, seq', r.id))
      row(inv.kind === 'cancellation' ? 'Stornorechnung' : 'Rechnung', inv.number + ' vom ' + when(inv.issued_ms) + ', ' + euro(inv.total));
    if (cs.sensitivePurgedMs) L.push('Sensible Angaben (z. B. Allergien, Ernährungsform, Rauchen, Tarif, Bemerkung) wurden am ' + when(cs.sensitivePurgedMs) + ' gelöscht.');
    let i = 0;
    for (const p of persons.filter(x => x.registration_id === r.id)) await personBlock(p, c, p.sort === 0 ? 'Du' : 'Begleitperson ' + (++i), r.email);
  }
  for (const p of asCompanion) {
    const r = compRegs.find(x => x.id === p.registration_id); if (!r) continue;
    const c = cons.get(r.con_id), s = c ? await loadRegSettings(env, c) : null;
    L.push('', '--- ' + conName(r.con_id) + ' – als Begleitperson in Anmeldung ' + (s ? refNo(s, r.ref_no) : r.ref_no) + ' ---');
    row('Status', ST[r.status] || r.status);
    await personBlock(p, c, 'Du');
  }

  // --- Pinnwand
  h('Spieltisch-Pinnwand');
  if (!people.length) L.push('Keine Einträge.');
  for (const p of people) {
    L.push('', '--- ' + conName(p.con_id) + ' ---');
    row('Name auf der Pinnwand', p.name); row('Nickname', p.nickname); row('Vor- und Nachname', [p.first_name, p.last_name].filter(Boolean).join(' '));
    row('E-Mail-Adresse für „PIN vergessen“', p.email); row('PIN', p.pin_hash ? 'gesetzt (nur als Prüfwert gespeichert, nicht lesbar)' : 'keine'); row('Angelegt am', when(p.created_ms));
    const tables = await all<{ day: string; clock: string; game: string; room: string; description: string }>(env, 'SELECT day, clock, game, room, description FROM game_tables WHERE host_id = ? ORDER BY start_ms', p.id);
    if (tables.length) { L.push('Eröffnete Tische:'); for (const t of tables) L.push('  • ' + dd(t.day) + ' ' + t.clock + ' – ' + t.game + (t.room ? ' (' + t.room + ')' : '') + (t.description ? ': ' + t.description : '')); }
    const expl = await all<{ day: string; clock: string; game: string }>(env, 'SELECT day, clock, game FROM game_tables WHERE explainer_id = ? ORDER BY start_ms', p.id);
    if (expl.length) { L.push('Zum Regelerklären eingetragen:'); for (const t of expl) L.push('  • ' + dd(t.day) + ' ' + t.clock + ' – ' + t.game); }
    const seats = await all<{ kind: string; comment: string; day: string; clock: string; game: string }>(env,
      'SELECT s.kind, s.comment, t.day, t.clock, t.game FROM seats s JOIN game_tables t ON t.id = s.table_id WHERE s.person_id = ? ORDER BY t.start_ms', p.id);
    if (seats.length) { L.push('Mitgespielt bzw. Warteliste:'); for (const x of seats) L.push('  • ' + dd(x.day) + ' ' + x.clock + ' – ' + x.game + (x.kind === 'wait' ? ' (Warteliste)' : '') + (x.comment ? ' – Kommentar: ' + x.comment : '')); }
    const msgs = async (title: string, sql: string) => {
      const r = await all<{ text: string; created_ms: number; ctx: string }>(env, sql + ' LIMIT ' + (MAX_MSG + 1), p.id);
      if (!r.length) return;
      L.push(title + ' (' + (r.length > MAX_MSG ? 'mehr als ' + MAX_MSG + ', hier die ersten ' + MAX_MSG : r.length) + '):');
      for (const m of r.slice(0, MAX_MSG)) L.push('  • ' + when(m.created_ms) + (m.ctx ? ' – ' + m.ctx : '') + ': ' + m.text.replace(/\s*\n\s*/g, ' / '));
    };
    await msgs('Deine Nachrichten im Tisch-Chat', 'SELECT m.text, m.created_ms, t.game AS ctx FROM table_messages m JOIN game_tables t ON t.id = m.table_id WHERE m.person_id = ? ORDER BY m.created_ms');
    await msgs('Deine Direktnachrichten', 'SELECT text, created_ms, topic AS ctx FROM direct_messages WHERE from_id = ? ORDER BY created_ms');
    await msgs('Deine Flohmarkt-Nachrichten', 'SELECT m.text, m.created_ms, i.title AS ctx FROM market_messages m JOIN market_items i ON i.id = m.item_id WHERE m.from_id = ? ORDER BY m.created_ms');
    const got = await env.DB.prepare(`SELECT (SELECT COUNT(*) FROM direct_messages WHERE to_id = ?1) AS dm,
      (SELECT COUNT(*) FROM market_messages m JOIN market_items i ON i.id = m.item_id WHERE m.from_id != ?1 AND (i.seller_id = ?1 OR m.buyer_id = ?1)) AS mk`).bind(p.id).first<{ dm: number; mk: number }>();
    if (got && (got.dm || got.mk)) row('Bekommene Nachrichten (nur die Anzahl – sie stammen von anderen)', [got.dm ? got.dm + (got.dm === 1 ? ' Direktnachricht' : ' Direktnachrichten') : '', got.mk ? got.mk + (got.mk === 1 ? ' Flohmarkt-Nachricht' : ' Flohmarkt-Nachrichten') : ''].filter(Boolean).join(', '));
    const items = await all<{ title: string; price: string; condition: string; note: string; status: string }>(env, 'SELECT title, price, condition, note, status FROM market_items WHERE seller_id = ? ORDER BY created_ms', p.id);
    if (items.length) { L.push('Flohmarkt-Angebote:'); for (const x of items) L.push('  • ' + x.title + (x.price ? ' – ' + x.price : '') + (x.condition ? ', ' + x.condition : '') + (x.note ? ', ' + x.note : '') + ' (' + ({ available: 'zu haben', reserved: 'reserviert', sold: 'verkauft' }[x.status] || x.status) + ')'); }
    const games = await all<{ title: string; lendable: number; note: string }>(env, 'SELECT title, lendable, note FROM brought_games WHERE person_id = ? ORDER BY title', p.id);
    if (games.length) { L.push('Mitgebrachte Spiele:'); for (const g of games) L.push('  • ' + g.title + (g.lendable ? ' (verleihbar)' : '') + (g.note ? ' – ' + g.note : '')); }
    const wishes = await all<{ title: string }>(env, 'SELECT title FROM game_wishes WHERE person_id = ? ORDER BY title', p.id);
    if (wishes.length) { L.push('Gewünschte Spiele (Wunschspiele):'); for (const w of wishes) L.push('  • ' + w.title); }
    const want = await all<{ title: string }>(env, `SELECT COALESCE((SELECT b.title FROM brought_games b WHERE b.con_id = i.con_id AND b.title_key = i.title_key LIMIT 1),
        (SELECT w.title FROM game_wishes w WHERE w.con_id = i.con_id AND w.title_key = i.title_key), i.title_key) AS title
      FROM game_interest i WHERE i.person_id = ? ORDER BY title`, p.id);
    if (want.length) row('„Will ich spielen“', want.map(w => w.title).join(', '));
    const meals = await all<{ title: string; diet: string; note: string; eats: number }>(env, `SELECT q.title, e.diet, e.note, EXISTS (SELECT 1 FROM meal_choices c JOIN meal_slots s ON s.id = c.slot_id WHERE s.poll_id = e.poll_id AND c.person_id = e.person_id) AS eats
      FROM meal_entries e JOIN meal_polls q ON q.id = e.poll_id WHERE e.person_id = ?`, p.id);
    for (const m of meals) row('Essensabfrage „' + m.title + '“', (m.eats ? 'Ernährungsform ' + (DI[m.diet] || m.diet) : 'isst nicht mit') + (m.note ? ', Hinweis: ' + m.note : ''));
    const picks = await all<{ title: string; day: string; meal: string }>(env,
      'SELECT q.title, s.day, s.meal FROM meal_choices c JOIN meal_slots s ON s.id = c.slot_id JOIN meal_polls q ON q.id = s.poll_id WHERE c.person_id = ? ORDER BY s.day', p.id);
    if (picks.length) row('Angemeldet zu Mahlzeiten', picks.map(x => dd(x.day) + ' ' + (MEALS[x.meal as keyof typeof MEALS] || x.meal)).join(', '));
    await cookRows('p:' + p.id, '');
    const push = await env.DB.prepare('SELECT COUNT(*) AS n FROM push_subs WHERE person_id = ?').bind(p.id).first<{ n: number }>();
    if (push?.n) row('Push-Benachrichtigungen', 'auf ' + push.n + (push.n === 1 ? ' Gerät' : ' Geräten') + ' eingeschaltet (gespeichert ist nur eine technische Adresse des Browsers)');
    const np = await env.DB.prepare('SELECT fav_new, fav_free, remind_min FROM notify_prefs WHERE person_id = ?').bind(p.id).first<{ fav_new: number; fav_free: number; remind_min: number }>();
    if (np && (np.fav_new || np.fav_free || np.remind_min)) row('Benachrichtigungen nach Wahl', [np.fav_new ? 'neuer Tisch mit Favorit' : '', np.fav_free ? 'Platz frei bei Favorit' : '',
      np.remind_min ? 'Erinnerung ' + np.remind_min + ' Minuten vor eigenen Partien' : ''].filter(Boolean).join(', '));
    const { results: sks } = await env.DB.prepare('SELECT from_ms, until_ms, kinds, kind_text FROM runde_gesucht WHERE person_id = ? ORDER BY from_ms').bind(p.id)
      .all<{ from_ms: number; until_ms: number; kinds: string; kind_text: string }>();
    const skKinds = (sk: { kinds: string; kind_text: string }) => { let k: string[] = []; try { k = JSON.parse(sk.kinds); } catch { /* leer */ } return [...k, sk.kind_text].filter(Boolean).join(', '); };
    if (sks.length) row('Sucht eine Runde', sks.map(sk => { const k = skKinds(sk), span = when(sk.from_ms) + ' bis ' + when(sk.until_ms); return k ? span + ' (' + k + ')' : span; }).join('; ')
      + ' (für alle auf der Pinnwand mit Anzeigenamen sichtbar)');
    const cal = await env.DB.prepare('SELECT created_ms, fetched_ms FROM calendar_keys WHERE person_id = ?').bind(p.id).first<{ created_ms: number; fetched_ms: number | null }>();
    if (cal) row('Kalender-Abo', 'eingerichtet am ' + when(cal.created_ms) + (cal.fetched_ms ? ', zuletzt vom Kalender abgerufen am ' + when(cal.fetched_ms) : '')
      + ' (gespeichert ist nur ein Prüfwert des geheimen Schlüssels)');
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
  if (contact) L.push('Einladungsliste: ' + [contact.first_name, contact.last_name].filter(Boolean).join(' ') + ', ' + to + ' – eingewilligt am ' + when(contact.consent_ms) + (contact.source_con ? ' (bei ' + contact.source_con + ')' : ''));
  if (optout) L.push('Von Einladungen abgemeldet am ' + when(optout.created_ms) + ' – wir laden dich nicht mehr ein.');
  if (sent.length) L.push('Bekommene Einladungen: ' + sent.map(x => conName(x.con_id) + ' am ' + when(x.sent_ms || x.created_ms)).join('; '));
  if (!contact && !optout && !sent.length) L.push('Keine.');

  // --- Sonst
  h('Außerdem');
  L.push('• Nach falschen PIN- oder Passworteingaben speichern wir kurz die IP-Adresse, um weitere Versuche zu sperren – höchstens bis 24 Stunden nach Ablauf der Sperre.',
    '• Änderungen der Orga an deiner Anmeldung (z. B. „bezahlt“, Zimmer) stehen mit Name und Anmeldenummer im Protokoll, das nur Admins sehen. Die Einträge werden automatisch gelöscht.',
    '• Mails an dich laufen über unseren Mail-Versand; die Mails selbst bewahrt die Con-Verwaltung nicht auf.');

  // --- Zwecke, Empfänger, Speicherdauer, Rechte: der Datenschutzhinweis der Con
  const s = await withTexts(env, con, await loadRegSettings(env, con), new URL(req.url).origin);
  h('Zwecke, Empfänger, Speicherdauer und deine Rechte');
  L.push(plain(s.privacyText).trim() || 'Siehe den Datenschutzhinweis auf der Anmeldeseite.');
  L.push('', 'Fragen, Berichtigung oder Löschung: Antworte einfach auf diese Mail.');

  return { to, subject: 'Auskunft über deine gespeicherten Daten – ' + instName, text: L.join('\n') };
}

/** Vorschau für den Admin (wird nicht verschickt und nicht protokolliert). */
export async function dataReportPreview(req: Request, env: Env, con: ConRow, regId: string) {
  const b = await readBody(req), r = await build(req, env, con, regId, b.to);
  return json({ ...r, mailReady: !!(await mailCfg(env)) });
}
/** Verschicken (landet im Protokoll). */
export async function dataReportSend(req: Request, env: Env, con: ConRow, regId: string) {
  const b = await readBody(req), r = await build(req, env, con, regId, b.to);
  if (!(await mailCfg(env))) fail(409, 'Der E-Mail-Versand ist noch nicht eingerichtet.');
  if ((await mailBudget(env)) <= 0) fail(429, 'Das Tageskontingent für Mails ist aufgebraucht. Bitte morgen noch einmal.');
  await sendMail(env, r.to, r.subject, r.text, await defaultLang(env)); // feste Bezeichnungen in der Sprache der Instanz
  return json({ ok: true, to: r.to });
}
