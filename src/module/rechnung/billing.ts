/**
 * Rechnungsadresse einer Anmeldung (freiwillig, vom Formular oder von der Orga nachgetragen) und der Anstoß für die
 * automatische Rechnung. Eigene kleine Datei, damit Anmeldung und Verwaltung sie laden können, ohne dass sich Module im Kreis laden.
 */
import { taskFailed } from '../../stoerungen';
import type { Env } from '../../env';
import type { ConRow } from '../../con';
import { ApiError } from '../../http';
import { line, multiline } from '../../rules';
import type { Recipient } from './layout';

export const EMPTY_RECIPIENT: Recipient = { name: '', company: '', address: '', vatId: '', reference: '' };

/** Eingabe prüfen. undefined = nicht angegeben (bleibt, wie es ist); '' = entfernt; sonst gespeicherter JSON-Text. */
export function cleanBilling(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === false) return '';
  const o = (typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (o.want === false) return '';
  const r: Recipient = { name: line(o.name, 120, 'den Namen für die Rechnung', false), company: line(o.company, 120, 'die Firma', false),
    address: multiline(o.address, 300), vatId: line(o.vatId, 30, 'die USt-IdNr.', false), reference: line(o.reference, 60, 'die Referenz', false) };
  if (!r.name && !r.company) throw new ApiError(400, 'Für die Rechnung bitte einen Namen oder eine Firma eintragen.');
  if (!r.address.trim()) throw new ApiError(400, 'Für die Rechnung bitte die Anschrift eintragen.');
  return JSON.stringify(r);
}
export function billingOf(text: string | null | undefined): Recipient | null {
  if (!text) return null;
  try { const r = JSON.parse(text); return r && typeof r === 'object' ? { ...EMPTY_RECIPIENT, ...r } : null; } catch { return null; }
}

/** Automatische Rechnung anstoßen (nach Zusage bzw. Zahlungseingang). Im Betrieb läuft sie im Hintergrund, im Test gleich. */
export type AutoTrigger = 'confirm' | 'paid';
export function fireAuto(env: Env, con: ConRow, regId: string, trigger: AutoTrigger, origin: string): Promise<void> {
  const job = import('./auto').then(m => m.autoInvoice(env, con, regId, trigger, origin)).catch(e => taskFailed(env, 'Automatische Rechnung', e));
  if (env.CTX) { env.CTX.waitUntil(job); return Promise.resolve(); }
  return job;
}
