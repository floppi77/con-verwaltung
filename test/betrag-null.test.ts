/* Anmeldungen über 0: Der Preis kam erst nach der Anmeldung. Admins rechnen nach oder lassen die 0 bewusst stehen. */
import { expect, it } from 'vitest';
import { C, anmelden, call, con, gast } from './hilfen-anmeldung';

it('fehlender Preis: Warnung, Nachrechnen, bewusst bei 0 lassen', async () => {
  const admin = await con({ prices: { dayGuest: 0 }, admission: 'auto' }), A = { token: admin };
  const list = async () => (await call(C + 'orga/anmeldung/liste', undefined, A)).data;
  const preis = (dayGuest: number) => call(C + 'orga/anmeldung/einstellungen', { prices: { dayGuest } }, A);
  expect((await call(C + 'orga/anmeldung', undefined, A)).data.warnings.join(' ')).toMatch(/Preis für die Teilnahme steht noch auf 0/);
  for (const [m, p] of [['a', [gast('Anna'), gast('Bert')]], ['b', [gast('Cem')]], ['c', [gast('Dora')]], ['h', [gast('Hilde')]]] as const) await anmelden(m + '@example.org', [...p]);
  let l = await list(); const id = (m: string) => l.registrations.find((r: any) => r.email === m + '@example.org').id;
  expect(l.unpriced).toEqual([]); // ohne Preis gibt es nichts nachzurechnen
  await call(C + 'orga/anmeldung/reg/' + id('b'), { paid: true }, A); // „bezahlt“ bei 0
  await call(C + 'orga/anmeldung/reg/' + id('h'), { helper: true }, A);

  expect((await preis(14900)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung', undefined, A)).data.warnings.join(' ')).not.toMatch(/Teilnahme steht noch auf 0/);
  l = await list();
  expect(Object.fromEntries(l.unpriced.map((x: any) => [x.id, x.now]))).toEqual({ [id('a')]: 29800, [id('b')]: 14900, [id('c')]: 14900 }); // Helfer fehlt

  const R = C + 'orga/anmeldung/nachrechnen';
  expect((await call(R, { ids: [id('a')] })).status).toBeGreaterThanOrEqual(401);
  const orga = (await call(C + 'orga/keys', { label: 'Test' }, A)).data, key = String(orga.key ?? orga.link ?? '').replace(/^.*admin=/, '');
  if (key) expect((await call(R, { ids: [id('a')] }, { headers: { 'x-admin': key } })).status).toBeGreaterThanOrEqual(401);
  expect((await call(R, { ids: [] }, A)).status).toBe(400);
  expect((await call(R, { ids: [id('c')], keep: true }, A)).data).toMatchObject({ count: 1, sum: 0 });
  expect((await call(R, { ids: [id('a'), id('b'), id('c'), id('h')] }, A)).data).toMatchObject({ count: 2, sum: 44700 });
  expect((await call(R, { ids: [id('a'), id('b')] }, A)).data.count).toBe(0); // zweites Mal: nichts mehr zu tun

  l = await list(); const reg = (m: string) => l.registrations.find((r: any) => r.id === id(m));
  expect(l.unpriced).toEqual([]);
  expect(reg('a')).toMatchObject({ amount: 29800, paidMs: null });
  expect(reg('b')).toMatchObject({ amount: 14900, paidAmount: 0, open: 14900 }); // eingegangen ist nichts
  expect(reg('c').amount).toBe(0); expect(reg('h').amount).toBe(0);
  expect(l.summary.money).toMatchObject({ due: 44700, paid: 0, open: 44700 });
});
