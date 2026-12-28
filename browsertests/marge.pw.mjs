// Nur die Marge versteuern (Rechnungen › Einstellungen): Einkaufskosten, Beispiele, Fehler am Feld, Abrechnung und eingekaufte Ausgaben.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

test('Margenbesteuerung: einstellen, abrechnen, Ausgabe als Einkauf erfassen', async ({ open }) => {
  const slug = 'marg-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/';
  await api('cons', { name: 'Margen-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin());
  await api(c + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'MG', privacyOff: true, overnight: true, nightPlaces: 30, dayGuests: true, meals: { offered: true, overnight: 'optional', dayGuests: 'none' }, prices: { dayGuest: 1500, night: 4000, nightMeals: 5500 } }, admin());
  await api(c + 'orga/module', { modules: { rechnung: true, ausgaben: true } }, admin());
  const f = await api(c + 'anmeldung'), days = f.nights.slice(0, 2).map(n => n.day ?? n);
  await api(c + 'anmeldung', { email: 'marge@example.invalid', inviteOk: false, persons: [{ firstName: 'Mia', lastName: 'Muster', stay: 'night', days, gender: 'w', meals: true }] });
  const id = (await api(c + 'orga/anmeldung/liste', undefined, admin())).registrations[0].id; await api(c + 'orga/anmeldung/reg/' + id, { status: 'confirmed', notify: false }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#rechnung'), card = p.locator('details.fold', { has: p.getByLabel('Ausführung') }), at = k => card.locator('[data-split="' + k + '"]'), cfg = async () => (await api(c + 'orga/rechnungen', undefined, admin())).cfg;
  await p.locator('summary', { hasText: 'Einstellungen für diese Con' }).click(); await p.waitForTimeout(150); await card.getByLabel('Umsatzsteuer', { exact: true }).selectOption('margin');
  await expect(at('m.rate')).toHaveValue('19'); await at('m.stay').fill('abc'); const save = card.getByRole('button', { name: 'Einstellungen speichern' });
  await save.click(); await expect(at('m.stay')).toBeFocused(); await expect(card.locator('.f-err')).toHaveText(['Bitte einen Betrag wie 12,50 eintragen.']); expect((await cfg()).taxMode).toBe('none');
  await at('m.stay').fill('30'); await at('m.meals').fill('10'); const ex = card.locator('.sv-ex', { hasText: 'Übernachtung mit Verpflegung' }).first();
  await expect(ex.locator('.sv-l')).toHaveText([/Einkauf40,00/, /Marge15,00/, /Darin 19 % Umsatzsteuer2,39/]);
  await at('m.stay').fill('60'); await expect(ex).toContainText('Der Einkauf kostet mehr als dieser Preis'); await at('m.stay').fill('30');
  await card.getByLabel('Eigene Leistungen getrennt versteuern').check(); await at('night.program.amount').fill('5'); await at('night.program.rate').fill('19'); await expect(ex.locator('.sv-l').first()).toHaveText(/Eigene Leistungen \(normal versteuert\)5,00/); await expect(ex).toContainText('1,60'); await clean(p);
  await save.click(); await expect(p.locator('.toast')).toContainText('Gespeichert.'); expect(await cfg()).toMatchObject({ taxMode: 'margin', margin: { rate: 19, stay: 3000, meals: 1000, own: { program: { kind: 'fixed', amount: 500, rate: 19 } } } });
  // eingekaufte Ausgabe
  await p.goto('/c/' + slug + '/verwaltung#ausgaben'); await p.locator('#aus-neu').click(); await p.locator('[name=amount]').fill('90'); await p.locator('[name=payee]').fill('Muster-Herberge'); await p.locator('[name=number]').fill('H-1');
  await p.locator('[name=bought]').check(); await expect(p.locator('[name=amount]')).toHaveValue('90'); await p.locator('[name=travel]').fill('91'); await p.getByRole('button', { name: 'Ausgabe speichern' }).click(); await expect(p.locator('[name=travel]')).toBeFocused();
  await p.locator('[name=travel]').fill(''); await clean(p); await p.getByRole('button', { name: 'Ausgabe speichern' }).click(); await expect(p.locator('.toast')).toContainText('Gespeichert.');
  // Abrechnung: Preis 110 − 10 eigene Leistung = 100; geplant 80, tatsächlich 90
  await p.goto('/c/' + slug + '/verwaltung#rechnung'); await p.reload(); const box = p.locator('details.fold', { has: p.locator('#mg-csv') }); await box.locator('summary').first().click();
  const row = n => box.locator('.mg tbody tr').nth(n); await expect(row(1)).toHaveText(/80,00.*90,00/); await expect(row(2)).toHaveText(/20,00.*10,00/); await expect(row(4)).toHaveText(/3,19.*1,60/); await clean(p);
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('#mg-csv').click()]); expect(file.suggestedFilename()).toBe('Margen-Abrechnung.csv');
});
