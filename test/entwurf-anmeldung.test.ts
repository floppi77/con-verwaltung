import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, h: Record<string, string> = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.244', ...h };
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Entwurf: Anmeldeformular laden – Admins sehen es vor dem Veröffentlichen, Gäste nicht', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Test', password: 'geheim-genug-123',
    con: { name: 'Entwurf', slug: 'entwurf', firstDay: day(30), lastDay: day(31), startTime: '14:00', endTime: '13:00' } })).data.token;
  const A = { authorization: 'Bearer ' + admin };
  await call('c/entwurf/orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'EA', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 1500 } }, A);
  expect((await call('cons/status', { slug: 'entwurf', status: 'draft' }, A)).status).toBe(200);
  // Gäste sehen den Entwurf nicht – auch nicht mit falschem Schlüssel
  expect((await call('c/entwurf/anmeldung')).status).toBe(404);
  expect((await call('c/entwurf/anmeldung', undefined, { 'x-cv-orga': 'falsch' })).status).toBe(404);
  // Admin (Anmeldeseite legt den Zugang in x-cv-orga bei): Formular lädt
  const f = await call('c/entwurf/anmeldung', undefined, { 'x-cv-orga': admin });
  expect(f.status).toBe(200);
  expect(f.data.con.name).toBe('Entwurf');
});
