import type { Env } from '../env';
import type { MailCfg } from '../mailsend';

/**
 * Demo-Modus – Grundlagen ohne weitere Abhängigkeiten (Mailversand und Modul nutzen sie).
 * Eingeschaltet nur über das Cloudflare-Secret DEMO_MODE auf der Demo-Instanz. Auf allen anderen Instanzen ist nichts davon aktiv.
 */
export const isDemo = (env: Env) => /^(1|an|ja|true|on)$/i.test(String(env.DEMO_MODE ?? '').trim());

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
