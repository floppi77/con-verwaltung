import { env, exports } from 'cloudflare:workers';
import { beforeAll, expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; person?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.230' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
let admin = '';
const T = () => ({ token: admin });

beforeAll(async () => {
  await (env as any).DB.prepare('DROP TRIGGER IF EXISTS test_freie_namen').run(); // hier gelten die echten Namensregeln
  admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Namen', slug: 'namen', firstDay: day(-1), lastDay: day(3), startTime: '00:00', endTime: '23:00' } })).data.token;
  await call('cons/status', { slug: 'namen', status: 'active' }, T());
});

it('Standard: Vor- und Nachname, angezeigt als „Anna Al.“, bei Gleichstand „Anna Alb.“; Anmelden wieder mit Vor- + Nachname', async () => {
  const C = 'c/namen/';
  expect((await call(C + 'board')).data.con.nameMode).toBe('voll');
  // nur ein Name reicht für neue Personen nicht
  const only = await call(C + 'identify', { name: 'Anna', pin: '4826' });
  expect(only.status).toBe(400);
  expect(only.data.needFull).toBe(true);
  // Vorschau des Namens
  expect((await call(C + 'name', { firstName: 'Anna', lastName: 'Albers' })).data).toEqual({ name: 'Anna Al.', exists: false });
  const a = await call(C + 'identify', { firstName: 'Anna', lastName: 'Albers', nickname: 'Hobbit', pin: '4826' });
  expect(a.data.person).toMatchObject({ name: 'Anna Al.', nickname: 'Hobbit', firstName: 'Anna', lastName: 'Albers' });
  // gleicher Anfang „Al“: die zweite Anna bekommt drei Buchstaben
  expect((await call(C + 'name', { firstName: 'anna', lastName: 'ALBERS' })).data).toEqual({ name: 'Anna Al.', exists: true });
  const b = await call(C + 'identify', { firstName: 'Anna', lastName: 'Alt', pin: '5927' });
  expect(b.data.person.name).toBe('Anna Alt');
  const c = await call(C + 'identify', { firstName: 'Anna', lastName: 'Albrecht', pin: '6148' });
  expect(c.data.person.name).toBe('Anna Alb.');
  // wieder anmelden: Vor- und Nachname (Groß/klein egal) + PIN; falsche PIN wird abgelehnt
  expect((await call(C + 'identify', { firstName: 'ANNA', lastName: 'albers', pin: '4826' })).data.person.id).toBe(a.data.person.id);
  expect((await call(C + 'identify', { firstName: 'Anna', lastName: 'Albers', pin: '9273' })).status).toBe(403);
  // auch mit dem Pinnwand-Namen
  expect((await call(C + 'identify', { name: 'Anna Al.', pin: '4826' })).data.person.id).toBe(a.data.person.id);

  // Orga legt eine Person an und benennt um
  expect((await call(C + 'orga/people/create', { name: 'Helga', pin: '7391' }, T())).data.needFull).toBe(true);
  const h = await call(C + 'orga/people/create', { firstName: 'Helga', lastName: 'Helfer', pin: '7391' }, T());
  expect(h.data.person).toMatchObject({ name: 'Helga He.', firstName: 'Helga', lastName: 'Helfer' });
  expect((await call(C + 'orga/people/create', { firstName: 'helga', lastName: 'helfer', pin: '7391' }, T())).status).toBe(409);
  const rn = await call(C + 'orga/people/' + h.data.person.id + '/rename', { firstName: 'Helga', lastName: 'Hansen' }, T());
  expect(rn.data.name).toBe('Helga Ha.');
  // Orga legt den Pinnwand-Namen selbst fest – bleibt bei späterem Ändern ohne neuen Namen erhalten
  expect((await call(C + 'orga/people/' + h.data.person.id + '/rename', { firstName: 'Helga', lastName: 'Hansen', name: 'Helga vom Einlass' }, T())).data.name).toBe('Helga vom Einlass');
  expect((await call(C + 'orga/people/' + h.data.person.id + '/rename', { firstName: 'Helga', lastName: 'Hansen', nickname: 'Hel' }, T())).data.name).toBe('Helga vom Einlass');
  expect((await call(C + 'orga/people/' + h.data.person.id + '/rename', { firstName: 'Helga', lastName: 'Hansen', name: 'Anna Al.' }, T())).status).toBe(409); // schon vergeben
  expect((await call(C + 'orga/people/' + h.data.person.id + '/rename', { firstName: 'Helga', lastName: 'Hansen', name: 'Helga Ha.' }, T())).data.name).toBe('Helga Ha.');

  // Mitspieler ohne Handy: aus der Liste mit Pinnwand-Namen, neu nur mit Vor- und Nachnamen
  const t = (await call(C + 'tables', { day: day(1), clock: '14:00', durationMin: 120, game: 'Azul', room: 'Saal', maxPlayers: 6, hostPlays: true }, { person: a.data.token })).data.id;
  const neu = await call(C + 'tables/' + t + '/add', { name: 'Bert' }, { person: a.data.token });
  expect(neu.status).toBe(400);
  expect(neu.data.needFull).toBe(true);
  expect((await call(C + 'tables/' + t + '/add', { firstName: 'Bert', lastName: 'Brandt' }, { person: a.data.token })).data.name).toBe('Bert Br.');
  expect((await call(C + 'tables/' + t + '/add', { name: 'Helga Ha.', same: true }, { person: a.data.token })).status).toBe(201);
  // Bert übernimmt später mit Vor- + Nachname und PIN
  const claim = await call(C + 'identify', { firstName: 'Bert', lastName: 'Brandt', pin: '8352' });
  expect(claim.data.claimName).toBe('Bert Br.');
  expect((await call(C + 'identify', { firstName: 'Bert', lastName: 'Brandt', pin: '8352', claim: true })).data.claimed).toBe(true);
});

it('Nur Nicknamen: der Nickname ist der Name, Vor- und Nachname werden nicht gebraucht', async () => {
  await call('cons', { name: 'Nick', slug: 'nick-con', firstDay: day(-1), lastDay: day(3), startTime: '00:00', endTime: '23:00', status: 'active' }, T());
  const C = 'c/nick-con/', con = { name: 'Nick', firstDay: day(-1), lastDay: day(3), startTime: '00:00', endTime: '23:00' };
  expect((await call(C + 'orga/settings', { ...con, nameMode: 'nick' }, T())).data.con.nameMode).toBe('nick');
  expect((await call(C + 'board')).data.con.nameMode).toBe('nick');
  const z = await call(C + 'identify', { nickname: 'Zauberer', pin: '4826' });
  expect(z.data.person).toMatchObject({ name: 'Zauberer', nickname: '', firstName: '', lastName: '' });
  expect((await call(C + 'identify', { name: 'zauberer', pin: '4826' })).data.person.id).toBe(z.data.person.id);
  expect((await call(C + 'identify', { nickname: 'Zauberer', pin: '5927' })).status).toBe(403);
  const o = await call(C + 'orga/people/create', { nickname: 'Fee', pin: '7391' }, T());
  expect(o.data.person.name).toBe('Fee');
  expect((await call(C + 'orga/people/create', { nickname: 'fee', pin: '7391' }, T())).status).toBe(409);
  // Anmeldeformular verlangt dann einen Nickname
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, prices: { dayGuest: 0 } }, T());
  expect((await call(C + 'anmeldung')).data.nameMode).toBe('nick');
  const s = await call(C + 'anmeldung', { inviteOk: false, email: 'n@example.org', persons: [{ firstName: 'Nina', lastName: 'Nord', stay: 'day', days: [day(1)] }] }, T());
  expect(s.data.error).toMatch(/Nickname/);
  // zurück auf Vor- + Nachname
  expect((await call(C + 'orga/settings', { ...con, nameMode: 'voll' }, T())).data.con.nameMode).toBe('voll');
});
