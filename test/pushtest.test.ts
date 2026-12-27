import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; person?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.160' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Push-Test: unbekanntes Gerät wird gemeldet, nur alle 20 Sekunden, nur mit Anmeldung', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Push', slug: 'push', firstDay: day(5), lastDay: day(6), startTime: '10:00', endTime: '18:00' } })).data.token;
  await call('cons/status', { slug: 'push', status: 'active' }, { token: admin });
  const p = (await call('c/push/identify', { name: 'Pia', pin: '6148' })).data.token;
  expect((await call('c/push/push/test', { endpoint: 'https://web.push.apple.com/x' })).status).toBe(401);
  expect((await call('c/push/push/test', { endpoint: 'https://web.push.apple.com/x' }, { person: p })).data).toEqual({ ok: false, registered: false });
  expect((await call('c/push/push/test', { endpoint: 'https://web.push.apple.com/x' }, { person: p })).status).toBe(429);
});
