import type { Env } from './env';
import type { ConRow } from './con';

/**
 * Modul-Schnittstelle: Ein Modul meldet an einer Stelle an, was es mitbringt – eigene Adressen, eine Hülle um
 * Anfragen (z. B. Protokoll) und zeitgesteuerte Arbeit. Angemeldet werden Module in modules.ts.
 * Erstes Modul: Protokoll (protokoll.ts). Bestehende Bereiche ziehen nach und nach um, wenn sie ohnehin angefasst werden.
 */
export type ApiRoute = (req: Request, env: Env, url: URL) => Promise<Response>;
/** Wo eine Anfrage landet: Instanz (/api/…) oder Con (/api/c/<kürzel>/<rest>). */
export interface Scope { kind: 'api' | 'con'; path: string; con?: ConRow }
export interface Module {
  id: string;
  title: string;
  /** Eigene Adressen der Instanz, z. B. 'GET /api/admin/protokoll'. */
  api?: Record<string, ApiRoute>;
  /** Hülle um jede Anfrage: vorher/nachher etwas tun, run() führt die eigentliche Anfrage aus. Fehler im Modul dürfen die Anfrage nie scheitern lassen. */
  around?: (req: Request, env: Env, scope: Scope, run: () => Promise<Response>) => Promise<Response>;
  /** Zeitgesteuert (alle 20 Minuten), nach der Arbeit der App. */
  scheduled?: (env: Env) => Promise<void>;
}
