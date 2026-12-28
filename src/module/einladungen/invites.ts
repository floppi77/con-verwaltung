import type { Env } from '../../env';
import { mailMsg } from '../../demo/demo-basis';
import { ApiError, json, readBody } from '../../http';
import { asArchived, type ConRow, orgaOf, requireOrga } from '../../con';
import { line, multiline } from '../../rules';
import { plain } from '../../richtext';
import { randomToken, sha256Hex } from '../../crypto';
import { EMAIL, mailBudget, mailDown, mailCfg, mailLeft, mailPerDay, mailReserve, needMail, sendMail } from '../../mail';
import { type RegSettings, loadRegSettings } from '../anmeldung/registration';
import { inviteOnly, publicFromMs, stateOf } from '../anmeldung/signup';
import { whenText } from '../../tz';
import { logSystem } from '../protokoll/protokoll';
import { notRevoked } from '../../einwilligung';
import { modulesOf } from '../../modulkatalog';
import { attempt, checkLock, clientIp } from '../../lock';
import { checkTexts, conVals, fillSubject, fillText, personValues, withTexts } from '../../textvars';
import { type Lang, defaultLang, keep, langOf, mailT } from '../../i18n/i18n';
import { addressMissing, dateLocale, postalAddress } from '../../land';

/**
 * Einladungen an Teilnehmende früherer Cons.
 * - Nur der Admin der Instanz (ein Orga-Link gilt nur für eine Con und darf keine fremden Adressen sehen).
 * - Nur Hauptanmeldende, die „zu künftigen Cons einladen“ angehakt haben; nie Begleitpersonen, nie Pinnwand-Adressen.
 * - Versand über eine Warteschlange in kleinen Portionen (Mail-Relay ca. 100/Tag, Free-Plan: wenige Unteranfragen
 *   je Aufruf); ein Rest an Mails bleibt für Bestätigungen, PIN-Links und Nachrücken frei.
 * - Abmelden nur per Knopf auf der Seite (POST), nie durch bloßes Öffnen eines Links.
 */
const fail = (status: number, msg: string, data?: Record<string, unknown>): never => { throw new ApiError(status, msg, data); };
export const INVITE_BATCH = 10;     // Mails je Aufruf (jede Mail kostet bis zu zwei Unteranfragen)
/** So viele Mails am Tag bleiben für alles andere frei (abhängig von der Tagesgrenze). */
export const reserveOf = async (env: Env) => mailReserve(await mailPerDay(env));
const STALE_MS = 10 * 60e3;         // hängengebliebener Versand wird nach 10 Minuten neu versucht
const MAX_TRIES = 3;

async function requireAdmin(req: Request, env: Env, con: ConRow) {
  if (!(await orgaOf(req, env, con)).admin) fail(403, 'Einladungen verschickt nur der Admin, weil dafür Adressen anderer Cons gebraucht werden.');
}

/** Quelle „gesicherte Einwilligungen“: aus gelöschten Cons (invite_contacts), unabhängig von einer Con. */
export const CONTACTS = '_einladungsliste';
/** Quelle „alle früheren Cons“: alle anderen Cons und die Einladungsliste zusammen, jede Adresse einmal. */
export const ALL = '_alle';
const OK_REG = `r.invite_ok = 1 AND r.status IN ('confirmed', 'waitlist', 'pending', 'purged') AND ${notRevoked('r.email', 'r.created_ms')}`; // i18n-ok: SQL
const OK_CONTACT = notRevoked('k.email', 'k.consent_ms');
/** Anmeldungen aus Cons, die vor dieser Con (?1) begonnen haben. */
const EARLIER = 'r.con_id IN (SELECT id FROM cons WHERE id != ?1 AND first_day < (SELECT first_day FROM cons WHERE id = ?1))';
/** Schon bei dieser Con (?1) angemeldet. */
const HERE = (mail: string) => `${mail} IN (SELECT email FROM registrations WHERE con_id = ?1 AND status NOT IN ('cancelled', 'purged'))`; // i18n-ok: SQL
/** Wer aus einer anderen Con bzw. der Einladungsliste eingeladen werden darf (noch nicht eingeladen, nicht angemeldet, nicht abgemeldet). */
async function candidates(env: Env, con: ConRow, fromId: string): Promise<{ email: string }[]> {
  if (fromId === ALL) return (await env.DB.prepare(`
    SELECT email FROM (SELECT r.email FROM registrations r WHERE ${EARLIER} AND ${OK_REG} UNION SELECT k.email FROM invite_contacts k WHERE ${OK_CONTACT})
    WHERE email NOT IN (SELECT email FROM invite_optout)
      AND email NOT IN (SELECT email FROM invites WHERE con_id = ?1)
      AND email NOT IN (SELECT email FROM registrations WHERE con_id = ?1 AND status NOT IN ('cancelled', 'purged'))`).bind(con.id).all<{ email: string }>()).results;
  if (fromId === CONTACTS) return (await env.DB.prepare(`
    SELECT k.email FROM invite_contacts k
    WHERE ${OK_CONTACT} AND k.email NOT IN (SELECT email FROM invite_optout)
      AND k.email NOT IN (SELECT email FROM invites WHERE con_id = ?1)
      AND k.email NOT IN (SELECT email FROM registrations WHERE con_id = ?1 AND status NOT IN ('cancelled', 'purged'))`).bind(con.id).all<{ email: string }>()).results;
  return (await env.DB.prepare(`
    SELECT r.email, r.id AS reg_id, MIN(r.created_ms) AS first_ms FROM registrations r
    WHERE r.con_id = ?1 AND ${OK_REG}
      AND r.email NOT IN (SELECT email FROM invite_optout)
      AND r.email NOT IN (SELECT email FROM invites WHERE con_id = ?2)
      AND r.email NOT IN (SELECT email FROM registrations WHERE con_id = ?2 AND status NOT IN ('cancelled', 'purged'))
    GROUP BY r.email`).bind(fromId, con.id).all<{ email: string; reg_id: string }>()).results;
}

type Person = { first_name: string; last_name: string; nickname: string };
type Guest = { email: string; from: string; con: string; p: Person | null };
/**
 * Wer aus der gewählten Quelle eingeladen würde, mit Namen: aus der neuesten Anmeldung dort (nur die Hauptperson), sonst aus der Einladungsliste.
 * Prüfseite und Versand benutzen dieselbe Liste.
 */
async function guests(env: Env, con: ConRow, src: string): Promise<Guest[]> {
  const list = await candidates(env, con, src);
  if (!list.length) return [];
  const newest = new Map<string, Person & { con_id: string; con: string }>(), contacts = new Map<string, Person & { con: string }>();
  if (src !== CONTACTS) for (const r of (await env.DB.prepare(`SELECT r.email, r.con_id, c.name AS con, p.first_name, p.last_name, p.nickname FROM registrations r JOIN registrants p ON p.registration_id = r.id JOIN cons c ON c.id = r.con_id
      WHERE ${src === ALL ? EARLIER : 'r.con_id = ?1'} AND ${OK_REG} ORDER BY r.created_ms DESC, p.sort`).bind(src === ALL ? con.id : src).all<Person & { email: string; con_id: string; con: string }>()).results)
    if (!newest.has(r.email)) newest.set(r.email, r);
  if (src === CONTACTS || src === ALL) for (const k of (await env.DB.prepare('SELECT email, first_name, last_name, nickname, source_con AS con FROM invite_contacts').all<Person & { email: string; con: string }>()).results) contacts.set(k.email, k);
  return list.map(({ email }) => { const r = newest.get(email), p = r || contacts.get(email) || null; return { email, from: r?.con_id || CONTACTS, con: p?.con || '', p }; });
}
const sourceOf = async (env: Env, con: ConRow, from: string) => from === CONTACTS || from === ALL ? from
  : (await env.DB.prepare('SELECT id FROM cons WHERE slug = ? AND id != ?').bind(from, con.id).first<{ id: string }>())?.id || fail(404, 'Diese Con gibt es nicht.')!;
/** Admin: Empfänger für die Prüfseite – genau die, die beim Verschicken angeschrieben würden. */
export async function inviteGuests(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  const list = await guests(env, con, await sourceOf(env, con, new URL(req.url).searchParams.get('from') || ''));
  const name = (g: Guest) => [g.p?.last_name, g.p?.first_name, g.email].filter(Boolean).join(' ');
  return json({ guests: list.sort((a, b) => name(a).localeCompare(name(b), 'de')).map(g => ({ email: g.email, firstName: g.p?.first_name || '', lastName: g.p?.last_name || '', con: g.con })) });
}

/** Admin: Quellen, Stand der Einladungen, Versandlage. */
export async function inviteOverview(req: Request, env: Env, con: ConRow) {
  const o = await orgaOf(req, env, con);
  if (!o.orga) fail(401, 'Nur für die Orga.');
  const cons = !o.admin ? [] : (await env.DB.prepare('SELECT id, slug, name, first_day, last_day FROM cons WHERE id != ? ORDER BY first_day DESC').bind(con.id).all<{ id: string; slug: string; name: string; first_day: string; last_day: string }>()).results;
  const sources = [];
  for (const c of cons) {
    const n = (await candidates(env, con, c.id)).length;
    const all = await env.DB.prepare(`SELECT COUNT(DISTINCT r.email) AS n, COUNT(DISTINCT CASE WHEN ${HERE('r.email')} THEN r.email END) AS here FROM registrations r WHERE r.con_id = ?2 AND ${OK_REG}`).bind(con.id, c.id).first<{ n: number; here: number }>();
    if (all?.n) sources.push({ slug: c.slug, name: c.name, firstDay: c.first_day, lastDay: c.last_day, consented: all.n, open: n, registered: all.here, earlier: c.first_day < con.first_day });
  }
  // Einwilligungen aus gelöschten Cons
  if (o.admin) {
    const k = await env.DB.prepare(`SELECT COUNT(*) AS n, COUNT(CASE WHEN ${HERE('k.email')} THEN 1 END) AS here FROM invite_contacts k WHERE ${OK_CONTACT} AND k.email NOT IN (SELECT email FROM invite_optout)`).bind(con.id).first<{ n: number; here: number }>();
    if (k?.n) sources.push({ slug: CONTACTS, name: 'Einladungsliste (aus gelöschten Cons)', firstDay: '', lastDay: '', consented: k.n, registered: k.here, open: (await candidates(env, con, CONTACTS)).length });
  }
  // „alle früheren Cons“ und „die letzte Con“ (die zuletzt vor dieser Con begonnen hat)
  // ohne frühere Con und ohne Einladungsliste gibt es weder „alle früheren“ noch „die letzte Con“
  const sum = !o.admin || !sources.some(x => x.slug === CONTACTS || x.earlier) ? null : await env.DB.prepare(`SELECT COUNT(*) AS n, COUNT(CASE WHEN ${HERE('x.email')} THEN 1 END) AS here
      FROM (SELECT r.email FROM registrations r WHERE ${EARLIER} AND ${OK_REG} UNION SELECT k.email FROM invite_contacts k WHERE ${OK_CONTACT}) x
      WHERE x.email NOT IN (SELECT email FROM invite_optout)`).bind(con.id).first<{ n: number; here: number }>();
  const all = !sum ? null : { consented: sum.n, registered: sum.here,
    open: (await candidates(env, con, ALL)).length,
  };
  const earlier = sources.filter(x => x.slug !== CONTACTS && x.firstDay < con.first_day);
  const last = earlier[0]?.slug || '';
  const list = (await env.DB.prepare(`SELECT i.email, i.persons, i.status, i.created_ms, i.sent_ms, i.tries, i.reminded_ms,
      EXISTS (SELECT 1 FROM registrations r WHERE r.con_id = i.con_id AND (r.email = i.email OR r.invite_id = i.id) AND r.status NOT IN ('cancelled', 'purged')) AS registered,
      EXISTS (SELECT 1 FROM invite_optout o WHERE o.email = i.email) AS optout
    FROM invites i WHERE i.con_id = ? ${o.admin ? '' : 'AND i.from_con_id IS NULL'} ORDER BY i.created_ms DESC, i.email`).bind(con.id).all<Record<string, any>>()).results;
  const s = await loadRegSettings(env, con), left = await mailLeft(env), per = await mailPerDay(env), reserve = mailReserve(per);
  const count = (st: string) => list.filter(x => x.status === st).length;
  return json({
    admin: o.admin, sources, all, last, mailReady: !!(await mailCfg(env)), mailLeft: left, perDay: per - reserve, reserve, regState: stateOf(s, con),
    counts: { queued: count('queued') + count('sending'), sent: count('sent'), links: count('link'), failed: count('failed'), skipped: count('skipped'), registered: list.filter(x => x.registered).length },
    invites: list.map(x => { const p = JSON.parse(x.persons || '[]')[0] || {}; return { email: x.email, name: [p.firstName, p.lastName].filter(Boolean).join(' '), status: x.status, createdMs: x.created_ms, sentMs: x.sent_ms, remindedMs: x.reminded_ms, registered: !!x.registered, optout: !!x.optout }; }),
  });
}

/** Admin: Teilnehmende einer anderen Con einladen – in die Warteschlange; eine erste Portion geht sofort raus. */
export async function inviteQueue(req: Request, env: Env, con: ConRow) {
  await requireAdmin(req, env, con);
  if (!(await mailCfg(env))) fail(409, 'Erst den E-Mail-Versand einrichten: Startseite der Con-Verwaltung (als Admin) › Einstellungen › System › E-Mail-Versand.');
  if (await addressMissing(env)) fail(409, NO_ADDRESS);
  const b = await readBody(req, 400000), src = await sourceOf(env, con, String(b.from ?? ''));
  const now = Date.now(), origin = new URL(req.url).origin;
  // only: die auf der Prüfseite ausgewählten Adressen. Verschickt wird nur an sie, und nur, wer weiterhin eingeladen werden darf.
  const only = b.only === undefined ? null : new Set((Array.isArray(b.only) ? b.only : []).map(x => String(x).trim().toLowerCase()));
  if (only && !only.size) fail(400, 'Bitte mindestens eine Person auswählen.');
  const found = (await guests(env, con, src)).filter(g => !only || only.has(g.email));
  if (!found.length) return json({ ok: true, queued: 0 });
  const { subject, message } = letter(b);
  checkTexts('einladung', [subject, message], await conVals(env, con, await loadRegSettings(env, con), origin),
    found.map(f => ({ who: f.email, vals: personValues({ Vorname: f.p?.first_name, Nachname: f.p?.last_name }) })));
  const stmts = found.map(({ email, from, p }) => env.DB.prepare(`INSERT OR IGNORE INTO invites (id, con_id, from_con_id, email, persons, message, subject, origin, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(crypto.randomUUID(), con.id, from, email, JSON.stringify(p ? [{ firstName: p.first_name, lastName: p.last_name, nickname: p.nickname }] : []), message, subject, origin, now));
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  const job = processInvites(env, INVITE_BATCH);
  if (env.CTX) env.CTX.waitUntil(job); else await job;
  return json({ ok: true, queued: stmts.length });
}

/** Admin: jetzt eine weitere Portion verschicken (sonst automatisch alle 20 Minuten). */
export async function inviteSendNow(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  return json({ ok: true, ...(await processInvites(env, INVITE_BATCH)) });
}

/**
 * Warteschlange abarbeiten (alle Cons). Zeilen werden vor dem Versand beansprucht, damit sich zeitgesteuerter
 * und manueller Versand nicht überschneiden. Abmeldungen und inzwischen erfolgte Anmeldungen werden erst hier geprüft.
 */
export async function processInvites(env: Env, max = INVITE_BATCH): Promise<{ sent: number; skipped: number; failed: number; left: number }> {
  const res = { sent: 0, skipped: 0, failed: 0, left: 0 };
  if (!(await mailCfg(env)) || await addressMissing(env)) return res;
  const room = Math.min(max, (await mailLeft(env)) - (await reserveOf(env)));
  if (room <= 0) return res;
  const claim = crypto.randomUUID(), now = Date.now();
  // Nur Cons, die noch einladen: nicht archiviert, Modul „Einladungen“ an. Übrige Einladungen bleiben stehen und gehen erst raus, wenn das wieder gilt.
  const cons = new Map((await env.DB.prepare("SELECT * FROM cons WHERE status != 'archived' AND id IN (SELECT con_id FROM invites WHERE status IN ('queued', 'sending'))").all<ConRow>())
    .results.filter(c => modulesOf(c).einladungen && asArchived(env, c).status !== 'archived').map(c => [c.id, c]));
  if (!cons.size) return res;
  const ids = JSON.stringify([...cons.keys()]);
  const rows = (await env.DB.prepare(`UPDATE invites SET status = 'sending', claim_id = ?1, claim_ms = ?2
      WHERE id IN (SELECT id FROM invites WHERE (status = 'queued' OR (status = 'sending' AND claim_ms < ?3)) AND con_id IN (SELECT value FROM json_each(?5)) ORDER BY created_ms LIMIT ?4)
      RETURNING *`).bind(claim, now, now - STALE_MS, room, ids).all<Record<string, any>>()).results;
  for (const inv of rows) {
    const done = (st: string, extra = '', ...vals: unknown[]) => env.DB.prepare(`UPDATE invites SET status = ?, claim_id = NULL${extra} WHERE id = ? AND claim_id = ?`).bind(st, ...vals, inv.id, claim).run();
    if (await env.DB.prepare('SELECT 1 AS x FROM invite_optout WHERE email = ?').bind(inv.email).first()
      || await env.DB.prepare("SELECT 1 AS x FROM registrations WHERE con_id = ? AND email = ? AND status NOT IN ('cancelled', 'purged')").bind(inv.con_id, inv.email).first()) {
      await done('skipped'); res.skipped++; continue;
    }
    const con = cons.get(inv.con_id);
    if (!con || (await mailBudget(env)) <= 0) { await done('queued'); break; }
    const token = randomToken();
    try {
      const L = await defaultLang(env); // Einladungen: Sprache der Instanz (Texte der Orga bleiben)
      const m = inv.subject ? await letterText(env, con, inv, token) : { subject: 'Einladung: ' + keep(con.name), text: await inviteText(env, con, inv, token, L) };
      await sendMail(env, { kind: 'einladung', con: con.id }, inv.email, m.subject, m.text, L);
      await done('sent', ', token_hash = ?, sent_ms = ?, tries = tries + 1', await sha256Hex(token), Date.now()); res.sent++;
    } catch (e) {
      console.error('invite', e);
      if (mailDown(e)) { await done('queued'); break; } // Versand gestört: später weiter, zählt nicht
      await done(inv.tries + 1 >= MAX_TRIES ? 'failed' : 'queued', ', tries = tries + 1'); res.failed++;
    }
  }
  res.left = (await env.DB.prepare("SELECT COUNT(*) AS n FROM invites WHERE status IN ('queued', 'sending') AND con_id IN (SELECT value FROM json_each(?))").bind(ids).first<{ n: number }>())?.n || 0;
  return res;
}

/* ---------- Erinnerung vor „für alle offen“ ---------- */
/** Wann die Erinnerungen rausgehen (aufsteigend, leer = keine): „erst mit Einladung“, Erinnerung an, Anmeldung eingeschaltet. */
export function remindTimes(s: RegSettings, con: ConRow): number[] {
  const pub = publicFromMs(s, con);
  return pub && s.enabled ? s.remindDays.map(d => pub - d * 864e5) : [];
}
/** Die gerade fällige Erinnerung (letzte, deren Zeit erreicht ist) – 0, wenn noch keine dran ist. */
const dueAt = (times: number[], now: number) => times.filter(t => t <= now).pop() || 0;
/**
 * Eingeladene dieser Con ohne Anmeldung, die seit der Erinnerung ?3 noch nicht erinnert wurden
 * (Einladung verschickt oder Link erzeugt, nicht abgemeldet). Jede Erinnerung erreicht jede Person höchstens einmal.
 */
const REMIND_OPEN = `FROM invites i WHERE i.con_id = ?1 AND i.status IN ('sent', 'link') AND (i.reminded_ms IS NULL OR i.reminded_ms < ?3)
    AND i.email NOT IN (SELECT email FROM invite_optout)
    AND NOT EXISTS (SELECT 1 FROM registrations r WHERE r.con_id = i.con_id AND (r.email = i.email OR r.invite_id = i.id) AND r.status NOT IN ('cancelled', 'purged'))`;
export async function reminderInfo(env: Env, con: ConRow, s: RegSettings, now = Date.now()) {
  const times = remindTimes(s, con), cur = dueAt(times, now), next = times.find(t => t > now) || 0;
  // offen: wer bei der laufenden (oder sonst der nächsten) Erinnerung noch eine Mail bekäme
  const ref = cur || next || 0;
  const open = ref ? (await env.DB.prepare('SELECT COUNT(*) AS n ' + REMIND_OPEN).bind(con.id, 0, ref).first<{ n: number }>())?.n || 0 : 0;
  const sent = (await env.DB.prepare('SELECT COUNT(*) AS n FROM invites WHERE con_id = ? AND reminded_ms IS NOT NULL').bind(con.id).first<{ n: number }>())?.n || 0;
  const tz = con.time_zone;
  return { atMs: next || cur, atText: next || cur ? whenText(next || cur, tz) : '', running: !!cur, open, sent,
    times: times.map((t, i) => ({ days: s.remindDays[i], atMs: t, atText: whenText(t, tz), done: t <= now })) };
}
/**
 * Zeitgesteuert: Eingeladene ohne Anmeldung vor „für alle offen“ erinnern – mit eigenem Link (der aus der Einladung
 * und die aus früheren Erinnerungen gelten weiter). Nur zwischen erster Erinnerung und „für alle offen“ und nur, solange
 * die Anmeldung offen ist; je eingestellter Erinnerung jede Person höchstens einmal.
 */
export async function processReminders(env: Env, max = INVITE_BATCH, now = Date.now()): Promise<{ sent: number; failed: number }> {
  const res = { sent: 0, failed: 0 };
  if (!(await mailCfg(env)) || await addressMissing(env)) return res;
  let room = Math.min(max, (await mailLeft(env)) - (await reserveOf(env)));
  if (room <= 0) return res;
  const cons = (await env.DB.prepare(`SELECT c.* FROM cons c JOIN reg_settings r ON r.con_id = c.id WHERE c.status = 'active' AND r.data LIKE '%"access":"phase"%'`).all<ConRow>()).results;
  for (const con of cons) {
    const s = await loadRegSettings(env, con), times = remindTimes(s, con), at = dueAt(times, now), pub = publicFromMs(s, con);
    if (!modulesOf(con).einladungen || !at || now >= pub || stateOf(s, con, now) !== 'open') continue;
    const last = at === times[times.length - 1];
    const rows = (await env.DB.prepare('SELECT i.* ' + REMIND_OPEN + ' ORDER BY i.created_ms LIMIT ?2').bind(con.id, room, at).all<Record<string, any>>()).results;
    const before = res.sent, failedBefore = res.failed;
    for (const inv of rows) {
      // beanspruchen, damit zeitgesteuerter Lauf und „jetzt senden“ niemanden doppelt erinnern
      const prev = inv.reminded_ms ?? null, prevHash = inv.remind_hash ?? null;
      const undo = () => env.DB.prepare('UPDATE invites SET reminded_ms = ?, remind_hash = ? WHERE id = ?').bind(prev, prevHash, inv.id).run();
      if (!(await env.DB.prepare('UPDATE invites SET reminded_ms = ? WHERE id = ? AND (reminded_ms IS NULL OR reminded_ms < ?)').bind(now, inv.id, at).run()).meta.changes) continue;
      if ((await mailBudget(env)) <= 0) { await undo(); return res; }
      const token = randomToken();
      // Links aus früheren Erinnerungen bleiben gültig: Prüfwerte mit Leerzeichen getrennt
      await env.DB.prepare("UPDATE invites SET remind_hash = TRIM(COALESCE(remind_hash, '') || ' ' || ?) WHERE id = ?").bind(await sha256Hex(token), inv.id).run();
      try {
        const L = await defaultLang(env);
        await sendMail(env, { kind: 'erinnerung', con: con.id }, inv.email, 'Erinnerung: Anmeldung für ' + keep(con.name), reminderText(con, inv, token, whenText(pub, con.time_zone, L), last, L) + await addressFoot(env), L);
        res.sent++; room--;
      } catch (e) {
        console.error('Erinnerung', e);
        if (mailDown(e)) { await undo(); return res; }
        await undo(); res.failed++;
      }
    }
    if (res.sent > before || res.failed > failedBefore) await logSystem(env, 'Einladungen', 'Erinnerung vor „für alle offen“: ' + (res.sent - before) + ' verschickt' + (res.failed > failedBefore ? ', ' + (res.failed - failedBefore) + ' fehlgeschlagen' : ''), '', { id: con.id, name: con.name });
    if (room <= 0) break;
  }
  return res;
}
/** Fuß jeder Einladung: Postanschrift aus „Land & Recht“, wenn eine eingetragen ist. */
const addressFoot = async (env: Env) => { const a = await postalAddress(env); return a ? '\n\n' + keep(a) : ''; };
const NO_ADDRESS = 'In den USA muss jede Einladung eure Postanschrift enthalten. Bitte unter Einstellungen › Land & Recht eintragen.';
/** Erinnerung (deutsch; feste Sätze werden beim Versand übersetzt, keep(…) bleibt). */
function reminderText(con: ConRow, inv: Record<string, any>, token: string, pubText: string, last = true, L: Lang = 'de') {
  const p = JSON.parse(inv.persons || '[]')[0] || {}, base = inv.origin + '/c/' + con.slug + '/anmeldung';
  return 'Hallo' + (p.firstName ? ' ' + keep(p.firstName) : '') + ',\n\n' +
    'du bist zu ' + keep(con.name) + ' (' + keep(dTxt(con.first_day, L) + (con.last_day !== con.first_day ? (L === 'en' ? ' to ' : ' bis ') + dTxt(con.last_day, L) : '')) + ') eingeladen, hast dich aber noch nicht angemeldet.\n\n' +
    'Bis ' + keep(pubText) + ' ist die Anmeldung nur für Eingeladene offen. Danach können sich alle anmelden, und die restlichen Plätze werden frei vergeben.\n\n' +
    'Zur Anmeldung (deine Angaben sind schon eingetragen):\n' + base + '#i=' + token + '\n\n' +
    (inv.helper ? HELPER_LINE + '\n\n' : '') + (last ? 'Du kannst diesmal nicht? Dann ignoriere diese Mail einfach. Wir erinnern dich nicht noch einmal.\n\n'
      : 'Du kannst diesmal nicht? Dann ignoriere diese Mail einfach. Kurz bevor die Anmeldung für alle öffnet, erinnern wir dich noch einmal.\n\n') +
    '—\nKeine Einladungen mehr: ' + base + '#abmelden=' + token;
}

/** Einladungstext der Orga: Betreff und vollständiger Text mit Platzhaltern (Link und Abmelden hängt die App an). */
export const DEFAULT_SUBJECT = 'Einladung: {Con}';
const HELPER_LINE = 'Du bist als Helfer eingeladen: Für dich ist die Teilnahme kostenlos, du musst nichts überweisen. Bitte melde dich über den Link unten an, dann ist das schon vermerkt.';
function letter(b: Record<string, unknown>) {
  const subject = line(b.subject, 120, 'einen Betreff', false) || DEFAULT_SUBJECT;
  const message = multiline(b.message, 4000);
  if (!message.trim()) fail(400, 'Bitte einen Einladungstext schreiben.');
  return { subject, message };
}
async function letterText(env: Env, con: ConRow, inv: Record<string, any>, token: string) {
  const p = JSON.parse(inv.persons || '[]')[0] || {}, base = inv.origin + '/c/' + con.slug + '/anmeldung';
  const vals = { ...await conVals(env, con, await loadRegSettings(env, con), inv.origin), ...personValues({ Vorname: p.firstName, Nachname: p.lastName }) };
  return { subject: keep(fillSubject(inv.subject, vals)), text: keep(fillText(inv.message, vals)) + '\n\n' + (inv.helper ? HELPER_LINE + '\n\n' : '') +
    'Zur Anmeldung (deine Angaben sind schon eingetragen):\n' + base + '#i=' + token + '\n\n' +
    '—\nDu bekommst diese Mail, weil du bei einer unserer Cons dabei warst oder die Orga dich eingeladen hat. Keine Einladungen mehr: ' + base + '#abmelden=' + token + await addressFoot(env) };
}
const dTxt = (d: string, L: Lang = 'de') => new Date(d + 'T12:00:00Z').toLocaleDateString(dateLocale(L), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
async function inviteText(env: Env, con: ConRow, inv: Record<string, any>, token: string, L: Lang = 'de') {
  const s = await withTexts(env, con, await loadRegSettings(env, con), inv.origin), p = JSON.parse(inv.persons || '[]')[0] || {};
  const base = inv.origin + '/c/' + con.slug + '/anmeldung';
  const infoPlain = plain(s.infoText || ''), info = infoPlain ? (infoPlain.length > 700 ? infoPlain.slice(0, 700).replace(/\s+\S*$/, '') + ' …' : infoPlain) : '';
  return 'Hallo' + (p.firstName ? ' ' + keep(p.firstName) : '') + ',\n\n' +
    (inv.message ? keep(inv.message) + '\n\n' : 'du warst bei einer unserer Cons dabei, deshalb laden wir dich herzlich ein:\n\n') +
    keep(con.name) + '\n' + keep(dTxt(con.first_day, L) + (con.last_day !== con.first_day ? (L === 'en' ? ' to ' : ' bis ') + dTxt(con.last_day, L) : '')) + '\n\n' +
    (info ? keep(info) + '\n\n' : '') + (inv.helper ? HELPER_LINE + '\n\n' : '') +
    'Zur Anmeldung (deine Angaben sind schon eingetragen):\n' + base + '#i=' + token + '\n\n' +
    '—\nDu bekommst diese Mail, weil du bei der Anmeldung „zu künftigen Cons einladen“ angehakt hast. Keine Einladungen mehr: ' + base + '#abmelden=' + token + await addressFoot(env);
}

/**
 * Orga: Vorschau der Einladungs-Mail, genau so, wie sie verschickt würde (mit Platzhaltern gefüllt, Links nur angedeutet).
 * Beispielperson: erste eingetippte Zeile oder „Anna Beispiel“.
 */
export async function invitePreview(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), { subject, message } = letter(b), ex = (b.example || {}) as Record<string, unknown>;
  const firstName = line(ex.firstName, 60, 'den Vornamen', false) || 'Anna', lastName = line(ex.lastName, 60, 'den Nachnamen', false) || (ex.firstName ? '' : 'Beispiel');
  const inv = { persons: JSON.stringify([{ firstName, lastName }]), subject, message, helper: b.helper === true ? 1 : 0, origin: new URL(req.url).origin };
  const L = await defaultLang(env), m0 = await letterText(env, con, inv, 'TOKEN'), m = { subject: mailT(m0.subject, L), text: mailT(m0.text, L) }; // so, wie sie ankommt
  return json({ subject: m.subject, text: m.text.replace(/\S*#i=TOKEN/g, '<hier steht der persönliche Einladungslink>').replace(/\S*#abmelden=TOKEN/g, '<hier steht der persönliche Abmeldelink>'), to: firstName + (lastName ? ' ' + lastName : '') });
}

/**
 * Orga: von Hand einladen – Adressen eintippen (z. B. neue Leute) und per Mail einladen, oder für eine Adresse
 * nur einen persönlichen Link erzeugen, den die Orga selbst weitergibt (z. B. per Messenger). Keine fremden Adressen
 * im Spiel, daher auch für Orga-Links. Abgemeldete und schon Angemeldete werden übersprungen.
 */
export async function inviteManual(req: Request, env: Env, con: ConRow) {
  await requireOrga(req, env, con);
  const b = await readBody(req), mode = b.mode === 'link' ? 'link' : 'mail', helper = b.helper === true ? 1 : 0;
  const raw = Array.isArray(b.entries) ? b.entries as Record<string, unknown>[] : [];
  if (!raw.length) fail(400, 'Bitte mindestens eine E-Mail-Adresse eingeben.');
  if (raw.length > 50) fail(400, 'Höchstens 50 Adressen auf einmal.');
  if (mode === 'link' && raw.length !== 1) fail(400, 'Ein persönlicher Link geht immer nur für eine Adresse.');
  const origin = new URL(req.url).origin, now = Date.now();
  const seen = new Set<string>(), entries: { email: string; persons: string }[] = [], skipped: { email: string; reason: string }[] = [];
  for (const e of raw) {
    const email = String(e?.email ?? '').trim().toLowerCase();
    if (!EMAIL.test(email) || email.length > 254) fail(400, '„' + String(e?.email ?? '') + '“ ist keine gültige E-Mail-Adresse.');
    if (seen.has(email)) continue;
    seen.add(email);
    const firstName = line(e.firstName, 40, 'den Vornamen', false), lastName = line(e.lastName, 40, 'den Nachnamen', false);
    if (await env.DB.prepare('SELECT 1 AS x FROM invite_optout WHERE email = ?').bind(email).first()) { skipped.push({ email, reason: 'möchte keine Einladungen' }); continue; }
    if (await env.DB.prepare("SELECT 1 AS x FROM registrations WHERE con_id = ? AND email = ? AND status NOT IN ('cancelled', 'purged')").bind(con.id, email).first()) { skipped.push({ email, reason: 'schon angemeldet' }); continue; }
    entries.push({ email, persons: JSON.stringify(firstName || lastName ? [{ firstName, lastName, nickname: '' }] : []) });
  }
  if (mode === 'mail' && !(await mailCfg(env))) fail(409, 'Der E-Mail-Versand ist noch nicht eingerichtet. Du kannst aber einen Link erzeugen und selbst weitergeben.');
  if (mode === 'mail' && await addressMissing(env)) fail(409, NO_ADDRESS);
  const { subject, message } = mode === 'mail' ? letter(b) : { subject: '', message: '' };
  // geprüft wird nur, wer wirklich eine Mail bekäme (schon Eingeladene werden übersprungen)
  const fresh = mode !== 'mail' ? [] : (await Promise.all(entries.map(async e => (await env.DB.prepare('SELECT 1 AS x FROM invites WHERE con_id = ? AND email = ?').bind(con.id, e.email).first()) ? null : e))).filter(Boolean) as typeof entries;
  if (mode === 'mail' && fresh.length) checkTexts('einladung', [subject, message], await conVals(env, con, await loadRegSettings(env, con), origin),
    fresh.map(e => { const p = JSON.parse(e.persons)[0] || {}; return { who: e.email, vals: personValues({ Vorname: p.firstName, Nachname: p.lastName }) }; }));
  if (mode === 'link') {
    if (!entries.length) return json({ ok: true, skipped });
    const e = entries[0], token = randomToken();
    // Neuer Link ersetzt einen früheren für dieselbe Adresse (der alte gilt dann nicht mehr)
    await env.DB.prepare(`INSERT INTO invites (id, con_id, from_con_id, email, persons, message, origin, status, token_hash, created_ms, sent_ms, helper) VALUES (?, ?, NULL, ?, ?, '', ?, 'link', ?, ?, ?, ?)
      ON CONFLICT (con_id, email) DO UPDATE SET status = 'link', token_hash = excluded.token_hash, remind_hash = NULL, sent_ms = excluded.sent_ms, helper = excluded.helper,
        persons = CASE WHEN excluded.persons != '[]' THEN excluded.persons ELSE invites.persons END`)
      .bind(crypto.randomUUID(), con.id, e.email, e.persons, origin, await sha256Hex(token), now, now, helper).run();
    return json({ ok: true, skipped, url: origin + '/c/' + con.slug + '/anmeldung#i=' + token });
  }
  let queued = 0;
  for (const e of entries) {
    const r = await env.DB.prepare(`INSERT OR IGNORE INTO invites (id, con_id, from_con_id, email, persons, message, subject, origin, created_ms, helper) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), con.id, e.email, e.persons, message, subject, origin, now, helper).run();
    if (r.meta.changes) queued++; else skipped.push({ email: e.email, reason: 'schon eingeladen' });
  }
  if (queued) { const job = processInvites(env, INVITE_BATCH); if (env.CTX) env.CTX.waitUntil(job); else await job; }
  return json({ ok: true, queued, skipped });
}

/* ---------- Öffentlich: Einladungslink ---------- */
async function inviteByToken(env: Env, token: string, alsoOld = false) {
  if (!token || token.length < 20) return null;
  const h = await sha256Hex(token);
  const cur = await env.DB.prepare(`SELECT * FROM invites WHERE token_hash = ?1 OR remind_hash = ?1 OR instr(' ' || remind_hash || ' ', ' ' || ?1 || ' ') > 0`).bind(h).first<Record<string, any>>();
  if (cur || !alsoOld) return cur;
  // Ältere Links (nach „Einladungslink neu schicken“, mit „o:“ markiert) öffnen nichts mehr – nur „Keine Einladungen mehr“ geht noch
  return env.DB.prepare(`SELECT * FROM invites WHERE instr(' ' || remind_hash || ' ', ' o:' || ?1 || ' ') > 0`).bind(h).first<Record<string, any>>();
}
/** Hashes der bisherigen Links, mit „o:“ markiert (höchstens die letzten 20), damit sie nur noch zum Abmelden taugen. */
const oldHashes = (inv: Record<string, any>) => [inv.token_hash, ...String(inv.remind_hash ?? '').split(' ')].filter(Boolean).map(x => x.startsWith('o:') ? x : 'o:' + x).slice(-20).join(' ');
/** Vorbelegung für das Formular (nur zur eigenen Con). */
export async function invitePrefill(req: Request, env: Env, con: ConRow) {
  const inv = await inviteByToken(env, req.headers.get('x-invite') || '');
  const only = inviteOnly(await loadRegSettings(env, con), con);
  if (!inv || inv.con_id !== con.id) fail(404, only
    ? 'Dieser Einladungslink gilt nicht (mehr). Vielleicht gibt es einen neueren. Unten kannst du dir deinen Einladungslink neu schicken lassen.'
    : 'Dieser Einladungslink gilt nicht (mehr). Du kannst dich trotzdem ganz normal anmelden.');
  if (await env.DB.prepare("SELECT 1 AS x FROM registrations WHERE invite_id = ? AND status NOT IN ('cancelled', 'purged')").bind(inv!.id).first())
    fail(409, 'Mit dieser Einladung hat sich schon jemand angemeldet. Deine Anmeldung änderst du über den Link in deiner Bestätigung. Du kannst ihn dir auch unten neu schicken lassen.');
  // returning: aus einer früheren Con eingeladen (sonst von Hand, z. B. neue Leute)
  return json({ email: inv!.email, persons: JSON.parse(inv!.persons || '[]'), helper: !!inv!.helper, returning: !!inv!.from_con_id });
}

/**
 * Einladung verloren? Wer eingeladen ist, bekommt den Einladungslink neu – nur an die eingeladene Adresse
 * (neuer Schlüssel, der alte Link gilt dann nicht mehr). Antwort immer gleich, damit niemand Adressen ausprobieren kann.
 */
export async function inviteResend(req: Request, env: Env, con: ConRow) {
  const email = String((await readBody(req)).email ?? '').trim().toLowerCase();
  if (!EMAIL.test(email)) fail(400, 'Bitte eine gültige E-Mail-Adresse eingeben.');
  await needMail(env);
  const ipKey = 'inv-link:' + clientIp(req);
  await checkLock(env, ipKey, 'Zu viele Anfragen. Bitte später noch einmal versuchen.');
  await attempt(env, ipKey, 5, 3600e3, 'Zu viele Anfragen. Bitte später noch einmal versuchen.');
  const done = json({ ok: true, message: mailMsg(env, 'Falls diese Adresse eingeladen ist, kommt gleich eine Mail mit deinem Einladungslink. Ein früherer Einladungslink gilt dann nicht mehr.') });
  // Noch in der Warteschlange: die Einladung kommt ohnehin; sonst neu ausstellen (auch nach Fehlversuchen)
  const inv = await env.DB.prepare("SELECT * FROM invites WHERE con_id = ? AND email = ? AND status NOT IN ('queued', 'sending')").bind(con.id, email).first<Record<string, any>>();
  if (!inv || !(await mailCfg(env)) || (await mailBudget(env)) <= 0) return done;
  const token = randomToken(), origin = new URL(req.url).origin, base = origin + '/c/' + con.slug + '/anmeldung';
  const p = JSON.parse(inv.persons || '[]')[0] || {};
  const text = 'Hallo' + (p.firstName ? ' ' + keep(p.firstName) : '') + ',\n\nhier ist dein Einladungslink für ' + keep(con.name) + ' noch einmal:\n' + base + '#i=' + token + '\n\n' +
    (inv.helper ? HELPER_LINE + '\n\n' : '') + 'Ein früherer Einladungslink gilt jetzt nicht mehr. Du hast das nicht angefordert? Dann kannst du diese Mail einfach ignorieren.\n\n' +
    '—\nKeine Einladungen mehr: ' + base + '#abmelden=' + token + await addressFoot(env);
  const hash = await sha256Hex(token), L = await langOf(req, env);
  await env.DB.prepare("UPDATE invites SET token_hash = ?, remind_hash = ?, status = CASE WHEN status = 'failed' THEN 'sent' ELSE status END, sent_ms = COALESCE(sent_ms, ?) WHERE id = ?")
    .bind(hash, oldHashes(inv) || null, Date.now(), inv.id).run();
  // Geht keine Mail raus, gelten die bisherigen Links (Einladung und Erinnerungen) weiter
  const job = sendMail(env, { kind: 'einladung', con: con.id }, email, 'Dein Einladungslink: ' + keep(con.name), text, L).catch(async e => {
    console.error('Einladung neu', e);
    await env.DB.prepare('UPDATE invites SET token_hash = ?, remind_hash = ?, status = ?, sent_ms = ? WHERE id = ? AND token_hash = ?')
      .bind(inv.token_hash, inv.remind_hash, inv.status, inv.sent_ms, inv.id, hash).run();
  });
  if (env.CTX) env.CTX.waitUntil(job); else await job;
  return done;
}
/** Keine Einladungen mehr – nur per Knopf (POST), damit Mail-Vorschauen niemanden abmelden. */
export async function inviteOptout(req: Request, env: Env, _con: ConRow) {
  const inv = await inviteByToken(env, String((await readBody(req)).token ?? ''), true);
  if (!inv) fail(404, 'Dieser Link gilt nicht (mehr).');
  await env.DB.batch([env.DB.prepare('INSERT OR IGNORE INTO invite_optout (email, created_ms) VALUES (?, ?)').bind(inv!.email, Date.now()),
    env.DB.prepare('DELETE FROM invite_contacts WHERE email = ?').bind(inv!.email)]); // abgemeldet: auch aus der Einladungsliste
  await env.DB.prepare("UPDATE invites SET status = 'skipped' WHERE email = ? AND status IN ('queued')").bind(inv!.email).run();
  return json({ ok: true, email: inv!.email });
}
