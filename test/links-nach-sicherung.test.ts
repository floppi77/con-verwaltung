// Gesperrte Links dürfen durch das Zurückspielen einer älteren Sicherung nicht wieder gelten; nicht gesperrte schon.
import { expect, it } from 'vitest';
import { C, call, con } from './hilfen-anmeldung';

it('Orga- und Küchen-Link: gesperrt bleibt gesperrt, die anderen gelten weiter; vergebene Nummern bleiben vergeben', async () => {
  const T = { token: await con() }, orga = async (label: string) => (await call(C + 'orga/keys', { label }, T)).data.key as string, kueche = async (label: string) => (await call(C + 'orga/kueche/links', { names: false, label }, T)).data.key as string;
  const [o1, o2, k1, k2] = [await orga('Weg'), await orga('Bleibt'), await kueche('Weg'), await kueche('Bleibt')]; for (const k of [o1, o2, k1, k2]) expect(k.length).toBeGreaterThan(20);
  const gilt = async () => [(await call(C + 'orga/login', { key: o1 })).status, (await call(C + 'orga/login', { key: o2 })).status, (await call(C + 'kueche', undefined, { headers: { 'x-kueche': k1 } })).status, (await call(C + 'kueche', undefined, { headers: { 'x-kueche': k2 } })).status];
  expect(await gilt()).toEqual([200, 200, 200, 200]);
  await call('admin/sicherung', {}, T); const id = (await call('admin/sicherung', undefined, T)).data.backups[0].id;
  const links = async (p: string) => { const d = (await call(C + p, undefined, T)).data; return (d.keys || d.links) as { id: string; label: string }[]; };
  expect((await call(C + 'orga/keys/delete', { id: (await links('orga/keys')).find(x => x.label === 'Weg')!.id }, T)).status).toBe(200);
  expect((await call(C + 'orga/kueche/links/delete', { id: (await links('orga/kueche/links')).find(x => x.label === 'Weg')!.id }, T)).status).toBe(200);
  const zu = await gilt(); expect([zu[0] >= 400, zu[1], zu[2], zu[3]]).toEqual([true, 200, 403, 200]);
  const r = await call('admin/sicherung/zurueck', { id, confirm: 'zurück' }, T); expect([r.status, r.data?.error]).toEqual([200, undefined]);
  const danach = await gilt(); expect([danach[0] >= 400, danach[1], danach[2], danach[3]]).toEqual([true, 200, 403, 200]);
});
