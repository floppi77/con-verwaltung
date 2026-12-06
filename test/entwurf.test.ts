import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, h: Record<string, string> = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.243', ...h };
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Entwurf: Admin kann über die Pinnwand als Person Tische eröffnen (x-cv-orga), Gäste und falsche Schlüssel nicht', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Test', password: 'geheim-genug-123',
    con: { name: 'Entwurf', slug: 'entwurf', firstDay: day(30), lastDay: day(31), startTime: '14:00', endTime: '13:00' } })).data.token;
  const A = { authorization: 'Bearer ' + admin };
  expect((await call('cons/status', { slug: 'entwurf', status: 'draft' }, A)).status).toBe(200);
  const who = { name: 'Anna Ad.', firstName: 'Anna', lastName: 'Admin', pin: '4711' };
  expect((await call('c/entwurf/identify', who)).status).toBe(404);
  expect((await call('c/entwurf/identify', who, { 'x-cv-orga': 'falsch' })).status).toBe(404);
  const id = await call('c/entwurf/identify', who, { 'x-cv-orga': admin });
  expect(id.status).toBe(200);
  // Person-Anfrage mit x-cv-orga zählt nicht als Orga: Orga-Adressen bleiben zu
  expect((await call('c/entwurf/orga/anmeldung/liste', undefined, { 'x-cv-orga': admin })).status).toBe(401);
  // Lesen als Person im Entwurf (z. B. eigene Essen) geht mit x-cv-orga, ohne nicht
  expect((await call('c/entwurf/dm/inbox', undefined, { 'x-person': id.data.token })).status).toBe(404);
  expect((await call('c/entwurf/dm/inbox', undefined, { 'x-person': id.data.token, 'x-cv-orga': admin })).status).not.toBe(404);
});
