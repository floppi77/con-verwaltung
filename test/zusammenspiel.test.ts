import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { datePlus } from '../src/tz';

// Zusammenspiel der Module und Einstellungen (QA-Lauf 0.38.1): Kalender, Entwurf/Archiv vor der Zugangsseite,
// Vorlage ohne Stornofrist, mit Modulen, Essen aus, wirksamer Stand der Anmeldung, Preiswarnung, Zimmer aus mit bestehenden Übernachtungen.
const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; person?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.' + Math.floor(Math.random() * 200) };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch { /* z. B. Kalender-Datei */ }
  return { status: r.status, data };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Zusammenspiel: Kalender, Entwurf/Archiv, Vorlage, Essen aus, Stand der Anmeldung, Preiswarnung, Zimmer aus', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Geheime Con', slug: 'zs-27', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token;
  const T = { token: admin }, C = 'c/zs-27/';

  await call('cons/status', { slug: 'zs-27', status: 'draft' }, T);
  // Entwurf: auch bei geschlossener Pinnwand „gibt es nicht“ – die Zugangsseite verrät keinen Namen
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: false }, admission: 'auto', prices: { dayGuest: 1500 } }, T);
  let r = await call(C + 'board');
  expect(r.status).toBe(404);
  expect(JSON.stringify(r.data)).not.toMatch(/Geheime Con/);
  expect((await call(C + 'live')).status).toBe(404);
  // Zugangsschlüssel in der Adresse gelten nirgends mehr (Adressen landen in Protokollen)
  expect((await (exports as any).default.fetch('https://example.com/api/' + C + 'live?o=' + admin, { headers: { upgrade: 'websocket' } })).status).toBe(404);
  // Stand der Anmeldung im Entwurf: Hinweis, dass die Seite erst nach dem Veröffentlichen erreichbar ist
  let st = (await call(C + 'orga/anmeldung', undefined, T)).data.regStatus;
  expect(st.state).toBe('open');
  expect(st.text).toMatch(/Gerade offen bis zum Beginn der Con\. .*Entwurf/);

  await call('cons/status', { slug: 'zs-27', status: 'active' }, T);
  r = await call(C + 'board');
  expect(r.status).toBe(401); // jetzt die Zugangsseite
  expect(r.data.gate.name).toBe('Geheime Con');

  // Kalender-Datei: ohne Anmeldung, nur dieser eine Tisch
  await call(C + 'orga/people/create', { name: 'Helga Helferin', pin: '7391' }, T);
  const helga = (await call(C + 'identify', { name: 'Helga Helferin', pin: '7391' })).data.token;
  const t = (await call(C + 'tables', { day: day(31), clock: '14:00', durationMin: 120, game: 'Azul', room: 'Saal', maxPlayers: 4, hostPlays: true }, { person: helga })).data.id;
  r = await call(C + 'ics/' + t);
  expect(r.status).toBe(200);
  expect(r.data).toMatch(/BEGIN:VCALENDAR[\s\S]*Azul/);

  // Stand der Anmeldung: aus, öffnet später, nur mit Einladung, geschlossen
  const save = (x: Record<string, unknown>) => call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: false }, admission: 'auto', prices: { dayGuest: 1500 }, ...x }, T);
  st = (await save({ enabled: false })).data.regStatus;
  expect(st).toEqual({ state: 'disabled', text: 'Gerade aus: Niemand sieht das Formular.' });
  st = (await save({ opensAt: day(5) + ' 10:00', access: 'invite' })).data.regStatus;
  expect(st.state).toBe('before');
  expect(st.text).toMatch(/^Eingeschaltet, öffnet am \w\w \d\d\.\d\d\., 10:00 Uhr \(bis zum Beginn der Con\) – nur mit Einladung\.$/);
  // Einladungen aus: wirksam „für alle“
  await call(C + 'orga/module', { modules: { einladungen: false } }, T);
  st = (await call(C + 'orga/anmeldung', undefined, T)).data.regStatus;
  expect(st.text).not.toMatch(/Einladung/);
  await call(C + 'orga/module', { modules: { einladungen: true } }, T);

  // Archiv: „vorbei“ statt Zugangsseite, auch für die Kalender-Datei
  await call('cons/status', { slug: 'zs-27', status: 'archived' }, T);
  for (const p of ['board', 'live', 'ics/' + t]) {
    r = await call(C + p);
    expect(r.status).toBe(410);
    expect(r.data.archived).toBe(true);
  }
  expect((await call(C + 'board', undefined, T)).status).toBe(200); // Admin sieht sie weiter

  // Vorlage: Stornofrist wandert mit (um den Abstand der ersten Tage verschoben)
  await call('cons/status', { slug: 'zs-27', status: 'active' }, T);
  await save({ freeCancelUntil: day(20) + ' 18:00', cancelNote: 'Danach nur mit Nachrücker.' });
  await call(C + 'orga/module', { modules: { flohmarkt: false, statistik: false } }, T); // Module kommen mit
  // Wie jedes Jahr: alte Con löschen, dann neue aus ihr anlegen – der Lösch-Stand kommt nicht mit
  expect((await call(C + 'orga/datenschutz/sensibel', { confirm: 'LÖSCHEN' }, T)).status).toBe(200);
  expect((await call(C + 'orga/datenschutz/anmeldungen', { confirm: 'LÖSCHEN' }, T)).status).toBe(200);
  expect((await call('cons', { name: 'Neue Con', slug: 'zs-28', firstDay: day(400), lastDay: day(402), startTime: '14:00', endTime: '13:00', copyFrom: 'zs-27', status: 'active' }, T)).status).toBe(201);
  const s28 = (await call('c/zs-28/orga/anmeldung', undefined, T)).data.settings;
  expect(s28).toMatchObject({ enabled: false, freeCancelUntil: datePlus(day(20), 370) + ' 18:00' });
  expect((await call('c/zs-28/orga/datenschutz', undefined, T)).data).toMatchObject({ regs: { purgedMs: 0 }, sensitive: { purgedMs: 0 }, messages: { purgedMs: 0 }, board: { purgedMs: 0 } });
  const m28 = (await call('c/zs-28/orga/module', undefined, T)).data.choice;
  expect(m28).toMatchObject({ flohmarkt: false, statistik: false, pinnwand: true, anmeldung: true, essen: true });
  expect((await call('c/zs-28/stats', undefined, T)).status).toBe(404);
  await call(C + 'orga/module', { modules: { flohmarkt: true, statistik: true } }, T);

  // Essen aus: keine Essensfragen in der Anmeldung
  const D = 'c/zs-28/';
  await call(D + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: true, meals: { offered: false }, admission: 'auto', prices: { dayGuest: 1500 }, roomChoice: true, priceByType: true, access: 'all' }, T);
  await call(D + 'orga/mealpolls', { signup: true, title: 'Mittag am Abreisetag', slots: [{ day: day(402), meal: 'mittag' }] }, T);
  expect((await call(D + 'anmeldung')).data.mealQuestions).toHaveLength(1);
  await call(D + 'orga/module', { modules: { essen: false } }, T);
  expect((await call(D + 'anmeldung')).data.mealQuestions).toEqual([]);
  await call(D + 'orga/module', { modules: { essen: true } }, T);

  // Preis je Zimmerart: eine Art ohne Preis, während andere etwas kosten
  await call(D + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 3, priceNight: 3000 }, T);
  const ez = (await call(D + 'orga/anmeldung/zimmerarten', { name: 'Einzelzimmer', short: 'EZ', beds: 1, count: 2 }, T)).data;
  expect(ez.warnings.join(' ')).toMatch(/Preis pro Nacht fehlt bei Einzelzimmer/);
  const ezId = ez.lodgingTypes.find((x: any) => x.name === 'Einzelzimmer').id;
  const ok = (await call(D + 'orga/anmeldung/zimmerarten', { id: ezId, name: 'Einzelzimmer', short: 'EZ', beds: 1, count: 2, priceNight: 4000 }, T)).data;
  expect(ok.warnings.join(' ')).not.toMatch(/Preis pro Nacht fehlt/);

  // Zimmer aus, Anmeldung hat schon eine Übernachtung: Ändern geht weiter, die Übernachtung bleibt, wie sie ist
  const form = (await call(D + 'anmeldung')).data;
  const dz = form.lodgingTypes.find((x: any) => x.name === 'Doppelzimmer').id;
  const ans = { [form.mealQuestions[0].slots[0].id]: false };
  const a = await call(D + 'anmeldung', { inviteOk: false, email: 'nora@example.org', persons: [{ firstName: 'Nora', lastName: 'Nacht', stay: 'night', days: [day(400), day(401)], lodgingTypeId: dz, gender: 'w', smoker: 'nein', mealAnswers: ans }] });
  expect(a.status).toBe(201);
  await call(D + 'orga/module', { modules: { zimmer: false } }, T);
  const me = (await call(D + 'anmeldung/meine', undefined, { reg: a.data.token })).data;
  const p0 = me.persons[0];
  const upd = (x: Record<string, unknown>) => call(D + 'anmeldung/meine', { email: 'nora@example.org', inviteOk: false, persons: [{ ...p0, ...x }] }, { reg: a.data.token });
  r = await upd({ allergies: 'Nüsse' });
  expect(r.data.error).toBeUndefined();
  expect((await call(D + 'anmeldung/meine', undefined, { reg: a.data.token })).data.persons[0]).toMatchObject({ stay: 'night', allergies: 'Nüsse' });
  expect((await upd({ days: [day(400)] })).data.error).toMatch(/Bestehende Übernachtungen bleiben/);
  // Essen aus: Ändern lässt die Antworten auf die Essensfrage stehen (Ausschalten löscht nichts)
  const slotId = Object.keys(ans)[0];
  await call(D + 'orga/module', { modules: { essen: false } }, T);
  expect((await upd({ allergies: 'Nüsse, Sellerie' })).data.error).toBeUndefined();
  await call(D + 'orga/module', { modules: { essen: true } }, T);
  expect((await call(D + 'anmeldung/meine', undefined, { reg: a.data.token })).data.persons[0].mealAnswers).toEqual({ [slotId]: false });
  // neue Übernachtung geht nicht
  expect((await call(D + 'anmeldung/meine', { email: 'nora@example.org', inviteOk: false, persons: [p0, { firstName: 'Neu', lastName: 'Gast', stay: 'night', days: [day(400)], lodgingTypeId: dz, gender: 'm', smoker: 'nein', mealAnswers: ans }] }, { reg: a.data.token })).data.error).toMatch(/Bestehende Übernachtungen bleiben/);
  // dasselbe, wenn nur „Übernachtung“ in den Einstellungen aus ist (Modul an)
  await call(D + 'orga/module', { modules: { zimmer: true } }, T);
  await call(D + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: false }, admission: 'auto', prices: { dayGuest: 1500 }, access: 'all' }, T);
  expect((await upd({ allergies: 'Nüsse' })).data.error).toBeUndefined();
  expect((await upd({ days: [day(401)] })).data.error).toMatch(/Bestehende Übernachtungen bleiben/);

  // Storno beendet den Zugang zur geschlossenen Pinnwand – auch für die Live-Verbindung
  const pa = await call(D + 'anmeldung', { inviteOk: false, email: 'paul@example.org', persons: [{ firstName: 'Paul', lastName: 'Pause', stay: 'day', days: [day(401)] }] });
  expect(pa.status).toBe(201);
  const pReg = (await call(D + 'orga/anmeldung/liste', undefined, T)).data.registrations.find((x: any) => x.email === 'paul@example.org');
  await call(D + 'orga/anmeldung/reg/' + pReg.id, { paid: true }, T);
  const pMe = (await call(D + 'anmeldung/meine', undefined, { reg: pa.data.token })).data;
  const sess = await call(D + 'anmeldung/pinnwand', { personId: pMe.persons[0].id }, { reg: pa.data.token });
  expect(sess.data.error).toBeUndefined();
  const view = (tok: string) => (exports as any).default.fetch('https://example.com/api/' + D + 'board', { headers: { 'x-viewer': tok } });
  expect((await view(sess.data.token)).status).toBe(200);
  expect((await call(D + 'anmeldung/meine/storno', {}, { reg: pa.data.token })).status).toBe(200);
  expect((await view(sess.data.token)).status).toBe(401);
  const lv = (await (exports as any).default.fetch('https://example.com/api/' + D + 'live', { headers: { upgrade: 'websocket' } })).webSocket as WebSocket, codes: number[] = [];
  lv.accept(); lv.addEventListener('close', e => { codes.push(e.code); }); lv.send(JSON.stringify({ auth: { persons: [sess.data.token] } }));
  for (let i = 0; i < 100 && !codes.length; i++) await new Promise(r => setTimeout(r, 20));
  expect(codes).toEqual([4003]);
});
