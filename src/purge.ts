import { dropBackupsStmts } from './sicherung';
import type { Env } from './env';
import { ApiError, json, readBody } from './http';
import { type ConRow, bump, orgaOf, range, settingsOf } from './con';
import { loadRegSettings } from './module/anmeldung/registration';
import { type PersonRow, agreedStmts, agreedWithout, pricedOf, toIn, typesOf } from './module/anmeldung/signup';
import { qrSvg } from './qr';
import { isDemo } from './demo/demo-basis';
import { logSystem } from './module/protokoll/protokoll';
import { isDeleteWord } from './rules';
import { clearPrefixStmt } from './lock';
import { captureSafe } from './kennzahlen';
import { keepPaymentsStmt } from './zahlungen';
import { rememberSplit } from './euer';
import { keepNoStmts } from './einwilligung';

/**
 * Die Schritte dürfen in jeder Reihenfolge laufen (test/loeschreihenfolge.test.ts): Am Ende ist dasselbe weg, und nichts kommt wieder –
 * nach den Pinnwand-Daten legt sich niemand neu an (needBoard), nach den Nachrichten gibt es keine neuen (needMessages), und nach den
 * Anmeldedaten bleibt eine „automatisch“ geschlossene Pinnwand zu (boardClosed).
 * Datenschutz nach der Con (nur Admin; vor dem Ende auch möglich, z. B. für Test- oder importierte Daten – die Oberfläche warnt dann):
 *  - Anmeldedaten löschen: Wer Einladungen zu künftigen Cons zugestimmt hat, behält nur Vor-/Nachname und E-Mail
 *    (für die Einladung); alles andere – Begleitpersonen, Tage, Zimmer, Essen, Allergien, Bemerkungen, Zahlung – wird gelöscht.
 *    Rundmails dieser Con und offene Einladungen zu dieser Con werden ebenfalls gelöscht.
 *  - Pinnwand-Daten löschen: Personen, PINs, Tische, Plätze, Chats, Nachrichten, Flohmarkt, Spiele, Essensantworten, Push- und Kalender-Abos.
 *    Einstellungen, Räume, Mitteilungen und Essensplan bleiben; die Con bleibt als leere Hülle bestehen.
 *  - Sensible Daten löschen (für direkt nach der Con): Gesundheitsdaten nach Art. 9 DSGVO (Allergien und Unverträglichkeiten,
 *    Ernährungsform, Rauchen, Hinweise aus Essensabfragen), freie Bemerkungen der Teilnehmenden (können Gesundheitsangaben
 *    enthalten) und weitere persönliche Angaben (Geschlecht, „unter 18“ mit Aufsichtsperson, Zimmerwunsch und -aufteilung, Tarif). Anmeldungen,
 *    Zahlungen, Zimmer und Pinnwand bleiben.
 *  - Private Nachrichten löschen: Tisch-Chats, Direktnachrichten, Flohmarkt-Nachrichten und Push-Abos. Tische, Personen,
 *    Flohmarkt-Angebote und Statistik bleiben.
 */
/** Anmeldungs-Angaben, die „Sensible Daten löschen“ leert (Spalten von registrants). */
const SENSITIVE = "allergies != '' OR diet != 'normal' OR smoker != '' OR gender != '' OR minor != 0 OR guardian != '' OR roommate_wish != '' OR room_group != 0 OR tariff_id != ''";
const POLLS = 'poll_id IN (SELECT id FROM meal_polls WHERE con_id = ?)';
const markDone = (env: Env, con: ConRow, key: string) =>
  env.DB.prepare(`UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.${key}', ?) WHERE id = ?`).bind(Date.now(), con.id);
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
async function requireAdmin(req: Request, env: Env, con: ConRow) {
  if (!(await orgaOf(req, env, con)).admin) fail(403, 'Daten löschen kann nur der Admin.');
}
const ended = (con: ConRow) => Date.now() >= range(con).endMs;

/** Orga: QR-Code als SVG für die Druckansichten (Aushang, Orga-Hinweise). Per POST, damit Orga-Links nicht in Adressen landen. */
export async function qrCode(req: Request, env: Env, con: ConRow) {
  if (!(await orgaOf(req, env, con)).orga) fail(401, 'Nur für die Orga.');
  const b = await readBody(req);
  const ok = (text: string) => /^https?:\/\/[^\s/]+(\/\S*)?$/.test(text) && text.length <= 208; // http: eigener Server im Heimnetz ohne Zertifikat
  // Mehrere auf einmal (Tischaufsteller, bis 200 Tische)
  if (Array.isArray(b.texts)) {
    const texts = b.texts.map(t => String(t ?? ''));
    if (texts.length > 200 || !texts.every(ok)) fail(400, 'Nur Adressen (https://…) bis 200 Zeichen, höchstens 200 auf einmal.');
    return json({ svgs: texts.map(t => qrSvg(t, 'QR-Code')) });
  }
  const text = String(b.text ?? '');
  if (!ok(text)) fail(400, 'Nur Adressen (https://…) bis 200 Zeichen.');
  return json({ svg: qrSvg(text, 'QR-Code') });
}

export async function purgeOverview(req: Request, env: Env, old: ConRow) {
  await requireAdmin(req, env, old);
  const con = (await env.DB.prepare('SELECT * FROM cons WHERE id = ?').bind(old.id).first<ConRow>()) || old; // frisch (nach dem Löschen)
  const s = await loadRegSettings(env, con) as unknown as { purgedMs?: number };
  const n = async (sql: string) => (await env.DB.prepare(sql).bind(con.id).first<{ n: number }>())?.n || 0;
  const cs = settingsOf(con) as unknown as { boardPurgedMs?: number; sensitivePurgedMs?: number; messagesPurgedMs?: number };
  const auto = autoOf(con), endMs = range(con).endMs, base = purgeBaseMs(con);
  return json({
    ended: ended(con), endMs, autoDays: AUTO_DAYS,
    auto: Object.fromEntries(STEPS.map(k => [k, auto[k] ? { days: auto[k], atMs: base + auto[k] * DAY } : null])),
    regs: {
      purgedMs: s.purgedMs || 0,
      // bezahlte Anmeldungen bzw. schon festgehaltene Zahlungen: bleiben unter Einstellungen › Zahlungsunterlagen
      payments: await n('SELECT COUNT(*) AS n FROM (SELECT id FROM registrations WHERE con_id = ?1 AND paid_ms IS NOT NULL AND COALESCE(paid_amount, amount_override, amount) > 0 UNION SELECT COALESCE(registration_id, id) FROM payment_records WHERE con_id = ?1)'),
      total: await n('SELECT COUNT(*) AS n FROM registrations WHERE con_id = ?'),
      open: await n("SELECT COUNT(*) AS n FROM registrations WHERE con_id = ? AND status != 'purged'"),
      keep: await n("SELECT COUNT(*) AS n FROM registrations WHERE con_id = ? AND invite_ok = 1 AND status IN ('confirmed', 'waitlist', 'pending', 'purged')"),
    },
    sensitive: {
      purgedMs: cs.sensitivePurgedMs || 0,
      persons: await n(`SELECT COUNT(*) AS n FROM registrants WHERE con_id = ? AND (${SENSITIVE})`),
      notes: await n("SELECT COUNT(*) AS n FROM registrations WHERE con_id = ? AND note != ''"),
      polls: await n(`SELECT COUNT(*) AS n FROM meal_entries WHERE ${POLLS} AND (note != '' OR diet != 'normal')`),
    },
    messages: {
      purgedMs: cs.messagesPurgedMs || 0,
      chat: await n('SELECT COUNT(*) AS n FROM table_messages WHERE table_id IN (SELECT id FROM game_tables WHERE con_id = ?)'),
      direct: await n('SELECT COUNT(*) AS n FROM direct_messages WHERE con_id = ?'),
      market: await n('SELECT COUNT(*) AS n FROM market_messages WHERE item_id IN (SELECT id FROM market_items WHERE con_id = ?)'),
      push: await n('SELECT COUNT(*) AS n FROM push_subs WHERE con_id = ?'),
    },
    board: {
      purgedMs: cs.boardPurgedMs || 0,
      people: await n('SELECT COUNT(*) AS n FROM people WHERE con_id = ?'),
      tables: await n("SELECT COUNT(*) AS n FROM game_tables WHERE con_id = ? AND status != 'deleted'"),
    },
  });
}

async function check(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  if (!isDeleteWord((await readBody(req)).confirm)) fail(400, 'Zur Bestätigung bitte LÖSCHEN eintippen.');
}

export async function purgeRegistrations(req: Request, env: Env, con: ConRow) {
  await check(req, env, con);
  await doRegistrations(env, con);
  return purgeOverview(req, env, con);
}
async function doRegistrations(env: Env, con: ConRow) {
  await rememberSplit(env, con); // Steueraufteilung der Zahlungen, solange Personen und Preise noch da sind
  await captureSafe(env, con, 'regs'); // Kennzahlen zuerst (nur Zahlen, nach dem Ende; Fehler halten das Löschen nicht auf)
  const keep = "invite_ok = 1 AND status IN ('confirmed', 'waitlist', 'pending', 'purged')";
  const s = await loadRegSettings(env, con);
  await env.DB.batch([
    ...keepNoStmts(env, con.id),
    keepPaymentsStmt(env, con.id), // Zahlungsunterlagen zuerst festhalten (Name, Betrag, Verwendungszweck, Datum)
    env.DB.prepare('DELETE FROM mailing_recipients WHERE con_id = ?').bind(con.id),
    env.DB.prepare('DELETE FROM mailings WHERE con_id = ?').bind(con.id),
    env.DB.prepare('DELETE FROM invites WHERE con_id = ?').bind(con.id),
    // ohne Einwilligung: ganz weg
    env.DB.prepare(`DELETE FROM registrants WHERE registration_id IN (SELECT id FROM registrations WHERE con_id = ? AND NOT (${keep}))`).bind(con.id),
    env.DB.prepare(`DELETE FROM registrations WHERE con_id = ? AND NOT (${keep})`).bind(con.id),
    // mit Einwilligung: nur Name und E-Mail der anmeldenden Person bleiben
    env.DB.prepare("DELETE FROM cook_entries WHERE con_id = ? AND who LIKE 'r:%'").bind(con.id), // Koch-/Bestellangaben aus der Anmeldung
    env.DB.prepare('DELETE FROM registrants WHERE con_id = ? AND sort > 0').bind(con.id),
    env.DB.prepare('DELETE FROM access_mails WHERE registration_id IN (SELECT id FROM registrations WHERE con_id = ?)').bind(con.id),
    env.DB.prepare(`UPDATE registrants SET nickname = '', email = NULL, days = '[]', lodging_type_id = NULL, lodging_id = NULL, meals = 0, diet = 'normal',
      allergies = '', roommate_wish = '', room_group = 0, person_id = NULL, account_id = NULL, checked_in_ms = NULL, minor = 0, guardian = '', gender = '', smoker = '', meal_answers = '{}', meal_answers_at = '{}', tariff_id = '', pay_way = '', cost_kept = NULL, username_wish = '', helper = 0 WHERE con_id = ?`).bind(con.id),
    env.DB.prepare(`UPDATE registrations SET token_hash = 'geloescht:' || id, mail_token_hash = NULL, note = '', orga_note = '', billing = '', amount = 0, waived = 0, agreed = NULL, amount_override = NULL, paid_ms = NULL, paid_amount = NULL,
      access_sent_ms = 2, status = 'purged' WHERE con_id = ?`).bind(con.id), // nur noch Quelle für Einladungen: zählt nirgends als angemeldet
    env.DB.prepare('UPDATE registrations SET booking_details = NULL WHERE con_id = ?').bind(con.id), // Zahlungsart und Beleg (eigene Anweisung: der Zahlungsverlauf hält oben noch den alten Stand fest)
    env.DB.prepare('UPDATE reg_settings SET data = ?, updated_ms = ? WHERE con_id = ?').bind(JSON.stringify({ ...s, enabled: false, purgedMs: Date.now() }), Date.now(), con.id),
    ...dropBackupsStmts(env, con.id),
    bump(env, con.id), // Kocheinträge aus der Anmeldung stehen mit Namen auf der Pinnwand
  ]);
}

export async function purgeBoard(req: Request, env: Env, con: ConRow) {
  await check(req, env, con);
  await doBoard(env, con);
  return purgeOverview(req, env, con);
}
async function doBoard(env: Env, con: ConRow) {
  await captureSafe(env, con, 'board'); // Kennzahlen zuerst (nur Zahlen, nach dem Ende; Fehler halten das Löschen nicht auf)
  const settings = { ...settingsOf(con), boardPurgedMs: Date.now() };
  // Reihenfolge wegen Verweisen: erst Nachrichten/Tische, dann Personen (Rest hängt per CASCADE an Personen und Tischen)
  await env.DB.batch([
    env.DB.prepare("DELETE FROM cook_entries WHERE con_id = ? AND who NOT LIKE 'r:%'").bind(con.id), // wer kocht/bestellt, Kochteams (Angaben aus der Anmeldung gehören zu „Anmeldedaten“)
    env.DB.prepare('DELETE FROM direct_messages WHERE con_id = ?').bind(con.id),
    env.DB.prepare("DELETE FROM reports WHERE con_id = ? AND NOT (kind = 'privacy' AND status = 'open')").bind(con.id), // eine offene Datenschutz-Beschwerde muss noch beantwortet werden
    env.DB.prepare('DELETE FROM market_items WHERE con_id = ?').bind(con.id),
    env.DB.prepare('DELETE FROM game_wishes WHERE con_id = ?').bind(con.id),
    env.DB.prepare('DELETE FROM game_interest WHERE con_id = ?').bind(con.id),
    env.DB.prepare('DELETE FROM brought_games WHERE con_id = ?').bind(con.id),
    env.DB.prepare('DELETE FROM runde_einladung WHERE con_id = ?').bind(con.id), // Spielpartner: Einladungen (vor den Tischen)
    env.DB.prepare('DELETE FROM game_tables WHERE con_id = ?').bind(con.id),
    env.DB.prepare('DELETE FROM calendar_keys WHERE con_id = ?').bind(con.id), // Kalender-Abos (Schlüssel je Person)
    env.DB.prepare('DELETE FROM notify_prefs WHERE con_id = ?').bind(con.id), // Benachrichtigungs-Einstellungen
    env.DB.prepare('DELETE FROM runde_gesucht WHERE con_id = ?').bind(con.id), // Spielpartner: „Ich suche eine Runde“
    env.DB.prepare('DELETE FROM activity WHERE con_id = ?').bind(con.id),
    env.DB.prepare('DELETE FROM seen WHERE con_id = ?').bind(con.id),
    env.DB.prepare('DELETE FROM people WHERE con_id = ?').bind(con.id),
    ...['pin:', 'pinday:'].map(k => clearPrefixStmt(env, k + con.id + ':')),
    env.DB.prepare('UPDATE cons SET settings = ? WHERE id = ?').bind(JSON.stringify(settings), con.id),
    ...dropBackupsStmts(env, con.id),
    bump(env, con.id),
  ]);
}

export async function purgeSensitive(req: Request, env: Env, con: ConRow) {
  await check(req, env, con);
  await doSensitive(env, con);
  return purgeOverview(req, env, con);
}
/** Mit dem Tarif verschwindet die Ermäßigung: den Beitrag je Person als Zahl behalten, wenn er zum Betrag der Anmeldung passt. */
async function keepCosts(env: Env, con: ConRow) {
  const { results } = await env.DB.prepare(`SELECT p.*, g.amount + g.waived AS reg_sum, g.agreed AS reg_agreed FROM registrants p JOIN registrations g ON g.id = p.registration_id
    WHERE p.con_id = ? AND p.registration_id IN (SELECT registration_id FROM registrants WHERE con_id = ? AND tariff_id != '')`).bind(con.id, con.id).all<PersonRow & { registration_id: string; reg_sum: number; reg_agreed: string | null }>();
  if (!results.length) return [];
  const [s, types] = await Promise.all([loadRegSettings(env, con), typesOf(env, con)]), tmap = new Map(types.map(t => [t.id, t])), regs = new Map<string, typeof results>();
  for (const r of results) regs.set(r.registration_id, [...(regs.get(r.registration_id) || []), r]);
  // je Anmeldung zusammen rechnen: Ein fester Rabatt für den Zahlungsweg gilt nur einmal
  const agreed = new Map<string, string>();
  const kept = [...regs].flatMap(([id, ps]) => { const persons = ps.map(toIn), reg = { amount: ps[0].reg_sum, agreed: ps[0].reg_agreed }, c = pricedOf(reg, s, tmap, persons), fits = c.each.reduce((a, x) => a + x, 0) === ps[0].reg_sum;
    if (c.held) agreed.set(id, agreedWithout(reg, persons, c, fits)); // vereinbarte Preise bleiben, der Grund einer Ermäßigung nicht
    return fits ? ps.map((p, k) => env.DB.prepare('UPDATE registrants SET cost_kept = ? WHERE id = ?').bind(c.each[k], p.id)) : []; });
  return [...kept, ...agreedStmts(env, agreed)];
}
async function doSensitive(env: Env, con: ConRow) {
  await env.DB.batch([
    ...await keepCosts(env, con),
    env.DB.prepare(`UPDATE registrants SET allergies = '', diet = 'normal', smoker = '', gender = '', minor = 0, guardian = '', roommate_wish = '', room_group = 0, tariff_id = '' WHERE con_id = ? AND (${SENSITIVE})`).bind(con.id),
    env.DB.prepare("UPDATE registrations SET note = '' WHERE con_id = ? AND note != ''").bind(con.id),
    env.DB.prepare(`UPDATE meal_entries SET note = '', diet = 'normal' WHERE ${POLLS} AND (note != '' OR diet != 'normal')`).bind(con.id),
    markDone(env, con, 'sensitivePurgedMs'), ...dropBackupsStmts(env, con.id),
    bump(env, con.id),
  ]);
}

export async function purgeMessages(req: Request, env: Env, con: ConRow) {
  await check(req, env, con);
  await doMessages(env, con);
  return purgeOverview(req, env, con);
}
async function doMessages(env: Env, con: ConRow) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM table_messages WHERE table_id IN (SELECT id FROM game_tables WHERE con_id = ?)').bind(con.id),
    env.DB.prepare('DELETE FROM table_reads WHERE table_id IN (SELECT id FROM game_tables WHERE con_id = ?)').bind(con.id),
    env.DB.prepare('DELETE FROM direct_messages WHERE con_id = ?').bind(con.id),
    env.DB.prepare('DELETE FROM market_messages WHERE item_id IN (SELECT id FROM market_items WHERE con_id = ?)').bind(con.id),
    env.DB.prepare('DELETE FROM push_subs WHERE con_id = ?').bind(con.id),
    env.DB.prepare("DELETE FROM reports WHERE con_id = ? AND kind IN ('chat', 'dm', 'marketmsg')").bind(con.id), // Meldungen enthalten den Wortlaut
    markDone(env, con, 'messagesPurgedMs'), ...dropBackupsStmts(env),
    bump(env, con.id),
  ]);
}

/* ---------- Automatisch löschen: je Schritt „X Tage nach der Con“ (Admin schaltet ein, mit Bestätigung) ---------- */
const DAY = 864e5;
export const STEPS = ['sensitive', 'messages', 'regs', 'board'] as const;
export type Step = typeof STEPS[number];
export const AUTO_DAYS = [1, 3, 7, 14, 30, 60, 90, 180, 365] as const;
export const STEP_NAME: Record<Step, string> = { sensitive: 'Sensible Daten', messages: 'Private Nachrichten', regs: 'Anmeldedaten', board: 'Pinnwand-Daten' };
const RUN: Record<Step, (env: Env, con: ConRow) => Promise<void>> = { sensitive: doSensitive, messages: doMessages, regs: doRegistrations, board: doBoard };
/** Eingestellte Automatik einer Con: Schritt → Tage nach dem Ende (fehlt = aus). */
export function autoOf(con: ConRow): Partial<Record<Step, number>> {
  const a = (settingsOf(con) as unknown as { autoPurge?: Record<string, unknown> }).autoPurge || {};
  const out: Partial<Record<Step, number>> = {};
  for (const k of STEPS) { const n = Number(a[k]); if ((AUTO_DAYS as readonly number[]).includes(n)) out[k] = n; }
  return out;
}
/** Ab wann die Löschfristen zählen: Ende der Con – bzw. der Zeitpunkt, an dem das Ende nachträglich in die Vergangenheit
 *  gelegt wurde (ein Vertipper im Datum löscht so nicht sofort, sondern frühestens nach der eingestellten Frist). */
export const purgeBaseMs = (con: ConRow) => Math.max(range(con).endMs, Number((settingsOf(con) as unknown as { endMovedMs?: number }).endMovedMs) || 0);
/** Schon erledigt? (dann läuft der Schritt nicht noch einmal) */
export async function doneMs(env: Env, con: ConRow, k: Step): Promise<number> {
  if (k === 'regs') return ((await loadRegSettings(env, con)) as unknown as { purgedMs?: number }).purgedMs || 0;
  const cs = settingsOf(con) as unknown as Record<string, number | undefined>;
  return cs[{ sensitive: 'sensitivePurgedMs', messages: 'messagesPurgedMs', board: 'boardPurgedMs' }[k]] || 0;
}

/** Admin: Automatik für einen Schritt ein- (Tage, mit „LÖSCHEN“) oder ausschalten (days: 0). */
export async function purgeAuto(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  const b = await readBody(req), step = String(b.step ?? '') as Step, days = Number(b.days ?? 0);
  if (!STEPS.includes(step)) fail(400, 'Unbekannter Schritt.');
  if (days && !(AUTO_DAYS as readonly number[]).includes(days)) fail(400, 'Bitte eine der angebotenen Fristen wählen.');
  if (days && !isDeleteWord(b.confirm)) fail(400, 'Zur Bestätigung bitte LÖSCHEN eintippen.');
  await env.DB.batch([
    days ? env.DB.prepare(`UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.autoPurge.${step}', ?) WHERE id = ?`).bind(days, con.id)
      : env.DB.prepare(`UPDATE cons SET settings = json_remove(COALESCE(NULLIF(settings, ''), '{}'), '$.autoPurge.${step}') WHERE id = ?`).bind(con.id),
  ]);
  return purgeOverview(req, env, con);
}

/** Zeitplan: fällige Schritte ausführen (je Con und Schritt höchstens einmal). Ergebnis für Log und Protokoll. */
export async function autoPurge(env: Env, now = Date.now()): Promise<string[]> {
  if (isDemo(env)) return []; // Demo: die Nacht setzt ohnehin zurück
  const { results } = await env.DB.prepare("SELECT * FROM cons WHERE settings LIKE '%autoPurge%'").all<ConRow>();
  const done: string[] = [];
  for (const con of results) {
    const auto = autoOf(con), endMs = range(con).endMs, base = purgeBaseMs(con);
    for (const k of STEPS) {
      const d = auto[k];
      if (!d || now < base + d * DAY || await doneMs(env, con, k) >= endMs) continue; // vor dem Ende gelöscht (Testdaten) zählt nicht
      const fresh = (await env.DB.prepare('SELECT * FROM cons WHERE id = ?').bind(con.id).first<ConRow>()) || con;
      await RUN[k](env, fresh);
      await logSystem(env, 'Daten nach der Con', STEP_NAME[k] + ' automatisch gelöscht (' + d + (d === 1 ? ' Tag' : ' Tage') + ' nach der Con)', '', { id: con.id, name: con.name });
      done.push(con.name + ': ' + STEP_NAME[k]);
    }
  }
  return done;
}
