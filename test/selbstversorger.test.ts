import { exports } from 'cloudflare:workers';
import { beforeAll, expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; person?: string; reg?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.person) headers['x-person'] = o.person;
  if (o.reg) headers['x-reg'] = o.reg;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

const con = (name: string, slug: string, last = 31) => ({ name, slug, firstDay: day(30), lastDay: day(last), startTime: '14:00', endTime: '15:00' });
const T = { token: '' };
beforeAll(async () => {
  const setup = await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123', con: con('Selbst', 'selbst', 32) });
  expect(setup.status).toBe(200);
  T.token = setup.data.token;
});

it('Selbstversorger: Art je Mahlzeit, „Ich koche/bestelle mit“ (Pinnwand und Anmeldung), Kochteams, Rezepte', async () => {
  const C = 'c/selbst/';
  await call('cons/status', { slug: 'selbst', status: 'active' }, T);
  // aus: nichts davon sichtbar
  expect((await call(C + 'board')).data.infos?.cooking?.selfCater ?? (await call(C + 'orga/kochen', undefined, T)).data.selfCater).toBe(false);
  const m = await call(C + 'orga/meals', { essen: {}, selfCater: true, modes: { [day(31)]: { abend: 'bestellen', mittag: 'selbst' } }, notes: { [day(31)]: { abend: 'Pizza – bestellen bis 18 Uhr' } } }, T);
  expect(m.data).toMatchObject({ selfCater: true, modes: { [day(31)]: { abend: 'bestellen', mittag: 'selbst' } } });
  // Pinnwand-Abfrage: Abendessen Tag 1 (kochen) und Tag 2 (bestellen)
  await call(C + 'orga/mealpolls', { title: 'Abendessen', slots: [{ day: day(30), meal: 'abend', deadline: day(29) + ' 21:00' }, { day: day(31), meal: 'abend', deadline: day(30) + ' 21:00' }] }, T);
  const poll = (await call(C + 'meals')).data.polls[0];
  const [s30, s31] = poll.slots;
  const anna = (await call(C + 'identify', { name: 'Anna', pin: '4826' })).data.token;
  expect((await call(C + 'meals/' + poll.id + '/answer', { slots: [s30.id, s31.id], cook: { [s30.id]: 'Chili sin Carne' }, order: { [s31.id]: 'Pizza Salami' } }, { person: anna })).status).toBe(200);
  let k = (await call(C + 'orga/kochen', undefined, T)).data;
  const slot = (d: string, meal: string) => k.slots.find((x: any) => x.day === d && x.meal === meal);
  expect(slot(day(30), 'abend')).toMatchObject({ mode: 'kochen', cooks: [{ name: 'Anna', text: 'Chili sin Carne', team: false, source: 'p' }] });
  expect(slot(day(31), 'abend')).toMatchObject({ mode: 'bestellen', note: 'Pizza – bestellen bis 18 Uhr', orders: [{ name: 'Anna', text: 'Pizza Salami' }] });
  expect(slot(day(31), 'mittag').mode).toBe('selbst');
  expect((await call(C + 'meals/mine', undefined, { person: anna })).data.cook).toHaveLength(2);
  // Pinnwand (Infos): wer kocht was; Bestellungen nur als Zahl
  const info = (await call(C + 'board')).data;
  const cooking = info.infos?.cooking || (await call(C + 'infos')).data?.cooking;
  if (cooking) {
    expect(cooking.cooks).toEqual([expect.objectContaining({ name: 'Anna', text: 'Chili sin Carne' })]);
    expect(cooking.orders).toEqual([{ day: day(31), meal: 'abend', n: 1 }]);
  }
  // abwählen: Eintrag weg
  await call(C + 'meals/' + poll.id + '/answer', { slots: [s31.id] }, { person: anna });
  k = (await call(C + 'orga/kochen', undefined, T)).data;
  expect(slot(day(30), 'abend').cooks).toEqual([]);
  expect(slot(day(31), 'abend').orders).toHaveLength(1); // nichts dazu gesagt: bleibt
  // Kochteam von der Orga
  expect((await call(C + 'orga/kochen/eintrag', { day: day(30), meal: 'abend', name: 'Team Nudel: Ben, Clara', text: 'Nudeln mit Tomatensoße' }, T)).data.ok).toBe(true);
  k = (await call(C + 'orga/kochen', undefined, T)).data;
  const team = slot(day(30), 'abend').cooks[0];
  expect(team).toMatchObject({ name: 'Team Nudel: Ben, Clara', team: true, source: 'o' });
  // Rezept und allgemeine Liste
  expect((await call(C + 'orga/kochen/rezept', { day: day(30), meal: 'abend', title: 'Nudeln', base: 5, target: 'alle', items: [] }, T)).status).toBe(400);
  const rc = await call(C + 'orga/kochen/rezept', { day: day(30), meal: 'abend', title: 'Nudeln', base: 4, target: 'veg', items: [{ name: 'Nudeln', amount: '500', unit: 'g' }, { name: 'Tomaten', amount: '2,5', unit: 'Dose' }, { name: '', amount: '', unit: 'g' }] }, T);
  expect(rc.data.ok).toBe(true);
  await call(C + 'orga/kochen/rezept', { day: '', title: 'Allgemein', items: [{ name: 'Olivenöl', amount: 1, unit: 'Flasche' }] }, T);
  k = (await call(C + 'orga/kochen', undefined, T)).data;
  expect(k.recipes.find((r: any) => r.title === 'Nudeln')).toMatchObject({ base: 4, target: 'veg', items: [{ name: 'Nudeln', amount: 500, unit: 'g' }, { name: 'Tomaten', amount: 2.5, unit: 'Dose' }] });
  expect(k.recipes.find((r: any) => r.title === 'Allgemein')).toMatchObject({ day: '', base: 0 });
  // Anmeldung: Essensfrage Mittag am letzten Tag (gemeinsam kochen) – „Ich koche mit“
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'SV', dayGuests: true, overnight: false, admission: 'auto', meals: { offered: false }, prices: { dayGuest: 0 } }, T);
  await call(C + 'orga/mealpolls', { signup: true, title: 'Mittag am letzten Tag', slots: [{ day: day(32), meal: 'mittag' }] }, T);
  const f = (await call(C + 'anmeldung')).data;
  expect(f.cooking.modes[day(31)].abend).toBe('bestellen');
  const sl = f.mealQuestions[0].slots[0].id;
  const r = await call(C + 'anmeldung', { email: 'dora@example.org', inviteOk: false, persons: [{ firstName: 'Dora', lastName: 'Dahl', stay: 'day', days: [day(32)], mealAnswers: { [sl]: true }, cookOffers: { [sl]: 'Kartoffelsalat' } }] });
  expect(r.status).toBe(201);
  k = (await call(C + 'orga/kochen', undefined, T)).data;
  expect(slot(day(32), 'mittag').cooks).toEqual([expect.objectContaining({ name: 'Dora D.', text: 'Kartoffelsalat', source: 'r' })]);
  // Kochteam aus der Liste der bestätigten Teilnehmenden, Freitext zusätzlich
  const tp = (await call(C + 'orga/kochen/team-personen', undefined, T)).data.people;
  expect(tp).toEqual([{ id: expect.any(String), name: 'Dora Dahl' }]);
  expect((await call(C + 'orga/kochen/team-personen')).status).toBe(401);
  const team2 = (body: object) => call(C + 'orga/kochen/eintrag', { day: day(30), meal: 'abend', kind: 'kochen', ...body }, T);
  expect((await team2({ personIds: [tp[0].id], name: 'Team Suppe', text: 'Linsensuppe' })).data.ok).toBe(true);
  expect((await team2({ personIds: [tp[0].id] })).data.ok).toBe(true);
  expect((await team2({ personIds: ['gibt-es-nicht'] })).status).toBe(409);
  expect((await team2({ personIds: [] })).status).toBe(400);
  k = (await call(C + 'orga/kochen', undefined, T)).data;
  expect(slot(day(30), 'abend').cooks.map((c: any) => c.name)).toEqual(['Team Nudel: Ben, Clara', 'Team Suppe – Dora D.', 'Dora D.']);
  expect((await call(C + 'orga/kochen/eintrag', { day: day(31), meal: 'abend', kind: 'kochen', name: 'X' }, T)).status).toBe(400); // dort wird bestellt
  // ausschalten: Pinnwand zeigt nichts mehr
  await call(C + 'orga/meals', { essen: {}, selfCater: false }, T);
  expect((await call(C + 'orga/kochen', undefined, T)).data.selfCater).toBe(false);
});

it('Selbstversorger: eine Essensabsage durch die Orga entfernt die Kochzusage', async () => {
  const C = 'c/absage/', d = day(31);
  expect((await call('cons', { ...con('Absage', 'absage'), status: 'active' }, T)).status).toBe(201);
  await call(C + 'orga/meals', { essen: {}, selfCater: true }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'SV', dayGuests: true, overnight: false, admission: 'auto', meals: { offered: false }, prices: { dayGuest: 0 } }, T);
  await call(C + 'orga/mealpolls', { signup: true, title: 'Mittagessen', slots: [{ day: d, meal: 'mittag' }] }, T);
  const sl = (await call(C + 'anmeldung')).data.mealQuestions[0].slots[0].id;
  const r = await call(C + 'anmeldung', { email: 'dora@example.org', inviteOk: false, persons: [{ firstName: 'Dora', lastName: 'Dahl', stay: 'day', days: [d], mealAnswers: { [sl]: true }, cookOffers: { [sl]: 'Kartoffelsalat' } }] });
  expect(r.status).toBe(201);
  const [p] = (await call(C + 'anmeldung/meine', undefined, { reg: r.data.token })).data.persons;
  const publicCooks = async () => (await call(C + 'board', undefined, T)).data.infos.cooking.cooks;
  expect(await publicCooks()).toEqual([expect.objectContaining({ name: 'Dora D.', text: 'Kartoffelsalat' })]);
  expect((await call(C + 'orga/anmeldung/person/' + p.id + '/essen', { slotId: sl, value: false }, T)).status).toBe(200);
  expect(await publicCooks()).toEqual([]);
  const k = (await call(C + 'orga/kochen', undefined, T)).data;
  expect(k.slots.find((x: any) => x.day === d && x.meal === 'mittag').cooks).toEqual([]);
});

it('Selbstversorger: nach einem Wechsel zu Bestellen bleibt der Kochtext kein Bestellwunsch', async () => {
  const C = 'c/wechsel/', d = day(31);
  expect((await call('cons', { ...con('Wechsel', 'wechsel'), status: 'active' }, T)).status).toBe(201);
  await call(C + 'orga/meals', { essen: {}, selfCater: true }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'SV', dayGuests: true, overnight: false, admission: 'auto', meals: { offered: false }, prices: { dayGuest: 0 } }, T);
  await call(C + 'orga/mealpolls', { signup: true, title: 'Mittagessen', editUntil: day(20) + ' 18:00', slots: [{ day: d, meal: 'mittag' }] }, T);
  const sl = (await call(C + 'anmeldung')).data.mealQuestions[0].slots[0].id;
  const r = await call(C + 'anmeldung', { email: 'dora@example.org', inviteOk: false, persons: [{ firstName: 'Dora', lastName: 'Dahl', stay: 'day', days: [d], mealAnswers: { [sl]: true }, cookOffers: { [sl]: 'Kartoffelsalat' } }] });
  expect(r.status).toBe(201);
  const R = { reg: r.data.token };
  const mine = async () => (await call(C + 'anmeldung/meine', undefined, R)).data.persons[0];
  expect((await mine()).cookOffers).toEqual({ [sl]: 'Kartoffelsalat' });
  expect((await call(C + 'orga/meals', { essen: {}, modes: { [d]: { mittag: 'bestellen' } } }, T)).status).toBe(200);
  const p = await mine();
  expect(p.mealAnswers).toEqual({ [sl]: true });
  expect(p.cookOffers).toEqual({});
  const overview = async () => (await call(C + 'board', undefined, T)).data.infos.cooking;
  expect(await overview()).toMatchObject({ cooks: [], orders: [] });
  expect((await call(C + 'anmeldung/meine', { email: 'dora@example.org', inviteOk: false, persons: [{ ...p, cookOffers: { [sl]: 'Pizza' } }] }, R)).status).toBe(200);
  expect((await mine()).cookOffers).toEqual({ [sl]: 'Pizza' });
  expect(await overview()).toMatchObject({ cooks: [], orders: [{ day: d, meal: 'mittag', n: 1 }] });
});
