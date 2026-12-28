// Ausgaben: Belegnummer mit Hinweis, Kürzel für Bons ohne Nummer, doppelte Nummer steht am Feld
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DE = iso => new Date(iso + 'T12:00:00').toLocaleDateString('de-DE');

test('Belegnummer: Kürzel ohne Bon-Nummer und Meldung bei doppelter Nummer', async ({ open }) => {
  const slug = 'bnr-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/';
  await api('cons', { name: 'Bon-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin()); await api(c + 'orga/module', { modules: { ausgaben: true } }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#ausgaben', { allow: [409] }), at = n => p.locator('[name=' + n + ']'), own = p.getByRole('button', { name: 'Keine Nummer auf dem Bon' }), save = p.getByRole('button', { name: 'Ausgabe speichern' });
  const list = async () => (await api(c + 'orga/ausgaben', undefined, admin())).expenses.map(e => e.number).sort();
  const start = async sum => { await p.locator('#aus-neu').click(); await at('amount').fill(sum); await at('payee').fill('Muster-Markt'); };
  await start('12,50'); await expect(p.getByLabel('Belegnummer')).toHaveAttribute('aria-describedby', 'aus-nr-h'); await expect(p.locator('#aus-nr-h')).toContainText('Bon-Nr.');
  await at('date').fill(TAG(-1)); await own.click(); await expect(at('number')).toHaveValue('Bon ' + DE(TAG(-1)) + ' Nr. 1'); await expect(at('number')).toBeFocused(); await expect(at('amount')).toHaveValue('12,50');
  await at('date').fill(TAG(-2)); await at('date').blur(); await expect(at('number')).toHaveValue('Bon ' + DE(TAG(-2)) + ' Nr. 1'); // Kürzel folgt dem Belegdatum
  await clean(p); if (process.env.BILD) await p.locator('form', { has: at('payee') }).screenshot({ path: process.env.BILD + '-' + test.info().project.name + '-1.png' });
  await save.click(); await expect.poll(list).toEqual(['Bon ' + DE(TAG(-2)) + ' Nr. 1']);
  await start('8'); await at('date').fill(TAG(-2)); await own.click(); await expect(at('number')).toHaveValue('Bon ' + DE(TAG(-2)) + ' Nr. 2');
  await at('number').fill('Bon ' + DE(TAG(-2)) + ' nr. 1'); await save.click(); // doppelt, auch bei anderer Schreibweise
  await expect(p.locator('#aus-nr-err')).toContainText('gibt es bei diesem Empfänger schon'); await expect(at('number')).toBeFocused(); await expect(at('number')).toHaveAttribute('aria-invalid', 'true'); await clean(p);
  if (process.env.BILD) await p.locator('form', { has: at('payee') }).screenshot({ path: process.env.BILD + '-' + test.info().project.name + '-2.png' });
  await at('number').fill('4711'); await expect(p.locator('#aus-nr-err')).toHaveCount(0); await at('date').fill(TAG(-3)); await at('date').blur(); await expect(at('number')).toHaveValue('4711'); // eigene Nummer bleibt
  await save.click(); await expect.poll(list).toEqual(['4711', 'Bon ' + DE(TAG(-2)) + ' Nr. 1']);
});
