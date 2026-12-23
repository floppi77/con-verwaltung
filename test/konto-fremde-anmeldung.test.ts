// Name und E-Mail-Adresse sind kein Ausweis: Über eine fremde Anmeldung kommt niemand auf ein bestehendes Konto.
import { expect, it } from 'vitest';
import { C, con } from './hilfen-anmeldung';
import { call, konten, kostenlos, person } from './hilfen-konto';

const FREMD = '192.0.2.9';
it('„Auf die Pinnwand“ aus der Anmeldung öffnet kein fremdes Konto', async () => {
  const admin = await con(kostenlos), T = { token: admin }, [anna, bert] = await konten(admin, ['Anna', 'Bert']);
  await call(C + 'dm', { toId: anna.personId, text: 'Nur für Anna' }, { person: bert.person });
  const liste = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[];

  // Eve meldet „Anna Test“ mit Annas Adresse als Begleitung an
  const x = await call(C + 'anmeldung', { email: 'eve@example.net', inviteOk: false, persons: [person('Eve'), { ...person('Anna'), email: 'fam@example.org' }] }, { ip: FREMD });
  expect(x.data.status).toBe('confirmed');
  const reg = x.data.token as string, [eve, zweite] = (await call(C + 'anmeldung/meine', undefined, { reg, ip: FREMD })).data.persons;
  const auf = (personId: string, account?: string) => call(C + 'anmeldung/pinnwand', { personId }, { reg, ip: FREMD, account });
  const nein = await auf(zweite.id);
  expect(nein.status).toBe(409); expect(nein.data).toMatchObject({ accountLogin: true }); expect(nein.data.error).toMatch(/Benutzername und Passwort/);
  // auch nicht, wenn die Zugangs-Mail die Person schon verknüpft hat
  await call(C + 'orga/anmeldung/reg/' + (await liste()).find(r => r.email === 'eve@example.net').id + '/zugang', {}, T);
  expect((await auf(zweite.id)).status).toBe(409);
  // Annas eigenes, angemeldetes Gerät darf
  expect((await auf(zweite.id, anna.account)).data.person.id).toBe(anna.personId);
  expect((await auf(zweite.id, bert.account)).status).toBe(409);

  // Eve selbst ist neu: Sie kommt ohne Passwort auf die Pinnwand, bis sie eins festlegt – dann ist das alte Gerät abgemeldet
  const s = await auf(eve.id); expect(s.data.person.name).toBe('Eve Te.');
  expect((await call(C + 'plan', undefined, { person: s.data.token })).status).toBe(200);
  const z = await call(C + 'orga/anmeldung/reg/' + (await liste()).find(r => r.email === 'eve@example.net').id + '/zugang', {}, T);
  const link = z.data.people.find((p: any) => /eve/.test(p.username)).link.split('#konto=')[1];
  const set = await call(C + 'konto/einrichten', { token: link, password: 'eves-passwort-1' });
  expect((await call(C + 'plan', undefined, { person: s.data.token })).status).toBe(401);
  expect((await call(C + 'plan', undefined, { person: set.data.person.token })).status).toBe(200);
  expect((await auf(eve.id)).status).toBe(409);

  // Eve storniert: Anna ist weiter über ihre eigene Anmeldung dabei, Eves Zugang endet
  expect((await call(C + 'anmeldung/meine/storno', {}, { reg, ip: FREMD })).status).toBe(200);
  expect((await call(C + 'plan', undefined, { person: anna.person })).status).toBe(200);
  expect((await call(C + 'konto/sitzung', {}, { account: anna.account })).data.person.person.id).toBe(anna.personId);
  expect((await call(C + 'plan', undefined, { person: set.data.person.token })).status).toBe(401);
}, 60000);
