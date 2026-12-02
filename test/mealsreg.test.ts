import { exports } from 'cloudflare:workers';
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
  await call('cons/status', { slug: 'essen', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, maxPeople: 1, dayGuests: true, overnight: false,
    meals: { offered: true, dayGuests: 'optional', veg: true, vegan: true }, prices: { dayGuest: 1000, mealsDay: 1200 } }, T);
  const a = await call(C + 'anmeldung', { email: 'a@example.org', persons: [{ firstName: 'Ida', lastName: 'Imbiss', stay: 'day', days: [day(21), day(22)], meals: true, diet: 'vegan' }] });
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
  const w = await call(C + 'anmeldung', { email: 'w@example.org', persons: [{ firstName: 'Wim', lastName: 'Warte', stay: 'day', days: [day(21)], meals: true, diet: 'normal' }] });
  expect(w.data.status).toBe('waitlist');
  // Essen ausgeschaltet: nichts
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, maxPeople: 1, dayGuests: true, overnight: false, meals: { offered: false } }, T);
  expect((await call(C + 'meals/mine', undefined, { person: link.token })).data.registration).toBeNull();

  // Mittag am letzten Tag: eine Abfrage mit einem Feld, Antwort mit Ernährungsform
  const poll = await call(C + 'orga/mealpolls', { title: 'Mittag', active: true, openFrom: '', diets: ['veg', 'vegan'], slots: [{ day: day(22), meal: 'mittag', deadline: day(21) + ' 21:00' }] }, T);
  expect(poll.status).toBeLessThan(300);
  const p = (await call(C + 'meals', undefined, T)).data.polls[0];
  expect(p.slots).toHaveLength(1);
  expect((await call(C + 'meals/' + p.id + '/answer', { slots: [p.slots[0].id], diet: 'vegan', note: '' }, { person: link.token })).status).toBe(200);
  expect((await call(C + 'meals', undefined, T)).data.polls[0].slots[0].counts).toMatchObject({ total: 1, vegan: 1 });
});
