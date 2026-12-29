/*
 * „Prüfen und speichern wie ein Schritt“ ohne Transaktion über mehrere Anfragen (D1): Wer speichert, belegt die nächste Nummer
 * seines Schlüssels (z. B. die Con-Kennung für Anmeldungen). Zwei, die vom selben Stand ausgehen, stoßen am Schlüssel der
 * Tabelle reg_guard zusammen – der zweite liest neu und prüft noch einmal.
 */
import type { Env } from './env';
import { sha256Hex } from './crypto';
import { ApiError, dbBusy } from './http';

/** run liest den Stand, prüft und speichert in einem Batch mit den guard-Anweisungen; bei einem Zusammenstoß läuft es erneut.
 *  busy = Meldung, falls es auch nach vielen Versuchen nicht klappt. */
export async function guarded<T>(env: Env, key: string, busy: string, run: (guard: D1PreparedStatement[]) => Promise<T>): Promise<T> {
  for (let round = 1; ; round++) {
    const n = (await env.DB.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM reg_guard WHERE con_id = ?').bind(key).first<{ n: number }>())!.n;
    try {
      return await run([env.DB.prepare('INSERT INTO reg_guard (con_id, seq) VALUES (?, ?)').bind(key, n),
        // alte Nummern lange behalten: Wer noch mit einem veralteten Stand rechnet, muss an seiner Nummer scheitern
        env.DB.prepare('DELETE FROM reg_guard WHERE con_id = ? AND seq < ?').bind(key, n - 1000)]);
    } catch (e) {
      if (!/reg_guard/.test(String((e as Error)?.message))) throw e;
      if (round >= 40) throw new ApiError(503, busy);
      await new Promise(r => setTimeout(r, Math.random() * Math.min(200, 15 * round)));
    }
  }
}

/** Lesen oder Nacharbeit, wenn schon gespeichert ist: Ist die Datenbank kurz überlastet, gleich noch einmal, statt „überlastet“ zu melden. Nur für Schritte, die sich wiederholen lassen. */
export async function persistent<T>(run: () => Promise<T>, waits = [250, 600, 1400, 3000]): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await run(); }
    catch (e) { if (!dbBusy(e) || i >= waits.length) throw e; }
    await new Promise(r => setTimeout(r, waits[i] * (.7 + Math.random() * .6)));
  }
}
/** Speichern in einem Batch, dessen Ausgang bei Überlast unklar sein kann (gespeichert, aber die Antwort ging verloren): Dann nachsehen. */
export async function savedOrThrow(save: () => Promise<unknown>, there: () => Promise<unknown>): Promise<void> {
  try { await save(); }
  catch (e) { if (!dbBusy(e) || !(await persistent(there).catch(() => false))) throw e; }
}

/** Kennung eines neuen Eintrags: mit Vorgangsschlüssel des Browsers (once) immer dieselbe je Con und Person – ein wiederholtes Absenden legt nichts doppelt an.
 *  Aus fremden Schlüsseln lässt sich keine Kennung einer anderen Person bilden. */
export async function onceId(once: unknown, ...owner: string[]): Promise<string> {
  if (once === undefined || once === null || once === '') return crypto.randomUUID();
  if (typeof once !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(once)) throw new ApiError(400, 'Ungültige Anfrage.');
  return (await sha256Hex(['einmal', ...owner, once].join('|'))).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5');
}
/** Nacharbeit, wenn schon gespeichert ist (Benachrichtigungen …): Scheitert sie, bleibt die Antwort trotzdem „gespeichert“. */
export async function afterwards(env: Env, what: string, run: () => Promise<unknown>) {
  const job = run().catch(e => console.error(what, e));
  if (env.CTX) env.CTX.waitUntil(job); else await job;
}
