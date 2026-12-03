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
  // Standard: alle drei eingebauten, Fillergames mit 1 Std. und 6 Plätzen
  const b0 = (await call(C + 'board')).data.con.quickPicks;
  expect(b0.map((p: any) => p.title)).toEqual(['Kneipenquiz', 'Blood on the Clocktower', 'Fillergames']);
  expect(b0[2]).toMatchObject({ icon: '🃏', durationMin: 60, maxPlayers: 6, description: 'Kleine Spiele, während auf andere Mitspieler gewartet wird.' });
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
  expect((await call(C + 'orga/schnellauswahl', { builtins: {}, custom: [{ title: 'X', icon: '🎲', durationMin: 60, maxPlayers: 99 }] }, O)).status).toBe(400);
  expect((await call(C + 'orga/schnellauswahl', { builtins: {}, custom: [{ title: 'Pub-Quiz', icon: '🎲', durationMin: 60, maxPlayers: 4 }] }, O)).status).toBe(400);
  // Quiz aus, eigenes Turnier dazu
  const s = await call(C + 'orga/schnellauswahl', { builtins: { quiz: false, botc: true, filler: true },
    custom: [{ title: 'Turnier: Carcassonne', icon: '🏰', durationMin: 180, maxPlayers: 8, description: 'K.-o.-Runden', hostPlays: false }] }, O);
  expect(s.status).toBe(200);
  const b1 = (await call(C + 'board')).data.con.quickPicks;
  expect(b1.map((p: any) => p.title)).toEqual(['Blood on the Clocktower', 'Fillergames', 'Turnier: Carcassonne']);
  expect(b1[2]).toMatchObject({ icon: '🏰', durationMin: 180, maxPlayers: 8, description: 'K.-o.-Runden', hostPlays: false });
  // „Neue Con aus Vorlage“ übernimmt die Schnellauswahl
  await call('cons', { name: 'Schnell 2', slug: 'schnell-2', firstDay: day(40), lastDay: day(41), startTime: '10:00', endTime: '18:00', status: 'active', copyFrom: 'schnell' }, T);
  expect((await call('c/schnell-2/board')).data.con.quickPicks.map((p: any) => p.title)).toEqual(['Blood on the Clocktower', 'Fillergames', 'Turnier: Carcassonne']);
});
