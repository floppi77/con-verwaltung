import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con, gast } from './hilfen-anmeldung';

/* Admins berichtigen Allergie-Angaben: aus der Anmeldung und aus einer Essensabfrage. Nie eine neuere Angabe überschreiben, nie den Inhalt ins Protokoll. */
it('Allergie-Angabe ändern: nur Admins, nicht leer, nicht über eine neuere Angabe hinweg, Protokoll ohne Inhalt', async () => {
  const admin = { token: await con({ meals: { offered: true, nightRule: 'optional', dayRule: 'optional', prices: {} } }) };
  expect((await anmelden('lena@example.invalid', [{ ...gast('Lena'), lastName: 'Weber', meals: true, allergies: 'Nüse von Lena' }] as never)).status).toBe(201);
  await DB().prepare("UPDATE registrations SET status = 'confirmed'").run();
  const key = (await call(C + 'orga/keys', { label: 'Theke' }, admin)).data.key, orga = { token: (await call(C + 'orga/login', { key })).data.token };
  const kueche = async () => (await call(C + 'orga/kueche', undefined, admin)).data.allergies as { text: string; plain: string; ref: { kind: string; id: string; poll?: string } }[];
  const x = (await kueche())[0], neu = (o: object, wer: object = admin) => call(C + 'orga/kueche/allergie', { ...x.ref, text: 'Nüsse', was: x.text, ...o }, wer);
  expect([(await neu({}, {})).status, (await neu({}, orga)).status, (await neu({ text: '  ' })).status, (await neu({ text: 'x'.repeat(301) })).status, (await neu({ id: 'gibt-es-nicht' })).status]).toEqual([401, 403, 400, 400, 404]);
  expect((await neu({ was: 'älterer Stand' })).status).toBe(409); expect((await kueche())[0].text).toBe('Nüse von Lena');
  expect((await neu({})).data.ok).toBe(true); expect(await kueche()).toMatchObject([{ text: 'Nüsse', plain: 'Nüsse' }]);
  expect((await call(C + 'orga/anmeldung/liste', undefined, admin)).data.registrations[0].persons[0].allergies).toBe('Nüsse');
  expect((await neu({ text: 'Milch' })).status).toBe(409); // zweites Fenster mit altem Stand
  const log = JSON.stringify((await DB().prepare('SELECT * FROM audit_log').all()).results); expect(log).toContain('Allergie-Angabe geändert'); expect(log).not.toMatch(/Nüsse|Nüse/);
  // Hinweis aus einer Essensabfrage: eine Zeile, höchstens 120 Zeichen, nur in der eigenen Con
  const tag = (await DB().prepare('SELECT first_day FROM cons LIMIT 1').first() as { first_day: string }).first_day, poll = (await call(C + 'orga/mealpolls', { title: 'Pizza', slots: [{ day: tag, meal: 'abend' }], active: true }, admin)); expect(poll.status).toBeLessThan(300);
  const pid = 'otto', pollId = (await DB().prepare('SELECT id FROM meal_polls').first() as { id: string }).id;
  await DB().prepare("INSERT INTO people (id, con_id, name, name_key, created_ms) SELECT 'otto', con_id, 'Otto', 'otto', 1 FROM meal_polls").run();
  await DB().prepare("INSERT INTO meal_entries (poll_id, person_id, diet, note, updated_ms) VALUES (?, ?, 'normal', 'Olliven', 1)").bind(pollId, pid).run();
  const ref = { kind: 'poll', id: pid, poll: pollId }, note = async () => (await DB().prepare('SELECT note FROM meal_entries').first() as { note: string }).note;
  expect((await call(C + 'orga/kueche/allergie', { ...ref, text: 'x'.repeat(121), was: 'Olliven' }, admin)).status).toBe(400);
  expect((await call(C + 'orga/kueche/allergie', { ...ref, text: 'ohne\nOliven', was: 'Olliven' }, admin)).data.ok).toBe(true); expect(await note()).toBe('ohne Oliven');
});
