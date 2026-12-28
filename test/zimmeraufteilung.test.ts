import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { DB, call, con, day } from './hilfen-anmeldung';
import { keep, mailT } from '../src/i18n/i18n';
import { ownChanges } from '../src/module/anmeldung/buchung';
import { toIn } from '../src/module/anmeldung/signup';

// Zimmeraufteilung innerhalb einer Anmeldung: gleiche Zahl = zusammen, verschiedene = getrennt, 0 = egal
let T = '', C = '', no = 0;
const base = { enabled: true, refPrefix: 'Q', privacyText: 'D', dayGuests: true, overnight: true, admission: 'auto', roomChoice: false, meals: { offered: false }, prices: { dayGuest: 1000, night: 2000 } };
const n = (first: string, roomGroup?: unknown, x: Record<string, unknown> = {}) => ({ firstName: first, lastName: 'Test', stay: 'night', days: [day(30)], gender: 'w', smoker: 'nein', roomGroup, ...x });
const signup = async (mail: string, persons: Record<string, unknown>[]) => {
  const r = await call(C + 'anmeldung', { email: mail, inviteOk: false, persons });
  expect(r.status).toBe(201);
  return r.data;
};
const list = async () => (await call(C + 'orga/anmeldung/liste', undefined, { token: T })).data.registrations as any[];
const groups = async () => Object.fromEntries((await list()).flatMap(r => r.persons).map((p: any) => [p.firstName, p.roomGroup]));
/** Je Fall eine eigene Con mit diesen Zimmern. */
async function setup(rooms: [beds: number, count: number][], settings: Record<string, unknown> = {}) {
  if (!T) T = await con(base);
  const slug = 'auf' + ++no;
  await call('cons', { name: slug, slug, firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00', status: 'active' }, { token: T });
  C = 'c/' + slug + '/';
  await call(C + 'orga/anmeldung/einstellungen', { ...base, ...settings }, { token: T });
  for (const [i, [beds, count]] of rooms.entries()) await call(C + 'orga/anmeldung/zimmerarten', { name: 'Z' + i, short: 'Z' + i, beds, count }, { token: T });
}
/** Vorschlag, nach Vornamen. */
async function propose() {
  const v = (await call(C + 'orga/anmeldung/zimmer-vorschlag', undefined, { token: T })).data;
  const name = new Map((await list()).flatMap(r => r.persons).map((p: any) => [p.id, p.firstName as string]));
  return {
    room: Object.fromEntries(v.proposal.map((x: any) => [name.get(x.personId), x.lodgingId])) as Record<string, string>,
    reason: Object.fromEntries(v.proposal.map((x: any) => [name.get(x.personId), x.reason])) as Record<string, string>,
    open: Object.fromEntries(v.open.map((x: any) => [name.get(x.personId), x.reason])) as Record<string, string>,
  };
}

it('Speichern, Lesen, Ändern: Zahlen werden vereinheitlicht; Tagesgast und einzelne Übernachtung bekommen 0', async () => {
  await setup([[4, 2]]);
  const a = await signup('a@example.org', [n('Ada', 5), n('Bo', 2), n('Cy', 5), n('Di', 9), { ...n('Eli', 3), stay: 'day', gender: undefined }]);
  expect(await groups()).toEqual({ Ada: 1, Bo: 2, Cy: 1, Di: 0, Eli: 0 });
  const me = (await call(C + 'anmeldung/meine', undefined, { reg: a.token })).data;
  expect(me.persons.map((p: any) => p.roomGroup)).toEqual([1, 2, 1, 0, 0]);
  const up = await call(C + 'anmeldung/meine', { email: 'a@example.org', persons: me.persons.map((p: any, i: number) => ({ ...p, roomGroup: [6, 6, 4, 1.5, 2][i] })) }, { reg: a.token });
  expect(up.status).toBe(200);
  expect(await groups()).toEqual({ Ada: 1, Bo: 1, Cy: 2, Di: 0, Eli: 0 });
  await signup('s@example.org', [n('Solo', 2), { ...n('Tag', 2), stay: 'day', gender: undefined }]);
  expect(await groups()).toMatchObject({ Solo: 0, Tag: 0 });
  // Admin entfernt Personen: bei nur noch einer Übernachtung fällt die Aufteilung weg, sonst bleibt sie
  const reg = (await list()).find(r => r.email === 'a@example.org');
  const keep = async (names: string[]) => expect((await call(C + 'orga/anmeldung/reg/' + reg.id + '/buchung', { persons: reg.persons.filter((p: any) => names.includes(p.firstName)).map((p: any) => ({ id: p.id })) }, { token: T })).status).toBe(200);
  await keep(['Ada', 'Bo', 'Cy']);
  expect(await groups()).toMatchObject({ Ada: 1, Bo: 1, Cy: 2 });
  await keep(['Cy']);
  expect(await groups()).toMatchObject({ Cy: 0 });
});

it('Zimmerwunsch ausgeschaltet: neue Personen ohne Angabe', async () => {
  await setup([[4, 1]], { roommateWish: false });
  await signup('a@example.org', [n('Ada', 1), n('Bo', 1)]);
  expect(await groups()).toEqual({ Ada: 0, Bo: 0 });
});

it('Zusammen landet in einem Zimmer, auch gemischt; getrennt in verschiedenen, obwohl alle in eines passen würden', async () => {
  await setup([[4, 2]]);
  await signup('a@example.org', [n('Ada', 1), n('Bo', 1, { gender: 'm' })]);
  let v = await propose();
  expect(v.room.Ada).toBe(v.room.Bo);
  expect(v.reason.Ada).toBe('gemeinsames Zimmer gewünscht mit Bo Test');
  await setup([[4, 2]]);
  await signup('a@example.org', [n('Ada', 1), n('Bo', 2)]);
  v = await propose();
  expect(v.room.Ada).not.toBe(v.room.Bo);
  expect(v.reason.Ada).toBe('getrennt von Bo Test gewünscht');
});

it('Getrennt mit Person „egal“: sie kommt zur kleineren Zimmergruppe, die Trennung bleibt', async () => {
  await setup([[4, 3]]);
  await signup('a@example.org', [n('Ada', 1), n('Bo', 1), n('Cy', 2), n('Di', 0)]);
  const v = await propose();
  expect(v.room.Ada).toBe(v.room.Bo);
  expect(v.room.Cy).toBe(v.room.Di);
  expect(v.room.Ada).not.toBe(v.room.Cy);
  expect(v.reason.Di).toMatch(/^gleiche Anmeldung Q-\d+ mit Cy Test$/);
  expect(Object.values(v.reason).join()).not.toMatch(/passte nicht/);
});

it('Getrennt trotz gemeinsamem Wunschpartner aus anderer Anmeldung', async () => {
  await setup([[4, 2]]);
  await signup('a@example.org', [n('Ada', 1), n('Bo', 2)]);
  await signup('x@example.org', [n('Xia', 0, { roommateWish: 'Ada Test, Bo Test' })]);
  const v = await propose();
  expect(v.open).toEqual({});
  expect(v.room.Ada).not.toBe(v.room.Bo);
  expect([v.room.Ada, v.room.Bo]).toContain(v.room.Xia);
});

it('Getrennt ohne zweites Zimmer: offen, mit Namen', async () => {
  await setup([[4, 1]]);
  await signup('a@example.org', [n('Ada', 1), n('Bo', 2)]);
  const v = await propose();
  expect(Object.keys(v.room)).toHaveLength(1);
  const [there] = Object.keys(v.room), [out] = Object.keys(v.open);
  expect(out).not.toBe(there);
  expect(v.open[out]).toBe('möchte nicht mit ' + there + ' Test in ein Zimmer, sonst ist kein passendes Bett frei – bitte von Hand entscheiden');
});

it('Zusammen, aber kein Zimmer groß genug: verteilt, mit Hinweis', async () => {
  await setup([[2, 2]]);
  await signup('a@example.org', [n('Ada', 1), n('Bo', 1), n('Cy', 1)]);
  const v = await propose();
  expect(Object.keys(v.room)).toHaveLength(3);
  const alone = ['Ada', 'Bo', 'Cy'].find(x => Object.values(v.room).filter(r => r === v.room[x]).length === 1)!;
  expect(v.reason[alone]).toMatch(/^gemeinsames Zimmer gewünscht, passte aber nicht: ohne .+ Test, .+ Test$/);
});

it('Die Zusammen-Gruppe bekommt ein Zimmer, bevor die Übrigen die Betten belegen', async () => {
  await setup([[2, 2]]);
  await signup('a@example.org', [n('Ada', 0), n('Bo', 1), n('Cy', 1)]);
  const v = await propose();
  expect(v.room.Bo).toBe(v.room.Cy);
});

it('Schon eingeteilte Person: wer getrennt sein möchte, kommt nicht dazu', async () => {
  await setup([[4, 2]]);
  await signup('a@example.org', [n('Ada', 1), n('Bo', 2)]);
  const ada = (await list())[0].persons[0];
  const rooms = (await DB().prepare('SELECT l.id FROM lodgings l JOIN cons c ON c.id = l.con_id WHERE c.slug = ? ORDER BY l.sort').bind('auf' + no).all()).results as { id: string }[];
  await call(C + 'orga/anmeldung/person/' + ada.id + '/zimmer', { lodgingId: rooms[0].id }, { token: T });
  const v = await propose();
  expect(v.room.Bo).toBe(rooms[1].id);
});

it('Kind mit anderer Zahl als die Aufsichtsperson bleibt bei ihr', async () => {
  await setup([[4, 2]]);
  await signup('a@example.org', [n('Ada', 1), n('Kim', 2, { minor: true, guardian: 'Ada Test' }), n('Bo', 2)]);
  const v = await propose();
  expect(v.room.Kim).toBe(v.room.Ada);
  expect(v.room.Bo).not.toBe(v.room.Ada);
});

it('CSV, Datenauskunft und „Sensible Daten löschen“', async () => {
  await setup([[4, 2]]);
  await signup('csv@example.org', [n('Ada', 1), n('Bo', 1, { email: 'csv-bo@example.org' }), n('Cy', 2), n('Di', 0)]);
  const r = exports as any;
  const csv = await (await r.default.fetch('https://example.com/api/' + C + 'orga/anmeldung/csv', { headers: { authorization: 'Bearer ' + T } })).text();
  const rows = csv.trim().split('\r\n').map((l: string) => l.split(';')), col = rows[0].indexOf('Zimmeraufteilung');
  expect(rows[0][col - 1]).toBe('Zimmerwunsch');
  expect(rows.slice(1).map((x: string[]) => x[col])).toEqual(['A', 'A', 'B', '']);
  const P = C + 'orga/anmeldung/reg/' + (await list())[0].id + '/auskunft';
  const all = (await call(P, {}, { token: T })).data.text.replace(/[\uE000\uE001]/g, '') as string;
  expect(all).toContain('Zimmeraufteilung: zusammen mit Bo Test; getrennt von Cy Test');
  expect(all.match(/Zimmeraufteilung/g)).toHaveLength(3);
  const own = (await call(P, { to: 'csv-bo@example.org' }, { token: T })).data.text as string;
  expect(own).toContain('Zimmeraufteilung: zusammen mit 1 weiteren Person dieser Anmeldung; getrennt von 1 weiteren Person dieser Anmeldung');
  expect(own).not.toContain('Ada');
  expect((await call(C + 'orga/datenschutz/sensibel', { confirm: 'LÖSCHEN' }, { token: T })).status).toBe(200);
  expect(await groups()).toEqual({ Ada: 0, Bo: 0, Cy: 0, Di: 0 });
});

it('Kind und Aufsicht kommen nur gemeinsam zu jemandem dazu, der schon ein Zimmer hat', async () => {
  await setup([[2, 3]]);
  await signup('a@example.org', [n('Hal'), n('Gil'), n('Kim', 0, { minor: true, guardian: 'Gil Test' })]);
  const p = (await list()).flatMap(r => r.persons), hal = p.find((x: any) => x.firstName === 'Hal');
  const room = (await call(C + 'orga/anmeldung/liste', undefined, { token: T })).data.lodgingTypes[0].rooms[0].id;
  expect((await call(C + 'orga/anmeldung/person/' + hal.id + '/zimmer', { lodgingId: room }, { token: T })).status).toBe(200);
  const v = await propose();
  expect(v.open).toEqual({});
  expect(v.room.Gil).toBe(v.room.Kim); // früher: Gil auf das eine freie Bett bei Hal, Kim allein woanders
  expect(v.room.Gil).not.toBe(room);
});

it('Datenauskunft auf Englisch: Zimmerzeilen ohne deutsche Reste', () => {
  const N = keep('Max Muster');
  expect(['  Zimmerart: ' + N, '  Zimmerwunsch: ' + N, '  Zimmeraufteilung: zusammen mit ' + N + '; getrennt von ' + N, '  Zimmeraufteilung: getrennt von 1 weiteren Person dieser Anmeldung', 'Helfer, ohne Kosten: ja', '  Antworten zu Mahlzeiten: Mittagessen – ja; Abendessen – nein'].map(x => mailT(x, 'en'))).toEqual([
    '  Room type: Max Muster', '  Room preference: Max Muster', '  Room split: together with Max Muster; separate from Max Muster', '  Room split: separate from 1 other person in this registration', 'Helper, free of charge: yes', '  Answers about meals: Lunch – yes; Dinner – no']);
});

it('Zwei möchten zusammen, die dritte Person ist egal: die beiden bleiben zusammen, sie kommt dazu, wenn Platz ist', async () => {
  const three = () => signup('a@example.org', [n('Lea', 0), n('Tina', 1), n('Max', 1, { gender: 'm' })]);
  await setup([[2, 3]]); // Zweierzimmer: Tina und Max zusammen, Lea in ein anderes
  await three();
  expect(await groups()).toEqual({ Lea: 0, Tina: 1, Max: 1 });
  let v = await propose();
  expect(v.open).toEqual({});
  expect(v.room.Tina).toBe(v.room.Max);
  expect(v.room.Lea).not.toBe(v.room.Tina);
  expect(v.reason.Tina).toBe('gemeinsames Zimmer gewünscht mit Max Test');
  await setup([[4, 2]]); // Viererzimmer: alle drei zusammen, wie bisher bei einer gemeinsamen Anmeldung
  await three();
  v = await propose();
  expect(new Set([v.room.Lea, v.room.Tina, v.room.Max]).size).toBe(1);
  await setup([[2, 1], [1, 1]]); // genau passend: die beiden bekommen das Zweierzimmer, auch wenn Lea zuerst in der Anmeldung steht
  await three();
  v = await propose();
  expect(v.open).toEqual({});
  expect(v.room.Tina).toBe(v.room.Max);
});

it('Änderungsmail: nennt, was neu ist (Persönliches ohne Inhalt); ohne Änderung keine Mail', async () => {
  const p = (first: string, g: number, x = {}) => ({ ...toIn({ id: first, first_name: first, last_name: 'Test', nickname: '', email: null, stay: 'night', days: '["2027-01-15"]', lodging_type_id: 't', lodging_id: null, meals: 1, diet: 'normal', allergies: '', roommate_wish: '', person_id: null, checked_in_ms: null, minor: 0, guardian: '' }), roomGroup: g, ...x });
  const c = { types: new Map(), mealsOn: true, pay: true, selfStay: false }, old = [p('Tina', 1), p('Max', 1), p('Lea', 0)], run = (next: any[], note = false, L: 'de' | 'en' = 'de') => ownChanges(old, next, ['a@x.de', 'a@x.de'], note ? ['Bemerkung an die Orga'] : [], c, L);
  expect(run(old)).toEqual([]);
  expect(run([p('Tina', 1), p('Max', 1), p('Lea', 2)])).toEqual(['Zimmeraufteilung: Zimmer A: Tina, Max · Zimmer B: Lea']);
  expect(run([p('Tina', 0), p('Max', 0), p('Lea', 0)])).toEqual(['Zimmeraufteilung: egal']);
  expect(run([p('Tina', 0), p('Max', 0), p('Lea', 0)], false, 'en')).toEqual(['Room split: no preference']);
  const text = run([p('Tina', 1, { allergies: 'Nüsse', smoker: 'nein' }), p('Max', 1), p('Lea', 0)], true).join('\n');
  expect(text).toBe('Tina Test – geändert: Allergien, Rauchen\nBemerkung an die Orga');
  expect(text).not.toContain('Nüsse');
  expect(run([p('Tina', 1, { allergies: 'Nüsse' }), p('Max', 1), p('Lea', 2)], true, 'en')).toEqual(['Room split: Room A: Tina, Max · Room B: Lea', 'Tina Test – changed: Allergies', 'Note to the organisers']);
});
