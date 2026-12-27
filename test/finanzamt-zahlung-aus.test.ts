// „Preise & Zahlung“ aus: Auch die Finanzübersicht zählt keine offenen Beträge mehr.
import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { collect } from '../src/finanzamt';
import { anmelden, C, call, con, DB } from './hilfen-anmeldung';

it('Zahlung aus: Überblick und Finanzübersicht sind sich einig, dass nichts offen ist', async () => {
  const T = { token: await con({ admission: 'auto' }) };
  const a = await anmelden('anna@example.org');
  expect(a.data.status, JSON.stringify(a.data)).toBe('confirmed');
  const conId = (await DB().prepare("SELECT id FROM cons WHERE slug = 'qa-con'").first()).id;
  const sum = async () => (await collect(env as any, conId) as any).sum;
  const vor = await sum();
  expect(vor, 'Kontrolle: 25 € offen').toMatchObject({ openCount: 1, open: 2500 });
  const m = await call(C + 'orga/module', undefined, T);
  const r = await call(C + 'orga/module', { modules: { ...Object.fromEntries(Object.entries(m.data.modules || {}).map(([k, v]: any) => [k, typeof v === 'boolean' ? v : v.on])), zahlung: false } }, T);
  expect(r.status, JSON.stringify(r.data).slice(0, 300)).toBe(200);
  const u = (await call(C + 'orga/ueberblick', undefined, T)).data;
  expect(u.pay, 'Kontrolle: Überblick zeigt keine offene Zahlung').toBeUndefined();
  const n = await sum();
  expect({ openCount: n.openCount, open: n.open }, 'Finanzübersicht').toEqual({ openCount: 0, open: 0 });
});
