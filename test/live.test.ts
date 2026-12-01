import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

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
  await new Promise(r => setTimeout(r, 50));
  const rev = (await call('c/live-con/board')).data.rev;
  expect(got[0]).toEqual({ hello: true, rev: 0 });
  expect(got.at(-1).rev).toBe(rev);               // Eröffnen hat ein Signal ausgelöst …
  expect(got.at(-1).board.tables[0].game).toBe('Azul'); // … mit der fertigen Pinnwand
  expect(got.filter(m => 'rev' in m && !m.hello)).toHaveLength(1); // „identify“ nicht (ändert die Pinnwand nicht)
  ws.close();
  expect((await (exports as any).default.fetch('https://example.com/api/c/live-con/live')).status).toBe(426);
});

it('Nachrichten-Hinweis nur an das Gerät des Empfängers', async () => {
  const anna = (await call('c/live-con/identify', { name: 'Anna', pin: '4826' })).data;
  const bert = (await call('c/live-con/identify', { name: 'Bert', pin: '5937' })).data;
  const open = async (persons: string[]) => {
    const res = await (exports as any).default.fetch('https://example.com/api/c/live-con/live', { headers: { upgrade: 'websocket' } });
    const ws = res.webSocket as WebSocket; ws.accept(); const got: string[] = [];
    ws.addEventListener('message', e => { got.push(String(e.data)); });
    ws.send(JSON.stringify({ persons }));
    return { ws, got };
  };
  const a = await open([anna.person.id]), b = await open([bert.person.id]);
  await new Promise(r => setTimeout(r, 50));
  const rev = (await call('c/live-con/board')).data.rev;
  const r = await call('c/live-con/dm', { toId: anna.person.id, text: 'Hallo Anna' }, { 'x-person': bert.token });
  expect(r.status).toBe(201);
  await new Promise(r => setTimeout(r, 50));
  expect(a.got).toContain('{"inbox":true}');
  expect(b.got).not.toContain('{"inbox":true}');
  expect((await call('c/live-con/board')).data.rev).toBe(rev); // Pinnwand unverändert, kein Signal an alle
  a.ws.close(); b.ws.close();
});
