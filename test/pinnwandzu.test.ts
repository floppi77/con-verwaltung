import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; person?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.190' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Geschlossene Pinnwand: nur Konten aus bezahlter Anmeldung und von der Orga angelegte Personen; Mitspieler nur aus der Liste', async () => {
  const con = { name: 'Zu', slug: 'pinzu', firstDay: day(-1), lastDay: day(3), startTime: '00:00', endTime: '23:00' };
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123', con })).data.token;
  const T = { token: admin }, C = 'c/pinzu/';
  await call('cons/status', { slug: 'pinzu', status: 'active' }, T);
  // ohne Anmeldung: offen (automatisch)
  expect((await call(C + 'board')).data.con).toMatchObject({ boardClosed: false, boardClosedSetting: null });
  const early = (await call(C + 'identify', { name: 'Frühe Fee', pin: '6148' })).data.token;
  expect(early).toBeTruthy();
  // Anmeldung offen → automatisch zu
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'ZU', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 1500 } }, T);
  expect((await call(C + 'board', undefined, T)).data.con.boardClosed).toBe(true);
  // Ohne Anmeldung: nur die Zugangsseite (Name der Con, Anmeldung offen, Einloggen mit Benutzername möglich)
  const gate = await call(C + 'board');
  expect(gate.status).toBe(401);
  expect(gate.data).toMatchObject({ closed: true, gate: { name: 'Zu', registration: true, accounts: true } });
  for (const p of ['stats', 'games', 'market', 'people', 'meals']) expect((await call(C + p)).status).toBe(401);
  // Eine schon angemeldete Person dieser Con (Fee von vorher) sieht die Pinnwand weiter
  const fee = await (exports as any).default.fetch('https://example.com/api/' + C + 'board', { headers: { 'x-viewer': 'quatsch-quatsch-quatsch,' + early } });
  expect(fee.status).toBe(200);
  // Die Seite selbst kommt bei geschlossener Pinnwand verborgen (body.pending) – kein Aufblitzen vor der Prüfung
  const html = await (await (exports as any).default.fetch('https://example.com/c/pinzu')).text();
  expect(html).toMatch(/<body class="pending"/);
  // Zugangsschlüssel in der Adresse gelten nicht (sie landeten in Protokollen): nur in Kopfzeilen bzw. der ersten Live-Nachricht
  expect((await (exports as any).default.fetch('https://example.com/api/' + C + 'board?o=' + admin)).status).toBe(401);
  expect((await (exports as any).default.fetch('https://example.com/api/' + C + 'board?o=falsch-falsch-falsch-falsch')).status).toBe(401);
  const self = await call(C + 'identify', { name: 'Neu Hier', pin: '5927' });
  expect(self.status).toBe(403);
  expect(self.data.error).toMatch(/nur für angemeldete Teilnehmende/);
  // wer schon eine PIN hat, kommt weiter rein
  expect((await call(C + 'identify', { name: 'Frühe Fee', pin: '6148' })).status).toBe(200);

  // Orga legt eine Helferin an; sie meldet sich mit Name + PIN an
  expect((await call(C + 'orga/people/create', { name: 'Helga Helferin', pin: '6148' })).status).toBe(401);
  expect((await call(C + 'orga/people/create', { name: 'Helga Helferin', pin: '7391' }, T)).status).toBe(201);
  expect((await call(C + 'orga/people/create', { name: 'helga helferin', pin: '7391' }, T)).status).toBe(409);
  const helga = (await call(C + 'identify', { name: 'Helga Helferin', pin: '7391' })).data.token;
  expect(helga).toBeTruthy();

  // Personen-Liste nur mit Anmeldung
  expect((await call(C + 'people')).status).toBe(401);
  const list = (await call(C + 'people', undefined, { person: helga })).data;
  expect(list.closed).toBe(true);
  expect(list.people.map((p: any) => p.name)).toEqual(['Frühe Fee', 'Helga Helferin']);

  // Mitspieler: nur aus der Liste
  const tr = await call(C + 'tables', { day: day(1), clock: '14:00', durationMin: 120, game: 'Azul', room: 'Saal', maxPlayers: 4, hostPlays: true }, { person: helga });
  expect(tr.data.error).toBeUndefined();
  const t = tr.data.id;
  const free = await call(C + 'tables/' + t + '/add', { name: 'Irgendwer' }, { person: helga });
  expect(free.status).toBe(404);
  expect(free.data.error).toMatch(/aus der Liste/);
  expect((await call(C + 'tables/' + t + '/add', { name: 'Frühe Fee', same: true }, { person: helga })).status).toBe(201);

  // „Auf die Pinnwand“ aus der Anmeldung: erst nach Zahlung, dann über das Konto mit Anzeigenamen
  const a = await call(C + 'anmeldung', { inviteOk: false, email: 'ida@example.org', persons: [{ firstName: 'Ida', lastName: 'Imholz', stay: 'day', days: [day(1)] }] }, T); // Con läuft schon: Orga trägt ein
  expect(a.data.error).toBeUndefined();
  const me = (await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).data;
  expect((await call(C + 'anmeldung/pinnwand', { personId: me.persons[0].id, name: 'Ida', pin: '5927' }, { reg: a.data.token })).data.error).toMatch(/bezahlt/);
  const reg = (await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations[0];
  await call(C + 'orga/anmeldung/reg/' + reg.id, { paid: true }, T);
  const ida = await call(C + 'anmeldung/pinnwand', { personId: me.persons[0].id }, { reg: a.data.token });
  expect(ida.data.person).toMatchObject({ name: 'Ida Im.', account: true });
  // Konto-Personen gelten nicht als „ohne Handy eingetragen“
  await call(C + 'tables/' + t + '/join', {}, { person: ida.data.token });
  const seat = (await call(C + 'board', undefined, { person: ida.data.token })).data.tables[0].players.find((p: any) => p.name === 'Ida Im.'); // angemeldete Person sieht die Pinnwand
  expect(seat.manual).toBe(false);

  // Orga stellt fest auf offen
  const s = await call(C + 'orga/settings', { ...con, boardClosed: false }, T);
  expect(s.status).toBe(200);
  expect((await call(C + 'board')).data.con).toMatchObject({ boardClosed: false, boardClosedSetting: false });
  expect(await (await (exports as any).default.fetch('https://example.com/c/pinzu')).text()).not.toMatch(/class="pending"/); // offen: sofort sichtbar
  expect((await call(C + 'identify', { name: 'Neu Hier', pin: '5927' })).status).toBe(200);
  await call(C + 'orga/settings', { ...con, boardClosed: null }, T); // wieder automatisch
  expect((await call(C + 'board', undefined, T)).data.con).toMatchObject({ boardClosed: true, boardClosedSetting: null });
  expect((await call(C + 'board')).status).toBe(401); // wieder zu: ohne Anmeldung nur die Zugangsseite
});
