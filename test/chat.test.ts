import { exports } from 'cloudflare:workers';
import { beforeAll, expect, it } from 'vitest';

const call = async (path: string, body?: unknown, person?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (person) headers['x-person'] = person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const C = 'c/chat-con/';
let host = '', a = '', b = '', w = '', tid = '';

beforeAll(async () => {
  await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Chat', slug: 'chat-con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' } });
  const id = async (n: string, pin: string) => (await call(C + 'identify', { name: n, pin })).data.token;
  host = await id('Hanna', '4826'); a = await id('Anton', '5937'); b = await id('Berta', '6152'); w = await id('Willi', '7392');
  tid = (await call(C + 'tables', { day: day(1), clock: '14:00', game: 'Azul', room: 'Saal', maxPlayers: 2, hostPlays: true }, host)).data.id;
  await call(C + 'tables/' + tid + '/join', {}, a);
  await call(C + 'tables/' + tid + '/wait', {}, w);
});

it('Tisch-Chat: nur Ersteller und Mitspieler, Warteliste erst nach dem Nachrücken', async () => {
  expect((await call(C + 'tables/' + tid + '/chat', { text: 'Wir starten 10 Minuten später!' }, host)).status).toBe(201);
  expect((await call(C + 'chat/unread', undefined, a)).data.unread[tid]).toBe(1); // Hannas Nachricht ist neu für Anton
  expect((await call(C + 'tables/' + tid + '/chat', { text: 'Passt!' }, a)).status).toBe(201); // Antworten = gelesen
  expect((await call(C + 'chat/unread', undefined, host)).data.unread[tid]).toBe(1);   // Antons Antwort ist neu für Hanna
  expect((await call(C + 'tables/' + tid + '/chat', undefined, b)).status).toBe(403);
  expect((await call(C + 'tables/' + tid + '/chat', undefined, w)).status).toBe(403); // Warteliste liest nicht mit
  const c = (await call(C + 'tables/' + tid + '/chat', undefined, a)).data.messages;
  expect(c.map((m: any) => [m.name, m.host, m.mine, m.text])).toEqual([['Hanna', true, false, 'Wir starten 10 Minuten später!'], ['Anton', false, true, 'Passt!']]);
  expect((await call(C + 'chat/unread', undefined, a)).data.total[tid]).toBe(2);
  await call(C + 'tables/' + tid + '/leave', {}, a);                                    // Willi rückt nach, Anton ist raus
  expect((await call(C + 'tables/' + tid + '/chat', undefined, a)).status).toBe(403);
  expect((await call(C + 'tables/' + tid + '/chat', undefined, w)).data.messages).toHaveLength(2);
});

it('Ersteller ohne Handy ist in der Pinnwand erkennbar', async () => {
  const t2 = (await call(C + 'tables', { day: day(1), clock: '16:00', game: 'Heat', room: 'Saal', maxPlayers: 4, hostPlays: true }, host)).data.id;
  const bd = (await call(C + 'board')).data;
  expect(bd.tables.find((t: any) => t.id === t2).host.manual).toBe(false);
});
