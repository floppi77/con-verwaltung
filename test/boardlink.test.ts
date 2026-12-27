import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; person?: string; ip?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '203.0.113.40' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Anmeldung ↔ Pinnwand: Zugang aus „Meine Anmeldung“, vorhandene Person mit PIN, ohne Handy, Orga verknüpft von Hand', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Winter', slug: 'winter', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '13:00' } })).data.token;
  const C = 'c/winter/', T = { token: admin };
  await call('cons/status', { slug: 'winter', status: 'active' }, T); await (env as any).DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('false')) WHERE slug = ?").bind('winter').run(); // offene Pinnwand (Name + PIN)
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, maxDayGuests: 3, refPrefix: 'WI', dayGuests: true, overnight: false, meals: { offered: false } }, T);
  const p = (first: string, last: string, nick = '') => ({ firstName: first, lastName: last, nickname: nick, stay: 'day', days: [day(20)] });

  // Auf der Pinnwand gibt es schon „Clara W.“ mit PIN und „Dora“ ohne Handy
  await call(C + 'identify', { name: 'Clara W.', pin: '4826' });
  const host = (await call(C + 'identify', { name: 'Gastgeber', pin: '7391' })).data.token;
  const tid = (await call(C + 'tables', { day: day(20), clock: '15:00', game: 'Azul', maxPlayers: 4, hostPlays: true, room: 'Saal' }, { person: host })).data.id;
  expect((await call(C + 'tables/' + tid + '/add', { name: 'Dora' }, T)).status).toBe(201);

  const a = await call(C + 'anmeldung', { inviteOk: false, email: 'anna@example.org', persons: [p('Annalena', 'Müller', 'Ani'), p('Clara', 'Weiß'), p('Dora', 'Dietz')] });
  expect(a.data.status).toBe('confirmed');
  const R = { reg: a.data.token };
  let me = (await call(C + 'anmeldung/meine', undefined, R)).data;
  expect(me.boardOk).toBe(true);
  expect(me.persons.map((x: any) => x.boardSuggest)).toEqual([{ name: 'Annalena M.', nickname: 'Ani' }, { name: 'Clara W.', nickname: '' }, { name: 'Dora D.', nickname: '' }]);
  expect(me.persons.every((x: any) => x.board === null)).toBe(true);
  const [pa, pc, pd] = me.persons.map((x: any) => x.id);

  // Neu auf der Pinnwand
  expect((await call(C + 'anmeldung/pinnwand', { personId: pa, name: 'Annalena M.', nickname: 'Ani', pin: '1234' }, R)).data.error).toMatch(/zu leicht/);
  const ra = await call(C + 'anmeldung/pinnwand', { personId: pa, name: 'Annalena M.', nickname: 'Ani', pin: '5927' }, R);
  expect(ra.status).toBe(200);
  expect(ra.data).toMatchObject({ created: true, person: { name: 'Annalena M.', nickname: 'Ani', hasPin: true } });
  expect((await call(C + 'me', { tokens: [ra.data.token] })).data.people).toHaveLength(1);
  // Schon verknüpft: neues Gerät ohne PIN
  const again = await call(C + 'anmeldung/pinnwand', { personId: pa }, R);
  expect(again.data.person.name).toBe('Annalena M.');
  expect(again.data.token).not.toBe(ra.data.token);

  // Vorhandener Name mit PIN: nur mit der richtigen PIN
  expect((await call(C + 'anmeldung/pinnwand', { personId: pc, name: 'Clara W.', pin: '9999' }, R)).status).toBe(403);
  const rc = await call(C + 'anmeldung/pinnwand', { personId: pc, name: 'Clara W.', pin: '4826' }, R);
  expect(rc.data).toMatchObject({ created: false, person: { name: 'Clara W.' } });
  // Dieselbe Pinnwand-Person kann nicht zu zwei Angemeldeten gehören
  expect((await call(C + 'anmeldung/pinnwand', { personId: pd, name: 'Clara W.', pin: '4826' }, R)).data.error).toMatch(/schon mit einer anderen Anmeldung/);

  // Ohne Handy eingetragen: erst Rückfrage, mit claim übernehmen
  const q = await call(C + 'anmeldung/pinnwand', { personId: pd, name: 'Dora', pin: '6148' }, R);
  expect(q.status).toBe(409);
  expect(q.data.claimName).toBe('Dora');
  const rd = await call(C + 'anmeldung/pinnwand', { personId: pd, name: 'Dora', pin: '6148', claim: true }, R);
  expect(rd.data).toMatchObject({ claimed: true, person: { name: 'Dora', hasPin: true } });

  me = (await call(C + 'anmeldung/meine', undefined, R)).data;
  expect(me.persons.map((x: any) => x.board && x.board.name)).toEqual(['Annalena M.', 'Clara W.', 'Dora']);
  // Ändern der Anmeldung behält Verknüpfung (und Personen-IDs)
  const upd = await call(C + 'anmeldung/meine', { email: 'anna@example.org', persons: me.persons.map((x: any) => ({ ...x, lastName: x.lastName + 'x' })) }, R);
  expect(upd.data.persons.map((x: any) => x.id)).toEqual([pa, pc, pd]);
  expect(upd.data.persons.map((x: any) => x.board && x.board.name)).toEqual(['Annalena M.', 'Clara W.', 'Dora']);

  // Orga-Liste zeigt die Pinnwand-Namen; Orga löst und verknüpft von Hand
  let list = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  const persons = list.registrations[0].persons;
  expect(persons.map((x: any) => x.board)).toEqual(['Annalena M. (Ani)', 'Clara W.', 'Dora']);
  const gastgeberId = (await call(C + 'orga/people', undefined, T)).data.people.find((x: any) => x.name === 'Gastgeber').id;
  expect((await call(C + 'orga/anmeldung/person/' + pd + '/pinnwand', { personId: persons[1].boardId }, T)).data.error).toMatch(/schon mit Clara/);
  expect((await call(C + 'orga/anmeldung/person/' + pd + '/pinnwand', { personId: null }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung/person/' + pd + '/pinnwand', { personId: gastgeberId }, T)).status).toBe(200);
  list = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  expect(list.registrations[0].persons[2].board).toBe('Gastgeber');
  expect((await call(C + 'anmeldung/pinnwand', { personId: pa }, { reg: 'x'.repeat(30) })).status).toBe(404);

  // Warteliste: kein Zugang
  const w = await call(C + 'anmeldung', { inviteOk: false, email: 'wait@example.org', persons: [p('Wim', 'Warte')] });
  expect(w.data.status).toBe('waitlist');
  const wm = (await call(C + 'anmeldung/meine', undefined, { reg: w.data.token })).data;
  expect(wm.boardOk).toBe(false);
  expect((await call(C + 'anmeldung/pinnwand', { personId: wm.persons[0].id, name: 'Wim W.', pin: '5927' }, { reg: w.data.token })).data.error).toMatch(/sobald deine Anmeldung bestätigt/);
});
