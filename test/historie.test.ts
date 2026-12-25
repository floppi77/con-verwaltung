// Änderungshistorie (Plan 10): Einstellungen vorher/nachher, „Wiederherstellen“ mit Rückfrage, auch für Orga-Links.
import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + (10 + Math.floor(Math.random() * 200)) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = () => (env as any).DB;

it('Änderungshistorie: nur geänderte Teile, Wiederherstellen, Rückfrage bei späteren Änderungen, Räume/Tische mit gleichen ids, Orga-Links', async () => {
  const T = { token: (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Historie', slug: 'hist', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '15:00' } })).data.token };
  const C = 'c/hist/';
  const settings = async () => JSON.parse((await DB().prepare("SELECT settings FROM cons WHERE slug = 'hist'").first()).settings);
  const hist = async (o = T) => (await call(C + 'orga/historie', undefined, o)).data.entries as any[];

  // Essensplan zweimal speichern → zwei Einträge, jeweils nur „Essenszeiten“
  await call(C + 'orga/meals', { essen: { [day(20)]: { abend: '18:30' } } }, T);
  await call(C + 'orga/meals', { essen: { [day(20)]: { abend: '19:00' } } }, T);
  let h = await hist();
  expect(h.map(e => e.action)).toEqual(['Essensplan gespeichert', 'Essensplan gespeichert']);
  expect(h[0].parts).toEqual(['Essenszeiten']);
  // letzte Änderung zurück → wieder 18:30, Eintrag „Wiederhergestellt …“ (selbst wieder rückgängig zu machen)
  const rs = await call(C + 'orga/historie/wiederherstellen', { id: h[0].id }, T);
  expect(rs.status).toBe(200);
  expect((await settings()).essen[day(20)].abend).toBe('18:30');
  h = await hist();
  expect(h[0].action).toMatch(/^Wiederhergestellt: Essensplan gespeichert/);
  expect(h[1].restoredMs).toBeGreaterThan(0);
  // „Rückgängig“ in der Verwaltung = den neuen Eintrag wiederherstellen (seine id kommt mit der Antwort)
  expect(rs.data.undoId).toBe(h[0].id);
  expect((await call(C + 'orga/historie/wiederherstellen', { id: rs.data.undoId, force: true }, T)).status).toBe(200);
  expect((await settings()).essen[day(20)].abend).toBe('19:00');
  h = await hist();
  expect(h[0].action).toBe('Rückgängig gemacht: Essensplan gespeichert');
  expect((await call(C + 'orga/historie/wiederherstellen', { id: h[0].id, force: true }, T)).status).toBe(200);
  expect((await settings()).essen[day(20)].abend).toBe('18:30');
  h = await hist();
  // erste Änderung zurück, obwohl seitdem geändert: Rückfrage (409), mit force geht es – vorher gab es keine Essenszeiten
  await call(C + 'orga/meals', { essen: { [day(20)]: { abend: '20:00' } } }, T);
  h = await hist();
  const first = h[h.length - 1];
  const c = await call(C + 'orga/historie/wiederherstellen', { id: first.id }, T);
  expect(c.status).toBe(409);
  expect(c.data).toMatchObject({ conflict: true, parts: ['Essenszeiten'] });
  expect((await call(C + 'orga/historie/wiederherstellen', { id: first.id, force: true }, T)).status).toBe(200);
  expect((await settings()).essen ?? {}).toEqual({});

  // Module: aus und wieder her
  await call(C + 'orga/module', { modules: { flohmarkt: false } }, T);
  h = await hist();
  expect(h[0]).toMatchObject({ action: 'Module geändert', parts: ['Module'] });
  await call(C + 'orga/historie/wiederherstellen', { id: h[0].id }, T);
  expect((await settings()).modules?.flohmarkt).not.toBe(false);

  // Räume und Tische: Liste zurück, gleiche Namen behalten ihre id (Tisch-QR-Codes bleiben gültig)
  await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Keller' }] }, T);
  await call(C + 'orga/tische', { spots: [{ name: '1', room: 'Saal' }, { name: '2', room: 'Keller' }] }, T);
  const id1 = (await DB().prepare("SELECT id FROM table_spots WHERE name = '1'").first()).id;
  await call(C + 'orga/tische', { spots: [{ name: '1', room: 'Saal', hint: 'am Fenster' }] }, T);
  h = await hist();
  expect(h[0]).toMatchObject({ action: 'Tischliste gespeichert', parts: ['Tischliste'] });
  await call(C + 'orga/historie/wiederherstellen', { id: h[0].id }, T);
  const spots = (await DB().prepare("SELECT s.id, s.name, s.hint, s.room FROM table_spots s JOIN cons c ON c.id = s.con_id WHERE c.slug = 'hist' ORDER BY s.sort").all()).results;
  expect(spots.map((s: any) => [s.name, s.hint, s.room])).toEqual([['1', '', 'Saal'], ['2', '', 'Keller']]);
  expect(spots[0].id).toBe(id1);

  // Raum umbenennen und zurück: Tische ziehen mit, gleiche ids
  const saalId = (await DB().prepare("SELECT id FROM rooms WHERE name = 'Saal'").first()).id;
  await call(C + 'orga/rooms', { rooms: [{ name: 'Festsaal', from: 'Saal' }, { name: 'Keller' }] }, T);
  expect((await DB().prepare("SELECT room FROM table_spots WHERE name = '1'").first()).room).toBe('Festsaal');
  h = await hist();
  expect(h[0]).toMatchObject({ action: 'Raumliste gespeichert', parts: ['Raumliste', 'Tischliste'] }); // Tische ziehen mit
  await call(C + 'orga/historie/wiederherstellen', { id: h[0].id }, T);
  expect((await DB().prepare("SELECT id FROM rooms WHERE name = 'Saal'").first())?.id).toBe(saalId);
  expect((await DB().prepare("SELECT room FROM table_spots WHERE name = '1'").first()).room).toBe('Saal');
  // Wiederherstellen rückgängig machen (der Eintrag dazu hat selbst einen Vorher-Stand)
  h = await hist();
  expect(h[0].action).toMatch(/^Wiederhergestellt: Raumliste/);
  await call(C + 'orga/historie/wiederherstellen', { id: h[0].id }, T);
  expect((await DB().prepare("SELECT room FROM table_spots WHERE name = '1'").first()).room).toBe('Festsaal');

  // Con-Einstellungen: gleich gespeichert → kein Eintrag in der Historie; geändert → nur der geänderte Teil
  const con = (await call(C + 'orga/settings', undefined, T)).data;
  const n0 = (await hist()).length;
  const base = { name: 'Historie', subtitle: '', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '15:00' };
  await call(C + 'orga/settings', base, T);
  await call(C + 'orga/settings', base, T);
  const n1 = (await hist()).length;
  await call(C + 'orga/settings', { ...base, subtitle: 'Winter' }, T);
  h = await hist();
  expect(h.length).toBe(n1 + 1);
  expect(h[0]).toMatchObject({ action: 'Con-Einstellungen gespeichert', parts: ['Untertitel'] });
  expect(n1 - n0).toBeLessThanOrEqual(1);   // erstes Speichern darf Vorgaben ergänzen, das zweite nichts
  void con;
  await call(C + 'orga/historie/wiederherstellen', { id: h[0].id }, T);
  expect((await DB().prepare("SELECT subtitle FROM cons WHERE slug = 'hist'").first()).subtitle).toBe('');

  // Anmelde-Einstellungen
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'HI', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 1000 } }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'HI', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 1500 } }, T);
  h = await hist();
  expect(h[0].parts).toEqual(['Anmeldung: Preise']);
  await call(C + 'orga/historie/wiederherstellen', { id: h[0].id }, T);
  expect(JSON.parse((await DB().prepare("SELECT r.data FROM reg_settings r JOIN cons c ON c.id = r.con_id WHERE c.slug = 'hist'").first()).data).prices.dayGuest).toBe(1000);

  // Orga-Link: sieht die Historie, stellt aber nur wieder her, was sie selbst ändern darf; Fremde nicht; Einträge zu Anmeldungen stehen nicht drin
  const key = (await call(C + 'orga/keys', { label: 'Theke' }, T)).data.key;
  const orga = { token: (await call(C + 'orga/login', { key })).data.token };
  expect((await hist(orga)).length).toBeGreaterThan(5);
  expect((await call(C + 'orga/historie')).status).toBe(401);
  expect((await hist(orga)).every(e => e.parts.length > 0)).toBe(true);
  // Module schaltet nur ein Admin um – also stellt auch nur ein Admin sie wieder her
  const modEntry = (await hist(orga)).find(e => e.action === 'Module geändert');
  expect(modEntry.canRestore).toBe(false);
  expect((await hist()).find(e => e.action === 'Module geändert').canRestore).toBe(true);
  expect((await call(C + 'orga/historie/wiederherstellen', { id: modEntry.id }, orga)).status).toBe(403);
  // Rückfrage nennt den jetzigen Wert
  await call(C + 'orga/settings', { ...base, subtitle: 'Frühling' }, T);
  await call(C + 'orga/settings', { ...base, subtitle: 'Sommer' }, T);
  const sub = (await hist()).filter(e => e.parts.join() === 'Untertitel');
  expect((await call(C + 'orga/historie/wiederherstellen', { id: sub[1].id, force: true }, orga)).status).toBe(403); // Eckdaten der Con: nur Admins
  const essen = (await hist(orga)).find(e => e.parts.join() === 'Essenszeiten'); expect(essen.canRestore).toBe(true);
  expect((await call(C + 'orga/historie/wiederherstellen', { id: essen.id, force: true }, orga)).status).toBe(200);
  const q = await call(C + 'orga/historie/wiederherstellen', { id: sub[1].id }, T);
  expect(q.status).toBe(409);
  expect(q.data.error).toMatch(/Untertitel \(jetzt „Sommer“\)/);
  // Modul Protokoll aus: keine Historie
  await call(C + 'orga/module', { modules: { protokoll: false } }, T);
  expect((await call(C + 'orga/historie', undefined, T)).status).toBe(404);
});
