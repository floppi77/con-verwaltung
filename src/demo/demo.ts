import type { Env } from '../env';
import { TPL, snapshotOf } from '../vorlagen';
import type { Module, Scope } from '../module';
import { ApiError, bearer, json } from '../http';
import { randomToken, sha256Hex } from '../crypto';
import { DEMO_DATA_VERSION, DEMO_ORGA_KEY, DEMO_PLAYER, DEMO_SLUG, demoSeed } from './daten';
import { nameKey } from '../rules';
import { DEMO_BLOCKED_MSG, isDemo, DEMO_USER, restoreThemeAfterDemo } from './demo-basis';
export { DEMO_BLOCKED_MSG };
import { captureStats } from '../kennzahlen';
import { demoInvoices } from './demo-rechnungen';
import type { ConRow } from '../con';

/**
 * Demo-Modus (Modul). Nur aktiv, wenn auf der Instanz das Cloudflare-Secret DEMO_MODE gesetzt ist – sonst tut dieses Modul nichts
 * und seine Adressen antworten mit 404. Anleitung: docs/Demo.md.
 *
 * - „Als Demo-Admin ausprobieren“: Besucher bekommen ohne Passwort eine Admin-Sitzung (Admin mit demo = 1, nie mit Passwort anmeldbar).
 * - Sperren: Was die Demo kaputt machen oder Fremde stören könnte, dürfen nur echte Admins (Liste unten; ein Test prüft, dass jede
 *   Adresse eingeordnet ist – neue Adressen müssen hier bewusst landen).
 * - Mails gehen nie raus, sondern in den Demo-Postausgang (mail.ts → demo-basis.ts).
 * - Demo-Daten (daten.ts): der echte Admin legt sie einmal an, danach jede Nacht um 4 Uhr neu – alle Cons und Teilnehmerdaten
 *   werden dabei ersetzt; Admins, Einstellungen der Instanz und Datenbank-Stand bleiben.
 */

/** Adressen der Instanz: erlaubt (auch für Besucher) bzw. nur für echte Admins. Jede Adresse muss in genau einer Liste stehen. */
export const DEMO_API_ALLOWED = new Set([
  'GET /api/status', 'GET /api/rechnung-pruefen', 'GET /api/theme.css', 'GET /api/admin/github', 'GET /api/admin/impressum', 'GET /api/admin/land', 'POST /api/kontakt', 'POST /api/admin/login', 'GET /api/admin/2fa', 'GET /api/admin/admins',
  'POST /api/admin/invite/check', 'POST /api/admin/logout', 'GET /api/konto', 'POST /api/konto/passwort', 'POST /api/konto/benutzername', 'POST /api/konto/abmelden', 'POST /api/konto/auskunft',
  'POST /api/konto/loeschen', 'POST /api/konto/2fa/start', 'POST /api/konto/2fa/enable', 'POST /api/konto/2fa/disable', 'GET /api/admin/konten', 'GET /api/push/key',
  'GET /api/admin/mail', 'POST /api/admin/mail/test', 'POST /api/admin/mail/schluessel', 'POST /api/admin/mail/pruefen', 'GET /api/admin/me', 'GET /api/cons', 'POST /api/cons', 'GET /api/admin/protokoll',
  // Einrichten geht nur einmal und nur mit dem Einrichtungscode; Einladung annehmen nur mit einem Link vom echten Admin
  // Notfall-Zugang „Passwort vergessen“ braucht den Einrichtungscode – der echte Admin muss auch in der Demo wieder hineinkommen
  'POST /api/setup', 'POST /api/admin/invite/accept', 'POST /api/admin/reset',
  'GET /api/demo', 'POST /api/demo/login', 'POST /api/demo/person', 'GET /api/demo/postausgang', 'POST /api/demo/zuruecksetzen', // prüfen selbst
  'POST /api/admin/theme', // Farbschema der Startseite: harmlos, das des echten Admins kommt beim Zurücksetzen wieder (demo-basis.ts)
  'POST /api/stoerung', 'GET /api/sprache.js', 'GET /api/i18n-en.js', // eigene Sprache wählt jeder per Cookie
  'GET /api/admin/vorlagen', 'POST /api/admin/vorlagen/loeschen', 'POST /api/admin/vorlagen/vergleich', // Con-Vorlagen: der Demo-Reset räumt sie auf
  'GET /api/admin/statistik', 'GET /api/admin/kennzahlen', 'POST /api/admin/kennzahlen/loeschen', // Kennzahlen: der Demo-Reset legt sie neu an
  'GET /api/admin/guv', 'GET /api/admin/euer', 'GET /api/admin/euer/buchungsliste', 'GET /api/admin/finanzamt', 'POST /api/admin/finanzamt', 'POST /api/admin/finanzamt/rechnung', 'POST /api/admin/finanzamt/rechnungen', // Daten für die Steuer: in der Demo nur Muster (Demo-Daten, ausdrücklich gekennzeichnet)
  'POST /api/admin/finanzamt/beleg',
  'GET /api/admin/finanzhinweis', // in der Demo gibt es nichts zu bestätigen (finanz-hinweis.ts)
  'GET /api/admin/verbrauch', // ohne Schlüssel Beispielwerte, mit Schlüssel der echte Verbrauch der Demo-Instanz (verbrauch.ts)
]);
export const DEMO_API_BLOCKED = new Set([
  'GET /api/admin/stoerungen', 'POST /api/admin/stoerungen',
  'GET /api/admin/auskunft', 'POST /api/admin/auskunft', 'POST /api/admin/auskunft/vorschau', 'POST /api/admin/auskunft/senden', 'POST /api/admin/auskunft/erledigt',
  // Sicherungen enthalten die Daten aller; in der Demo setzt ohnehin die Nacht zurück
  'GET /api/admin/sicherung', 'POST /api/admin/sicherung', 'GET /api/admin/sicherung/vergleich', 'GET /api/admin/sicherung/datei', 'POST /api/admin/sicherung/hochladen', 'POST /api/admin/sicherung/loeschen', 'POST /api/admin/sicherung/zurueck', 'POST /api/admin/sicherung/monatlich',
  'POST /api/admin/finanzamt/ausgaben-loeschen', 'POST /api/admin/finanzamt/stornieren', 'GET /api/admin/euer/datev', 'POST /api/admin/euer/datev',
  'GET /api/admin/leistung', 'POST /api/admin/leistung', 'POST /api/admin/verbrauch', 'POST /api/admin/finanzhinweis',
  'POST /api/admin/update-ausblenden', 'POST /api/admin/github', 'POST /api/admin/name',
  'POST /api/admin/password', 'POST /api/admin/username',
  'POST /api/admin/2fa/start', 'POST /api/admin/2fa/enable', 'POST /api/admin/2fa/recovery', 'POST /api/admin/2fa/disable',
  'POST /api/admin/admins/add', 'POST /api/admin/admins/relink', 'POST /api/admin/admins/delete', 'POST /api/admin/feedback',
  'POST /api/admin/konten/modus', 'POST /api/admin/finanzamt/sperre', 'POST /api/admin/finanzamt/aufbewahrung', 'POST /api/admin/konten/loeschfrist', 'POST /api/admin/konten/frischer-link', 'GET /api/admin/zahlungen', 'POST /api/admin/zahlungen/csv', 'POST /api/admin/zahlungen/loeschen', 'POST /api/admin/konten/zuruecksetzen', 'POST /api/admin/konten/loeschen', 'POST /api/admin/mail',
  'POST /api/admin/archiv-loeschen', 'POST /api/cons/status', 'POST /api/cons/delete', 'POST /api/admin/protokoll/einstellungen',
  'POST /api/admin/currency', 'POST /api/admin/sprache', 'POST /api/admin/zeitformat', 'POST /api/admin/impressum', 'POST /api/admin/land', 'POST /api/admin/land/rechtsform', // Impressum: in der Demo festes Beispiel // Sprache/Zeitformat für alle: würde allen Demo-Besuchern umstellen
]);
/** Adressen einer Con, die nur echte Admins dürfen (alles andere setzt die nächtliche Rückkehr der Demo-Daten zurück). */
export const DEMO_CON_BLOCKED = new Set(['POST orga/rechnungen/aussteller', 'POST orga/keys', 'POST orga/keys/delete', 'POST orga/kueche/links', 'POST orga/kueche/links/delete', 'POST orga/module', 'POST orga/raumplan/bild', 'POST orga/raumplan/loeschen', 'POST orga/raumplan/skizze',
  'POST orga/datenschutz/anmeldungen', 'POST orga/datenschutz/pinnwand', 'POST orga/datenschutz/sensibel', 'POST orga/datenschutz/nachrichten', 'POST orga/datenschutz/automatik']);

const DEMO_SESSION_MS = 12 * 3600e3, KEEP_SESSIONS = 500;
/** Diese Tabellen bleiben beim Zurücksetzen: Admins und ihre Sitzungen, Einstellungen der Instanz, Datenbank-Stand, Anmelde-Sperren. */
const KEEP = new Set(['admins', 'admin', 'sessions', 'settings', 'd1_migrations', 'lockouts', 'incidents']); // lockouts: Sperren nach Fehlversuchen bleiben

/** Echter Admin (nicht der Demo-Besucher)? */
async function realAdmin(req: Request, env: Env): Promise<boolean> {
  const t = bearer(req);
  if (!t) return false;
  return !!(await env.DB.prepare(`SELECT 1 AS x FROM sessions s JOIN admins a ON a.id = COALESCE(s.admin_id, 1)
      WHERE s.token_hash = ? AND s.kind = 'admin' AND s.expires_ms > ? AND a.pw_hash != '' AND a.demo = 0`).bind(await sha256Hex(t), Date.now()).first());
}
/** Irgendein Admin (echt oder Demo-Besucher)? */
async function anyAdmin(req: Request, env: Env): Promise<boolean> {
  const t = bearer(req);
  if (!t) return false;
  return !!(await env.DB.prepare(`SELECT 1 AS x FROM sessions s JOIN admins a ON a.id = COALESCE(s.admin_id, 1)
      WHERE s.token_hash = ? AND s.kind = 'admin' AND s.expires_ms > ? AND a.pw_hash != ''`).bind(await sha256Hex(t), Date.now()).first());
}
const blocked = (scope: Scope, method: string) => {
  const key = method + ' ' + scope.path.replace(/\?.*$/, '');
  return scope.kind === 'api' ? !DEMO_API_ALLOWED.has(key) && (DEMO_API_BLOCKED.has(key) || method !== 'GET') : DEMO_CON_BLOCKED.has(key);
};

/** Alles ersetzen: Cons, Teilnehmende, Konten, Postausgang … – dann frische Demo-Daten. Eine Batch = eine Abfrage, alles oder nichts. */
export async function demoReset(env: Env, now = Date.now()) {
  const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
  const wipe = results.map(r => r.name).filter(n => !KEEP.has(n) && !/^(sqlite_|_cf_|d1_)/i.test(n) && /^[a-z0-9_]+$/.test(n));
  const day = new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  const before = (await env.DB.prepare('SELECT id FROM cons').all<{ id: string }>()).results.map(c => c.id);
  await env.DB.batch([
    env.DB.prepare('PRAGMA defer_foreign_keys = on'),
    ...wipe.map(t => env.DB.prepare(`DELETE FROM ${t}`)),
    env.DB.prepare("DELETE FROM sessions WHERE kind != 'admin'"), // Orga-Sitzungen gehörten zu den alten Cons
    ...await demoSeed(env, now),
    env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('demo_seeded', ?)").bind(JSON.stringify({ at: now, day, v: DEMO_DATA_VERSION })),
    ...restoreThemeAfterDemo(env),
    env.DB.prepare("DELETE FROM settings WHERE key LIKE 'con_template:%'"), // Vorlagen der Besucher weg …
  ]);
  // … und eine gesicherte Vorlage aus der frischen Demo-Con, damit „Neue Con“ sie zeigt
  await env.DB.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').bind(TPL + '00000000-0000-4000-8000-00000000de30',
    JSON.stringify({ name: 'Demo-Con (Vorlage)', from: 'Demo-Con', savedMs: now, snap: await snapshotOf(env, 'demo') })).run();
  // … und Kennzahlen der laufenden Demo-Con (sonst gäbe es sie erst nach dem Ende), damit Verwaltung › Kennzahlen und der Vergleich etwas zeigen
  const con = await env.DB.prepare('SELECT * FROM cons WHERE slug = ?').bind(DEMO_SLUG).first<ConRow>();
  if (con) await captureStats(env, con, undefined, true).catch(e => console.error('Demo-Kennzahlen', e));
  // … und Muster-Rechnungen, damit Verwaltung › Rechnungen und „Daten für die Steuer“ etwas zeigen
  if (con) await demoInvoices(env, con).catch(e => console.error('Demo-Rechnungen', e));
  // Wer die Pinnwand gerade offen hat, hängt noch an der alten Con: Live-Verbindung trennen, dann holt sich die Seite die frischen Daten
  for (const c of before) {
    try { await (env.HUB.get(env.HUB.idFromName(c)) as unknown as { reauth(): Promise<number> }).reauth(); } catch (e) { console.error('Demo-Live', e); }
  }
  return { day };
}
async function seededInfo(env: Env): Promise<{ at: number; day: string; v?: string } | null> {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'demo_seeded'").first<{ value: string }>();
  try { return r ? JSON.parse(r.value) : null; } catch { return null; }
}
const notFound = () => { throw new ApiError(404, 'Unbekannte Adresse.'); };

export const demo: Module = {
  id: 'demo',
  title: 'Demo-Modus',
  api: {
    /** Öffentlich: Ist das eine Demo? Wann zuletzt zurückgesetzt, wo ist die Demo-Con, wie lautet der Orga-Link? */
    'GET /api/demo': async (_req, env) => {
      if (!isDemo(env)) notFound();
      const s = await seededInfo(env);
      return json({ demo: true, seeded: s, conSlug: s ? DEMO_SLUG : null, orgaLink: s ? '/c/' + DEMO_SLUG + '?admin=' + DEMO_ORGA_KEY : null });
    },
    /** „Als Demo-Admin ausprobieren“: Sitzung ohne Passwort, eingeschränkte Rechte. */
    'POST /api/demo/login': async (_req, env) => {
      if (!isDemo(env)) notFound();
      const now = Date.now();
      await env.DB.prepare("INSERT OR IGNORE INTO admins (username, owner, pw_hash, created_ms, demo) VALUES (?, 0, 'demo-ohne-passwort', ?, 1)").bind(DEMO_USER, now).run();
      const a = await env.DB.prepare('SELECT id FROM admins WHERE username = ? AND demo = 1').bind(DEMO_USER).first<{ id: number }>();
      if (!a) throw new ApiError(409, 'Den Demo-Zugang gibt es gerade nicht.');
      const token = randomToken();
      await env.DB.batch([
        env.DB.prepare("INSERT INTO sessions (token_hash, kind, con_id, expires_ms, created_ms, admin_id, label) VALUES (?, 'admin', NULL, ?, ?, ?, 'Demo')").bind(await sha256Hex(token), now + DEMO_SESSION_MS, now, a.id),
        env.DB.prepare('DELETE FROM sessions WHERE expires_ms < ?').bind(now),
        // nicht beliebig viele Demo-Sitzungen (Bots): nur die neuesten bleiben
        env.DB.prepare(`DELETE FROM sessions WHERE admin_id = ?1 AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE admin_id = ?1 ORDER BY created_ms DESC LIMIT ${KEEP_SESSIONS})`).bind(a.id),
      ]);
      return json({ token, expiresMs: now + DEMO_SESSION_MS, username: 'Demo-Admin', demo: true });
    },
    /** Pinnwand-Person „Demo-Admin“ für dieses Gerät (nur Admins/Demo-Admins): eigene Partien, Suche, Nachrichten der Demo-Daten. */
    'POST /api/demo/person': async (req, env) => {
      if (!isDemo(env)) notFound();
      if (!(await anyAdmin(req, env))) throw new ApiError(401, 'Bitte als (Demo-)Admin anmelden.');
      const p = await env.DB.prepare(`SELECT p.id, p.con_id, p.name, p.nickname, p.first_name, p.last_name FROM people p JOIN cons c ON c.id = p.con_id
          WHERE c.slug = ? AND p.name_key = ?`).bind(DEMO_SLUG, nameKey(DEMO_PLAYER.name))
        .first<{ id: string; con_id: string; name: string; nickname: string; first_name: string; last_name: string }>();
      if (!p) throw new ApiError(404, 'Die Demo-Daten fehlen gerade.');
      const token = randomToken(), now = Date.now(), s = await seededInfo(env);
      await env.DB.prepare('INSERT INTO person_sessions (token_hash, person_id, con_id, created_ms, last_ms) VALUES (?, ?, ?, ?, ?)')
        .bind(await sha256Hex(token), p.id, p.con_id, now, now).run();
      return json({ conSlug: DEMO_SLUG, seededAt: s?.at ?? null,
        person: { token, id: p.id, name: p.name, nickname: p.nickname, firstName: p.first_name, lastName: p.last_name } });
    },
    /** Demo-Postausgang: Mails, die verschickt worden wären (nur für Admins und Demo-Admins). */
    'GET /api/demo/postausgang': async (req, env) => {
      if (!isDemo(env)) notFound();
      if (!(await anyAdmin(req, env))) throw new ApiError(401, 'Bitte als (Demo-)Admin anmelden.');
      const { results } = await env.DB.prepare('SELECT id, to_addr, subject, body, created_ms FROM demo_outbox ORDER BY id DESC LIMIT 100').all<Record<string, unknown>>();
      return json({ mails: results.map(m => ({ id: m.id, to: m.to_addr, subject: m.subject, body: m.body, at: m.created_ms })) });
    },
    /** Nur der echte Admin: Demo-Daten jetzt (neu) anlegen – ersetzt alle Cons und Teilnehmerdaten. */
    'POST /api/demo/zuruecksetzen': async (req, env) => {
      if (!isDemo(env)) notFound();
      if (!(await realAdmin(req, env))) throw new ApiError(403, 'Die Demo zurücksetzen darf nur der Admin der Demo.');
      const r = await demoReset(env);
      return json({ ok: true, ...r, conSlug: DEMO_SLUG, orgaLink: '/c/' + DEMO_SLUG + '?admin=' + DEMO_ORGA_KEY });
    },
  },
  /** Sperren im Demo-Modus: nur echte Admins dürfen, was die Demo kaputt machen könnte. */
  around: async (req, env, scope, run) => {
    if (!isDemo(env) || !blocked(scope, req.method)) return run();
    if (await realAdmin(req, env)) return run();
    throw new ApiError(403, DEMO_BLOCKED_MSG, { demo: true });
  },
  /** Jede Nacht gegen 4 Uhr frische Demo-Daten – erst, nachdem der Admin sie einmal angelegt hat. Nach einem Update mit neuen
   *  Demo-Daten (anderer DEMO_DATA_VERSION) sofort beim nächsten Lauf, damit Besucher das Neue gleich sehen. */
  scheduled: async env => {
    if (!isDemo(env)) return;
    const now = Date.now(), s = await seededInfo(env);
    if (!s) return;
    const p = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now));
    const v = (t: string) => p.find(x => x.type === t)?.value ?? '';
    const day = v('year') + '-' + v('month') + '-' + v('day');
    if (s.v !== DEMO_DATA_VERSION || (Number(v('hour')) >= 4 && s.day !== day)) await demoReset(env, now);
  },
};
