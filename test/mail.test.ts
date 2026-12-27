import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { bis } from './hilfen-warten';

const call = async (path: string, body?: unknown, o: { person?: string; token?: string; ip?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '203.0.113.20' };
  if (o.person) headers['x-person'] = o.person;
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('PIN vergessen per E-Mail: gleiche Antwort für alle, Link einmalig, alte Anmeldungen enden', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Mail', slug: 'mail-con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' } })).data.token;
  const C = 'c/mail-con/';
  const anna = (await call(C + 'identify', { name: 'Anna', pin: '4826' })).data.token;
  expect((await call('admin/mail', { url: 'https://evil.example/x', secret: 'x'.repeat(20) }, { token: admin })).data.error).toMatch(/Apps-Scripts/);
  expect((await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, { token: admin })).data.configured).toBe(true);
  const cfg = (await call('admin/mail', undefined, { token: admin })).data;
  expect(cfg).toMatchObject({ configured: true, kind: 'appsscript', perDay: 90, hasSecret: true, url: 'https://script.google.com/macros/s/ABC_def-123/exec' });
  expect(JSON.stringify(cfg)).not.toContain('geheim-geheim'); // Schlüssel kommt nie zurück
  expect((await call(C + 'me/email', { email: 'keine-mail' }, { person: anna })).status).toBe(400);
  expect((await call(C + 'me/email', { email: 'anna@example.org' }, { person: anna })).data.hasEmail).toBe(true);

  const mails: any[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  try {
    const r1 = await call(C + 'pin-reset/request', { name: 'anna' });
    const r2 = await call(C + 'pin-reset/request', { name: 'Gibtsnicht' }, { ip: '203.0.113.21' });
    expect(r1.data.message).toBe(r2.data.message); // verrät nichts
    await bis(() => mails.length >= 1);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ secret: 'geheim-geheim-geheim', to: 'anna@example.org' });
    const token = mails[0].body.match(/#reset=([\w-]+)/)[1];
    expect((await call(C + 'pin-reset/confirm', { token, pin: '1234' })).data.error).toMatch(/zu leicht/);
    const ok = await call(C + 'pin-reset/confirm', { token, pin: '7391' });
    expect(ok.status).toBe(200); expect(ok.data.person.name).toBe('Anna');
    expect((await call(C + 'pin-reset/confirm', { token, pin: '7391' })).data.error).toMatch(/abgelaufen oder wurde schon benutzt/);
    expect((await call(C + 'me', { tokens: [anna, ok.data.token] })).data.people.map((x: any) => x.index)).toEqual([1]); // alte Anmeldung beendet
    expect((await call(C + 'identify', { name: 'Anna', pin: '7391' })).status).toBe(200);
    // Begrenzung je Name: höchstens 3 Mails am Tag
    for (let i = 0; i < 4; i++) await call(C + 'pin-reset/request', { name: 'Anna' }, { ip: '198.51.100.' + i });
    await bis(() => mails.length >= 3);
    expect(mails.length).toBeLessThanOrEqual(3);
    expect((await call('admin/mail/test', { to: 'orga@example.org' }, { token: admin })).status).toBe(200);
  } finally { globalThis.fetch = orig; }
});
