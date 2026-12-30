import { askFromAccount, reportDone, reportList, reportPreview, reportSend, reportSettings } from './module/anmeldung/selbstauskunft';
import { browserReport, doneIncidents, listIncidents } from './stoerungen';
import { saveUsageKey, usageStatus } from './verbrauch';
import { backupNow, backupParts, backupPreview, backupUpload, deleteBackup, listBackups, restoreBackup, setMonthly } from './sicherung';
import { touchAdmin } from './module/konten/aktiv';
import { currency, changeCurrency } from './currency';
import { isDemo, keepThemeForDemo } from './demo/demo-basis';
import { rechnungPruefen } from './module/rechnung/echtheit';
import { applyStmts, compareTemplates, deleteTemplate, listTemplates, shiftSnapshot, templateSource } from './vorlagen';
import { statistik } from './statistik';
import { captureBeforeDelete, conStats, deleteStats, listStats } from './kennzahlen';
import pkg from '../package.json';
import type { Env } from './env';
import { moduleRoute, withModules } from './modules';
import { MODULE_INFO, choiceFromInput, moduleChoice, modulesOf } from './modulkatalog';
import { ApiError, bearer, json, readBody } from './http';
import { defaultLang, dictionary, isLang, langOf, timeFormatOf } from './i18n/i18n';
import { setTurbo, turboStatus } from './turbo';
import { IMPRESSUM_MAX, impressumOf, impressumOff } from './impressum';
import { land, landChosen, postalAddress, rules, saveLand, savePostalAddress } from './land';
import { contactAddress, EMAIL_RE, saveContactAddress, sendContact } from './kontakt';
import { paymentCsv, paymentDelete, paymentGroups } from './zahlungen';
import { profitAndLoss } from './guv';
import { consWithoutTax, loadForm, newConDefaults, saveForm } from './rechtsform';
import { datevFile, euer, journal, saveDatev } from './euer';
import { confirmNotice, noticeState } from './finanz-hinweis';
import { financeCancel, financeExport, financeInvoicePdf, financeInvoices, financeOverview, financeHold, financeRetention } from './finanzamt';
import { expenseFile, deleteExpenseArchive } from './module/ausgaben/records';
import EN from './i18n/en.json';
/** Prüfsumme des Wörterbuchs: neue Adresse, sobald sich eine Übersetzung ändert (Datei ist sonst ein Jahr im Browser gespeichert). */
const EN_HASH = (() => { const s = JSON.stringify(EN); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); })();
import { PBKDF2_ITERATIONS, hashPassword, randomToken, safeEqual, sha256Hex, verifyPassword } from './crypto';
import { conInput, password, text } from './validate';
import { attempt, checkLock, clearFails, clearPrefixStmt, clientIp, giveBack, recordFail } from './lock';
import { handleConApi } from './conapi';
import { archiveAtMs, archiveDeleteMonths, asArchived, deleteAtMs, deleteConStmts, dueForArchive, endMsOf, reauthAllLive, reauthLive, bump, settingsOf, type ConRow } from './con';
import { inviteOnly, stateOf } from './module/anmeldung/signup';
import { loadRegSettingsOf } from './module/anmeldung/registration';
import { pushKey } from './module/pinnwand/push';
import { checkMail, rememberKey, getMailCfg, mailBudget, mailCfg, saveMailCfg, sendMail, testMail } from './mail';
import { base32Encode, groupSecret, newSecret, otpauthUri, verifyCode } from './totp';
import { qrSvg } from './qr';
import { barColor, themeCss, themeOf, validTheme } from './theme';
import { accountDelete, accountInfo, accountLogout, accountPassword, accountUsername, accountTfaDisable, accountTfaEnable, accountTfaStart, adminAccountDelete, adminAccountMode, adminAccountPurge, adminAccountReset, adminAccounts } from './module/konten/accounts';
import { adminFreshLink } from './module/konten/frischer-link';

export const VERSION: string = pkg.version;
/** Bugs und Wünsche gehen an den Entwickler der Con-Verwaltung. */
export const FEEDBACK_TO = 'jp@jpfa.eu';
const SESSION_MS = 30 * 864e5;           // Admin bleibt 30 Tage angemeldet

type Handler = (req: Request, env: Env, url: URL) => Promise<Response>;

const lockKey = (req: Request, target: string) => target + ':' + clientIp(req);
/**
 * Passwort- und Code-Versuche je Admin: 5 je Anschluss (15 Minuten) und 30 über alle Anschlüsse (dann 1 Stunde gesperrt, gegen verteiltes Raten).
 * Die Zähler gelten je Benutzername – der Login eines anderen Admins leert sie nicht. Notfall: Einrichtungscode (Haupt-Admin) bzw. neuer Einladungslink.
 */
const ADMIN_ALL = 30, ADMIN_ALL_MS = 3600e3;
const adminKeys = (req: Request, user: string) => ({ ip: 'admin:' + user.slice(0, 60) + ':' + clientIp(req), all: 'adminall:' + user.slice(0, 60) });
async function adminTry(req: Request, env: Env, user: string) {
  const k = adminKeys(req, user), msg = 'Für diesen Benutzernamen gab es zu viele Fehlversuche. Bitte in einer Stunde noch einmal versuchen.';
  await checkLock(env, k.all, msg);
  await attempt(env, k.ip);
  await attempt(env, k.all, ADMIN_ALL, ADMIN_ALL_MS, msg);
}
async function adminOk(req: Request, env: Env, user: string) { const k = adminKeys(req, user); await clearFails(env, k.ip); await clearFails(env, k.all); }
/** Alle Sperren dieses Admins aufheben (Zugang neu gesetzt). */
const adminUnlock = (env: Env, user: string) => env.DB.batch([clearPrefixStmt(env, 'admin:' + user + ':'), env.DB.prepare('DELETE FROM lockouts WHERE key = ?').bind('adminall:' + user)]);

/* ---------- Sitzungen ---------- */
async function newSession(env: Env, kind: string, adminId: number | null = null) {
  const token = randomToken(), now = Date.now();
  const stmt = env.DB.prepare('INSERT INTO sessions (token_hash, kind, con_id, expires_ms, created_ms, admin_id) VALUES (?, ?, NULL, ?, ?, ?)')
    .bind(await sha256Hex(token), kind, now + SESSION_MS, now, adminId);
  return { token, expiresMs: now + SESSION_MS, stmt };
}
interface AdminRow {
  id: number; username: string; owner: number; pw_hash: string; pw_salt: string; iterations: number;
  totp_secret: string; totp_pending: string; totp_last: number; totp_recovery: string;
  invite_hash: string; invite_expires: number; created_ms: number; created_by: number | null; last_login_ms: number; last_active_ms: number;
  /** Besucher-Admin der Demo (nur im Demo-Modus, siehe src/demo/) – nie mit Passwort anmeldbar */
  demo?: number;
}
/** Angemeldeter Admin (Sitzung gehört zu einem noch vorhandenen Admin mit Passwort) – sonst null. */
async function currentAdmin(req: Request, env: Env): Promise<(AdminRow & { tokenHash: string }) | null> {
  const t = bearer(req);
  if (!t) return null;
  const th = await sha256Hex(t);
  const a = await env.DB.prepare(
    `SELECT a.* FROM sessions s JOIN admins a ON a.id = COALESCE(s.admin_id, 1)
     WHERE s.token_hash = ? AND s.kind = 'admin' AND s.expires_ms > ? AND a.pw_hash != ''`).bind(th, Date.now()).first<AdminRow>();
  if (a) await touchAdmin(env, a.id);
  return a ? { ...a, tokenHash: th } : null;
}
export const isAdmin = async (req: Request, env: Env) => !!(await currentAdmin(req, env));
async function requireAdmin(req: Request, env: Env) {
  const a = await currentAdmin(req, env);
  if (!a) throw new ApiError(401, 'Bitte als Admin anmelden.');
  return a;
}
const OWNER_BACKUP = 'Sicherungen herunterladen, hochladen und zurückspielen darf nur der Haupt-Admin.';
async function requireOwner(req: Request, env: Env, msg = 'Weitere Admins verwaltet nur der Haupt-Admin.') {
  const a = await requireAdmin(req, env);
  if (!a.owner) throw new ApiError(403, msg);
  return a;
}
/** Benutzername: 3–32 Zeichen, Buchstaben, Ziffern, Punkt, Bindestrich, Unterstrich (Groß/klein egal). */
function username(v: unknown): string {
  const u = String(v ?? '').trim().toLowerCase();
  if (!/^[a-z0-9äöüß._-]{3,32}$/.test(u)) throw new ApiError(400, 'Der Benutzername braucht 3 bis 32 Zeichen: Buchstaben, Ziffern, Punkt, Bindestrich oder Unterstrich, ohne Leerzeichen.');
  return u;
}
const isUniqueUser = (e: unknown) => /UNIQUE constraint failed: admins\.username/i.test(String((e as Error)?.message || e));
const INVITE_MS = 7 * 864e5;
/** Wiederherstellungscode: 20 Zeichen Base32 in Fünfergruppen (100 Bit); gespeichert wird nur der Prüfwert. */
const recoveryNorm = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^A-Z2-7]/g, '');
const isRecovery = (v: unknown) => recoveryNorm(v).length === 20;
function newRecovery() { const c = base32Encode(crypto.getRandomValues(new Uint8Array(13))).slice(0, 20); return c.replace(/(.{5})(?=.)/g, '$1-'); }
const ownerRow = (env: Env) => env.DB.prepare('SELECT * FROM admins WHERE owner = 1').first<AdminRow>();
const pwOk = (a: AdminRow, pw: unknown) => !!a.pw_hash && verifyPassword(String(pw ?? ''), { hash: a.pw_hash, salt: a.pw_salt, iterations: a.iterations });
const setupCodeOk = (env: Env) => !!env.SETUP_CODE && env.SETUP_CODE.length >= 12;
/** Code aus der Authenticator-App prüfen und als benutzt merken (bedingtes UPDATE: derselbe Code gilt nie zweimal). */
async function useCode(env: Env, a: AdminRow, code: unknown): Promise<boolean> {
  const step = await verifyCode(a.totp_secret, code, Date.now(), a.totp_last);
  if (step === null) return false;
  const r = await env.DB.prepare('UPDATE admins SET totp_last = ? WHERE id = ? AND totp_last < ?').bind(step, a.id, step).run();
  return r.meta.changes > 0;
}
const TFA_OFF = "totp_secret = '', totp_pending = '', totp_last = 0, totp_recovery = ''";
const CODE_WRONG = 'Der Code aus der Authenticator-App stimmt nicht oder wurde schon benutzt. Bitte den nächsten Code eingeben.';
const setupDone = async (env: Env) => !!(await env.DB.prepare('SELECT 1 AS ok FROM admins WHERE owner = 1').first());
/** Andere Anmeldungen dieses Admins beenden (diese bleibt). */
const endOtherSessions = (env: Env, a: { id: number; tokenHash: string }) =>
  env.DB.prepare("DELETE FROM sessions WHERE kind = 'admin' AND COALESCE(admin_id, 1) = ? AND token_hash != ?").bind(a.id, a.tokenHash);
const adminInfo = (a: AdminRow) => ({ id: a.id, username: a.username, owner: !!a.owner, ...(a.demo ? { demo: true } : {}) });
/** Offene, noch gültige Einladung zum Link-Token. */
async function inviteRow(env: Env, token: unknown): Promise<AdminRow | null> {
  const t = String(token ?? '').trim();
  if (t.length < 20 || t.length > 100) return null;
  return env.DB.prepare("SELECT * FROM admins WHERE invite_hash = ? AND invite_hash != '' AND invite_expires > ?").bind(await sha256Hex(t), Date.now()).first<AdminRow>();
}
async function instanceName(env: Env): Promise<string> {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'instance_name'").first<{ value: string }>();
  return r ? JSON.parse(r.value) : '';
}

/** Farbschema der Startseite: fest eingestellt oder automatisch das der aktuellen Con (die nächste oder laufende aktive). */
async function startTheme(env: Env): Promise<{ theme: string; auto: boolean }> {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'theme'").first<{ value: string }>();
  const fixed = r ? validTheme(JSON.parse(r.value)) : null;
  if (fixed) return { theme: fixed, auto: false };
  const today = new Date().toISOString().slice(0, 10);
  const c = await env.DB.prepare("SELECT settings FROM cons WHERE status = 'active' ORDER BY (last_day < ?) , first_day LIMIT 1").bind(today).first<{ settings: string }>();
  let t = '';
  try { t = c ? JSON.parse(c.settings || '{}').theme : ''; } catch { /* Standard */ }
  return { theme: themeOf(t), auto: true };
}

/* ---------- Cons ---------- */
const publicCon = (c: ConRow) => ({
  slug: c.slug, name: c.name, subtitle: c.subtitle, firstDay: c.first_day, lastDay: c.last_day,
  startTime: c.start_time, endTime: c.end_time, timeZone: c.time_zone, status: c.status,
  board: modulesOf(c).pinnwand, // Pinnwand aus: Startseite verlinkt die Anmeldung
});
function insertCon(env: Env, c: ReturnType<typeof conInput>, status: string, id = crypto.randomUUID()) {
  return env.DB.prepare(
    `INSERT INTO cons (id, slug, name, subtitle, first_day, last_day, start_time, end_time, status, created_ms, settings, time_zone)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, c.slug, c.name, c.subtitle, c.firstDay, c.lastDay, c.startTime, c.endTime, status, Date.now(), JSON.stringify({ place: c.place }), c.timeZone);
}
/** Rechtsform des Veranstalters und was die Vorschläge dazu wissen müssen. */
const formView = async (env: Env) => { const [form, off, cons] = await Promise.all([loadForm(env), impressumOff(env), consWithoutTax(env)]); return { form, stand: { impressumOff: off, cons } }; };
/** Vorgabe für neue Cons: die Zeitzone der zuletzt angelegten. */
const lastZone = async (env: Env) => (await env.DB.prepare('SELECT time_zone FROM cons ORDER BY created_ms DESC LIMIT 1').first<string>('time_zone')) || 'Europe/Berlin';
const isUniqueError = (e: unknown) => /UNIQUE constraint failed: cons\.slug/i.test(String((e as Error)?.message || e));

/* ---------- Endpunkte ---------- */
const routes: Record<string, Handler> = {
  // Echtheit einer Rechnung prüfen (öffentlich, nur mit Nummer und Kontrollcode)
  'GET /api/rechnung-pruefen': (req, env) => rechnungPruefen(req, env),
  'GET /api/status': async (_req, env) => {
    const done = await setupDone(env);
    return json({ version: VERSION, currency: currency(), land: land(), lang: await defaultLang(env), timeFormat: await timeFormatOf(env), impressum: !!(await impressumOf(env)).trim(), setupDone: done, setupPossible: !done && setupCodeOk(env), resetPossible: done && setupCodeOk(env), instanceName: await instanceName(env), ...(isDemo(env) ? { demo: true } : {}), ...(await startTheme(env)) });
  },
  /** Sprache für diese Seite: persönliche Wahl (Cookie) oder Voreinstellung der Instanz; bei Englisch das Wörterbuch dazu (vor dem ersten Zeichnen). */
  'GET /api/sprache.js': async (req, env) => {
    const lang = await langOf(req, env), def = await defaultLang(env), time = await timeFormatOf(env);
    return new Response('window.CV_CURRENCY=' + JSON.stringify(currency()) + ';window.CV_LAND=' + JSON.stringify(land()) + ';window.CV_PAGE=' + JSON.stringify(rules().page) + ';window.CV_LANG=' + JSON.stringify(lang) + ';window.CV_DEFAULT_LANG=' + JSON.stringify(def) + ';window.CV_TIME=' + JSON.stringify(time) + ';window.CV_VERSION=' + JSON.stringify(VERSION) + ';' +
      (lang === 'en' ? 'document.write(\'<script src="/api/i18n-en.js?v=' + EN_HASH + (land() === 'US' ? '-us' : '') + '"><\\/script>\');' : ''),
      { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' } });
  },
  /** Englisches Wörterbuch, mit Land USA in amerikanischer Schreibweise (je Version und Fassung zwischengespeichert). */
  'GET /api/i18n-en.js': async () => new Response('window.CV_EN=' + JSON.stringify(dictionary()) + ';',
    { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=31536000, immutable' } }),
  /** Admin: Sprache für alle (Voreinstellung; jede Person kann für sich umschalten). */
  'POST /api/admin/currency': async (req, env) => {
    await requireAdmin(req, env);
    return json({ currency: await changeCurrency(env, (await readBody(req)).currency) });
  },
  /** Admin: Land des Veranstalters (Vorlagen, Hinweise, Rechnungen, Zahlungswege) und Postanschrift für Einladungs-Mails. */
  'GET /api/admin/land': async (req, env) => {
    await requireAdmin(req, env);
    return json({ land: land(), chosen: landChosen(), address: await postalAddress(env), ...await formView(env) });
  },
  /** Admin: Rechtsform und Steuerstatus speichern, angehakte Vorschläge übernehmen (src/rechtsform.ts). */
  'POST /api/admin/land/rechtsform': async (req, env) => {
    await requireAdmin(req, env);
    await saveForm(env, await readBody(req));
    return json({ land: land(), ...await formView(env) });
  },
  'POST /api/admin/land': async (req, env) => {
    await requireAdmin(req, env);
    const b = await readBody(req);
    const address = b.address === undefined ? await postalAddress(env) : await savePostalAddress(env, b.address);
    const code = b.land === undefined ? land() : await saveLand(env, b.land);
    return json({ land: code, chosen: b.land === undefined ? landChosen() : true, address });
  },
  'GET /api/admin/leistung': async (req, env) => {
    await requireAdmin(req, env);
    return json(await turboStatus(env));
  },
  'POST /api/admin/leistung': async (req, env) => {
    await requireAdmin(req, env);
    return json(await setTurbo(env, (await readBody(req)).hours));
  },
  'POST /api/admin/sprache': async (req, env) => {
    await requireAdmin(req, env);
    const lang = (await readBody(req)).lang;
    if (!isLang(lang)) throw new ApiError(400, 'Unbekannte Sprache.');
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('lang', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(lang)).run();
    return json({ lang });
  },
  /** Admin: Zeitformat für alle – 24 Stunden (Standard) oder 12 Stunden mit AM/PM. Eingabefelder bleiben bei 24 Stunden. */
  'POST /api/admin/zeitformat': async (req, env) => {
    await requireAdmin(req, env);
    const f = (await readBody(req)).timeFormat;
    if (f !== '24h' && f !== '12h') throw new ApiError(400, 'Unbekanntes Zeitformat.');
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('timeFormat', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(f)).run();
    return json({ timeFormat: f });
  },
  /** Farbschema als CSS (Startseite; gleiche Farben wie bei den Cons). */
  'GET /api/theme.css': async (_req, _env, url) => new Response(themeCss(themeOf(url.searchParams.get('t'))), { headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-cache' } }),
  /** Admin: eigenes GitHub-Projekt dieser Instanz (für Links zu „Update holen“), z. B. „anna/con-verwaltung“. */
  'GET /api/admin/github': async (req, env) => {
    await requireAdmin(req, env);
    const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'github_repo'").first<{ value: string }>();
    const d = await env.DB.prepare("SELECT value FROM settings WHERE key = 'update_dismissed'").first<{ value: string }>();
    // dismissed: Version, für die der Update-Hinweis ausgeblendet ist (erscheint wieder bei einer neueren)
    return json({ repo: r ? JSON.parse(r.value) : '', dismissed: d ? JSON.parse(d.value) : '' });
  },
  /** Update-Hinweis für diese Version ausblenden (gilt für alle Admins); leer = wieder zeigen. */
  'POST /api/admin/update-ausblenden': async (req, env) => {
    await requireAdmin(req, env);
    const v = String((await readBody(req)).version ?? '').trim();
    if (v && !/^\d+\.\d+\.\d+$/.test(v)) throw new ApiError(400, 'Ungültige Version.');
    if (!v) await env.DB.prepare("DELETE FROM settings WHERE key = 'update_dismissed'").run();
    else await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('update_dismissed', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(v)).run();
    return json({ ok: true, dismissed: v });
  },
  'POST /api/admin/github': async (req, env) => {
    await requireAdmin(req, env);
    const raw = String((await readBody(req)).repo ?? '').trim();
    if (!raw) { await env.DB.prepare("DELETE FROM settings WHERE key = 'github_repo'").run(); return json({ repo: '' }); }
    if (raw === '-') { // „Brauche ich nicht“: keine Update-Hinweise ohne neue Version
      await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('github_repo', '\"-\"') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
      return json({ repo: '-' });
    }
    // Adresse oder „name/projekt“ annehmen: nur die ersten beiden Teile nach github.com zählen
    const parts = raw.replace(/^https?:\/\/(www\.)?github\.com\//i, '').split(/[?#]/)[0].split('/').filter(Boolean);
    const m = parts.length >= 2 ? (parts[0] + '/' + parts[1].replace(/\.git$/i, '')).match(/^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/) : null;
    if (!m) throw new ApiError(400, 'Bitte die Adresse deines GitHub-Projekts eintragen, z. B. https://github.com/dein-name/con-verwaltung.');
    const repo = m[1] + '/' + m[2];
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('github_repo', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(repo)).run();
    return json({ repo });
  },
  /** Admin: Namen der Seite ändern (Kopfzeile der Startseite, Browser-Titel, Zwei-Faktor-App, Bug-Meldungen). */
  /** Admin: Impressum der Instanz lesen (Text) und speichern (leer = keins). */
  'GET /api/admin/impressum': async (req, env) => {
    await requireAdmin(req, env);
    return json({ text: await impressumOf(env, true), off: await impressumOff(env), form: await loadForm(env), contact: await contactAddress(env), mail: !!(await mailCfg(env)) });
  },
  'POST /api/admin/impressum': async (req, env) => {
    await requireAdmin(req, env);
    const b = await readBody(req), v = b.text;
    // ohne „text“ bleibt der Text, wie er ist (z. B. nur Empfangsadresse speichern)
    const s = v === undefined ? await impressumOf(env, true) : typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : '';
    if (s.length > IMPRESSUM_MAX) throw new ApiError(400, 'Das Impressum ist zu lang (höchstens ' + IMPRESSUM_MAX + ' Zeichen).');
    if (v !== undefined) await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('impressum', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(s)).run();
    // rein private Veranstaltungen: Impressum abschalten (der Text bleibt gespeichert)
    if (b.off !== undefined) await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('impressum_off', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(b.off === true)).run();
    // Empfangsadresse fürs Kontaktformular unter dem Impressum (fehlt = unverändert)
    if (b.contact !== undefined) await saveContactAddress(env, b.contact);
    return json({ text: s, off: await impressumOff(env), contact: await contactAddress(env), mail: !!(await mailCfg(env)) });
  },
  'POST /api/kontakt': (req, env) => sendContact(req, env),
  'POST /api/admin/name': async (req, env) => {
    await requireAdmin(req, env);
    const name = text((await readBody(req)).instanceName, 60, 'einen Namen für eure Seite');
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('instance_name', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(name)).run();
    return json({ instanceName: name });
  },
  /** Admin: Farbschema der Startseite festlegen (null = automatisch wie die aktuelle Con). */
  'POST /api/admin/theme': async (req, env) => {
    const me = await requireAdmin(req, env);
    const t = (await readBody(req)).theme, auto = t === null || t === '', v = auto ? null : validTheme(t);
    if (!auto && !v) throw new ApiError(400, 'Bitte ein Farbschema aus der Liste oder eigene Farben wie #1e6b3c wählen.');
    if (isDemo(env)) await keepThemeForDemo(env, !!me.demo);
    if (auto) await env.DB.prepare("DELETE FROM settings WHERE key = 'theme'").run();
    else {
      await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('theme', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(v)).run();
    }
    return json(await startTheme(env));
  },

  /** Einrichtung: einmalig, nur mit Einrichtungscode. Legt Admin-Passwort, Namen der Instanz und die erste Con an. */
  'POST /api/setup': async (req, env) => {
    if (!env.SETUP_CODE || env.SETUP_CODE.length < 12)
      throw new ApiError(503, 'Die Einrichtung ist gesperrt: Der Einrichtungscode (SETUP_CODE) fehlt oder ist kürzer als 12 Zeichen. Bitte im Cloudflare-Dashboard als Secret hinterlegen.');
    if (await setupDone(env)) throw new ApiError(409, 'Diese Instanz ist schon eingerichtet. Bitte als Admin anmelden.');
    const lk = lockKey(req, 'setup');
    const b = await readBody(req);
    await attempt(env, lk);
    if (!(await safeEqual(String(b.setupCode ?? ''), env.SETUP_CODE))) throw new ApiError(403, 'Der Einrichtungscode stimmt nicht.');
    await clearFails(env, lk);
    // Schritt 1 des Assistenten prüft nur den Code (gleiche Sperre und Fehlversuchszählung wie die eigentliche Einrichtung)
    if (b.checkOnly === true) return json({ ok: true });
    const user = String(b.username ?? '').trim() ? username(b.username) : 'admin';
    const pw = password(b.password);
    const name = text(b.instanceName, 60, 'einen Namen für eure Seite');
    // Die erste Con ist freiwillig: der Assistent legt sie danach (oder später) über „Neue Con“ an
    const con = b.con && typeof b.con === 'object' ? conInput(b.con as Record<string, unknown>, 'Europe/Berlin') : null;
    const h = await hashPassword(pw), s = await newSession(env, 'admin', 1), now = Date.now();
    try {
      await env.DB.batch([ // eine Transaktion: alles oder nichts
        env.DB.prepare('INSERT INTO admins (id, username, owner, pw_hash, pw_salt, iterations, created_ms) VALUES (1, ?, 1, ?, ?, ?, ?)').bind(user, h.hash, h.salt, h.iterations, now),
        env.DB.prepare("INSERT INTO settings (key, value) VALUES ('instance_name', ?)").bind(JSON.stringify(name)),
        ...(con ? [insertCon(env, con, 'active')] : []),
        s.stmt,
      ]);
    } catch (e) {
      if (/UNIQUE constraint failed: admins\.(id|owner)|PRIMARY KEY/i.test(String((e as Error)?.message))) throw new ApiError(409, 'Diese Instanz wurde gerade schon eingerichtet.');
      throw e;
    }
    await clearFails(env, lk);
    return json({ token: s.token, expiresMs: s.expiresMs, username: user });
  },

  /** Anmeldung: Benutzername und Passwort, bei eingeschalteter Zwei-Faktor-Anmeldung zusätzlich der Code (ohne Code: {need2fa}, keine Sitzung).
   *  Ohne Benutzernamen geht es nur, solange es genau einen Admin gibt (so wie vor den weiteren Admins). */
  'POST /api/admin/login': async (req, env) => {
    const b = await readBody(req);
    if (!(await setupDone(env))) throw new ApiError(409, 'Diese Instanz ist noch nicht eingerichtet.');
    const user = String(b.username ?? '').trim().toLowerCase();
    if (!String(b.password ?? '')) throw new ApiError(400, 'Bitte das Passwort eingeben.'); // leer abgeschickt: kein Fehlversuch, sonst sperrt mehrfaches Tippen auf „Anmelden“
    let a: AdminRow | null;
    if (user) a = await env.DB.prepare("SELECT * FROM admins WHERE username = ? AND pw_hash != '' AND demo = 0").bind(user).first<AdminRow>();
    else {
      const { results } = await env.DB.prepare("SELECT * FROM admins WHERE pw_hash != '' AND demo = 0 LIMIT 2").all<AdminRow>(); // Demo-Besucher zählt nicht
      if (results.length !== 1) throw new ApiError(400, 'Bitte deinen Benutzernamen eingeben.');
      a = results[0];
    }
    const name = a?.username || user;
    await adminTry(req, env, name); // vor dem Prüfen zählen: gleichzeitige Versuche dürfen die Sperre nicht umgehen
    if (!a || !(await pwOk(a, b.password))) {
      if (!a) await hashPassword(String(b.password ?? '')); // gleich lange Antwortzeit wie bei falschem Passwort
      throw new ApiError(403, user ? 'Benutzername oder Passwort stimmt nicht.' : 'Das Passwort stimmt nicht.');
    }
    let recovered = false;
    if (a.totp_secret) {
      if (!String(b.code ?? '').trim()) { const k = adminKeys(req, name); await giveBack(env, k.ip); await giveBack(env, k.all, ADMIN_ALL); return json({ need2fa: true }); }
      if (isRecovery(b.code)) {
        // Wiederherstellungscode: einmalig – meldet an und schaltet die Zwei-Faktor-Anmeldung ab (danach neu einrichten)
        if (!a.totp_recovery || !(await safeEqual(await sha256Hex(recoveryNorm(b.code)), a.totp_recovery))) throw new ApiError(403, 'Der Wiederherstellungscode stimmt nicht.');
        await env.DB.prepare(`UPDATE admins SET ${TFA_OFF} WHERE id = ?`).bind(a.id).run();
        recovered = true;
      } else if (!(await useCode(env, a, b.code))) throw new ApiError(403, CODE_WRONG);
    }
    await adminOk(req, env, name);
    const s = await newSession(env, 'admin', a.id), now = Date.now();
    const extra: D1PreparedStatement[] = [env.DB.prepare('UPDATE admins SET last_login_ms = ?1, last_active_ms = ?1 WHERE id = ?2').bind(now, a.id)];
    if (a.iterations !== PBKDF2_ITERATIONS) { // ältere Hashes auf die aktuelle Rundenzahl umstellen
      const h = await hashPassword(String(b.password));
      extra.push(env.DB.prepare('UPDATE admins SET pw_hash = ?, pw_salt = ?, iterations = ? WHERE id = ?').bind(h.hash, h.salt, h.iterations, a.id));
    }
    await env.DB.batch([s.stmt, env.DB.prepare('DELETE FROM sessions WHERE expires_ms < ?').bind(now), ...extra]);
    return json({ token: s.token, expiresMs: s.expiresMs, username: a.username, ...(recovered ? { recovered: true } : {}) });
  },

  /** Eigenes Passwort ändern: altes Passwort nötig; eigene andere Anmeldungen enden, diese bleibt. */
  'POST /api/admin/password': async (req, env) => {
    const a = await requireAdmin(req, env);
    const b = await readBody(req);
    await adminTry(req, env, a.username);
    if (!(await pwOk(a, b.current))) throw new ApiError(403, 'Das bisherige Passwort stimmt nicht.');
    await adminOk(req, env, a.username);
    const pw = password(b.password);
    if (pw === String(b.current)) throw new ApiError(400, 'Das neue Passwort ist dasselbe wie das alte.');
    const h = await hashPassword(pw);
    await env.DB.batch([
      env.DB.prepare('UPDATE admins SET pw_hash = ?, pw_salt = ?, iterations = ? WHERE id = ?').bind(h.hash, h.salt, h.iterations, a.id),
      endOtherSessions(env, a),
    ]);
    await reauthAllLive(env); // andere Geräte sind abgemeldet: offene Live-Verbindungen neu prüfen
    return json({ ok: true });
  },
  /** Eigenen Benutzernamen ändern. */
  'POST /api/admin/username': async (req, env) => {
    const a = await requireAdmin(req, env);
    const u = username((await readBody(req)).username);
    try { await env.DB.prepare('UPDATE admins SET username = ? WHERE id = ?').bind(u, a.id).run(); }
    catch (e) { if (isUniqueUser(e)) throw new ApiError(409, 'Den Benutzernamen „' + u + '“ gibt es schon.'); throw e; }
    return json({ ok: true, username: u });
  },

  /** Passwort vergessen: mit dem Einrichtungscode (Secret im Cloudflare-Konto) ein neues Passwort für den Haupt-Admin setzen.
   *  Schaltet dessen Zwei-Faktor-Anmeldung ab und beendet alle Admin-Anmeldungen (Notfall: auch die der anderen Admins); dieses Gerät ist danach angemeldet. */
  'POST /api/admin/reset': async (req, env) => {
    if (!setupCodeOk(env)) throw new ApiError(503, 'Zurücksetzen geht nur mit Einrichtungscode (SETUP_CODE). Bitte im Cloudflare-Dashboard beim Worker unter Einstellungen › Variablen und Secrets ein Secret „SETUP_CODE“ mit mindestens 12 Zeichen anlegen.');
    const o = await ownerRow(env);
    if (!o) throw new ApiError(409, 'Diese Instanz ist noch nicht eingerichtet.');
    const lk = lockKey(req, 'setup');
    const b = await readBody(req);
    await attempt(env, lk);
    if (!(await safeEqual(String(b.setupCode ?? ''), env.SETUP_CODE!))) throw new ApiError(403, 'Der Einrichtungscode stimmt nicht.');
    await clearFails(env, lk);
    const pw = password(b.password), h = await hashPassword(pw), s = await newSession(env, 'admin', o.id);
    await env.DB.batch([
      env.DB.prepare(`UPDATE admins SET pw_hash = ?, pw_salt = ?, iterations = ?, ${TFA_OFF} WHERE id = ?`).bind(h.hash, h.salt, h.iterations, o.id),
      env.DB.prepare("DELETE FROM sessions WHERE kind = 'admin'"),
      s.stmt,
    ]);
    await clearFails(env, lk); await adminUnlock(env, o.username);
    await reauthAllLive(env); // alle Admins sind abgemeldet: offene Live-Verbindungen neu prüfen
    return json({ token: s.token, expiresMs: s.expiresMs, username: o.username });
  },

  /* ---------- Zwei-Faktor-Anmeldung (Authenticator-App), je Admin ---------- */
  'GET /api/admin/2fa': async (req, env) => {
    const a = await requireAdmin(req, env);
    return json({ enabled: !!a.totp_secret, recovery: !!a.totp_recovery, resetPossible: setupCodeOk(env), owner: !!a.owner, username: a.username });
  },
  /** Einrichtung beginnen: neuer Schlüssel (noch nicht aktiv) mit QR-Code. */
  'POST /api/admin/2fa/start': async (req, env) => {
    const a = await requireAdmin(req, env);
    if (a.totp_secret) throw new ApiError(409, 'Die Zwei-Faktor-Anmeldung ist schon eingeschaltet.');
    const secret = newSecret(), uri = otpauthUri(secret, (await instanceName(env)) || 'Con-Verwaltung', a.username);
    await env.DB.prepare('UPDATE admins SET totp_pending = ? WHERE id = ?').bind(secret, a.id).run();
    return json({ secret: groupSecret(secret), uri, svg: qrSvg(uri, 'QR-Code für die Authenticator-App') });
  },
  /** Einschalten: erster Code aus der App bestätigt den Schlüssel. Eigene andere Anmeldungen enden. */
  'POST /api/admin/2fa/enable': async (req, env) => {
    const a = await requireAdmin(req, env);
    const b = await readBody(req);
    if (!a.totp_pending) throw new ApiError(409, 'Bitte die Einrichtung neu beginnen.');
    await adminTry(req, env, a.username);
    const step = await verifyCode(a.totp_pending, b.code, Date.now(), 0);
    if (step === null) { throw new ApiError(403, 'Der Code stimmt nicht. Bitte prüfen, ob die Uhr des Handys stimmt, und den aktuellen Code eingeben.'); }
    const recoveryCode = newRecovery();
    await env.DB.batch([
      env.DB.prepare("UPDATE admins SET totp_secret = totp_pending, totp_pending = '', totp_last = ?, totp_recovery = ? WHERE id = ?").bind(step, await sha256Hex(recoveryNorm(recoveryCode)), a.id),
      endOtherSessions(env, a),
    ]);
    await adminOk(req, env, a.username);
    return json({ ok: true, enabled: true, recoveryCode });
  },
  /** Neuer Wiederherstellungscode (der alte gilt dann nicht mehr): aktueller Code aus der App nötig. */
  'POST /api/admin/2fa/recovery': async (req, env) => {
    const a = await requireAdmin(req, env);
    if (!a.totp_secret) throw new ApiError(409, 'Die Zwei-Faktor-Anmeldung ist nicht eingeschaltet.');
    const code = (await readBody(req)).code;
    await adminTry(req, env, a.username);
    if (!(await useCode(env, a, code))) throw new ApiError(403, CODE_WRONG);
    const recoveryCode = newRecovery();
    await env.DB.prepare('UPDATE admins SET totp_recovery = ? WHERE id = ?').bind(await sha256Hex(recoveryNorm(recoveryCode)), a.id).run();
    await adminOk(req, env, a.username);
    return json({ ok: true, recoveryCode });
  },
  /** Ausschalten: Passwort und aktueller Code nötig. */
  'POST /api/admin/2fa/disable': async (req, env) => {
    const a = await requireAdmin(req, env);
    const b = await readBody(req);
    if (!a.totp_secret) return json({ ok: true, enabled: false });
    await adminTry(req, env, a.username);
    if (!(await pwOk(a, b.password))) throw new ApiError(403, 'Das Passwort stimmt nicht.');
    if (!(await useCode(env, a, b.code))) throw new ApiError(403, CODE_WRONG);
    await env.DB.prepare(`UPDATE admins SET ${TFA_OFF} WHERE id = ?`).bind(a.id).run();
    await adminOk(req, env, a.username);
    return json({ ok: true, enabled: false });
  },

  /* ---------- Weitere Admins (verwaltet der Haupt-Admin) ---------- */
  'GET /api/admin/admins': async (req, env) => {
    const me = await requireAdmin(req, env);
    const { results } = await env.DB.prepare('SELECT * FROM admins WHERE demo = 0 ORDER BY owner DESC, username').all<AdminRow>();
    const now = Date.now();
    if (isDemo(env) && me.demo) return json({ me: adminInfo(me), admins: [] }); // Demo-Besucher sehen keine echten Namen
    return json({ me: adminInfo(me), admins: results.map(a => ({
      ...adminInfo(a), tfa: !!a.totp_secret, pending: !a.pw_hash, inviteValid: !!a.invite_hash && a.invite_expires > now,
      inviteExpires: a.invite_expires || null, createdMs: a.created_ms, lastActiveMs: Math.max(a.last_active_ms || 0, a.last_login_ms || 0) || null, // angemeldet geblieben zählt auch
    })) });
  },
  /** Admin einladen: legt den Benutzernamen an und liefert einen Einladungslink (7 Tage, einmal gültig). */
  'POST /api/admin/admins/add': async (req, env) => {
    const me = await requireOwner(req, env);
    const u = username((await readBody(req)).username);
    const token = randomToken(), now = Date.now();
    try {
      await env.DB.prepare('INSERT INTO admins (username, owner, invite_hash, invite_expires, created_ms, created_by) VALUES (?, 0, ?, ?, ?, ?)')
        .bind(u, await sha256Hex(token), now + INVITE_MS, now, me.id).run();
    } catch (e) { if (isUniqueUser(e)) throw new ApiError(409, 'Den Benutzernamen „' + u + '“ gibt es schon.'); throw e; }
    return json({ ok: true, username: u, token, expiresMs: now + INVITE_MS });
  },
  /** Neuer Einladungslink für einen Admin (z. B. Passwort vergessen, Handy weg): Passwort und Zwei-Faktor werden gelöscht, Anmeldungen enden. */
  'POST /api/admin/admins/relink': async (req, env) => {
    const me = await requireOwner(req, env);
    const id = Number((await readBody(req)).id);
    const a = await env.DB.prepare('SELECT * FROM admins WHERE id = ?').bind(id).first<AdminRow>();
    if (!a) throw new ApiError(404, 'Diesen Admin gibt es nicht mehr.');
    if (a.id === me.id || a.owner) throw new ApiError(400, 'Den eigenen Zugang änderst du unter Einstellungen › „Dein Admin-Zugang“.');
    const token = randomToken(), now = Date.now();
    await env.DB.batch([
      env.DB.prepare(`UPDATE admins SET pw_hash = '', pw_salt = '', iterations = 0, ${TFA_OFF}, invite_hash = ?, invite_expires = ? WHERE id = ?`).bind(await sha256Hex(token), now + INVITE_MS, id),
      env.DB.prepare("DELETE FROM sessions WHERE kind = 'admin' AND admin_id = ?").bind(id),
    ]);
    await adminUnlock(env, a.username);
    await reauthAllLive(env); // offene Live-Verbindungen dieses Admins enden mit
    return json({ ok: true, username: a.username, token, expiresMs: now + INVITE_MS });
  },
  /** Admin entfernen: Zugang und alle Anmeldungen enden sofort. */
  'POST /api/admin/admins/delete': async (req, env) => {
    const me = await requireOwner(req, env);
    const id = Number((await readBody(req)).id);
    if (id === me.id) throw new ApiError(400, 'Dich selbst kannst du nicht entfernen.');
    const r = await env.DB.batch([
      env.DB.prepare('DELETE FROM admins WHERE id = ? AND owner = 0').bind(id),
      env.DB.prepare("DELETE FROM sessions WHERE kind = 'admin' AND admin_id = ?").bind(id),
    ]);
    if (!r[0].meta.changes) throw new ApiError(404, 'Diesen Admin gibt es nicht mehr.');
    await reauthAllLive(env); // offene Live-Verbindungen dieses Admins enden mit
    return json({ ok: true });
  },
  /** Einladung prüfen (Seite „Admin-Zugang einrichten“): Benutzername zum Link. */
  'POST /api/admin/invite/check': async (req, env) => {
    const lk = lockKey(req, 'invite');
    await checkLock(env, lk);
    const a = await inviteRow(env, (await readBody(req)).token);
    if (!a) { await recordFail(env, lk, 10); throw new ApiError(404, 'Dieser Einladungslink gilt nicht (mehr). Bitte den Haupt-Admin um einen neuen Link.'); }
    return json({ username: a.username, expiresMs: a.invite_expires, instanceName: await instanceName(env) });
  },
  /** Einladung annehmen: eigenes Passwort festlegen; danach angemeldet. Der Link gilt dann nicht mehr. */
  'POST /api/admin/invite/accept': async (req, env) => {
    const lk = lockKey(req, 'invite');
    await checkLock(env, lk);
    const b = await readBody(req);
    const a = await inviteRow(env, b.token);
    if (!a) { await recordFail(env, lk, 10); throw new ApiError(404, 'Dieser Einladungslink gilt nicht (mehr). Bitte den Haupt-Admin um einen neuen Link.'); }
    const pw = password(b.password), h = await hashPassword(pw), s = await newSession(env, 'admin', a.id), now = Date.now();
    const r = await env.DB.batch([
      env.DB.prepare("UPDATE admins SET pw_hash = ?, pw_salt = ?, iterations = ?, invite_hash = '', invite_expires = 0, last_login_ms = ? WHERE id = ? AND invite_hash = ?")
        .bind(h.hash, h.salt, h.iterations, now, a.id, a.invite_hash),
      s.stmt,
    ]);
    if (!r[0].meta.changes) { // gleichzeitig schon benutzt: Sitzung wieder weg
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(s.token)).run();
      throw new ApiError(409, 'Dieser Einladungslink wurde gerade schon benutzt.');
    }
    await clearFails(env, lk);
    return json({ token: s.token, expiresMs: s.expiresMs, username: a.username });
  },

  'POST /api/admin/logout': async (req, env) => {
    const t = bearer(req);
    if (t) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(t)).run();
    return json({ ok: true });
  },

  /** Admin: Bug melden oder Feature-Wunsch an den Entwickler (über den eingerichteten Mailversand). */
  'POST /api/admin/feedback': async (req, env) => {
    const a = await requireAdmin(req, env);
    const b = await readBody(req), kind = b.kind === 'feature' ? 'Feature' : 'Bug';
    const text = String(b.text ?? '').replace(/\r\n/g, '\n').trim(), device = String(b.device ?? '').trim().slice(0, 300), sender = String(b.sender ?? '').replace(/\s+/g, ' ').trim().slice(0, 120), email = String(b.email ?? '').trim();
    if (text.length < 10) throw new ApiError(400, 'Bitte etwas genauer beschreiben (mindestens 10 Zeichen).');
    if (text.length > 5000) throw new ApiError(400, 'Bitte kürzer fassen (höchstens 5000 Zeichen).');
    if (sender.length < 2) throw new ApiError(400, 'Bitte angeben, von wem die Meldung kommt (Absender / Con).');
    if (email && (email.length > 200 || !EMAIL_RE.test(email))) throw new ApiError(400, 'Bitte eine gültige E-Mail-Adresse eingeben (oder leer lassen).');
    if (!(await mailCfg(env))) throw new ApiError(409, 'Kein Mailversand eingerichtet.', { noMail: true });
    const lk = 'feedback:' + new Date().toISOString().slice(0, 10);
    await checkLock(env, lk, 'Heute wurden schon viele Meldungen geschickt. Bitte mach morgen weiter.');
    await attempt(env, lk, 20, 864e5, 'Heute wurden schon viele Meldungen geschickt. Bitte mach morgen weiter.');
    if ((await mailBudget(env)) <= 0) throw new ApiError(429, 'Das Tageskontingent für Mails ist aufgebraucht. Bitte morgen noch einmal.');
    const origin = new URL(req.url).origin;
    await sendMail(env, { kind: 'sonstige' }, FEEDBACK_TO, 'Con-Verwaltung: ' + kind + ' – ' + sender, text + '\n\n—\nAbsender / Con: ' + sender + '\nE-Mail für Antworten: ' + (email || 'nicht angegeben') + '\nGerät / Browser: ' + (device || 'nicht angegeben') +
      '\nTechnisch: ' + (req.headers.get('user-agent') || '').slice(0, 300) + '\nInstanz: ' + ((await instanceName(env)) || '') + ' (' + origin + ') · Version ' + VERSION + ' · Admin: ' + a.username, 'de', email || undefined); // Antwort-an: „Antworten“ im Postfach geht direkt an die meldende Person
    return json({ ok: true });
  },
  /* ---------- Teilnehmer-Konto (Kopfzeile x-account) ---------- */
  'GET /api/konto': async (req, env) => accountInfo(req, env),
  'POST /api/konto/passwort': async (req, env) => accountPassword(req, env),
  'POST /api/konto/benutzername': async (req, env) => accountUsername(req, env),
  'POST /api/konto/abmelden': async (req, env) => accountLogout(req, env),
  'POST /api/konto/auskunft': async (req, env) => askFromAccount(req, env),
  'POST /api/konto/loeschen': async (req, env) => accountDelete(req, env),
  'POST /api/konto/2fa/start': async (req, env) => accountTfaStart(req, env),
  'POST /api/konto/2fa/enable': async (req, env) => accountTfaEnable(req, env),
  'POST /api/konto/2fa/disable': async (req, env) => accountTfaDisable(req, env),
  /* Admin: Teilnehmer-Konten */
  /* ---------- Zahlungsunterlagen gelöschter Anmeldungen ---------- */
  'GET /api/admin/zahlungen': async (req, env) => { await requireAdmin(req, env); return paymentGroups(env); },
  'POST /api/admin/zahlungen/csv': async (req, env) => { await requireAdmin(req, env); return paymentCsv(env, (await readBody(req)).conId); },
  'POST /api/admin/zahlungen/loeschen': async (req, env) => { await requireAdmin(req, env); return paymentDelete(env, await readBody(req)); },
  /* ---------- Daten für die Steuer (auch von gelöschten Cons) ---------- */
  /* ---------- Gewinn- und Verlustrechnung über alle Cons ---------- */
  // Störungen: Meldung aus dem Browser (ohne Anmeldung), Liste und „Erledigt“ für Admins
  'POST /api/stoerung': async (req, env) => browserReport(req, env),
  'GET /api/admin/stoerungen': async (req, env) => { await requireAdmin(req, env); return listIncidents(env); },
  'POST /api/admin/stoerungen': async (req, env) => { await requireAdmin(req, env); return doneIncidents(env, String((await readBody(req)).id || '')); },
  // Von Teilnehmenden angeforderte Datenauskünfte: Einstellung, offene Anfragen, ansehen, verschicken
  'GET /api/admin/auskunft': async (req, env) => { await requireAdmin(req, env); return reportList(env); },
  'POST /api/admin/auskunft': async (req, env) => { await requireAdmin(req, env); return reportSettings(req, env); },
  'POST /api/admin/auskunft/vorschau': async (req, env) => { await requireAdmin(req, env); return reportPreview(req, env); },
  'POST /api/admin/auskunft/senden': async (req, env) => { await requireAdmin(req, env); return reportSend(req, env); },
  'POST /api/admin/auskunft/erledigt': async (req, env) => { await requireAdmin(req, env); return reportDone(req, env); },
  // Sicherung (nur Admins; Dateien und Zurückspielen nur der Haupt-Admin): Liste, jetzt sichern, herunterladen, hochladen, zurückspielen
  /** Verbrauch bei Cloudflare bzw. des eigenen Servers: ansehen dürfen alle Admins, Schlüssel oder eigene Grenzen ändern nur der Haupt-Admin. */
  'GET /api/admin/verbrauch': async (req, env) => usageStatus(env, !!(await requireAdmin(req, env)).owner, await langOf(req, env)),
  'POST /api/admin/verbrauch': async (req, env) => { await requireOwner(req, env, env.SELF_HOSTED ? 'Die Grenzen für die Verbrauchsanzeige ändert nur der Haupt-Admin.' : 'Den Schlüssel von Cloudflare hinterlegt nur der Haupt-Admin.'); return saveUsageKey(env, await readBody(req), await langOf(req, env)); },
  'GET /api/admin/sicherung': async (req, env) => listBackups(env, !!(await requireAdmin(req, env)).owner),
  'POST /api/admin/sicherung': async (req, env) => backupNow(env, !!(await requireAdmin(req, env)).owner),
  'GET /api/admin/sicherung/vergleich': async (req, env, url) => { await requireAdmin(req, env); return backupPreview(env, url.searchParams.get('id') || ''); },
  'GET /api/admin/sicherung/datei': async (req, env, url) => { await requireOwner(req, env, OWNER_BACKUP); return backupParts(env, url.searchParams.get('id') || '', Number(url.searchParams.get('nach')) || 0); },
  'POST /api/admin/sicherung/hochladen': async (req, env) => { await requireOwner(req, env, OWNER_BACKUP); return backupUpload(req, env); },
  'POST /api/admin/sicherung/monatlich': async (req, env) => { await requireOwner(req, env, 'Wie lange Sicherungen bleiben, legt nur der Haupt-Admin fest.'); return setMonthly(env, (await readBody(req)).on === true); },
  'POST /api/admin/sicherung/loeschen': async (req, env) => { await requireOwner(req, env, OWNER_BACKUP); return deleteBackup(env, String((await readBody(req)).id || '')); },
  'POST /api/admin/sicherung/zurueck': async (req, env) => {
    await requireOwner(req, env, OWNER_BACKUP);
    const b = await readBody(req);
    if (!/^(ZURÜCK|RESTORE)$/.test(String(b.confirm ?? '').trim().toUpperCase())) throw new ApiError(400, 'Zur Bestätigung bitte ZURÜCK eintippen.');
    const before = await restoreBackup(env, String(b.id || ''));
    for (const c of (await env.DB.prepare('SELECT id FROM cons').all<{ id: string }>()).results) { await bump(env, c.id).run(); await reauthLive(env, [c.id]); } // offene Seiten laden neu
    return json({ ok: true, before });
  },

  'GET /api/admin/finanzhinweis': async (req, env) => { await requireAdmin(req, env); return json({ notice: await noticeState(env) }); },
  'POST /api/admin/finanzhinweis': async (req, env) => { await requireAdmin(req, env); return confirmNotice(req, env, await readBody(req)); },
  'GET /api/admin/guv': async (req, env, url) => { await requireAdmin(req, env); return profitAndLoss(env, url); },
  'GET /api/admin/euer': async (req, env, url) => { await requireAdmin(req, env); return euer(env, url); },
  'GET /api/admin/euer/buchungsliste': async (req, env, url) => { await requireAdmin(req, env); return journal(env, url, await langOf(req, env)); },
  'GET /api/admin/euer/datev': async (req, env, url) => { await requireAdmin(req, env); return datevFile(env, url, await langOf(req, env)); },
  'POST /api/admin/euer/datev': async (req, env) => { await requireAdmin(req, env); return saveDatev(env, await readBody(req)); },
  'GET /api/admin/finanzamt': async (req, env) => { await requireAdmin(req, env); return financeOverview(env); },
  'POST /api/admin/finanzamt/beleg': async (req, env) => {
    await requireAdmin(req, env);
    const b = await readBody(req);
    return json(await expenseFile(env, String(b.conId), String(b.id)));
  },
  'POST /api/admin/finanzamt/ausgaben-loeschen': async (req, env) => {
    await requireAdmin(req, env);
    return deleteExpenseArchive(env, await readBody(req));
  },
  'POST /api/admin/finanzamt': async (req, env) => { await requireAdmin(req, env); return financeExport(env, (await readBody(req)).conId); },
  'POST /api/admin/finanzamt/sperre': async (req,env) => { await requireAdmin(req,env); return financeHold(env,await readBody(req)); },
  'POST /api/admin/finanzamt/aufbewahrung': async (req, env) => { await requireAdmin(req, env); { const b = await readBody(req); return financeRetention(env, b.years, b.check === true); } },
  'POST /api/admin/finanzamt/rechnungen': async (req, env) => { await requireAdmin(req, env); return financeInvoices(env, (await readBody(req)).conId); },
  'POST /api/admin/finanzamt/stornieren': async (req, env) => { await requireAdmin(req, env); return financeCancel(env, (await readBody(req)).id); },
  'POST /api/admin/finanzamt/rechnung': async (req, env) => { await requireAdmin(req, env); return financeInvoicePdf(env, (await readBody(req)).id, new URL(req.url).origin); },
  'GET /api/admin/konten': async (req, env) => { await requireAdmin(req, env); return adminAccounts(env); },
  'POST /api/admin/konten/loeschfrist': async (req, env) => { await requireAdmin(req, env); return adminAccountPurge(env, (await readBody(req)).years); },
  'POST /api/admin/konten/frischer-link': async (req, env) => { await requireAdmin(req, env); return adminFreshLink(env, (await readBody(req)).on); },
  'POST /api/admin/konten/modus': async (req, env) => { await requireAdmin(req, env); return adminAccountMode(env, (await readBody(req)).mode); },
  'POST /api/admin/konten/zuruecksetzen': async (req, env) => { await requireAdmin(req, env); return adminAccountReset(env, (await readBody(req)).id, new URL(req.url).origin); },
  'POST /api/admin/konten/loeschen': async (req, env) => { await requireAdmin(req, env); return adminAccountDelete(env, (await readBody(req)).id); },
  'GET /api/push/key': async (req, env) => pushKey(req, env),
  'GET /api/admin/mail': async (req, env) => { await requireAdmin(req, env); return getMailCfg(env); },
  'POST /api/admin/mail': async (req, env) => { await requireAdmin(req, env); return saveMailCfg(env, await readBody(req)); },
  'POST /api/admin/mail/schluessel': async (req, env) => { await requireAdmin(req, env); return rememberKey(env, await readBody(req)); },
  'POST /api/admin/mail/pruefen': async (req, env) => { await requireAdmin(req, env); return json(await checkMail(env, await langOf(req, env))); },
  'POST /api/admin/mail/test': async (req, env) => { await requireAdmin(req, env); return testMail(env, await readBody(req)); },

  'GET /api/admin/me': async (req, env) => { const a = await currentAdmin(req, env); return json(a ? { admin: true, ...adminInfo(a),
    currencyLocked: !!(await env.DB.prepare("SELECT 1 FROM settings WHERE key='currency_locked'").first()) } : { admin: false }); },

  /** Öffentlich: laufende und archivierte Cons; Admin sieht auch Entwürfe. */
  'GET /api/cons': async (req, env) => {
    const admin = await isAdmin(req, env);
    // Entwürfe und archivierte Cons sieht nur der Admin
    const rows = await env.DB.prepare(
      `SELECT * FROM cons ${admin ? '' : "WHERE status = 'active'"} ORDER BY first_day DESC, name`).all<ConRow>();
    // eine Woche nach dem Ende gilt eine Con als archiviert, auch wenn der Wartungslauf sie noch nicht umgestellt hat
    const results = rows.results.map(c => asArchived(env, c)).filter(c => admin || c.status === 'active');
    const months = admin ? await archiveDeleteMonths(env) : 0;
    // „Anmelden“ auf der Startseite nur, wenn die Anmeldung gerade offen ist und keine Einladung braucht
    const upcoming = results.filter(c => c.status === 'active' && modulesOf(c).anmeldung && endMsOf(c) > Date.now()), regs = await loadRegSettingsOf(env, upcoming);
    const signup = new Map(upcoming.map(c => { const s = regs.get(c.id)!, st = stateOf(s, c); return [c.id, st === 'open' && inviteOnly(s, c) ? 'invite' : st] as const; }));
    // Rechnungen, die Gäste über ihren Link laden: Vor dem Archivieren sagen, dass das dann nicht mehr geht
    const billed = new Set(admin ? (await env.DB.prepare("SELECT DISTINCT con_id FROM invoices WHERE kind = 'invoice' AND cancelled_by IS NULL").all<{ con_id: string }>()).results.map(x => x.con_id) : []);
    return json({ cons: results.map(c => ({ ...publicCon(c), signup: signup.get(c.id) || null, ...(admin ? { invoices: billed.has(c.id), signups: modulesOf(c).anmeldung, logoUrl: settingsOf(c).logoUrl, color: barColor(settingsOf(c).theme), place: settingsOf(c).place, archiveAtMs: archiveAtMs(c), deleteAtMs: deleteAtMs(c, months) } : {}) })),
      ...(admin ? { archiveDeleteMonths: months } : {}) });
  },

  /** Admin: archivierte Cons nach … Monaten automatisch löschen (0 = nie). */
  'POST /api/admin/archiv-loeschen': async (req, env) => {
    await requireAdmin(req, env);
    const n = Number((await readBody(req)).months ?? 0);
    if (!Number.isInteger(n) || n < 0 || n > 60) throw new ApiError(400, 'Bitte 0 (nie) oder eine Zahl von Monaten wählen.');
    if (n) await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('archive_delete_months', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(String(n)).run();
    else await env.DB.prepare("DELETE FROM settings WHERE key = 'archive_delete_months'").run();
    return json({ ok: true, months: n });
  },

  /** Neue Con; mit copyFrom (Kürzel einer bestehenden Con oder 'tpl:<id>' für eine gesicherte Vorlage) kommen die Einstellungen mit,
   *  Termine um den Abstand der ersten Tage verschoben. dryRun: nur die Vorschau der verschobenen Termine, nichts anlegen. */
  'POST /api/cons': async (req, env) => {
    await requireAdmin(req, env);
    const b = await readBody(req);
    const c = conInput(b, await lastZone(env));
    const status = b.status === 'active' ? 'active' : 'draft';
    const shifted = b.copyFrom ? shiftSnapshot(await templateSource(env, String(b.copyFrom)), c.firstDay, c.lastDay, c.timeZone) : null;
    // Module aus dem Assistenten (fehlt = wie Vorlage bzw. alles an)
    const mods = b.modules && typeof b.modules === 'object' ? choiceFromInput(b.modules as Record<string, unknown>) : null;
    if (mods && !mods.ok) throw new ApiError(400, 'Mindestens „Pinnwand“ oder „Anmeldung“ muss an sein.');
    if (b.dryRun) {
      if (await env.DB.prepare('SELECT 1 AS x FROM cons WHERE slug = ?').bind(c.slug).first()) throw new ApiError(409, 'Das Kürzel „' + c.slug + '“ ist schon vergeben.');
      // Katalog und Modulwahl (der Vorlage bzw. alles an) für den Schritt „Was nutzt eure Con?“
      const choice = moduleChoice({ settings: JSON.stringify(shifted ? shifted.snap.settings : {}) });
      return json({ preview: shifted ? { changes: shifted.changes, dropped: shifted.dropped, offsetDays: shifted.offsetDays } : null, catalog: MODULE_INFO, choice });
    }
    const id = crypto.randomUUID(), stmts: D1PreparedStatement[] = [insertCon(env, c, status, id)];
    if (shifted) {
      // Ältere Clients senden keinen Ort. Nur dann den der Vorlage unverändert übernehmen.
      if (c.place !== undefined) shifted.snap.settings.place = c.place;
      stmts.push(...applyStmts(env, shifted.snap, id, c.slug));
    }
    // zuletzt: die Vorlage bringt eigene Module mit – die Wahl im Assistenten gewinnt
    if (mods) stmts.push(Object.keys(mods.off).length
      ? env.DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.modules', json(?)) WHERE id = ?").bind(JSON.stringify(mods.off), id)
      : env.DB.prepare("UPDATE cons SET settings = json_remove(COALESCE(NULLIF(settings, ''), '{}'), '$.modules') WHERE id = ?").bind(id));
    // Raumpläne (Bilder) nur beim Kopieren einer früheren Con – gespeicherte Vorlagen enthalten sie nicht (zu groß); Zuordnung über den Raumnamen
    if (shifted && !String(b.copyFrom).startsWith('tpl:')) stmts.push(env.DB.prepare(`INSERT INTO room_plans (con_id, room_id, image, type, w, h, rev, sketch)
      SELECT ?1, rn.id, p.image, p.type, p.w, p.h, p.rev, p.sketch FROM room_plans p JOIN cons co ON co.id = p.con_id AND co.slug = ?2
      JOIN rooms ro ON ro.id = p.room_id JOIN rooms rn ON rn.con_id = ?1 AND rn.name_key = ro.name_key`).bind(id, String(b.copyFrom)));
    stmts.push(...await newConDefaults(env, id)); // Vorgaben aus „Rechtsform und Steuern“, nur wo die Vorlage nichts mitbringt
    try { await env.DB.batch(stmts); }
    catch (e) { if (isUniqueError(e)) throw new ApiError(409, 'Das Kürzel „' + c.slug + '“ ist schon vergeben.'); throw e; }
    return json({ ok: true, con: { ...c, status } }, 201);
  },

  /** Gesicherte Con-Vorlagen: Einstellungs-Schnappschuss ohne Personen (bleibt, auch wenn die Con gelöscht wird). Sichern: POST c/<kürzel>/orga/vorlage. */
  'GET /api/admin/vorlagen': async (req, env) => { await requireAdmin(req, env); return listTemplates(env); },
  /** Gesicherte Kennzahlen aller Cons (auch gelöschter); einzeln löschen. */
  'GET /api/admin/statistik': async (req, env, url) => { await requireAdmin(req, env); return json(await statistik(env, url.searchParams.get('cons'))); },
  'GET /api/admin/kennzahlen': async (req, env) => { await requireAdmin(req, env); return listStats(env); },
  'POST /api/admin/kennzahlen/loeschen': async (req, env) => { await requireAdmin(req, env); return deleteStats(req, env); },
  'POST /api/admin/vorlagen/loeschen': async (req, env) => { await requireAdmin(req, env); return deleteTemplate(req, env); },
  'POST /api/admin/vorlagen/vergleich': async (req, env) => { await requireAdmin(req, env); return compareTemplates(req, env); },

  /** Status: Entwurf (nur Admin/Orga sehen sie), aktiv, archiviert (nur noch ansehen). */
  'POST /api/cons/status': async (req, env) => {
    await requireAdmin(req, env);
    const b = await readBody(req), status = String(b.status);
    if (!['draft', 'active', 'archived'].includes(status)) throw new ApiError(400, 'Ungültiger Status.');
    const c = await env.DB.prepare('SELECT * FROM cons WHERE slug = ?').bind(String(b.slug ?? '')).first<ConRow>();
    if (!c) throw new ApiError(404, 'Diese Con gibt es nicht.');
    // Wieder aktiv nach dem automatischen Archivieren: bewusst sichtbar lassen (sonst gleich wieder archiviert)
    const keep = status === 'active' && dueForArchive({ ...c, status: 'active', settings: JSON.stringify({ ...JSON.parse(c.settings || '{}'), keepActive: false }) } as ConRow);
    // archived_ms: seit wann im Archiv (für das automatische Löschen); beim Verlassen des Archivs wieder leer
    await env.DB.prepare(`UPDATE cons SET status = ?, archived_ms = CASE WHEN ? = 'archived' THEN COALESCE(archived_ms, ?) ELSE NULL END, rev = rev + 1, settings = ${keep ? "json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.keepActive', json('true'))" : "json_remove(COALESCE(NULLIF(settings, ''), '{}'), '$.keepActive')"} WHERE id = ?`)
      .bind(status, status, Date.now(), c.id).run();
    return json({ ok: true, status });
  },

  /** Con endgültig löschen – mit allen Tischen, Personen, Nachrichten. Zur Bestätigung muss das Kürzel mitkommen. */
  'POST /api/cons/delete': async (req, env) => {
    await requireAdmin(req, env);
    const b = await readBody(req), slug = String(b.slug ?? '');
    if (String(b.confirm ?? '').trim().toLowerCase() !== slug) throw new ApiError(400, 'Zur Bestätigung bitte das Kürzel „' + slug + '“ eintippen.');
    const c = await env.DB.prepare('SELECT id FROM cons WHERE slug = ?').bind(slug).first<{ id: string }>();
    if (!c) throw new ApiError(404, 'Diese Con gibt es nicht.');
    await captureBeforeDelete(env, c.id); // Kennzahlen bleiben (nach dem Ende)
    await env.DB.batch(deleteConStmts(env, c.id));
    return json({ ok: true });
  },
};

/** Alle Adressen der Instanz (für den Test der Demo-Sperrliste). */
export const apiRouteKeys = () => Object.keys(routes);

export async function handleApi(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const c = url.pathname.match(/^\/api\/c\/([a-z0-9-]{3,40})\/(.+)$/);
  if (c) return handleConApi(req, env, url, c[1], c[2]);
  const key = req.method + ' ' + url.pathname, h = routes[key] || moduleRoute(key);
  if (!h) throw new ApiError(404, 'Unbekannte Adresse.');
  return withModules(req, env, { kind: 'api', path: url.pathname }, () => h(req, env, url));
}
