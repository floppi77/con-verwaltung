// Archivieren eine Woche nach dem Ende: Nur der Wartungslauf schreibt, Lesen ändert nie etwas
import { env, exports } from 'cloudflare:workers';
import { expect, it, vi } from 'vitest';
import { autoArchive, loadCon } from '../src/con';
import type { Env } from '../src/env';

const E = env as unknown as Env;
const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.211' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const row = async (slug: string) => (await E.DB.prepare('SELECT status, rev, archived_ms, last_day FROM cons WHERE slug = ?').bind(slug).first()) as any;
let admin = '';
/** Aktive Con, die vor zehn Tagen endete, direkt in der Datenbank (noch nicht umgestellt) */
const old = async (slug: string) => {
  expect((await call('cons', { name: slug, slug, firstDay: day(-12), lastDay: day(-10), startTime: '10:00', endTime: '12:00', status: 'active' }, admin)).status).toBe(201);
};

it('Listen- und Einzelabruf zeigen eine fällige Con als archiviert, schreiben aber nichts', async () => {
  admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123' })).data.token;
  await old('lesen');
  const before = await row('lesen');
  expect((await call('cons')).data.cons.map((c: any) => c.slug)).not.toContain('lesen');
  const c = (await call('cons', undefined, admin)).data.cons.find((x: any) => x.slug === 'lesen');
  expect(c).toMatchObject({ status: 'archived', archiveAtMs: null });
  expect((await call('c/lesen/board')).status).toBe(410);
  expect((await call('c/lesen/board', undefined, admin)).status).toBe(200);
  expect(await row('lesen')).toEqual(before);
});

it('Demo-Modus: auch beim Einzelabruf nie archiviert', async () => {
  await old('demo-alt');
  expect((await loadCon({ ...E, DEMO_MODE: '1' } as Env, 'demo-alt')).status).toBe('active');
  expect((await row('demo-alt')).status).toBe('active');
});

it('Wartungslauf: auch die kurz nach Mitternacht fällige Con wird gefunden', async () => {
  await old('nacht');
  await E.DB.prepare("UPDATE cons SET status = 'draft' WHERE slug != 'nacht'").run();
  await E.DB.prepare("UPDATE cons SET first_day = '2026-12-19', last_day = '2026-12-20', end_time = '00:30', time_zone = 'Europe/Berlin' WHERE slug = 'nacht'").run();
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date('2026-12-27T00:45:00+01:00'));
    expect(await autoArchive(E)).toBe(1);
  } finally { vi.useRealTimers(); }
  expect((await row('nacht')).status).toBe('archived');
});

it('Wartungslauf: Ende zwischen Lesen und Schreiben verschoben, dann nicht archiviert und nicht gezählt', async () => {
  await E.DB.prepare("UPDATE cons SET status = 'draft'").run();
  await old('wettlauf');
  const racing = { ...E, DB: { prepare: (s: string) => E.DB.prepare(s), batch: async (s: D1PreparedStatement[]) => {
    await E.DB.prepare("UPDATE cons SET last_day = ?, rev = rev + 1 WHERE slug = 'wettlauf'").bind(day(5)).run();
    return E.DB.batch(s);
  } } } as unknown as Env;
  expect(await autoArchive(racing)).toBe(0);
  expect((await row('wettlauf')).status).toBe('active');
});

it('Wieder aktiv setzen: bleibt auch beim Wartungslauf aktiv', async () => {
  await old('zurueck');
  expect((await call('cons/status', { slug: 'zurueck', status: 'active' }, admin)).status).toBe(200);
  await autoArchive(E);
  expect((await row('zurueck')).status).toBe('active');
  expect((await call('c/zurueck/board')).status).toBe(200);
});

it('Con-Einstellungen: Admin verschiebt das Ende einer fälligen, noch nicht umgestellten Con, danach aktiv', async () => {
  await old('speichern');
  const con = { name: 'speichern', startTime: '10:00', endTime: '12:00' };
  // noch in der Vergangenheit: gespeichert wird, „archived“ schreibt aber nur der Wartungslauf
  expect((await call('c/speichern/orga/settings', { ...con, subtitle: 'neu', firstDay: day(-12), lastDay: day(-10) }, admin)).status).toBe(200);
  expect(await row('speichern')).toMatchObject({ status: 'active', archived_ms: null });
  // ohne Admin bleibt sie zu
  expect((await call('c/speichern/orga/settings', { ...con, firstDay: day(3), lastDay: day(5) })).status).toBe(410);
  const r = await call('c/speichern/orga/settings', { ...con, firstDay: day(3), lastDay: day(5) }, admin);
  expect(r.data.error).toBeUndefined();
  expect(r.data.con.status).toBe('active');
  expect(await row('speichern')).toMatchObject({ status: 'active', archived_ms: null });
  await autoArchive(E);
  expect((await call('c/speichern/board')).status).toBe(200);
  // wirklich archiviert (vom Wartungslauf oder von Hand): weiter nur ansehen
  await call('cons/status', { slug: 'speichern', status: 'archived' }, admin);
  expect((await call('c/speichern/orga/settings', { ...con, firstDay: day(3), lastDay: day(5) }, admin)).status).toBe(409);
});
