import { expect, it } from 'vitest';
import { C, DB, call, con, day } from './hilfen-anmeldung';

/* „Volle Tage“: Wer an einem Tag da ist, zählt bei jeder Mahlzeit dieses Tages. Nur die Essensfrage der Anmeldung ändert das. */
type Cell = { meal: string; offered: boolean; total: number; normal: number; veg: number; vegan: number; no: number; open: number; reg: number; off: number; moved: number; plus: number; special: string[] };
const D = [day(30), day(31), day(32)], M = ['fruehstueck', 'mittag', 'abend'];

it('Küche zählt genau oder in vollen Tagen: An- und Abreisetag, Essensfrage, Pinnwand-Abfrage, Rechte, Küchen-Link', async () => {
  const T = { token: await con({ overnight: true, roomChoice: false, admission: 'auto', askAllergies: true, askGender: false, meals: { offered: true, overnight: 'included', dayGuests: 'optional', veg: true, vegan: true }, prices: { dayGuest: 1000, dayGuestMeals: 2200, night: 3000 } }) };
  await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 9 }, T);
  await DB().prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('false'))").run(); // offene Pinnwand (Name + PIN)
  // Tag 1 alles, Tag 2 alles, Tag 3 Frühstück und Mittag
  await call(C + 'orga/meals', { essen: {}, plan: { [D[0]]: M, [D[1]]: M, [D[2]]: ['fruehstueck', 'mittag'] } }, T);
  await call(C + 'orga/mealpolls', { signup: true, title: 'Mittag am letzten Tag', slots: [{ day: D[2], meal: 'mittag' }] }, T);
  const slot = (await call(C + 'anmeldung')).data.mealQuestions[0].slots[0].id;
  const reg = async (first: string, x: object) => { const r = await call(C + 'anmeldung', { email: first.toLowerCase() + '@example.invalid', inviteOk: false, persons: [{ firstName: first, lastName: 'Test', stay: 'night', days: [D[0], D[1]], ...x }] }); expect([first, r.status, r.data?.error]).toEqual([first, 201, undefined]); };
  await reg('Ja', { mealAnswers: { [slot]: true }, diet: 'veg' });
  await reg('Nein', { mealAnswers: { [slot]: false }, allergies: 'Nüsse' });
  await reg('Offen', { mealAnswers: { [slot]: true } });
  await DB().prepare("UPDATE registrants SET meal_answers = '{}' WHERE first_name = 'Offen'").run(); // vor der Frage angemeldet
  await reg('Gast', { stay: 'day', days: [D[1]], meals: true, diet: 'vegan' });
  await reg('Ohne', { stay: 'day', days: [D[1]], meals: false });
  await reg('Letzter', { stay: 'day', days: [D[2]], meals: false, mealAnswers: { [slot]: true } }); // ohne Essen, sagt aber „Ja“ zum Mittagessen
  await DB().prepare("UPDATE registrations SET status = 'confirmed'").run();
  // Pinnwand: jemand ohne Anmeldung isst laut Abfrage mit
  const paul = (await call(C + 'identify', { name: 'Paul P.', pin: '6148' })).data.token;
  await call(C + 'orga/mealpolls', { title: 'Pizza', active: true, openFrom: '', diets: ['veg'], slots: [{ day: D[1], meal: 'abend', deadline: D[1] + ' 12:00' }] }, T);
  const poll = (await call(C + 'meals', undefined, T)).data.polls[0];
  expect((await call(C + 'meals/' + poll.id + '/answer', { slots: [poll.slots[0].id], diet: 'veg', note: 'Sellerie' }, { person: paul })).status).toBe(200);

  const k = async () => (await call(C + 'orga/kueche', undefined, T)).data, sums = (x: { days: { meals: Cell[] }[] }) => x.days.map(d => d.meals.map(c => c.total));
  // Standard ohne Einstellung: volle Tage; die alte Abfrage ohne Art zählt noch mit, weil niemand „Volle Tage“ von Hand gewählt hat
  const standard = await k(); expect(standard.fullDays).toBe(true); expect(sums(standard)).toEqual([[3, 3, 3], [4, 4, 5], [3, 3, 0]]);
  expect((await call(C + 'orga/kueche/zaehlung', { full: false }, T)).data.fullDays).toBe(false);
  const genau = await k();
  expect([genau.fullDays, genau.pollOnly]).toEqual([false, 0]);
  // Anreise ab Abendessen, Abreise bis Frühstück, dazu „Ja“-Antworten und die Pinnwand-Abfrage
  expect(sums(genau)).toEqual([[0, 0, 3], [4, 4, 5], [3, 2, 0]]);

  // Umstellen: nur Admins, nur mit klarer Angabe
  expect((await call(C + 'orga/kueche/zaehlung', { full: true })).status).toBe(401);
  const orga = { token: (await call(C + 'orga/login', { key: (await call(C + 'orga/keys', { label: 'Theke' }, T)).data.key })).data.token };
  expect((await call(C + 'orga/kueche', undefined, orga)).status).toBe(200); expect((await call(C + 'orga/kueche/zaehlung', { full: true }, orga)).status).toBe(403);
  expect((await call(C + 'orga/kueche/zaehlung', { full: 'ja' }, T)).status).toBe(400);
  expect((await call(C + 'orga/kueche/zaehlung', { full: true }, T)).data).toEqual({ ok: true, fullDays: true });

  const voll = await k(), cell = (d: number, m: string) => voll.days[d].meals.find((c: Cell) => c.meal === m) as Cell;
  expect(voll.fullDays).toBe(true);
  // Jeden Tag gleich viele; am letzten Tag fehlt mittags nur, wer „Nein“ gesagt hat – und „Letzter“ kommt durch sein „Ja“ dazu
  expect(sums(voll)).toEqual([[3, 3, 3], [4, 4, 4], [3, 3, 0]]);
  expect(cell(2, 'mittag')).toMatchObject({ total: 3, veg: 1, no: 1, open: 1, reg: 3, plus: 0 });
  expect(cell(2, 'fruehstueck')).toMatchObject({ total: 3, no: 0, open: 0 });
  expect(cell(1, 'abend')).toMatchObject({ total: 4, veg: 1, vegan: 1, normal: 2, plus: 0 });
  for (const d of voll.days) for (const c of d.meals as Cell[]) expect(c.normal + c.veg + c.vegan).toBe(c.total);
  // Wer nur in der Pinnwand-Abfrage steht, wird genannt; seine Allergie verschwindet nie, als „vegetarisch“ zählt er nicht
  expect(voll.pollOnly).toBe(1); expect(voll.eaters).toBe(5);
  expect(voll.allergies.map((a: { text: string; eats: boolean }) => [a.text, a.eats])).toEqual([['Nüsse', true], ['Sellerie', false]]);
  expect(voll.diets.map((d: { diet: string }) => d.diet).sort()).toEqual(['veg', 'vegan']);
  // „Nein“ gesagt: die Allergie gilt bei dieser Mahlzeit nicht
  const nuss = voll.allergies[0].who; expect(cell(2, 'fruehstueck').special).toContain(nuss); expect(cell(2, 'mittag').special).not.toContain(nuss);

  // Küchen-Link rechnet genauso
  const link = (await call(C + 'orga/kueche/links', { names: false }, T)).data.key, seen = (await call(C + 'kueche', undefined, { headers: { 'x-kueche': link } })).data.kitchen;
  expect([seen.fullDays, seen.pollOnly]).toEqual([true, 1]); expect(sums(seen)).toEqual(sums(voll));

  // Zweite Abfrage an einem ganzen Tag: „Nein“ gilt für jede angebotene Mahlzeit, eine Zusage an anderer Stelle geht vor
  await call(C + 'orga/mealpolls', { signup: true, title: 'Letzter Tag', slots: [{ day: D[2], meal: 'ganztag' }] }, T);
  const day3 = (await call(C + 'anmeldung')).data.mealQuestions.flatMap((q: { slots: { id: string; meal: string }[] }) => q.slots).find((s: { meal: string }) => s.meal === 'ganztag').id;
  await DB().prepare("UPDATE registrants SET meal_answers = ? WHERE first_name = 'Nein'").bind(JSON.stringify({ [slot]: false, [day3]: false })).run();
  await DB().prepare("UPDATE registrants SET meal_answers = ? WHERE first_name = 'Ja'").bind(JSON.stringify({ [slot]: true, [day3]: false })).run();
  expect(sums(await k())[2]).toEqual([1, 3, 0]);

  // Protokoll, zurückstellen, ohne Essen in der Anmeldung nicht wählbar
  expect((await DB().prepare("SELECT action FROM audit_log WHERE action LIKE 'Küche zählt%'").all()).results.map((r: { action: string }) => r.action)).toEqual(['Küche zählt genau nach An- und Abreise', 'Küche zählt in vollen Tagen']);
  expect((await call(C + 'orga/kueche/zaehlung', { full: false }, T)).data.fullDays).toBe(false);
  expect(sums(await k()).slice(0, 2)).toEqual(sums(genau).slice(0, 2));
  const s = (await call(C + 'orga/anmeldung', undefined, T)).data.settings;
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...s, meals: { ...s.meals, offered: false } }, T)).status).toBe(200);
  expect((await call(C + 'orga/kueche/zaehlung', { full: true }, T)).status).toBe(409);
});
