// Vorsilbe der Rechnungsnummer, unvollständige Anfragen, geänderte Preise und unsichtbare Zeichen
import { expect, it } from 'vitest';
import { C, DB, call, day, gast } from './hilfen-anmeldung';
import { start } from './hilfen-steuer';

let einmal: ReturnType<typeof start> | undefined;
const boot = () => einmal ??= start(); // eine Instanz für die ganze Datei

it('Vorsilbe: nur {JJJJ}, auch bei früher gespeicherten Angaben', async () => {
  const { T, neu } = await boot(), iss = (numberPrefix: string) => call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix }, T);
  for (const p of ['FB-{NNNN}-', '{jjjj}-', '{{JJJJ}}', 'RE-{', 'RE}-']) { const r = await iss(p); expect(r.status, p).toBe(400); expect(r.data.error).toContain('{JJJJ}'); }
  for (const p of ['RE-{JJJJ}-', '{YYYY}/', 'RE-', '']) expect((await iss(p)).status, p).toBe(200);
  const id = await neu('a@example.org'), rechnung = () => call(C + 'orga/rechnungen/erstellen', { registrationId: id, ask: true, recipient: { name: 'Anna', address: 'Weg 2' } }, T);
  expect((await iss('RE-{JJJJ}-')).status).toBe(200);
  const alt = (p: string) => DB().prepare("UPDATE settings SET value = json_set(value, '$.numberPrefix', ?) WHERE key = 'rechnung_aussteller'").bind(p).run();
  await alt('FB-{NNNN}-'); expect((await rechnung()).status).toBe(400); expect(await DB().prepare('SELECT COUNT(*) AS n FROM invoices').first('n')).toBe(0);
  await alt('RE-{JJJJ}-'); const r = await rechnung(); expect(r.status).toBe(201); expect(r.data.number).toMatch(/^RE-\d{4}-0001$/);
  await alt('FB-{NNNN}-'); expect((await call(C + 'orga/rechnungen/' + r.data.id + '/stornieren', {}, T)).status).toBe(400);
  await alt('RE-{JJJJ}-'); expect((await call(C + 'orga/rechnungen/' + r.data.id + '/stornieren', {}, T)).status).toBe(201);
});

it('Rechnungs-Einstellungen: Was in der Anfrage fehlt, bleibt', async () => {
  const { T, cfg } = await boot(), save = (b: object) => call(C + 'orga/rechnungen/einstellungen', b, T);
  expect((await cfg({ taxMode: 'rate', taxRate: '19', nightRate: '7', dayRate: '19', intro: 'Hallo', split: { night: { meals: { kind: 'fixed', amount: 825, rate: 7 } } } })).status).toBe(200);
  const vorher = (await call(C + 'orga/rechnungen', undefined, T)).data.cfg, r = await save({ dueDays: 21 });
  expect(r.status).toBe(200); expect(r.data.cfg).toEqual({ ...vorher, dueDays: 21 });
  for (const taxMode of ['quatsch', null, 7]) expect((await save({ taxMode })).status).toBe(400);
  expect((await call(C + 'orga/rechnungen', undefined, T)).data.cfg.taxMode).toBe('rate');
  // leer geschickt heißt weiterhin leeren
  const leer = await save({ nightRate: '', intro: '' }); expect([leer.data.cfg.nightRate ?? null, leer.data.cfg.intro, leer.data.cfg.taxMode]).toEqual([null, '', 'rate']);
});

it('Aufenthalt geändert: Hinweis, wenn sich die Preise seit der Anmeldung geändert haben', async () => {
  const { T, neu } = await boot(), id = await neu('preis@example.org'), HINT = 'Die Preise haben sich seit der Anmeldung geändert. Gerechnet wurde mit den jetzigen.';
  const p = ((await call(C + 'orga/anmeldung/liste', undefined, T)).data.registrations as any[]).find(x => x.id === id).persons[0];
  const vor = async (persons: object[]) => (await call(C + 'orga/anmeldung/reg/' + id + '/buchung/vorschau', { persons }, T)).data;
  const mehr = [{ ...p, days: [...p.days, day(31)] }];
  let v = await vor(mehr); expect([v.before, v.after, v.warnings.includes(HINT)]).toEqual([11900, 23800, false]);
  expect((await call(C + 'orga/anmeldung/einstellungen', { enabled: true, dayGuests: true, overnight: false, meals: { offered: false }, admission: 'orga', prices: { dayGuest: 13000 } }, T)).status).toBe(200);
  v = await vor(mehr); expect([v.before, v.after, v.warnings.includes(HINT)]).toEqual([11900, 26000, true]);
  v = await vor([{ ...p, lastName: 'Neu' }]); expect([v.after, v.warnings.includes(HINT)]).toEqual([11900, false]); // nur der Name: Betrag bleibt
});

it('Unsichtbare Zeichen: keine leeren Namen, keine doppelten Belege', async () => {
  const { T } = await boot(); await call(C + 'orga/module', { modules: { ausgaben: true } }, T);
  const aus = (payee: string, number: string, note = '') => call(C + 'orga/ausgaben', { category: 'other', amount: 100, date: day(0), payee, number, note }, T);
  for (const leer of ['\u200b', '\u202e\ufeff', '\u2800', '\u3164 ']) expect((await aus(leer, '1')).status, escape(leer)).toBe(400);
  expect((await aus('Metro', '7')).status).toBe(201);
  for (const x of ['\u200bMetro', '\u202eMETRO', 'Me\u00adtro']) expect((await aus(x, '\u20607')).status, escape(x)).toBe(409);
  expect((await aus('Bäckerei 👩‍🍳', '8', '\u202egedreht')).status).toBe(201); // Emojis mit Verbinder bleiben ganz
  const e = ((await call(C + 'orga/ausgaben', undefined, T)).data.expenses as any[]).find(x => x.number === '8'); expect([e.payee, e.note]).toEqual(['Bäckerei 👩‍🍳', 'gedreht']);
  const an = (firstName: string, lastName: string) => call(C + 'anmeldung', { email: 'x' + firstName.length + '@example.org', inviteOk: false, persons: [{ ...gast(firstName), lastName }] });
  expect((await an('\u200b', 'Test')).status).toBe(400); expect((await an('Anna', '\u202e')).status).toBe(400); expect((await an('\u200bAnna', 'Test')).status).toBe(201);
  expect(await DB().prepare("SELECT first_name FROM registrants WHERE registration_id = (SELECT id FROM registrations WHERE email = 'x5@example.org')").first('first_name')).toBe('Anna');
});
