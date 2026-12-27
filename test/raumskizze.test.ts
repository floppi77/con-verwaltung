// Raumskizze (0.57): Skizze als Daten zum hochgeladenen Bild – prüfen, speichern, lesen, beim neuen Bild verwerfen, beim Kopieren mitnehmen.
import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { cleanSketch } from '../src/module/pinnwand/raumplan';

const fetchApi = (path: string, init: RequestInit & { token?: string } = {}) => {
  const headers: Record<string, string> = { 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)), ...(init.headers as Record<string, string> || {}) };
  if (init.token) headers.authorization = 'Bearer ' + init.token;
  return (exports as any).default.fetch('https://example.com/api/' + path, { ...init, headers });
};
const call = async (path: string, body?: unknown, token?: string) => {
  const r = await fetchApi(path, { method: body === undefined ? 'GET' : 'POST', token, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = () => (env as any).DB;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 1, 2, 3, 4]);
const upload = (C: string, room: string, token?: string) =>
  fetchApi(C + 'orga/raumplan/bild?raum=' + room + '&w=1600&h=1000', { method: 'POST', token, headers: { 'content-type': 'application/octet-stream' }, body: PNG });

it('cleanSketch: nur bekannte Formen, Teile und Felder; Zahlen begrenzt', () => {
  const s = cleanSketch({ room: { shape: 'stern', w: 500, h: 1, corner: 'xx', evil: 1 }, items: [
    { t: 'table', x: 1, y: 2, w: 1.6, h: 0.9, spot: 'kein-uuid', label: 'x'.repeat(99), seats: 99, round: 'ja', onclick: 'böse' },
    { t: 'box', x: 1, y: 1, w: 0.6, h: 3, label: 'Spiele\nregal', vertical: true },
    { t: 'door', x: 1, y: 7, w: 1, h: 0.2, flip: true },
  ] }) as any;
  expect(s.room).toEqual({ shape: 'rect', w: 100, h: 2, corner: 'ne', cutW: 0, cutH: 0, inL: 0, inR: 0, apex: 0, flip: false });
  expect((cleanSketch({ room: { shape: 'tri', w: 8, h: 6, apex: 3, flip: true } }) as any).room).toMatchObject({ shape: 'tri', apex: 3, flip: true });
  expect((cleanSketch({ room: { shape: 'trap', w: 8, h: 6, inL: 2, inR: 1.5 } }) as any).room).toMatchObject({ shape: 'trap', inL: 2, inR: 1.5, flip: false });
  expect(s.items[0]).toEqual({ t: 'table', x: 1, y: 2, w: 1.6, h: 0.9, spot: '', label: 'x'.repeat(40), round: false, seats: 24 });
  expect(s.items[1]).toMatchObject({ t: 'box', label: 'Spiele regal', vertical: true });
  expect(s.items[2]).toEqual({ t: 'door', x: 1, y: 7, w: 1, h: 0.2, flip: true });
  expect(() => cleanSketch({ room: {}, items: [{ t: 'kanone' }] })).toThrow();
  expect(() => cleanSketch({ room: { w: 'abc', h: 5 } })).toThrow();
  expect(() => cleanSketch({ room: { w: 5, h: 5 }, items: Array(301).fill({ t: 'text', x: 1, y: 1, w: 1, h: 1 }) })).toThrow();
  expect(() => cleanSketch(null)).toThrow();
});

it('Raumskizze: speichern nur mit Bild und nur als Orga, lesen, neues Bild verwirft sie, Kopie nimmt sie mit', async () => {
  const T = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Skizze', slug: 'skizze', firstDay: day(10), lastDay: day(12), startTime: '14:00', endTime: '15:00' } })).data.token;
  const C = 'c/skizze/';
  await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }] }, T);
  await call(C + 'orga/tische', { spots: [{ name: '1', room: 'Saal' }] }, T);
  let b = (await call(C + 'board', undefined, T)).data;
  const saal = b.rooms.find((r: any) => r.name === 'Saal').id, spot = b.spots[0].id;
  const sketch = { v: 1, room: { shape: 'L', w: 10, h: 6, corner: 'se', cutW: 3, cutH: 2 }, items: [
    { t: 'table', spot, label: '1', seats: 6, x: 3, y: 2, w: 1.8, h: 0.9 },
    { t: 'box', label: 'Spieleregal', vertical: true, x: 0.4, y: 3, w: 0.6, h: 3 },
    { t: 'window', x: 5, y: 0, w: 2, h: 0.2 } ] };

  // ohne Anmeldung nicht; ohne Bild 409
  expect((await call(C + 'orga/raumplan/skizze', { raum: saal, sketch })).status).toBe(401);
  expect((await call(C + 'orga/raumplan/skizze?raum=' + saal)).status).toBe(401);
  const early = await call(C + 'orga/raumplan/skizze', { raum: saal, sketch }, T);
  expect(early.status).toBe(409);
  expect(early.data.error).toContain('Bild der Skizze');

  // Bild, dann Skizze
  expect((await upload(C, saal, T)).status).toBe(200);
  const ok = await call(C + 'orga/raumplan/skizze', { raum: saal, sketch }, T);
  expect(ok.status, JSON.stringify(ok.data)).toBe(200);
  const got = (await call(C + 'orga/raumplan/skizze?raum=' + saal, undefined, T)).data.sketch;
  expect(got.room).toMatchObject(sketch.room);
  expect(got.items).toHaveLength(3);
  expect(got.items[0]).toMatchObject({ t: 'table', spot, seats: 6 });
  expect(got.items[1]).toMatchObject({ label: 'Spieleregal', vertical: true });
  b = (await call(C + 'board', undefined, T)).data;
  expect(b.rooms.find((r: any) => r.id === saal).planSketch).toBe(1);
  // die Pinnwand für alle bekommt die Skizze nicht mit (nur das Bild)
  expect(JSON.stringify((await call(C + 'board')).data)).not.toContain('Spieleregal');
  expect((await DB().prepare("SELECT action FROM audit_log WHERE action LIKE 'Raumskizze gespeichert%'").first()).action).toBe('Raumskizze gespeichert: „Saal“');

  // Kopie einer Con nimmt die Skizze mit
  expect((await call('cons', { name: 'Skizze 2', slug: 'skizze-2', firstDay: day(40), lastDay: day(42), startTime: '14:00', endTime: '15:00', copyFrom: 'skizze' }, T)).status).toBe(201);
  const copied = await DB().prepare("SELECT p.sketch FROM room_plans p JOIN cons c ON c.id = p.con_id WHERE c.slug = 'skizze-2'").first();
  expect(JSON.parse(copied.sketch).items[1].label).toBe('Spieleregal');

  // ein hochgeladenes Bild ersetzt die Skizze
  expect((await upload(C, saal, T)).status).toBe(200);
  expect((await call(C + 'orga/raumplan/skizze?raum=' + saal, undefined, T)).data.sketch).toBeNull();
  b = (await call(C + 'board', undefined, T)).data;
  expect(b.rooms.find((r: any) => r.id === saal).planSketch).toBe(0);
});
