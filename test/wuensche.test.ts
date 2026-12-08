import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

type Opt = { token?: string; person?: string };
const call = async (path: string, body?: unknown, o: Opt = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = () => (env as any).DB;
let admin = '';

it('Hinweise zur Partie: bis 1500 Zeichen (Tisch und Schnellauswahl), darüber abgelehnt', async () => {
  admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Lang', slug: 'lang', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' } })).data.token;
  await call('cons/status', { slug: 'lang', status: 'active' }, { token: admin });
  const C = 'c/lang/', anna = (await call(C + 'identify', { name: 'Anna', pin: '4826' })).data.token;
  const text = 'Rollenspielrunde: ' + 'Abenteuer im Nebelwald, Charaktere werden gestellt. '.repeat(28);
  expect([...text].length).toBeGreaterThan(1400);
  const t = await call(C + 'tables', { day: day(1), clock: '14:00', game: 'Cthulhu', room: 'Saal', maxPlayers: 5, hostPlays: true, description: text }, { person: anna });
  expect(t.status).toBe(201);
  expect((await DB().prepare('SELECT description FROM game_tables WHERE id = ?').bind(t.data.id).first()).description).toBe(text.trim());
  const tooLong = await call(C + 'tables', { day: day(1), clock: '16:00', game: 'Heat', room: 'Saal', maxPlayers: 4, hostPlays: true, description: 'x'.repeat(1501) }, { person: anna });
  expect(tooLong.status).toBe(400);
});

it('Geschlecht und Rauchen abfragen: abschaltbar (nur Admins), dann ohne Pflicht und ohne Speichern', async () => {
  const T = { token: admin }, C = 'c/sparsam/';
  expect((await call('cons', { name: 'Sparsam', slug: 'sparsam', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' }, T)).status).toBeLessThan(300);
  await call('cons/status', { slug: 'sparsam', status: 'active' }, T);
  const base = { enabled: true, refPrefix: 'SP', dayGuests: false, overnight: true, roomChoice: false, admission: 'auto', prices: { night: 2000 } };
  await call(C + 'orga/anmeldung/einstellungen', base, T);
  const night = { stay: 'night', days: [day(30)] };
  const signup = (mail: string, p: Record<string, unknown>) => call(C + 'anmeldung', { inviteOk: false, email: mail, persons: [{ firstName: 'Nora', lastName: mail.slice(0, 3), ...night, ...p }] });
  // Standard: Geschlecht Pflicht, Rauchen wird gespeichert; das Formular fragt beides ab
  let f = (await call(C + 'anmeldung')).data;
  expect(f).toMatchObject({ askGender: true, askSmoker: true });
  expect((await signup('ohne@example.org', {})).status).toBe(400);
  expect((await signup('mit@example.org', { gender: 'w', smoker: 'nein' })).status).toBe(201);
  // Orga-Link darf nicht umschalten, Admin schon
  const key = (await call(C + 'orga/keys', { label: 'Theke' }, T)).data.key;
  const orga = (await call(C + 'orga/login', { key })).data.token;
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, askGender: false }, { token: orga })).status).toBe(403);
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, askSmoker: false }, { token: orga })).status).toBe(403);
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, askGender: false, askSmoker: false }, T)).status).toBe(200);
  f = (await call(C + 'anmeldung')).data;
  expect(f).toMatchObject({ askGender: false, askSmoker: false });
  // aus: keine Pflicht, mitgeschickte Angaben werden nicht gespeichert
  expect((await signup('aus@example.org', {})).status).toBe(201);
  expect((await signup('trotzdem@example.org', { gender: 'm', smoker: 'ja' })).status).toBe(201);
  const rows = await DB().prepare("SELECT r.email, p.gender, p.smoker FROM registrants p JOIN registrations r ON r.id = p.registration_id ORDER BY r.email").all();
  const by = Object.fromEntries(rows.results.map((x: any) => [x.email, x.gender + '|' + x.smoker]));
  expect(by['aus@example.org']).toBe('|');
  expect(by['trotzdem@example.org']).toBe('|');
  expect(by['mit@example.org']).toBe('w|nein'); // schon Gespeichertes bleibt
  // Verwaltung bekommt die Schalter mit
  expect((await call(C + 'orga/anmeldung/liste', undefined, T)).data).toMatchObject({ askGender: false, askSmoker: false });
});

it('Dauerspiele: über mehrere Tage, nur Orga (oder alle, wenn freigegeben), Ende im Rahmen der Con', async () => {
  const T = { token: admin }, C = 'c/lang/';
  const anna = (await call(C + 'identify', { name: 'Anna', pin: '4826' })).data.token;
  const bingo = { day: day(0), clock: '18:00', game: 'Kennenlern-Bingo', room: 'Saal', maxPlayers: 30, hostPlays: false, multiDay: true, untilDay: day(2), untilClock: '12:00' };
  // Person ohne Freigabe: nein; Orga: ja
  expect((await call(C + 'tables', bingo, { person: anna })).status).toBe(403);
  const r = await call(C + 'tables', bingo, { person: anna, token: admin });
  expect(r.status).toBe(201);
  let t = (await call(C + 'board')).data.tables.find((x: any) => x.id === r.data.id);
  expect(t).toMatchObject({ multiDay: true, day: day(0), untilDay: day(2), untilClock: '12:00' });
  expect(t.endMs - t.startMs).toBe(t.durationMin * 60e3);
  expect(t.durationMin).toBeGreaterThan(24 * 60);
  // Ende vor dem Beginn oder nach der Con: abgelehnt
  expect((await call(C + 'tables', { ...bingo, untilDay: day(-1) }, { person: anna, token: admin })).status).toBe(400);
  expect((await call(C + 'tables', { ...bingo, untilDay: day(2), untilClock: '23:30' }, { person: anna, token: admin })).status).toBe(400);
  // freigegeben: alle dürfen
  const base = { name: 'Lang', subtitle: '', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' };
  expect((await call(C + 'orga/settings', { ...base, tableFields: { multiDayAll: true } }, T)).status).toBe(200);
  expect((await call(C + 'tables', { ...bingo, game: 'Schnitzeljagd' }, { person: anna })).status).toBe(201);
  // Bearbeiten: wieder normale Partie mit Dauer
  const e = await call(C + 'tables/' + r.data.id + '/edit', { ...bingo, multiDay: false, durationMin: 120 }, { person: anna });
  expect(e.status).toBe(200);
  t = (await call(C + 'board')).data.tables.find((x: any) => x.id === r.data.id);
  expect(t.multiDay).toBeUndefined();
  expect(t.durationMin).toBe(120);
});

it('Wunschspiele: wünschen, mitstimmen, „Bring ich mit“ übernimmt die Stimmen, Entfernen nur selbst oder Orga, Modul abschaltbar', async () => {
  const T = { token: admin }, C = 'c/lang/';
  const id = async (name: string) => (await call(C + 'identify', { name, pin: '5937' })).data.token;
  const bea = await id('Bea'), carl = await id('Carl'), dora = await id('Dora');
  expect((await call(C + 'games/wish', { title: 'Gloomhaven' }, { person: bea })).status).toBe(201);
  expect((await call(C + 'games/interest', { title: 'gloomhaven' }, { person: carl })).data).toMatchObject({ on: true, count: 2 });
  // derselbe Wunsch noch einmal (andere Schreibweise): zählt als Stimme, Wunsch bleibt von Bea
  expect((await call(C + 'games/wish', { title: 'GLOOMHAVEN' }, { person: dora })).status).toBe(201);
  let g = (await call(C + 'games')).data;
  expect(g.wishes).toHaveLength(1);
  expect(g.wishes[0]).toMatchObject({ title: 'Gloomhaven', name: 'Bea' });
  expect(g.interest[g.wishes[0].key]).toBe(3);
  // nur wer ihn eingetragen hat (oder die Orga) entfernt einen Wunsch
  expect((await call(C + 'games/wish', { title: 'Brass' }, { person: carl })).status).toBe(201);
  expect((await call(C + 'games/wish/delete', { title: 'Brass' }, { person: bea })).status).toBe(401);
  expect((await call(C + 'games/wish/delete', { title: 'Brass' }, T)).status).toBe(200);
  // Carl bringt Gloomhaven mit: Wunsch weg, die drei Stimmen hängen jetzt am mitgebrachten Spiel
  expect((await call(C + 'games', { title: 'Gloomhaven' }, { person: carl })).status).toBe(201);
  g = (await call(C + 'games')).data;
  expect(g.wishes).toHaveLength(0);
  expect(g.games.map((x: any) => x.title)).toContain('Gloomhaven');
  expect(Object.values(g.interest)).toContain(3);
  // Wunsch für etwas, das schon jemand mitbringt: Hinweis
  expect((await call(C + 'games/wish', { title: 'Gloomhaven' }, { person: dora })).status).toBe(409);
  // Modul aus: Wünsche nicht erreichbar und nicht in der Liste
  expect((await call(C + 'orga/module', { modules: { wunschspiele: false } }, T)).status).toBe(200);
  expect((await call(C + 'games/wish', { title: 'Brass' }, { person: dora })).status).toBe(404);
  expect((await call(C + 'games')).data.wishes).toEqual([]);
});
