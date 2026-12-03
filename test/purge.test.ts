import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; person?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.70' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Daten nach der Con löschen: nur Admin, auch vor dem Ende möglich; Einladungs-Adressen bleiben, alles andere weg; Pinnwand leer', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Alt', slug: 'alt', firstDay: day(5), lastDay: day(6), startTime: '10:00', endTime: '18:00' } })).data.token;
  const C = 'c/alt/', T = { token: admin }, DB = (env as any).DB;
  await call('cons/status', { slug: 'alt', status: 'active' }, T); await (env as any).DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('false')) WHERE slug = ?").bind('alt').run(); // offene Pinnwand (Name + PIN)
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: true, dayGuests: 'optional', veg: true }, prices: { dayGuest: 1000 } }, T);
  const p = (f: string, x: Record<string, unknown> = {}) => ({ firstName: f, lastName: 'Muster', stay: 'day', days: [day(5)], meals: true, diet: 'veg', allergies: 'Nüsse', ...x });
  const a = await call(C + 'anmeldung', { email: 'a@example.org', persons: [p('Anna'), p('Ben', { email: 'ben@example.org' })], note: 'spät', inviteOk: true });
  await call(C + 'anmeldung', { email: 'c@example.org', persons: [p('Cleo')], inviteOk: false });
  const me = (await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).data;
  await call(C + 'anmeldung/pinnwand', { personId: me.persons[0].id, name: 'Anna M.', pin: '5927' }, { reg: a.data.token });

  // vor dem Ende: Übersicht meldet es (Oberfläche warnt), Löschen selbst wäre möglich (siehe zweiter Test)
  expect((await call(C + 'orga/datenschutz', undefined, T)).data).toMatchObject({ ended: false, regs: { total: 2, keep: 1 }, board: { people: 1 } });
  // Con liegt jetzt in der Vergangenheit
  await DB.prepare('UPDATE cons SET first_day = ?, last_day = ? WHERE slug = ?').bind(day(-6), day(-5), 'alt').run();
  expect((await call(C + 'orga/datenschutz/anmeldungen', { confirm: 'nein' }, T)).data.error).toMatch(/LÖSCHEN/);
  // nur Admin (Orga-Link reicht nicht)
  const key = (await call(C + 'orga/keys', { label: 'Helfer' }, T)).data.key;
  const orgaTok = (await call(C + 'orga/login', { key })).data.token;
  expect((await call(C + 'orga/datenschutz/anmeldungen', { confirm: 'LÖSCHEN' }, { token: orgaTok })).status).toBe(403);

  const r = await call(C + 'orga/datenschutz/anmeldungen', { confirm: 'LÖSCHEN' }, T);
  expect(r.status).toBe(200);
  expect(r.data.regs).toMatchObject({ total: 1, keep: 1 });
  expect(r.data.regs.purgedMs).toBeGreaterThan(0);
  const regs = (await DB.prepare("SELECT r.email, r.note, r.amount, p.first_name, p.last_name, p.allergies, p.diet, p.days, p.person_id FROM registrations r JOIN registrants p ON p.registration_id = r.id WHERE r.con_id = (SELECT id FROM cons WHERE slug = 'alt')").all()).results;
  expect(regs).toEqual([{ email: 'a@example.org', note: '', amount: 0, first_name: 'Anna', last_name: 'Muster', allergies: '', diet: 'normal', days: '[]', person_id: null }]);
  // Übrige Zeilen zählen nirgends mehr als angemeldet (Liste, Plätze, Rundmail) – nur noch Einladungs-Quelle
  const after = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
  expect(after.registrations).toHaveLength(0);
  expect(after.summary.persons.confirmed).toBe(0);
  expect((await call(C + 'orga/rundmail', undefined, T)).data.counts.all).toBe(0);
  // „Meine Anmeldung“-Link gilt nicht mehr
  expect((await call(C + 'anmeldung/meine', undefined, { reg: a.data.token })).status).toBeGreaterThanOrEqual(400);

  // Pinnwand-Daten
  expect((await call(C + 'board')).data.tables).toBeDefined();
  const b = await call(C + 'orga/datenschutz/pinnwand', { confirm: 'löschen' }, T);
  expect(b.data.board).toMatchObject({ people: 0, tables: 0 });
  expect(b.data.board.purgedMs).toBeGreaterThan(0);
  expect((await DB.prepare("SELECT COUNT(*) AS n FROM person_sessions WHERE con_id = (SELECT id FROM cons WHERE slug = 'alt')").first()).n).toBe(0);

  // Die Adresse taugt weiter als Einladungs-Quelle für eine neue Con
  expect((await call('cons', { name: 'Neu', slug: 'neue-con', firstDay: day(60), lastDay: day(61), startTime: '10:00', endTime: '18:00' }, T)).status).toBeLessThan(300);
  const invR = await call('c/neue-con/orga/einladungen', undefined, T), inv = invR.data;
  expect(inv.sources.find((s: any) => s.slug === 'alt')).toMatchObject({ open: 1 });
});

it('Testdaten vor der Con löschen: Pinnwand leeren geht auch, wenn die Con noch kommt', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
  const T = { token: admin };
  await call('cons', { name: 'Bald', slug: 'bald', firstDay: day(30), lastDay: day(31), startTime: '10:00', endTime: '18:00' }, T);
  await call('cons/status', { slug: 'bald', status: 'active' }, T); await (env as any).DB.prepare("UPDATE cons SET settings = json_set(COALESCE(NULLIF(settings, ''), '{}'), '$.boardClosed', json('false')) WHERE slug = ?").bind('bald').run(); // offene Pinnwand (Name + PIN)
  await call('c/bald/identify', { name: 'Test Person', pin: '6148' });
  const before = (await call('c/bald/orga/datenschutz', undefined, T)).data;
  expect(before).toMatchObject({ ended: false, board: { people: 1 } });
  expect((await call('c/bald/orga/datenschutz/pinnwand', { confirm: 'nein' }, T)).status).toBe(400);
  const r = await call('c/bald/orga/datenschutz/pinnwand', { confirm: 'LÖSCHEN' }, T);
  expect(r.status).toBe(200);
  expect(r.data.board.people).toBe(0);
});
