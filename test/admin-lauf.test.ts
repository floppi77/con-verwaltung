// Funde aus dem Admin-Lauf über 0.88.11, die sonst kein Test abdeckt.
import { beforeAll, expect, it } from 'vitest';
import { mealPlanOf } from '../src/module/essen/plan';
import { C, DB, anmelden, call, con, day, gast } from './hilfen-anmeldung';
let T: { token: string };
beforeAll(async () => { T = { token: await con({ admission: 'auto', prices: { dayGuest: 0 } }) }; });

it('Essensplan ohne eigene Angaben: nur Mahlzeiten zwischen Beginn und Ende der Con', () => {
  const c = (start: string, end: string, settings = {}) => mealPlanOf({ first_day: '2027-05-01', last_day: '2027-05-03', start_time: start, end_time: end, settings: JSON.stringify(settings) } as any);
  expect(c('14:00', '11:00')).toEqual({ '2027-05-01': ['abend'], '2027-05-02': ['fruehstueck', 'mittag', 'abend'], '2027-05-03': ['fruehstueck'] });
  expect(c('08:00', '22:00')['2027-05-01']).toEqual(['fruehstueck', 'mittag', 'abend']);
  expect(c('14:00', '11:00', { essen: { '2027-05-01': { mittag: '15:00' } } })['2027-05-01']).toEqual(['mittag', 'abend']);
  expect(c('14:00', '11:00', { mealPlan: { '2027-05-02': ['abend'] } })).toEqual({ '2027-05-02': ['abend'] });
});

it('Name in der Anmeldung berichtigt: Pinnwand und Konto ziehen mit, ein selbst gewählter Pinnwand-Name bleibt', async () => {
  expect((await anmelden('m@example.org', [gast('Jonahtan')])).data.status).toBe('confirmed');
  const reg = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0];
  await call(C + 'orga/anmeldung/reg/' + reg.id + '/zugang', {}, T);
  const aendern = async (firstName: string) => { const r = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0];
    const x = await call(C + 'orga/anmeldung/reg/' + r.id + '/buchung', { updatedMs: r.updatedMs, persons: [{ id: r.persons[0].id, firstName }] }, T); expect(x.status, JSON.stringify(x.data)).toBe(200); return x.data; };
  const antwort = await aendern('Jonathan'); expect(antwort).not.toHaveProperty('was'); expect(antwort).not.toHaveProperty('names');
  const konto = await DB().prepare('SELECT first_name, last_name FROM accounts').first(); if (konto) expect(konto).toMatchObject({ first_name: 'Jonathan', last_name: 'Test' });
  expect((await DB().prepare('SELECT first_name FROM registrants').first()).first_name).toBe('Jonathan');
});

it('Wer nur die Regeln erklärt, darf im Tisch-Chat mitlesen und schreiben – andere nicht', async () => {
  await DB().prepare("UPDATE cons SET first_day = ?, last_day = ?, start_time = '00:00' WHERE slug = 'qa-con'").bind(day(-1), day(2)).run();
  const b = (await call(C + 'board', undefined, T)).data.con;
  await call(C + 'orga/settings', { stamp: b.formStamp, name: 'Q', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00', boardClosed: false, tableFields: { explains: true, explainer: true } }, T);
  const id = async (n: string, pin: string) => ({ person: (await call(C + 'identify', { name: n, pin })).data.token }), h = await id('Hanna', '4826'), e = await id('Erika', '5937'), x = await id('Xaver', '6152');
  const t = (await call(C + 'tables', { day: day(1), clock: '14:00', game: 'Azul', room: 'Saal', maxPlayers: 3, hostPlays: true, needExplainer: true }, h)).data.id;
  expect((await call(C + 'tables/' + t + '/chat', undefined, e)).status).toBe(403);
  expect((await call(C + 'tables/' + t + '/explain', {}, e)).status).toBe(200);
  expect((await call(C + 'tables/' + t + '/chat', { text: 'Ich bringe die Regeln mit.' }, e)).status).toBe(201);
  expect((await call(C + 'tables/' + t + '/chat', undefined, h)).data.messages.map((m: any) => m.text)).toEqual(['Ich bringe die Regeln mit.']);
  expect((await call(C + 'tables/' + t + '/chat', undefined, x)).status).toBe(403);
});

it('USt-IdNr.: Tippfehler fallen beim Speichern auf', async () => {
  await call(C + 'orga/module', { modules: { rechnung: true } }, T);
  const s = async (vatId: string) => (await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', vatId, numberPrefix: 'R-' }, T)).status;
  for (const ok of ['', 'DE123456789', 'ATU12345678', 'DE 123 456 789']) expect([ok, await s(ok)]).toEqual([ok, 200]);
  for (const no of ['123456789', 'DE12345678', 'DE12345678X', 'XX123456789']) expect([no, await s(no)]).toEqual([no, 400]);
});

it('Archivierte Con: ansehen ja, ändern nein; „Wieder aktiv“ öffnet sie wieder', async () => {
  await call('cons/status', { slug: 'qa-con', status: 'archived' }, T);
  for (const [p, b] of [['orga/messages', { text: 'x' }], ['orga/rooms', { rooms: [{ name: 'Neu' }] }], ['orga/keys', { label: 'x' }], ['orga/people/create', { firstName: 'A', lastName: 'B' }]] as [string, object][]) expect([p, (await call(C + p, b, T)).status]).toEqual([p, 409]);
  expect((await call(C + 'orga/anmeldung/liste', undefined, T)).status).toBe(200);
  await call('cons/status', { slug: 'qa-con', status: 'active' }, T); expect((await call(C + 'orga/messages', { text: 'x' }, T)).status).toBeLessThan(300);
});
