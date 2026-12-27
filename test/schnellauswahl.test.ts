import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.250' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Schnellauswahl: Kneipenquiz, Clocktower, Fillergames an/aus, eigene Titel mit Symbol und Standardwerten (Orga und Admin)', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Schnell', slug: 'schnell', firstDay: day(10), lastDay: day(12), startTime: '10:00', endTime: '18:00' } })).data.token;
  const T = { token: admin }, C = 'c/schnell/';
  await call('cons/status', { slug: 'schnell', status: 'active' }, T);
  // Standard: alle vier eingebauten, Fillergames und Werwölfe mit Standardwerten
  const b0 = (await call(C + 'board')).data.con.quickPicks;
  expect(b0.map((p: any) => p.title)).toEqual(['Kneipenquiz', 'Blood on the Clocktower', 'Fillergames', 'Werwölfe von Düsterwald']);
  expect(b0[2]).toMatchObject({ icon: '🃏', durationMin: 60, maxPlayers: 6, description: 'Kleine Spiele, während auf andere Mitspieler gewartet wird.' });
  expect(b0[3]).toMatchObject({ label: 'Werwölfe', icon: '🐺', durationMin: 60, maxPlayers: 18, hostPlays: false });
  // nur Orga/Admin
  expect((await call(C + 'orga/schnellauswahl')).status).toBe(401);
  expect((await call(C + 'orga/schnellauswahl', { builtins: { quiz: false } })).status).toBe(401);
  // Orga-Link (Helfer) darf auch
  const key = (await call(C + 'orga/keys', { label: 'Helfer' }, T)).data.key;
  const orga = (await call(C + 'orga/login', { key })).data.token;
  const O = { token: orga };
  const info = (await call(C + 'orga/schnellauswahl', undefined, O)).data;
  expect(info.icons).toContain('🎲');
  // Fehler: unbekanntes Symbol, zu viele Plätze, eingebauter Name
  expect((await call(C + 'orga/schnellauswahl', { builtins: {}, custom: [{ title: 'X', icon: '💩', durationMin: 60, maxPlayers: 4 }] }, O)).status).toBe(400);
  expect((await call(C + 'orga/schnellauswahl', { builtins: {}, custom: [{ title: 'X', icon: '🎲', durationMin: 60, maxPlayers: 101 }] }, O)).status).toBe(400);
  expect((await call(C + 'orga/schnellauswahl', { builtins: {}, custom: [{ title: 'Pub-Quiz', icon: '🎲', durationMin: 60, maxPlayers: 4 }] }, O)).status).toBe(400);
  // Quiz aus, eigenes Turnier dazu
  const s = await call(C + 'orga/schnellauswahl', { builtins: { quiz: false, botc: true, filler: true },
    custom: [{ title: 'Turnier: Carcassonne', icon: '🏰', durationMin: 180, maxPlayers: 8, description: 'K.-o.-Runden', hostPlays: false }] }, O);
  expect(s.status).toBe(200);
  const b1 = (await call(C + 'board')).data.con.quickPicks;
  expect(b1.map((p: any) => p.title)).toEqual(['Blood on the Clocktower', 'Fillergames', 'Werwölfe von Düsterwald', 'Turnier: Carcassonne']);
  expect(b1[3]).toMatchObject({ icon: '🏰', durationMin: 180, maxPlayers: 8, description: 'K.-o.-Runden', hostPlays: false });
  // Werwölfe: einzeln ausschaltbar; ein eigener Eintrag mit demselben Titel ersetzt den eingebauten (kein doppelter Knopf)
  const titles = async () => (await call(C + 'board')).data.con.quickPicks.map((p: any) => p.icon + p.title);
  const carc = { title: 'Turnier: Carcassonne', icon: '🏰', durationMin: 180, maxPlayers: 8, description: 'K.-o.-Runden', hostPlays: false };
  await call(C + 'orga/schnellauswahl', { builtins: { quiz: false, botc: false, filler: false, werwolf: false }, custom: [carc] }, O);
  expect(await titles()).toEqual(['🏰Turnier: Carcassonne']);
  await call(C + 'orga/schnellauswahl', { builtins: { quiz: false, botc: false, filler: false }, custom: [{ ...carc, title: 'Werwölfe von Düsterwald', icon: '🔥' }] }, O);
  expect(await titles()).toEqual(['🔥Werwölfe von Düsterwald']);
  await call(C + 'orga/schnellauswahl', { builtins: { quiz: false }, custom: [carc] }, O);
  // „Neue Con aus Vorlage“ übernimmt die Schnellauswahl
  await call('cons', { name: 'Schnell 2', slug: 'schnell-2', firstDay: day(40), lastDay: day(41), startTime: '10:00', endTime: '18:00', status: 'active', copyFrom: 'schnell' }, T);
  expect((await call('c/schnell-2/board')).data.con.quickPicks.map((p: any) => p.title)).toEqual(['Blood on the Clocktower', 'Fillergames', 'Werwölfe von Düsterwald', 'Turnier: Carcassonne']);
});

it('Eigene Spiele der Schnellauswahl: bis 100 Plätze – auch beim Tisch eröffnen; normale Spiele bleiben bei 30', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' })).data.token, T = { token: admin }, C = 'c/schnell/';
  expect((await call(C + 'orga/schnellauswahl', { builtins: { quiz: true }, custom: [{ title: 'Großes Turnier', icon: '🏰', durationMin: 180, maxPlayers: 64, hostPlays: false }] }, T)).status).toBe(200);
  expect((await call(C + 'orga/schnellauswahl', undefined, T)).data.maxPlayers).toBe(100);
  const person = (await call(C + 'identify', { name: 'Turnierchef', pin: '4826' })).data.token;
  const mk = async (game: string, maxPlayers: number) => {
    const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.251', 'x-person': person };
    const r = await (exports as any).default.fetch('https://example.com/api/' + C + 'tables', { method: 'POST', headers, body: JSON.stringify({ day: day(11), clock: '14:00', game, maxPlayers, hostPlays: false, room: 'Saal' }) });
    return { status: r.status, data: (await r.json()) as any };
  };
  expect((await mk('Großes Turnier', 64)).status).toBe(201);
  const azul = await mk('Azul', 64);
  expect(azul.status).toBe(400);
  expect(azul.data.error).toMatch(/zwischen 1 und 30.*„Quiz“/);
});
