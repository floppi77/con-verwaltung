import type { Env } from './env';
import { ApiError, json, readBody } from './http';
import { randomToken, sha256Hex } from './crypto';
import { checkLock, clearFails, clientIp, recordFail } from './lock';
import { type ConRow, type PersonRow, logStmt, personOf } from './con';
import { strongPin, pinHash } from './rules';
import { findPerson, publicPerson } from './people';

/**
 * E-Mail (freiwillig) nur für „PIN vergessen“. Versand über ein kleines Apps-Script im Google-Konto des Veranstalters
 * (Mail-Relay: POST {secret, to, subject, body}). Die Adresse sieht niemand – nur der Versand nutzt sie.
 */
const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
export const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[A-Za-z]{2,}$/;
const RESET_MS = 30 * 60e3;

interface MailCfg { url: string; secret: string }
export async function mailCfg(env: Env): Promise<MailCfg | null> {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'mail'").first<{ value: string }>();
  try { const c = r ? JSON.parse(r.value) : null; return c && c.url && c.secret ? c : null; } catch { return null; }
}
/** Testadressen (…@irgendwas.invalid, RFC 2606) bekommen nie eine echte Mail – z. B. Testdaten (tools/testdaten). */
export const isTestAddress = (to: string) => /\.invalid$/i.test(String(to).trim());
export async function sendMail(env: Env, to: string, subject: string, body: string) {
  if (isTestAddress(to)) { // gilt als verschickt; das Tageskontingent (vorher gezählt) bekommt den Platz zurück
    await env.DB.prepare('UPDATE lockouts SET fails = MAX(0, fails - 1), locked_until = CASE WHEN fails - 1 < ? THEN 0 ELSE locked_until END WHERE key = ?')
      .bind(MAIL_PER_DAY, 'mail-day:' + new Date().toISOString().slice(0, 10)).run();
    return;
  }
  const c = await mailCfg(env);
  if (!c) throw new ApiError(503, 'Der E-Mail-Versand ist noch nicht eingerichtet.');
  const res = await fetch(c.url, { method: 'POST', headers: { 'content-type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ secret: c.secret, to, subject, body }), redirect: 'follow' });
  const txt = await res.text();
  if (!res.ok || !/"ok"\s*:\s*true/.test(txt)) throw new ApiError(502, 'Der E-Mail-Versand hat nicht geklappt.');
}

/** Tagesgrenze für alle Mails der Instanz (Apps-Script-Kontingent ca. 100/Tag). Zählt einen Versand; liefert die verbleibende Anzahl (0 = keine Mail mehr heute). */
/** Wie viele Mails gehen heute noch (ohne etwas zu verbrauchen)? */
export async function mailLeft(env: Env): Promise<number> {
  const key = 'mail-day:' + new Date().toISOString().slice(0, 10);
  const r = await env.DB.prepare('SELECT fails, locked_until FROM lockouts WHERE key = ?').bind(key).first<{ fails: number; locked_until: number }>();
  if (!r) return MAIL_PER_DAY;
  if (r.locked_until > Date.now()) return 0;
  return Math.max(0, MAIL_PER_DAY - r.fails);
}
export const MAIL_PER_DAY = 90;
export async function mailBudget(env: Env): Promise<number> {
  const key = 'mail-day:' + new Date().toISOString().slice(0, 10);
  const r = await env.DB.prepare('SELECT locked_until FROM lockouts WHERE key = ?').bind(key).first<{ locked_until: number }>();
  if (r && r.locked_until > Date.now()) return 0;
  return recordFail(env, key, MAIL_PER_DAY, 864e5);
}

/* ---------- Person: eigene E-Mail ---------- */
export async function setEmail(req: Request, env: Env, con: ConRow) {
  const p = (await personOf(req, env, con))!, v = String((await readBody(req)).email ?? '').trim();
  if (v && (!EMAIL.test(v) || v.length > 254)) fail(400, 'Bitte eine gültige E-Mail-Adresse eingeben (oder leer lassen).');
  await env.DB.prepare('UPDATE people SET email = ? WHERE id = ?').bind(v || null, p.id).run();
  return json({ ok: true, hasEmail: !!v, mailReady: !!(await mailCfg(env)) });
}

/* ---------- PIN vergessen ---------- */
/** Antwort ist immer gleich – verrät nicht, ob es den Namen oder eine E-Mail gibt. Begrenzung je IP, je Name, insgesamt. */
export async function requestReset(req: Request, env: Env, con: ConRow, url: URL) {
  const raw = String((await readBody(req)).name ?? '').trim();
  if (!raw) fail(400, 'Bitte deinen Namen eingeben.');
  const ipKey = 'reset-ip:' + clientIp(req);
  await checkLock(env, ipKey, 'Zu viele Anfragen. Bitte später noch einmal versuchen.');
  await recordFail(env, ipKey, 5, 3600e3);
  const all = await mailBudget(env);
  const done = json({ ok: true, message: 'Falls für diesen Namen eine E-Mail-Adresse hinterlegt ist, kommt gleich ein Link (30 Minuten gültig). Sonst hilft die Orga.' });
  const p = await findPerson(env, con, raw);
  if (!p || !p.email || !p.pin_hash || all <= 0) return done;
  const nameKey = 'reset-name:' + con.id + ':' + p.name_key;
  const lock = await env.DB.prepare('SELECT locked_until FROM lockouts WHERE key = ?').bind(nameKey).first<{ locked_until: number }>();
  if (lock && lock.locked_until > Date.now()) return done;
  await recordFail(env, nameKey, 3, 864e5);
  const token = randomToken();
  await env.DB.prepare('INSERT INTO pin_resets (token_hash, person_id, expires_ms) VALUES (?, ?, ?)').bind(await sha256Hex(token), p.id, Date.now() + RESET_MS).run();
  const link = url.origin + '/c/' + con.slug + '#reset=' + token; // im Fragment: landet nicht in Server-Protokollen
  const job = sendMail(env, p.email, 'PIN zurücksetzen – ' + con.name,
    'Hallo ' + p.name + ',\n\nfür die Spieltisch-Pinnwand „' + con.name + '“ wurde eine neue PIN angefordert.\n\nMit diesem Link legst du eine neue PIN fest (30 Minuten gültig, nur einmal):\n' + link +
    '\n\nWarst du das nicht? Dann einfach ignorieren – deine bisherige PIN bleibt gültig.').catch(e => console.error('mail', e));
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
    env.DB.prepare('UPDATE pin_resets SET used_ms = ? WHERE token_hash = ?').bind(now, r!.token_hash),
    env.DB.prepare('UPDATE people SET pin_hash = ?, pin_salt = ? WHERE id = ?').bind(await pinHash(pin, salt), salt, r!.person_id),
    env.DB.prepare('DELETE FROM person_sessions WHERE person_id = ?').bind(r!.person_id),
    env.DB.prepare('INSERT INTO person_sessions (token_hash, person_id, con_id, created_ms, last_ms) VALUES (?, ?, ?, ?, ?)').bind(await sha256Hex(session), r!.person_id, con.id, now, now),
    env.DB.prepare("DELETE FROM lockouts WHERE key = ? OR key LIKE ?").bind('pinday:' + con.id + ':' + p!.name_key, 'pin:' + con.id + ':' + p!.name_key + ':%'),
    logStmt(env, { con: con.id, action: 'pin-per-mail', person: p!.name, actor: p!.name }),
  ]);
  await clearFails(env, lk);
  return json({ token: session, person: publicPerson(p!) });
}

/* ---------- Admin: Mail-Relay einrichten ---------- */
export async function getMailCfg(env: Env) {
  const c = await mailCfg(env);
  return json({ configured: !!c, url: c ? c.url : '' });
}
export async function saveMailCfg(env: Env, b: Record<string, unknown>) {
  const url = String(b.url ?? '').trim(), secret = String(b.secret ?? '').trim();
  if (!url) { await env.DB.prepare("DELETE FROM settings WHERE key = 'mail'").run(); return json({ ok: true, configured: false }); }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) fail(400, 'Bitte die Web-App-Adresse des Apps-Scripts eintragen (https://script.google.com/macros/s/…/exec).');
  if (secret.length < 16) fail(400, 'Der geheime Schlüssel braucht mindestens 16 Zeichen.');
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('mail', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ url, secret })).run();
  return json({ ok: true, configured: true });
}
export async function testMail(env: Env, b: Record<string, unknown>) {
  const to = String(b.to ?? '').trim();
  if (!EMAIL.test(to)) fail(400, 'Bitte eine gültige E-Mail-Adresse für den Test eingeben.');
  await sendMail(env, to, 'Test: E-Mail-Versand der Con-Verwaltung', 'Der E-Mail-Versand für „PIN vergessen“ funktioniert. 🎲');
  return json({ ok: true });
}
