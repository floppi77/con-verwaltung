import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con, day } from './hilfen-anmeldung';

let token = '';
it('Papierkorb: volles Zimmer wird nicht überbelegt, Überbuchung steht im Hinweis', async () => {
  token = await con({ admission: 'orga', overnight: true, minors: true }); const T = { token };
  const type = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppel', beds: 2, maxBeds: 2, count: 1, priceNight: 0, priceNightMeals: 0 }, T)).data.lodgingTypes[0], room = type.rooms[0];
  const nacht = (n: string) => ({ firstName: n, lastName: 'Test', stay: 'night', days: [day(30)], lodgingTypeId: type.id, gender: 'w', smoker: 'nein' }) as any;
  const liste = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[];
  const neu = async (mail: string, persons: any[]) => { const r = await anmelden(mail, persons); expect(r.status, JSON.stringify(r.data)).toBe(201); const x = { ...(await liste()).find(y => y.email === mail), token: r.data.token }; await call(C + 'orga/anmeldung/reg/' + x.id, { status: 'confirmed', notify: false }, T);
    for (const p of x.persons) expect((await call(C + 'orga/anmeldung/person/' + p.id + '/zimmer', { lodgingId: room.id }, T)).status).toBe(200); return x; };
  const a = await neu('a@example.org', [nacht('Anna'), nacht('Bea')]);
  await call(C + 'orga/anmeldung/reg/' + a.id + '/delete', { confirm: String(a.refNo) }, T); expect(await liste()).toHaveLength(0);
  await neu('c@example.org', [nacht('Cora')]);
  const back = await call(C + 'orga/anmeldung/papierkorb/' + a.id + '/zurueck', {}, T);
  expect(back.data).toMatchObject({ ok: true, confirmed: true, roomsFull: 1 }); expect(back.data.warnings.join(' ')).toContain('ist inzwischen belegt'); expect(back.data.warnings.join(' ')).toContain('überbucht (3 von 2');
  const used = (await DB().prepare('SELECT COUNT(*) AS n FROM registrants WHERE lodging_id = ?').bind(room.id).first() as { n: number }).n; expect(used).toBe(1);

  // Überbucht hat die Orga bewusst: Teilnehmende können ihre Angaben trotzdem weiter speichern, nur mehr Platz bekommen sie nicht
  const mine = (await call(C + 'anmeldung/meine', undefined, { reg: a.token })).data, persons = mine.persons.map((p: any) => ({ ...nacht(p.firstName), id: p.id }));
  const save = (list: any[]) => call(C + 'anmeldung/meine', { email: 'a@example.org', inviteOk: false, persons: list }, { reg: a.token });
  expect((await save([{ ...persons[0], nickname: 'Anni' }, persons[1]])).status).toBe(200);
  const more = await save([...persons, nacht('Dora')]); expect(more.status).toBe(409); expect(more.data.error).toContain('kein Platz mehr frei');
  expect((await save([persons[0]])).status).toBe(200); // weniger geht immer
});

it('Zimmervorschlag: Kind schon von Hand eingeteilt – die Aufsichtsperson kommt dazu', async () => {
  const T = { token }, type = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Familie', beds: 2, maxBeds: 3, count: 2, priceNight: 0, priceNightMeals: 0 }, T)).data.lodgingTypes.find((x: any) => x.name === 'Familie');
  const p = (n: string, x = {}) => ({ firstName: n, lastName: 'Fam', stay: 'night', days: [day(30)], lodgingTypeId: type.id, gender: 'w', smoker: 'nein', ...x }) as any;
  for (const [mail, persons] of [['f@example.org', [p('Frida')]], ['m@example.org', [p('Mama'), p('Kind', { minor: true, guardian: 'Mama Fam' })]]] as [string, any[]][]) { const r = await anmelden(mail, persons); expect(r.status, JSON.stringify(r.data)).toBe(201); }
  const all = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[], id = (n: string) => all.flatMap(r => r.persons).find(x => x.firstName === n).id;
  for (const r of all.filter(r => ['f@example.org', 'm@example.org'].includes(r.email))) await call(C + 'orga/anmeldung/reg/' + r.id, { status: 'confirmed', notify: false }, T);
  for (const n of ['Frida', 'Kind']) await call(C + 'orga/anmeldung/person/' + id(n) + '/zimmer', { lodgingId: type.rooms[0].id }, T); // 2 von 2 belegt, ein Zusatzbett frei
  const plan = (await call(C + 'orga/anmeldung/zimmer-vorschlag', undefined, T)).data;
  expect(plan.proposal.find((x: any) => x.personId === id('Mama'))?.lodgingId, JSON.stringify(plan).slice(0, 600)).toBe(type.rooms[0].id);
});
