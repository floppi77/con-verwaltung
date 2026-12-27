import { env, exports } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { regularRun, turboLeft } from '../src/turbo';

type Opt = { token?: string; person?: string; ip?: string };
const call = async (path: string, body?: unknown, o: Opt = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '203.0.113.9' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.person) headers['x-person'] = o.person;
  const res = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, data: (await res.json()) as any };
};
const berlinDate = (ms: number) => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const today = berlinDate(Date.now()), tomorrow = berlinDate(Date.now() + 864e5), in2 = berlinDate(Date.now() + 2 * 864e5), yesterday = berlinDate(Date.now() - 864e5);
const C = 'c/test-con/';
let admin = '';
const id = (name: string, pin: string, extra: Record<string, unknown> = {}, ip?: string) => call(C + 'identify', { name, pin, ...extra }, { ip });
const person = async (name: string, pin: string) => (await id(name, pin)).data.token as string;
const boardOf = async (o: Opt = {}) => (await call(C + 'board', undefined, o)).data;
const tableIn = async (tid: string) => (await boardOf()).tables.find((t: any) => t.id === tid);
const newTable = async (who: string, extra: Record<string, unknown> = {}) =>
  call(C + 'tables', { day: tomorrow, clock: '14:00', durationMin: 120, game: 'Azul', room: 'Saal', maxPlayers: 4, hostPlays: true, ...extra }, { person: who });

beforeAll(async () => {
  const r = await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Test', password: 'geheim-genug-123',
    con: { name: 'Test-Con', slug: 'test-con', firstDay: yesterday, lastDay: in2, startTime: '00:00', endTime: '23:00' } });
  admin = r.data.token;
});

it('Turbo: nur Admin, befristet und auch ohne Änderung der Pinnwand erkennbar', async () => {
  const auth = { token: admin }, path = 'admin/leistung';
  expect((await call(path)).status).toBe(401);
  expect((await call(path, { hours: 1 })).status).toBe(401);
  expect((await call(path, undefined, auth)).data.until).toBe(0);
  for (const hours of [-1, 0.1, null, '1', 4, 12, 25, 337, 'forever']) expect((await call(path, { hours }, auth)).status).toBe(400);
  const { rev } = await boardOf();
  for (const hours of [1, 24, 48, 96, 168, 336]) {
    const { until, now } = (await call(path, { hours }, auth)).data;
    expect(until - now).toBe(hours * 3600000);
    expect((await call(path, undefined, auth)).data.until).toBe(until);
    expect((await boardOf()).turboMs).toBeGreaterThan(0);
    const poll = (await call(C + 'board?rev=' + rev)).data;
    expect(poll.unchanged).toBe(true);
    expect(poll.turboMs).toBeGreaterThan(hours * 3600000 - 60000);
    expect(turboLeft(until, until)).toBe(0);
  }
  await (env as any).DB.prepare("UPDATE settings SET value='1' WHERE key='turbo_until'").run();
  expect((await boardOf()).turboMs).toBeUndefined();
  expect((await call(path, undefined, auth)).data.until).toBe(0);
  expect((await call(path, { hours: 'unlimited' }, auth)).data).toMatchObject({ unlimited: true, until: 0 });
  expect((await call(path, undefined, auth)).data.unlimited).toBe(true);
  expect((await boardOf()).turboMs).toBeGreaterThan(0);
  expect((await call(C + 'board?rev=' + rev)).data.turboMs).toBeGreaterThan(0);
  expect(turboLeft(-1, Date.now() + 30 * 86400000)).toBeGreaterThan(0);
  expect((await call(path, { hours: 0 }, auth)).data.until).toBe(0);
  expect((await call(path, undefined, auth)).data.unlimited).toBe(false);
  expect((await call(C + 'board?rev=' + rev)).data.turboMs).toBeUndefined();
  expect(Array.from({ length: 30 }, (_, i) => i * 2).filter(m => regularRun(m * 60000))).toEqual([0, 20, 40]);
});

describe('Personen je Con', () => {
  it('Name, Nickname und PIN prüfen', async () => {
    expect((await id('Annabell-Marie', '4826')).data.error).toMatch(/höchstens 12/);
    expect((await id('Anna', '4826', { nickname: 'Superheld' })).data.error).toMatch(/höchstens 8/);
    expect((await id('Anna', '1234')).data.error).toMatch(/zu leicht/);
    expect((await id('Anna', '2027')).data.error).toMatch(/zu leicht/);
    expect((await id('Anna', '48')).data.error).toMatch(/genau 4 Ziffern/);
    const r = await id('Anna', '4826', { nickname: 'Hobbit' });
    expect(r.status).toBe(200);
    expect(r.data.person).toMatchObject({ name: 'Anna', nickname: 'Hobbit', hasPin: true });
  });

  it('gleicher Name = gleiche Person, nur mit richtiger PIN; zweites Gerät bekommt eigene Anmeldung', async () => {
    const wrong = await id('anna', '9371');
    expect(wrong.status).toBe(403);
    expect(wrong.data.error).toMatch(/Noch 4 Versuche/);
    const second = await id(' ANNA ', '4826');
    expect(second.status).toBe(200);
    expect(second.data.created).toBe(false);
    const me = await call(C + 'me', { tokens: ['unsinn', second.data.token] });
    expect(me.data.people).toEqual([{ index: 1, person: expect.objectContaining({ name: 'Anna' }) }]);
  });

  it('PIN-Sperre je Name und IP – andere Geräte bleiben frei', async () => {
    await id('Bert', '5937');
    for (let i = 0; i < 5; i++) await id('Bert', '1111', {}, '198.51.100.1');
    expect((await id('Bert', '5937', {}, '198.51.100.1')).status).toBe(429);
    expect((await id('Bert', '5937', {}, '198.51.100.2')).status).toBe(200);
  });

  it('Nickname ändern, PIN ändern beendet andere Anmeldungen', async () => {
    const a = await person('Carla', '6152'), b = await person('Carla', '6152');
    expect((await call(C + 'me/update', { nickname: 'Cee' }, { person: a })).data.person.nickname).toBe('Cee');
    expect((await call(C + 'me/pin', { pin: '7392' }, { person: a })).status).toBe(200);
    expect((await call(C + 'me', { tokens: [a, b] })).data.people.map((x: any) => x.index)).toEqual([0]);
    expect((await id('Carla', '6152')).status).toBe(403);
    expect((await id('Carla', '7392')).status).toBe(200);
  });
});

describe('Tische', () => {
  it('eröffnen, Pinnwand mit Änderungszähler', async () => {
    const anna = await person('Anna', '4826');
    const bad = await newTable(anna, { day: '2000-01-01' });
    expect(bad.data.error).toMatch(/Tag der Con/);
    expect((await newTable(anna, { maxPlayers: 31 })).data.error).toMatch(/zwischen 1 und 30/);
    const r = await newTable(anna, { game: 'Kneipenquiz', maxPlayers: 60, coLead: 'Chris S.' });
    expect(r.status).toBe(201);
    const b = await boardOf();
    const t = b.tables.find((x: any) => x.id === r.data.id);
    expect(t).toMatchObject({ game: 'Kneipenquiz', maxPlayers: 60, coLead: 'Chris S.', host: { name: 'Anna', nickname: 'Hobbit' } });
    expect(t.players.map((p: any) => p.name)).toEqual(['Anna']);
    expect(t.activity[0].action).toBe('eroeffnet');
    expect((await call(C + 'board?rev=' + b.rev)).data).toEqual({ unchanged: true, rev: b.rev });
    expect((await call(C + 'board?rev=' + (b.rev - 1))).data.tables).toBeTruthy();
  });

  it('letzter Platz: von zwei gleichzeitigen Anmeldungen klappt genau eine', async () => {
    const host = await person('Dora', '8264'), e = await person('Emil', '3958'), f = await person('Fritz', '6481');
    const tid = (await newTable(host, { maxPlayers: 2 })).data.id;
    const [x, y] = await Promise.all([call(C + 'tables/' + tid + '/join', {}, { person: e }), call(C + 'tables/' + tid + '/join', {}, { person: f })]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    expect([x, y].find(r => r.status === 409)!.data.full).toBe(true);
    expect((await tableIn(tid)).players).toHaveLength(2);
  });

  it('Warteliste, Nachrücken beim Abmelden, mehr Plätze lassen nachrücken', async () => {
    const host = await person('Gina', '7315'), h = await person('Hans', '4697'), i = await person('Ida', '5829'), j = await person('Jan', '6973');
    const tid = (await newTable(host, { maxPlayers: 2 })).data.id;
    expect((await call(C + 'tables/' + tid + '/wait', {}, { person: h })).data.error).toMatch(/wieder ein Platz frei/);
    await call(C + 'tables/' + tid + '/join', {}, { person: h });
    expect((await call(C + 'tables/' + tid + '/wait', { comment: 'gern!' }, { person: i })).data.position).toBe(1);
    expect((await call(C + 'tables/' + tid + '/wait', {}, { person: j })).data.position).toBe(2);
    const left = await call(C + 'tables/' + tid + '/leave', {}, { person: h });
    expect(left.data.promoted).toEqual(['Ida']);
    let t = await tableIn(tid);
    expect(t.players.map((p: any) => p.name)).toEqual(['Gina', 'Ida']);
    expect(t.waitlist.map((p: any) => p.name)).toEqual(['Jan']);
    expect(t.activity.map((a: any) => a.action)).toContain('nachgerueckt');
    const ed = await call(C + 'tables/' + tid + '/edit', { day: tomorrow, clock: '15:00', durationMin: 90, game: 'Azul', room: 'Saal', maxPlayers: 3 }, { person: host });
    expect(ed.data.promoted).toEqual(['Jan']);
    t = await tableIn(tid);
    expect(t.players).toHaveLength(3); expect(t.waitlist).toHaveLength(0); expect(t.clock).toBe('15:00');
    expect((await call(C + 'tables/' + tid + '/edit', { day: tomorrow, clock: '15:00', game: 'Azul', room: 'Saal', maxPlayers: 2 }, { person: host })).data.error).toMatch(/schon 3/);
    expect((await call(C + 'tables/' + tid + '/edit', { day: tomorrow, clock: '15:00', game: 'Azul', room: 'Saal', maxPlayers: 3 }, { person: i })).status).toBe(403);
  });

  it('Gastgeber trägt ohne Handy ein; Name vorhanden → Rückfrage; Person übernimmt später mit PIN', async () => {
    const host = await person('Karl', '9146');
    const tid = (await newTable(host, { maxPlayers: 5 })).data.id;
    expect((await call(C + 'tables/' + tid + '/add', { name: 'Oma Erna' }, { person: host })).status).toBe(201);
    const t2 = (await newTable(host, { maxPlayers: 5, clock: '18:00' })).data.id;
    const ask = await call(C + 'tables/' + t2 + '/add', { name: 'oma erna' }, { person: host });
    expect(ask.status).toBe(409);
    expect(ask.data.samePerson.name).toBe('Oma Erna');
    expect(ask.data.samePerson.where[0].game).toBe('Azul');
    expect((await call(C + 'tables/' + t2 + '/add', { name: 'oma erna', same: true }, { person: host })).status).toBe(201);
    const claim = await id('Oma Erna', '3947');
    expect(claim.status).toBe(409); expect(claim.data.claimName).toBe('Oma Erna');
    const ok = await id('Oma Erna', '3947', { claim: true });
    expect(ok.data.claimed).toBe(true);
    const t = await tableIn(tid);
    expect(t.players.find((p: any) => p.name === 'Oma Erna')).toMatchObject({ manual: false, viaHost: true });
    const anna = await person('Anna', '4826');
    expect((await call(C + 'tables/' + tid + '/add', { name: 'X' }, { person: anna })).status).toBe(403);
    const seat = t.players.find((p: any) => p.name === 'Oma Erna').id;
    expect((await call(C + 'tables/' + tid + '/remove', { seatId: seat }, { token: admin })).status).toBe(200);
  });

  it('Kneipenquiz: Gruppen auslosen', async () => {
    const host = await person('Lena', '8531');
    const tid = (await newTable(host, { game: 'Kneipenquiz', maxPlayers: 40, clock: '20:00' })).data.id;
    for (let k = 0; k < 9; k++) await call(C + 'tables/' + tid + '/add', { name: 'Gast ' + k }, { person: host });
    expect((await call(C + 'tables/' + tid + '/groups', {}, { person: host })).data.groups).toBe(3); // 10 = 4 + 3 + 3
    const t = await tableIn(tid);
    expect(t.groups.flat()).toHaveLength(10); expect(t.groupsCurrent).toBe(true);
  });
});

describe('Orga', () => {
  it('Orga-Link: anlegen, einlösen, sperren', async () => {
    expect((await call(C + 'orga/keys', { label: 'Theke' })).status).toBe(401);
    const k = (await call(C + 'orga/keys', { label: 'Theke' }, { token: admin })).data.key;
    expect((await call(C + 'orga/login', { key: 'x'.repeat(30) })).status).toBe(403);
    const orga = (await call(C + 'orga/login', { key: k })).data.token;
    expect((await call(C + 'orga/people', undefined, { token: orga })).data.people.length).toBeGreaterThan(5);
    expect((await call(C + 'orga/keys', { label: 'x' }, { token: orga })).status).toBe(401); // Links verwaltet nur der Admin
    const list = (await call(C + 'orga/keys', undefined, { token: admin })).data.keys;
    expect(list[0].label).toBe('Theke');
    // Für den Ausdruck angelegt (QR-Code auf den Orga-Hinweisen): in der Liste gekennzeichnet, von Hand erstellte nicht
    await call(C + 'orga/keys', { label: 'Theke 2', printed: true }, { token: admin });
    expect((await call(C + 'orga/keys', undefined, { token: admin })).data.keys.map((x: { label: string; printed: boolean }) => [x.label, x.printed])).toEqual([['Theke', false], ['Theke 2', true]]);
    await call(C + 'orga/keys/delete', { id: list[0].id }, { token: admin });
    expect((await call(C + 'orga/people', undefined, { token: orga })).status).toBe(401);
  });

  it('PIN zurücksetzen beendet alle Anmeldungen und hebt Sperren auf', async () => {
    const m = await person('Mia', '6283');
    for (let i = 0; i < 5; i++) await id('Mia', '1111');
    const mia = (await call(C + 'orga/people', undefined, { token: admin })).data.people.find((p: any) => p.name === 'Mia');
    expect((await call(C + 'orga/people/' + mia.id + '/pin', { pin: '5182' }, { token: admin })).status).toBe(200);
    expect((await call(C + 'me', { tokens: [m] })).data.people).toEqual([]);
    expect((await id('Mia', '5182')).status).toBe(200);
  });

  it('Räume: nur aus der Liste, Umbenennen zieht Tische mit, belegte Räume nicht löschbar', async () => {
    const host = await person('Nora', '7429');
    expect((await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Kapelle', hint: 'oben' }] }, { token: admin })).status).toBe(200);
    expect((await newTable(host, { room: 'Keller' })).data.error).toMatch(/aus der Liste/);
    const tid = (await newTable(host, { room: 'kapelle' })).data.id;
    expect((await tableIn(tid)).room).toBe('Kapelle');
    expect((await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }] }, { token: admin })).data.error).toMatch(/noch .* geplant/);
    expect((await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Kapelle oben', from: 'Kapelle' }] }, { token: admin })).data.renamed).toBe(1);
    expect((await tableIn(tid)).room).toBe('Kapelle oben');
  });

  it('„Mitspielen nur während der Con“: vor Beginn nur Orga', async () => {
    const base = { name: 'Test-Con', firstDay: yesterday, lastDay: in2, endTime: '23:00', signupOnlyDuring: true };
    expect((await call(C + 'orga/settings', { ...base, lastDay: today, startTime: '00:00' }, { token: admin })).data.error).toMatch(/außerhalb des neuen Zeitraums/);
    const p = await person('Otto', '8352'), q = await person('Paula', '9273');
    const tid = (await newTable(p)).data.id;
    // Beginn morgen 00:00 → liegt immer in der Zukunft, egal wann der Test läuft (vorher: heute 23:00, nach 23 Uhr schlug der Test fehl)
    const s = await call(C + 'orga/settings', { ...base, firstDay: tomorrow, startTime: '00:00', endTime: '23:00', lastDay: in2 }, { token: admin });
    expect(s.data.error).toBeUndefined();
    expect(Date.now()).toBeLessThan((await boardOf()).con.startMs);
    const j = await call(C + 'tables/' + tid + '/join', {}, { person: q });
    expect(j.status).toBe(403); expect(j.data.signupLater).toBe(true);
    expect((await call(C + 'tables/' + tid + '/join', {}, { person: q, token: admin })).status).toBe(200);
    await call(C + 'orga/settings', { ...base, startTime: '00:00' }, { token: admin });
  });

  it('Entwürfe nur für Orga sichtbar', async () => {
    await call('cons', { name: 'Geheim', slug: 'geheim-2030', firstDay: '2030-01-01', lastDay: '2030-01-02', startTime: '10:00', endTime: '18:00' }, { token: admin });
    expect((await call('c/geheim-2030/board')).status).toBe(404);
    expect((await call('c/geheim-2030/identify', { name: 'X', pin: '4826' })).status).toBe(404);
    expect((await call('c/geheim-2030/board', undefined, { token: admin })).status).toBe(200);
  });
});

describe('Neuer Tisch mit denselben Mitspielern', () => {
  it('übernimmt die Mitspieler, prüft Rechte und Plätze', async () => {
    const host = await person('Quentin', '7351'), r1 = await person('Rita', '8462'), r2 = await person('Sven', '9573');
    const src = (await newTable(host, { maxPlayers: 4, clock: '10:00' })).data.id;
    await call(C + 'tables/' + src + '/join', {}, { person: r1 });
    await call(C + 'tables/' + src + '/join', {}, { person: r2 });
    expect((await newTable(r1, { copyFrom: src, clock: '13:00' })).status).toBe(403);
    expect((await newTable(host, { copyFrom: src, clock: '13:00', maxPlayers: 2 })).data.error).toMatch(/mindestens so viele/);
    const n = await newTable(host, { copyFrom: src, clock: '13:00', game: 'Cascadia', maxPlayers: 4 });
    expect(n.status).toBe(201);
    const t = await tableIn(n.data.id);
    expect(t.players.map((p: any) => p.name)).toEqual(['Quentin', 'Rita', 'Sven']);
    expect(t.players.slice(1).every((p: any) => p.viaHost)).toBe(true);
    expect(t.activity.some((a: any) => a.action === 'hinzugefuegt')).toBe(true);
  });
});
