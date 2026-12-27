// Startseite: „Anmelden“ nur, wenn die Anmeldung gerade für alle offen ist (GET /api/cons, Feld signup).
import { env } from 'cloudflare:test';
import { beforeAll, expect, it } from 'vitest';
import { loadRegSettings, loadRegSettingsOf } from '../src/module/anmeldung/registration';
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
it('Leiste oben: Admins erfahren je Con Module und Logo, Besucher nicht', async () => {
  const eine = (r: any) => r.data.cons.find((c: any) => c.slug === 'qa-con');
  const admin = await call('cons', undefined, T), gast = await call('cons');
  expect(eine(admin)).toMatchObject({ signups: true, board: true, logoUrl: '' }); expect(admin.data).toHaveProperty('archiveDeleteMonths');
  expect(eine(gast)).not.toHaveProperty('signups'); expect(eine(gast)).not.toHaveProperty('logoUrl'); expect(gast.data).not.toHaveProperty('archiveDeleteMonths');
});
it('Ohne das Modul Anmeldung gibt es keinen Stand', async () => {
  await setzen({ enabled: true, access: 'all' }); expect(await stand()).toBe('open');
  const r = await call(C + 'orga/module', { modules: { anmeldung: false } }, T); expect(r.status, JSON.stringify(r.data)).toBe(200);
  expect(await stand()).toBeNull();
  expect((await call('cons', undefined, T)).data.cons.find((c: any) => c.slug === 'qa-con').signups).toBe(false);
});
it('Viele Cons: gleiche Einstellungen wie einzeln gelesen, aber nur eine Abfrage', async () => {
  const DB = (env as any).DB, basis = await DB.prepare("SELECT * FROM cons WHERE slug = 'qa-con'").first(), daten = await DB.prepare('SELECT * FROM reg_settings WHERE con_id = ?').bind(basis.id).first();
  const kopie = (tabelle: string, x: Record<string, unknown>) => DB.prepare(`INSERT OR REPLACE INTO ${tabelle} (${Object.keys(x).join(', ')}) VALUES (${Object.keys(x).map(() => '?').join(', ')})`).bind(...Object.values(x));
  const art = (i: number) => [{ enabled: true, access: 'all' }, { enabled: true, access: 'invite' }, { enabled: false }][i % 3], stmts: any[] = [];
  for (let i = 0; i < 60; i++) {
    stmts.push(kopie('cons', { ...basis, id: 'viele-' + i, slug: 'viele-' + i, name: 'Viele ' + i, status: 'active', settings: '{}' }));
    stmts.push(!(i % 10) ? DB.prepare('DELETE FROM reg_settings WHERE con_id = ?').bind('viele-' + i) : kopie('reg_settings', { ...daten, con_id: 'viele-' + i, data: i === 7 ? '{kaputt' : JSON.stringify({ ...JSON.parse(daten.data), ...art(i) }) }));
  }
  await DB.batch(stmts);
  let fragen = 0; const zaehlt = { ...(env as any), DB: { prepare: (q: string) => { fragen++; return DB.prepare(q); } } };
  const cons = (await DB.prepare("SELECT * FROM cons WHERE id LIKE 'viele-%'").all()).results, alle = await loadRegSettingsOf(zaehlt, cons);
  expect(fragen).toBe(1); expect(alle.size).toBe(60);
  for (const c of cons) expect(alle.get(c.id), c.id).toEqual(await loadRegSettings(env as any, c));
  expect((await loadRegSettingsOf(zaehlt, [])).size).toBe(0); expect(fragen, 'ohne Con keine Abfrage').toBe(1);
  const liste = (await call('cons')).data.cons, stand = (i: number) => liste.find((c: any) => c.slug === 'viele-' + i).signup;
  expect([stand(3), stand(1), stand(2)]).toEqual(['open', 'invite', 'disabled']);
});
