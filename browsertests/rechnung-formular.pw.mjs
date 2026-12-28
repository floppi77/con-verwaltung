// Rechnungen: Beispielrechnung, mehrere Rechnungen auf einmal, Getränke als Betrag, Leiste „Nicht gespeichert“, schmale Handys.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const SHOTS = process.env.CV_SHOTS;
const shot = async (p, info, name, locator) => {
  if (!SHOTS) return;
  for (const colorScheme of ['light', 'dark']) { await p.emulateMedia({ colorScheme }); await p.waitForTimeout(150);
    const path = SHOTS + '/re-' + name + '-' + (info.project.name === 'chrome-pc' ? 'pc' : 'handy') + '-' + colorScheme + '.png';
    if (locator) await locator.screenshot({ path }); else await p.screenshot({ path, fullPage: true }); }
  await p.emulateMedia({ colorScheme: 'light' });
};
/** Schmale Handys: nichts steht über. */
const narrow = async p => {
  if ((p.viewportSize()?.width || 999) > 700) return;
  const before = p.viewportSize();
  for (const width of [390, 320]) { await p.setViewportSize({ width, height: before.height }); await p.waitForTimeout(150); await clean(p); }
  await p.setViewportSize(before);
};

async function setup(names, billing) {
  const slug = 'rech-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/';
  await api('cons', { name: 'Rechnungs-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin());
  await api(c + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'RF', privacyOff: true, overnight: true, nightPlaces: 30, dayGuests: true, meals: { offered: true, overnight: 'optional', dayGuests: 'none' }, prices: { dayGuest: 1500, night: 4000, nightMeals: 5500 } }, admin());
  await api(c + 'orga/module', { modules: { rechnung: true } }, admin());
  for (const [i, name] of names.entries()) {
    await api(c + 'anmeldung', { email: name.toLowerCase() + '@example.invalid', inviteOk: false, ...(billing[i] ? { billing: { name: name + ' Muster', address: 'Weg ' + i + '\n12345 Ort' } } : {}), persons: [{ firstName: name, lastName: 'Muster', stay: 'day', days: [TAG(40)] }] });
  }
  for (const r of (await api(c + 'orga/anmeldung/liste', undefined, admin())).registrations) await api(c + 'orga/anmeldung/reg/' + r.id, { status: 'confirmed', notify: false }, admin());
  return { slug, c };
}
const aussteller = c => api(c + 'orga/rechnungen/aussteller', { name: 'Brettspielverein Beispiel e. V.', address: 'Weg 1\n12345 Ort', taxNo: '12/345/678', numberPrefix: 'RF' + c.slice(7, 12) + '-' }, admin());

test('Formular: Beispielrechnung, Getränke als Betrag, Leiste „Nicht gespeichert“', async ({ open }, info) => {
  const { slug, c } = await setup([], []);
  const before = (await api(c + 'orga/rechnungen', undefined, admin())).issuer;
  const p = await open('admin', '/c/' + slug + '/verwaltung#rechnung'), bar = p.locator('#savebar'), card = p.locator('#inv-cfg'), issuer = p.locator('#inv-issuer');
  await expect(card).toBeVisible(); await expect(bar).toBeHidden();
  await card.locator('summary').first().click(); await expect(card.getByLabel('Ausführung')).toBeVisible(); await expect(bar).toBeHidden();
  // Beispielrechnung mit ungespeicherten Eingaben, noch ohne (oder mit fremdem) Aussteller
  await card.getByLabel('Text am Ende').fill('Bis bald!'); await expect(bar).toBeVisible();
  const [res] = await Promise.all([p.waitForResponse(r => r.url().endsWith('/orga/rechnungen/beispiel')), card.getByRole('button', { name: 'Beispielrechnung ansehen' }).click()]);
  expect([res.status(), res.headers()['content-type']]).toEqual([200, 'application/pdf']);
  for (const x of p.context().pages()) if (x !== p) await x.close();
  expect((await api(c + 'orga/rechnungen', undefined, admin())).cfg.outro).toBe('');
  // Verwerfen
  await p.locator('#discard').click(); await expect(bar).toBeHidden(); if (!await card.getByLabel('Text am Ende').isVisible()) await card.locator('summary').first().click(); await expect(card.getByLabel('Text am Ende')).toHaveValue('');
  // Eingabe zurückgenommen: nichts zu speichern
  await card.getByLabel('Zahlungsfrist in Tagen').fill('30'); await expect(bar).toBeVisible(); await card.getByLabel('Zahlungsfrist in Tagen').fill('14'); await expect(bar).toBeHidden();
  // Fehler über die Leiste: am Feld markiert
  await card.getByLabel('Zahlungsfrist in Tagen').fill('999'); await p.locator('#save').click(); await expect(card.locator('.f-err')).toHaveText(['Die Zahlungsfrist liegt zwischen 0 und 365 Tagen.']); await expect(bar).toBeVisible();
  await card.getByLabel('Zahlungsfrist in Tagen').fill('14');
  // Getränke als Betrag
  await card.getByLabel('Umsatzsteuer', { exact: true }).selectOption('rate'); await card.getByLabel('Übernachtungsgäste in %').fill('7'); await card.getByLabel('Preise nach Leistungen aufteilen').check();
  const at = k => card.locator('[data-split="' + k + '"]');
  await at('night.meals.amount').fill('15'); await at('night.meals.rate').fill('7'); await at('night.meals.drinks').fill('2,50'); await card.getByLabel('Getränke angeben in').selectOption('fixed'); await at('night.meals.drinksRate').fill('19');
  await expect(card.locator('.sv-ex', { hasText: 'Übernachtung mit Verpflegung' }).first().locator('.sv-l')).toHaveText([/Übernachtung7 %40,00/, /Speisen7 %12,50/, /Getränke19 %2,50/]);
  await narrow(p); await shot(p, info, 'einstellungen', card);
  await p.locator('#save').click(); await expect(p.locator('.toast')).toContainText('Gespeichert.'); await expect(bar).toBeHidden();
  expect((await api(c + 'orga/rechnungen', undefined, admin())).cfg.split.night.meals).toEqual({ kind: 'fixed', amount: 1500, rate: 7, drinks: 250, drinksKind: 'fixed', drinksRate: 19 });
  await p.reload(); await expect(card).toBeVisible(); if (!await at('night.meals.drinks').isVisible()) await card.locator('summary').first().click();
  await expect(at('night.meals.drinks')).toHaveValue('2,50'); await expect(card.getByLabel('Getränke angeben in')).toHaveValue('fixed'); await expect(bar).toBeHidden();
  // Aussteller: eigener Knopf und Leiste
  if (!await issuer.getByLabel('Vorsilbe der Rechnungsnummer').isVisible()) await issuer.locator('summary').first().click();
  await issuer.getByLabel('Telefon (freiwillig)').fill('0123'); await expect(bar).toBeVisible(); await narrow(p); await shot(p, info, 'aussteller', issuer);
  await p.locator('#discard').click(); await expect(bar).toBeHidden();
  expect((await api(c + 'orga/rechnungen', undefined, admin())).issuer.phone).toBe(before.phone);
});

test('Fehlende Voraussetzungen als Warnung mit Weg dorthin', async ({ open }, info) => {
  const { slug, c } = await setup([], []); await aussteller(c);
  await api(c + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'RF', privacyOff: true, overnight: true, nightPlaces: 30, dayGuests: true, meals: { offered: false }, prices: { dayGuest: 0, night: 4000 } }, admin());
  await api(c + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: 19, dueDays: 14, auto: 'off' }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#rechnung'), card = p.locator('#inv-cfg');
  await card.locator('summary').first().click(); await card.getByLabel('Preise nach Leistungen aufteilen').check();
  const warn = card.locator('.warn', { hasText: 'Für Tagesgäste ist noch kein Preis eingetragen.' }); await expect(warn.locator('a')).toHaveAttribute('href', '#essen');
  await p.locator('#discard').click(); await p.locator('#inv-new').click(); await expect(p.locator('.rf-why')).toContainText('Es gibt noch keine zugesagte Anmeldung mit Betrag.');
  await narrow(p); await shot(p, info, 'warum', p.locator('.rf-why'));
});

test('Mehrere Rechnungen: genau die gewählten, ohne Anschrift nicht wählbar', async ({ open }, info) => {
  const { slug, c } = await setup(['Anna', 'Bea', 'Cleo', 'Dana'], [true, true, true, false]); await aussteller(c);
  const p = await open('admin', '/c/' + slug + '/verwaltung#rechnung'), box = p.locator('#inv-bulk');
  await p.locator('#inv-many').click(); const checks = box.locator('.rf-bulk input');
  await expect(checks).toHaveCount(4); await expect(box.locator('.rf-bulk input:checked')).toHaveCount(3); await expect(box.locator('.rf-bulk input:disabled')).toHaveCount(1);
  await box.getByRole('button', { name: 'Keine' }).click(); await expect(box.locator('#inv-bulk-go')).toBeDisabled(); await box.getByRole('button', { name: 'Alle' }).click(); await expect(box.locator('.rf-sum')).toHaveText(/3 ausgewählt, zusammen 45,00/);
  await box.locator('.rf-bulk li', { hasText: 'Bea' }).locator('input').uncheck(); await expect(box.locator('.rf-sum')).toHaveText(/2 ausgewählt, zusammen 30,00/);
  await narrow(p); await shot(p, info, 'mehrere', box);
  let ask = ''; p.on('dialog', d => { ask = d.message(); d.accept(); });
  await box.locator('#inv-bulk-go').click(); await expect(box.locator('.rf-results li')).toHaveCount(2); expect(ask).toContain('2 Rechnungen über zusammen 30,00');
  const made = (await api(c + 'orga/rechnungen', undefined, admin())).invoices; expect(made.map(x => x.recipient).sort()).toEqual(['Anna Muster', 'Cleo Muster']);
  await narrow(p); await shot(p, info, 'ergebnis', box); await box.getByRole('button', { name: 'Schließen' }).click();
  // noch nicht verschickt: „Per Mail senden“ steht direkt in der Zeile
  await expect(p.locator('.inv').first().locator('.inv-acts').getByRole('button', { name: 'Per Mail senden' })).toBeVisible();
  // einzeln: Kästchen und Hinweis
  await p.locator('#inv-new').click(); await p.getByLabel('Anmeldung mit zugesagtem Platz').selectOption({ index: 1 });
  await expect(p.getByText('Teilnehmende finden die Rechnung sofort unter „Meine Anmeldung“.')).toBeVisible(); await expect(p.locator('#inv-mail')).not.toBeChecked();
  await narrow(p); await shot(p, info, 'liste');
});

test('Beträge: englisch mit Punkt, deutsch mit Komma, auch im Eingabefeld', async ({ open }) => {
  const { slug, c } = await setup([], []), split = { night: { meals: { kind: 'fixed', amount: 1550, rate: 7, drinks: 250, drinksKind: 'fixed', drinksRate: 19 } } };
  const old = (await api(c + 'orga/rechnungen', undefined, admin())).cfg; await api(c + 'orga/rechnungen/einstellungen', { ...old, taxMode: 'rate', taxRate: 7, split }, admin());
  for (const [lang, a, d, typed, shown, wrong] of [['en', '15.50', '2.50', '3.75', '€3.75', /\d,\d\d(?!\d)/], ['de', '15,50', '2,50', '3,75', /3,75\s€/, /\d\.\d\d(?!\d)/]]) {
    const p = await open('admin', '/c/' + slug + '/verwaltung#rechnung', { lang }), at = k => p.locator('[data-split="' + k + '"]'), drinks = at('night.meals.drinks'); await p.locator('details').first().waitFor();
    if (!await drinks.isVisible()) await p.locator('details', { has: drinks }).first().locator('summary').first().click();
    await expect(at('night.meals.amount')).toHaveValue(a); await expect(drinks).toHaveValue(d);
    await drinks.fill(typed); const card = p.locator('.card', { has: drinks }).first(); await expect(card).toContainText(shown);
    expect((await card.innerText()).match(wrong)?.[0] || '', lang).toBe('');
  }
});

test('Rechnungsliste: Namen und Knöpfe passen auch in mittlere Fensterbreiten', async ({ open }) => {
  const p = await open('admin', '/c/demo/verwaltung#rechnung'); await p.locator('.inv').first().waitFor();
  for (const width of [721, 780, 900, 1000, 1181, 1300]) {
    await p.setViewportSize({ width, height: 800 }); await p.waitForTimeout(120);
    const bad = await p.evaluate(() => [...document.querySelectorAll('.inv')].flatMap(row => { const edge = row.closest('.card').getBoundingClientRect().right, name = row.querySelector('.inv-who > span').getBoundingClientRect();
      return [...(name.height > 60 ? ['Name zerfällt'] : []), ...[...row.querySelectorAll('button')].filter(b => b.offsetParent && b.getBoundingClientRect().right > edge).map(b => 'ragt hinaus: ' + b.textContent)]; }));
    expect(bad, String(width)).toEqual([]);
  }
});

test('Formular bleibt flach: höchstens fünf Raster ineinander (sonst hakt in Safari jede Eingabe)', async ({ open }) => {
  const { slug, c } = await setup([], []), cfg = (await api(c + 'orga/rechnungen', undefined, admin())).cfg;
  await api(c + 'orga/rechnungen/einstellungen', { ...cfg, taxMode: 'rate', taxRate: 7, split: { night: { meals: { kind: 'fixed', amount: 1500, rate: 7 } } } }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#rechnung'); await p.locator('[data-split]').first().waitFor({ state: 'attached' });
  expect(await p.evaluate(() => Math.max(...[...document.querySelectorAll('[data-split]')].map(x => { let n = 0; for (let e = x.parentElement; e; e = e.parentElement) n += getComputedStyle(e).display.includes('grid'); return n; })))).toBeLessThanOrEqual(5);
});
