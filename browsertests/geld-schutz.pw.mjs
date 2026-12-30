// Schutz beim Geld in der Oberfläche: Doppelklick, zweites Fenster mit altem Stand, Preisänderung bei offenem Formular.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const shot = async (p, info, name) => { if (process.env.CV_SHOTS) await p.screenshot({ path: process.env.CV_SHOTS + '/gs-' + name + '-' + info.project.name + '.png' }); };

async function setup(dayGuest) {
  const slug = 'gs-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/', preis = p => api(c + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'GS', privacyOff: true, dayGuests: true, admission: 'orga', prices: { dayGuest: p } }, admin());
  await api('cons', { name: 'Schutz-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin()); await preis(dayGuest);
  const regs = async () => (await api(c + 'orga/anmeldung/liste', undefined, admin())).registrations;
  const neu = async first => { await api(c + 'anmeldung', { email: first.toLowerCase() + '@example.invalid', inviteOk: false, persons: [{ firstName: first, lastName: 'Erfunden', stay: 'day', days: [TAG(40)] }] }); const r = (await regs()).find(x => x.persons[0].firstName === first); await api(c + 'orga/anmeldung/reg/' + r.id, { status: 'confirmed', notify: false }, admin()); return r.id; };
  return { slug, c, regs, neu, preis, buche: (id, b) => api(c + 'orga/anmeldung/reg/' + id, b, admin()) };
}
const zeile = async (p, id) => { const row = p.locator('.reg-row[data-id="' + id + '"]'); await row.locator('summary').first().click(); return row; };

test('Doppelklick auf „Rückzahlung vermerken“ bucht einmal, danach geht eine zweite echte', async ({ open }, info) => {
  const { slug, regs, neu, buche } = await setup(11900), id = await neu('Testa'); await buche(id, { paid: true, paidAmount: 30000 });
  const p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen'), row = await zeile(p, id), sent = []; p.on('request', r => { if (r.method() === 'POST' && r.url().includes('/reg/')) sent.push(r.url()); });
  const amt = row.getByLabel('Zurückgezahlter Betrag'), go = row.getByRole('button', { name: 'Rückzahlung vermerken' });
  await amt.fill('50'); await go.dblclick(); await expect(row).toContainText('131,00'); await p.waitForTimeout(1000); expect(sent).toHaveLength(1); expect((await regs())[0].paidAmount).toBe(25000);
  await amt.fill('50'); await go.click(); await expect.poll(async () => (await regs())[0].paidAmount).toBe(20000); await clean(p); await shot(p, info, 'rueck');
});

test('Zweites Fenster mit altem Stand: Zahlung wird nicht überschrieben, die Liste lädt neu', async ({ open }, info) => {
  const { slug, regs, neu, buche } = await setup(30000), id = await neu('Testo'); await buche(id, { paid: true, paidAmount: 17850 });
  const p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen', { allow: [409] }), row = await zeile(p, id);
  await row.getByText('Zahlung mit Betrag erfassen').click(); const amt = row.getByLabel('Insgesamt erhalten'); await expect(amt).toHaveValue(/178,50/);
  await buche(id, { paid: true, paidAmount: 30000 }); await amt.fill('200'); await row.getByRole('button', { name: 'Zahlung speichern' }).click();
  await expect(p.locator('#toast')).toContainText('Die Anmeldung oder ihre Zahlung wurde inzwischen geändert'); await shot(p, info, 'alt'); expect((await regs())[0].paidAmount).toBe(30000);
  await expect(row).toContainText('300,00'); await clean(p);
});

test('Anmelden: Preis ändert sich bei offenem Formular, erst der neue Betrag, dann der neue Knopf', async ({ open }, info) => {
  const { slug, regs, preis } = await setup(0), p = await open('neu', '/c/' + slug + '/anmeldung', { allow: [409] }), go = p.locator('.reg-go');
  await p.locator('[data-k=email]').fill('lea@example.invalid'); await p.locator('[data-k=first]').fill('Lea'); await p.locator('[data-k=last]').fill('Neu');
  for (let i = 0; i < 4 && await p.locator('.reg-next:visible').count(); i++) await p.locator('.reg-next').click();
  await p.getByText('Nein', { exact: true }).last().click(); await expect(go).toHaveText('Anmelden'); await preis(15000); await go.click();
  await expect(p.locator('#form-err')).toContainText('Bisher 0,00 €, jetzt 450,00 €'); await expect(go).toHaveText('Zahlungspflichtig anmelden'); await expect(p.locator('#cost .sum')).toContainText('450,00'); await expect(p.locator('#cost-sum')).toContainText('450,00');
  expect(await regs()).toEqual([]); await clean(p); await shot(p, info, 'preis');
  await go.click(); await expect(p.locator('main')).toContainText('Danke'); expect((await regs()).map(r => [r.amount, r.persons[0].firstName])).toEqual([[45000, 'Lea']]);
});

test('Ändern: festgelegter Betrag bleibt sichtbar derselbe, neue Preise werden erst gezeigt', async ({ open }, info) => {
  const { slug, c, regs, preis } = await setup(11900), { token } = await api(c + 'anmeldung', { email: 'ada@example.invalid', inviteOk: false, persons: [{ firstName: 'Ada', lastName: 'Alt', stay: 'day', days: [TAG(40)] }] }), [r] = await regs();
  const p = await open('neu', '/c/' + slug + '/anmeldung#t=' + token, { allow: [409] }), go = p.locator('.reg-go'), auf = async () => { await p.getByRole('button', { name: 'Anmeldung ändern' }).click(); await p.locator('.reg-next').click(); await p.locator('.days input').nth(1).setChecked(true, { force: true }); while (await p.locator('.reg-next:visible').count()) await p.locator('.reg-next').click(); };
  await auf(); await expect(p.locator('#cost .sum')).toContainText('238,00'); await preis(20000); await go.click();
  await expect(p.locator('#form-err')).toContainText('Bisher 238,00 €, jetzt 400,00 €'); await expect(go).toHaveText('Zahlungspflichtig ändern'); expect((await regs())[0].amount).toBe(11900); await clean(p); await shot(p, info, 'aendern');
  // „Abbrechen“, „Zurück“ und „Zahlungspflichtig ändern“ nebeneinander: Auf schmalen Handys darf die Leiste das Formular nicht verbreitern
  const groesse = p.viewportSize();
  for (const width of [390, 375, 360, 320]) { await p.setViewportSize({ width, height: 800 }); const m = await p.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(), f = r('#cost'), b = r('.reg-go'); return [Math.round(f.left), Math.round(innerWidth - f.right), Math.round(innerWidth - b.right) >= 8]; }); expect(m, width + ' px').toEqual([m[0], m[0], true]); }
  await p.setViewportSize(groesse);
  await go.click(); await expect(p.getByRole('button', { name: 'Anmeldung ändern' })).toBeVisible(); expect((await regs())[0].amount).toBe(40000);
  // Die Orga legt einen Betrag fest: Er gilt auch nach einer neuen Buchung und steht so im Formular
  await api(c + 'orga/anmeldung/reg/' + r.id, { amountOverride: 5000 }, admin()); await p.reload(); await p.getByRole('button', { name: 'Anmeldung ändern' }).click(); await p.locator('.reg-next').click(); await p.locator('.days input').nth(1).setChecked(false, { force: true });
  while (await p.locator('.reg-next:visible').count()) await p.locator('.reg-next').click();
  await expect(p.locator('#cost .sum')).toContainText('50,00'); await expect(go).toHaveText('Änderungen speichern'); await go.click(); await expect(p.getByRole('button', { name: 'Anmeldung ändern' })).toBeVisible(); expect((await regs())[0].amount).toBe(5000);
});

test('Buchung bearbeiten: neuer Preis erscheint in der Vorschau, bevor er gilt', async ({ open }, info) => {
  const { slug, regs, neu, preis } = await setup(11900), id = await neu('Tina'), p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen', { allow: [409] }), row = await zeile(p, id);
  await row.getByRole('button', { name: 'Bearbeiten', exact: true }).first().click(); const d = p.locator('dialog[open]'); await d.locator('.bk-day input').nth(1).setChecked(true, { force: true });
  await expect(d.locator('.bk-money')).toContainText('238,00'); await preis(20000); await d.getByRole('button', { name: 'Nur speichern' }).click();
  await expect(d.locator('.bk-money')).toContainText('400,00'); expect((await regs())[0].amount).toBe(11900); await shot(p, info, 'buchung');
  await d.getByRole('button', { name: 'Nur speichern' }).click(); await expect(d).toHaveCount(0); expect((await regs())[0].amount).toBe(40000);
});
