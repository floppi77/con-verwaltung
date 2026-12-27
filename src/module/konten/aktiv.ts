/*
 * „Zuletzt aktiv“ eines Teilnehmer-Kontos: jede Anfrage mit dem Konto (Kontoseite) oder mit einer Pinnwand-Person,
 * die zu einem Konto gehört. Geschrieben höchstens alle 6 Stunden je Konto (Merker je Worker-Instanz spart die meisten
 * Schreibzugriffe); setzt eine offene Lösch-Vorwarnung zurück.
 */
import type { Env } from '../../env';

const REVOKED_ID = '-'; // = REVOKED in accounts.ts (hier nicht importiert: accounts.ts importiert diese Datei)

const EVERY_MS = 6 * 3600e3;
const seen = new Map<string, number>();

export async function touchAccount(env: Env & { CTX?: ExecutionContext }, accountId: string | null | undefined) {
  if (!accountId || accountId === REVOKED_ID) return; // Konto entzogen
  const now = Date.now();
  if (now - (seen.get(accountId) || 0) < EVERY_MS) return;
  seen.set(accountId, now);
  if (seen.size > 5000) seen.clear();
  const write = env.DB.prepare('UPDATE accounts SET last_active_ms = ?1, purge_warned_ms = 0 WHERE id = ?2 AND (last_active_ms < ?3 OR purge_warned_ms != 0)')
    .bind(now, accountId, now - EVERY_MS).run().catch(e => console.error('Konto aktiv', e));
  if (env.CTX) env.CTX.waitUntil(write); else await write;
}

const ADMIN_EVERY_MS = 5 * 60e3;
/** „Zuletzt aktiv“ eines Admins: jede Anfrage mit einer Admin-Sitzung (Startseite, Verwaltung, Pinnwand), geschrieben höchstens alle 5 Minuten. */
export async function touchAdmin(env: Env & { CTX?: ExecutionContext }, adminId: number) {
  const now = Date.now(), key = 'admin:' + adminId;
  if (now - (seen.get(key) || 0) < ADMIN_EVERY_MS) return;
  seen.set(key, now);
  const write = env.DB.prepare('UPDATE admins SET last_active_ms = ?1 WHERE id = ?2 AND last_active_ms < ?3').bind(now, adminId, now - ADMIN_EVERY_MS).run().catch(e => console.error('Admin aktiv', e));
  if (env.CTX) env.CTX.waitUntil(write); else await write;
}
