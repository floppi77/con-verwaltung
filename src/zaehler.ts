import type { Env } from './env';
import { zonedParts } from './tz';

/**
 * Selbst gehostet gibt es keine Statistik von Cloudflare: Die App zählt selbst mit (gelesene und geschriebene Zeilen, Aufrufe,
 * Live-Verbindung). Gezählt wird im Arbeitsspeicher, gespeichert höchstens alle 10 Minuten und vor dem Anzeigen – damit
 * Festplatten nicht ständig aufwachen. Bei Cloudflare bleibt alles, wie es ist: counted() gibt dort dasselbe env zurück.
 */
export type Counts = { read: number; written: number; requests: number; live: number };
export type UsageDay = Counts & { date: string };
const FIELDS = ['read', 'written', 'requests', 'live'] as const;
export const zero = (): Counts => ({ read: 0, written: 0, requests: 0, live: 0 });
const plus = (to: Counts, c: Partial<Counts>) => { for (const k of FIELDS) to[k] += Number(c[k]) || 0; return to; };
const DAYS_KEY = 'usage_days', KEEP_DAYS = 62, SAVE_EVERY = 10 * 60_000, SLOT = 15 * 60_000;

/** Noch nicht gespeichert, je Viertelstunde: Welcher Tag das ist, hängt von der Zeitzone ab und steht erst beim Speichern fest. */
const pending = new Map<number, Counts>();
const put = (slot: number, c: Partial<Counts>) => { let p = pending.get(slot); if (!p) pending.set(slot, p = zero()); plus(p, c); };
export const tally = (c: Partial<Counts>) => put(Math.floor(Date.now() / SLOT), c);
/** Summe der noch nicht gespeicherten Werte. */
export const unsaved = () => { const sum = zero(); for (const c of pending.values()) plus(sum, c); return sum; };

const result = <T>(r: T): T => { const m = (r as { meta?: { rows_read?: number; rows_written?: number } })?.meta; if (m) tally({ read: m.rows_read, written: m.rows_written }); return r; };
const inner = new WeakMap<object, D1PreparedStatement>();
function statement(s: D1PreparedStatement): D1PreparedStatement {
  const all = async () => result(await s.all());
  const wrapped = {
    bind: (...args: unknown[]) => statement(s.bind(...args)),
    all,
    run: async () => result(await s.run()),
    // Das Original verrät bei first() nicht, wie viel gelesen wurde: über all(), mit demselben Ergebnis
    first: async (column?: string) => {
      const row = (await all()).results[0] as Record<string, unknown> | undefined;
      if (column === undefined) return row ?? null;
      if (!row) return null;
      if (row[column] === undefined) throw new Error('D1_COLUMN_NOTFOUND: Column not found (' + column + ')'); // i18n-ok: Meldung der Datenbank
      return row[column];
    },
    raw: (...args: unknown[]) => (s.raw as (...a: unknown[]) => unknown).apply(s, args),
  } as unknown as D1PreparedStatement;
  inner.set(wrapped, s);
  return wrapped;
}
const database = (db: D1Database) => ({
  prepare: (sql: string) => statement(db.prepare(sql)),
  batch: async (list: D1PreparedStatement[]) => (await db.batch(list.map(s => inner.get(s) ?? s))).map(result),
  exec: (sql: string) => db.exec(sql),
}) as unknown as D1Database;

/** Jeder Methodenaufruf an ein Live-Objekt zählt. */
const stub = <T extends object>(target: T) => new Proxy(target, { get(t, p) {
  const v = Reflect.get(t, p, t);
  if (typeof v !== 'function' || p === 'then') return v;
  return (...args: unknown[]) => { tally({ live: 1 }); return Reflect.apply(v, t, args); };
} });
const hub = (ns: DurableObjectNamespace) => new Proxy(ns, { get(t, p) {
  const v = Reflect.get(t, p, t);
  if (typeof v !== 'function') return v;
  return p === 'get' || p === 'getByName' ? (...args: unknown[]) => stub(Reflect.apply(v, t, args) as object) : v.bind(t);
} });

const wrappers = new WeakMap<Env, Env>();
/** env mit Zähler um Datenbank und Live-Objekte (nur selbst gehostet). */
export function counted(env: Env): Env {
  if (!env.SELF_HOSTED) return env;
  let c = wrappers.get(env);
  if (!c) { c = { ...env, DB: database(env.DB), HUB: hub(env.HUB) }; wrappers.set(env, c); wrappers.set(c, c); } // nie doppelt zählen
  return c;
}

/** Zeitzone der neuesten Con – nach ihr richtet sich, wann ein Tag beginnt. */
export async function usageZone(env: Env): Promise<string> {
  const c = await env.DB.prepare('SELECT time_zone FROM cons ORDER BY first_day DESC LIMIT 1').first<{ time_zone: string }>();
  try { if (c?.time_zone) { zonedParts(0, c.time_zone); return c.time_zone; } } catch { /* unbekannte Zone */ }
  return 'Europe/Berlin';
}
const parse = (value: string | undefined): Record<string, Counts> => {
  try { const v = JSON.parse(value || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
};
const stored = async (env: Env) => (await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(DAYS_KEY).first<{ value: string }>())?.value;
const addSlots = (days: Record<string, Counts>, slots: Iterable<[number, Counts]>, zone: string) => {
  for (const [slot, c] of slots) { const date = zonedParts(slot * SLOT, zone).date; days[date] = plus(plus(zero(), days[date] || {}), c); }
  return days;
};
/** Werte je Tag: gespeicherte und noch nicht gespeicherte zusammen. */
export async function usageDays(env: Env, zone: string) {
  const days = parse(await stored(env));
  return addSlots(days, pending, zone);
}

/** Zähler speichern. Gleichzeitige Läufe überschreiben sich nicht (nur schreiben, wenn der Stand noch derselbe ist); klappt es nicht, bleiben die Werte im Zähler. */
export async function saveUsage(env: Env): Promise<void> {
  if (!env.SELF_HOSTED || !pending.size) return;
  const taken = [...pending]; pending.clear(); // sofort, ohne Warten: So nimmt kein zweiter Lauf dieselben Werte
  try {
    const zone = await usageZone(env);
    for (let i = 0; i < 20; i++) {
      const old = await stored(env), days = addSlots(parse(old), taken, zone);
      const next = JSON.stringify(Object.fromEntries(Object.keys(days).sort().slice(-KEEP_DAYS).map(d => [d, days[d]])));
      const r = await (old === undefined
        ? env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING').bind(DAYS_KEY, next)
        : env.DB.prepare('UPDATE settings SET value = ? WHERE key = ? AND value = ?').bind(next, DAYS_KEY, old)).run();
      if (r.meta.changes) return;
    }
    throw new Error('Die Verbrauchswerte ließen sich nicht speichern.');
  } catch (e) { for (const [slot, c] of taken) put(slot, c); throw e; }
}
let savedAt = 0;
/** Aus dem Zeitplan: höchstens alle 10 Minuten speichern. */
export async function saveUsageNowAndThen(env: Env, now = Date.now()): Promise<void> {
  if (!env.SELF_HOSTED || now - savedAt < SAVE_EVERY) return;
  savedAt = now;
  await saveUsage(env);
}
