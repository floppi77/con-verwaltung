import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, token = '') => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.241' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Name der Con-Verwaltung: nur Admins können ihn ändern, leer geht nicht', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Brettspiel-Con-Verwaltung', password: 'geheim-genug-123',
    con: { name: 'Name', slug: 'name', firstDay: day(10), lastDay: day(11), startTime: '14:00', endTime: '13:00' } })).data.token;
  expect((await call('status')).data.instanceName).toBe('Brettspiel-Con-Verwaltung');
  expect((await call('admin/name', { instanceName: 'Fremd' })).status).toBe(401);
  expect((await call('admin/name', { instanceName: '   ' }, admin)).status).toBe(400);
  expect((await call('admin/name', { instanceName: '  Spieleverein Musterstadt  ' }, admin)).data).toEqual({ instanceName: 'Spieleverein Musterstadt' });
  expect((await call('status')).data.instanceName).toBe('Spieleverein Musterstadt');
});
