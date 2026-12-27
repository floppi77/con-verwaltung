import { erasedStmt } from '../../sicherung';
import type { Env } from '../../env';
import { mailMsg } from '../../demo/demo-basis';
import { modulesOf, paidOk, paidOkSql } from '../../modulkatalog';
import { ApiError, json, readBody } from '../../http';
import { PBKDF2_ITERATIONS, hashPassword, randomToken, safeEqual, sha256Hex, verifyPassword } from '../../crypto';
import { attempt, giveBack, checkLock, clearFails, clientIp, recordFail, takeTry } from '../../lock';
import { type ConRow, GONE_MSG, boardGone, bump, needBoard, requireOrga, reauthLive } from '../../con';
import { nameKey } from '../../rules';
import { findByFull, freeDisplayName, freeNickName, nameCandidates, nameModeOf } from '../../names';
import { EMAIL, mailBudget, mailDown, mailCfg, mailLeft, sendMail } from '../../mail';
import { euro, loadRegSettings } from '../anmeldung/registration';
import { base32Encode, groupSecret, newSecret, otpauthUri, verifyCode } from '../../totp';
import { qrSvg } from '../../qr';
import { cancelText, conDate, euroL } from '../../textvars';
import { type Lang, defaultLang, keep, langOf } from '../../i18n/i18n';
import { touchAccount } from './aktiv';
import { PURGE_YEARS, accountPurgeYears } from './frist';
import { freshLinkOn } from './frischer-link';

/**
 * Teilnehmer-Konten (Benutzername + Passwort, optional Zwei-Faktor) – über alle Cons hinweg.
 *  - Entstehen, sobald eine Anmeldung bestätigt und bezahlt ist (kostenlos zählt als bezahlt): Zugangs-Mail mit
 *    Benutzername und „Passwort festlegen“-Link (nie ein Passwort per Mail). Versand über eine Kehrschleife
 *    (registrations.access_sent_ms, je Person access_mails), damit nichts doppelt oder verloren geht.
 *  - Je Con gibt es weiter eine Pinnwand-Person (people) – sie gehört zum Konto (people.account_id). Die Anmeldung am
 *    Gerät gilt für alle Cons; beim Öffnen einer anderen Con wird sie still gegen die Person dieser Con getauscht.
 *  - Konten bleiben, bis die Person sie löscht oder löschen lässt (steht in der Zugangs-Mail).
 */
const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };
const SETUP_MS = 14 * 864e5, STALE_MS = 10 * 60e3, ACCESS_BATCH = 8;
/** Zugangs-Mail abgelehnt: nach 15 Minuten, 2 und 12 Stunden noch einmal, dann ist Schluss (die Orga sieht es in der Liste). */
const RETRY_MS = [15 * 60e3, 2 * 3600e3, 12 * 3600e3], ACCESS_TRIES = RETRY_MS.length + 1;
export type TfaMode = 'off' | 'optional' | 'required';

export interface AccountRow {
  id: string; username: string; first_name: string; last_name: string; nickname: string; email: string; match_key: string;
  pw_hash: string; pw_salt: string; iterations: number; totp_secret: string; totp_pending: string; totp_last: number; totp_recovery: string;
  setup_hash: string; setup_expires: number; created_ms: number; last_login_ms: number;
}
interface Registrant { id: string; registration_id: string; con_id: string; first_name: string; last_name: string; nickname: string; email: string | null; person_id: string | null; account_id: string | null; sort: number; username_wish?: string }
interface Reg { id: string; con_id: string; email: string; token_hash: string; status: string; created_ms: number; amount: number; amount_override: number | null; paid_ms: number | null; paid_amount: number | null; access_sent_ms: number | null }
/** people.account_id = REVOKED: Zugang beendet (Storno, Konto gelöscht) – Name bleibt gesperrt, niemand kann ihn per PIN übernehmen. */
export const REVOKED = '-';
const PURGED = "g.token_hash NOT LIKE 'geloescht:%'";

/* ---------- Namen ---------- */
export const matchKey = (email: string, first: string, last: string) => email.trim().toLowerCase() + '|' + nameKey(first) + '|' + nameKey(last);
/** Kandidaten für den Anzeigenamen: „Anna Al.“, „Anna Alb.“ … „Anna Albers“, dann „Anna Albers 2“ … */
export { nameCandidates } from '../../names';
const slug = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
/** Ist der Benutzername noch frei (Teilnehmer-Konten und Admins)? */
export async function usernameFree(env: Env, u: string): Promise<boolean> {
  return !(await env.DB.prepare('SELECT 1 AS x FROM accounts WHERE username = ?').bind(u).first()) && !(await env.DB.prepare('SELECT 1 AS x FROM admins WHERE username = ?').bind(u).first());
}
const USERNAME_RE = /^[a-z0-9äöüß._-]{3,32}$/;
async function freeUsername(env: Env, first: string, last: string): Promise<string> {
  const base = ([slug(first), slug(last)].filter(Boolean).join('.') || 'gast').slice(0, 28).replace(/\.$/, '');
  for (let i = 1; i < 200; i++) {
    const u = i === 1 ? base : base + i;
    if (!(await env.DB.prepare('SELECT 1 AS x FROM accounts WHERE username = ?').bind(u).first()) && !(await env.DB.prepare('SELECT 1 AS x FROM admins WHERE username = ?').bind(u).first())) return u;
  }
  return base + '.' + crypto.randomUUID().slice(0, 6);
}
export function validUsername(v: unknown): string {
  const u = String(v ?? '').trim().toLowerCase();
  if (!/^[a-z0-9äöüß._-]{3,32}$/.test(u)) fail(400, 'Der Benutzername braucht 3 bis 32 Zeichen: Buchstaben, Ziffern, Punkt, Bindestrich oder Unterstrich, ohne Leerzeichen.');
  return u;
}
function validPassword(v: unknown): string {
  const p = String(v ?? '');
  if (p.length < 8) fail(400, 'Das Passwort braucht mindestens 8 Zeichen.');
  if (p.length > 200) fail(400, 'Das Passwort ist zu lang.');
  return p;
}

/* ---------- Einstellung: Zwei-Faktor für Teilnehmende ---------- */
export async function tfaMode(env: Env): Promise<TfaMode> {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'account_2fa'").first<{ value: string }>();
  const v = r ? JSON.parse(r.value) : 'optional'; // Standard: freiwillig – jede Person kann Zwei-Faktor selbst einschalten
  return v === 'off' || v === 'required' ? v : 'optional';
}

/* ---------- Konto und Pinnwand-Person zur angemeldeten Person ---------- */
async function ensureAccount(env: Env, reg: Reg, r: Registrant): Promise<AccountRow> {
  if (r.account_id) { const a = await env.DB.prepare('SELECT * FROM accounts WHERE id = ?').bind(r.account_id).first<AccountRow>(); if (a) return a; }
  const email = (r.email || reg.email).trim().toLowerCase(), key = matchKey(email, r.first_name, r.last_name);
  const find = () => env.DB.prepare('SELECT * FROM accounts WHERE match_key = ? ORDER BY created_ms LIMIT 1').bind(key).first<AccountRow>();
  let a = await find();
  // Anlegen in einer Anweisung und nur, solange es keins gibt: Zugangs-Mail und „Auf die Pinnwand“ können gleichzeitig hier sein
  for (let i = 0; i < 4 && !a; i++) {
    // Wunsch aus dem Anmeldeformular, wenn er (noch) frei ist – sonst Vorschlag vorname.nachname
    const wish = String(r.username_wish || '').trim().toLowerCase(), now = Date.now();
    const username = !i && wish && USERNAME_RE.test(wish) && await usernameFree(env, wish) ? wish : await freeUsername(env, r.first_name, r.last_name);
    try {
      await env.DB.prepare(`INSERT INTO accounts (id, username, first_name, last_name, nickname, email, match_key, created_ms, last_active_ms)
          SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8 WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE match_key = ?7)`)
        .bind(crypto.randomUUID(), username, r.first_name, r.last_name, r.nickname || '', email, key, now).run();
    } catch (e) { if (!/UNIQUE/i.test(String((e as Error)?.message))) throw e; } // Benutzername gerade vergeben: nächster Vorschlag
    a = await find();
  }
  if (!a) return fail(409, 'Für ' + r.first_name + ' ließ sich gerade kein Konto anlegen. Bitte noch einmal versuchen.');
  // neue Anmeldung zu einer Con zählt als Nutzung des Kontos
  await env.DB.batch([env.DB.prepare('UPDATE registrants SET account_id = ? WHERE id = ?').bind(a.id, r.id),
    env.DB.prepare('UPDATE accounts SET last_active_ms = ?, purge_warned_ms = 0 WHERE id = ?').bind(Date.now(), a.id)]);
  return a;
}
/** Pinnwand-Person dieser Con zum Konto (vorhandene Verknüpfung nutzen, sonst mit freiem Anzeigenamen anlegen). */
async function ensurePerson(env: Env, conId: string, a: AccountRow, r: Registrant): Promise<{ id: string; name: string }> {
  const nickMode = (await env.DB.prepare("SELECT json_extract(settings, '$.nameMode') AS m FROM cons WHERE id = ?").bind(conId).first<{ m: string | null }>())?.m === 'nick';
  if (r.person_id) {
    const p = await env.DB.prepare('SELECT id, name, account_id FROM people WHERE id = ? AND con_id = ?').bind(r.person_id, conId).first<{ id: string; name: string; account_id: string | null }>();
    if (p && (!p.account_id || p.account_id === REVOKED || p.account_id === a.id)) {
      if (p.account_id !== a.id) await env.DB.batch([env.DB.prepare('UPDATE people SET account_id = ? WHERE id = ?').bind(a.id, p.id), bump(env, conId)]);
      return p;
    }
  }
  let p = await env.DB.prepare('SELECT id, name FROM people WHERE con_id = ? AND account_id = ?').bind(conId, a.id).first<{ id: string; name: string }>();
  if (!p) {
    const id = crypto.randomUUID();
    for (let i = 0; i < 3 && !p; i++) {
      // „Nur Nicknamen“: der Nickname ist der Name (ohne Nickname: wie sonst „Anna Al.“)
      const nickOnly = nickMode && !!(r.nickname || a.nickname || '').trim();
      const name = nickOnly ? await freeNickName(env, conId, (r.nickname || a.nickname || '').trim()) : await freeDisplayName(env, conId, r.first_name, r.last_name);
      try {
        // nur, solange das Konto hier noch niemanden hat (gleichzeitig: Zugangs-Mail und „Auf die Pinnwand“)
        const ins = await env.DB.prepare(`INSERT INTO people (id, con_id, name, name_key, nickname, account_id, created_ms, first_name, last_name)
            SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 WHERE NOT EXISTS (SELECT 1 FROM people WHERE con_id = ?2 AND account_id = ?6)`)
          .bind(id, conId, name, nameKey(name), nickOnly ? '' : (r.nickname || a.nickname || '').slice(0, 20), a.id, Date.now(), r.first_name, r.last_name).run();
        p = ins.meta.changes ? { id, name } : await env.DB.prepare('SELECT id, name FROM people WHERE con_id = ? AND account_id = ?').bind(conId, a.id).first<{ id: string; name: string }>();
      } catch (e) { if (!/UNIQUE/i.test(String((e as Error)?.message))) throw e; }
    }
    if (!p) fail(409, 'Für ' + r.first_name + ' ließ sich kein freier Pinnwand-Name finden.');
  }
  await env.DB.prepare('UPDATE registrants SET person_id = ? WHERE id = ?').bind(p!.id, r.id).run();
  return p!;
}
const eligible = (g: Reg, con: ConRow) => g.status === 'confirmed' && !g.token_hash.startsWith('geloescht:') && paidOk(con, g);
async function newSetupLink(env: Env, a: AccountRow, origin: string, slugName: string) {
  const token = randomToken();
  await env.DB.prepare('UPDATE accounts SET setup_hash = ?, setup_expires = ? WHERE id = ?').bind(await sha256Hex(token), Date.now() + SETUP_MS, a.id).run();
  return origin + '/c/' + slugName + '#konto=' + token;
}

const registrantsOf = async (env: Env, regId: string) =>
  (await env.DB.prepare('SELECT * FROM registrants WHERE registration_id = ? ORDER BY sort').bind(regId).all<Registrant>()).results;
/**
 * Zugang für Personen einer Anmeldung vorbereiten: Konten, Pinnwand-Personen, Links zum Passwort-Festlegen.
 * Liefert je Person die Angaben für die Mail (oder zum Weitergeben, wenn kein Mailversand eingerichtet ist).
 */
async function prepareAccess(env: Env, con: ConRow, reg: Reg, origin: string, who: Registrant[]) {
  const out: { id: string; first: string; last: string; display: string; username: string; link: string | null; wishMissed?: boolean; hadAccount?: boolean }[] = [];
  for (const r of who) {
    const a = await ensureAccount(env, reg, r), p = await ensurePerson(env, con.id, a, r);
    const wish = String(r.username_wish || '').trim().toLowerCase();
    out.push({ id: r.id, first: r.first_name, last: r.last_name, display: p.name, username: a.username,
      link: a.pw_hash ? null : await newSetupLink(env, a, origin, con.slug), wishMissed: !!wish && wish !== a.username, hadAccount: !!a.pw_hash });
  }
  return out;
}
/** Zugangs-Mail (deutsch; feste Sätze werden beim Versand übersetzt, keep(…) bleibt). */
function accessText(con: ConRow, reg: Reg, people: Awaited<ReturnType<typeof prepareAccess>>, direct: boolean, origin: string, greet: string, forwarded: { first: string; email: string }[], storno = '', L: Lang = 'de', purge = 0, by = '') {
  const paid = reg.paid_ms !== null && (reg.paid_amount ?? reg.amount_override ?? reg.amount) > 0;
  const lines = people.map(p => '• ' + keep(p.first + ' ' + p.last) + ' – auf der Pinnwand: „' + keep(p.display) + '“\n' +
    '  Benutzername: ' + keep(p.username) + ' (nur zum Einloggen)\n' +
    (p.wishMissed ? (p.hadAccount ? '  Du hast schon ein Konto – es bleibt bei diesem Benutzernamen (ändern: auf der Pinnwand unter „Anmelden & Benachrichtigungen“).\n'
      : '  Dein Wunsch war leider schon vergeben – beim Passwort-Festlegen kannst du den Benutzernamen noch ändern.\n') : '') +
    (!p.link ? '  Du hast schon ein Passwort – einfach anmelden.' : direct ? '  Direkt anmelden (14 Tage gültig): ' + keep(p.link) : '  Passwort festlegen (einmal, 14 Tage gültig): ' + keep(p.link)));
  const tap = direct && people.some(p => p.link);
  // Begleitpersonen ohne eigene E-Mail-Adresse: Ihr Zugang steht in dieser Mail, die anmeldende Person gibt ihn weiter
  const passOn = by ? [] : people.slice(1);
  return 'Hallo ' + keep(greet) + ',\n\n' +
    (by ? keep(by) + ' hat dich für ' + keep(con.name) + ' angemeldet, dein Platz ist bestätigt.' : paid ? 'deine Zahlung über ' + keep(euroL(reg.paid_amount ?? reg.amount_override ?? reg.amount, L)) + ' für ' + keep(con.name) + ' ist angekommen – danke!' : 'deine Anmeldung für ' + keep(con.name) + ' ist bestätigt.') + '\n\n' +
    'Dein Zugang zur Spieltisch-Pinnwand (' + keep(conDate(con, L)) + '):\n\n' + lines.join('\n\n') + '\n\n' +
    (passOn.length ? passOn.map(p => 'Den Zugang für ' + keep(p.first) + ' bitte weitergeben.').join('\n') + '\nJede Person hat ein eigenes Konto und meldet sich mit ihrem eigenen Benutzernamen an.\n\n' : '') +
    (forwarded.length ? forwarded.map(f => 'Der Zugang für ' + keep(f.first) + ' geht direkt an ' + keep(f.email) + '.').join('\n') + '\n\n' : '') +
    (paid && storno ? 'Falls du doch nicht kommen kannst: ' + keep(storno) + '\n\n' : '') +
    (tap ? 'Ein Tipp auf den Link genügt, ein Passwort brauchst du nicht. Danach bleibst du auf dem Gerät angemeldet. Auf einem weiteren Gerät öffnest du einfach denselben Link. Gib ihn nicht weiter: Wer ihn hat, ist als du angemeldet.\n\nPinnwand: ' + origin + '/c/' + con.slug + '\nLink abgelaufen? Einfach trotzdem antippen, dann kannst du dir einen neuen schicken lassen.\n\n'
      : 'Pinnwand: ' + origin + '/c/' + con.slug + '\nDort unten „Anmelden & Benachrichtigungen“ › „Anmelden“. Danach bleibst du auf dem Gerät angemeldet.\n\n') +
    (by ? 'Deine E-Mail-Adresse hat ' + keep(by) + ' bei der Anmeldung angegeben. Änderungen an der Anmeldung laufen über diese Person oder die Orga.\n\n' : '') +
    '—\nDein Zugang bleibt für künftige Cons bestehen, bis du ihn löschst: auf der Pinnwand unter „Anmelden & Benachrichtigungen“ › „Konto löschen“, oder die Orga bitten.' +
    (purge === 1 ? '\nWird er ein Jahr lang nicht benutzt, löschen wir ihn automatisch (einen Monat vorher kommt eine E-Mail).'
      : purge ? '\nWird er ' + purge + ' Jahre lang nicht benutzt, löschen wir ihn automatisch (einen Monat vorher kommt eine E-Mail).' : '');
}

/** Die Orga-Anfrage merkt sich die öffentliche Adresse – für Mails aus der Zeitsteuerung (dort gibt es keine Anfrage). */
export async function rememberOrigin(env: Env, origin: string) {
  if (!/^https:\/\//.test(origin)) return;
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('public_origin', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE value != excluded.value").bind(JSON.stringify(origin)).run();
}
export async function publicOrigin(env: Env, origin?: string) {
  if (origin) return origin;
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'public_origin'").first<{ value: string }>();
  return r ? JSON.parse(r.value) as string : '';
}

/** Eigene Adresse einer Begleitperson: Dorthin geht ihr Zugang. Leer: Er steht in der Mail der anmeldenden Person. */
const ownMail = (g: Reg, r: Registrant) => { const m = r.sort > 0 ? (r.email || '').trim().toLowerCase() : ''; return m !== g.email.toLowerCase() && EMAIL.test(m) ? m : ''; };
/**
 * Ergebnis je Person festhalten – nur, wenn die Adresse noch dieselbe ist wie beim Versand. Wurde sie währenddessen geändert,
 * bleibt die Person offen und bekommt ihre Mail beim nächsten Lauf an die neue Adresse.
 */
const noteStmt = (env: Env, g: Reg, who: Registrant[], own: boolean, ok: boolean, now = Date.now()) => env.DB.prepare(
  `INSERT INTO access_mails (registrant_id, registration_id, sent_ms, tries, next_ms)
    SELECT r.id, g.id, ?4, ?5, ?6 FROM json_each(?2) j JOIN registrants r ON r.id = json_extract(j.value, '$.id') JOIN registrations g ON g.id = r.registration_id
    WHERE g.id = ?1 AND COALESCE(r.email, '') = json_extract(j.value, '$.email') AND (?3 IS NULL OR g.email = ?3)
    ON CONFLICT(registrant_id) DO UPDATE SET sent_ms = excluded.sent_ms, tries = CASE WHEN ?4 IS NULL THEN tries + 1 ELSE 0 END,
      next_ms = CASE WHEN ?4 IS NOT NULL THEN 0 WHEN tries < 2 THEN ?7 ELSE ?8 END`)
  .bind(g.id, JSON.stringify(who.map(r => ({ id: r.id, email: r.email || '' }))), own ? null : g.email, ok ? now : null, ok ? 0 : 1, ok ? 0 : now + RETRY_MS[0], now + RETRY_MS[1], now + RETRY_MS[2]);
/** Wer in dieser Anmeldung noch eine Zugangs-Mail bekommt (r = registrants, m = access_mails); mit ?1 = jetzt: wer gerade dran ist. */
const openSql = (reg: string, due = '') => `EXISTS (SELECT 1 FROM registrants r LEFT JOIN access_mails m ON m.registrant_id = r.id
  WHERE r.registration_id = ${reg} AND m.sent_ms IS NULL AND COALESCE(m.tries, 0) < ${ACCESS_TRIES}${due && ` AND COALESCE(m.next_ms, 0) <= ${due}`})`;
/** Adressen, an die eine Zugangs-Mail nicht hinausging (für die Orga-Liste). */
export async function failedAccess(env: Env, conId: string): Promise<Map<string, string[]>> {
  const { results } = await env.DB.prepare(`SELECT DISTINCT g.id, CASE WHEN r.sort > 0 AND COALESCE(r.email, '') != '' THEN lower(r.email) ELSE g.email END AS mail
      FROM access_mails m JOIN registrants r ON r.id = m.registrant_id JOIN registrations g ON g.id = r.registration_id
      WHERE g.con_id = ? AND g.status = 'confirmed' AND m.sent_ms IS NULL AND m.tries > 0`).bind(conId).all<{ id: string; mail: string }>();
  const out = new Map<string, string[]>();
  for (const r of results) out.set(r.id, [...(out.get(r.id) || []), r.mail]);
  return out;
}

/**
 * Kehrschleife: fällige Zugangs-Mails verschicken (bestätigt + bezahlt/kostenlos, noch nicht verschickt, Con nicht vorbei).
 * Zeitgesteuert alle 20 Minuten und gleich nach „bezahlt“. Zeilen werden vor dem Versand beansprucht (negativer Zeitstempel).
 * Jede Adresse zählt für sich: Eine abgelehnte hält die übrigen nicht auf, und niemand bekommt seine Mail deshalb doppelt.
 */
export async function processAccess(env: Env, max = ACCESS_BATCH, origin?: string, onlyId?: string): Promise<{ sent: number; failed: number }> {
  const res = { sent: 0, failed: 0 };
  const base = await publicOrigin(env, origin);
  if (!base || !(await mailCfg(env))) return res;
  const now = Date.now(), today = new Date().toISOString().slice(0, 10);
  if ((await mailLeft(env)) <= 0) return res; // Kontingent aufgebraucht: morgen weiter
  const due = `g.status = 'confirmed' AND (g.access_sent_ms IS NULL OR (g.access_sent_ms < 0 AND g.access_sent_ms > ?1)) AND ${paidOkSql('g.')} AND ${PURGED} AND ${openSql('g.id', '?3')}`;
  // Erst die Cons bestimmen, die überhaupt Zugangs-Mails verschicken (Teilnehmer-Konten an, Pinnwand-Daten noch da) – sonst hielten
  // Anmeldungen anderer Cons die Schlange auf
  const cons = new Map((await env.DB.prepare(`SELECT * FROM cons c WHERE c.status != 'archived' AND c.last_day >= ?2 AND EXISTS (SELECT 1 FROM registrations g WHERE g.con_id = c.id AND ${due})`)
    .bind(-(now - STALE_MS), today, now).all<ConRow>()).results.filter(c => !boardGone(c) && modulesOf(c).konten).map(c => [c.id, c]));
  if (!cons.size) return res;
  const { results } = await env.DB.prepare(`SELECT g.* FROM registrations g WHERE ${due} AND g.con_id IN (SELECT value FROM json_each(?2)) AND (?5 = '' OR g.id = ?5)
      ORDER BY g.created_ms LIMIT ?4`).bind(-(now - STALE_MS), JSON.stringify([...cons.keys()]), now, max, onlyId || '').all<Reg>();
  const purge = await accountPurgeYears(env), direct = (await tfaMode(env)) !== 'required';
  const L = await defaultLang(env); // Zugang kommt nach Zahlung bzw. Zusage der Orga: Sprache der Instanz
  let empty = false; // Tageskontingent aufgebraucht
  for (const { id, access_sent_ms, con_id } of results) {
    if (empty) break;
    // Beanspruchen liefert den jetzigen Stand (Adresse!), nicht den von der Abfrage oben
    const g = await env.DB.prepare('UPDATE registrations SET access_sent_ms = ? WHERE id = ? AND (access_sent_ms IS NULL OR access_sent_ms = ?) RETURNING *').bind(-now, id, access_sent_ms).first<Reg>();
    if (!g) continue;
    const con = cons.get(con_id)!, all = await registrantsOf(env, g.id);
    const state = new Map((await env.DB.prepare('SELECT registrant_id, sent_ms, tries, next_ms FROM access_mails WHERE registration_id = ?').bind(g.id)
      .all<{ registrant_id: string; sent_ms: number | null; tries: number; next_ms: number }>()).results.map(x => [x.registrant_id, x]));
    const open = (r: Registrant) => { const x = state.get(r.id); return !x || (x.sent_ms === null && x.tries < ACCESS_TRIES && x.next_ms <= now); };
    const own = all.filter(r => ownMail(g, r)), main = all.filter(r => !ownMail(g, r)), by = all[0];
    // Erst die anmeldende Person (mit allen ohne eigene Adresse), dann je eine Mail an die übrigen – nur, wer noch keine hat
    const jobs = [...(main.some(open) ? [{ who: main, to: g.email }] : []), ...own.filter(open).map(r => ({ who: [r], to: ownMail(g, r) }))];
    let sent = false, failed = false;
    for (const { who, to } of jobs) {
      const mine = who !== main;
      let ok = false;
      try {
        const people = await prepareAccess(env, con, g, base, who);
        if ((await mailBudget(env)) <= 0) { empty = true; break; }
        await sendMail(env, { kind: 'zugang', con: con.id }, to, 'Dein Zugang zur Pinnwand: ' + keep(con.name), mine ? accessText(con, g, people, direct, base, people[0].first, [], '', L, purge, by.first_name + ' ' + by.last_name)
          : accessText(con, g, people, direct, base, people[0].first, own.map(r => ({ first: r.first_name, email: ownMail(g, r) })), cancelText(await loadRegSettings(env, con), L), L, purge), L);
        ok = true;
      } catch (e) { console.error('zugang', e); if (mailDown(e)) { empty = true; break; } } // Versand gestört: später weiter, zählt nicht
      await noteStmt(env, g, who, mine, ok).run();
      if (ok) sent = true; else failed = true;
    }
    // Erledigt ist die Anmeldung erst, wenn niemand mehr offen ist (Kontingent leer, späterer Versuch, Adresse gerade geändert)
    await env.DB.prepare(`UPDATE registrations SET access_sent_ms = CASE WHEN ${openSql('?1')} THEN NULL ELSE ?2 END WHERE id = ?1 AND access_sent_ms = ?3`).bind(g.id, Date.now(), -now).run();
    if (sent) res.sent++;
    if (failed) res.failed++;
  }
  return res;
}
/**
 * Neue E-Mail-Adresse einer angemeldeten Person (Begleitperson bekommt eine eigene, Tippfehler berichtigt): Ihr Konto zieht mit, sonst
 * gingen Zugang und neue Anmelde-Links weiter an die alte. Das gilt nur für Konten, die allein aus dieser Anmeldung stammen. Hat die
 * Person schon ein Passwort oder sich mit dem Link aus ihrer eigenen Mail angemeldet, darf es nur die Orga – die Anmeldung allein soll
 * kein Konto übernehmen können, das jemand anderes benutzt.
 */
export interface NewMail { id: string; first: string; last: string; mail: string }
export async function mailMoves(env: Env, regId: string, was: string, list: NewMail[], admin = false) {
  if (!list.length) return [];
  const { results } = await env.DB.prepare(`SELECT r.id, a.id AS acc, a.email, a.pw_hash != '' AS pw, (a.last_login_ms > 0 AND r.sort > 0 AND a.email != ?3) AS used, a.created_ms >= g.created_ms
        AND NOT EXISTS (SELECT 1 FROM registrants o WHERE o.account_id = a.id AND o.registration_id != g.id) AS own
      FROM registrants r JOIN registrations g ON g.id = r.registration_id JOIN accounts a ON a.id = r.account_id
      WHERE g.id = ?1 AND r.id IN (SELECT value FROM json_each(?2))`).bind(regId, JSON.stringify(list.map(x => x.id)), was.trim().toLowerCase()).all<{ id: string; acc: string; email: string; pw: number; used: number; own: number }>();
  return results.flatMap(r => { const n = list.find(x => x.id === r.id)!; return n.mail === r.email ? [] : [{ ...n, acc: r.acc, was: r.email, pw: !!r.pw, used: !!r.used, ok: !!r.own && ((!r.pw && !r.used) || admin) }]; });
}
/** Nach dem Speichern: Konten umziehen, Zugangs-Mail neu vormerken. Liefert, ob eine Mail fällig ist. */
/** was: Adresse der Anmeldung vor dem Speichern. */
export async function followMails(env: Env, conId: string, regId: string, was: string, list: NewMail[], admin = false) {
  let live = false; const sends: string[] = [];
  for (const m of await mailMoves(env, regId, was, list, admin)) {
    if (!m.ok) continue;
    const key = matchKey(m.mail, m.first, m.last);
    // Die Person hat unter dieser Adresse schon ein Konto (frühere Con): dieses nehmen, das neue ohne Passwort fällt weg
    const old = m.pw ? null : await env.DB.prepare(`SELECT id FROM accounts a WHERE match_key = ?1 AND id != ?2
        AND NOT EXISTS (SELECT 1 FROM people p WHERE p.con_id = ?3 AND p.account_id = a.id) ORDER BY created_ms LIMIT 1`).bind(key, m.acc, conId).first<{ id: string }>();
    if (old) {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM person_sessions WHERE person_id IN (SELECT id FROM people WHERE account_id = ?)').bind(m.acc), // Geräte ohne Passwort kommen nicht auf das bestehende Konto
        env.DB.prepare('UPDATE people SET account_id = ? WHERE account_id = ?').bind(old.id, m.acc),
        env.DB.prepare('UPDATE registrants SET account_id = ? WHERE account_id = ?').bind(old.id, m.acc),
        env.DB.prepare('DELETE FROM account_sessions WHERE account_id = ?').bind(m.acc),
        env.DB.prepare('DELETE FROM accounts WHERE id = ?').bind(m.acc),
      ]);
      live = true;
    } else {
      // Der Link an die bisherige Adresse gilt nicht mehr; ohne Passwort enden auch die Anmeldungen, die er geöffnet hat
      await env.DB.prepare("UPDATE accounts SET email = ?1, match_key = ?2, setup_hash = '', setup_expires = 0 WHERE id = ?3").bind(m.mail, key, m.acc).run();
      if (m.used) { await env.DB.prepare('DELETE FROM account_sessions WHERE account_id = ?').bind(m.acc).run(); await endBoardSessions(env, m.acc); }
    }
    if (!m.pw) sends.push(m.id);
  }
  if (live) await reauthLive(env, [conId]);
  if (!list.length || !(await mailCfg(env))) return sends.length > 0;
  // Nur wessen Adresse sich geändert hat, bekommt den Zugang (noch einmal). Kam er an der alten nicht an: in jedem Fall ein neuer Versuch
  const gone = await env.DB.prepare(`DELETE FROM access_mails WHERE registration_id = ?1 AND (registrant_id IN (SELECT value FROM json_each(?2))
      OR (sent_ms IS NULL AND registrant_id IN (SELECT value FROM json_each(?3))))`).bind(regId, JSON.stringify(sends), JSON.stringify(list.map(x => x.id))).run();
  const send = sends.length > 0 || gone.meta.changes > 0;
  if (send) await env.DB.prepare('UPDATE registrations SET access_sent_ms = NULL WHERE id = ? AND access_sent_ms > 1').bind(regId).run();
  return send;
}
/** Wessen Adresse ändert sich mit diesem Speichern? Ohne eigene Adresse zählt die der Anmeldung. */
export function newMails(old: { id?: string; email: string | null }[], next: { id?: string; firstName: string; lastName: string; email: string | null }[], was: string, now: string): NewMail[] {
  const eff = (m: string | null, reg: string) => (m || reg).trim().toLowerCase();
  return next.flatMap(p => { const o = p.id ? old.find(x => x.id === p.id) : undefined, mail = eff(p.email, now);
    return o && eff(o.email, was) !== mail ? [{ id: p.id!, first: p.firstName, last: p.lastName, mail }] : []; });
}
/** Nach einer Orga-Änderung gleich eine Portion versuchen (im Hintergrund, die Antwort wartet nicht). */
export function kickAccess(env: Env, origin: string) {
  const job = rememberOrigin(env, origin).then(() => processAccess(env, ACCESS_BATCH, origin)).catch(e => console.error('zugang', e));
  if (env.CTX) env.CTX.waitUntil(job); else return job;
}
/** Storno oder gelöschte Anmeldung: Zugang zu dieser Con endet (das Konto bleibt). */
export function revokeAccessStmts(env: Env, regId: string, personIds?: string[]) {
  const who = `SELECT p.id FROM people p JOIN registrants r ON r.person_id = p.id WHERE r.registration_id = ?1 AND p.account_id IS NOT NULL
      AND (?2 IS NULL OR p.id IN (SELECT value FROM json_each(?2)))
      AND NOT EXISTS (SELECT 1 FROM registrants o JOIN registrations g ON g.id = o.registration_id WHERE o.person_id = p.id AND o.registration_id != ?1 AND g.status = 'confirmed')`;
  const only = personIds ? JSON.stringify(personIds) : null;
  return [
    env.DB.prepare(`DELETE FROM person_sessions WHERE person_id IN (${who})`).bind(regId, only),
    env.DB.prepare(`UPDATE people SET account_id = '${REVOKED}' WHERE id IN (${who})`).bind(regId, only),
  ];
}

/* ---------- Orga: Zugang einer Anmeldung (Stand, schicken, Link zum Weitergeben) ---------- */
export async function accessSend(req: Request, env: Env, con: ConRow, regId: string) {
  await requireOrga(req, env, con);
  const g = await env.DB.prepare('SELECT * FROM registrations WHERE id = ? AND con_id = ?').bind(regId, con.id).first<Reg>();
  if (!g) return fail(404, 'Diese Anmeldung gibt es nicht (mehr).');
  needBoard(con);
  if (!eligible(g, con)) fail(409, 'Den Zugang gibt es, sobald die Anmeldung bestätigt und bezahlt ist.');
  const origin = new URL(req.url).origin;
  await rememberOrigin(env, origin);
  if (!(await mailCfg(env))) {
    // Ohne Mailversand: Links zum Selbst-Weitergeben
    const all = await registrantsOf(env, g.id), people = await prepareAccess(env, con, g, origin, all);
    await env.DB.batch([noteStmt(env, g, all, false, true), env.DB.prepare('UPDATE registrations SET access_sent_ms = ? WHERE id = ?').bind(Date.now(), g.id)]);
    return json({ ok: true, mailed: false, people: people.map(p => ({ name: p.first + ' ' + p.last, display: p.display, username: p.username, link: p.link })) });
  }
  await env.DB.batch([env.DB.prepare('DELETE FROM access_mails WHERE registration_id = ?').bind(g.id), env.DB.prepare('UPDATE registrations SET access_sent_ms = NULL WHERE id = ?').bind(g.id)]);
  const r = await processAccess(env, 1, origin, g.id), missed = (await failedAccess(env, con.id)).get(g.id) || [];
  const now = await env.DB.prepare('SELECT access_sent_ms FROM registrations WHERE id = ?').bind(g.id).first<{ access_sent_ms: number | null }>();
  return json({ ok: true, mailed: !!(now?.access_sent_ms && now.access_sent_ms > 1), missed, limit: (await mailBudget(env)) <= 0, ...r });
}
/** Orga: allen Bestätigten + Bezahlten, die noch keine Zugangs-Mail bekommen haben (Bestand vor den Konten), eine schicken. */
export async function accessSendAll(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  if (!(await mailCfg(env))) fail(409, 'Erst den E-Mail-Versand einrichten: Startseite der Con-Verwaltung (als Admin) › Einstellungen › System › E-Mail-Versand.');
  const origin = new URL(req.url).origin;
  await rememberOrigin(env, origin);
  const r = await env.DB.prepare(`UPDATE registrations SET access_sent_ms = NULL WHERE con_id = ? AND access_sent_ms = 1 AND status = 'confirmed'
      AND ${paidOkSql('registrations.')} AND token_hash NOT LIKE 'geloescht:%'`).bind(con.id).run();
  const sent = await processAccess(env, ACCESS_BATCH, origin);
  return json({ ok: true, queued: r.meta.changes, ...sent });
}
/** Orga/Admin: Zugang einer angemeldeten Person zurücksetzen (Passwort, Zwei-Faktor weg, überall abgemeldet, neuer Link). */
export async function accessReset(req: Request, env: Env, con: ConRow, registrantId: string) {
  await requireOrga(req, env, con);
  const r = await env.DB.prepare('SELECT account_id, first_name FROM registrants WHERE id = ? AND con_id = ?').bind(registrantId, con.id).first<{ account_id: string | null; first_name: string }>();
  if (!r?.account_id) return fail(409, 'Diese Person hat noch keinen Zugang.');
  const a = await resetAccount(env, r.account_id);
  const origin = new URL(req.url).origin, link = await newSetupLink(env, a, origin, con.slug);
  let mailed = false;
  if ((await mailCfg(env)) && (await mailBudget(env)) > 0) {
    await sendMail(env, { kind: 'zugang', con: con.id }, a.email, 'Neuer Zugang zur Pinnwand: ' + keep(con.name), 'Hallo ' + keep(a.first_name) + ',\n\ndie Orga hat deinen Pinnwand-Zugang zurückgesetzt.\n\nBenutzername: ' + keep(a.username) +
      ((await tfaMode(env)) === 'required' ? '\nNeues Passwort festlegen (einmal, 14 Tage gültig): ' : '\nDirekt anmelden (14 Tage gültig): ') + keep(link) + '\n\n—\nWar das nicht abgesprochen? Bitte bei der Orga melden.', await defaultLang(env));
    mailed = true;
  }
  return json({ ok: true, mailed, username: a.username, link });
}
async function resetAccount(env: Env, id: string) {
  const cons = (await env.DB.prepare('SELECT DISTINCT con_id FROM people WHERE account_id = ?').bind(id).all<{ con_id: string }>()).results.map(r => r.con_id);
  await env.DB.batch([
    env.DB.prepare("UPDATE accounts SET pw_hash = '', pw_salt = '', iterations = 0, totp_secret = '', totp_pending = '', totp_last = 0, totp_recovery = '' WHERE id = ?").bind(id),
    env.DB.prepare('DELETE FROM account_sessions WHERE account_id = ?').bind(id),
    env.DB.prepare('DELETE FROM person_sessions WHERE person_id IN (SELECT id FROM people WHERE account_id = ?)').bind(id),
  ]);
  await reauthLive(env, cons);
  return (await env.DB.prepare('SELECT * FROM accounts WHERE id = ?').bind(id).first<AccountRow>())!;
}

/**
 * Kommt man über „Meine Anmeldung“ ohne Weiteres auf dieses Konto? Nur, solange es allein aus dieser Anmeldung stammt, kein Passwort hat
 * und niemand mit eigener Adresse es schon benutzt, oder wenn das Gerät schon mit dem Konto angemeldet ist. Name und E-Mail-Adresse sind kein Ausweis: Wer beides kennt,
 * könnte die Person als Begleitung anmelden und käme sonst an ihre Pinnwand-Einträge und privaten Nachrichten.
 */
export async function needOwnAccount(req: Request, env: Env, accountId: string, reg: { id: string; created_ms: number; email: string }, who: string) {
  if ((await accountOf(req, env))?.id === accountId) return;
  const mine = await env.DB.prepare(`SELECT 1 AS x FROM accounts a WHERE a.id = ?1 AND a.pw_hash = '' AND a.created_ms >= ?2 AND (a.last_login_ms = 0 OR a.email = ?4)
      AND NOT EXISTS (SELECT 1 FROM registrants r WHERE r.account_id = a.id AND r.registration_id != ?3)`).bind(accountId, reg.created_ms, reg.id, reg.email.trim().toLowerCase()).first();
  if (!mine) fail(409, who + ' hat schon ein Konto für die Pinnwand. Bitte den Link aus der Zugangs-Mail öffnen oder sich auf der Pinnwand beim Einloggen einen neuen schicken lassen.', { accountLogin: true });
}
/** „Auf die Pinnwand“ aus „Meine Anmeldung“ bei geschlossener Pinnwand: Person über das Konto (sobald bezahlt). */
export async function registrantBoardSession(req: Request, env: Env, con: ConRow, regId: string, registrantId: string) {
  const g = await env.DB.prepare('SELECT * FROM registrations WHERE id = ? AND con_id = ?').bind(regId, con.id).first<Reg>();
  needBoard(con);
  if (!g || !eligible(g, con)) fail(409, 'Auf die Pinnwand geht es, sobald deine Anmeldung bestätigt und bezahlt ist – dann kommt auch dein Zugang per Mail.');
  const r = await env.DB.prepare('SELECT * FROM registrants WHERE id = ? AND registration_id = ?').bind(registrantId, regId).first<Registrant>();
  if (!r) return fail(404, 'Diese Person gehört nicht (mehr) zu deiner Anmeldung. Bitte die Seite neu laden.');
  const a = await ensureAccount(env, g!, r);
  await needOwnAccount(req, env, a.id, g!, r.first_name + ' ' + r.last_name);
  const p = await ensurePerson(env, con.id, a, r);
  const token = randomToken(), now = Date.now();
  await env.DB.prepare('INSERT INTO person_sessions (token_hash, person_id, con_id, created_ms, last_ms) VALUES (?, ?, ?, ?, ?)').bind(await sha256Hex(token), p.id, con.id, now, now).run();
  const row = await env.DB.prepare('SELECT id, name, nickname FROM people WHERE id = ?').bind(p.id).first<{ id: string; name: string; nickname: string }>();
  return { token, person: { id: row!.id, name: row!.name, nickname: row!.nickname, hasPin: false, hasEmail: false, account: true }, created: false, claimed: false };
}

/* ---------- Anmeldung am Gerät ---------- */
async function newAccountSession(env: Env, a: AccountRow, pending: boolean) {
  const token = randomToken(), now = Date.now();
  await env.DB.prepare('INSERT INTO account_sessions (token_hash, account_id, pending, created_ms, last_ms) VALUES (?, ?, ?, ?, ?)').bind(await sha256Hex(token), a.id, pending ? 1 : 0, now, now).run();
  return token;
}
/** Konto zur Anfrage (Kopfzeile x-account). pending: auch halb angemeldete (Zwei-Faktor wird gerade eingerichtet). */
export async function accountOf(req: Request, env: Env, allowPending = false): Promise<(AccountRow & { tokenHash: string; pending: number }) | null> {
  const t = (req.headers.get('x-account') || '').trim();
  if (!t) return null;
  const h = await sha256Hex(t);
  const a = await env.DB.prepare('SELECT a.*, s.pending FROM account_sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ?').bind(h).first<AccountRow & { pending: number }>();
  if (!a || (a.pending && !allowPending)) return null;
  await touchAccount(env, a.id);
  return { ...a, tokenHash: h };
}
export async function requireAccount(req: Request, env: Env, allowPending = false) {
  const a = await accountOf(req, env, allowPending);
  if (!a) fail(401, 'Bitte zuerst anmelden.');
  return a!;
}
/** Pinnwand-Person dieser Con für das Konto – bei bestätigter, bezahlter Anmeldung auch gleich angelegt. */
async function personFor(env: Env, con: ConRow, a: AccountRow): Promise<{ id: string } | null> {
  const p = await env.DB.prepare('SELECT id FROM people WHERE con_id = ? AND account_id = ?').bind(con.id, a.id).first<{ id: string }>();
  if (p || boardGone(con)) return p;
  const r = await env.DB.prepare(`SELECT p.* FROM registrants p JOIN registrations g ON g.id = p.registration_id WHERE p.account_id = ? AND p.con_id = ?
      AND g.status = 'confirmed' AND ${paidOkSql('g.')} AND ${PURGED} LIMIT 1`).bind(a.id, con.id).first<Registrant>();
  return r ? ensurePerson(env, con.id, a, r) : null;
}
async function personSession(env: Env, con: ConRow, a: AccountRow) {
  const p = await personFor(env, con, a);
  if (!p) return null;
  const token = randomToken(), now = Date.now();
  await env.DB.prepare('INSERT INTO person_sessions (token_hash, person_id, con_id, created_ms, last_ms) VALUES (?, ?, ?, ?, ?)').bind(await sha256Hex(token), p.id, con.id, now, now).run();
  const row = await env.DB.prepare('SELECT id, name, nickname, email, pin_hash FROM people WHERE id = ?').bind(p.id).first<{ id: string; name: string; nickname: string; email: string | null; pin_hash: string | null }>();
  return { token, person: { id: row!.id, name: row!.name, nickname: row!.nickname, hasPin: !!row!.pin_hash, hasEmail: !!row!.email, account: true } };
}
const notHere = (con: ConRow) => (boardGone(con) ? GONE_MSG : NOT_HERE);
const NOT_HERE = 'Für diese Con ist dein Zugang noch nicht freigeschaltet – das passiert, sobald deine Anmeldung bestätigt und bezahlt ist.';
async function loginAnswer(env: Env, con: ConRow, a: AccountRow, pending: boolean) {
  const accountToken = await newAccountSession(env, a, pending);
  await env.DB.prepare('UPDATE accounts SET last_login_ms = ?1, last_active_ms = ?1, purge_warned_ms = 0 WHERE id = ?2').bind(Date.now(), a.id).run();
  if (pending) return { account: { token: accountToken, username: a.username, pending: true } };
  const s = await personSession(env, con, a);
  return { account: { token: accountToken, username: a.username }, ...(s ? { person: s } : { notHere: notHere(con) }) };
}
const recoveryNorm = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z2-7]/g, '');
function newRecovery() { return base32Encode(crypto.getRandomValues(new Uint8Array(13))).slice(0, 20).replace(/(.{5})(?=.)/g, '$1-'); }
async function useCode(env: Env, a: AccountRow, code: unknown) {
  const step = await verifyCode(a.totp_secret, code, Date.now(), a.totp_last);
  if (step === null) return false;
  return (await env.DB.prepare('UPDATE accounts SET totp_last = ? WHERE id = ? AND totp_last < ?').bind(step, a.id, step).run()).meta.changes > 0;
}

/** Pinnwand: mit Benutzername + Passwort (+ Code) anmelden. */
export async function accountLogin(req: Request, env: Env, con: ConRow) {
  const b = await readBody(req); let user = String(b.username ?? '').trim().toLowerCase();
  if (!String(b.password ?? '')) fail(400, 'Bitte das Passwort eingeben.'); // leer abgeschickt: kein Fehlversuch
  // Statt des Benutzernamens geht auch die E-Mail-Adresse, wenn nur ein Konto mit Passwort dazu gehört
  if (user.includes('@')) { const { results } = await env.DB.prepare("SELECT username FROM accounts WHERE email = ? AND pw_hash != '' LIMIT 2").bind(user).all<{ username: string }>(); if (results.length === 1) user = results[0].username.toLowerCase(); }
  const ipKey = 'acct:' + user + ':' + clientIp(req), dayKey = 'acctday:' + user;
  await checkLock(env, dayKey, 'Für diesen Benutzernamen gab es heute zu viele Fehlversuche. Bitte die Orga fragen.');
  // vor dem Prüfen zählen: gleichzeitige Versuche dürfen die Sperren nicht umgehen (erst je Gerät, dann je Name am Tag)
  await attempt(env, ipKey);
  await attempt(env, dayKey, 30, 864e5, 'Für diesen Benutzernamen gab es heute zu viele Fehlversuche. Bitte die Orga fragen.');
  const a = user ? await env.DB.prepare('SELECT * FROM accounts WHERE username = ?').bind(user).first<AccountRow>() : null;
  const ok = a && a.pw_hash ? await verifyPassword(String(b.password ?? ''), { hash: a.pw_hash, salt: a.pw_salt, iterations: a.iterations }) : (await hashPassword(String(b.password ?? '')), false);
  if (!ok) {
    fail(403, a && !a.pw_hash ? 'Für dieses Konto ist kein Passwort festgelegt. Bitte den Link aus der Zugangs-Mail öffnen oder dir unten einen neuen schicken lassen.' : 'Benutzername oder Passwort stimmt nicht.');
  }
  let recovered = false;
  if (a!.totp_secret) {
    if (!String(b.code ?? '').trim()) { await giveBack(env, ipKey); await giveBack(env, dayKey, 30); return json({ need2fa: true }); }
    if (recoveryNorm(b.code).length === 20) {
      if (!a!.totp_recovery || !(await safeEqual(await sha256Hex(recoveryNorm(b.code)), a!.totp_recovery))) fail(403, 'Der Wiederherstellungscode stimmt nicht.');
      await env.DB.prepare("UPDATE accounts SET totp_secret = '', totp_pending = '', totp_last = 0, totp_recovery = '' WHERE id = ?").bind(a!.id).run();
      a!.totp_secret = ''; recovered = true;
    } else if (!(await useCode(env, a!, b.code))) fail(403, 'Der Code aus der Authenticator-App stimmt nicht oder wurde schon benutzt.');
  }
  await clearFails(env, ipKey); await giveBack(env, dayKey, 30);
  if (a!.iterations !== PBKDF2_ITERATIONS) { const h = await hashPassword(String(b.password)); await env.DB.prepare('UPDATE accounts SET pw_hash = ?, pw_salt = ?, iterations = ? WHERE id = ?').bind(h.hash, h.salt, h.iterations, a!.id).run(); }
  const pending = !a!.totp_secret && (await tfaMode(env)) === 'required';
  return json({ ...(await loginAnswer(env, con, a!, pending)), ...(recovered ? { recovered: true } : {}) });
}
/** Gerät ist schon (für eine andere Con) angemeldet: Person dieser Con dazu holen. */
export async function accountSession(req: Request, env: Env, con: ConRow) {
  const a = await requireAccount(req, env);
  await env.DB.prepare('UPDATE account_sessions SET last_ms = ? WHERE token_hash = ?').bind(Date.now(), a.tokenHash).run();
  const s = await personSession(env, con, a);
  return json(s ? { person: s, username: a.username } : { notHere: notHere(con), username: a.username });
}
const LINK_GONE = 'Dieser Link gilt nicht mehr. Vielleicht hast du schon einen neueren in deinem Postfach. Sonst kannst du dir beim Einloggen einen neuen schicken lassen.';
const LINK_OLD = 'Dieser Link ist älter als 14 Tage und gilt nicht mehr.';
/** Link passt zu keinem Konto (zählt als Fehlversuch) oder ist nur abgelaufen (expired: Die Person darf sich damit einen neuen schicken lassen). */
async function deadLink(env: Env, token: unknown, lk: string): Promise<never> {
  if (await setupRow(env, token, true)) return fail(404, LINK_OLD, { expired: true });
  await recordFail(env, lk, 40); // großzügig: im WLAN der Con teilen sich alle eine Adresse, und erraten lässt sich ein Link nicht
  return fail(404, LINK_GONE);
}
async function setupRow(env: Env, token: unknown, old = false) {
  const t = String(token ?? '').trim();
  if (t.length < 20 || t.length > 100) return null;
  return env.DB.prepare("SELECT * FROM accounts WHERE setup_hash = ? AND setup_hash != '' AND setup_expires > ?").bind(await sha256Hex(t), old ? 0 : Date.now()).first<AccountRow>();
}
export async function accountSetupCheck(req: Request, env: Env, _con: ConRow) {
  const lk = 'acctsetup:' + clientIp(req);
  await checkLock(env, lk);
  const link = (await readBody(req)).token, a = await setupRow(env, link) || await deadLink(env, link, lk);
  const mode = await tfaMode(env);
  return json({ username: a.username, firstName: a.first_name, tfa: mode, direct: tapOk(a, mode) });
}
/** Meldet der Link direkt an? Nicht mit Passwort (dann legt er ein neues fest) und nicht, wenn Zwei-Faktor dazugehört. */
const tapOk = (a: AccountRow, mode: TfaMode) => !a.pw_hash && !a.totp_secret && mode !== 'required';
/** Link aus der Zugangs-Mail: ohne Passwort anmelden. Er gilt bis zum Ablauf auf mehreren Geräten (Handy und Computer). */
export async function accountLink(req: Request, env: Env, con: ConRow) {
  const lk = 'acctsetup:' + clientIp(req);
  await checkLock(env, lk);
  const link = (await readBody(req)).token, a = await setupRow(env, link) || await deadLink(env, link, lk);
  if (!tapOk(a, await tfaMode(env))) fail(409, 'Für dieses Konto bitte zuerst das Passwort festlegen.', { setup: true });
  await clearFails(env, lk);
  // Erste eigene Anmeldung einer Begleitperson: Wer vorher über die Anmeldung auf ihrer Pinnwand war, ist dort jetzt abgemeldet
  if (!a.last_login_ms && await env.DB.prepare('SELECT 1 AS x FROM registrants r JOIN registrations g ON g.id = r.registration_id WHERE r.account_id = ? AND g.email != ? LIMIT 1').bind(a.id, a.email).first())
    await endBoardSessions(env, a.id, ownBoardTokens(req));
  return json(await loginAnswer(env, con, a, false));
}
/** Pinnwand-Anmeldungen der Konto-Personen beenden – außer denen, die das handelnde Gerät selbst mitschickt (x-person). */
async function endBoardSessions(env: Env, accountId: string, keep: string[] = []) {
  const cons = (await env.DB.prepare('SELECT DISTINCT con_id FROM people WHERE account_id = ?').bind(accountId).all<{ con_id: string }>()).results.map(r => r.con_id);
  const spare = await Promise.all(keep.map(t => t.trim()).filter(Boolean).slice(0, 30).map(sha256Hex));
  await env.DB.prepare('DELETE FROM person_sessions WHERE person_id IN (SELECT id FROM people WHERE account_id = ?1) AND token_hash NOT IN (SELECT value FROM json_each(?2))')
    .bind(accountId, JSON.stringify(spare)).run();
  await reauthLive(env, cons);
}
const ownBoardTokens = (req: Request) => (req.headers.get('x-person') || '').split(',');

/** „Passwort festlegen“ aus der Zugangs-Mail (auch zum Zurücksetzen). Benutzername darf dabei noch geändert werden. */
export async function accountSetup(req: Request, env: Env, con: ConRow) {
  const lk = 'acctsetup:' + clientIp(req);
  await checkLock(env, lk);
  const b = await readBody(req), a = await setupRow(env, b.token);
  if (!a) { await recordFail(env, lk, 10); fail(404, LINK_GONE); }
  const pw = validPassword(b.password);
  let username = a!.username;
  if (b.username !== undefined && String(b.username).trim().toLowerCase() !== a!.username.toLowerCase()) {
    username = validUsername(b.username);
    if (await env.DB.prepare('SELECT 1 AS x FROM admins WHERE username = ?').bind(username).first()) fail(409, 'Den Benutzernamen „' + username + '“ gibt es schon.');
  }
  const h = await hashPassword(pw);
  try {
    const r = await env.DB.prepare("UPDATE accounts SET username = ?, pw_hash = ?, pw_salt = ?, iterations = ?, setup_hash = '', setup_expires = 0 WHERE id = ? AND setup_hash = ?")
      .bind(username, h.hash, h.salt, h.iterations, a!.id, a!.setup_hash).run();
    if (!r.meta.changes) fail(409, 'Dieser Link wurde gerade schon benutzt.');
  } catch (e) { if (/UNIQUE/i.test(String((e as Error)?.message))) fail(409, 'Den Benutzernamen „' + username + '“ gibt es schon.'); throw e; }
  await clearFails(env, lk);
  // Passwort gesetzt: überall abmelden – auch beim ersten Mal, falls jemand anderes vorher über seine Anmeldung auf die Pinnwand kam.
  // Dieses Gerät wird gleich danach neu angemeldet.
  await env.DB.prepare('DELETE FROM account_sessions WHERE account_id = ?').bind(a!.id).run();
  await endBoardSessions(env, a!.id);
  const fresh = (await env.DB.prepare('SELECT * FROM accounts WHERE id = ?').bind(a!.id).first<AccountRow>())!;
  // Mit Zwei-Faktor meldet der Link nicht selbst an – sonst reichte das Postfach allein. Weiter geht es mit Passwort + Code.
  if (fresh.totp_secret) return json({ need2fa: true, username: fresh.username });
  return json(await loginAnswer(env, con, fresh, (await tfaMode(env)) === 'required'));
}
/** Je Person eine Zeile mit frischem Link (ersetzt den bisherigen). known: Satz für Personen mit Passwort – ohne ihn bekommen sie einen Link zum Neufestlegen. */
export async function linkRows(env: Env, con: ConRow, list: AccountRow[], origin: string, known = '') {
  const mode = await tfaMode(env), rows: string[] = [];
  for (const a of list) {
    const line = known && a.pw_hash ? known
      : (tapOk(a, mode) ? 'Direkt anmelden (14 Tage gültig): ' : a.pw_hash ? 'Neues Passwort festlegen (einmal, 14 Tage gültig): ' : 'Passwort festlegen (einmal, 14 Tage gültig): ') + keep(await newSetupLink(env, a, origin, con.slug));
    rows.push('• ' + keep(a.first_name + ' ' + a.last_name) + ' (Benutzername: ' + keep(a.username) + ')\n  ' + line);
  }
  return rows.join('\n\n');
}
const sendLinks = async (req: Request, env: Env, con: ConRow, list: AccountRow[]) =>
  sendMail(env, { kind: 'zugang', con: con.id }, list[0].email, 'Dein Anmelde-Link: Pinnwand ' + keep(con.name), 'Hallo ' + keep(list[0].first_name) + ',\n\nhier ist dein Link zur Pinnwand:\n\n' + await linkRows(env, con, list, new URL(req.url).origin) +
    '\n\n—\nDas warst du nicht? Dann einfach ignorieren und den Link nicht weitergeben.', await langOf(req, env));
/** Neue Links je Stunde: je Internetanschluss großzügig (im WLAN der Con teilen sich alle einen), je Mail-Adresse wenige. */
const LINKS_IP = 30, LINKS_MAIL = 3;
const linkTry = async (env: Env, email: string) => (await takeTry(env, 'acctlink:' + (await sha256Hex(email.toLowerCase())).slice(0, 24), LINKS_MAIL, 60 * 60e3)).ok;
/** Abgelaufener Link: einen neuen an die hinterlegte Adresse schicken, ohne dass die Person etwas eintippt. Der alte Link weist sie aus. */
export async function accountLinkAgain(req: Request, env: Env, con: ConRow) {
  const lk = 'acctforgot:' + clientIp(req);
  await checkLock(env, lk, 'Zu viele Anfragen. Bitte später noch einmal.');
  await attempt(env, lk, LINKS_IP, 60 * 60e3, 'Zu viele Anfragen. Bitte später noch einmal.');
  const a = await setupRow(env, (await readBody(req)).token, true);
  if (!a) return fail(404, LINK_GONE);
  await giveBack(env, lk, LINKS_IP); // echter Link: zählt nicht (je Adresse gilt die Grenze darunter)
  if (!(await mailCfg(env))) fail(503, 'Der E-Mail-Versand ist nicht eingerichtet – bitte die Orga fragen, sie kann deinen Zugang zurücksetzen.');
  if (!(await linkTry(env, a.email))) fail(429, 'Zu viele Anfragen. Bitte später noch einmal.');
  if ((await mailBudget(env)) <= 0) fail(429, 'Das Tageskontingent für Mails ist aufgebraucht. Bitte morgen noch einmal.');
  try { await sendLinks(req, env, con, [a]); }
  catch (e) { // nicht verschickt: Der alte Link soll es noch einmal versuchen können
    await env.DB.prepare('UPDATE accounts SET setup_hash = ?, setup_expires = ? WHERE id = ?').bind(a.setup_hash, a.setup_expires, a.id).run();
    console.error('neuer link', e); fail(502, 'Die Mail ließ sich gerade nicht verschicken. Bitte später noch einmal oder bei der Orga melden.');
  }
  return json({ ok: true, message: mailMsg(env, 'Der neue Link ist unterwegs an deine hinterlegte E-Mail-Adresse.') });
}
/** Neuer Link an die hinterlegte Adresse (Benutzername oder E-Mail-Adresse). Antwort immer gleich (verrät nicht, ob es das Konto gibt). */
export async function accountForgot(req: Request, env: Env, con: ConRow) {
  const lk = 'acctforgot:' + clientIp(req);
  await checkLock(env, lk, 'Zu viele Anfragen. Bitte später noch einmal.');
  await attempt(env, lk, LINKS_IP, 60 * 60e3, 'Zu viele Anfragen. Bitte später noch einmal.');
  const user = String((await readBody(req)).username ?? '').trim().toLowerCase();
  const msg = mailMsg(env, 'Wenn es dazu ein Konto gibt, ist ein Link an die hinterlegte E-Mail-Adresse unterwegs.');
  if (!(await mailCfg(env))) fail(503, 'Der E-Mail-Versand ist nicht eingerichtet – bitte die Orga fragen, sie kann deinen Zugang zurücksetzen.');
  // Eine Adresse kann zu mehreren Konten gehören (Familie): alle Links in einer Mail
  const list = user ? (await env.DB.prepare('SELECT * FROM accounts WHERE ' + (user.includes('@') ? 'email' : 'username') + ' = ? ORDER BY created_ms LIMIT 8').bind(user).all<AccountRow>()).results : [];
  // Je Adresse nur wenige Mails; die Antwort bleibt gleich, damit niemand daran ein Konto erkennt
  if (list.length && (await linkTry(env, list[0].email)) && (await mailBudget(env)) > 0) await sendLinks(req, env, con, list);
  return json({ ok: true, message: msg });
}

/* ---------- Eigenes Konto (für alle Cons) ---------- */
export async function accountInfo(req: Request, env: Env) {
  const a = await requireAccount(req, env, true);
  const { results } = await env.DB.prepare('SELECT c.name, c.slug FROM people p JOIN cons c ON c.id = p.con_id WHERE p.account_id = ? ORDER BY c.first_day DESC').bind(a.id).all<{ name: string; slug: string }>();
  return json({ username: a.username, firstName: a.first_name, lastName: a.last_name, email: a.email, pending: !!a.pending, password: !!a.pw_hash, tfa: { enabled: !!a.totp_secret, recovery: !!a.totp_recovery, mode: await tfaMode(env) }, cons: results });
}
export async function accountPassword(req: Request, env: Env) {
  const a = await requireAccount(req, env), b = await readBody(req), lk = 'acct:' + a.username + ':' + clientIp(req);
  if (a.pw_hash) { // das erste Passwort braucht kein bisheriges (angemeldet über den Link aus der Mail)
    await attempt(env, lk);
    if (!(await verifyPassword(String(b.current ?? ''), { hash: a.pw_hash, salt: a.pw_salt, iterations: a.iterations }))) fail(403, 'Das bisherige Passwort stimmt nicht.');
    await clearFails(env, lk);
  }
  const h = await hashPassword(validPassword(b.password));
  await env.DB.batch([
    // ein noch offener „Passwort festlegen“-Link gilt danach nicht mehr
    env.DB.prepare("UPDATE accounts SET pw_hash = ?, pw_salt = ?, iterations = ?, setup_hash = '', setup_expires = 0 WHERE id = ?").bind(h.hash, h.salt, h.iterations, a.id),
    env.DB.prepare('DELETE FROM account_sessions WHERE account_id = ? AND token_hash != ?').bind(a.id, a.tokenHash),
  ]);
  await endBoardSessions(env, a.id, ownBoardTokens(req));
  await clearFails(env, lk);
  return json({ ok: true });
}
/** Benutzername ändern (nur zum Einloggen; der Name auf der Pinnwand bleibt). Mit dem Passwort bestätigt. */
export async function accountUsername(req: Request, env: Env) {
  const a = await requireAccount(req, env), b = await readBody(req), lk = 'acct:' + a.username + ':' + clientIp(req);
  if (a.pw_hash) {
    await attempt(env, lk);
    if (!(await verifyPassword(String(b.password ?? ''), { hash: a.pw_hash, salt: a.pw_salt, iterations: a.iterations }))) fail(403, 'Das Passwort stimmt nicht.');
    await clearFails(env, lk);
  }
  const u = validUsername(b.username);
  if (u === a.username) return json({ ok: true, username: u });
  if (!(await usernameFree(env, u))) fail(409, 'Den Benutzernamen „' + u + '“ gibt es schon.');
  try { await env.DB.prepare('UPDATE accounts SET username = ? WHERE id = ?').bind(u, a.id).run(); }
  catch (e) { if (/UNIQUE/i.test(String((e as Error)?.message))) fail(409, 'Den Benutzernamen „' + u + '“ gibt es schon.'); throw e; }
  await clearFails(env, lk);
  return json({ ok: true, username: u });
}
export async function accountLogout(req: Request, env: Env) {
  const t = (req.headers.get('x-account') || '').trim();
  if (t) await env.DB.prepare('DELETE FROM account_sessions WHERE token_hash = ?').bind(await sha256Hex(t)).run();
  return json({ ok: true });
}
/** Konto löschen (mit Passwort): Anmeldung und Konto weg; Pinnwand-Einträge der Cons bleiben als deren Daten (ohne Konto). */
export async function accountDelete(req: Request, env: Env) {
  const a = await requireAccount(req, env, true), b = await readBody(req), lk = 'acct:' + a.username + ':' + clientIp(req);
  if (a.pw_hash) {
    await attempt(env, lk);
    if (!(await verifyPassword(String(b.password ?? ''), { hash: a.pw_hash, salt: a.pw_salt, iterations: a.iterations }))) fail(403, 'Das Passwort stimmt nicht.');
    await clearFails(env, lk);
  }
  await deleteAccount(env, a.id);
  return json({ ok: true });
}
/** Konto löschen: Anmeldung und Konto weg; Pinnwand-Einträge der Cons bleiben (ohne Konto). Auch für das automatische Löschen. */
export async function deleteAccount(env: Env, id: string) {
  const cons = (await env.DB.prepare('SELECT DISTINCT con_id FROM people WHERE account_id = ?').bind(id).all<{ con_id: string }>()).results.map(r => r.con_id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM person_sessions WHERE person_id IN (SELECT id FROM people WHERE account_id = ?)').bind(id),
    env.DB.prepare('UPDATE people SET account_id = ? WHERE account_id = ?').bind(REVOKED, id),
    env.DB.prepare('UPDATE registrants SET account_id = NULL WHERE account_id = ?').bind(id),
    env.DB.prepare('DELETE FROM account_sessions WHERE account_id = ?').bind(id),
    env.DB.prepare('DELETE FROM accounts WHERE id = ?').bind(id), erasedStmt(env, id),
  ]);
  await reauthLive(env, cons); // Geräte mit diesem Konto verlieren die Live-Daten
}
/* Zwei-Faktor für das eigene Konto (auch im halb angemeldeten Zustand, wenn der Betreiber es verlangt) */
export async function accountTfaStart(req: Request, env: Env) {
  const a = await requireAccount(req, env, true);
  if ((await tfaMode(env)) === 'off') fail(409, 'Zwei-Faktor ist auf dieser Seite ausgeschaltet.');
  if (a.totp_secret) fail(409, 'Die Zwei-Faktor-Anmeldung ist schon eingeschaltet.');
  if (!a.pw_hash) fail(409, 'Bitte zuerst ein Passwort festlegen. Zwei-Faktor schützt die Anmeldung mit Passwort.');
  const inst = await env.DB.prepare("SELECT value FROM settings WHERE key = 'instance_name'").first<{ value: string }>();
  const secret = newSecret(), uri = otpauthUri(secret, inst ? JSON.parse(inst.value) : 'Pinnwand', a.username);
  await env.DB.prepare('UPDATE accounts SET totp_pending = ? WHERE id = ?').bind(secret, a.id).run();
  return json({ secret: groupSecret(secret), uri, svg: qrSvg(uri, 'QR-Code für die Authenticator-App') });
}
export async function accountTfaEnable(req: Request, env: Env) {
  const a = await requireAccount(req, env, true), lk = 'acct:' + a.username + ':' + clientIp(req);
  if (!a.totp_pending) fail(409, 'Bitte die Einrichtung neu beginnen.');
  const code = (await readBody(req)).code;
  await attempt(env, lk);
  const step = await verifyCode(a.totp_pending, code, Date.now(), 0);
  if (step === null) { fail(403, 'Der Code stimmt nicht. Bitte prüfen, ob die Uhr des Handys stimmt, und den aktuellen Code eingeben.'); }
  const recoveryCode = newRecovery();
  await env.DB.batch([
    env.DB.prepare("UPDATE accounts SET totp_secret = totp_pending, totp_pending = '', totp_last = ?, totp_recovery = ? WHERE id = ?").bind(step, await sha256Hex(recoveryNorm(recoveryCode)), a.id),
    env.DB.prepare('DELETE FROM account_sessions WHERE account_id = ? AND token_hash != ?').bind(a.id, a.tokenHash),
    env.DB.prepare('UPDATE account_sessions SET pending = 0 WHERE token_hash = ?').bind(a.tokenHash),
  ]);
  await endBoardSessions(env, a.id, ownBoardTokens(req));
  await clearFails(env, lk);
  return json({ ok: true, enabled: true, recoveryCode });
}
export async function accountTfaDisable(req: Request, env: Env) {
  const a = await requireAccount(req, env), b = await readBody(req), lk = 'acct:' + a.username + ':' + clientIp(req);
  if ((await tfaMode(env)) === 'required') fail(409, 'Auf dieser Seite ist die Zwei-Faktor-Anmeldung Pflicht.');
  if (!a.totp_secret) return json({ ok: true, enabled: false });
  await attempt(env, lk);
  if (!(await verifyPassword(String(b.password ?? ''), { hash: a.pw_hash, salt: a.pw_salt, iterations: a.iterations })) || !(await useCode(env, a, b.code))) fail(403, 'Passwort oder Code stimmt nicht.');
  await env.DB.prepare("UPDATE accounts SET totp_secret = '', totp_pending = '', totp_last = 0, totp_recovery = '' WHERE id = ?").bind(a.id).run();
  await clearFails(env, lk);
  return json({ ok: true, enabled: false });
}

/* ---------- Admin: alle Teilnehmer-Konten, Zwei-Faktor-Einstellung ---------- */
export async function adminAccounts(env: Env) {
  const { results } = await env.DB.prepare(`SELECT a.id, a.username, a.first_name, a.last_name, a.email, a.pw_hash != '' AS has_pw, a.totp_secret != '' AS tfa, a.created_ms, a.last_login_ms, a.last_active_ms, ${ON_BOARD} AS on_board,
      (SELECT json_group_array(name) FROM (SELECT c.name FROM people p JOIN cons c ON c.id = p.con_id WHERE p.account_id = a.id ORDER BY c.first_day DESC)) AS cons
    FROM accounts a ORDER BY a.last_name COLLATE NOCASE, a.first_name COLLATE NOCASE LIMIT 2000`).all<Record<string, any>>();
  return json({ mode: await tfaMode(env), purgeYears: await accountPurgeYears(env), freshLink: await freshLinkOn(env), accounts: results.map(r => ({ id: r.id, username: r.username, name: r.first_name + ' ' + r.last_name, email: r.email, hasPassword: !!r.has_pw, tfa: !!r.tfa, createdMs: r.created_ms, lastLoginMs: r.last_login_ms || null, onBoard: !!r.on_board, lastActiveMs: r.last_active_ms || null, cons: JSON.parse(r.cons || '[]') })) });
}
/** Admin: Konten nach X Jahren ohne Nutzung automatisch löschen (0 = aus). */
export async function adminAccountPurge(env: Env, years: unknown) {
  const n = Number(years);
  if (!(PURGE_YEARS as readonly number[]).includes(n)) fail(400, 'Bitte „Aus“ oder eine der angebotenen Fristen wählen.');
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('account_purge_years', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(n)).run();
  // Frist geändert: offene Vorwarnungen gelten nicht mehr (bei Bedarf kommt eine neue)
  await env.DB.prepare('UPDATE accounts SET purge_warned_ms = 0 WHERE purge_warned_ms != 0').run();
  return json({ ok: true, purgeYears: n });
}
export async function adminAccountMode(env: Env, mode: unknown) {
  if (mode !== 'off' && mode !== 'optional' && mode !== 'required') fail(400, 'Bitte aus, freiwillig oder Pflicht wählen.');
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('account_2fa', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(mode)).run();
  return json({ ok: true, mode });
}
/** Admin: Zugang zurücksetzen (neuer Link, optional per Mail) – Link zeigt auf die zuletzt freigeschaltete Con. */
export async function adminAccountReset(env: Env, id: unknown, origin: string) {
  const a0 = await env.DB.prepare('SELECT id FROM accounts WHERE id = ?').bind(String(id ?? '')).first<{ id: string }>();
  if (!a0) return fail(404, 'Dieses Konto gibt es nicht (mehr).');
  const a = await resetAccount(env, a0.id);
  const c = await env.DB.prepare('SELECT c.id, c.slug, c.name FROM people p JOIN cons c ON c.id = p.con_id WHERE p.account_id = ? ORDER BY c.first_day DESC LIMIT 1').bind(a.id).first<{ id: string; slug: string; name: string }>()
    || await env.DB.prepare("SELECT id, slug, name FROM cons WHERE status = 'active' ORDER BY first_day DESC LIMIT 1").first<{ id: string; slug: string; name: string }>();
  if (!c) return fail(409, 'Es gibt keine Con, über die der Link laufen kann.');
  const link = await newSetupLink(env, a, origin, c.slug);
  let mailed = false;
  if ((await mailCfg(env)) && (await mailBudget(env)) > 0) {
    await sendMail(env, { kind: 'zugang', con: c.id }, a.email, 'Neuer Zugang zur Pinnwand', 'Hallo ' + keep(a.first_name) + ',\n\ndein Pinnwand-Zugang wurde zurückgesetzt.\n\nBenutzername: ' + keep(a.username) + ((await tfaMode(env)) === 'required' ? '\nNeues Passwort festlegen (einmal, 14 Tage gültig): ' : '\nDirekt anmelden (14 Tage gültig): ') + keep(link) + '\n\n—\nWar das nicht abgesprochen? Bitte bei der Orga melden.', await defaultLang(env));
    mailed = true;
  }
  return json({ ok: true, mailed, link, username: a.username });
}
export async function adminAccountDelete(env: Env, id: unknown) {
  await deleteAccount(env, String(id ?? ''));
  return json({ ok: true });
}
/** War mit diesem Konto schon jemand auf der Pinnwand? Auch über „Meine Anmeldung“ – das zählt nicht als Anmeldung mit dem Konto selbst (last_login_ms). */
const ON_BOARD = 'EXISTS (SELECT 1 FROM person_sessions ps JOIN people pp ON pp.id = ps.person_id WHERE pp.account_id = a.id)'; // i18n-ok: SQL
type Named = { id: string; first_name: string; last_name: string; person_id: string | null; account_id?: string | null };
/**
 * Name in der Anmeldung geändert (Tippfehler, neuer Nachname): Name auf der Pinnwand und Konto ziehen mit – aber nur, wo noch der alte Name steht.
 * Einen selbst gewählten Pinnwand-Namen lässt das in Ruhe. onlyMail: nur Konten mit dieser Adresse ändern (Teilnehmende ändern nicht das Konto anderer).
 */
export async function followNames(env: Env, con: ConRow, was: Named[], now: { id: string; first: string; last: string }[], onlyMail = ''): Promise<void> {
  for (const n of now) {
    const o = was.find(x => x.id === n.id);
    if (!o || (o.first_name === n.first && o.last_name === n.last)) continue;
    if (o.person_id && nameModeOf(con) === 'voll') {
      const p = await env.DB.prepare('SELECT id, name, name_key, first_name, last_name FROM people WHERE id = ? AND con_id = ?').bind(o.person_id, con.id)
        .first<{ id: string; name: string; name_key: string; first_name: string; last_name: string }>();
      const twin = await findByFull(env, con.id, { first: n.first, last: n.last });
      if (p && nameKey(p.first_name) === nameKey(o.first_name) && nameKey(p.last_name) === nameKey(o.last_name) && (!twin || twin.id === p.id)) {
        const auto = nameCandidates(o.first_name, o.last_name).some(c => nameKey(c) === p.name_key), name = auto ? await freeDisplayName(env, con.id, n.first, n.last, p.id) : p.name;
        await env.DB.batch([env.DB.prepare('UPDATE people SET name = ?, name_key = ?, first_name = ?, last_name = ? WHERE id = ?').bind(name, nameKey(name), n.first, n.last, p.id), bump(env, con.id)]);
      }
    }
    if (o.account_id) {
      const a = await env.DB.prepare('SELECT email FROM accounts WHERE id = ? AND first_name = ? AND last_name = ?').bind(o.account_id, o.first_name, o.last_name).first<{ email: string }>();
      if (a && (!onlyMail || a.email === onlyMail.trim().toLowerCase())) await env.DB.prepare('UPDATE accounts SET first_name = ?1, last_name = ?2, match_key = ?3 WHERE id = ?4 AND NOT EXISTS (SELECT 1 FROM accounts WHERE match_key = ?3 AND id != ?4)')
        .bind(n.first, n.last, matchKey(a.email, n.first, n.last), o.account_id).run();
    }
  }
}
/** Für die Orga-Liste: Konto der angemeldeten Personen einer Con (Benutzername, Passwort gesetzt). */
export async function accountsOfCon(env: Env, conId: string) {
  const { results } = await env.DB.prepare(`SELECT r.id AS registrant_id, a.username, a.pw_hash != '' AS has_pw, (a.last_login_ms > 0 OR ${ON_BOARD}) AS used FROM registrants r JOIN accounts a ON a.id = r.account_id WHERE r.con_id = ?`).bind(conId).all<{ registrant_id: string; username: string; has_pw: number; used: number }>();
  return new Map(results.map(r => [r.registrant_id, { username: r.username, hasPassword: !!r.has_pw, used: !!r.used }]));
}

