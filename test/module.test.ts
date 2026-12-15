import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; person?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + Math.floor(Math.random() * 200) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const page = (path: string) => (exports as any).default.fetch('https://example.com' + path, { redirect: 'manual' }) as Promise<Response>;
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Module je Con: Standard alles an, nur Admins schalten, Abhängigkeiten, Sperre, Pinnwand-Daten, Seiten, Daten bleiben', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Mod 27', slug: 'mod-27', firstDay: day(1), lastDay: day(3), startTime: '10:00', endTime: '18:00' } })).data.token;
  const T = { token: admin }, C = 'c/mod-27/';
  await call('cons/status', { slug: 'mod-27', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: true, meals: { offered: false }, admission: 'auto' }, T);
  const set = (modules: Record<string, boolean>) => call(C + 'orga/module', { modules }, T);

  // Standard: alles an – außer „Rechnungen“ (Standard aus, gespeichert nur, wenn eingeschaltet); Katalog mit Beschreibung und Bereich
  let m = (await call(C + 'orga/module', undefined, T)).data;
  expect(Object.entries(m.choice).filter(([, v]) => !v).map(([k]) => k)).toEqual(['rechnung']);
  expect(Object.entries(m.active).filter(([, v]) => !v).map(([k]) => k)).toEqual(['rechnung']);
  expect(m.catalog.length).toBe(22);
  expect(m.catalog.every((x: any) => x.desc.length > 30 && x.area && x.title)).toBe(true);
  expect(m.canEdit).toBe(true);

  // Orga-Link: sieht, schaltet aber nicht
  const key = (await call(C + 'orga/keys', { label: 'Helfer' }, T)).data.key;
  const orga = (await call(C + 'orga/login', { key })).data.token;
  expect((await call(C + 'orga/module', undefined, { token: orga })).data.canEdit).toBe(false);
  expect((await call(C + 'orga/module', { modules: { flohmarkt: false } }, { token: orga })).status).toBe(403);

  // Person für die Pinnwand, ein Flohmarkt-Angebot
  const me = (await call(C + 'identify', { name: 'Ina', pin: '1234', firstName: 'Ina', lastName: 'Ix' })).data;
  const person = me.token || me.person?.token;
  const item = await call(C + 'market', { title: 'Catan', price: '10', kind: 'sell' }, { person });

  // Flohmarkt aus: Adressen gesperrt, Pinnwand-Daten ohne Stempel, Modul in den Daten aus
  m = (await set({ flohmarkt: false })).data;
  expect(m.active.flohmarkt).toBe(false);
  const off = await call(C + 'market');
  expect(off.status).toBe(404);
  expect(off.data.moduleOff).toBe('flohmarkt');
  let b = (await call(C + 'board', undefined, T)).data;
  expect(b.con.modules.flohmarkt).toBe(false);
  expect(b.marketStamp).toBe('');
  // wieder an: Angebot ist noch da (falls es angelegt werden konnte)
  await set({ flohmarkt: true });
  const back = await call(C + 'market', undefined, T);
  expect(back.status).toBe(200);
  if (item.status === 201 || item.status === 200) expect(back.data.items.length).toBe(1);

  // Anmeldung aus: Zimmer, Konten, Einladungen, Rundmail wirksam aus – deren eigene Wahl bleibt an
  m = (await set({ anmeldung: false })).data;
  expect(m.choice.zimmer).toBe(true);
  expect(m.active).toMatchObject({ anmeldung: false, zimmer: false, konten: false, einladungen: false, rundmail: false, pinnwand: true, essen: true });
  expect((await call(C + 'anmeldung')).status).toBe(404);
  expect((await call(C + 'orga/einladungen', undefined, T)).status).toBe(404);
  expect((await call(C + 'orga/anmeldung', undefined, T)).status).toBe(200); // Stand für die Verwaltung bleibt erreichbar
  let r = await page('/c/mod-27/anmeldung');
  expect(r.status).toBe(302);
  expect(r.headers.get('location')).toBe('https://example.com/c/mod-27');
  expect((await call(C + 'board')).data.con.boardClosed).toBe(false); // ohne Konten offen – auch ohne Anmeldung lesbar // ohne Konten keine geschlossene Pinnwand

  // Beides aus geht nicht
  expect((await set({ pinnwand: false })).status).toBe(400);

  // Pinnwand aus, Anmeldung an: Pinnwand gesperrt, Seite leitet zur Anmeldung, Startseite verlinkt die Anmeldung
  await set({ anmeldung: true, pinnwand: false });
  expect((await call(C + 'board')).status).toBe(404);
  r = await page('/c/mod-27');
  expect(r.status).toBe(302);
  expect(r.headers.get('location')).toBe('https://example.com/c/mod-27/anmeldung');
  expect((await page('/c/mod-27/verwaltung')).status).toBe(200);
  expect((await call('cons')).data.cons.find((c: any) => c.slug === 'mod-27').board).toBe(false);
  const f = (await call(C + 'anmeldung')).data;
  expect(f.modules.pinnwand).toBe(false);
  expect(f.modules.konten).toBe(false); // braucht die Pinnwand
  await set({ pinnwand: true });

  // Zimmer aus: Anmeldung nur für Tagesgäste; gespeicherte Einstellung bleibt
  await set({ zimmer: false });
  expect((await call(C + 'anmeldung')).data.overnight).toBe(false);
  expect((await call(C + 'orga/anmeldung', undefined, T)).data.settings.overnight).toBe(true);
  expect((await call(C + 'orga/anmeldung', undefined, T)).data.modules.zimmer).toBe(false);
  await set({ zimmer: true });
  expect((await call(C + 'anmeldung')).data.overnight).toBe(true);

  // Essen aus: Essensabfragen gesperrt, Infos ohne Essensplan
  await set({ essen: false });
  expect((await call(C + 'meals')).status).toBe(404);
  b = (await call(C + 'board', undefined, T)).data;
  expect(b.meals).toEqual([]);
  expect(b.infos.plan).toBeNull();
  expect(b.infos.cooking).toBeNull();
  expect((await call(C + 'orga/kochen', undefined, T)).status).toBe(404); // Kochen braucht Essen
  await set({ essen: true });

  // Protokoll aus: nichts für diese Con; die Modul-Änderungen selbst stehen drin, solange es an war
  const log = async () => (await call('admin/protokoll?slug=mod-27', undefined, T)).data.entries as any[];
  expect((await log()).some(e => e.action === 'Module geändert' && /Flohmarkt: an → aus/.test(e.detail))).toBe(true);
  await set({ protokoll: false });
  const n = (await log()).length;
  await set({ statistik: false });
  expect((await log()).length).toBe(n);
  expect((await call(C + 'stats')).status).toBe(404);

  // Neu in 0.58: Programm, Mein Plan & Kalender, Schnellauswahl – einzeln abschaltbar, Daten bleiben
  await set({ protokoll: true, statistik: true });
  expect((await call(C + 'orga/programm', { title: 'Begrüßung', day: day(1), from: '18:00' }, T)).status).toBe(200);
  b = (await call(C + 'board', undefined, T)).data;
  expect(b.infos.programm.map((p: any) => p.title)).toEqual(['Begrüßung']);
  expect(b.con.quickPicks.length).toBeGreaterThan(0);
  expect((await call(C + 'plan', undefined, { person })).data.moduleOff).toBeUndefined();
  m = (await set({ programm: false, meinplan: false, schnellauswahl: false })).data;
  expect(m.active).toMatchObject({ programm: false, meinplan: false, schnellauswahl: false, pinnwand: true });
  b = (await call(C + 'board', undefined, T)).data;
  expect(b.infos.programm).toEqual([]);
  expect(b.con.quickPicks).toEqual([]);
  expect(b.con.modules).toMatchObject({ programm: false, meinplan: false, schnellauswahl: false });
  expect((await call(C + 'orga/programm', { title: 'Quiz', day: day(1), from: '20:00' }, T)).data.moduleOff).toBe('programm');
  expect((await call(C + 'orga/schnellauswahl', undefined, T)).data.moduleOff).toBe('schnellauswahl');
  expect((await call(C + 'plan', undefined, { person })).data.moduleOff).toBe('meinplan');
  expect((await call(C + 'plan/kalender', {}, { person })).status).toBe(404);
  await set({ programm: true, meinplan: true, schnellauswahl: true });
  expect((await call(C + 'board', undefined, T)).data.infos.programm.map((p: any) => p.title)).toEqual(['Begrüßung']);
  // Pinnwand aus nimmt die drei mit
  m = (await set({ pinnwand: false })).data;
  expect(m.active).toMatchObject({ programm: false, meinplan: false, schnellauswahl: false });
});
