// Con auf andere Tage legen: Rückfrage beim Speichern, Tische ziehen mit oder werden gelöscht; Raum samt Partien löschen
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
/** Con in 40 Tagen (3 Tage) mit zwei Tischen am ersten und letzten Tag. */
const neu = async () => {
  const slug = 'umzug-' + Math.random().toString(36).slice(2, 9), C = 'c/' + slug + '/'; await api('cons', { name: 'Umzugs-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '10:00', endTime: '23:00', status: 'active' }, admin());
  await api(C + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Keller' }] }, admin());
  const { token } = await api(C + 'identify', { firstName: 'Uwe', lastName: 'Umzug', pin: '6283' }, admin());
  for (const [day, game] of [[40, 'Azul'], [42, 'Brass']]) await api(C + 'tables', { day: TAG(day), clock: '14:00', durationMin: 120, game, room: 'Saal', maxPlayers: 4, hostPlays: true }, admin(), token);
  return { slug, tables: async () => (await api(C + 'board', undefined, admin())).tables.map(t => [t.game, t.day, t.clock]).sort() };
};
const dates = async (p, a, z) => { await p.locator('[data-rule=firstDay]').fill(TAG(a)); await p.locator('[data-rule=lastDay]').fill(TAG(z)); await p.locator('#savebar .btn-primary').click(); };

test('Zeitraum verschieben: Abbrechen speichert nichts, Mitverschieben nimmt die Tische mit', async ({ open }) => {
  const { slug, tables } = await neu(), p = await open('admin', '/c/' + slug + '/verwaltung#con', { allow: [409] }), d = p.locator('dialog'); await p.locator('[data-rule=firstDay]').waitFor();
  await dates(p, 54, 56); await expect(d).toContainText('2 Tische lägen außerhalb des neuen Zeitraums.'); await clean(p);
  await expect(d.getByRole('radio', { name: /Mitverschieben/ })).toBeChecked(); await expect(d).toContainText('14 Tage später');
  await d.getByRole('button', { name: 'Abbrechen' }).click(); await expect(p.locator('#savebar')).toContainText('Nicht gespeichert.'); expect((await tables())[0][1]).toBe(TAG(40));
  await p.locator('#savebar .btn-primary').click(); await d.getByRole('button', { name: 'Speichern' }).click(); await expect(d).toHaveCount(0);
  await expect.poll(tables).toEqual([['Azul', TAG(54), '14:00'], ['Brass', TAG(56), '14:00']]);
});

test('Zeitraum verkürzen: nichts vorausgewählt, Löschen steht am Knopf', async ({ open }) => {
  const { slug, tables } = await neu(), p = await open('admin', '/c/' + slug + '/verwaltung#con', { allow: [409] }), d = p.locator('dialog'); await p.locator('[data-rule=firstDay]').waitFor();
  await dates(p, 40, 41); await expect(d).toContainText('1 Tisch läge außerhalb'); await expect(d.getByText('Mitverschieben', { exact: true })).toHaveCount(0);
  await expect(d.locator('input:checked')).toHaveCount(0); await d.getByRole('button', { name: 'Speichern' }).click(); await expect(d.getByRole('alert')).toContainText('Bitte wähle'); expect(await tables()).toHaveLength(2);
  await d.getByText('Nur 1 Tisch außerhalb').click(); await d.getByRole('button', { name: 'Löschen und speichern' }).click(); await expect(d).toHaveCount(0);
  await expect.poll(tables).toEqual([['Azul', TAG(40), '14:00']]);
});

test('Alle Tische löschen direkt aus der Rückfrage; Raum samt Partien löschen', async ({ open }) => {
  const a = await neu(), p = await open('admin', '/c/' + a.slug + '/verwaltung#con', { allow: [409] }), d = p.locator('dialog'); await p.locator('[data-rule=firstDay]').waitFor();
  await dates(p, 54, 56); await d.getByText('Alle Tische löschen').click(); await d.getByRole('button', { name: 'Löschen und speichern' }).click(); await expect.poll(a.tables).toEqual([]);
  const b = await neu(), q = await open('admin', '/c/' + b.slug + '/verwaltung#raeume', { allow: [409] }), asked = []; q.on('dialog', x => { asked.push(x.message()); x.accept(); });
  const row = q.locator('.type', { hasText: 'Saal' }).first(); await row.waitFor({ state: 'attached' }); await q.locator('details.fold').evaluateAll(l => l.forEach(x => { x.open = true; }));
  await row.getByRole('button', { name: /Saal/ }).first().click(); await row.getByLabel(/umziehen nach/).last().selectOption({ label: 'Nicht umziehen: 2 Partien löschen' });
  await row.getByRole('button', { name: 'Raum löschen' }).click(); await expect.poll(b.tables).toEqual([]); expect(asked[0]).toContain('2 Partien werden mit allen Eintragungen gelöscht'); await clean(q);
});
