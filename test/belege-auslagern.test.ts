// Belege auslagern (Verwaltung › Ausgaben): nur heruntergeladene, unveränderte Dateien der eigenen Con verschwinden
import { env as rawEnv, exports } from 'cloudflare:workers';
import type { Env } from '../src/env';
import { expect, it } from 'vitest';

const env = rawEnv as unknown as Env, E = env as any;
const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? ((await r.json()) as any) : null;
  return { status: r.status, data };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = () => E.DB;

it('Belege auslagern: nur die passenden Dateien verschwinden, Ausgaben und Export bleiben', async () => {
  const setup = async (slug: string, T?: { token: string }) => { const con = { name: 'Con ' + slug, slug, firstDay: day(1), lastDay: day(2), startTime: '10:00', endTime: '17:00' };
    if (T) { expect((await call('cons', con, T)).status).toBeLessThan(300); return T; } return { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123', con })).data.token }; };
  const T = await setup('eins'); await setup('zwei', T);
  const p = 'c/eins/orga/ausgaben', q = 'c/zwei/orga/ausgaben', off = p + '/belege-entfernen';
  for (const c of ['eins', 'zwei']) await call('c/' + c + '/orga/module', { modules: { anmeldung: false, ausgaben: true } }, T);
  const add = async (path: string, number: string, body?: string) => (await call(path, { category: 'food', date: day(-1), number, payee: 'Muster-Markt', note: '', amount: 1000, paidDate: day(-1), base64: body ? btoa('%PDF-1.4\n' + body + '%%EOF') : '' }, T)).data.id;
  const a = await add(p, '1', 'eins'), b = await add(p, '2', 'zwei'), ohne = await add(p, '3'), fremd = await add(q, '1', 'fremd');
  const list = async (path = p) => (await call(path, undefined, T)).data.expenses as any[], hash = async (id: string, path = p) => (await list(path)).find(e => e.id === id).hash;
  const files = () => DB().prepare('SELECT COUNT(*) AS n FROM expense_files').first('n');
  expect((await list()).map(e => [e.id, e.gone]).sort()).toEqual([[a, 0], [b, 0], [ohne, 0]].sort());
  const ha = await hash(a), hf = await hash(fremd, q);
  // Orga darf nicht; unvollständige oder unpassende Angaben entfernen nichts
  const orga = { token: (await call('c/eins/orga/login', { key: (await call('c/eins/orga/keys', { label: 'Team' }, T)).data.key })).data.token };
  expect((await call(off, { confirm: true, items: [{ id: a, hash: ha }] }, orga)).status).toBe(401);
  for (const bad of [{}, { confirm: true }, { confirm: true, items: [] }, { items: [{ id: a, hash: ha }] }, { confirm: true, items: [{ id: a }] }, { confirm: true, items: [{ id: a, hash: "x' OR 1=1" }] }, { confirm: true, items: Array(101).fill({ id: a, hash: ha }) }]) expect((await call(off, bad, T)).status).toBe(400);
  expect((await call(off, { confirm: true, items: [{ id: a, hash: 'f'.repeat(64) }, { id: fremd, hash: hf }] }, T)).status).toBe(409); // falsche Prüfsumme, Beleg einer anderen Con
  expect(await files()).toBe(3);
  // Löschsperre schützt
  const conId = (await call('admin/finanzamt', undefined, T)).data.groups.find((g: any) => g.conName === 'Con eins' || g.name === 'Con eins').conId;
  await call('admin/finanzamt/sperre', { conId, held: true }, T); const held = await call(off, { confirm: true, items: [{ id: a, hash: ha }] }, T); expect(held.status).toBe(409); expect(held.data.error).toContain('Löschsperre'); expect(await files()).toBe(3);
  await call('admin/finanzamt/sperre', { conId, held: false }, T);
  const before = (await call(p, undefined, T)).data.sum, r = await call(off, { confirm: true, items: [{ id: a, hash: ha }] }, T);
  expect(r.data).toEqual({ removed: 1 }); expect(await files()).toBe(2);
  const now = await list(), one = now.find(e => e.id === a); expect(now).toHaveLength(3); expect(one).toMatchObject({ gone: 1, receipt: 'pdf', hash: ha, amount: 1000, number: '1' }); expect(now.find(e => e.id === b).gone).toBe(0); expect(now.find(e => e.id === ohne).gone).toBe(0);
  expect((await call(p, undefined, T)).data.sum).toEqual(before);
  expect((await call(p + '/beleg?id=' + a, undefined, T)).status).toBe(404); expect((await call(p + '/beleg?id=' + b, undefined, T)).status).toBe(200);
  expect((await call(off, { confirm: true, items: [{ id: a, hash: ha }] }, T)).status).toBe(409); // schon entfernt
  // Der Finanz-Export verlangt den ausgelagerten Beleg nicht mehr, nennt ihn aber samt Prüfsumme
  const x = (await call('admin/finanzamt', { conId }, T)).data; expect(x.receipts.map((e: any) => e.id)).toEqual([b]); expect(x.expensesCsv).toContain('ausgelagert'); expect(x.expensesCsv).toContain(ha);
});
