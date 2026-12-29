// Neue Steuer bei schon gebuchten Zahlungen: Rückfrage, Hinweis, Rückweg. Dazu: Pflichtnummer beim Aussteller, Nachfrage bei auffälligen Positionen, Frist fürs Aufbewahren.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const shot = async (p, info, name, locator) => {
  if (!process.env.CV_SHOTS) return;
  for (const colorScheme of ['light', 'dark']) { await p.emulateMedia({ colorScheme }); await p.waitForTimeout(150);
    const o = { path: process.env.CV_SHOTS + '/sw-' + name + '-' + (info.project.name === 'chrome-pc' ? 'pc' : 'hd') + '-' + colorScheme + '.png' }; await (locator ? locator.screenshot(o) : p.screenshot(o)); }
  await p.emulateMedia({ colorScheme: 'light' });
};
async function setup() {
  const slug = 'stw-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/';
  await api('cons', { name: 'Steuerwechsel-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin());
  await api(c + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'SW', privacyOff: true, dayGuests: true, prices: { dayGuest: 11900 } }, admin());
  await api(c + 'orga/module', { modules: { rechnung: true } }, admin());
  await api(c + 'orga/rechnungen/aussteller', { name: 'Brettspielverein Beispiel e. V.', address: 'Weg 1\n12345 Ort', taxNo: '12/345/678', numberPrefix: 'SW' + slug.slice(4, 8) + '-' }, admin());
  await api(c + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: 19, dueDays: 14, auto: 'off' }, admin());
  await api(c + 'anmeldung', { email: 'anna@example.invalid', inviteOk: false, billing: { name: 'Anna Muster', address: 'Weg 2\n12345 Ort' }, persons: [{ firstName: 'Anna', lastName: 'Muster', stay: 'day', days: [TAG(40)] }] });
  const id = (await api(c + 'orga/anmeldung/liste', undefined, admin())).registrations[0].id; await api(c + 'orga/anmeldung/reg/' + id, { status: 'confirmed', notify: false, paid: true }, admin());
  return { slug, c };
}

test('Neue Steuer: Rückfrage zu bisherigen Zahlungen, Abbrechen speichert nichts, später doch neu rechnen', async ({ open }, info) => {
  const { slug, c } = await setup(), p = await open('admin', '/c/' + slug + '/verwaltung#rechnung', { allow: [409] }), card = p.locator('#inv-cfg'), dlg = p.locator('#tax-dlg'), cfg = async () => await api(c + 'orga/rechnungen', undefined, admin());
  await card.locator('summary').first().click(); const rate = card.locator('[data-split="cfg.taxRate"]'); await rate.fill('7');
  await p.locator('#save').click(); await expect(dlg).toBeVisible(); await expect(dlg).toContainText('Für eine Anmeldung sind schon 119,00'); await expect(dlg).toContainText('Die Umsatzsteuer ändert sich so: ' + new Date().getFullYear() + ': −11,21'); await clean(p); await shot(p, info, 'frage');
  await dlg.getByRole('button', { name: 'Abbrechen' }).click(); await expect(dlg).toHaveCount(0); await expect(p.locator('#savebar')).toContainText('Nichts gespeichert.'); await expect(rate).toHaveValue('7'); expect((await cfg()).cfg.taxRate).toBe(19);
  // Knopf in der Karte fragt genauso
  await card.getByRole('button', { name: 'Einstellungen speichern' }).click(); await dlg.locator('#tax-new').click(); await expect(card.locator('#inv-kept')).toContainText('Zahlungen einer Anmeldung behalten in der Auswertung ihre frühere Steuer:');
  let s = await cfg(); expect([s.cfg.taxRate, s.taxKept]).toEqual([7, 1]); await clean(p); await shot(p, info, 'behalten', card.locator('#inv-kept'));
  p.on('dialog', d => d.accept()); await card.locator('#inv-recalc').click(); await expect(card.locator('#inv-kept')).toHaveCount(0); s = await cfg(); expect([s.cfg.taxRate, s.taxKept]).toEqual([7, 0]);
  // Andere Einstellungen ändern: keine Rückfrage
  await card.getByLabel('Zahlungsfrist in Tagen').fill('21'); await p.locator('#save').click(); await expect.poll(async () => (await cfg()).cfg.dueDays).toBe(21); await expect(dlg).toHaveCount(0);
});

test('Auffällige Position: erst fragen, dann erstellen; ohne Steuernummer steht die Pflicht am Aussteller', async ({ open }, info) => {
  const { slug, c } = await setup(), p = await open('admin', '/c/' + slug + '/verwaltung#rechnung'), count = async () => (await api(c + 'orga/rechnungen', undefined, admin())).invoices.length;
  await p.locator('#inv-new').click(); await p.getByLabel('Anmeldung mit zugesagtem Platz').selectOption({ index: 1 }); await p.getByText('Leistungszeitraum und Positionen anpassen').click(); await p.getByRole('button', { name: 'Position hinzufügen' }).click();
  await p.getByLabel('Beschreibung').fill('Teilnahme'); await p.getByLabel(/Einzelpreis brutto/).fill('119,00'); await p.getByLabel('Steuersatz in %').first().fill('9');
  let ask = '', yes = false; p.on('dialog', d => { ask = d.message(); if (yes) d.accept(); else d.dismiss(); }); const go = p.getByRole('button', { name: 'Rechnung erstellen', exact: true });
  await go.click(); await expect.poll(() => ask).toContain('Steuersatz, den es in den Rechnungseinstellungen dieser Con nicht gibt'); await expect(p.locator('.toast')).toContainText('Es wurde keine Rechnung erstellt.'); expect(await count()).toBe(0); await expect(p.getByLabel('Beschreibung')).toHaveValue('Teilnahme');
  yes = true; await go.click(); await expect.poll(count).toBe(1); for (const x of p.context().pages()) if (x !== p) await x.close();
  const issuer = p.locator('#inv-issuer'); if (!await issuer.getByLabel('Steuernummer').isVisible()) await issuer.locator('summary').first().click();
  await expect(issuer.locator('#iss-nr')).toHaveClass('help'); await expect(issuer.locator('#iss-nr')).toContainText('mindestens eine der beiden Nummern'); await clean(p); await shot(p, info, 'nummer', issuer);
});

test('Finanzamt und EÜR: Eingang, Erstattung und Saldo benannt, Zeitraum steht am Ergebnis, zu kurze Frist warnt', async ({ open }, info) => {
  await setup(); let p = await open('admin', '/#/einstellungen/finanzamt');
  await expect(p.getByText(/Eingegangen [\d.,]+/).first()).toBeVisible(); const ret = p.locator('#fa-ret'), warn = p.locator('#fa-kurz');
  await ret.fill('3'); await expect(warn).toContainText('Das ist kürzer als die übliche Frist von 8 Jahren.'); await clean(p); await shot(p, info, 'frist'); await ret.fill('10'); await expect(warn).toBeHidden(); await ret.fill(''); await expect(warn).toBeHidden();
  p = await open('admin', '/#/einstellungen/guv'); await expect(p.locator('.gv-span')).toHaveText('Alle Cons · Kalenderjahr ' + TAG(0).slice(0, 4));
  await p.getByText('Einnahmenüberschuss (EÜR)').click(); await expect(p.locator('#eu-ohne')).toContainText('noch keine Rechnung'); await expect(p.locator('.gv-span')).toBeVisible(); await clean(p); await shot(p, info, 'euer');
});
