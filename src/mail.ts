import { report } from './stoerungen';
import type { Env } from './env';
import { ApiError, json, readBody } from './http';
import { randomToken, sha256Hex } from './crypto';
import { attempt, checkLock, clearFails, clientIp, dropResets, recordFail, takeTry } from './lock';
import { type ConRow, type PersonRow, bump, logStmt, personOf, reauthLive } from './con';
import { strongPin, pinHash } from './rules';
import { clearPinLocks, findPerson, publicPerson } from './module/pinnwand/people';
import { usageZone } from './zaehler';
import { zonedParts } from './tz';
import { DEMO_MAIL, demoOutbox, isDemo, mailMsg } from './demo/demo-basis';
import { type Attachment, DEFAULT_PER_DAY, MAIL_KINDS, type MailCfg, MailError, type MailKind, deliver, openSecret, parseCfg, probeRelay, RELAY_KEY_MSG, RELAY_OLD_MSG, RELAY_SILENT_MSG, sealSecret } from './mailsend';
import { type Lang, mailT, timeFormatOf } from './i18n/i18n';
import { keep, langOf, t } from './i18n/i18n';

/**
 * E-Mail (freiwillig) nur für „PIN vergessen“. Versand über ein kleines Apps-Script im Google-Konto des Veranstalters
 * (Mail-Relay: POST {secret, to, subject, body}). Die Adresse sieht niemand – nur der Versand nutzt sie.
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
export const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[A-Za-z]{2,}$/;
const RESET_MS = 30 * 60e3;

/** Eingestellter Versandweg (null = noch nicht eingerichtet). Alte Einstellung {url, secret} = Google Apps Script. */
export async function mailCfg(env: Env): Promise<MailCfg | null> {
  if (isDemo(env)) return DEMO_MAIL; // Demo: nie der echte Versandweg – alles landet im Demo-Postausgang
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'mail'").first<{ value: string }>();
  return parseCfg(r?.value);
}
/** Tagesgrenze laut Einstellung (Standard 90 wie bisher). */
export async function mailPerDay(env: Env): Promise<number> { return (await mailCfg(env))?.perDay ?? DEFAULT_PER_DAY.appsscript; }
/** So viele Mails am Tag bleiben für Bestätigungen, Zusagen und PIN-Links frei (Einladungen/Rundmails warten dann). */
export const mailReserve = (perDay: number) => Math.min(20, Math.ceil(perDay * 0.25));
/** Stelle in der Störungsliste; verschwindet von selbst, sobald der Versand wieder geht. */
export const MAIL_PLACE = 'E-Mail-Versand';
const mailWorks = (env: Env) => env.DB.prepare("UPDATE incidents SET done_ms = ? WHERE place = ? AND done_ms IS NULL").bind(Date.now(), MAIL_PLACE).run();
const dayKey = () => 'mail-day:' + new Date().toISOString().slice(0, 10);
/** Absendername beim Google-Skript: so, wie die Seite heißt. */
async function instanceTitle(env: Env) {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'instance_name'").first<{ value: string }>();
  try { return String(JSON.parse(r?.value || '""') || '').slice(0, 80); } catch { return ''; }
}
async function heloName(env: Env) {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'public_origin'").first<{ value: string }>();
  try { return new URL(JSON.parse(r?.value || '""') || r?.value || '').hostname || 'localhost'; } catch { try { return new URL(r?.value || '').hostname || 'localhost'; } catch { return 'localhost'; } }
}
/** Mit einer Einstellung verschicken (Fehler mit Hinweis für den Admin). */
async function deliverWith(env: Env, c: MailCfg, to: string, subject: string, body: string, replyTo?: string, attachments?: Attachment[]) {
  if (isDemo(env)) { await demoOutbox(env, to, subject, body + (attachments?.length ? '\n\n[Anhang: ' + attachments.map(a => a.name).join(', ') + ']' : '')); return; }
  const secret = c.kind === 'appsscript' ? '' : await openSecret(env.SETUP_CODE, c.enc);
  const mail = { to, subject, body, replyTo, attachments };
  if (c.kind !== 'appsscript') return deliver(c, secret, mail, { helo: await heloName(env) });
  const fromName = await instanceTitle(env);
  return withKey(env, c, x => deliver({ ...x, fromName }, secret, mail));
}
/** Testadressen (…@irgendwas.invalid, RFC 2606) bekommen nie eine echte Mail – z. B. die Personen der Demo-Con. */
export const isTestAddress = (to: string) => /\.invalid$/i.test(String(to).trim());
/** Eine gezählte Mail ging gar nicht raus: Platz im Tageskontingent zurückgeben. */
const giveMailBack = async (env: Env) => env.DB.prepare('UPDATE lockouts SET fails = MAX(0, fails - 1), locked_until = CASE WHEN fails - 1 < ? THEN 0 ELSE locked_until END WHERE key = ?')
  .bind(await mailPerDay(env), dayKey()).run();
/**
 * Mail nicht verschickt. reason: verständlicher Grund (nur für Admins, siehe index.ts); down: Der Versandweg selbst ist gestört
 * (Schlüssel falsch, Dienst nicht erreichbar) – dann liegt es nicht an der Adresse, und Warteschlangen zählen es nicht als Versuch.
 */
export class SendError extends ApiError { constructor(public reason: string, public down: boolean) { super(502, 'Der E-Mail-Versand hat nicht geklappt.'); } }
export const mailDown = (e: unknown) => e instanceof SendError && e.down;
/** Art einer Mail für die Zählung (Statistiken). */
export type MailArt = 'anmeldung' | 'zusage' | 'einladung' | 'erinnerung' | 'zugang' | 'rundmail' | 'rechnung' | 'auskunft' | 'sonstige';
export type MailTag = { kind: MailArt; con?: string };
/** Eine verschickte Mail zählen (nur Zahlen je Tag, Con und Art). Scheitert das, bleibt die Mail trotzdem verschickt. */
async function countMail(env: Env, tag: MailTag) {
  try {
    const day = zonedParts(Date.now(), await usageZone(env)).date;
    await env.DB.prepare('INSERT INTO mail_stats (day, con_id, kind, n) VALUES (?, ?, ?, 1) ON CONFLICT(day, con_id, kind) DO UPDATE SET n = n + 1').bind(day, tag.con || '', tag.kind).run();
  } catch (e) { console.error('Mail-Zähler', e); }
}
/** replyTo: Antwort-an (Kontaktformular) */
export async function sendMail(env: Env, tag: MailTag, to: string, subject: string, body: string, lang: Lang = 'de', replyTo?: string, attachments?: Attachment[]) {
  const time12 = (await timeFormatOf(env)) === '12h'; // Zeitformat der Instanz auch in Mails
  subject = mailT(subject, lang, time12); body = mailT(body, lang, time12); // feste Teile übersetzen, keep(…) bleibt
  if (isTestAddress(to) && !isDemo(env)) { // gilt als verschickt (in der Demo: in den Postausgang); das Tageskontingent (vorher gezählt) bekommt den Platz zurück
    await giveMailBack(env);
    return;
  }
  const c = await mailCfg(env);
  if (!c) throw new ApiError(503, 'Der E-Mail-Versand ist noch nicht eingerichtet.');
  try { await deliverWith(env, c, to, subject, body, replyTo, attachments); }
  catch (e) {
    console.error('mail', c.kind, e instanceof Error ? e.message : e);
    // Störung beim Versand selbst (Zugangsdaten, Dienst nicht erreichbar) – eine abgelehnte Adresse ist keine, die steht schon bei der Anmeldung
    const why = e instanceof MailError ? e.message : 'Die Verbindung zum Mailserver ist abgebrochen (' + (e instanceof Error ? e.message : String(e)) + ').', down = !(e instanceof MailError) || e.down;
    if (down || !/\b55\d\b|recipient|mailbox|address|Empfänger|Adresse/i.test(why)) await report(env, 'aufgabe', MAIL_PLACE, e);
    if (attachments?.length && e instanceof MailError && e.message === RELAY_OLD_MSG) throw new ApiError(409, RELAY_OLD_MSG); // der Admin soll das Skript erneuern
    if (down) await giveMailBack(env);
    throw new SendError(e instanceof MailError ? why : 'Der Mailanbieter hat nicht geantwortet: ' + why, down);
  }
  if (!isTestAddress(to)) await countMail(env, tag);
}

/** Mail mit einem Anhang, auf den sie verzichten kann (QR-Code): Kann der Versandweg keine Anhänge, geht sie ohne ihn raus. text(mit Anhang?) */
export async function sendWithImage(env: Env, tag: MailTag, to: string, subject: string, text: (image: boolean) => string, lang: Lang, image: Attachment | null) {
  if (image) try { return await sendMail(env, tag, to, subject, text(true), lang, undefined, [image]); }
  catch (e) { if (!(e instanceof ApiError && e.message === RELAY_OLD_MSG)) throw e; }
  return sendMail(env, tag, to, subject, text(false), lang);
}

/** Tagesgrenze für alle Mails der Instanz (Apps-Script-Kontingent ca. 100/Tag). Zählt einen Versand; liefert die verbleibende Anzahl (0 = keine Mail mehr heute). */
/** Wie viele Mails gehen heute noch (ohne etwas zu verbrauchen)? */
export async function mailLeft(env: Env): Promise<number> {
  const per = await mailPerDay(env);
  const r = await env.DB.prepare('SELECT fails, locked_until FROM lockouts WHERE key = ?').bind(dayKey()).first<{ fails: number; locked_until: number }>();
  if (!r) return per;
  if (r.locked_until > Date.now()) return 0;
  return Math.max(0, per - r.fails);
}
/** Eine Mail vom Tageskontingent nehmen. Liefert, wie viele es samt dieser noch waren (0 = aufgebraucht, nicht verschicken). */
export async function mailBudget(env: Env): Promise<number> {
  const r = await env.DB.prepare('SELECT locked_until FROM lockouts WHERE key = ?').bind(dayKey()).first<{ locked_until: number }>();
  if (r && r.locked_until > Date.now()) return 0;
  const t = await takeTry(env, dayKey(), await mailPerDay(env), 864e5);
  return t.ok ? t.left + 1 : 0;
}

/* ---------- Person: eigene E-Mail ---------- */
export async function setEmail(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!, v = String((await readBody(req)).email ?? '').trim();
  if (v && (!EMAIL.test(v) || v.length > 254)) fail(400, 'Bitte eine gültige E-Mail-Adresse eingeben (oder leer lassen).');
  // Andere Adresse: Links, die noch an die alte gingen, gelten nicht mehr
  await env.DB.batch([env.DB.prepare("DELETE FROM pin_resets WHERE person_id = ?1 AND COALESCE((SELECT email FROM people WHERE id = ?1), '') != ?2").bind(p.id, v),
    env.DB.prepare('UPDATE people SET email = ? WHERE id = ?').bind(v || null, p.id)]);
  return json({ ok: true, hasEmail: !!v, mailReady: !!(await mailCfg(env)) });
}

/** Kein Mailversand eingerichtet: gleich sagen, statt eine Mail zu versprechen. Hängt nicht von der Eingabe ab, verrät also nichts. */
export async function needMail(env: Env) {
  if (!isDemo(env) && !(await mailCfg(env))) fail(503, 'Der E-Mail-Versand ist hier noch nicht eingerichtet. Bitte wende dich direkt an die Orga.');
}

/* ---------- PIN vergessen ---------- */
/** Antwort ist immer gleich – verrät nicht, ob es den Namen oder eine E-Mail gibt. Begrenzung je IP, je Name, insgesamt. */
export async function requestReset(req: Request, env: Env, con: ConRow, url: URL) {
  const raw = String((await readBody(req)).name ?? '').trim();
  if (!raw) fail(400, 'Bitte deinen Namen eingeben.');
  await needMail(env);
  const ipKey = 'reset-ip:' + clientIp(req);
  await checkLock(env, ipKey, 'Zu viele Anfragen. Bitte später noch einmal versuchen.');
  await attempt(env, ipKey, 5, 3600e3, 'Zu viele Anfragen. Bitte später noch einmal versuchen.');
  const done = json({ ok: true, message: mailMsg(env, 'Falls für diesen Namen eine E-Mail-Adresse hinterlegt ist, kommt gleich ein Link (30 Minuten gültig). Sonst hilft die Orga.') });
  const p = await findPerson(env, con, raw);
  // Kontingent erst verbrauchen, wenn wirklich eine Mail rausgeht – erfundene Namen dürfen es nicht leeren
  if (!p || !p.email || !p.pin_hash || (await mailLeft(env)) <= 0) return done;
  const nameKey = 'reset-name:' + con.id + ':' + p.name_key;
  if (!(await takeTry(env, nameKey, 3, 864e5)).ok) return done;
  if ((await mailBudget(env)) <= 0) return done;
  const token = randomToken();
  await env.DB.prepare('INSERT INTO pin_resets (token_hash, person_id, expires_ms) VALUES (?, ?, ?)').bind(await sha256Hex(token), p.id, Date.now() + RESET_MS).run();
  const link = url.origin + '/c/' + con.slug + '#reset=' + token; // im Fragment: landet nicht in Server-Protokollen
  const job = sendMail(env, { kind: 'zugang', con: con.id }, p.email, 'PIN zurücksetzen · ' + keep(con.name),
    'Hallo ' + keep(p.name) + ',\n\nfür die Spieltisch-Pinnwand „' + keep(con.name) + '“ wurde eine neue PIN angefordert.\n\nMit diesem Link legst du eine neue PIN fest (30 Minuten gültig, nur einmal):\n' + link +
    '\n\nWarst du das nicht? Dann ignoriere die Mail einfach. Deine bisherige PIN bleibt gültig.', await langOf(req, env)).catch(e => console.error('mail', e));
  if (env.CTX) env.CTX.waitUntil(job); else await job;
  return done;
}

/** Link einlösen: neue PIN setzen, alle anderen Anmeldungen beenden, Sperren aufheben, dieses Gerät anmelden. */
export async function confirmReset(req: Request, env: Env, con: ConRow) {
  const b = await readBody(req), token = String(b.token ?? '');
  const lk = 'reset-confirm:' + clientIp(req);
  await checkLock(env, lk);
  const r = token.length >= 20 ? await env.DB.prepare('SELECT r.*, p.con_id FROM pin_resets r JOIN people p ON p.id = r.person_id WHERE r.token_hash = ?').bind(await sha256Hex(token)).first<{ token_hash: string; person_id: string; expires_ms: number; used_ms: number | null; con_id: string }>() : null;
  if (!r || r.con_id !== con.id || r.used_ms || r.expires_ms < Date.now()) { await recordFail(env, lk); fail(400, 'Dieser Link ist abgelaufen oder wurde schon benutzt. Bitte neu anfordern.'); }
  const pin = strongPin(b.pin), salt = randomToken(12), session = randomToken(), now = Date.now();
  const p = await env.DB.prepare('SELECT * FROM people WHERE id = ?').bind(r!.person_id).first<PersonRow>();
  await env.DB.batch([
    dropResets(env, r!.person_id), // dieser Link und alle anderen, die noch offen sind
    env.DB.prepare('UPDATE people SET pin_hash = ?, pin_salt = ? WHERE id = ?').bind(await pinHash(pin, salt), salt, r!.person_id),
    env.DB.prepare('DELETE FROM person_sessions WHERE person_id = ?').bind(r!.person_id),
    env.DB.prepare('INSERT INTO person_sessions (token_hash, person_id, con_id, created_ms, last_ms) VALUES (?, ?, ?, ?, ?)').bind(await sha256Hex(session), r!.person_id, con.id, now, now),
    ...clearPinLocks(env, con.id, p!.name_key),
    logStmt(env, { con: con.id, action: 'pin-per-mail', person: p!.name, actor: p!.name }), bump(env, con.id),
  ]);
  await clearFails(env, lk);
  await reauthLive(env, [con.id]); // andere Geräte sind abgemeldet: offene Live-Verbindungen neu prüfen
  return json({ token: session, person: { ...publicPerson(p!), hasPin: true } });
}

/* ---------- Admin: E-Mail-Versand einrichten ---------- */
/** Stand für die Einrichtungsseite – nie Passwörter oder Schlüssel zurückgeben. */
export async function getMailCfg(env: Env) {
  const c = await mailCfg(env);
  if (!c) return json({ configured: false, perDayDefaults: DEFAULT_PER_DAY });
  return json({ configured: true, perDayDefaults: DEFAULT_PER_DAY, kind: c.kind, perDay: c.perDay, url: c.kind === 'appsscript' ? c.url : '',
    preset: c.preset || '', host: c.host || '', port: c.port || null, security: c.security || '', user: c.user || '', label: c.label || '',
    apiKey: c.kind === 'mailjet' ? c.apiKey || '' : '', region: c.region || '', domain: c.domain || '', from: c.from || '', fromName: c.fromName || '',
    hasSecret: c.kind === 'appsscript' ? !!c.secret : !!c.enc });
}
const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;
/** Eingaben prüfen und zu einer Einstellung machen; ohne neues Passwort/neuen Schlüssel bleibt der gespeicherte (gleicher Weg). */
async function cfgFromInput(env: Env, b: Record<string, unknown>, old: MailCfg | null): Promise<MailCfg> {
  const kind = String(b.kind ?? 'appsscript') as MailKind;
  if (!MAIL_KINDS.includes(kind)) fail(400, 'Bitte einen Versandweg wählen.');
  const t = (v: unknown) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim();
  const perDayIn = b.perDay === undefined || b.perDay === '' || b.perDay === null ? DEFAULT_PER_DAY[kind] : Number(b.perDay);
  if (!Number.isInteger(perDayIn) || perDayIn < 1 || perDayIn > 5000) fail(400, 'Tagesgrenze: bitte eine Zahl von 1 bis 5000.');
  const c: MailCfg = { kind, perDay: perDayIn };
  const same = old && old.kind === kind;
  if (kind === 'appsscript') {
    c.url = t(b.url); c.secret = t(b.secret) || (same ? old!.secret : '');
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(c.url)) fail(400, 'Bitte die Web-App-Adresse des Apps-Scripts eintragen (https://script.google.com/macros/s/…/exec).');
    if ((c.secret || '').length < 16) fail(400, 'Der geheime Schlüssel braucht mindestens 16 Zeichen.');
    return c;
  }
  c.from = t(b.from).toLowerCase(); c.fromName = t(b.fromName).slice(0, 80);
  if (!EMAIL.test(c.from)) fail(400, 'Bitte eine gültige Absenderadresse eingeben.');
  const secretIn = String(b.secret ?? '');
  if (kind === 'smtp') {
    c.preset = t(b.preset).slice(0, 20); c.host = t(b.host).toLowerCase(); c.port = Number(b.port); c.user = t(b.user);
    c.security = b.security === 'starttls' ? 'starttls' : 'tls';
    if (c.preset === 'other' && t(b.label)) c.label = t(b.label).slice(0, 40);
    if (!HOST.test(c.host)) fail(400, 'Bitte den Postausgangsserver eingeben (z. B. mail.gmx.net).');
    if (![465, 587, 2525].includes(c.port)) fail(400, 'Port: 465 (SSL/TLS) oder 587 (STARTTLS). Port 25 sperrt Cloudflare.');
    if (!c.user) fail(400, 'Bitte den Benutzernamen eingeben (meist die E-Mail-Adresse).');
    if (c.host === 'smtp.protonmail.ch' && /@(proton\.me|protonmail\.(com|ch)|pm\.me)$/i.test(c.user)) fail(400, 'Proton verschickt über SMTP nur von Adressen mit eigener Domain, z. B. orga@eure-con.de. Mit einer Adresse von Proton selbst geht es nicht.');
  } else if (kind === 'mailjet') {
    c.apiKey = t(b.apiKey);
    if (!/^[\w-]{16,}$/.test(c.apiKey)) fail(400, 'Bitte den API-Schlüssel (API Key) von Mailjet eingeben.');
  } else if (kind === 'mailgun') {
    c.domain = t(b.domain).toLowerCase(); c.region = b.region === 'us' ? 'us' : 'eu';
    if (!HOST.test(c.domain)) fail(400, 'Bitte die Versand-Domain aus Mailgun eingeben (z. B. mg.eure-con.de).');
  }
  // Gespeichertes Passwort/Schlüssel nur für dasselbe Ziel weiterverwenden – nie an einen anderen Server oder ein anderes Konto schicken
  const sameTarget = same && (kind === 'smtp' ? old!.host === c.host && old!.port === c.port && old!.user === c.user
    : kind === 'mailjet' ? old!.apiKey === c.apiKey : kind === 'mailgun' ? old!.domain === c.domain : true);
  if (secretIn.trim()) c.enc = await sealSecret(env.SETUP_CODE, secretIn.trim());
  else if (sameTarget && old!.enc) c.enc = old!.enc;
  else fail(400, kind === 'smtp' ? 'Bitte das Passwort eingeben.' : kind === 'mailjet' ? 'Bitte den geheimen Schlüssel (Secret Key) eingeben.' : 'Bitte den API-Schlüssel eingeben.');
  return c;
}
export async function saveMailCfg(env: Env, b: Record<string, unknown>) {
  if (b.off === true || (b.kind === undefined && !String(b.url ?? '').trim())) { await env.DB.prepare("DELETE FROM settings WHERE key = 'mail'").run(); return json({ ok: true, configured: false }); }
  const old = await mailCfg(env), c = await cfgFromInput(env, b, old);
  if (c.kind === 'appsscript' && old?.next) c.next = old.next.filter(x => x !== c.secret);
  await putCfg(env, c); await mailWorks(env); // hakt eine gemeldete Störung ab; geht es doch nicht, steht sie gleich wieder da
  // nur eine höhere Grenze hebt eine heute schon erreichte Sperre auf
  if (c.perDay > (old?.perDay ?? DEFAULT_PER_DAY.appsscript)) await env.DB.prepare('UPDATE lockouts SET locked_until = 0 WHERE key = ?').bind(dayKey()).run();
  return json({ ok: true, configured: true, kind: c.kind, perDay: c.perDay });
}
/**
 * Google-Skript: Jeder kopierte Code enthält einen eigenen Schlüssel. Er wird hier vorgemerkt und gilt, sobald das Skript ihn verlangt –
 * sonst sperrt ein neu bereitgestelltes Skript die App aus. Der bisherige bleibt bis dahin gültig und wird nie angezeigt.
 */
export async function rememberKey(env: Env, b: Record<string, unknown>) {
  const secret = String(b.secret ?? '').trim(), c = await mailCfg(env);
  if (!/^[A-Za-z0-9]{16,64}$/.test(secret)) fail(400, 'Der geheime Schlüssel braucht mindestens 16 Zeichen.');
  if (c?.kind !== 'appsscript' || isDemo(env)) return json({ ok: true, noted: false });
  if (secret !== c.secret) await putCfg(env, { ...c, next: [secret, ...(c.next || []).filter(x => x !== secret)].slice(0, 5) });
  return json({ ok: true, noted: true });
}
const putCfg = (env: Env, c: MailCfg) => env.DB.prepare("INSERT INTO settings (key, value) VALUES ('mail', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(c)).run();
/** Mit dem gespeicherten Schlüssel; verlangt das Skript einen vorgemerkten, wird dieser übernommen. */
async function withKey<T>(env: Env, c: MailCfg, fn: (c: MailCfg) => Promise<T>): Promise<T> {
  try { return await fn(c); } catch (e) {
    if (!(e instanceof MailError && e.message === RELAY_KEY_MSG)) throw e;
    for (const secret of c.next || []) {
      const x: MailCfg = { ...c, secret, next: undefined };
      try { const r = await fn(x); await putCfg(env, x); return r; } catch (e2) { if (!(e2 instanceof MailError && e2.message === RELAY_KEY_MSG)) { await putCfg(env, x); throw e2; } }
    }
    throw e;
  }
}
/** Antwortet das Google-Skript, und passt der Schlüssel? Verschickt nichts. Andere Versandwege: nichts zu prüfen. */
export async function checkMail(env: Env, lang: Lang) {
  const c = await mailCfg(env);
  if (!c || c.kind !== 'appsscript' || isDemo(env)) return { checked: false };
  try { const attachments = await withKey(env, c, x => probeRelay(x)); await mailWorks(env); return { checked: true, ok: true, attachments }; }
  catch (e) { return { checked: true, ok: false, error: t(e instanceof MailError ? e.message : RELAY_SILENT_MSG, lang) }; }
}
/** Zeitplan: Ist der Versand als gestört gemeldet, nachsehen, ob er wieder geht – dann verschwindet die Meldung von selbst. */
export async function recheckMail(env: Env) {
  if (await env.DB.prepare('SELECT 1 AS x FROM incidents WHERE place = ? AND done_ms IS NULL').bind(MAIL_PLACE).first()) await checkMail(env, 'de');
}
/** Testmail – mit der gespeicherten Einstellung oder (vor dem Speichern) mit den Eingaben im Formular. */
export async function testMail(env: Env, b: Record<string, unknown>) {
  const to = String(b.to ?? '').trim();
  if (!EMAIL.test(to)) fail(400, 'Bitte eine gültige E-Mail-Adresse für den Test eingeben.');
  const c = b.candidate && typeof b.candidate === 'object' ? await cfgFromInput(env, b.candidate as Record<string, unknown>, await mailCfg(env)) : await mailCfg(env);
  if (!c) fail(503, 'Der E-Mail-Versand ist noch nicht eingerichtet.');
  try { await deliverWith(env, c!, to, 'Test: E-Mail-Versand der Con-Verwaltung', 'Der E-Mail-Versand der Con-Verwaltung funktioniert. 🎲\n\nVersandweg: ' + c!.kind); }
  catch (e) { fail(502, e instanceof MailError ? e.message : 'Der Versand hat nicht geklappt: ' + (e instanceof Error ? e.message : String(e))); }
  if (!b.candidate) await mailWorks(env);
  return json({ ok: true });
}
