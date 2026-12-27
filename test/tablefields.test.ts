import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';

const call = async (path: string, body?: unknown, o: { token?: string; person?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.80' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.person) headers['x-person'] = o.person;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

let admin = '';
it('9f: Felder beim Tisch eröffnen wählbar, eigenes Feld mit Beschriftung', async () => {
  admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Tische', slug: 'tische', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' } })).data.token;
  const C = 'c/tische/', T = { token: admin };
  const base = { name: 'Tische', subtitle: '', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' };
  // Standard: alles an, kein eigenes Feld
  expect((await call(C + 'board')).data.con.tableFields).toEqual({ room: true, spot: false, duration: true, description: true, extra: { on: false, label: '', required: false }, extra2: { on: false, label: '', required: false }, extra3: { on: false, label: '', required: false }, multiDayAll: false, level: false, explains: false, explainer: false, roomPlan: false });
  expect((await call(C + 'orga/settings', { ...base, tableFields: { room: false, extra: { on: true, label: '' } } }, T)).data.error).toMatch(/beschriften/);
  expect((await call(C + 'orga/settings', { ...base, tableFields: { room: false, duration: false, description: false, extra: { on: true, label: 'Tisch-Nr.', required: true }, extra3: { on: true, label: 'Sprache' } } }, T)).status).toBe(200);
  expect((await call(C + 'board')).data.con.tableFields).toEqual({ room: false, spot: false, duration: false, description: false, extra: { on: true, label: 'Tisch-Nr.', required: true }, extra2: { on: false, label: '', required: false }, extra3: { on: true, label: 'Sprache', required: false }, multiDayAll: false, level: false, explains: false, explainer: false, roomPlan: false });
  expect((await call(C + 'orga/settings', { ...base, tableFields: { extra2: { on: true, label: ' ' } } }, T)).data.error).toMatch(/Feld 2 beschriften/);

  const anna = (await call(C + 'identify', { name: 'Anna', pin: '4826' })).data.token;
  const t = { day: day(1), clock: '14:00', game: 'Azul', maxPlayers: 4, hostPlays: true };
  expect((await call(C + 'tables', t, { person: anna })).data.error).toMatch(/Tisch-Nr\./); // Pflichtfeld
  const r = await call(C + 'tables', { ...t, extra: '7', extra2: 'aus, wird ignoriert', extra3: 'Englisch', room: 'egal', durationMin: 300, description: 'wird ignoriert' }, { person: anna });
  expect(r.status).toBe(201);
  let tb = (await call(C + 'board')).data.tables[0];
  expect(tb).toMatchObject({ room: '', extra: '7', extra2: '', extra3: 'Englisch', durationMin: 120, description: '' }); // ausgeschaltete Felder: Standard
  expect((await (env as any).DB.prepare("SELECT details FROM activity WHERE table_id = ? AND action = 'eroeffnet'").bind(r.data.id).first()).details).toMatch(/Tisch-Nr\. 7 · Sprache Englisch/);
  // Bearbeiten ändert das eigene Feld
  expect((await call(C + 'tables/' + r.data.id + '/edit', { ...t, extra: '12', extra3: 'Deutsch' }, { person: anna })).status).toBe(200);
  tb = (await call(C + 'board')).data.tables[0];
  expect(tb.extra).toBe('12');
  expect(tb.extra3).toBe('Deutsch');
  expect(tb.activity.some((a: any) => a.action === 'bearbeitet')).toBe(true);
  // Wieder einschalten: Raum wird gebraucht (Raumliste vorhanden?) – ohne Raumliste freier Text
  // Der Name kommt von der Orga: „Bitte Bitte mitbringen eingeben“ darf nicht herauskommen
  await call(C + 'orga/settings', { ...base, tableFields: { room: false, extra: { on: true, label: 'Bitte mitbringen', required: true } } }, T);
  expect((await call(C + 'tables', { ...t, game: 'Azul', extra: '' }, { person: anna })).data.error).toBe('Bitte „Bitte mitbringen“ angeben.');
  expect((await call(C + 'tables', { ...t, game: 'Azul', extra: 'x'.repeat(41) }, { person: anna })).data.error).toBe('Bitte „Bitte mitbringen“ kürzen (höchstens 40 Zeichen).');
  await call(C + 'orga/settings', { ...base, tableFields: { room: true, duration: true, description: true, extra: { on: false, label: 'Tisch-Nr.' } } }, T);
  const r2 = await call(C + 'tables', { ...t, game: 'Brass', room: 'Saal', durationMin: 180, description: 'mit Erweiterung', extra: 'ignoriert' }, { person: anna });
  expect(r2.status).toBe(201);
  const b2 = (await call(C + 'board')).data.tables.find((x: any) => x.game === 'Brass');
  expect(b2).toMatchObject({ room: 'Saal', durationMin: 180, description: 'mit Erweiterung', extra: '' });
});

it('Tischliste: Feld „Tisch“ an/aus, Auswahl aus der Liste, belegt, Umbenennen, Löschen mit Umzug', async () => {
  // gleiche Con wie oben (eine Einrichtung je Testdatei)
  const C = 'c/tische/', T = { token: admin };
  const base = { name: 'Tische', subtitle: '', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' };
  const anna = (await call(C + 'identify', { name: 'Anna', pin: '4826' })).data.token;
  const t = { day: day(1), clock: '14:00', game: 'Carcassonne', maxPlayers: 4, hostPlays: true, room: 'Saal', durationMin: 120 };
  // Aus (Standard): Tisch wird ignoriert
  const r0 = await call(C + 'tables', { ...t, spot: '5' }, { person: anna });
  expect(r0.status).toBe(201);
  expect((await call(C + 'board')).data.tables.find((x: any) => x.id === r0.data.id).spot).toBe('');
  // Liste anlegen (nur Orga), Feld einschalten
  expect((await call(C + 'orga/tische', { spots: [{ name: '1' }] })).status).toBe(401);
  expect((await call(C + 'orga/tische', { spots: [{ name: '1' }, { name: '2', hint: 'groß' }, { name: ' 1 ' }] }, T)).data.error).toMatch(/nur einmal/);
  expect((await call(C + 'orga/tische', { spots: [{ name: '1' }, { name: '2', hint: 'groß' }] }, T)).status).toBe(200);
  expect((await call(C + 'orga/settings', { ...base, tableFields: { spot: true } }, T)).status).toBe(200);
  const b = (await call(C + 'board')).data;
  expect(b.con.tableFields.spot).toBe(true);
  expect(b.spots.map(({ id, ...s }: any) => s)).toEqual([{ name: '1', hint: '', room: '', x: null, y: null }, { name: '2', hint: 'groß', room: '', x: null, y: null }]);
  // Nur Tische aus der Liste; leer = noch offen
  expect((await call(C + 'tables', { ...t, game: 'Tzolkin', spot: '9' }, { person: anna })).data.error).toMatch(/Tisch aus der Liste/);
  const r1 = await call(C + 'tables', { ...t, game: 'Tzolkin', spot: '1' }, { person: anna });
  expect(r1.status).toBe(201);
  expect((await call(C + 'tables', { ...t, game: 'Cascadia', spot: '' }, { person: anna })).status).toBe(201);
  // Belegt: gleiche Zeit am selben Tisch geht nicht, danach schon
  expect((await call(C + 'tables', { ...t, game: 'Wingspan', clock: '15:00', spot: '1' }, { person: anna })).data.error).toMatch(/Tisch 1 ist um diese Zeit schon belegt \(Tzolkin ab 14:00/);
  expect((await call(C + 'tables', { ...t, game: 'Wingspan', clock: '16:00', spot: '1' }, { person: anna })).status).toBe(201);
  // Bearbeiten: eigener Tisch zählt nicht als belegt
  expect((await call(C + 'tables/' + r1.data.id + '/edit', { ...t, game: 'Tzolkin', durationMin: 90, spot: '1' }, { person: anna })).status).toBe(200);
  // Umbenennen zieht mit, Löschen nur mit Umzug
  expect((await call(C + 'orga/tische', { spots: [{ name: 'Eins', from: '1' }, { name: '2', hint: 'groß' }] }, T)).status).toBe(200);
  expect((await call(C + 'board')).data.tables.find((x: any) => x.game === 'Tzolkin').spot).toBe('Eins');
  expect((await call(C + 'orga/tische', { spots: [{ name: '2' }] }, T)).data.error).toMatch(/Am Tisch „Eins“ sind noch 2 Partien geplant/);
  expect((await call(C + 'orga/tische', { spots: [{ name: '2' }], moveTo: { from: 'Eins', to: '2' } }, T)).status).toBe(200);
  expect((await call(C + 'board')).data.tables.filter((x: any) => x.spot === '2').length).toBe(2);
  // Nach dem Umzug: Partien überschneiden sich jetzt evtl. am selben Tisch – reine Textänderungen gehen trotzdem
  const w = (await call(C + 'board')).data.tables.find((x: any) => x.game === 'Wingspan');
  expect((await call(C + 'orga/tische', { spots: [{ name: '2' }, { name: '7' }] }, T)).status).toBe(200);
  const r7 = await call(C + 'tables', { ...t, game: 'Ark Nova', clock: '16:30', spot: '7' }, { person: anna });
  expect(r7.status).toBe(201);
  // Umzug auf einen Tisch, der dann schon belegt ist: abgelehnt, mit Grund. Überschneidungen aus älteren Versionen gibt es trotzdem noch
  const zu = await call(C + 'orga/tische', { spots: [{ name: '2' }], moveTo: { from: '7', to: '2' } }, T);
  expect(zu.status).toBe(409); expect(zu.data.error).toMatch(/Ark Nova.*kann nicht umziehen: Tisch 2 ist dann schon belegt \(„Wingspan“\)/);
  await (env as any).DB.prepare("UPDATE game_tables SET spot = '2' WHERE id = ?").bind(r7.data.id).run();
  expect((await call(C + 'tables/' + r7.data.id + '/edit', { ...t, game: 'Ark Nova', clock: '16:30', spot: '2', description: 'mit Erweiterung' }, { person: anna })).status).toBe(200);
  expect((await call(C + 'tables/' + r7.data.id + '/edit', { ...t, game: 'Ark Nova', clock: '17:00', spot: '2' }, { person: anna })).data.error).toMatch(/Tisch 2 ist um diese Zeit schon belegt \(Wingspan/);
  expect(w.spot).toBe('2');
  // Kalender: Raum und Tisch als Ort
  const ics = await (await (exports as any).default.fetch('https://example.com/api/' + C + 'ics/' + r1.data.id)).text();
  expect(ics).toMatch(/LOCATION:Saal\\, Tisch 2/);
});

it('Raum je Tisch (0.54): Tisch nur im eigenen Raum, leer = jeder Raum, Raum umbenennen/löschen zieht mit, ohne Feld „Raum“ keine Prüfung', async () => {
  const C = 'c/tische/', T = { token: admin };
  // Tische aus dem Test davor (mit geplanten Partien) bleiben in der Liste
  const prev = (await call(C + 'board')).data.spots.map((s: any) => ({ name: s.name }));
  const ok = async (p: Promise<{ status: number; data: any }>) => { const r = await p; return r.data?.error ?? r.status; };
  const base = { name: 'Tische', subtitle: '', firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' };
  await call(C + 'orga/settings', { ...base, tableFields: { room: true, spot: true } }, T);
  const rr = await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Keller' }] }, T); expect(rr.data.error ?? rr.status).toBe(200);
  expect(await ok(call(C + 'orga/tische', { spots: [{ name: 'S1', room: 'Saal' }, { name: 'K1', room: 'keller' }, { name: 'Frei' }, ...prev] }, T))).toBe(200);
  expect((await call(C + 'orga/tische', { spots: [{ name: 'X', room: 'Dachboden' }, ...prev] }, T)).data.error).toMatch(/Raumliste/);
  let spots = (await call(C + 'board')).data.spots;
  expect(spots.slice(0, 3).map((s: any) => [s.name, s.room])).toEqual([['S1', 'Saal'], ['K1', 'Keller'], ['Frei', '']]);
  // IDs bleiben beim Umsortieren und Umbenennen (Tischlinks mit QR-Code)
  const idOf = (l: any[], n: string) => l.find((s: any) => s.name === n).id;
  const k1 = idOf(spots, 'K1');
  await call(C + 'orga/tische', { spots: [{ name: 'K1' }, { name: 'S1' }, { name: 'Frei' }, ...prev] }, T);
  expect(idOf((await call(C + 'board')).data.spots, 'K1')).toBe(k1);
  await call(C + 'orga/tische', { spots: [{ name: 'K-1', from: 'K1' }, { name: 'S1' }, { name: 'Frei' }, ...prev] }, T);
  expect(idOf((await call(C + 'board')).data.spots, 'K-1')).toBe(k1);
  await call(C + 'orga/tische', { spots: [{ name: 'S1' }, { name: 'K1', from: 'K-1' }, { name: 'Frei' }, ...prev] }, T);
  // Speichern ohne Raum-Angabe (ältere Verwaltung) behält den Raum
  await call(C + 'orga/tische', { spots: [{ name: 'S1' }, { name: 'K1' }, { name: 'Frei', hint: 'rund' }, ...prev] }, T);
  spots = (await call(C + 'board')).data.spots;
  expect(spots.slice(0, 3).map((s: any) => s.room)).toEqual(['Saal', 'Keller', '']);

  const bea = (await call(C + 'identify', { name: 'Bea', pin: '5937' })).data.token;
  const t = { day: day(1), clock: '11:00', game: 'Heat', maxPlayers: 4, hostPlays: true, durationMin: 60 };
  expect((await call(C + 'tables', { ...t, room: 'Saal', spot: 'K1' }, { person: bea })).data.error).toMatch(/steht im Raum „Keller“/);
  expect(await ok(call(C + 'tables', { ...t, room: 'Keller', spot: 'K1' }, { person: bea }))).toBe(201);
  expect(await ok(call(C + 'tables', { ...t, clock: '13:00', room: 'Saal', spot: 'Frei' }, { person: bea }))).toBe(201); // jeder Raum

  // Raum umbenennen: Tische ziehen mit; Raum löschen mit Umzug: Tische in den neuen Raum
  await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Gewölbe', from: 'Keller' }] }, T);
  expect((await call(C + 'board')).data.spots.find((s: any) => s.name === 'K1').room).toBe('Gewölbe');
  await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }], moveTo: { from: 'Gewölbe', to: 'Saal' } }, T);
  expect((await call(C + 'board')).data.spots.find((s: any) => s.name === 'K1').room).toBe('Saal');

  // Feld „Raum“ aus: Tische ohne Raumprüfung
  await call(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Keller' }] }, T);
  await call(C + 'orga/tische', { spots: [{ name: 'S1', room: 'Saal' }, { name: 'K1', room: 'Keller' }, { name: 'Frei' }, ...prev] }, T);
  await call(C + 'orga/settings', { ...base, tableFields: { room: false, spot: true } }, T);
  expect(await ok(call(C + 'tables', { ...t, clock: '16:00', spot: 'K1' }, { person: bea }))).toBe(201);
});

it('Tischaufsteller: mehrere QR-Codes auf einmal (nur Orga, höchstens 200)', async () => {
  const C = 'c/tische/', T = { token: admin };
  expect((await call(C + 'orga/qr', { texts: ['https://example.com/c/tische?tisch=a'] })).status).toBe(401);
  const r = await call(C + 'orga/qr', { texts: ['https://example.com/c/tische?tisch=a', 'https://example.com/c/tische?tisch=b'] }, T);
  expect(r.data.svgs).toHaveLength(2);
  expect(r.data.svgs[0]).toMatch(/^<svg/);
  expect((await call(C + 'orga/qr', { texts: ['javascript:alert(1)'] }, T)).status).toBe(400);
  expect((await call(C + 'orga/qr', { text: 'http://192.168.0.10:8790/c/tische' }, T)).data.svg).toContain('<svg'); // eigener Server ohne https: Aushang muss trotzdem aufgehen
  expect((await call(C + 'orga/qr', { texts: Array(201).fill('https://example.com/x') }, T)).status).toBe(400);
});
