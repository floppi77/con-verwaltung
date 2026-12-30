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
  await issuer.getByLabel('Telefon (optional)').fill('0123'); await expect(bar).toBeVisible(); await narrow(p); await shot(p, info, 'aussteller', issuer);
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
  await expect(checks).toHaveCount(3); await expect(box.locator('.rf-bulk input:checked')).toHaveCount(3); await expect(box.locator('#inv-bulk-none summary')).toHaveText('Zurzeit nicht möglich (1)');
  await box.locator('#inv-bulk-none summary').click(); await expect(box.locator('.rf-none li')).toHaveText(/Dana/);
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

test('Freigabe: Zusage bereitet vor, Auffälliges ist nicht angehakt, nach der Vorschau „angesehen“, danach entstehen die Rechnungen', async ({ open }, info) => {
  const { slug, c } = await setup(['Anna', 'Bea'], [true, true]); await aussteller(c);
  await api(c + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: 19, dueDays: 14, auto: 'confirm' }, admin());
  const bea = (await api(c + 'orga/anmeldung/liste', undefined, admin())).registrations.find(r => r.email.startsWith('bea')); await api(c + 'orga/anmeldung/reg/' + bea.id, { amountOverride: 1200 }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#rechnung'), wait = p.locator('#inv-wait'), box = p.locator('#inv-bulk');
  await expect(wait).toContainText('2 Rechnungen warten auf deine Freigabe'); await narrow(p); await shot(p, info, 'warten', wait);
  await p.locator('#inv-review').click(); const row = n => box.locator('.rf-bulk li', { hasText: n });
  await expect(row('Bea').locator('input')).not.toBeChecked(); await expect(row('Bea')).toContainText('Betrag von Hand festgelegt'); await expect(row('Bea')).toContainText('12,00'); await expect(row('Bea')).toContainText('19 %');
  await expect(row('Anna').locator('input')).toBeChecked(); await expect(box.locator('.rf-sum')).toHaveText(/1 ausgewählt, zusammen 15,00/);
  await narrow(p); await shot(p, info, 'freigabe', box);
  // angehakt, aber nicht angesehen: Die Rückfrage sagt es
  await row('Bea').locator('input').check(); let ask = '', yes = false; p.on('dialog', d => { ask = d.message(); if (yes) d.accept(); else d.dismiss(); });
  await box.locator('#inv-bulk-go').click(); await expect.poll(() => ask).toContain('Eine auffällige Rechnung davon hast du noch nicht angesehen.'); await expect(row('Bea').getByText('angesehen')).toBeHidden();
  const pop = p.waitForEvent('popup').catch(() => null); await row('Bea').getByRole('button', { name: /Vorschau/ }).click(); await (await pop)?.close().catch(() => {}); await expect(row('Bea').getByText('angesehen')).toBeVisible();
  ask = ''; yes = true; await box.locator('#inv-bulk-go').click(); await expect.poll(() => ask).toContain('27,00'); expect(ask).not.toContain('auffällig');
  await expect(box.locator('.rf-results li')).toHaveCount(2); await expect(wait).toBeHidden(); expect((await api(c + 'orga/rechnungen', undefined, admin())).invoices.map(i => i.total).sort()).toEqual([1200, 1500]);
});

test('Automatik ohne Freigabe: erst nach angesehener Beispielrechnung, jede Änderung hebt die Bestätigung auf', async ({ open }, info) => {
  const { slug, c } = await setup([], []); await aussteller(c);
  const p = await open('admin', '/c/' + slug + '/verwaltung#rechnung'), card = p.locator('#inv-cfg'), ok = p.locator('#inv-checked'); await card.locator('summary').first().click();
  await card.getByLabel('Rechnungen automatisch anlegen').selectOption('confirm'); await expect(card.getByRole('radio', { name: /Vorbereiten, ich gebe frei/ })).toBeChecked(); await expect(ok).toHaveCount(0);
  await card.getByRole('radio', { name: /Ohne Freigabe/ }).check(); await expect(ok).toBeDisabled(); await narrow(p); await shot(p, info, 'ohne-freigabe', card.locator('.rf-sec', { has: p.locator('.rf-hows') }));
  await p.locator('#save').click(); await expect(card.getByText('Bitte sieh dir zuerst die Beispielrechnung an und bestätige, dass sie stimmt.').first()).toBeVisible();
  const look = async () => { const pop = p.waitForEvent('popup').catch(() => null); await p.locator('#inv-sample-auto').click(); await (await pop)?.close().catch(() => {}); };
  await look(); await expect(ok).toBeEnabled(); await ok.check();
  await card.getByLabel('Zahlungsfrist in Tagen').fill('21'); await expect(ok).toBeDisabled(); await expect(ok).not.toBeChecked();
  await look(); await ok.check(); await p.locator('#save').click(); await expect(p.locator('#savebar')).toBeHidden();
  const st = async () => (await api(c + 'orga/rechnungen', undefined, admin())).autoState; expect(await st()).toBe('send');
  await api(c + 'orga/anmeldung/einstellungen', { prices: { dayGuest: 1700, night: 4000, nightMeals: 5500 } }, admin()); expect(await st()).toBe('stale');
  await p.reload(); await expect(p.locator('#inv-wait')).toContainText('haben sich geändert'); await narrow(p); await shot(p, info, 'veraltet', p.locator('#inv-wait'));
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

test('Preise nach Leistungen: gleiche Farbe je Leistung in Eingabe und Beispiel, Rest folgt dem Steuersatz', async ({ open }, info) => {
  const { slug, c } = await setup([], []), cfg = (await api(c + 'orga/rechnungen', undefined, admin())).cfg;
  await api(c + 'orga/rechnungen/einstellungen', { ...cfg, taxMode: 'rate', taxRate: 19, nightRate: 7, split: { night: { meals: { kind: 'fixed', amount: 1500, rate: 7, drinks: 3000, drinksRate: 19 }, program: { kind: 'fixed', amount: 500, rate: 19 } } } }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#rechnung'), card = p.locator('#inv-cfg'); await card.locator('summary').first().click();
  await expect(card.locator('.rf-sec > h4')).toHaveText(['Aussehen und Sprache', 'Steuer', 'Zahlungsfrist und Texte', 'Automatik']);
  const night = card.locator('.sp-grp').first(), row = l => night.locator('.sp-rows [data-leg="' + l + '"]').first(); await expect(card.locator('.sp-grp > h5')).toHaveText(['Übernachtungsgäste, je Nacht', 'Tagesgäste, je Tag']);
  await expect(night.locator('.sp-rest > b')).toHaveText('7 %'); await card.getByLabel('Übernachtungsgäste in %').fill(''); await expect(night.locator('.sp-rest > b')).toHaveText('19 %'); await card.getByLabel('Übernachtungsgäste in %').fill('7');
  const dot = (loc, sel) => loc.evaluate((e, s) => getComputedStyle(s ? e.querySelector(s) : e, '::before').backgroundColor, sel), seen = new Set();
  const ex = night.locator('.sv-ex', { hasText: 'Übernachtung mit Verpflegung' });
  for (const l of ['main', 'food', 'drinks', 'program']) { const a = await dot(row(l), '.sp-name'); expect(await dot(ex.locator('.sv-l[data-leg="' + l + '"]'), 'span')).toBe(a); expect(await ex.locator('.sv-bar [data-leg="' + l + '"]').evaluate(e => getComputedStyle(e).backgroundColor)).toBe(a); seen.add(a); }
  expect(seen.size).toBe(4);
  await expect(night.getByRole('group', { name: 'Verpflegung', exact: true }).getByLabel('Anteil am Preis')).toHaveValue('15,00'); await expect(night.getByLabel('Steuersatz Getränke in %')).toHaveValue('19');
  await night.locator('summary', { hasText: 'Weitere Leistung' }).click(); await night.locator('[data-split="night.other.name"]').fill('Shuttle'); await night.locator('[data-split="night.other.amount"]').fill('3'); await p.locator('#save').click();
  await expect(night.locator('[data-split="night.other.rate"]')).toBeFocused(); await expect(night.locator('.f-err')).toHaveText(['Bitte einen Steuersatz eintragen, z. B. 7.']);
  const top = k => night.locator('[data-split="night.other.' + k + '"]').evaluate(e => Math.round(e.getBoundingClientRect().top)); expect(Math.abs(await top('rate') - await top('amount'))).toBeLessThanOrEqual(1); // die Meldung verschiebt das Feld nicht
  await clean(p); await narrow(p); await shot(p, info, 'gliederung', night);
});

test('Rechnungsadresse nachtragen: fehlt sie, zeigt es die Anmeldung; danach lässt sich die Rechnung erstellen', async ({ open }, info) => {
  const { slug, c } = await setup(['Ada'], [false]);
  const p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen'), reg = p.locator('.reg-row').first(); await reg.locator('summary').first().click();
  const line = reg.locator('.bill-line'); await expect(line).toContainText('noch keine'); await line.getByRole('button', { name: 'Eintragen' }).click();
  const dlg = p.locator('dialog[open]'); await expect(dlg.getByLabel('Name', { exact: true })).toHaveValue('Ada Muster'); await expect(dlg.locator('.f-err')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Speichern' }).click(); await expect(dlg.locator('.f-err')).toHaveText(['Bitte die Anschrift eintragen.']); await clean(p); await shot(p, info, 'adresse');
  await dlg.getByLabel('Anschrift').fill('Musterweg 1\n12345 Musterstadt'); await dlg.getByRole('button', { name: 'Speichern' }).click(); await expect(dlg).toHaveCount(0);
  await expect(line).toContainText('Ada Muster, Musterweg 1, 12345 Musterstadt'); await clean(p); await narrow(p);
  expect((await api(c + 'orga/rechnungen', undefined, admin())).candidates[0].billing.address).toBe('Musterweg 1\n12345 Musterstadt');
  await line.getByRole('button', { name: 'Ändern' }).click(); await dlg.getByRole('button', { name: 'Entfernen' }).click(); await expect(line).toContainText('noch keine');
});

test('Weitere Leistungen: unter jeder aufgeklappten steht gleich die nächste, speichern, entfernen, Rechnung', async ({ open }, info) => {
  const { slug, c } = await setup([], []), cfg = (await api(c + 'orga/rechnungen', undefined, admin())).cfg, split = async () => (await api(c + 'orga/rechnungen', undefined, admin())).cfg.split;
  await api(c + 'orga/rechnungen/einstellungen', { ...cfg, taxMode: 'rate', taxRate: 19, nightRate: 7, split: { night: { program: { kind: 'fixed', amount: 500, rate: 19 } } } }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#rechnung'), card = p.locator('#inv-cfg'); await card.locator('summary').first().click();
  const night = card.locator('.sp-grp').first(), legs = night.locator('.sp-leg'), sum = i => legs.nth(i).locator('summary'), at = k => night.locator('[data-split="night.' + k + '"]'), save = p.locator('#save');
  await expect(legs).toHaveCount(1); await sum(0).click(); await expect(legs).toHaveCount(2); await expect(p.locator('#savebar')).toBeHidden(); // nur aufgeklappt: nichts zu speichern
  await sum(0).click(); await expect(legs).toHaveCount(1); await sum(0).click(); await expect(legs).toHaveCount(2); // leer wieder zugeklappt: nur eine anbieten
  await at('other.name').fill('Shuttle'); await at('other.amount').fill('3'); await at('other.rate').fill('19'); await expect(sum(0)).toHaveText('Weitere Leistung: Shuttle'); await expect(at('other.rate')).toBeFocused();
  await sum(1).click(); await expect(legs).toHaveCount(3); await at('other2.name').fill('Kurtaxe'); await at('other2.amount').fill('2,50'); await save.click();
  await expect(at('other2.rate')).toBeFocused(); await expect(night.locator('.f-err')).toHaveText(['Bitte einen Steuersatz eintragen, z. B. 7.']); await expect(p.locator('#save-state')).toContainText('Bitte einen Steuersatz'); await at('other2.rate').fill('0'); await expect(p.locator('#save-state')).toHaveText('Nicht gespeichert'); // die Meldung geht mit der nächsten Eingabe weg
  const ex = night.locator('.sv-ex').first(); await expect(ex.locator('.sv-l')).toHaveText([/Übernachtung7 %29,50/, /Programm19 %5,00/, /Shuttle19 %3,00/, /Kurtaxe0 %2,50/]);
  await expect(night.locator('.sp-rest')).toContainText('29,50'); // derselbe Betrag wie im Beispiel
  const colour = (l, sel) => l.evaluate((e, q) => getComputedStyle(e.querySelector(q), '::before').backgroundColor, sel), a = await colour(legs.nth(0), 'summary'), b = await colour(legs.nth(1), 'summary'); expect(a).not.toBe(b);
  expect(await colour(ex.locator('.sv-l').nth(2), 'span')).toBe(a); expect(await colour(ex.locator('.sv-l').nth(3), 'span')).toBe(b);
  await clean(p); await narrow(p); await shot(p, info, 'weitere', night);
  await save.click(); await expect(p.locator('.toast')).toContainText('Gespeichert.');
  expect((await split()).night).toEqual({ program: { kind: 'fixed', amount: 500, rate: 19 }, other: { kind: 'fixed', amount: 300, rate: 19, name: 'Shuttle' }, more: [{ kind: 'fixed', amount: 250, rate: 0, name: 'Kurtaxe' }] });
  await p.reload(); await expect(card).toBeVisible(); if (!await at('other2.name').isVisible()) await card.locator('summary').first().click(); await expect(at('other2.name')).toHaveValue('Kurtaxe'); await expect(legs).toHaveCount(3); await expect(p.locator('#savebar')).toBeHidden();
  // die erste entfernen: die zweite rückt nach
  await legs.nth(0).getByRole('button', { name: 'Entfernen' }).click(); await expect(legs).toHaveCount(2); await expect(at('other.name')).toHaveValue('Kurtaxe'); await save.click(); await expect(p.locator('.toast')).toContainText('Gespeichert.');
  expect((await split()).night.other.name).toBe('Kurtaxe'); expect((await split()).night.more).toBeUndefined();
  // höchstens fünf
  for (let i = 1; i < 5; i++) { await sum(i).click(); await at('other' + (i + 1) + '.name').fill('L' + i); } await expect(legs).toHaveCount(5);
  await save.click(); await expect(night.locator('.f-err').first()).toHaveText('Bitte einen Anteil eintragen oder die Leistung entfernen.');
});

test('Grund für 0 %: Feld nur, wenn eine Leistung 0 % hat; Übersicht kennzeichnet Rechnungen, die nicht mehr zur Anmeldung passen', async ({ open }, info) => {
  const { slug, c } = await setup(['Ada', 'Bea', 'Cem'], [true, true, true]); await aussteller(c);
  const regs = (await api(c + 'orga/anmeldung/liste', undefined, admin())).registrations, by = n => regs.find(r => r.email.startsWith(n));
  for (const n of ['ada', 'bea', 'cem']) await api(c + 'orga/rechnungen/erstellen', { registrationId: by(n).id, recipient: { name: n, address: 'Weg 1\n12345 Ort' } }, admin());
  await api(c + 'orga/anmeldung/reg/' + by('ada').id, { amountOverride: 990 }, admin()); await api(c + 'orga/anmeldung/reg/' + by('bea').id, { status: 'cancelled', notify: false }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#rechnung'), card = p.locator('#inv-cfg'), list = p.locator('.invs');
  await expect(p.locator('#inv-off')).toContainText('2 Rechnungen passen nicht mehr zur Anmeldung.'); await expect(list.locator('.inv-diff')).toHaveCount(2);
  await expect(list.locator('.inv', { hasText: 'ada' }).locator('.inv-diff')).toHaveText(/Die Anmeldung kostet jetzt 9,90\s€\./); await expect(list.locator('.inv', { hasText: 'bea' }).locator('.inv-diff')).toHaveText('Die Anmeldung ist storniert.');
  await clean(p); await narrow(p); await shot(p, info, 'passt-nicht', p.locator('.card', { has: list }));
  await card.locator('summary').first().click(); await expect(card.getByLabel('Ausführung')).toBeVisible(); await p.waitForTimeout(100); const zero = card.getByLabel('Grund für 0 %'); await expect(zero).toBeHidden();
  await card.getByLabel('Umsatzsteuer', { exact: true }).selectOption('rate'); await expect(zero).toBeHidden();
  await card.getByLabel('Tagesgäste in %').fill('0'); await expect(zero).toBeVisible(); await card.getByLabel('Tagesgäste in %').fill('7'); await expect(zero).toBeHidden(); await card.getByLabel('Tagesgäste in %').fill('0');
  await p.locator('#save').click(); await expect(p.locator('.toast').last()).toContainText('Gespeichert.'); await expect(p.locator('main .warn', { hasText: 'mit 0 % auf der Rechnung' })).toBeVisible();
  await zero.fill('Kurtaxe: durchlaufender Posten'); await clean(p); await narrow(p); await shot(p, info, 'null-prozent', card); await p.locator('#save').click();
  await expect(p.locator('main .warn', { hasText: 'mit 0 %' })).toHaveCount(0); expect((await api(c + 'orga/rechnungen', undefined, admin())).cfg.zeroNote).toBe('Kurtaxe: durchlaufender Posten');
});

test('Aussteller: falscher Platzhalter in der Vorsilbe steht direkt am Feld', async ({ open }, info) => {
  const { slug } = await setup([], []), p = await open('admin', '/c/' + slug + '/verwaltung#rechnung'), issuer = p.locator('#inv-issuer'), at = k => issuer.locator('[data-split="iss.' + k + '"]');
  const sent = []; p.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/orga/rechnungen/aussteller')) sent.push(r.url()); });
  await expect(issuer).toBeVisible(); if (!await at('name').isVisible()) await issuer.locator('summary').first().click();
  await at('name').fill('Brettspielverein Beispiel e. V.'); await at('address').fill('Weg 1\n12345 Ort'); await at('numberPrefix').fill('FB-{NNNN}-');
  await issuer.getByRole('button', { name: 'Aussteller speichern' }).click();
  await expect(at('numberPrefix')).toHaveAttribute('aria-invalid', 'true'); await expect(at('numberPrefix')).toBeFocused();
  await expect(issuer.locator('.f-err')).toHaveText(['In geschweiften Klammern geht nur {JJJJ} für das Jahr, zum Beispiel RE-{JJJJ}-.']);
  expect(sent).toEqual([]); await clean(p); await narrow(p); await shot(p, info, 'vorsilbe', issuer); // Der Aussteller gilt für alle Tests: hier nichts speichern
});
