import { expect, it } from 'vitest';
import { C, DB, call, con, day } from './hilfen-anmeldung';

/* Rückfragen zum Essen auf der Pinnwand: Jede Person zählt je Mahlzeit höchstens einmal, ihre neueste Antwort gilt. */
const D = [day(30), day(31), day(32)], M = ['fruehstueck', 'mittag', 'abend'];
type Cell = { meal: string; total: number; normal: number; veg: number; vegan: number; reg: number; off: number; moved: number; plus: number; special: string[] };
type Extra = { title: string; meal: string; kind: string; total: number; normal: number; veg: number; vegan: number; special: string[] };
let token = '';
async function start() {
  // eine Instanz je Datei: Einrichten beim ersten Test, danach nur leeren
  if (token) { await call(C + 'orga/kueche/zaehlung', { full: false }, { token }); for (const t of ['meal_polls', 'registrants', 'registrations', 'people', 'orga_keys', 'lockouts']) await DB().prepare('DELETE FROM ' + t).run(); return helpers({ token }); }
  const T = { token: token = await con({ overnight: true, roomChoice: false, admission: 'auto', askAllergies: true, askGender: false, meals: { offered: true, overnight: 'included', dayGuests: 'optional', veg: true, vegan: true }, prices: { dayGuest: 1000, dayGuestMeals: 2200, night: 3000 } }) };
  await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 30 }, T);
  await DB().prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('false'))").run();
  await call(C + 'orga/meals', { essen: { [D[0]]: { abend: '18:30' }, [D[1]]: { mittag: '12:30', abend: '18:30' } }, plan: { [D[0]]: M, [D[1]]: M, [D[2]]: ['fruehstueck', 'mittag'] } }, T);
  await call(C + 'orga/kueche/zaehlung', { full: false }, T); // diese Tests rechnen genau nach An- und Abreise
  return helpers(T);
}
function helpers(T: { token: string }) {
  /** Angemeldete Person mit eigenem Platz auf der Pinnwand; verknüpft wie nach der Zusage. */
  const person = async (first: string, reg: object | null) => {
    const token = (await call(C + 'identify', { name: first + ' T.', pin: '6148' })).data.token;
    const id: string = (await DB().prepare('SELECT id FROM people WHERE name = ?').bind(first + ' T.').first()).id;
    if (reg) {
      const r = await call(C + 'anmeldung', { email: first.toLowerCase() + '@example.invalid', inviteOk: false, persons: [{ firstName: first, lastName: 'Test', stay: 'night', days: [D[0], D[1]], ...reg }] });
      expect([first, r.status, r.data?.error]).toEqual([first, 201, undefined]);
      await DB().prepare("UPDATE registrations SET status = 'confirmed'").run();
      await DB().prepare('UPDATE registrants SET person_id = ? WHERE first_name = ?').bind(id, first).run();
    }
    return { id, person: token };
  };
  const ask = async (title: string, kind: string | undefined, slots: [number, string][], diets = ['veg', 'vegan']) => {
    const r = await call(C + 'orga/mealpolls', { title, kind, active: true, openFrom: '', diets, slots: slots.map(([d, meal]) => ({ day: D[d], meal, deadline: D[d] + ' 08:00' })) }, T);
    expect([title, r.status, r.data?.error]).toEqual([title, 200, undefined]);
    return (await call(C + 'meals', undefined, T)).data.polls.find((p: { title: string }) => p.title === title) as { id: string; kind: string; slots: { id: string; day: string; meal: string }[] };
  };
  const answer = async (who: { person: string }, poll: { id: string; slots: { id: string }[] }, slots: string[], diet = 'normal', note = '') => {
    const r = await call(C + 'meals/' + poll.id + '/answer', { slots, diet, note }, { person: who.person }); expect(r.status).toBe(200);
    await new Promise(ok => setTimeout(ok, 3)); // eigener Zeitpunkt je Antwort
  };
  const kitchen = async () => (await call(C + 'orga/kueche', undefined, T)).data;
  const cell = (k: { days: { meals: Cell[] }[] }, d: number, m: string) => k.days[d].meals.find(c => c.meal === m)!;
  return { T, person, ask, answer, kitchen, cell };
}

it('Rückfragen: Nein zieht ab, Ja kommt dazu, „stattdessen“ zählt nur dort, „zusätzlich“ ändert nichts, neueste Antwort gilt', async () => {
  const { T, person, ask, answer, kitchen, cell } = await start();
  const anna = await person('Anna', { diet: 'veg' }), ben = await person('Ben', { allergies: 'Nüsse' }), cleo = await person('Cleo', { stay: 'day', days: [D[1]], meals: false }), dora = await person('Dora', null);
  const k0 = await kitchen(); expect(cell(k0, 1, 'abend')).toMatchObject({ total: 2, veg: 1, normal: 1, reg: 2, off: 0, moved: 0, plus: 0 });

  const mit = await ask('Wer ist da?', 'mit', [[1, 'abend']]); expect(mit.kind).toBe('mit');
  await answer(anna, mit, []); await answer(cleo, mit, [mit.slots[0].id], 'vegan'); await answer(dora, mit, [mit.slots[0].id]);
  let k = await kitchen();
  expect(cell(k, 1, 'abend')).toMatchObject({ total: 3, normal: 2, veg: 0, vegan: 1, reg: 2, off: 1, moved: 0, plus: 2 });
  expect(cell(k, 1, 'mittag')).toMatchObject({ total: 2, off: 0 }); // andere Mahlzeiten bleiben

  // Pizza: Ben wechselt, seine Allergie zählt dort und nicht beim Abendessen; Dora wechselt auch
  const pizza = await ask('Pizza', 'statt', [[1, 'abend']]);
  await answer(ben, pizza, [pizza.slots[0].id]); await answer(dora, pizza, [pizza.slots[0].id]); await answer(anna, pizza, []); // Nein zur Pizza ändert Annas Absage nicht
  k = await kitchen();
  expect(cell(k, 1, 'abend')).toMatchObject({ total: 1, vegan: 1, reg: 2, off: 1, moved: 1, plus: 1 });
  expect(k.days[1].extras).toMatchObject([{ title: 'Pizza', meal: 'abend', kind: 'statt', total: 2, normal: 2 }]);
  const nuss = k.allergies.find((a: { text: string }) => a.text === 'Nüsse');
  expect(nuss.eats).toBe(true); expect(k.days[1].extras[0].special).toContain(nuss.who); expect(cell(k, 1, 'abend').special).not.toContain(nuss.who);

  // Danach wieder „esse mit“: Die neueste Antwort gewinnt, Ben zählt nur noch beim Abendessen
  await answer(ben, mit, [mit.slots[0].id]);
  k = await kitchen();
  expect(cell(k, 1, 'abend')).toMatchObject({ total: 2, moved: 0, plus: 1 }); expect(k.days[1].extras[0].total).toBe(1);

  // Zusätzlich: eigene Zahl, Mahlzeiten unverändert
  const grill = await ask('Grillen', 'extra', [[1, 'mittag']]);
  await answer(anna, grill, [grill.slots[0].id], 'normal'); await answer(ben, grill, []);
  const k2 = await kitchen();
  expect(k2.days[1].meals).toEqual(k.days[1].meals); expect(k2.days[1].extras.find((x: Extra) => x.title === 'Grillen')).toMatchObject({ kind: 'extra', total: 1 });

  // Dieselben Regeln in vollen Tagen
  expect((await call(C + 'orga/kueche/zaehlung', { full: true }, T)).status).toBe(200);
  expect(cell(await kitchen(), 1, 'abend')).toMatchObject({ total: 2, reg: 2, off: 1, plus: 1 });
  await call(C + 'orga/kueche/zaehlung', { full: false }, T);

  // Mein Plan passt dazu: Anna isst abends nicht, hat aber das Grillen; Dora isst Pizza statt Abendessen
  const plan = async (p: { person: string }) => (await call(C + 'plan', undefined, { person: p.person })).data.items.filter((i: { kind: string }) => i.kind === 'meal').map((i: { title: string }) => i.title);
  expect(await plan(anna)).toEqual(['Abendessen', 'Grillen', 'Mittagessen']);
  expect(await plan(dora)).toEqual(['Pizza']);
  // Küchen-Link: gleiche Zahlen, keine Kennungen der Rückfragen
  const link = (await call(C + 'orga/kueche/links', { names: false }, T)).data.key, raw = await call(C + 'kueche', undefined, { headers: { 'x-kueche': link } });
  expect(raw.data.kitchen.days[1].extras.map((x: Extra) => [x.title, x.total])).toEqual(k2.days[1].extras.map((x: Extra) => [x.title, x.total]));
  expect(JSON.stringify(raw.data)).not.toContain(pizza.slots[0].id); expect(JSON.stringify(raw.data)).not.toContain(ben.id);

  // Ausschalten: Die Anmeldung gilt wieder
  await DB().prepare('UPDATE meal_polls SET active = 0').run();
  expect((await kitchen()).days[1].meals).toEqual(k0.days[1].meals);
});

it('Antwort bei der Anmeldung und auf der Pinnwand: die spätere gilt', async () => {
  const { T, person, ask, answer, kitchen, cell } = await start();
  await call(C + 'orga/mealpolls', { signup: true, title: 'Mittag am letzten Tag', slots: [{ day: D[2], meal: 'mittag' }] }, T);
  const slot = (await call(C + 'anmeldung')).data.mealQuestions[0].slots[0].id;
  const anna = await person('Anna', { mealAnswers: { [slot]: false } }), rid: string = (await DB().prepare("SELECT id FROM registrants WHERE first_name = 'Anna'").first()).id;
  expect(cell(await kitchen(), 2, 'mittag')).toMatchObject({ total: 0, no: 0 }); // zählte ohnehin nicht: Abreise nach dem Frühstück
  await new Promise(ok => setTimeout(ok, 3));
  const mit = await ask('Letztes Mittagessen', 'mit', [[2, 'mittag']]);
  await answer(anna, mit, [mit.slots[0].id]);
  expect(cell(await kitchen(), 2, 'mittag')).toMatchObject({ total: 1, plus: 1 });
  expect((await call(C + 'orga/anmeldung/person/' + rid + '/essen', { slotId: slot, value: true }, T)).status).toBe(200);
  await answer(anna, mit, []); expect(cell(await kitchen(), 2, 'mittag')).toMatchObject({ total: 0, reg: 1, off: 1 });
  // Orga trägt danach „Ja“ neu ein: erst Nein, dann Ja – die Anmeldung ist wieder neuer
  await call(C + 'orga/anmeldung/person/' + rid + '/essen', { slotId: slot, value: false }, T); await call(C + 'orga/anmeldung/person/' + rid + '/essen', { slotId: slot, value: true }, T);
  expect(cell(await kitchen(), 2, 'mittag')).toMatchObject({ total: 1, reg: 1, off: 0 });
});

it('Rechte und Eingaben: Art nur aus der Liste, Mahlzeiten-Abfrage der Anmeldung nur für Admins, alte Rückfragen bleiben ohne Art', async () => {
  const { T, person, ask, answer, kitchen, cell } = await start();
  expect((await call(C + 'orga/mealpolls', { title: 'X', kind: 'quatsch', slots: [{ day: D[1], meal: 'abend', deadline: D[1] + ' 08:00' }] }, T)).status).toBe(400);
  const orga = { token: (await call(C + 'orga/login', { key: (await call(C + 'orga/keys', { label: 'Theke' }, T)).data.key })).data.token };
  const q = { signup: true, title: 'Mittag', slots: [{ day: D[2], meal: 'mittag' }] };
  expect((await call(C + 'orga/mealpolls', q, orga)).status).toBe(403);
  const id = (await call(C + 'orga/mealpolls', q, T)).data.id;
  expect((await call(C + 'orga/mealpolls/' + id + '/delete', {}, orga)).status).toBe(403);
  expect((await call(C + 'orga/mealpolls/' + id + '/delete', {}, T)).status).toBe(200);
  expect((await call(C + 'orga/mealpolls', { title: 'Pizza', kind: 'statt', slots: [{ day: D[1], meal: 'abend', deadline: D[1] + ' 08:00' }] }, orga)).status).toBe(200);
  // Ohne Art: Ja kommt dazu, falls noch nicht gezählt, Nein ändert nichts
  const alt = await ask('Alte Abfrage', undefined, [[1, 'abend']]), anna = await person('Anna', {}), dora = await person('Dora', null);
  expect(alt.kind).toBe(''); await answer(anna, alt, []); await answer(dora, alt, [alt.slots[0].id]);
  expect(cell(await kitchen(), 1, 'abend')).toMatchObject({ total: 2, reg: 1, off: 0, plus: 1 });
  // Art nachträglich wählen: Die vorhandenen Antworten bekommen ihre Bedeutung
  await call(C + 'orga/mealpolls', { id: alt.id, title: 'Alte Abfrage', kind: 'mit', active: true, slots: [{ day: D[1], meal: 'abend', deadline: D[1] + ' 08:00' }] }, T);
  expect(cell(await kitchen(), 1, 'abend')).toMatchObject({ total: 1, reg: 1, off: 1, plus: 1 });
});

it.each([[20261228, 'genau'], [4711, 'genau'], [99, 'voll'], [31337, 'voll'], [815, 'standard'], [2027, 'standard']] as [number, string][])('Gegenrechnung %i, Zählweise %s: zufällige Antworten, unabhängig Person für Person nachgezählt', async (start0, mode) => {
  const { T, person, ask, answer, kitchen } = await start(), full = mode !== 'genau';
  if (mode === 'voll') await call(C + 'orga/kueche/zaehlung', { full: true }, T);
  if (mode === 'standard') await DB().prepare("UPDATE cons SET settings = json_remove(settings, '$.mealCount')").run();
  let seed = start0; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  const polls = [await ask('A', 'mit', [[1, 'mittag'], [1, 'abend']]), await ask('B', 'statt', [[1, 'abend'], [2, 'ganztag']]), await ask('C', 'extra', [[1, 'mittag']]), await ask('D', 'mit', [[1, 'ganztag'], [2, 'mittag']]), await ask('E', 'statt', [[1, 'abend']])];
  const kinds = ['mit', 'statt', 'extra', 'mit', 'statt'], DIETS = ['normal', 'veg', 'vegan'], plan = [M, M, ['fruehstueck', 'mittag']];
  const log: { who: number; poll: number; slot: number; yes: boolean; diet: string }[] = [], base: { eats: Set<string>; diet: string }[] = [];
  for (let i = 0; i < 14; i++) {
    const type = rnd(4), diet = DIETS[rnd(3)], day1 = [D[1]];
    const p = await person('P' + String.fromCharCode(97 + i), type === 3 ? null : type === 2 ? { stay: 'day', days: day1, meals: false, diet } : type === 1 ? { stay: 'day', days: day1, meals: true, diet } : { diet });
    base.push({ diet: type === 3 ? '' : diet, eats: new Set(type === 0 ? full ? ['0fruehstueck', '0mittag', '0abend', '1fruehstueck', '1mittag', '1abend', '2fruehstueck', '2mittag'] : ['0abend', '1fruehstueck', '1mittag', '1abend', '2fruehstueck'] : type === 1 ? ['1fruehstueck', '1mittag', '1abend'] : []) });
    for (let n = rnd(6); n > 0; n--) {
      const x = rnd(5), d = DIETS[rnd(3)], picked = polls[x].slots.map(() => rnd(2) === 1);
      await answer(p, polls[x], polls[x].slots.filter((_, j) => picked[j]).map(s => s.id), d);
      picked.forEach((yes, j) => log.push({ who: i, poll: x, slot: j, yes, diet: d }));
    }
  }
  // Unabhängig: je Person alle Antworten der Reihe nach anwenden, die letzte zu einer Mahlzeit überschreibt die früheren
  const want: Record<string, { total: number; d: Record<string, number> }> = {}, hit = (key: string, diet: string) => { const o = want[key] = want[key] || { total: 0, d: { normal: 0, veg: 0, vegan: 0 } }; o.total++; o.d[diet]++; };
  base.forEach((b, i) => {
    const last = new Map<string, typeof log[number]>(); for (const a of log.filter(l => l.who === i)) last.set(a.poll + '/' + a.slot, a);
    const order = log.filter(a => [...last.values()].includes(a)); // jede Rückfrage nur mit ihrer letzten Antwort, in zeitlicher Folge
    for (let d = 0; d < 3; d++) for (const m of plan[d]) {
      let now = b.eats.has(d + m) ? 'essen' : '', diet = b.diet || 'normal';
      for (const a of order) {
        const s = polls[a.poll].slots[a.slot]; if (s.day !== D[d] || (s.meal !== 'ganztag' && s.meal !== m)) continue;
        if (kinds[a.poll] === 'mit') { now = a.yes ? 'essen' : ''; diet = a.yes ? a.diet : diet; }
        else if (kinds[a.poll] === 'statt' && a.yes) now = 'B' === 'ABCDE'[a.poll] ? 'B' + a.slot : 'E' + a.slot;
      }
      if (now === 'essen') hit(d + m, diet);
      else if (now) (b as unknown as { alt?: Set<string> }).alt = new Set([...((b as unknown as { alt?: Set<string> }).alt || []), now]);
    }
    for (const a of order) { const name = 'ABCDE'[a.poll] + a.slot, alt = (b as unknown as { alt?: Set<string> }).alt; if (a.yes && (kinds[a.poll] === 'extra' || alt?.has(name))) hit('x' + name, a.diet); }
  });
  const k = await kitchen(), got: typeof want = {};
  k.days.forEach((d: { meals: Cell[]; extras: Extra[]; date: string }, i: number) => {
    for (const c of d.meals) { expect(c.reg - c.off - c.moved + c.plus).toBe(c.total); expect(c.normal + c.veg + c.vegan).toBe(c.total); if (c.total) got[i + c.meal] = { total: c.total, d: { normal: c.normal, veg: c.veg, vegan: c.vegan } }; }
    for (const x of d.extras) { const p = polls['ABCDE'.indexOf(x.title)], j = p.slots.findIndex(s => s.day === d.date && s.meal === x.meal); if (x.total) got['x' + x.title + j] = { total: x.total, d: { normal: x.normal, veg: x.veg, vegan: x.vegan } }; }
  });
  expect(got).toEqual(want); expect(Object.keys(want).length).toBeGreaterThan(7);
}, 60000);

it('Update: Wer früher geantwortet und eine Mahlzeit nicht gewählt hat, gilt dort als abgesagt; nach dem Schluss Geändertes zählt nicht', async () => {
  const { person, ask, answer } = await start();
  const poll = await ask('Alt', undefined, [[1, 'mittag'], [1, 'abend']]), anna = await person('Anna', null); await answer(anna, poll, [poll.slots[0].id]);
  const rows = async () => (await DB().prepare('SELECT slot_id FROM meal_refusals WHERE person_id = ?').bind(anna.id).all()).results.map((x: { slot_id: string }) => x.slot_id);
  expect(await rows()).toEqual([poll.slots[1].id]); await DB().prepare('DELETE FROM meal_refusals').run();
  // @ts-ignore – Migrationen aus der Testumgebung
  const { env } = await import('cloudflare:test'), sql = (env as any).TEST_MIGRATIONS.find((m: { name: string }) => m.name.startsWith('0080')).queries.find((q: string) => /INSERT INTO meal_refusals/.test(q));
  await DB().prepare(sql).run(); expect(await rows()).toEqual([poll.slots[1].id]);
  await DB().prepare('DELETE FROM meal_refusals').run(); await DB().prepare('UPDATE meal_slots SET deadline_ms = 1').run();
  await DB().prepare(sql).run(); expect(await rows()).toEqual([]);
});
