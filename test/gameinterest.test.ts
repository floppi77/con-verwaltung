import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; person?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.140' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Interesse an mitgebrachten Spielen: nur bestätigt und bezahlt, je Titel einmal, Zählung für die Heatmap', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Spiele', slug: 'spiele', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '13:00' } })).data.token;
  const C = 'c/spiele/', T = { token: admin };
  await call('cons/status', { slug: 'spiele', status: 'active' }, T); await (env as any).DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('false')) WHERE slug = ?").bind('spiele').run(); // offene Pinnwand (Name + PIN)
  // ohne Anmeldung: alle auf der Pinnwand dürfen
  const bea = (await call(C + 'identify', { name: 'Bea', pin: '6148' })).data.token;
  expect((await call(C + 'games', { title: 'Azul', lendable: true, note: '' }, { person: bea })).status).toBe(201);
  expect((await call(C + 'games/interest', undefined, { person: bea })).data.allowed).toBe(true);
  expect((await call(C + 'games/interest', { title: 'azul ', on: true }, { person: bea })).data).toMatchObject({ on: true, count: 1 });
  expect((await call(C + 'games/interest', { title: 'Gibts nicht', on: true }, { person: bea })).status).toBe(404);

  // Anmeldung an: sobald es Anmeldungen gibt, darf Bea (nicht angemeldet) nicht mehr neu, Ida erst nach Bestätigung und Zahlung
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, maxPeople: 5, dayGuests: true, overnight: false, prices: { dayGuest: 1000 } }, T);
  const a = await call(C + 'anmeldung', { email: 'i@example.org', persons: [{ firstName: 'Ida', lastName: 'Interesse', stay: 'day', days: [day(21)] }] });
  const bi = (await call(C + 'games/interest', undefined, { person: bea })).data;
  expect(bi).toMatchObject({ allowed: false, keys: ['azul'] });
  expect(bi.why).toMatch(/Auf die Pinnwand/);
  expect((await call(C + 'games/interest', { title: 'Azul', on: false }, { person: bea })).data.count).toBe(0); // zurücknehmen geht immer
  const me = (await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).data;
  const ida = (await call(C + 'anmeldung/pinnwand', { personId: me.persons[0].id, name: 'Ida I.', pin: '5927' }, { reg: a.data.token })).data.token;
  const no = await call(C + 'games/interest', { title: 'Azul', on: true }, { person: ida });
  expect(no.status).toBe(403);
  expect(no.data.error).toMatch(/bezahlt/);
  // Orga trägt Zahlung ein
  const reg = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0];
  const paid = await call(C + 'orga/anmeldung/reg/' + reg.id, { paid: true }, T);
  expect(paid.status).toBeLessThan(300);
  expect((await call(C + 'games/interest', { title: 'Azul', on: true }, { person: ida })).data.count).toBe(1);
  expect((await call(C + 'games/interest', { title: 'AZUL', on: true }, { person: ida })).data.count).toBe(1); // nicht doppelt
  // Anmeldeschluss (Anmeldung aus): die Regel gilt weiter
  await call(C + 'orga/anmeldung/einstellungen', { enabled: false, maxPeople: 5, dayGuests: true, overnight: false, prices: { dayGuest: 1000 } }, T);
  expect((await call(C + 'games/interest', { title: 'Azul', on: true }, { person: bea })).status).toBe(403);
  expect((await call(C + 'games/interest', undefined, { person: ida })).data.allowed).toBe(true);
  const g = (await call(C + 'games')).data;
  expect(g.interest).toEqual({ azul: 1 });
  expect(JSON.stringify(g)).not.toMatch(/Ida/); // wer Interesse hat, bleibt unsichtbar
});
