import { env, exports } from 'cloudflare:workers';
import { planOf } from '../src/module/pinnwand/programm';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; ip?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Essensfrage bei der Anmeldung: Pflicht für passende Tage, nicht auf der Pinnwand, Küche zählt mit, Ändern bis Stichtag, Orga darf immer', async () => {
  const T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Essen', slug: 'essen-q', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '15:00' } })).data.token };
  const C = 'c/essen-q/';
  await call('cons/status', { slug: 'essen-q', status: 'active' }, T);
  const settings = { enabled: true, refPrefix: 'EQ', dayGuests: true, overnight: true, roomChoice: false, admission: 'auto',
    meals: { offered: true, overnight: 'included', dayGuests: 'required', veg: true }, prices: { dayGuest: 1000, night: 3000 } };
  await call(C + 'orga/anmeldung/einstellungen', settings, T);
  await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 5 }, T);
  // Frage anlegen: Mittag am Abreisetag, änderbar bis in 20 Tagen
  const q = await call(C + 'orga/mealpolls', { signup: true, title: 'Mittag am Abreisetag', note: 'Manche reisen früher ab.', slots: [{ day: day(32), meal: 'mittag' }], editUntil: day(20) + ' 18:00' }, T);
  expect(q.status).toBe(200);
  // nie auf der Pinnwand
  expect((await call(C + 'meals')).data.closed).toBe(true); // Anmeldung offen: Pinnwand nur für Angemeldete
  expect((await call(C + 'meals', undefined, T)).data.polls).toEqual([]);
  expect((await call(C + 'board', undefined, T)).data.meals).toEqual([]);
  const form = (await call(C + 'anmeldung')).data;
  expect(form.mealQuestions).toHaveLength(1);
  const slot = form.mealQuestions[0].slots[0].id;
  expect(form.mealQuestions[0].editUntilText).toBeTruthy();
  expect((await call(C + 'meals/' + form.mealQuestions[0].id + '/answer', { slots: [slot] }, T)).status).toBeGreaterThanOrEqual(400);
  // Übernachtung bis zum Abreisetag: Pflicht
  const night = { firstName: 'Nora', lastName: 'Nacht', stay: 'night', gender: 'w', days: [day(30), day(31)] };
  const no = await call(C + 'anmeldung', { email: 'nora@example.org', inviteOk: false, persons: [night] });
  expect(no.status).toBe(400);
  expect(no.data.error).toMatch(/„Mittagessen [\d.]+“ ja oder nein wählen, und zwar für Nora\.$/);
  const nora = await call(C + 'anmeldung', { email: 'nora@example.org', inviteOk: false, persons: [{ ...night, mealAnswers: { [slot]: true } }] });
  expect(nora.status).toBe(201);
  // Tagesgast nur am ersten Tag: nicht gefragt
  expect((await call(C + 'anmeldung', { email: 'tim@example.org', inviteOk: false, persons: [{ firstName: 'Tim', lastName: 'Tag', stay: 'day', days: [day(30)] }] })).status).toBe(201);
  const k = async () => (await call(C + 'orga/kueche', undefined, T)).data;
  const cell = (d: any) => (d.days as any[]).find((x: any) => x.date === day(32)).meals.find((m: any) => m.meal === 'mittag').total;
  expect(cell(await k())).toBe(1); // Abreisetag: Frühstück über die Übernachtung, Mittag über die Essensfrage
  // Liste und CSV
  const L = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  const np = L.registrations.find((r: any) => r.email === 'nora@example.org').persons[0];
  expect(np.mealAnswers).toEqual({ [slot]: true });
  expect(L.mealQuestions[0]).toMatchObject({ title: 'Mittag am Abreisetag', active: true });
  // vor dem Stichtag selbst ändern
  const mine = (await call(C + 'anmeldung/meine', undefined, { reg: nora.data.token })).data;
  const edit = (ans: boolean) => call(C + 'anmeldung/meine', { email: 'nora@example.org', inviteOk: false, persons: [{ ...mine.persons[0], mealAnswers: { [slot]: ans } }] }, { reg: nora.data.token });
  expect((await edit(false)).status).toBe(200);
  expect(cell(await k())).toBe(0);
  // ohne „änderbar bis“: Teilnehmende können nicht mehr ändern (die gespeicherte Antwort bleibt), die Orga schon
  await call(C + 'orga/mealpolls', { id: form.mealQuestions[0].id, signup: true, title: 'Mittag am Abreisetag', slots: [{ day: day(32), meal: 'mittag' }] }, T);
  expect((await call(C + 'anmeldung')).data.mealQuestions[0].editUntilMs).toBeNull();
  expect((await edit(true)).status).toBe(200);
  expect(cell(await k())).toBe(0);
  expect((await call(C + 'orga/anmeldung/person/' + np.id + '/essen', { slotId: slot, value: true }, T)).data.ok).toBe(true);
  expect(cell(await k())).toBe(1);
  // Übersicht mit Namen
  const ov = (await call(C + 'orga/essensfragen', undefined, T)).data.polls[0];
  expect(ov.slots[0]).toMatchObject({ yes: ['Nora Nacht'], no: 0, waiting: 0 });
  // Titel ist freiwillig: ohne ihn nennt die App Tage und Mahlzeiten; bei einer Rückfrage auf der Pinnwand bleibt er Pflicht
  await call(C + 'orga/mealpolls', { id: form.mealQuestions[0].id, signup: true, slots: [{ day: day(32), meal: 'mittag' }, { day: day(30), meal: 'abend' }] }, T);
  expect((await call(C + 'orga/essensfragen', undefined, T)).data.polls[0].title).toBe('Tag 1: Abendessen, Tag 3: Mittagessen');
  expect((await call(C + 'orga/mealpolls', { kind: 'mit', slots: [{ day: day(32), meal: 'mittag' }] }, T)).status).toBe(400);
  expect((await call(C + 'orga/mealpolls', { signup: true, slots: [] }, T)).status).toBe(400);
  // umwandeln in eine Pinnwand-Abfrage geht nicht
  expect((await call(C + 'orga/mealpolls', { id: form.mealQuestions[0].id, title: 'X', slots: [{ day: day(32), meal: 'mittag' }] }, T)).status).toBe(400);
  // ausgeschaltet: nicht mehr gefragt, alte Antwort bleibt
  await call(C + 'orga/mealpolls', { id: form.mealQuestions[0].id, signup: true, active: false, title: 'Mittag am Abreisetag', slots: [{ day: day(32), meal: 'mittag' }] }, T);
  expect((await call(C + 'anmeldung')).data.mealQuestions).toEqual([]);
  expect((await call(C + 'anmeldung', { email: 'ole@example.org', inviteOk: false, persons: [{ ...night, firstName: 'Ole' }] })).status).toBe(201);
  expect((await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((r: any) => r.email === 'nora@example.org').persons[0].mealAnswers).toEqual({ [slot]: true });
});

it('Mein Plan: Übernachtung mit Essen plus Essensfrage – alle Mahlzeiten der Tage, die Frage ergänzt nur', async () => {
  const DB = (env as any).DB;
  const T = { token: (await call('admin/login', { password: 'geheim-genug-123' })).data.token }; // Einrichtung lief schon im ersten Test
  expect((await call('cons', { name: 'Plan', slug: 'essen-plan', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '15:00' }, T)).status).toBeLessThan(300);
  const C = 'c/essen-plan/';
  await call('cons/status', { slug: 'essen-plan', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'EP', dayGuests: false, overnight: true, roomChoice: false, admission: 'auto',
    meals: { offered: true, overnight: 'included', dayGuests: 'none', veg: true }, prices: { night: 3000 } }, T);
  await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 5 }, T);
  const essen = { [day(30)]: { abend: '18:00' }, [day(31)]: { fruehstueck: '08:30', mittag: '12:30', abend: '18:00' }, [day(32)]: { fruehstueck: '08:30', mittag: '12:00' } };
  await call(C + 'orga/meals', { essen, plan: { [day(30)]: ['abend'], [day(31)]: ['fruehstueck', 'mittag', 'abend'], [day(32)]: ['fruehstueck', 'mittag'] } }, T);
  await call(C + 'orga/mealpolls', { signup: true, title: 'Mittag am Abreisetag', slots: [{ day: day(32), meal: 'mittag' }] }, T);
  const slot = (await call(C + 'anmeldung')).data.mealQuestions[0].slots[0].id;
  const nights = [day(30), day(31)];
  const reg = (first: string, yes: boolean) => call(C + 'anmeldung', { email: first.toLowerCase() + '@example.org', inviteOk: false,
    persons: [{ firstName: first, lastName: 'Nacht', stay: 'night', gender: 'w', days: nights, mealAnswers: { [slot]: yes } }] });
  expect((await reg('Nora', true)).status).toBe(201);
  expect((await reg('Olga', false)).status).toBe(201);
  const con = await DB.prepare("SELECT * FROM cons WHERE slug = 'essen-plan'").first();
  const meals = async (first: string) => {
    const id = crypto.randomUUID();
    await DB.prepare("INSERT INTO people (id, con_id, name, name_key, nickname, pin_hash, pin_salt, created_ms) VALUES (?, ?, ?, ?, '', 'x', 'y', ?)").bind(id, con.id, first, first.toLowerCase(), Date.now()).run();
    await DB.prepare('UPDATE registrants SET person_id = ? WHERE first_name = ? AND con_id = ?').bind(id, first, con.id).run();
    return (await planOf(env as any, con, id)).filter(i => i.kind === 'meal').map(i => i.uid.slice(2));
  };
  const all = [day(30) + '-abend', day(31) + '-fruehstueck', day(31) + '-mittag', day(31) + '-abend', day(32) + '-fruehstueck'];
  expect(await meals('Nora')).toEqual([...all, day(32) + '-mittag']); // vorher: nur das Mittag am Abreisetag
  expect(await meals('Olga')).toEqual(all);
});

