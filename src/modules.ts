import { taskFailed } from './stoerungen';
import type { Env } from './env';
import type { Module, Scope } from './module';
import { protokoll } from './module/protokoll/protokoll';
import { demo } from './demo/demo';

/** Angemeldete Module (Reihenfolge = Reihenfolge der Hüllen von außen nach innen). Siehe module.ts. */
export const MODULES: Module[] = [demo, protokoll]; // demo zuerst: gesperrte Anfragen im Demo-Modus kommen gar nicht erst an

/** Eigene Adresse eines Moduls (Instanz), z. B. 'GET /api/admin/protokoll'. */
export const moduleRoute = (key: string) => { for (const m of MODULES) if (m.api?.[key]) return m.api[key]; return undefined; };

/** Anfrage durch die Hüllen aller Module laufen lassen. */
export function withModules(req: Request, env: Env, scope: Scope, run: () => Promise<Response>): Promise<Response> {
  return MODULES.reduceRight<() => Promise<Response>>((next, m) => m.around ? () => m.around!(req, env, scope, next) : next, run)();
}

/** Zeitgesteuerte Arbeit aller Module; ein Fehler in einem Modul hält die anderen nicht auf. */
export async function scheduledModules(env: Env) {
  for (const m of MODULES) if (m.scheduled) { try { await m.scheduled(env); } catch (e) { await taskFailed(env, 'Modul ' + m.id, e); } }
}
