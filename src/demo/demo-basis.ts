import type { Env } from '../env';
import type { MailCfg } from '../mailsend';

/**
 * Demo-Modus – Grundlagen ohne weitere Abhängigkeiten (Mailversand und Modul nutzen sie).
 * Eingeschaltet nur über das Cloudflare-Secret DEMO_MODE auf der Demo-Instanz. Auf allen anderen Instanzen ist nichts davon aktiv.
 */
/** Antwort auf gesperrte Aktionen in der Demo. */
/** Statt „gleich kommt ein Link“: In der Demo geht keine Mail raus – wer sie ausprobiert, soll nicht darauf warten. */
export const DEMO_NO_MAIL_MSG = 'Demo: Es wird keine Mail verschickt. Als Demo-Admin siehst du oben im Postausgang, was verschickt worden wäre.';
export const mailMsg = (env: Env, msg: string) => isDemo(env) ? DEMO_NO_MAIL_MSG : msg;
export const DEMO_BLOCKED_MSG = 'Das geht in der Demo nicht, weil hier nichts kaputtgehen soll. In deiner eigenen Con-Verwaltung funktioniert es.';

/** Benutzername des Besucher-Admins in der Demo. */
export const DEMO_USER = 'demo-besuch';
export const isDemo = (env: Env) => /^(1|an|ja|true|on)$/i.test(String(env.DEMO_MODE ?? '').trim());

/** Farbschema der Startseite: Besucher dürfen es ausprobieren. Die Wahl des echten Admins wird dabei gemerkt und kommt beim Zurücksetzen wieder. */
const THEME_KEPT = 'demo_theme_before'; // gemerkter Wert (JSON) bzw. null = „Automatisch“
export async function keepThemeForDemo(env: Env, visitor: boolean) {
  // Nur beim ersten Mal merken; wählt der echte Admin selbst, gilt seine neue Wahl und das Gemerkte entfällt
  await env.DB.prepare(visitor ? "INSERT OR IGNORE INTO settings (key, value) SELECT ?, COALESCE((SELECT value FROM settings WHERE key = 'theme'), 'null')"
    : 'DELETE FROM settings WHERE key = ?').bind(THEME_KEPT).run();
}
export const restoreThemeAfterDemo = (env: Env) => [
  env.DB.prepare("DELETE FROM settings WHERE key = 'theme' AND EXISTS (SELECT 1 FROM settings WHERE key = ?)").bind(THEME_KEPT),
  env.DB.prepare("INSERT INTO settings (key, value) SELECT 'theme', value FROM settings WHERE key = ? AND value != 'null'").bind(THEME_KEPT),
  env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(THEME_KEPT),
];

/** Versandweg im Demo-Modus: die App hält den Versand für eingerichtet, verschickt wird aber nichts (siehe demoOutbox). */
export const DEMO_MAIL: MailCfg = { kind: 'appsscript', perDay: 500, url: 'https://demo.invalid/', secret: 'demo' };

/** So viele Mails behält der Demo-Postausgang. */
export const OUTBOX_KEEP = 100;

/** Mail im Demo-Modus: nicht verschicken, sondern im Demo-Postausgang ablegen (die ältesten fallen heraus). */
export async function demoOutbox(env: Env, to: string, subject: string, body: string) {
  await env.DB.batch([
    env.DB.prepare('INSERT INTO demo_outbox (to_addr, subject, body, created_ms) VALUES (?, ?, ?, ?)').bind(to, subject, body, Date.now()),
    env.DB.prepare('DELETE FROM demo_outbox WHERE id <= (SELECT id FROM demo_outbox ORDER BY id DESC LIMIT 1 OFFSET ?)').bind(OUTBOX_KEEP),
  ]);
}

/** Demo-Abzeichen (gelber Kreis mit Reagenzglas unten rechts) – dasselbe wie in public/demo-icon.svg. */
const badge = (bg: string) => '<g><circle cx="398" cy="398" r="104" fill="#f2b43c" stroke="' + bg + '" stroke-width="24"/>'
  + '<path d="M380 336h36v14h-6v32l38 60c6 10-1 22-13 22h-74c-12 0-19-12-13-22l38-60v-32h-6z" fill="#3d2e00"/>'
  + '<path d="M367 430h62l9 14c2 4-1 8-5 8h-70c-4 0-7-4-5-8z" fill="#fffdf9"/></g>';
/** Symbol einer Con (512er-SVG) mit Demo-Abzeichen; Rand in der Hintergrundfarbe des Symbols. */
export function withDemoBadge(svg: string): string {
  const bg = /fill="(#[0-9a-fA-F]{3,8})"/.exec(svg)?.[1] ?? '#1e6b3c';
  return svg.replace(/<\/svg>\s*$/, badge(bg) + '</svg>');
}
