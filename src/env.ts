export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  HUB: DurableObjectNamespace;
  /** Einrichtungscode (Secret). Ohne ihn ist keine Einrichtung möglich. */
  SETUP_CODE?: string;
  /** Demo-Modus (Secret, nur auf der Demo-Instanz gesetzt): Besucher-Admin, Sperren, Mails nur im Demo-Postausgang, nächtliche Demo-Daten. Siehe src/demo/. */
  DEMO_MODE?: string;
  /** Selbst gehostet (Docker, siehe selbsthosten/): Texte und Update-Weg ohne Cloudflare und GitHub. */
  SELF_HOSTED?: string;
  /** Beim Veröffentlichen gesetzt (tools/veroeffentlichen.mjs): 'eu' = Datenbank fest in der EU, 'none' = nicht festgelegt, sonst unbekannt. */
  DB_JURISDICTION?: string;
  /** Pro Anfrage gesetzt: für Arbeit nach der Antwort (Push) und für Links. */
  CTX?: ExecutionContext;
  ORIGIN?: string;
  /** Pro Anfrage: Einzelheiten für das Protokoll, die eine Funktion beisteuert (siehe protokoll.ts, note()). */
  AUDIT?: string[];
}
