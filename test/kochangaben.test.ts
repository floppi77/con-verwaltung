// Koch- und Bestellangaben: in der Datenauskunft, und beim Löschen mit weg (Anmeldung wie Pinnwand-Person).
import { expect, it } from 'vitest';
import { C, DB, con, day } from './hilfen-anmeldung';
import { call, kochAnmeldung, kostenlos } from './hilfen-konto';

it('Auskunft nennt sie, Löschen entfernt sie', async () => {
  const admin = await con(kostenlos), T = { token: admin };
  const left = async (like: string) => (await DB().prepare('SELECT COUNT(*) AS n FROM cook_entries WHERE who LIKE ?').bind(like).first()).n;
  const liste = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations;

  const reg = await kochAnmeldung(admin);
  const a = await call(C + 'orga/anmeldung/reg/' + (await liste())[0].id + '/auskunft', {}, T);
  expect(a.data.text).toContain('Kartoffelsalat');
  expect((await call(C + 'anmeldung/meine/loeschen', { confirm: 'LÖSCHEN' }, { reg })).data.deleted).toBe(true);
  expect(await left('r:%')).toBe(0);

  await kochAnmeldung(admin, 'Emil', 'emil@example.org');
  expect(await left('r:%')).toBe(1);
  const r = (await liste())[0];
  expect((await call(C + 'orga/anmeldung/reg/' + r.id + '/delete', { confirm: String(r.refNo ?? r.ref_no) }, T)).data.ok).toBe(true);
  expect(await left('r:%')).toBe(0);

  const pid = crypto.randomUUID(); // Person nur auf der Pinnwand (vor der Con ist „identify“ gesperrt)
  await DB().prepare("INSERT INTO people (id, con_id, name, name_key, created_ms) SELECT ?, id, 'Frida', 'frida', ? FROM cons WHERE slug = 'qa-con'").bind(pid, Date.now()).run();
  await DB().prepare("INSERT INTO cook_entries (con_id, day, meal, who, kind, name, text, created_ms) SELECT id, ?, 'mittag', ?, 'kochen', 'Frida', 'Suppe', ? FROM cons WHERE slug = 'qa-con'").bind(day(30), 'p:' + pid, Date.now()).run();
  expect(await left('p:%')).toBe(1);
  expect((await call(C + 'orga/people/' + pid + '/delete', {}, T)).data.ok).toBe(true);
  expect(await left('p:%')).toBe(0);
});
