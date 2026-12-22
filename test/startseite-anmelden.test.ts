// Startseite: „Anmelden“ nur, wenn die Anmeldung gerade für alle offen ist (GET /api/cons, Feld signup).
import { beforeAll, expect, it } from 'vitest';
import { C, call, con } from './hilfen-anmeldung';
let T: { token: string };
const stand = async () => { const r = await call('cons'); expect(r.status).toBe(200); return r.data.cons.find((c: any) => c.slug === 'qa-con')?.signup; };
const setzen = async (s: Record<string, unknown>) => { const r = await call(C + 'orga/anmeldung/einstellungen', s, T); expect(r.status, JSON.stringify(r.data)).toBe(200); };
beforeAll(async () => { T = { token: await con() }; });

it('offen, nur mit Einladung, ausgeschaltet', async () => {
  expect(await stand()).toBe('open');
  await setzen({ enabled: true, access: 'invite' }); expect(await stand()).toBe('invite');
  await setzen({ access: 'all', enabled: false }); expect(await stand()).not.toBe('open');
});
it('Ohne das Modul Anmeldung gibt es keinen Stand', async () => {
  await setzen({ enabled: true, access: 'all' }); expect(await stand()).toBe('open');
  const r = await call(C + 'orga/module', { modules: { anmeldung: false } }, T); expect(r.status, JSON.stringify(r.data)).toBe(200);
  expect(await stand()).toBeNull();
});
