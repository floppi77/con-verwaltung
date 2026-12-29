// Vor der ersten Rechnung: Hinweis bestätigen. Dazu: fremde Schrift markiert das richtige Feld, Bargeld-Hinweis bei den Zahlungswegen.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const shot = async (p, info, name, locator) => {
  if (!process.env.CV_SHOTS) return;
  for (const colorScheme of ['light', 'dark']) { await p.emulateMedia({ colorScheme }); await p.waitForTimeout(150); await locator.screenshot({ path: process.env.CV_SHOTS + '/rh-' + name + '-' + (info.project.name === 'chrome-pc' ? 'pc' : 'hd') + '-' + colorScheme + '.png' }); }
  await p.emulateMedia({ colorScheme: 'light' });
};
async function setup() {
  const slug = 'rhw-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/';
  await api('cons', { name: 'Hinweis-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin());
  await api(c + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'RH', privacyOff: true, dayGuests: true, prices: { dayGuest: 11900 } }, admin());
  await api(c + 'orga/module', { modules: { rechnung: true } }, admin());
  await api(c + 'orga/rechnungen/aussteller', { name: 'Brettspielverein Beispiel e. V.', address: 'Weg 1\n12345 Ort', taxNo: '12/345/678', numberPrefix: 'RH' + slug.slice(4, 8) + '-' }, admin());
  await api(c + 'anmeldung', { email: 'anna@example.invalid', inviteOk: false, billing: { name: '张伟', address: 'Weg 2\n12345 Ort' }, persons: [{ firstName: 'Wei', lastName: 'Zhang', stay: 'day', days: [TAG(40)] }] });
  const id = (await api(c + 'orga/anmeldung/liste', undefined, admin())).registrations[0].id; await api(c + 'orga/anmeldung/reg/' + id, { status: 'confirmed', notify: false }, admin());
  return { slug, c };
}
for (const lang of ['de', 'en']) test('Vor der ersten Rechnung steht der Hinweis, danach nicht mehr (' + lang + ')', async ({ open }, info) => {
  // Die Prüfinstanz ist eine Demo und fragt nicht; deshalb antwortet hier ein nachgestellter Server
  const { slug } = await setup(), p = await open('admin', '/c/' + slug + '/verwaltung'), sent = []; let seen = null;
  if (lang === 'en') await p.context().addCookies([{ name: 'cv_lang', value: 'en', url: new URL(p.url()).origin }]);
  await p.route('**/api/c/' + slug + '/orga/rechnungen', async r => { const res = await r.fetch(), d = await res.json(); await r.fulfill({ response: res, json: { ...d, notice: { v: 1, seen } } }); });
  await p.route('**/orga/rechnungen/hinweis', async r => { sent.push(r.request().postDataJSON()); seen = { ms: Date.now(), by: 'lea', app: '0.98.6' }; await r.fulfill({ status: 201, json: { ok: true } }); });
  await p.goto('/c/' + slug + '/verwaltung#rechnung'); await p.reload(); const card = p.locator('#inv-notice'), go = card.locator('#inv-notice-go');
  await expect(card).toContainText(lang === 'en' ? 'Before you create invoices' : 'Bevor du Rechnungen erstellst'); await expect(p.locator('#inv-new')).toHaveCount(0); await expect(go).toBeDisabled(); await clean(p); await shot(p, info, 'hinweis-' + lang, card);
  await expect(card.locator('a')).toHaveAttribute('href', new RegExp(lang === 'en' ? 'Finance-Features\\.md$' : 'Finanzfunktionen\\.md$'));
  await card.locator('#inv-notice-ok').check(); await expect(go).toBeEnabled(); await go.click(); await expect(p.locator('#inv-new')).toBeVisible(); await expect(card).toHaveCount(0); expect(sent).toEqual([{ ok: true, v: 1 }]);
  await expect(p.locator('#inv-cfg')).toContainText(lang === 'en' ? 'confirmed by lea' : 'bestätigt von lea');
});
test('Fremde Schrift: Die Meldung steht am Namen, nicht an einem anderen Feld', async ({ open }, info) => {
  const { slug } = await setup(), p = await open('admin', '/c/' + slug + '/verwaltung#rechnung', { allow: [400] }); p.on('dialog', d => d.accept());
  await p.locator('#inv-new').click(); await p.locator('select').first().selectOption({ index: 1 }); const name = p.locator('[data-rec="name"]'); await expect(name).toHaveValue('张伟');
  await p.getByRole('button', { name: 'Rechnung erstellen', exact: true }).click();
  await expect(name).toHaveAttribute('aria-invalid', 'true'); await expect(p.locator('.f-err')).toHaveText(['Bitte lateinische Buchstaben verwenden.']); await expect(p.locator('[data-rec="reference"]')).not.toHaveAttribute('aria-invalid', 'true'); await shot(p, info, 'schrift', name.locator('xpath=..'));
  await name.fill('Wei Zhang'); await expect(p.locator('.f-err')).toHaveCount(0); await p.getByRole('button', { name: 'Rechnung erstellen', exact: true }).click(); await expect(p.locator('.invs')).toContainText('Wei Zhang');
});
test('Weiterer Zahlungsweg: Hinweis, dass die App keine Kasse ist', async ({ open }, info) => {
  const { slug } = await setup(), p = await open('admin', '/c/' + slug + '/verwaltung#zahlung'), way = p.getByRole('checkbox', { name: /Weiterer Zahlungsweg/ }).or(p.getByRole('switch', { name: /Weiterer Zahlungsweg/ })).first();
  await expect(p.locator('#pay-cash')).toHaveCount(0); await way.click(); const note = p.locator('#pay-cash'); await expect(note).toContainText('Die App ist keine Kasse'); await expect(p.locator('[data-rule="other:0:name"]')).toHaveAttribute('placeholder', 'SEPA-Lastschrift'); await clean(p); await shot(p, info, 'bargeld', p.locator('[data-rule="otherWays"]'));
});
