/*
 * Kontaktformular unter dem Impressum (/impressum): Nachrichten gehen per Mail an die Empfangsadresse aus
 * ⚙️ Einstellungen › Impressum – über den eingerichteten Mailversand. Gespeichert wird nichts.
 * Ohne Empfangsadresse oder Mailversand gibt es kein Formular; dann gehören E-Mail und ein zweiter schneller
 * Kontaktweg (z. B. Telefon) direkt ins Impressum (darauf weisen Einstellung und Vorabprüfung hin).
 * Schutz vor Missbrauch: verstecktes Feld gegen Bots, je Adresse höchstens 3 Nachrichten pro Stunde, je Tag höchstens 30,
 * und das Tageskontingent für Mails bleibt für Bestätigungen frei.
 */
import type { Env } from './env';
import { ApiError, json, readBody } from './http';
import { checkLock, clientIp, recordFail } from './lock';
import { isTestAddress, mailCfg, mailBudget, mailLeft, mailPerDay, mailReserve, sendMail } from './mail';
import { impressumOff } from './impressum';
import { isDemo } from './demo/demo-basis';
import { defaultLang, keep } from './i18n/i18n';

const fail = (status: number, msg: string): never => { throw new ApiError(status, msg); };
export const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[A-Za-z]{2,}$/;
export const KONTAKT_MAX = 3000;
const DEMO_CONTACT = 'kontakt@example.org';

/** Gespeicherte Empfangsadresse ('' = keine). */
export async function contactAddress(env: Env): Promise<string> {
  if (isDemo(env)) return DEMO_CONTACT;
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'impressum_contact'").first<{ value: string }>().catch(() => null);
  const v = r ? JSON.parse(r.value) : '';
  return typeof v === 'string' && EMAIL_RE.test(v) ? v : '';
}
/** Gibt es das Formular? (Impressum an, Empfangsadresse eingetragen, Mailversand eingerichtet) */
export async function contactFormOn(env: Env): Promise<boolean> {
  if (await impressumOff(env)) return false;
  return !!(await contactAddress(env)) && !!(await mailCfg(env));
}
export async function saveContactAddress(env: Env, raw: unknown) {
  const v = String(raw ?? '').trim();
  if (v && (v.length > 200 || !EMAIL_RE.test(v))) fail(400, 'Bitte eine gültige E-Mail-Adresse für das Kontaktformular eintragen (oder das Feld leer lassen).');
  if (v) await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('impressum_contact', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(v)).run();
  else await env.DB.prepare("DELETE FROM settings WHERE key = 'impressum_contact'").run();
}

/** POST /api/kontakt { name, email, message, website (verstecktes Feld) } */
export async function sendContact(req: Request, env: Env) {
  const b = await readBody(req);
  if (!(await contactFormOn(env))) fail(503, 'Das Kontaktformular ist gerade nicht verfügbar. Bitte die Kontaktangaben im Impressum nutzen.');
  // Bots füllen auch das versteckte Feld aus: so tun, als wäre alles gut, aber nichts verschicken
  if (String(b.website ?? '').trim()) return json({ ok: true });
  const name = String(b.name ?? '').replace(/\s+/g, ' ').trim(), email = String(b.email ?? '').trim();
  const message = String(b.message ?? '').replace(/\r\n?/g, '\n').trim();
  if (!name || name.length > 80) fail(400, 'Bitte deinen Namen angeben (höchstens 80 Zeichen).');
  if (!EMAIL_RE.test(email) || email.length > 200) fail(400, 'Bitte eine gültige E-Mail-Adresse angeben – sonst können wir nicht antworten.');
  if (message.length < 5) fail(400, 'Bitte eine Nachricht schreiben.');
  if (message.length > KONTAKT_MAX) fail(400, 'Die Nachricht ist zu lang (höchstens ' + KONTAKT_MAX + ' Zeichen).');
  if (isDemo(env)) return json({ ok: true, demo: true }); // Demo: nichts verschicken, nichts speichern
  const ipKey = 'kontakt:' + clientIp(req), dayKey = 'kontakt-tag:' + new Date().toISOString().slice(0, 10);
  const busy = 'Gerade kommen zu viele Nachrichten an. Bitte später noch einmal versuchen oder die Kontaktangaben im Impressum nutzen.';
  await checkLock(env, ipKey, busy); await checkLock(env, dayKey, busy);
  // Bestätigungen und PIN-Links haben Vorrang: das Formular nutzt nur, was über der Reserve liegt
  if ((await mailLeft(env)) <= mailReserve(await mailPerDay(env))) fail(429, busy);
  await recordFail(env, ipKey, 3, 60 * 60e3); await recordFail(env, dayKey, 30, 864e5);
  const to = await contactAddress(env);
  if (!isTestAddress(to) && (await mailBudget(env)) <= 0) fail(429, busy);
  const origin = new URL(req.url).origin;
  await sendMail(env, to, 'Kontaktformular: ' + keep(name),
    'Über das Kontaktformular unter dem Impressum (' + keep(origin + '/impressum') + ') kam diese Nachricht:\n\n' +
    'Name: ' + keep(name) + '\nE-Mail: ' + keep(email) + '\n\n' + keep(message) + '\n\n' +
    '— \nAntworten geht direkt an die Absenderin bzw. den Absender (Antwort-an). Die Con-Verwaltung speichert die Nachricht nicht.',
    await defaultLang(env), email);
  return json({ ok: true });
}
