export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  HUB: DurableObjectNamespace;
  /** Einrichtungscode (Secret). Ohne ihn ist keine Einrichtung möglich. */
  SETUP_CODE?: string;
  /** Demo-Modus (Secret, nur auf der Demo-Instanz gesetzt): Besucher-Admin, Sperren, Mails nur im Demo-Postausgang, nächtliche Demo-Daten. Siehe src/demo/. */
  DEMO_MODE?: string;
  /** Pro Anfrage gesetzt: für Arbeit nach der Antwort (Push) und für Links. */
  CTX?: ExecutionContext;
  ORIGIN?: string;
  /** Pro Anfrage: Einzelheiten für das Protokoll, die eine Funktion beisteuert (siehe protokoll.ts, note()). */
  AUDIT?: string[];
}
