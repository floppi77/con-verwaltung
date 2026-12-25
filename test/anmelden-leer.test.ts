import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, h: Record<string, string> = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.77', ...h };
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};

it('Leer abgeschicktes Passwort ist kein Fehlversuch: Admin und Teilnehmende werden davon nicht gesperrt', async () => {
  const s = await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Leer', password: 'geheim-genug-123',
    con: { name: 'Leer', slug: 'leer', firstDay: '2027-11-25', lastDay: '2027-11-28', startTime: '14:00', endTime: '12:00' } });
  expect(s.status).toBe(200);
  const user = (await call('admin/me', undefined, { authorization: 'Bearer ' + s.data.token })).data.username;
  for (let i = 0; i < 8; i++) for (const password of ['', undefined]) {
    const r = await call('admin/login', { username: user, password });
    expect(r.status).toBe(400); expect(r.data.error).toBe('Bitte das Passwort eingeben.');
  }
  expect((await call('admin/login', { username: user, password: 'geheim-genug-123' })).status).toBe(200);
  // falsche Passwörter zählen weiter und sperren
  for (let i = 0; i < 5; i++) expect((await call('admin/login', { username: user, password: 'falsch-falsch' })).status).toBe(403);
  expect((await call('admin/login', { username: user, password: 'geheim-genug-123' })).status).toBe(429);
  // Teilnehmer-Konto: ebenso
  for (let i = 0; i < 8; i++) expect((await call('c/leer/konto/login', { username: 'anna', password: '' })).status).toBe(400);
  expect((await call('c/leer/konto/login', { username: 'anna', password: 'falsch-falsch' })).status).toBe(403);
});
