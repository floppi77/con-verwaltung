// Papierkorb: gelöschte Anmeldung vollständig zurückholen, endgültig löschen, Rechte
import { expect, it } from 'vitest';
import { C, con, DB } from './hilfen-anmeldung';
import { call, konten, kostenlos, person } from './hilfen-konto';
const zeilen = async (id: string) => Object.fromEntries(await Promise.all([['registrations', 'id'], ['registrants', 'registration_id'], ['access_mails', 'registration_id']].map(async ([t, k]) => [t, (await DB().prepare(`SELECT * FROM ${t} WHERE ${k} = ? ORDER BY 1`).bind(id).all()).results])));

it('Gelöscht und zurückgeholt: jede Zeile wie vorher, auch Zahlung, Link und Pinnwand-Zugang', async () => {
  const token = await con({ ...kostenlos }), T = { token }, [a] = await konten(token, ['Anna']);
  const r = await call(C + 'anmeldung', { email: 'zurueck@example.org', inviteOk: true, persons: [person('Bea'), person('Cem')], note: 'Hallo' });
  const reg = (await DB().prepare("SELECT id, ref_no FROM registrations WHERE email = 'zurueck@example.org'").first()) as any;
  await DB().prepare('UPDATE registrations SET amount = 4200, paid_ms = 5, paid_amount = 2100 WHERE id = ?').bind(reg.id).run();
  const vorher = await zeilen(reg.id), del = await call(C + 'orga/anmeldung/reg/' + reg.id + '/delete', { confirm: String(reg.ref_no) }, T);
  expect(del.status).toBe(200); expect((await zeilen(reg.id)).registrations).toEqual([]); expect((await call(C + 'anmeldung/meine', undefined, { reg: r.data.token })).status).toBe(404);
  const l = (await call(C + 'orga/anmeldung/papierkorb', undefined, T)).data.items; expect(l).toHaveLength(1); expect(l[0]).toMatchObject({ id: reg.id, persons: 2, byName: 'Admin' }); expect(l[0].label).toMatch(/· Bea/);
  expect(((await DB().prepare('SELECT COUNT(*) AS n FROM payment_records').first()) as any).n).toBe(1); // Nachweis, solange sie weg ist
  const z = await call(C + 'orga/anmeldung/papierkorb/' + reg.id + '/zurueck', {}, T); expect(z.data).toEqual({ ok: true, confirmed: true, newRef: null, roomsFull: 0, warnings: [] });
  expect(await zeilen(reg.id)).toEqual(vorher); expect((await call(C + 'anmeldung/meine', undefined, { reg: r.data.token })).data.persons).toHaveLength(2);
  expect(((await DB().prepare('SELECT COUNT(*) AS n FROM payment_records').first()) as any).n).toBe(0);
  // Pinnwand-Zugang: beim Löschen beendet, danach wieder da
  const annaReg = ((await DB().prepare('SELECT registration_id AS id FROM registrants WHERE person_id = ?').bind(a.personId).first()) as any).id, no = ((await DB().prepare('SELECT ref_no AS n FROM registrations WHERE id = ?').bind(annaReg).first()) as any).n;
  const konto = async () => ((await DB().prepare('SELECT account_id AS a FROM people WHERE id = ?').bind(a.personId).first()) as any).a, k = await konto();
  await call(C + 'orga/anmeldung/reg/' + annaReg + '/delete', { confirm: String(no) }, T); expect(await konto()).toBe('-');
  await call(C + 'orga/anmeldung/papierkorb/' + annaReg + '/zurueck', {}, T); expect(await konto()).toBe(k);
});

it('Nummer wird nicht neu vergeben: Zurückgeholte behalten ihre; zweimal zurückholen und Fremde gehen nicht; endgültig heißt endgültig', async () => {
  const T = { token: (await call('admin/login', { username: 'admin', password: 'geheim-genug-123' })).data.token as string };
  await call(C + 'anmeldung', { email: 'letzte@example.org', inviteOk: false, persons: [person('Dora')] });
  const reg = (await DB().prepare("SELECT id, ref_no FROM registrations WHERE email = 'letzte@example.org'").first()) as any;
  await call(C + 'orga/anmeldung/reg/' + reg.id + '/delete', { confirm: String(reg.ref_no) }, T);
  await call(C + 'anmeldung', { email: 'neue@example.org', inviteOk: false, persons: [person('Emil')] }); // bekommt die nächste Nummer, nicht die der gelöschten (sonst träfe eine späte Zahlung die falsche Person)
  expect((await call(C + 'orga/anmeldung/papierkorb/' + reg.id + '/zurueck', {})).status).toBe(401);
  const zwei = await Promise.all([1, 2].map(() => call(C + 'orga/anmeldung/papierkorb/' + reg.id + '/zurueck', {}, T))); expect(zwei.map(x => x.status).sort()).toEqual([200, 404]);
  expect(zwei.find(x => x.status === 200)!.data.newRef).toBeNull();
  expect((await DB().prepare('SELECT email, ref_no FROM registrations WHERE ref_no >= ? ORDER BY ref_no').bind(reg.ref_no).all()).results).toEqual([{ email: 'letzte@example.org', ref_no: reg.ref_no }, { email: 'neue@example.org', ref_no: reg.ref_no + 1 }]);
  await call(C + 'orga/anmeldung/reg/' + reg.id + '/delete', { confirm: String(reg.ref_no) }, T);
  expect((await call(C + 'orga/anmeldung/papierkorb/' + reg.id + '/loeschen', {}, T)).data.items).toEqual([]);
  expect((await call(C + 'orga/anmeldung/papierkorb/' + reg.id + '/zurueck', {}, T)).status).toBe(404);
  // Selbst gelöscht: gar nicht erst im Papierkorb
  const s = await call(C + 'anmeldung', { email: 'selbst@example.org', inviteOk: false, persons: [person('Fritz')] });
  await call(C + 'anmeldung/meine/loeschen', { confirm: 'LÖSCHEN' }, { reg: s.data.token }); expect((await call(C + 'orga/anmeldung/papierkorb', undefined, T)).data.items).toEqual([]);
});
