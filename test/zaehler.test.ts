import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import worker from '../src/index';
import { counted, saveUsage, saveUsageNowAndThen, tally, unsaved, usageDays } from '../src/zaehler';
import { datePlus, zonedParts } from '../src/tz';
import { C, call, con } from './hilfen-anmeldung';

/* Selbst gehostet zählt die App den Verbrauch selbst. Gegengeprüft gegen die Angaben (meta) der echten Datenbank. */
const E = env as any, RAW = E.DB as D1Database, P = 'admin/verbrauch', ZONE = 'Europe/Berlin';
let T: { token: string }, self: any;
const today = () => zonedParts(Date.now(), ZONE).date;
const setting = async (key: string) => (await RAW.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>())?.value;
const clear = () => RAW.prepare("DELETE FROM settings WHERE key IN ('usage_days', 'usage_limits')").run();
/** Zähler leeren: speichern und das Gespeicherte wegwerfen. */
const reset = async () => { await saveUsage(self); await clear(); await saveUsage(self); await clear(); };
const diff = (before: ReturnType<typeof unsaved>) => { const now = unsaved(); return { read: now.read - before.read, written: now.written - before.written, requests: now.requests - before.requests, live: now.live - before.live }; };
const metaSum = (l: D1Result[]) => ({ read: l.reduce((a, r) => a + r.meta.rows_read, 0), written: l.reduce((a, r) => a + r.meta.rows_written, 0), requests: 0, live: 0 });

beforeAll(async () => { T = { token: await con() }; E.SELF_HOSTED = '1'; self = counted(E); });
beforeEach(async () => { E.SELF_HOSTED = '1'; await reset(); });

it('ohne SELF_HOSTED bleibt env, wie es ist', () => {
  const plain = { DB: RAW, HUB: E.HUB } as any;
  expect(counted(plain)).toBe(plain);
  expect(self).not.toBe(E); expect(counted(E)).toBe(self); expect(counted(self)).toBe(self);
});

it('zählt Zeilen wie die Datenbank selbst, Ergebnisse bleiben gleich', async () => {
  const sql = 'SELECT key, value FROM settings ORDER BY key';
  const direct = await RAW.prepare(sql).all();
  let before = unsaved(); const got = await self.DB.prepare(sql).all();
  expect(got.results).toEqual(direct.results); expect(diff(before)).toEqual(metaSum([got])); expect(got.meta.rows_read).toBeGreaterThan(0);
  before = unsaved(); const w = await self.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").bind('zaehl_a', '1').run();
  expect(diff(before)).toEqual(metaSum([w])); expect(w.meta.rows_written).toBeGreaterThan(0);

  // first: ohne und mit Spalte, ohne Zeile, unbekannte Spalte – wie das Original, und gezählt
  const one = 'SELECT key, value FROM settings WHERE key = ?';
  for (const [key, column] of [['zaehl_a'], ['zaehl_a', 'value'], ['gibtsnicht'], ['gibtsnicht', 'value']] as const) {
    const args = column ? [column] : [];
    const meta = (await RAW.prepare(one).bind(key).all()).meta;
    before = unsaved();
    expect(await (self.DB.prepare(one).bind(key) as any).first(...args)).toEqual(await (RAW.prepare(one).bind(key) as any).first(...args));
    expect(diff(before).read).toBe(meta.rows_read);
  }
  const fail = async (db: D1Database, q: string, column?: string) => { try { await (db.prepare(q) as any).first(column); return 'kein Fehler'; } catch (e) { return (e as Error).message; } };
  expect(await fail(self.DB, sql, 'fehlt')).toBe(await fail(RAW, sql, 'fehlt'));
  expect(await fail(self.DB, 'SELECT * FROM gibtsnicht')).toBe(await fail(RAW, 'SELECT * FROM gibtsnicht'));
  expect(await self.DB.prepare(one).bind('zaehl_a').raw()).toEqual(await RAW.prepare(one).bind('zaehl_a').raw());

  // batch: jedes Ergebnis zählt, Fehler kommen unverändert an
  before = unsaved();
  const res = await self.DB.batch([self.DB.prepare('UPDATE settings SET value = ? WHERE key = ?').bind('2', 'zaehl_a'), self.DB.prepare(sql)]);
  expect(res).toHaveLength(2); expect(diff(before)).toEqual(metaSum(res)); expect(res[1].results).toEqual((await RAW.prepare(sql).all()).results);
  await expect(self.DB.batch([self.DB.prepare('SELECT * FROM gibtsnicht')])).rejects.toThrow(/gibtsnicht/);
  await RAW.prepare("DELETE FROM settings WHERE key = 'zaehl_a'").run();
});

it('zählt Aufrufe, Zeitplan und Live-Objekt; die Selbstprüfung des Containers zählt nicht als Aufruf', async () => {
  let before = unsaved();
  await call('status'); expect(diff(before).requests).toBe(1); expect(diff(before).read).toBeGreaterThan(0);
  const later: Promise<unknown>[] = [], ctx = { waitUntil: (p: Promise<unknown>) => later.push(p), passThroughOnException: () => {} } as any;
  await saveUsageNowAndThen(self); // damit der Zeitplan unten nicht gleich wieder speichert und den Zähler leert
  before = unsaved(); await worker.fetch(new Request('https://intern.invalid/api/status'), E, ctx); expect(diff(before).requests).toBe(0);
  before = unsaved(); await worker.scheduled({ scheduledTime: Date.UTC(2026, 0, 1, 3, 2) } as any, E, ctx); expect(diff(before).requests).toBe(1); await Promise.all(later);
  before = unsaved(); const stub = self.HUB.get(self.HUB.idFromName('x')) as any;
  expect((await stub.fetch('https://x.invalid/')).status).toBe(426); await stub.reauth(); expect(diff(before).live).toBe(2);
  // Eine Änderung an der Pinnwand ruft das Live-Objekt
  before = unsaved(); await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'Q', privacyText: 'D', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 2600 } }, T);
  expect(diff(before).written).toBeGreaterThan(0);
});

it('speichert je Tag, behält 62 Tage, zeigt 7 Tage und den Monat', async () => {
  const old: Record<string, unknown> = {};
  for (let i = 1; i <= 70; i++) old[datePlus(today(), -i)] = { read: i, written: 2 * i, requests: 3 * i, live: 4 * i };
  await RAW.prepare("INSERT INTO settings (key, value) VALUES ('usage_days', ?)").bind(JSON.stringify(old)).run();
  tally({ read: 1000, written: 7, requests: 3, live: 2 }); await saveUsage(self);
  const days = JSON.parse((await setting('usage_days'))!);
  expect(Object.keys(days)).toHaveLength(62); expect(days[today()].read).toBeGreaterThanOrEqual(1000); expect(days[datePlus(today(), -61)].read).toBe(61); expect(days[datePlus(today(), -62)]).toBeUndefined();

  const r = (await call(P, undefined, T)).data;
  expect(r).toMatchObject({ self: true, owner: true, configured: true, period: 'day', sizeLimit: null, limits: { read: null, written: null, requests: null, live: null } });
  expect(r.size).toBeGreaterThan(10_000); expect(r.days).toHaveLength(7); expect(r.days[6].date).toBe(today()); expect(r.days[0]).toEqual({ date: datePlus(today(), -6), read: 6, written: 12, requests: 18, live: 24 });
  expect(r.resetMs).toBeGreaterThan(Date.now()); expect(r.resetMs - Date.now()).toBeLessThanOrEqual(25 * 36e5);
  // Monat unabhängig nachgerechnet: alle Tage vom Ersten bis heute
  const n = Number(today().slice(8)) - 1; expect(r.month.from).toBe(today().slice(0, 8) + '01');
  expect(r.month.live).toBeGreaterThanOrEqual(4 * n * (n + 1) / 2 + 2); expect(r.month.live).toBeLessThan(4 * n * (n + 1) / 2 + 50);
  expect(r.days[6].requests).toBeGreaterThanOrEqual(4); // 3 von oben und dieser Abruf
});

it('Tage ohne Werte zeigen 0; der Tag richtet sich nach der Zeitzone der neuesten Con', async () => {
  const r = (await call(P, undefined, T)).data;
  expect(r.days[0]).toEqual({ date: datePlus(today(), -6), read: 0, written: 0, requests: 0, live: 0 });
  await reset(); await RAW.prepare("UPDATE cons SET time_zone = 'Pacific/Kiritimati'").run();
  try {
    tally({ read: 5 }); await saveUsage(self);
    expect(Object.keys(JSON.parse((await setting('usage_days'))!))).toContain(zonedParts(Date.now(), 'Pacific/Kiritimati').date);
  } finally { await RAW.prepare("UPDATE cons SET time_zone = ?").bind(ZONE).run(); }
});

it('gleichzeitiges Speichern zählt nichts doppelt und verliert nichts', async () => {
  const runs: Promise<void>[] = [];
  for (let i = 0; i < 6; i++) { tally({ live: 100 }); runs.push(saveUsage(self)); }
  await Promise.all(runs);
  expect((await usageDays(self, ZONE))[today()].live).toBe(600);
  expect(JSON.parse((await setting('usage_days'))!)[today()].live).toBe(600);
});

it('klappt das Speichern nicht, bleiben die Werte im Zähler', async () => {
  tally({ live: 42 });
  const broken = { ...self, DB: { prepare: () => { throw new Error('Platte voll'); } } };
  await expect(saveUsage(broken)).rejects.toThrow('Platte voll');
  expect(unsaved().live).toBe(42);
  await saveUsage(self);
  expect(JSON.parse((await setting('usage_days'))!)[today()].live).toBe(42);
});

it('aus dem Zeitplan wird höchstens alle 10 Minuten gespeichert', async () => {
  const at = Date.now() + 36e5;
  tally({ live: 1 }); await saveUsageNowAndThen(self, at);
  tally({ live: 1 }); await saveUsageNowAndThen(self, at + 9 * 60_000);
  expect(JSON.parse((await setting('usage_days'))!)[today()].live).toBe(1);
  await saveUsageNowAndThen(self, at + 10 * 60_000);
  expect(JSON.parse((await setting('usage_days'))!)[today()].live).toBe(2);
});

it('eigene Grenzen: setzen, ungültige ablehnen, löschen; nur der Haupt-Admin', async () => {
  const set = await call(P, { period: 'month', limits: { read: '5000000', written: 100, requests: '', live: null, sizeMb: '500' } }, T);
  expect([set.status, set.data.error]).toEqual([200, undefined]);
  expect(set.data).toMatchObject({ period: 'month', limits: { read: 5e6, written: 100, requests: null, live: null }, sizeLimit: 5e8 });
  expect(set.data.resetMs - Date.now()).toBeLessThanOrEqual(32 * 864e5);
  expect((await call(P, undefined, T)).data.limits.read).toBe(5e6);
  expect(JSON.stringify((await call('admin/protokoll', undefined, T)).data)).toContain('Grenzen für die Verbrauchsanzeige geändert');

  for (const [field, value] of [['read', '0'], ['written', '-3'], ['requests', '1,5'], ['live', 'viel'], ['sizeMb', '1e3'], ['read', '1000000000000001']]) {
    const r = await call(P, { period: 'day', limits: { [field]: value } }, T);
    expect([field, value, r.status, r.data.field]).toEqual([field, value, 400, field]); expect(r.data.error).toContain('mindestens 1');
  }
  expect((await call(P, { period: 'jahr', limits: {} }, T)).status).toBe(400);
  const key = await call(P, { token: 'cfut_NurStatistikenLesen_0123456789abcdef' }, T); expect(key.status).toBe(400); expect(key.data.error).toContain('keinen Schlüssel von Cloudflare');
  expect(await setting('cloudflare_usage')).toBeUndefined();

  const inv = (await call('admin/admins/add', { username: 'kim' }, T)).data, tok = inv.token || String(inv.link || inv.url).match(/[A-Za-z0-9_-]{30,}/)![0];
  const kim = { token: (await call('admin/invite/accept', { token: tok, password: 'noch-ein-passwort-1' })).data.token };
  expect((await call(P, undefined, kim)).data).toMatchObject({ self: true, owner: false, limits: { read: 5e6 } });
  const no = await call(P, { period: 'day', limits: {} }, kim); expect(no.status).toBe(403); expect(no.data.error).toContain('nur der Haupt-Admin'); expect(no.data.error).not.toContain('Cloudflare');
  expect(await setting('usage_limits')).toBeTruthy();

  const gone = await call(P, { period: 'month', limits: { read: '', written: '', requests: '', live: '', sizeMb: '' } }, T);
  expect(gone.data).toMatchObject({ period: 'day', sizeLimit: null, limits: { read: null } }); expect(await setting('usage_limits')).toBeUndefined();
});

it('die Seite zeigt Werte auch, wenn das Speichern scheitert', async () => {
  tally({ live: 9 });
  await RAW.prepare("CREATE TRIGGER zaehl_stop BEFORE INSERT ON settings WHEN NEW.key = 'usage_days' BEGIN SELECT RAISE(ABORT, 'voll'); END").run();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const r = await call(P, undefined, T);
    expect(r.status).toBe(200); expect(r.data.days[6].live).toBeGreaterThanOrEqual(9); expect(unsaved().live).toBeGreaterThanOrEqual(9);
  } finally { await RAW.prepare('DROP TRIGGER zaehl_stop').run(); log.mockRestore(); }
});
