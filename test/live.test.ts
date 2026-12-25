import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { bis } from './hilfen-warten';

const call = async (path: string, body?: unknown, h: Record<string, string> = {}) => {
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...h }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Live-Verbindung meldet jede Änderung sofort', async () => {
  await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Live', slug: 'live-con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' } });
  const res = await (exports as any).default.fetch('https://example.com/api/c/live-con/live?rev=0', { headers: { upgrade: 'websocket' } });
  expect(res.status).toBe(101);
  const ws = res.webSocket as WebSocket;
  ws.accept();
  const got: any[] = [];
  ws.addEventListener('message', e => { got.push(JSON.parse(String(e.data))); });
  const anna = (await call('c/live-con/identify', { name: 'Anna', pin: '4826' })).data.token;
  await call('c/live-con/tables', { day: day(1), clock: '14:00', game: 'Azul', room: 'Saal', maxPlayers: 4, hostPlays: true }, { 'x-person': anna });
  await bis(() => got.some(m => m.board));
  const rev = (await call('c/live-con/board')).data.rev;
  expect(got[0]).toEqual({ hello: true, rev: 0 });
  expect(got.at(-1).rev).toBe(rev);               // Eröffnen hat ein Signal ausgelöst …
  expect(got.at(-1).board.tables[0].game).toBe('Azul'); // … mit der fertigen Pinnwand
  expect(got.filter(m => 'rev' in m && !m.hello)).toHaveLength(1); // „identify“ nicht (ändert die Pinnwand nicht)
  ws.close();
  // Wer sich danach verbindet, erfährt den aktuellen Stand gleich – sonst fehlte eine Änderung zwischen Abruf und Verbinden
  const late = (await (exports as any).default.fetch('https://example.com/api/c/live-con/live', { headers: { upgrade: 'websocket' } })).webSocket as WebSocket, first: any[] = [];
  late.accept(); late.addEventListener('message', e => { first.push(JSON.parse(String(e.data))); }); await bis(() => first.length);
  expect(rev).toBeGreaterThan(0); expect(first[0]).toEqual({ hello: true, rev }); late.close();
  expect((await (exports as any).default.fetch('https://example.com/api/c/live-con/live')).status).toBe(426);
});

it('Nachrichten-Hinweis nur an das Gerät des Empfängers', async () => {
  const anna = (await call('c/live-con/identify', { name: 'Anna', pin: '4826' })).data;
  const bert = (await call('c/live-con/identify', { name: 'Bert', pin: '5937' })).data;
  const open = async (persons: string[]) => {
    const res = await (exports as any).default.fetch('https://example.com/api/c/live-con/live', { headers: { upgrade: 'websocket' } });
    const ws = res.webSocket as WebSocket; ws.accept(); const got: string[] = [];
    ws.addEventListener('message', e => { got.push(String(e.data)); });
    ws.send(JSON.stringify({ auth: { persons } }));
    return { ws, got };
  };
  const a = await open([anna.token]), b = await open([bert.token]);
  await new Promise(r => setTimeout(r, 50));
  const rev = (await call('c/live-con/board')).data.rev;
  const r = await call('c/live-con/dm', { toId: anna.person.id, text: 'Hallo Anna' }, { 'x-person': bert.token });
  expect(r.status).toBe(201);
  await bis(() => a.got.includes('{"inbox":true}'));
  expect(a.got).toContain('{"inbox":true}');
  expect(b.got).not.toContain('{"inbox":true}');
  expect((await call('c/live-con/board')).data.rev).toBe(rev); // Pinnwand unverändert, kein Signal an alle
  a.ws.close(); b.ws.close();
});

it('Geschlossene Pinnwand: Live-Daten nur an Geräte mit Zugang; Zugang weg → Verbindung wird neu geprüft', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
  const anna = (await call('c/live-con/identify', { name: 'Anna', pin: '4826' })).data.token;
  const open = async (tok = '') => {
    const res = await (exports as any).default.fetch('https://example.com/api/c/live-con/live?rev=0', { headers: { upgrade: 'websocket' } });
    if (res.status !== 101) return { status: res.status } as any;
    const ws = res.webSocket as WebSocket; ws.accept(); const got: any[] = [], closed: number[] = [];
    ws.addEventListener('message', e => { got.push(JSON.parse(String(e.data))); });
    ws.addEventListener('close', e => { closed.push(e.code); });
    if (tok) ws.send(JSON.stringify({ auth: { persons: [tok] } }));
    return { status: 101, ws, got, closed };
  };
  // noch offen: jedes Gerät verbindet sich, auch ohne Anmeldung
  const anon = await open(), withAnna = await open(anna);
  expect(anon.status).toBe(101);
  // Pinnwand geht zu – das Gerät ohne Anmeldung bekommt nur noch „es gibt Neues“, keine Inhalte
  const reg = (enabled: boolean) => call('c/live-con/orga/anmeldung/einstellungen', { enabled, dayGuests: true, overnight: false, meals: { offered: false }, admission: 'auto', prices: { dayGuest: 0 } }, { authorization: 'Bearer ' + admin });
  expect((await reg(true)).status).toBe(200); // Anmeldung offen → Pinnwand automatisch nur für Angemeldete
  await new Promise(r => setTimeout(r, 50));
  await call('c/live-con/tables', { day: day(1), clock: '16:00', game: 'Carcassonne', room: 'Saal', maxPlayers: 4, hostPlays: true }, { 'x-person': anna });
  await new Promise(r => setTimeout(r, 1100)); // höchstens ein Live-Signal pro Sekunde
  const last = (g: any[]) => g.filter(m => !m.hello).at(-1); await bis(() => last(withAnna.got)?.board?.tables.some((t: any) => t.game === 'Carcassonne') && last(anon.got));
  expect(last(anon.got).board).toBeUndefined();
  expect(typeof last(anon.got).rev).toBe('number');
  expect(last(withAnna.got).board.tables.some((t: any) => t.game === 'Carcassonne')).toBe(true);
  // neue Verbindungen bei geschlossener Pinnwand: ohne Anmeldung kommt nichts an, mit falscher ist gleich Schluss, mit gültiger alles
  const still = await open(), fake = await open('f'.repeat(43)), again = await open(anna);
  await bis(() => fake.closed.length); expect(fake.closed).toEqual([4003]);
  await bis(() => again.got.length > 1); expect(again.got[1]).toEqual({ rev: (await call('c/live-con/board', undefined, { 'x-viewer': anna })).data.rev }); // nach der Anmeldung: aktueller Stand
  await new Promise(r => setTimeout(r, 1100));
  await call('c/live-con/tables', { day: day(1), clock: '18:00', game: 'Heat', room: 'Saal', maxPlayers: 4, hostPlays: true }, { 'x-person': anna });
  await bis(() => last(again.got)?.board?.tables.some((t: any) => t.game === 'Heat'));
  expect(still.got).toEqual([{ hello: true, rev: 0 }]); expect(fake.got).toEqual([{ hello: true, rev: 0 }]);
  // Zugang weg (Orga löscht die PIN): alle Verbindungen werden geschlossen und prüfen neu
  const pid = (await call('c/live-con/people', undefined, { 'x-person': anna })).data.people.find((p: any) => p.name === 'Anna').id;
  expect((await call('c/live-con/orga/people/' + pid + '/remove-pin', {}, { authorization: 'Bearer ' + admin })).status).toBe(200);
  await bis(() => withAnna.closed.includes(4001));
  expect(withAnna.closed).toContain(4001);
  const gone = await open(anna); await bis(() => gone.closed.length); expect(gone.closed).toEqual([4003]);
  await reg(false);
});

it('Viele Änderungen auf einmal: Die Pinnwand wird je Aussendung nur einmal zusammengestellt', async () => {
  const anna = (await call('c/live-con/identify', { name: 'Anna', pin: '7391' })).data.token || (await call('c/live-con/identify', { name: 'Cleo', pin: '7391' })).data.token;
  const res = await (exports as any).default.fetch('https://example.com/api/c/live-con/live', { headers: { upgrade: 'websocket' } });
  const ws = res.webSocket as WebSocket, got: any[] = []; ws.accept(); ws.addEventListener('message', e => { got.push(JSON.parse(String(e.data))); });
  await new Promise(r => setTimeout(r, 1100));
  const all = await Promise.all(Array.from({ length: 12 }, (_, i) => call('c/live-con/tables', { day: day(1), clock: '10:00', game: 'Spiel ' + i, room: 'Saal', maxPlayers: 4, hostPlays: false }, { 'x-person': anna })));
  const ok = all.filter(r => r.status < 300).length; expect(ok).toBeGreaterThan(1);
  await bis(() => got.at(-1)?.board?.tables.filter((t: any) => /^Spiel /.test(t.game)).length === ok); // der letzte Stand kommt vollständig an
  expect(got.filter(m => m.board).length).toBeLessThanOrEqual(4);
  ws.close();
});
