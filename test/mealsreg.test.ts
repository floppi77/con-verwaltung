import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; person?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.50' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Essen aus der Anmeldung: nur für die verknüpfte, bestätigte Person, nicht öffentlich; Mittag am letzten Tag', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Essen', slug: 'essen', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '13:00' } })).data.token;
  const C = 'c/essen/', T = { token: admin };
  await call('cons/status', { slug: 'essen', status: 'active' }, T); await (env as any).DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('false')) WHERE slug = ?").bind('essen').run(); // offene Pinnwand (Name + PIN)
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, maxDayGuests: 1, dayGuests: true, overnight: false,
    meals: { offered: true, dayGuests: 'optional', veg: true, vegan: true }, prices: { dayGuest: 1000, dayGuestMeals: 2200 } }, T);
  const a = await call(C + 'anmeldung', { inviteOk: false, email: 'a@example.org', persons: [{ firstName: 'Ida', lastName: 'Imbiss', stay: 'day', days: [day(21), day(22)], meals: true, diet: 'vegan' }] });
  const me = (await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).data;
  const link = (await call(C + 'anmeldung/pinnwand', { personId: me.persons[0].id, name: 'Ida I.', pin: '5927' }, { reg: a.data.token })).data;
  // verknüpft und bestätigt: Essen laut Anmeldung
  const mine = (await call(C + 'meals/mine', undefined, { person: link.token })).data;
  expect(mine.registration).toEqual({ stay: 'day', days: [day(21), day(22)], meals: true, diet: 'vegan' });
  // nicht in der öffentlichen Pinnwand
  expect(JSON.stringify((await call(C + 'board')).data)).not.toMatch(/vegan|Imbiss/);
  // jemand ohne Verknüpfung bekommt nichts
  const other = (await call(C + 'identify', { name: 'Otto', pin: '6148' })).data.token;
  expect((await call(C + 'meals/mine', undefined, { person: other })).data.registration).toBeNull();
  // Warteliste: nichts
  const w = await call(C + 'anmeldung', { inviteOk: false, email: 'w@example.org', persons: [{ firstName: 'Wim', lastName: 'Warte', stay: 'day', days: [day(21)], meals: true, diet: 'normal' }] });
  expect(w.data.status).toBe('waitlist');
  // Essen ausgeschaltet: nichts
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, maxDayGuests: 1, dayGuests: true, overnight: false, meals: { offered: false } }, T);
  expect((await call(C + 'meals/mine', undefined, { person: link.token })).data.registration).toBeNull();

  // Mittag am letzten Tag: eine Abfrage mit einem Feld, Antwort mit Ernährungsform
  const poll = await call(C + 'orga/mealpolls', { title: 'Mittag', active: true, openFrom: '', diets: ['veg', 'vegan'], slots: [{ day: day(22), meal: 'mittag', deadline: day(21) + ' 21:00' }] }, T);
  expect(poll.status).toBeLessThan(300);
  const p = (await call(C + 'meals', undefined, T)).data.polls[0];
  expect(p.slots).toHaveLength(1);
  expect((await call(C + 'meals/' + p.id + '/answer', { slots: [p.slots[0].id], diet: 'vegan', note: '' }, { person: link.token })).status).toBe(200);
  expect((await call(C + 'meals', undefined, T)).data.polls[0].slots[0].counts).toMatchObject({ total: 1, vegan: 1 });
});

it('Küche: Essensplan, Zählung aus der Anmeldung (Tagesgast, Übernachtung) plus Abfrage ohne Doppelte; Infos nur mit Plan-Mahlzeiten', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
  const T = { token: admin };
  await call('cons', { name: 'Küche', slug: 'kueche', firstDay: day(40), lastDay: day(42), startTime: '14:00', endTime: '13:00' }, T);
  await call('cons/status', { slug: 'kueche', status: 'active' }, T); await (env as any).DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('false')) WHERE slug = ?").bind('kueche').run(); // offene Pinnwand (Name + PIN)
  const C = 'c/kueche/', D = [day(40), day(41), day(42)];
  const lt = (await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 2, priceNight: 3000, priceNightMeals: 4500 }, T)).data.lodgingTypes[0];
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: true,
    meals: { offered: true, overnight: 'included', dayGuests: 'optional', veg: true, vegan: true }, prices: { dayGuest: 1000, dayGuestMeals: 2200 } }, T);
  // Plan: Tag 1 nur Abend, Tag 2 alles, Tag 3 Frühstück und Mittag
  const plan = { [D[0]]: ['abend'], [D[1]]: ['fruehstueck', 'mittag', 'abend'], [D[2]]: ['fruehstueck', 'mittag'] };
  const saved = await call(C + 'orga/meals', { essen: { [D[0]]: { abend: '18:30', fruehstueck: 'gibt es nicht' } }, plan }, T);
  expect(saved.data.plan).toEqual(plan);
  expect((await call(C + 'board')).data.infos.plan).toEqual(plan);
  // Was es gibt: nur Ausgefülltes, je Ernährungsform; ohne menu bleibt es beim Speichern erhalten
  const menu = { [D[0]]: { abend: { normal: 'Gulasch', veg: 'Linsen-Dal', vegan: '' } }, '1999-01-01': { abend: { normal: 'x' } } };
  expect((await call(C + 'orga/meals', { essen: { [D[0]]: { abend: '18:30' } }, plan, menu }, T)).data.menu).toEqual({ [D[0]]: { abend: { normal: 'Gulasch', veg: 'Linsen-Dal' } } });
  expect((await call(C + 'orga/meals', { essen: { [D[0]]: { abend: '19:00' } }, plan }, T)).data.menu).toEqual({ [D[0]]: { abend: { normal: 'Gulasch', veg: 'Linsen-Dal' } } });
  expect((await call(C + 'board')).data.infos.menu[D[0]].abend.veg).toBe('Linsen-Dal');
  // Ü: zwei Nächte (Tag 1+2) vegan; Tagesgast Tag 2 mit Essen; Tagesgast Tag 3 ohne Essen
  const ue = await call(C + 'anmeldung', { inviteOk: false, email: 'ue@example.org', persons: [{ firstName: 'Ute', lastName: 'Ü', stay: 'night', gender: 'w', days: [D[0], D[1]], lodgingTypeId: lt.id, diet: 'vegan' }] });
  await call(C + 'anmeldung', { inviteOk: false, email: 'tg@example.org', persons: [{ firstName: 'Tom', lastName: 'G', stay: 'day', days: [D[1]], meals: true, diet: 'veg' }, { firstName: 'Tina', lastName: 'G', stay: 'day', days: [D[2]], meals: false, diet: 'normal' }] });
  const k = (await call(C + 'orga/kueche', undefined, T)).data;
  const cell = (d: number, m: string) => k.days[d].meals.find((x: any) => x.meal === m);
  expect(k.planSet).toBe(true);
  expect(cell(0, 'fruehstueck')).toMatchObject({ offered: false, total: 0 });
  expect(cell(0, 'abend')).toMatchObject({ total: 1, vegan: 1 });                 // Anreise: Abendessen
  expect(cell(1, 'mittag')).toMatchObject({ total: 2, veg: 1, vegan: 1 });       // voller Tag + Tagesgast
  expect(cell(2, 'fruehstueck')).toMatchObject({ total: 1, vegan: 1 });          // Abreise: Frühstück
  expect(cell(2, 'mittag')).toMatchObject({ total: 1, vegan: 1 });               // volle Tage: Ute auch mittags am Abreisetag
  // Mittag am letzten Tag per Abfrage: Ute (verknüpft) und Tina; Frühstück-Abfrage von Ute zählt nicht doppelt
  const me = (await call(C + 'anmeldung/meine', undefined, { reg: ue.data.token })).data;
  const ute = (await call(C + 'anmeldung/pinnwand', { personId: me.persons[0].id, name: 'Ute Ü.', pin: '5927' }, { reg: ue.data.token })).data.token;
  const tina = (await call(C + 'identify', { name: 'Tina G.', pin: '6148' })).data.token;
  await call(C + 'orga/mealpolls', { title: 'Abreise', active: true, openFrom: '', diets: ['veg', 'vegan'], slots: [{ day: D[2], meal: 'mittag', deadline: D[1] + ' 21:00' }, { day: D[2], meal: 'fruehstueck', deadline: D[1] + ' 21:00' }] }, T);
  const poll = (await call(C + 'meals', undefined, T)).data.polls[0];
  const sl = (m: string) => poll.slots.find((s: any) => s.meal === m).id;
  await call(C + 'meals/' + poll.id + '/answer', { slots: [sl('mittag'), sl('fruehstueck')], diet: 'vegan', note: '' }, { person: ute });
  await call(C + 'meals/' + poll.id + '/answer', { slots: [sl('mittag')], diet: 'normal', note: '' }, { person: tina });
  const k2 = (await call(C + 'orga/kueche', undefined, T)).data;
  expect(k2.days[2].meals.find((x: any) => x.meal === 'mittag')).toMatchObject({ total: 2, vegan: 1, normal: 1, plus: 1 });
  expect(k2.days[2].meals.find((x: any) => x.meal === 'fruehstueck')).toMatchObject({ total: 1, plus: 0 });
  // Plan zurücksetzen: alle Mahlzeiten wieder
  expect((await call(C + 'orga/meals', { essen: {}, plan: null }, T)).data.plan).toBeNull();
  expect((await call(C + 'orga/kueche', undefined, T)).data.planSet).toBe(false);
});
