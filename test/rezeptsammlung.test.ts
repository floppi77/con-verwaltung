import { exports } from 'cloudflare:workers';
import { beforeAll, expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; lang?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.lang) headers.cookie = 'cv_lang=' + o.lang;
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

const T = { token: '' };
beforeAll(async () => {
  T.token = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Rezepte', slug: 'rezepte', firstDay: day(30), lastDay: day(31), startTime: '14:00', endTime: '15:00' } })).data.token;
});

it('Rezeptsammlung: Vorlagen mit Allergenen, ändern, ausblenden, wiederherstellen, eigene Rezepte, Übernahme in eine Mahlzeit', async () => {
  const C = 'c/rezepte/';
  await call('cons/status', { slug: 'rezepte', status: 'active' }, T);
  expect((await call(C + 'orga/rezeptsammlung')).status).toBe(401);
  const lib = async () => (await call(C + 'orga/rezeptsammlung', undefined, T)).data;
  let L = await lib();
  expect(L.recipes).toHaveLength(20);
  expect(L.allergens).toHaveLength(14);
  expect(L.guide.length).toBeGreaterThan(5);
  expect(L.recipes.filter((r: any) => r.diet === 'vegan')).toHaveLength(7);
  const english = async () => (await call(C + 'orga/rezeptsammlung', undefined, { ...T, lang: 'en' })).data;
  const en = await english();
  expect(en.guide[0].title).toBe('Before you start');
  expect(en.recipes).toHaveLength(20);
  for (const de of L.recipes) {
    const translated = en.recipes.find((r: any) => r.id === de.id);
    expect(translated.steps).not.toEqual(de.steps);
    expect(translated.items.map((i: any) => ({ ...i, name: '' }))).toEqual(de.items.map((i: any) => ({ ...i, name: '' })));
    expect(translated.allergens).toEqual(de.allergens);
    expect(translated.maybe).toEqual(de.maybe);
  }
  const tray = en.recipes.find((r: any) => r.id === 'ofengemuese-feta');
  expect(tray.title).toBe('Roasted vegetables with potatoes and feta');
  expect(tray.items.map((i: any) => i.name)).toContain('Olive oil');
  const carb = L.recipes.find((r: any) => r.id === 'spaghetti-carbonara');
  expect(carb).toMatchObject({ builtin: true, modified: false, base: 4, allergens: ['Gluten', 'Ei', 'Milch'] });
  // Allergen-Tabelle ergänzt die Vorlage: Gemüsebrühe → Sellerie möglich
  expect(L.recipes.find((r: any) => r.id === 'linsensuppe').maybe).toContain('Sellerie');
  // Vorlage ändern, dann wiederherstellen
  const changed = { ...carb, title: 'Carbonara (Con-Art)', items: [...carb.items, { name: 'Erbsen, TK', amount: '200', unit: 'g' }] };
  expect((await call(C + 'orga/rezeptsammlung/speichern', changed, T)).data.ok).toBe(true);
  L = await lib();
  expect(L.recipes.find((r: any) => r.id === 'spaghetti-carbonara')).toMatchObject({ title: 'Carbonara (Con-Art)', modified: true });
  expect((await english()).recipes.find((r: any) => r.id === carb.id).title).toBe(changed.title);
  await call(C + 'orga/rezeptsammlung/zuruecksetzen', { id: 'spaghetti-carbonara' }, T);
  expect((await lib()).recipes.find((r: any) => r.id === 'spaghetti-carbonara')).toMatchObject({ title: 'Spaghetti Carbonara', modified: false });
  // Vorlage ausblenden und wieder einblenden
  await call(C + 'orga/rezeptsammlung/loeschen', { id: 'shakshuka' }, T);
  L = await lib();
  expect(L.recipes).toHaveLength(19);
  expect(L.hidden).toEqual([{ id: 'shakshuka', title: expect.any(String) }]);
  await call(C + 'orga/rezeptsammlung/zuruecksetzen', { id: 'shakshuka' }, T);
  expect((await lib()).recipes).toHaveLength(20);
  // eigenes Rezept: Prüfungen, Allergene aus dem Namen, Schritte aus Text
  const bad = (b: object) => call(C + 'orga/rezeptsammlung/speichern', { title: 'X', diet: 'vegan', base: 4, items: [{ name: 'Reis', amount: 100, unit: 'g' }], ...b }, T);
  expect((await bad({ diet: 'fisch' })).status).toBe(400);
  expect((await bad({ base: 6 })).status).toBe(400);
  expect((await bad({ items: [] })).status).toBe(400);
  const own = await call(C + 'orga/rezeptsammlung/speichern', { title: 'Tofu-Pfanne', category: 'Pfanne', diet: 'vegan', minutes: '25', base: 2,
    items: [{ name: 'Tofu', amount: '200', unit: 'g' }, { name: 'Sojasoße', amount: '2', unit: 'EL', pantry: true }, { name: 'Sesam', amount: '1', unit: 'EL', allergens: [] }, { name: 'Salz', amount: '5', unit: 'nach Bedarf' }],
    steps: '1. Tofu würfeln.\n\n2) Scharf anbraten.\n- Mit Soße ablöschen.', note: 'Dazu Reis.' }, T);
  expect(own.data.ok).toBe(true);
  const mine = (await lib()).recipes.find((r: any) => r.id === own.data.id);
  expect(mine).toMatchObject({ builtin: false, minutes: 25, steps: ['Tofu würfeln.', 'Scharf anbraten.', 'Mit Soße ablöschen.'], allergens: ['Soja'], maybe: ['Gluten'] });
  expect(mine.items[1]).toMatchObject({ pantry: true });
  expect(mine.items[3]).toMatchObject({ amount: null, unit: 'nach Bedarf' });
  await call(C + 'orga/rezeptsammlung/speichern', { ...mine, title: 'Tofu-Pfanne scharf' }, T);
  expect((await lib()).recipes.find((r: any) => r.id === own.data.id).title).toBe('Tofu-Pfanne scharf');
  // Übernahme in eine Mahlzeit (Selbstversorger): Zubereitung und Allergene, Pinnwand zeigt das Gericht mit Allergenen
  await call(C + 'orga/meals', { essen: {}, selfCater: true }, T);
  const chili = (await lib()).recipes.find((r: any) => r.id === 'chili-sin-carne');
  expect((await call(C + 'orga/kochen/rezept', { day: day(30), meal: 'abend', title: chili.title, base: chili.base, target: 'alle', items: chili.items, steps: chili.steps, note: chili.note, source: chili.id }, T)).data.ok).toBe(true);
  const k = (await call(C + 'orga/kochen', undefined, T)).data;
  expect(k.recipes[0]).toMatchObject({ title: 'Chili sin Carne', source: 'chili-sin-carne', steps: chili.steps, allergens: chili.allergens, maybe: chili.maybe });
  const board = (await call(C + 'board')).data;
  const cooking = board.infos?.cooking ?? (await call(C + 'infos')).data?.cooking;
  expect(cooking.recipes).toEqual([{ day: day(30), meal: 'abend', title: 'Chili sin Carne', target: 'alle', allergens: chili.allergens, maybe: chili.maybe }]);
  // löschen
  await call(C + 'orga/rezeptsammlung/loeschen', { id: own.data.id }, T);
  expect((await lib()).recipes.some((r: any) => r.id === own.data.id)).toBe(false);
  expect((await call(C + 'orga/rezeptsammlung/zuruecksetzen', { id: own.data.id }, T)).status).toBe(400);
});

it('Verpflegung: „Keine“ auch bei Übernachtung – kein Essen, Preis ohne Verpflegung', async () => {
  const C = 'c/ohne/';
  expect((await call('cons', { name: 'Ohne', slug: 'ohne', firstDay: day(30), lastDay: day(31), startTime: '14:00', endTime: '15:00', status: 'active' }, T)).status).toBe(201);
  const s = await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'OH', dayGuests: true, overnight: true, roomChoice: false, admission: 'auto',
    meals: { offered: true, overnight: 'none', dayGuests: 'required' }, prices: { dayGuest: 1000, night: 2500 } }, T);
  expect(s.status).toBe(200);
  const f = (await call(C + 'anmeldung')).data;
  expect(f.meals).toMatchObject({ night: 'none', day: 'required' });
  const r = await call(C + 'anmeldung', { email: 'nina@example.org', inviteOk: false, persons: [{ firstName: 'Nina', lastName: 'Nacht', stay: 'night', gender: 'w', days: [day(30)], meals: true }] });
  expect(r.status).toBe(201);
  const L = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0];
  expect(L.amount).toBe(2500);
  const k = (await call(C + 'orga/kueche', undefined, T)).data;
  expect(k.days.every((d: any) => d.meals.every((m: any) => m.total === 0))).toBe(true);
});

it('Allergen-Vorschlag kennt gängige Käse- und Gebäcksorten', async () => {
  const { allergensFor } = await import('../src/module/rezepte/allergens');
  for (const [name, a] of [['Cheddar', 'Milch'], ['Halloumi', 'Milch'], ['Gorgonzola', 'Milch'], ['Camembert', 'Milch'], ['Brie', 'Milch'], ['Semmeln', 'Gluten'], ['Brezeln', 'Gluten'], ['Croissants', 'Gluten']]) {
    const r = allergensFor(name);
    expect([...r.allergens, ...r.maybe], name).toContain(a);
  }
});
