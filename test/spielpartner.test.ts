import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

/* 0.54: Spielpartner finden – „Ich suche eine Runde“, Einladen, Schwierigkeit und Regelerklärung am Tisch. */
const call = async (path: string, body?: unknown, o: { person?: string; token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (o.person) headers['x-person'] = o.person;
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = () => (env as any).DB;

it('Spielpartner: Eintrag, Sichtbarkeit, Einladen (einmal, nur Gastgeber), Mitspielen beendet die Suche, Modul aus, Löschen', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'SP', slug: 'sp-con', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' } })).data.token;
  const C = 'c/sp-con/', T = { token: admin };
  await call('cons/status', { slug: 'sp-con', status: 'active' }, T);
  const conId = (await DB().prepare("SELECT id FROM cons WHERE slug = 'sp-con'").first()).id;
  const id = async (n: string) => (await call(C + 'identify', { name: n, pin: '4826' })).data.token;
  const anna = await id('Anna'), bea = await id('Bea'), carl = await id('Carl');
  const pid = async (n: string) => (await DB().prepare('SELECT id FROM people WHERE con_id = ? AND name = ?').bind(conId, n).first()).id;

  // Eintrag anlegen: prüft Tag, Spielarten, Schwierigkeit, Mitkommende
  const seek = { day: day(1), from: '12:00', until: '18:00', durMin: 90, kinds: ['Strategie', 'Koop'], level: 'mittel', explain: true, extra: 1 };
  expect((await call(C + 'runde', seek)).status).toBe(401);
  expect((await call(C + 'runde', { ...seek, kinds: ['Wettrennen'] }, { person: anna })).status).toBe(400);
  expect((await call(C + 'runde', { ...seek, level: 'extrem' }, { person: anna })).status).toBe(400);
  expect((await call(C + 'runde', { ...seek, extra: 9 }, { person: anna })).status).toBe(400);
  expect((await call(C + 'runde', { ...seek, day: day(9) }, { person: anna })).status).toBe(400);
  expect((await call(C + 'runde', seek, { person: anna })).status).toBe(200);
  // zweite Suche zur selben Zeit: abgelehnt; eine eigene ändern per id
  expect((await call(C + 'runde', { ...seek, from: '17:00', until: '20:00' }, { person: anna })).status).toBe(409);
  const aid = (await call(C + 'board')).data.seekers[0].id;
  expect((await call(C + 'runde', { ...seek, id: aid, until: '20:00' }, { person: anna })).status).toBe(200);
  expect((await call(C + 'runde', { ...seek, id: aid }, { person: bea })).status).toBe(404); // fremde Suche
  let b = (await call(C + 'board')).data;
  expect(b.seekers).toHaveLength(1);
  expect(b.seekers[0].untilMs - b.seekers[0].fromMs).toBe(8 * 3600e3);
  expect(b.seekers[0]).toMatchObject({ name: 'Anna', kinds: ['Strategie', 'Koop'], level: 'mittel', explain: true, extra: 1, durMin: 90 });
  // eigene Spielart als freier Text (höchstens 60 Zeichen)
  expect((await call(C + 'runde', { ...seek, id: aid, until: '20:00', kindText: 'x'.repeat(61) }, { person: anna })).status).toBe(400);
  expect((await call(C + 'runde', { ...seek, id: aid, until: '20:00', kindText: '  Worker Placement ' }, { person: anna })).status).toBe(200);
  expect((await call(C + 'board')).data.seekers[0].kindText).toBe('Worker Placement');

  // Tisch mit Schwierigkeit und Regelerklärung (Felder erst einschalten)
  const t = { day: day(1), clock: '14:00', game: 'Spirit Island', maxPlayers: 4, hostPlays: true, room: 'Saal', durationMin: 120, level: 'mittel', explains: true };
  let r = await call(C + 'tables', t, { person: bea });
  expect(r.status).toBe(201);
  b = (await call(C + 'board')).data;
  expect(b.tables.find((x: any) => x.id === r.data.id)).toMatchObject({ level: '', explains: false }); // Felder aus: Standard
  const base = { name: 'SP', subtitle: '', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' };
  await call(C + 'orga/settings', { ...base, tableFields: { level: true, explains: true } }, T);
  expect((await call(C + 'tables/' + r.data.id + '/edit', { ...t, level: 'extrem' }, { person: bea })).status).toBe(400);
  expect((await call(C + 'tables/' + r.data.id + '/edit', t, { person: bea })).status).toBe(200);
  expect((await call(C + 'board')).data.tables.find((x: any) => x.id === r.data.id)).toMatchObject({ level: 'mittel', explains: true });
  const tid = r.data.id;

  // Einladen: nur Gastgeberin oder Orga, je Person und Tisch einmal, mit Direktnachricht
  expect((await call(C + 'runde/einladen', { tableId: tid, personIds: [await pid('Anna')] }, { person: carl })).status).toBe(403);
  // Wer schon eingeladen ist, sehen nur Gastgeberin und Orga (Auswahl beim Einladen)
  const eingeladen = (h: Record<string, string>) => call(C + 'runde/einladungen?tisch=' + tid, undefined, h);
  expect((await eingeladen({ person: carl })).status).toBe(403);
  expect((await eingeladen({ person: bea })).data.personIds).toEqual([]);
  r = await call(C + 'runde/einladen', { tableId: tid, personIds: [await pid('Anna'), await pid('Carl')] }, { person: bea });
  expect(r.data.invited).toBe(1); // Carl sucht nicht
  expect((await call(C + 'runde/einladen', { tableId: tid, personIds: [await pid('Anna')] }, { person: bea })).data.invited).toBe(0);
  const dm = await DB().prepare('SELECT topic, text FROM direct_messages WHERE to_id = ?').bind(await pid('Anna')).first();
  expect(dm.topic).toBe('Einladung: Spirit Island');
  expect((await eingeladen({ person: bea })).data.personIds).toEqual([await pid('Anna')]);
  expect((await eingeladen(T)).data.personIds).toEqual([await pid('Anna')]);
  expect(dm.text).toMatch(/noch 3 Plätze frei/);

  // Anna spielt mit → sucht nicht mehr
  expect((await call(C + 'tables/' + tid + '/join', {}, { person: anna })).status).toBe(200);
  expect((await call(C + 'board')).data.seekers).toHaveLength(0);

  // Eintrag beenden; Orga löscht Person → Eintrag weg
  // mehrere Suchen je Person (verschiedene Zeiten), einzeln beenden, ohne id alle
  await call(C + 'runde', { ...seek, day: day(2) }, { person: carl });
  expect((await call(C + 'runde', { ...seek, day: day(2), from: '19:00', until: '23:00' }, { person: carl })).status).toBe(200);
  let cs = (await call(C + 'board')).data.seekers;
  expect(cs.map((s: any) => s.name)).toEqual(['Carl', 'Carl']);
  expect((await call(C + 'runde/ende', { id: cs[1].id }, { person: carl })).status).toBe(200);
  cs = (await call(C + 'board')).data.seekers;
  expect(cs).toHaveLength(1);
  expect((await call(C + 'runde', { ...seek, day: day(2), from: '19:00', until: '23:00' }, { person: carl })).status).toBe(200);
  expect((await call(C + 'runde/ende', {}, { person: carl })).status).toBe(200);
  expect((await call(C + 'board')).data.seekers).toHaveLength(0);
  await call(C + 'runde', { ...seek, day: day(2) }, { person: carl });
  const auskunft = await DB().prepare('SELECT COUNT(*) AS n FROM runde_gesucht WHERE person_id = ?').bind(await pid('Carl')).first();
  expect(auskunft.n).toBe(1);

  // Modul aus: Adressen antworten nicht, Pinnwand ohne Suchende
  await call(C + 'orga/module', { modules: { spielpartner: false } }, T);
  expect((await call(C + 'runde', seek, { person: anna })).status).toBe(404);
  expect((await call(C + 'board')).data.seekers).toEqual([]);
  await call(C + 'orga/module', { modules: { spielpartner: true } }, T);

  // Pinnwand-Daten löschen nimmt die Einträge mit
  const purge = await call(C + 'orga/datenschutz/pinnwand', { confirm: 'löschen' }, T);
  expect(purge.data.error ?? purge.status).toBe(200);
  expect((await DB().prepare('SELECT COUNT(*) AS n FROM runde_gesucht WHERE con_id = ?').bind(conId).first()).n).toBe(0);
  expect((await DB().prepare('SELECT COUNT(*) AS n FROM runde_einladung WHERE con_id = ?').bind(conId).first()).n).toBe(0);
});
