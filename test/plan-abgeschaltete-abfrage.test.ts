// „Mein Plan“ zeigt keine Mahlzeiten aus abgeschalteten Essensabfragen.
import { expect, it } from 'vitest';
import { con, day } from './hilfen-anmeldung';
import { C, DB, call, konten, kostenlos } from './hilfen-konto';

it('Abfrage abgeschaltet → Mahlzeit verschwindet aus dem Plan, wieder an → da', async () => {
  const admin = await con(kostenlos), T = { token: admin };
  const [a] = await konten(admin, ['Anna']);
  await DB().prepare("UPDATE cons SET settings = json_set(settings, '$.essen', json(?))").bind(JSON.stringify({ [day(30)]: { mittag: '12:30–13:15 Uhr' } })).run();
  const poll = await call(C + 'orga/mealpolls', { title: 'Mittagessen', slots: [{ day: day(30), meal: 'mittag' }] }, T);
  const slot = (await call(C + 'meals', undefined, T)).data.polls[0].slots[0].id;
  expect((await call(C + 'meals/' + poll.data.id + '/answer', { slots: [slot] }, { person: a.person })).status).toBe(200);
  const meals = async () => (await call(C + 'plan', undefined, { person: a.person })).data.items.filter((i: any) => i.kind === 'meal').length;
  expect(await meals()).toBe(1);
  const save = (active: boolean) => call(C + 'orga/mealpolls', { id: poll.data.id, title: 'Mittagessen', active, slots: [{ day: day(30), meal: 'mittag' }] }, T);
  expect((await save(false)).status).toBe(200);
  expect((await call(C + 'meals', undefined, { person: a.person })).data.polls).toHaveLength(0);
  expect(await meals()).toBe(0);
  expect((await save(true)).status).toBe(200);
  expect(await meals()).toBe(1);
});
