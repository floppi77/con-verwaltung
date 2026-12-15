// Einrichtungsassistent (0.59): Einrichtung ohne erste Con, neue Con mit Modulwahl (auch über eine Vorlage hinweg).
import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const settings = async (slug: string) => JSON.parse((await (env as any).DB.prepare('SELECT settings FROM cons WHERE slug = ?').bind(slug).first()).settings || '{}');

it('Einrichtung ohne erste Con; neue Con mit Modulwahl, Vorschau mit Katalog, Vorlage mit und ohne eigene Wahl', async () => {
  // Einrichtung: nur Zugang, keine Con
  const s = await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Ohne Con', username: 'erst', password: 'geheim-genug-123' });
  expect(s.status).toBe(200);
  const T = { token: s.data.token };
  expect((await call('status')).data.setupDone).toBe(true);
  expect((await call('cons', undefined, T)).data.cons).toEqual([]);
  expect((await call('admin/me', undefined, T)).data.admin).toBe(true);

  const base = { firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' };
  // Vorschau ohne Vorlage: Kürzel geprüft, Katalog und „alles an“
  const d = await call('cons', { ...base, name: 'Klein', slug: 'klein', dryRun: true }, T);
  expect(d.status).toBe(200);
  expect(d.data.preview).toBeNull();
  expect(d.data.catalog.length).toBe(22);
  expect(Object.entries(d.data.choice).filter(([, v]) => !v).map(([k]) => k)).toEqual(['rechnung']); // alles an, nur „Rechnungen“ ist standardmäßig aus
  expect((await call('cons', { ...base, name: 'Klein', slug: 'klein', dryRun: true, modules: { pinnwand: false, anmeldung: false } }, T)).status).toBe(400);

  // ohne Modulwahl: alles an wie bisher
  expect((await call('cons', { ...base, name: 'Alles', slug: 'alles' }, T)).status).toBe(201);
  expect((await settings('alles')).modules).toBeUndefined();
  // nur Spieltische: Anmeldung und Essen aus
  const small = { anmeldung: false, essen: false, flohmarkt: false };
  expect((await call('cons', { ...base, name: 'Klein', slug: 'klein', modules: small }, T)).status).toBe(201);
  expect((await settings('klein')).modules).toEqual({ anmeldung: false, essen: false, flohmarkt: false });
  const m = (await call('c/klein/orga/module', undefined, T)).data.active;
  expect(m).toMatchObject({ pinnwand: true, anmeldung: false, zimmer: false, essen: false, selbstversorger: false, flohmarkt: false, chat: true });

  // Vorlage „klein“: ohne eigene Wahl kommen deren Module mit, Vorschau zeigt sie
  const pv = (await call('cons', { ...base, name: 'Kopie', slug: 'kopie', copyFrom: 'klein', dryRun: true }, T)).data;
  expect(pv.choice).toMatchObject({ anmeldung: false, essen: false, pinnwand: true });
  expect((await call('cons', { ...base, name: 'Kopie', slug: 'kopie', copyFrom: 'klein' }, T)).status).toBe(201);
  expect((await settings('kopie')).modules).toEqual({ anmeldung: false, essen: false, flohmarkt: false });
  // mit eigener Wahl gewinnt die – auch „alles an“
  expect((await call('cons', { ...base, name: 'Kopie 2', slug: 'kopie-2', copyFrom: 'klein', modules: { essen: true } }, T)).status).toBe(201);
  expect((await settings('kopie-2')).modules).toBeUndefined();
  expect((await call('cons', { ...base, name: 'Kopie 3', slug: 'kopie-3', copyFrom: 'klein', modules: { programm: false } }, T)).status).toBe(201);
  expect((await settings('kopie-3')).modules).toEqual({ programm: false });
  // Unbekanntes wird ignoriert
  expect((await call('cons', { ...base, name: 'X', slug: 'x-con', modules: { gibtsnicht: false } }, T)).status).toBe(201);
  expect((await settings('x-con')).modules).toBeUndefined();
});
