import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { person?: string; token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (o.person) headers['x-person'] = o.person;
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Essensabfrage: Tage/Mahlzeiten wählbar, vor Con-Beginn offen, Ernährungsform, Schluss je Mahlzeit, Auswertung', async () => {
  // Con beginnt erst in 10 Tagen – Essensabfrage soll trotzdem gehen
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Essen', slug: 'essen-con', firstDay: day(10), lastDay: day(12), startTime: '17:00', endTime: '14:00' } })).data.token;
  const C = 'c/essen-con/';
  const anna = (await call(C + 'identify', { name: 'Anna', pin: '4826' })).data.token, bert = (await call(C + 'identify', { name: 'Bert', pin: '5937' })).data.token;
  expect((await call(C + 'orga/mealpolls', { title: 'Essen', slots: [{ day: day(10), meal: 'abend' }] }, { person: anna })).status).toBe(401);
  expect((await call(C + 'orga/mealpolls', { title: 'Essen', slots: [{ day: day(20), meal: 'abend' }] }, { token: admin })).data.error).toMatch(/Tage der Con/);
  const yesterdayStamp = day(-1) + ' 12:00';
  const save = await call(C + 'orga/mealpolls', { title: 'Essen am Wochenende', diets: ['veg', 'vegan'],
    slots: [{ day: day(10), meal: 'abend' }, { day: day(11), meal: 'mittag' }, { day: day(12), meal: 'mittag', deadline: yesterdayStamp }, { day: day(11), meal: 'ganztag' }] }, { token: admin });
  expect(save.status).toBe(200);
  const pid = save.data.id;
  const pub = (await call(C + 'meals', undefined, { token: admin })).data.polls[0];
  expect(pub.diets).toEqual(['veg', 'vegan']);
  expect(pub.slots.map((s: any) => s.meal)).toEqual(['abend', 'ganztag', 'mittag', 'mittag']); // ganzer Tag steht vor den Mahlzeiten
  const [abend, ganztag, mittag, closed] = pub.slots;
  expect(ganztag.label).toMatch(/^Ganzer Tag/);
  expect(new Date(abend.deadlineMs).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' })).toBe(day(9) + ' 21:00:00'); // Standard: 21 Uhr am Vortag
  expect((await call(C + 'meals/' + pid + '/answer', { slots: [abend.id, mittag.id], diet: 'vegan', note: 'Nussallergie' }, { person: anna })).status).toBe(200);
  expect((await call(C + 'meals/' + pid + '/answer', { slots: [ganztag.id] }, { person: (await call(C + 'identify', { name: 'Carl', pin: '6152' })).data.token })).status).toBe(200);
  expect((await call(C + 'meals/' + pid + '/answer', { slots: [abend.id], diet: 'halal' }, { person: bert })).data.error).toMatch(/nicht angeboten/);
  expect((await call(C + 'meals/' + pid + '/answer', { slots: [closed.id] }, { person: bert })).data.error).toMatch(/Schluss vorbei/);
  await call(C + 'meals/' + pid + '/answer', { slots: [abend.id] }, { person: bert });
  expect((await call(C + 'board')).data.meals[0].slots[0].counts).toBeUndefined(); // Pinnwand: keine Summen
  expect((await call(C + 'meals')).data.polls[0].slots[0].counts).toBeUndefined();  // öffentlich: keine Summen
  const b = (await call(C + 'meals', undefined, { token: admin })).data.polls[0];      // Orga: Summen
  expect(b.slots[0].counts).toEqual({ total: 2, normal: 1, veg: 0, vegan: 1 });
  expect(b.slots[1].counts.total).toBe(1); // ganzer Tag: Carl
  expect(b.slots[2].counts.total).toBe(1);
  expect(JSON.stringify(b)).not.toContain('Anna');
  const mine = (await call(C + 'meals/mine', undefined, { person: anna })).data;
  expect(mine.entries[0]).toMatchObject({ diet: 'vegan', note: 'Nussallergie' });
  expect(mine.slots.sort()).toEqual([abend.id, mittag.id].sort());
  // „Nein, danke“ ist auch eine Antwort: bleibt gespeichert, zählt nirgends mit und behält weder Ernährungsform noch Hinweis
  const dora = (await call(C + 'identify', { name: 'Dora', pin: '7391' })).data.token;
  expect((await call(C + 'meals/' + pid + '/answer', { slots: [] }, { person: dora })).status).toBe(200);
  await call(C + 'meals/' + pid + '/answer', { slots: [mittag.id], diet: 'veg', note: 'keine Pilze' }, { person: dora });
  await call(C + 'meals/' + pid + '/answer', { slots: [], diet: 'veg', note: 'keine Pilze' }, { person: dora });
  expect((await call(C + 'meals/mine', undefined, { person: dora })).data).toMatchObject({ entries: [{ poll_id: pid, diet: 'normal', note: '' }], slots: [] });
  expect((await call(C + 'meals', undefined, { token: admin })).data.polls[0].slots.map((s: any) => s.counts.total)).toEqual([2, 1, 1, 0]);
  const rep = (await call(C + 'orga/mealpolls/' + pid + '/report', undefined, { token: admin })).data;
  expect(rep.people.filter((p: any) => p.slotId === abend.id).map((p: any) => p.name + ':' + p.diet)).toEqual(['Anna:vegan', 'Bert:normal']);
  // Bearbeiten: Mahlzeit entfernen löscht ihre Antworten, andere bleiben
  await call(C + 'orga/mealpolls', { id: pid, title: 'Essen am Wochenende', diets: ['veg', 'vegan'], slots: [{ day: day(10), meal: 'abend' }] }, { token: admin });
  const after = (await call(C + 'meals', undefined, { token: admin })).data.polls[0];
  expect(after.slots).toHaveLength(1); expect(after.slots[0].id).toBe(abend.id); expect(after.slots[0].counts.total).toBe(2);
  // Inaktiv: öffentlich unsichtbar, Antworten gesperrt
  await call(C + 'orga/mealpolls', { id: pid, title: 'x', active: false, slots: [{ day: day(10), meal: 'abend' }] }, { token: admin });
  expect((await call(C + 'meals')).data.polls).toEqual([]);
  expect((await call(C + 'meals/' + pid + '/answer', { slots: [] }, { person: anna })).status).toBe(404);
  expect((await call(C + 'orga/mealpolls/' + pid + '/delete', {}, { token: admin })).status).toBe(200);
});
