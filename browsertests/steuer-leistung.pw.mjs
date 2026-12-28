// Preise nach Leistungen aufteilen (Rechnungen › Einstellungen): eintragen, Beispiele, Fehler am Feld, speichern, wieder ausschalten.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

test('Zimmer, Speisen und Getränke mit eigenem Steuersatz', async ({ open }) => {
  const slug = 'steu-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/';
  await api('cons', { name: 'Steuer-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin());
  await api(c + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'ST', privacyOff: true, overnight: true, nightPlaces: 30, dayGuests: true, meals: { offered: true, overnight: 'optional', dayGuests: 'none' }, prices: { dayGuest: 1500, night: 4000, nightMeals: 5500 } }, admin());
  await api(c + 'orga/module', { modules: { rechnung: true } }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#rechnung'), card = p.locator('details.fold', { has: p.getByLabel('Ausführung') }), at = k => card.locator('[data-split="' + k + '"]'), split = async () => (await api(c + 'orga/rechnungen', undefined, admin())).cfg.split;
  await p.locator('summary', { hasText: 'Einstellungen für diese Con' }).click(); await p.waitForTimeout(150); await card.getByLabel('Umsatzsteuer', { exact: true }).selectOption('rate'); await expect(at('night.meals.amount')).toHaveCount(0);
  await card.getByLabel('Übernachtungsgäste in %').fill('7'); await card.getByLabel('Preise nach Leistungen aufteilen').check(); await expect(at('day.meals.amount')).toHaveCount(0); // Tagesgäste ohne Verpflegung
  await at('night.meals.amount').fill('15'); await at('night.meals.drinks').fill('30'); await at('night.meals.drinksRate').fill('19');
  const save = card.getByRole('button', { name: 'Einstellungen speichern' }); await save.click(); await expect(at('night.meals.rate')).toBeFocused(); await expect(card.locator('.f-err')).toHaveText(['Bitte einen Steuersatz eintragen, z. B. 7.']); expect(await split()).toBeUndefined();
  await at('night.meals.rate').fill('7'); await expect(card.locator('.f-err')).toHaveCount(0);
  const ex = card.locator('.sv-ex', { hasText: 'Übernachtung mit Verpflegung' }).first(); await expect(ex.locator('.sv-l')).toHaveText([/Übernachtung7 %40,00/, /Speisen7 %10,50/, /Getränke19 %4,50/]); await expect(card.locator('.sv-ex').first().locator('.sv-l')).toHaveText([/Übernachtung7 %40,00/]);
  await at('night.meals.amount').fill('60'); await expect(ex).toContainText('höher als dieser Preis'); await at('night.meals.amount').fill('15'); await clean(p);
  await save.click(); await expect(p.locator('.toast')).toContainText('Gespeichert.'); expect(await split()).toEqual({ night: { meals: { kind: 'fixed', amount: 1500, rate: 7, drinks: 3000, drinksRate: 19 } } });
  await p.reload(); if (!await at('night.meals.amount').isVisible()) await p.locator('summary', { hasText: 'Einstellungen für diese Con' }).click(); await expect(at('night.meals.drinks')).toHaveValue('30');
  await card.getByLabel('Preise nach Leistungen aufteilen').uncheck(); await expect(at('night.meals.amount')).toHaveCount(0); await save.click(); await expect.poll(split).toBeUndefined();
});
