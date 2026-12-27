import type { Env } from '../../env';
import { ApiError, json, readBody } from '../../http';
import type { ConRow } from '../../con';
import { EMAIL_RE, contactAddress } from '../../kontakt';
import { isDemo, mailMsg } from '../../demo/demo-basis';
import { type Lang, defaultLang, keep, langOf } from '../../i18n/i18n';
import { SendError, mailBudget, mailCfg, mailDown, sendMail } from '../../mail';
import { taskFailed } from '../../stoerungen';
import { publicOrigin, requireAccount } from '../konten/accounts';
import { compose, shown, type Who } from './auskunft';
import { regOf } from './signup';

/*
 * Datenauskunft, von der Person selbst angefordert („Meine Anmeldung“ oder „Dein Konto“ auf der Pinnwand).
 *  - Wer fragt, entscheidet allein der Ausweis des Geräts (Link der Anmeldung oder Anmeldung am Konto). Angaben im Aufruf zählen nicht.
 *  - Der Text wird nie an den Browser geschickt, sondern nur an die hinterlegte Adresse gemailt.
 *  - Drin ist nur, was zu Name UND Adresse dieser Person gehört (auskunft.ts, pick).
 *  - Einstellung der Instanz: sofort automatisch, oder ein Admin bekommt eine Nachricht, sieht die Auskunft an und verschickt sie.
 *  - Automatisch, aber der Mailversand ist gestört: bleibt offen (how = 'auto') und geht im Zeitplan von selbst raus (processReports).
 * Gespeichert wird je Anfrage nur eine Kennung; Name und Adresse werden beim Ansehen und Verschicken frisch gelesen.
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
const DAY = 864e5, KEEP = 90 * DAY, TRIES = 4;
interface Settings { mode: 'auto' | 'ask'; notify: string }
interface Row { ref: string; con_id: string; asked_ms: number; done_ms: number | null; how: string; tries: number; lang: string }
interface Subject { to: string; who: Who; companions: boolean }

async function settings(env: Env): Promise<Settings> {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'self_report'").first<{ value: string }>();
  const v = (r ? JSON.parse(r.value) : {}) as Partial<Settings>;
  return { mode: v.mode === 'ask' ? 'ask' : 'auto', notify: typeof v.notify === 'string' ? v.notify : '' };
}
/** Wessen Daten? Immer frisch aus der Datenbank – Adresse und Name von jetzt, nicht vom Zeitpunkt der Anfrage. */
async function subjectOf(env: Env, ref: string): Promise<Subject | null> {
  const [kind, id] = [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)];
  if (kind === 'acct') {
    const a = await env.DB.prepare('SELECT id, first_name, last_name, email FROM accounts WHERE id = ?').bind(id).first<{ id: string; first_name: string; last_name: string; email: string }>();
    return a && a.email ? { to: a.email.trim().toLowerCase(), who: { first: a.first_name, last: a.last_name, accountId: a.id }, companions: false } : null;
  }
  const { results } = await env.DB.prepare(`SELECT g.email AS reg_email, p.first_name, p.last_name, p.email, p.sort FROM registrations g JOIN registrants p ON p.registration_id = g.id
    WHERE g.id = ? AND g.status != 'purged' ORDER BY p.sort`).bind(id).all<{ reg_email: string; first_name: string; last_name: string; email: string | null; sort: number }>();
  const p = results[0];
  return p && p.reg_email ? { to: p.reg_email.trim().toLowerCase(), who: { first: p.first_name, last: p.last_name }, companions: results.some(x => x.sort > 0) } : null;
}
const report = async (env: Env, con: ConRow, origin: string, s: Subject, lang: Lang) => compose(env, con, origin, s.to, s.who.first, s.companions, s.who, lang);

async function ask(req: Request, env: Env, con: ConRow, ref: string) {
  const s = await subjectOf(env, ref), now = Date.now(), origin = new URL(req.url).origin, cfg = await settings(env);
  if (!s) return fail(409, 'Zu dir ist keine E-Mail-Adresse hinterlegt. Bitte wende dich an die Orga.');
  // Je Person höchstens eine Anfrage am Tag. Eine Anweisung, damit zwei gleichzeitige Klicks nicht zwei Mails auslösen
  const [put] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO data_requests (ref, con_id, asked_ms) VALUES (?1, ?2, ?3) ON CONFLICT(ref) DO UPDATE SET con_id = excluded.con_id, asked_ms = excluded.asked_ms, done_ms = NULL, how = '', tries = 0
      WHERE (data_requests.done_ms IS NOT NULL AND data_requests.asked_ms < ?3 - ${DAY}) OR (data_requests.done_ms IS NULL AND ?4 AND data_requests.asked_ms < ?3 - 600000)`).bind(ref, con.id, now, cfg.mode === 'auto' ? 1 : 0),
    env.DB.prepare('DELETE FROM data_requests WHERE done_ms < ?').bind(now - KEEP),
  ]);
  if (!put.meta.changes) {
    const old = await env.DB.prepare('SELECT done_ms FROM data_requests WHERE ref = ?').bind(ref).first<{ done_ms: number | null }>();
    return json({ ok: true, sent: false, message: mailMsg(env, old?.done_ms ? 'Deine Auskunft wurde in den letzten 24 Stunden schon bearbeitet. Schau bitte auch im Spam-Ordner nach. Morgen kannst du sie noch einmal anfordern.' : 'Deine Anfrage liegt der Orga schon vor. Du bekommst die Auskunft per Mail.') });
  }
  const mail = !!(await mailCfg(env));
  if (cfg.mode === 'auto') {
    const L = await langOf(req, env);
    await env.DB.prepare("UPDATE data_requests SET how = 'auto', lang = ? WHERE ref = ?").bind(L, ref).run();
    if (mail && (await mailBudget(env)) > 0 && (await sendAuto(env, con, origin, ref, s, L)) === 'sent') return json({ ok: true, sent: true, message: mailMsg(env, 'Deine Datenauskunft ist unterwegs an ' + s.to + '.') });
    return json({ ok: true, sent: false, message: mailMsg(env, 'Der Mailversand geht gerade nicht. Deine Auskunft kommt von selbst an ' + s.to + ', sobald er wieder läuft.') });
  }
  if (cfg.mode === 'ask' && mail) {
    const to = cfg.notify || await contactAddress(env);
    if (to && (await mailBudget(env)) > 0) await tellAdmin(env, con.id, to, origin, s, await defaultLang(env)).catch(e => taskFailed(env, 'Datenauskunft', e));
  }
  return json({ ok: true, sent: false, message: mailMsg(env, 'Deine Anfrage ist bei der Orga. Du bekommst die Auskunft per Mail an ' + s.to + '.') });
}
/** Automatisch verschicken. down: Mailversand gestört, zählt nicht als Versuch; failed: Diese Mail ging nicht (z. B. Adresse falsch). */
async function sendAuto(env: Env, con: ConRow, origin: string, ref: string, s: Subject, L: Lang): Promise<'sent' | 'down' | 'failed'> {
  try {
    const r = await report(env, con, origin, s, L);
    await sendMail(env, { kind: 'auskunft', con: con.id }, s.to, r.subject, r.text, L);
    await env.DB.prepare("UPDATE data_requests SET done_ms = ?, how = 'auto' WHERE ref = ?").bind(Date.now(), ref).run();
    return 'sent';
  } catch (e) {
    if (mailDown(e)) return 'down'; // steht schon als Störung „E-Mail-Versand“ da
    if (!(e instanceof SendError)) await taskFailed(env, 'Datenauskunft', e);
    await env.DB.prepare('UPDATE data_requests SET tries = tries + 1 WHERE ref = ?').bind(ref).run();
    return 'failed';
  }
}
/** Zeitplan: Auskünfte nachholen, die wegen eines gestörten Mailversands liegen blieben (wenige je Lauf). */
export async function processReports(env: Env) {
  const res = { sent: 0, failed: 0 };
  const rows = (await env.DB.prepare(`SELECT * FROM data_requests WHERE done_ms IS NULL AND how = 'auto' AND tries < ${TRIES} ORDER BY asked_ms LIMIT 3`).all<Row>()).results;
  if (!rows.length || (await settings(env)).mode !== 'auto' || !(await mailCfg(env))) return res;
  const origin = await publicOrigin(env);
  for (const r of rows) {
    const s = await subjectOf(env, r.ref), con = await conOf(env, r);
    if (!s || !con) continue;
    if ((await mailBudget(env)) <= 0) break;
    const x = await sendAuto(env, con, origin, r.ref, s, r.lang === 'en' ? 'en' : r.lang === 'de' ? 'de' : await defaultLang(env));
    if (x === 'down') break;
    res[x]++;
  }
  return res;
}
/** Datenschutzhinweis der Con, aus der die Anfrage kam; gibt es sie nicht mehr, der neuesten. */
const conOf = (env: Env, r: Row) => env.DB.prepare('SELECT * FROM cons ORDER BY id = ? DESC, first_day DESC LIMIT 1').bind(r.con_id).first<ConRow>();
const tellAdmin = (env: Env, conId: string, to: string, origin: string, s: Subject, lang: Lang) => sendMail(env, { kind: 'auskunft', con: conId }, to, 'Datenauskunft angefordert', [
  'Hallo,', '',
  keep(s.who.first + ' ' + s.who.last) + ' möchte wissen, welche Daten gespeichert sind.', '',
  'Ansehen und verschicken: ' + origin + '/#/einstellungen/auskunft', '',
  'Dafür ist höchstens ein Monat Zeit. Die Auskunft geht nur an die hinterlegte Adresse der Person.',
].join('\n'), lang);

/** „Meine Anmeldung“: Ausweis ist der persönliche Link (Kopfzeile x-reg). */
export async function askFromRegistration(req: Request, env: Env, con: ConRow) { return ask(req, env, con, 'reg:' + (await regOf(req, env, con)).id); }
/** „Dein Konto“ auf der Pinnwand: Ausweis ist die Anmeldung am Konto. */
export async function askFromAccount(req: Request, env: Env) {
  const a = await requireAccount(req, env);
  const con = await env.DB.prepare('SELECT * FROM cons c ORDER BY EXISTS (SELECT 1 FROM people p WHERE p.con_id = c.id AND p.account_id = ?) DESC, first_day DESC LIMIT 1').bind(a.id).first<ConRow>();
  if (!con) return fail(404, 'Dafür braucht es mindestens eine Con.');
  return ask(req, env, con, 'acct:' + a.id);
}

/* ---------- Admin ---------- */
const openRows = async (env: Env) => (await env.DB.prepare(`SELECT * FROM data_requests d WHERE done_ms IS NULL AND (
    EXISTS (SELECT 1 FROM accounts WHERE 'acct:' || id = d.ref) OR EXISTS (SELECT 1 FROM registrations WHERE 'reg:' || id = d.ref AND status != 'purged')) ORDER BY asked_ms LIMIT 50`).all<Row>()).results;
/** Offene Anfragen für „Zu erledigen“ im Überblick. */
export async function openReports(env: Env) {
  const rows = await openRows(env), wait = rows.filter(r => r.how === 'auto' && r.tries < TRIES).length;
  return { wait, open: rows.length - wait }; // wait: gehen von selbst raus, sobald der Mailversand wieder läuft
}

export async function reportList(env: Env) {
  await env.DB.prepare('DELETE FROM data_requests WHERE done_ms < ?').bind(Date.now() - KEEP).run();
  const open = [];
  for (const r of (await openRows(env)).slice(0, 20)) { const s = await subjectOf(env, r.ref); if (s) open.push({ ref: r.ref, name: s.who.first + ' ' + s.who.last, to: s.to, askedMs: r.asked_ms, auto: r.how === 'auto', given: r.tries >= TRIES }); }
  const done = (await env.DB.prepare('SELECT how, COUNT(*) AS n FROM data_requests WHERE done_ms IS NOT NULL GROUP BY how').all<{ how: string; n: number }>()).results;
  return json({ ...(await settings(env)), contact: isDemo(env) ? '' : await contactAddress(env), mailReady: !!(await mailCfg(env)), open, done: Object.fromEntries(done.map(d => [d.how, d.n])) });
}
export async function reportSettings(req: Request, env: Env) {
  const b = await readBody(req), notify = String(b.notify ?? '').trim();
  if (b.mode !== 'auto' && b.mode !== 'ask') fail(400, 'Bitte auswählen, wie die Datenauskunft laufen soll.');
  if (notify && !EMAIL_RE.test(notify)) fail(400, 'Bitte eine gültige E-Mail-Adresse eingeben.');
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('self_report', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ mode: b.mode, notify })).run();
  return reportList(env);
}
async function openOne(req: Request, env: Env) {
  const ref = String((await readBody(req)).ref ?? ''), r = await env.DB.prepare('SELECT * FROM data_requests WHERE ref = ? AND done_ms IS NULL').bind(ref).first<Row>();
  const s = r && await subjectOf(env, ref);
  if (!r || !s) return fail(404, 'Diese Anfrage ist schon erledigt oder die Daten gibt es nicht mehr.');
  const con = await conOf(env, r);
  if (!con) return fail(404, 'Dafür braucht es mindestens eine Con.');
  return { r, s, con };
}
export async function reportPreview(req: Request, env: Env) {
  const { s, con } = await openOne(req, env);
  return json({ ...shown(await report(env, con, new URL(req.url).origin, s, await defaultLang(env))), mailReady: !!(await mailCfg(env)) });
}
export async function reportSend(req: Request, env: Env) {
  const { r, s, con } = await openOne(req, env);
  if (!(await mailCfg(env))) fail(409, 'Der E-Mail-Versand ist noch nicht eingerichtet.');
  if ((await mailBudget(env)) <= 0) fail(429, 'Das Tageskontingent für Mails ist aufgebraucht. Bitte morgen noch einmal.');
  const L = await defaultLang(env), x = await report(env, con, new URL(req.url).origin, s, L);
  await sendMail(env, { kind: 'auskunft', con: con.id }, s.to, x.subject, x.text, L);
  await env.DB.prepare("UPDATE data_requests SET done_ms = ?, how = 'admin' WHERE ref = ?").bind(Date.now(), r.ref).run();
  return json({ ok: true, to: s.to });
}
/** Ohne Mail erledigt (z. B. selbst beantwortet). */
export async function reportDone(req: Request, env: Env) {
  const { r } = await openOne(req, env);
  await env.DB.prepare("UPDATE data_requests SET done_ms = ?, how = 'erledigt' WHERE ref = ?").bind(Date.now(), r.ref).run();
  return json({ ok: true });
}
