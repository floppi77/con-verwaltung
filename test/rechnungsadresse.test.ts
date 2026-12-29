// Rechnungsadresse einer Anmeldung durch Admins nachtragen, ändern, entfernen – Orga-Helfer sehen und ändern sie nicht.
import { env as rawEnv, exports } from 'cloudflare:workers';
import type { Env } from '../src/env';
import { expect, it } from 'vitest';
const env = rawEnv as unknown as Env;
const call = async (path: string, body?: unknown, o: { token?: string; reg?: string } = {}) => {
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...(o.token ? { authorization: 'Bearer ' + o.token } : {}), ...(o.reg ? { 'x-reg': o.reg } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Rechnungsadresse nachtragen: nur Admins, gleiche Regeln wie im Formular, neue Rechnung übernimmt sie', async () => {
  const T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123', con: { name: 'A', slug: 'adr', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token as string }, C = 'c/adr/';
  await call('cons/status', { slug: 'adr', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'AD', privacyOff: true, dayGuests: true, overnight: false, prices: { dayGuest: 1000 } }, T);
  const token = (await call(C + 'anmeldung', { inviteOk: false, email: 'a@example.invalid', persons: [{ firstName: 'Mia', lastName: 'Muster', stay: 'day', days: [day(30)] }] })).data.token;
  const list = async (o = T) => (await call(C + 'orga/anmeldung/liste', undefined, o)).data, id = (await list()).registrations[0].id, set = (billing: unknown, o = T) => call(C + 'orga/anmeldung/reg/' + id, { billing }, o);
  const adr = { name: 'Mia Muster', company: '', address: 'Musterweg 1\n12345 Musterstadt', vatId: '', reference: '' };
  // Modul aus: weder sichtbar noch änderbar
  expect((await list()).invoicing).toBe(false); expect('billing' in (await list()).registrations[0]).toBe(false); expect((await set(adr)).status).toBe(409);
  await call(C + 'orga/module', { modules: { rechnung: true } }, T);
  expect((await list()).registrations[0].billing).toBeNull();
  const key = (await call(C + 'orga/keys', { label: 'Theke' }, T)).data.key, orga = { token: (await call(C + 'orga/login', { key })).data.token };
  expect((await set(adr, orga)).status).toBe(403); expect((await set(adr, {} as any)).status).toBe(401);
  expect((await set({ ...adr, address: ' ' })).status).toBe(400); expect((await set({ ...adr, name: '' })).status).toBe(400);
  const row = () => env.DB.prepare('SELECT * FROM registrations WHERE id = ?').bind(id).first<Record<string, unknown>>(), before = await row();
  expect((await set(adr)).status).toBe(200);
  expect((await list()).registrations[0].billing).toEqual(adr);
  const after = await row(); for (const k of Object.keys(before!)) if (!['billing', 'updated_ms'].includes(k)) expect([k, after![k]]).toEqual([k, before![k]]); // sonst nichts angefasst
  // Orga-Helfer sehen die Anschrift nicht, die Person selbst schon
  const o = await list(orga as any); expect(o.invoicing).toBe(false); expect(JSON.stringify(o)).not.toContain('Musterweg');
  expect((await call(C + 'anmeldung/meine', undefined, { reg: token })).data.billing).toMatchObject(adr);
  // Protokoll nennt den Vorgang, nicht die Anschrift
  const log = JSON.stringify((await env.DB.prepare('SELECT * FROM audit_log').all()).results); expect(log).toContain('Rechnungsadresse geändert'); expect(log).not.toContain('Musterweg');
  // Auswahl für neue Rechnungen
  await call(C + 'orga/anmeldung/reg/' + id, { status: 'confirmed', notify: false }, T);
  expect((await call(C + 'orga/rechnungen', undefined, T)).data.candidates[0].billing).toEqual(adr);
  expect((await set(null)).status).toBe(200); expect((await list()).registrations[0].billing).toBeNull();
});
