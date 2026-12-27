// Admin bearbeitet eine Anmeldung: Nacht abwählen, Zimmerart, Personen, Betrag, Mailtext, Rechte, veralteter Stand, Protokoll.
import { beforeAll, expect, it } from 'vitest';
// @ts-expect-error – Quelltext als Text (Vite)
import quelle from '../src/module/anmeldung/buchung.ts?raw';
import EN from '../src/i18n/en.json';
import { C, DB, anmelden, call, con, day } from './hilfen-anmeldung';
let T: { token: string }, doppel = '', einzel = '';
const N = [30, 31, 32].map(day), R = C + 'orga/anmeldung/reg/';
const gast = (name: string, x = {}) => ({ firstName: name, lastName: 'Test', stay: 'night', days: N, lodgingTypeId: doppel, ...x }) as any;
const liste = async () => (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
const finde = async (mail: string) => (await liste()).registrations.find((r: any) => r.email === mail);
const neu = async (mail: string, persons: any[]) => { const r = await anmelden(mail, persons); expect(r.status, JSON.stringify(r.data)).toBe(201); return finde(mail); };
const buchung = (r: any, body: any, o = T) => call(R + r.id + '/buchung', { updatedMs: r.updatedMs, ...body }, o);

beforeAll(async () => {
  T = { token: await con({ admission: 'orga', overnight: true, roomChoice: true, priceByType: true, askGender: false, askSmoker: false }) };
  await DB().prepare("UPDATE cons SET last_day = ? WHERE slug = 'qa-con'").bind(day(33)).run();
  for (const [name, priceNight] of [['Doppelzimmer', 3000], ['Einzelzimmer', 5000]] as const)
    expect((await call(C + 'orga/anmeldung/zimmerarten', { name, short: name.slice(0, 2), beds: 2, count: 2, priceNight, priceNightMeals: priceNight }, T)).status).toBeLessThan(300);
  const t = (await liste()).lodgingTypes; doppel = t.find((x: any) => x.name === 'Doppelzimmer').id; einzel = t.find((x: any) => x.name === 'Einzelzimmer').id;
});

it('Beispielfall: eine Nacht abwählen, neuer Betrag, Hinweistext ohne Zahlungsaufforderung vor der Zusage', async () => {
  const r = await neu('nacht@example.org', [gast('Nora')]);
  expect(r.amount).toBe(9000);
  const persons = [{ id: r.persons[0].id, days: N.slice(1) }];
  const v = await call(R + r.id + '/buchung/vorschau', { updatedMs: r.updatedMs, persons }, T);
  expect(v.data).toMatchObject({ before: 9000, after: 6000, booking: true });
  expect((await finde('nacht@example.org')).amount, 'Vorschau speichert nichts').toBe(9000);
  const s = await buchung(r, { persons });
  expect(s.status, JSON.stringify(s.data)).toBe(200);
  const nach = await finde('nacht@example.org');
  expect(nach.amount).toBe(6000); expect(nach.persons[0].days).toEqual(N.slice(1)); expect(nach.persons[0].lodgingTypeId).toBe(doppel);
  expect(s.data.changes[0]).toMatch(/Aufenthalt: .*\(3 Nächte\) → .*\(2 Nächte\)/);
  expect(s.data.mail.body).toContain('(2 Nächte)'); expect(s.data.mail.body).not.toContain('{Zahlung}'); expect(s.data.mail.body).toContain('noch nichts');
  // der vorbereitete Text geht unverändert durch die Mail-Prüfung (alle Platzhalter bekannt)
  const p = await call(R + r.id + '/mail', { preview: true, ...s.data.mail }, T);
  expect(p.status, JSON.stringify(p.data)).toBe(200); expect(p.data.text).toContain('Hallo Nora,'); expect(p.data.text).not.toMatch(/\{[A-Z]/);
  const log = (await call('admin/protokoll', undefined, T)).data;
  expect(JSON.stringify(log)).toContain('bearbeitet'); expect(JSON.stringify(log)).toContain('(2 Nächte)');
});

it('Nach der Zusage: Zahlungsblock, bei Überzahlung eigener Satz; Zimmer bleibt, solange die Zimmerart bleibt', async () => {
  let r = await neu('bezahlt@example.org', [gast('Bea')]);
  expect((await call(R + r.id, { status: 'confirmed' }, T)).status).toBe(200);
  r = await finde('bezahlt@example.org');
  const v = await call(R + r.id + '/buchung/vorschau', { persons: [{ id: r.persons[0].id, days: N.slice(1) }] }, T);
  expect(v.data.mail.body).toContain('{Zahlung}');
  await call(R + r.id, { paid: true }, T);
  const room = (await liste()).lodgingTypes.find((x: any) => x.id === doppel).rooms[0].id;
  expect((await call(C + 'orga/anmeldung/person/' + r.persons[0].id + '/zimmer', { lodgingId: room }, T)).status).toBe(200);
  r = await finde('bezahlt@example.org');
  const s = await buchung(r, { persons: [{ id: r.persons[0].id, days: N.slice(1) }] });
  expect(s.data.mail.body).toContain('zu viel'); expect(s.data.mail.body).not.toContain('{Zahlung}');
  r = await finde('bezahlt@example.org');
  expect(r.over).toBe(3000); expect(r.persons[0].lodgingId).toBe(room);
  const e = await buchung(r, { persons: [{ id: r.persons[0].id, lodgingTypeId: einzel }] });
  expect(e.data.warnings.join(' ')).toContain('verliert das zugewiesene Zimmer');
  r = await finde('bezahlt@example.org');
  expect(r.persons[0].lodgingId).toBeNull(); expect(r.amount).toBe(10000);
});

it('Von Hand festgelegter Betrag bleibt; Person dazu und wieder weg', async () => {
  let r = await neu('fest@example.org', [gast('Fred')]);
  await call(R + r.id, { amountOverride: 1234 }, T);
  r = await finde('fest@example.org');
  const s = await buchung(r, { persons: [{ id: r.persons[0].id }, gast('Gast', { days: N.slice(0, 1) })] });
  expect(s.status, JSON.stringify(s.data)).toBe(200);
  expect(s.data).toMatchObject({ before: 1234, after: 1234, fixed: true });
  r = await finde('fest@example.org');
  expect(r.persons.map((p: any) => p.firstName)).toEqual(['Fred', 'Gast']); expect(r.amountCalc).toBe(12000);
  expect((await buchung(r, { persons: [{ id: r.persons[0].id }] })).status).toBe(200);
  expect((await finde('fest@example.org')).persons).toHaveLength(1);
});

it('Nur Admins, kein veralteter Stand, nichts Leeres; Namen ändern den Betrag nicht', async () => {
  const r = await neu('rechte@example.org', [gast('Rita')]);
  const key = (await call(C + 'orga/keys', { label: 'Theke' }, T)).data.key, orga = { token: (await call(C + 'orga/login', { key })).data.token };
  expect((await call(C + 'orga/anmeldung/liste', undefined, orga)).status, 'Orga-Link sieht die Liste').toBe(200);
  const x = await buchung(r, { persons: [{ id: r.persons[0].id, days: N.slice(1) }] }, orga);
  expect(x.status).toBe(403); expect(x.data.error).toContain('nur Admins');
  expect((await buchung(r, { persons: [{ id: r.persons[0].id }] })).status, 'nichts geändert').toBe(400);
  expect((await buchung(r, { persons: [{ id: r.persons[0].id, days: [] }] })).status).toBe(400);
  expect((await buchung(r, { persons: [] })).status).toBe(400);
  await DB().prepare('UPDATE registrations SET amount = 7777 WHERE id = ?').bind(r.id).run();
  expect((await buchung(r, { persons: [{ id: r.persons[0].id, lastName: 'Neu' }] })).data).toMatchObject({ booking: false, after: 7777 });
  expect((await buchung(r, { persons: [{ id: r.persons[0].id, days: N.slice(1) }] })).status, 'alter Stand').toBe(409);
});

it('Älterer Nickname über 8 Zeichen: Nacht abwählen geht trotzdem, neu eintragen nicht', async () => {
  let r = await neu('nick@example.org', [gast('Nick')]);
  await DB().prepare("UPDATE registrants SET nickname = 'Strategin' WHERE id = ?").bind(r.persons[0].id).run();
  r = await finde('nick@example.org');
  const p = { id: r.persons[0].id, firstName: 'Nick', lastName: 'Test', nickname: 'Strategin', email: '' };
  expect((await call(R + r.id + '/buchung/vorschau', { persons: [{ ...p, nickname: 'Nochlänger' }] }, T)).status).toBe(400);
  const s = await buchung(r, { persons: [{ ...p, days: N.slice(1) }] });
  expect(s.status, JSON.stringify(s.data)).toBe(200);
  r = await finde('nick@example.org');
  expect(r.persons[0].nickname).toBe('Strategin'); expect(r.persons[0].days).toEqual(N.slice(1));
});

it('Essensantworten und Kocheinträge an weggefallenen Tagen verschwinden', async () => {
  let r = await neu('essen@example.org', [gast('Emil')]);
  const p = r.persons[0].id, cid = (await DB().prepare("SELECT id FROM cons WHERE slug = 'qa-con'").first()).id;
  await DB().batch([
    DB().prepare("INSERT INTO cook_entries (id, con_id, day, meal, kind, who, name, created_ms) VALUES ('k1', ?, ?, 'abend', 'kochen', ?, 'E', 1), ('k2', ?, ?, 'abend', 'kochen', ?, 'E', 1)").bind(cid, N[0], 'r:' + p, cid, N[2], 'r:' + p)]);
  r = await finde('essen@example.org');
  expect((await buchung(r, { persons: [{ id: p, days: N.slice(1) }] })).status).toBe(200);
  expect((await DB().prepare("SELECT id FROM cook_entries WHERE who = ?").bind('r:' + p).all()).results).toEqual([{ id: 'k2' }]);
});

it('Alle Texte für Mail und Hinweise gibt es auf Englisch', () => {
  const keys = [...String(quelle).matchAll(/\b(?:tf|T|W)\((?:[\w.]+ \? )?'((?:[^'\\]|\\.)*)'/g)].map(m => m[1].replace(/\\n/g, '\n')).filter(k => /[A-Za-zÄÖÜäöü]{2}/.test(k));
  expect(keys.length).toBeGreaterThan(30);
  expect(keys.filter(k => !(k in EN))).toEqual([]);
});
