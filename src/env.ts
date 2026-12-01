export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  HUB: DurableObjectNamespace;
  /** Einrichtungscode (Secret). Ohne ihn ist keine Einrichtung möglich. */
  SETUP_CODE?: string;
}
