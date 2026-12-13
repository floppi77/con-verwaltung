// Raumplan (Plan 7 Stufe 2): Bild je Raum, Tische platzieren, Plätze bleiben beim Speichern der Listen, Kopieren einer Con.
import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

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
const upload = (C: string, room: string, bytes: Uint8Array | string, token?: string) =>
  fetchApi(C + 'orga/raumplan/bild?raum=' + room + '&w=1200&h=750', { method: 'POST', token, headers: { 'content-type': 'application/octet-stream' }, body: bytes });

it('Raumplan: hochladen, platzieren, Plätze bleiben beim Speichern, Bild einzeln, Löschen, Kopieren', async () => {
  const T = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Plan', slug: 'raumplan', firstDay: day(10), lastDay: day(12), startTime: '14:00', endTime: '15:00' } })).data.token;
  const C = 'c/raumplan/';
  await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Keller' }] }, T);
  await call(C + 'orga/tische', { spots: [{ name: '1', room: 'Saal' }, { name: '2', room: 'Saal' }, { name: '3', room: 'Keller' }] }, T);
  const board = async () => (await call(C + 'board', undefined, T)).data;
  let b = await board();
  const saal = b.rooms.find((r: any) => r.name === 'Saal').id, keller = b.rooms.find((r: any) => r.name === 'Keller').id;
  const sid = (n: string) => b.spots.find((s: any) => s.name === n).id;

  // nur Orga, nur Bilder (kein SVG), nicht zu groß
  expect((await upload(C, saal, PNG)).status).toBe(401);
  expect((await upload(C, saal, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', T)).status).toBe(400);
  expect((await upload(C, saal, new Uint8Array(1_600_000), T)).status).toBe(413);
  const up = await upload(C, saal, PNG, T); expect(up.status, await up.clone().text()).toBe(200);
  b = await board();
  const room = b.rooms.find((r: any) => r.id === saal);
  expect(room).toMatchObject({ planW: 1200, planH: 750 });
  expect(room.planRev).toBeGreaterThan(0);
  expect(JSON.stringify(b)).not.toContain('image');

  // Bild einzeln, ohne Zugang, mit ?v= lange zwischenspeicherbar
  const img = await fetchApi(C + 'raumplan/' + saal + '?v=' + room.planRev);
  expect(img.status).toBe(200);
  expect(img.headers.get('content-type')).toBe('image/png');
  expect(img.headers.get('cache-control')).toMatch(/immutable/);
  expect(new Uint8Array(await img.arrayBuffer())).toEqual(PNG);
  expect((await fetchApi(C + 'raumplan/' + keller)).status).toBe(404);

  // platzieren: nur Tische des Raums
  expect((await call(C + 'orga/raumplan/plaetze', { raum: saal, tische: [{ id: sid('3'), x: 0.5, y: 0.5 }] }, T)).status).toBe(400);
  const pl = await call(C + 'orga/raumplan/plaetze', { raum: saal, tische: [{ id: sid('1'), x: 0.25, y: 0.4 }, { id: sid('2'), x: 1.7, y: 0.6 }] }, T); expect(pl.status, JSON.stringify(pl.data)).toBe(200);
  b = await board();
  expect(b.spots.find((s: any) => s.name === '1')).toMatchObject({ x: 0.25, y: 0.4 });
  expect(b.spots.find((s: any) => s.name === '2')).toMatchObject({ x: 1, y: 0.6 });

  // Tischliste umsortieren und umbenennen: Plätze bleiben; Tisch 2 zieht in den Keller → Platz weg
  await call(C + 'orga/tische', { spots: [{ name: '3', room: 'Keller' }, { name: 'Eins', from: '1', room: 'Saal' }, { name: '2', room: 'Keller' }] }, T);
  b = await board();
  expect(b.spots.find((s: any) => s.name === 'Eins')).toMatchObject({ x: 0.25, y: 0.4 });
  expect(b.spots.find((s: any) => s.name === '2')).toMatchObject({ x: null, y: null });
  // Wiederherstellen dieser Tischliste (Änderungshistorie): „Eins“ heißt wieder „1“ und behält den Platz
  const h = (await call(C + 'orga/historie', undefined, T)).data.entries.find((e: any) => e.action === 'Tischliste gespeichert');
  const wr = await call(C + 'orga/historie/wiederherstellen', { id: h.id, force: true }, T); expect(wr.status, JSON.stringify(wr.data)).toBe(200);
  expect((await board()).spots.find((s: any) => s.name === '1')).toMatchObject({ x: 0.25, y: 0.4 });
  // Raum umbenennen: Plan und Plätze bleiben
  await call(C + 'orga/rooms', { rooms: [{ name: 'Festsaal', from: 'Saal' }, { name: 'Keller' }] }, T);
  b = await board();
  expect(b.rooms.find((r: any) => r.id === saal)).toMatchObject({ name: 'Festsaal', planW: 1200 });
  expect(b.spots.find((s: any) => s.name === '1')).toMatchObject({ room: 'Festsaal', x: 0.25 });

  // Kopieren einer früheren Con: Plan und Plätze kommen mit
  expect((await call('cons', { name: 'Plan 2', slug: 'raumplan-2', firstDay: day(40), lastDay: day(42), startTime: '14:00', endTime: '15:00', copyFrom: 'raumplan' }, T)).status).toBe(201);
  const n = async (sql: string) => (await DB().prepare(sql).first()).n;
  expect(await n("SELECT COUNT(*) AS n FROM room_plans p JOIN cons c ON c.id = p.con_id WHERE c.slug = 'raumplan-2'")).toBe(1);
  expect(await n("SELECT COUNT(*) AS n FROM table_spots s JOIN cons c ON c.id = s.con_id WHERE c.slug = 'raumplan-2' AND s.x IS NOT NULL")).toBe(1);

  // Raum löschen → Plan weg; Plan löschen → Plätze weg
  await upload(C, keller, PNG, T);
  await call(C + 'orga/rooms', { rooms: [{ name: 'Festsaal' }] }, T);
  expect(await n("SELECT COUNT(*) AS n FROM room_plans p JOIN cons c ON c.id = p.con_id WHERE c.slug = 'raumplan'")).toBe(1);
  const lo = await call(C + 'orga/raumplan/loeschen', { raum: saal }, T); expect(lo.status, JSON.stringify(lo.data)).toBe(200);
  expect(await n("SELECT COUNT(*) AS n FROM room_plans p JOIN cons c ON c.id = p.con_id WHERE c.slug = 'raumplan'")).toBe(0);
  expect(await n("SELECT COUNT(*) AS n FROM table_spots s JOIN cons c ON c.id = s.con_id WHERE c.slug = 'raumplan' AND s.x IS NOT NULL")).toBe(0);
});
