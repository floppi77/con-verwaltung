// Gebucht und berechnet wird nur, was auf dem Bildschirm stand. Dazu: Rückzahlung aufheben, Rückfrage vor Dateien für die Buchhaltung, Hinweise bei Entwurf und Archiv.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const shot = async (p, info, name) => { if (process.env.CV_SHOTS) await p.screenshot({ path: process.env.CV_SHOTS + '/st-' + name + '-' + info.project.name + '.png' }); };
async function setup(status = 'active') {
  const slug = 'st-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/', orga = (path, b) => api(c + 'orga/' + path, b, admin());
  await api('cons', { name: 'Stand-Con ' + slug.slice(3), slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin());
  await orga('anmeldung/einstellungen', { enabled: true, refPrefix: 'ST', privacyOff: true, dayGuests: true, admission: 'orga', prices: { dayGuest: 11900 } }); await orga('module', { modules: { rechnung: true } });
  await orga('rechnungen/aussteller', { name: 'Brettspielverein Beispiel e. V.', address: 'Weg 1\n12345 Ort', taxNo: '12/345/678', numberPrefix: 'ST' + slug.slice(3, 7) + '-' }); await orga('rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: 19, dueDays: 14, auto: 'off' });
  await api(c + 'anmeldung', { email: 'testa@example.invalid', inviteOk: false, persons: [{ firstName: 'Testa', lastName: 'Erfunden', stay: 'day', days: [TAG(40)] }] });
  const reg = async () => (await orga('anmeldung/liste')).registrations[0], r = await reg(), book = b => orga('anmeldung/reg/' + r.id, b); await book({ status: 'confirmed', notify: false }); if (status !== 'active') await api('cons/status', { slug, status }, admin());
  const mehr = async days => { const x = await reg(); await orga('anmeldung/reg/' + r.id + '/buchung', { updatedMs: x.updatedMs, email: x.email, persons: x.persons.map(p => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, stay: 'day', days: days.map(TAG) })) }); };
  return { slug, id: r.id, reg, book, mehr, orga, rechnungen: async () => (await orga('rechnungen')).invoices };
}
const zeile = async (p, id) => { const row = p.locator('.reg-row[data-id="' + id + '"]'); await row.locator('summary').first().click(); return row; };

test('„Bezahlt“ zeigt den Betrag und bucht keinen anderen', async ({ open }, info) => {
  const { slug, id, reg, mehr } = await setup(), p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen', { allow: [409] }), row = await zeile(p, id), sw = row.getByRole('switch', { name: 'Bezahlt' });
  const label = row.locator('label.switch', { hasText: 'Bezahlt' }); await expect(label).toContainText('119,00'); await clean(p); await shot(p, info, 'bezahlt');
  await mehr([40, 41]); await label.click(); await expect(p.locator('#toast')).toContainText('wurde inzwischen geändert'); expect((await reg()).paidMs).toBeNull();
  await expect(label).toContainText('238,00'); await expect(sw).not.toBeChecked(); await label.click(); await expect(p.locator('#toast')).toContainText('Als bezahlt markiert: 238,00'); expect((await reg()).paidAmount).toBe(23800);
  // Eigene Änderung des Betrags, gleich danach „Bezahlt“: kein Alarm
  await label.click(); await expect.poll(async () => (await reg()).paidMs).toBeNull(); await expect(sw).toBeEnabled();
  const amount = row.getByLabel('Betrag', { exact: true }).first(); await amount.fill('50'); await amount.press('Tab'); await label.click(); await expect.poll(async () => (await reg()).paidAmount).toBe(5000);
});

test('Einzelrechnung: nach der Vorschau geändert, ohne Vorschau erst gefragt', async ({ open }, info) => {
  const { slug, mehr, rechnungen } = await setup(), p = await open('admin', '/c/' + slug + '/verwaltung#rechnung', { allow: [409] }); let said = [], yes = false; p.on('dialog', d => { said.push(d.message().replace(/\u00a0/g, ' ')); return yes ? d.accept() : d.dismiss(); });
  await p.locator('#inv-new').click(); await p.getByLabel('Anmeldung mit zugesagtem Platz').selectOption({ index: 1 }); await p.getByLabel('Anschrift').first().fill('Weg 2\n12345 Ort');
  const go = p.getByRole('button', { name: 'Rechnung erstellen', exact: true }), look = async () => { const r = p.waitForResponse(x => x.url().endsWith('/rechnungen/vorschau')); await p.getByRole('button', { name: 'Rechnungsvorschau (PDF)' }).click(); expect((await r).status()).toBe(200); await p.waitForTimeout(400); };
  await go.click(); await expect.poll(() => said.length).toBe(1); expect(said[0]).toContain('Rechnung an Testa Erfunden über 119,00 €, darin 19,00 € Steuer.'); expect(said[0]).toContain('So erstellen?'); expect(await rechnungen()).toEqual([]);
  await look(); await mehr([40, 41]); await p.bringToFront(); await go.click(); await expect(p.locator('#toast')).toContainText('Seit der Prüfung hat sich etwas geändert'); expect(await rechnungen()).toEqual([]); expect(said).toHaveLength(1);
  await expect(p.getByLabel('Anmeldung mit zugesagtem Platz').locator('option:checked')).toContainText('238,00'); await expect(p.getByLabel('Anschrift').first()).toHaveValue('Weg 2\n12345 Ort'); await clean(p); await shot(p, info, 'geaendert');
  yes = true; await look(); await p.bringToFront(); await go.click(); await expect.poll(async () => (await rechnungen()).length).toBe(1); expect(said).toHaveLength(1); // passende Vorschau: keine weitere Frage
});

test('Rückzahlung aufheben', async ({ open }, info) => {
  const { slug, id, reg, book } = await setup(); await book({ paid: true, paidAmount: 21900 }); await book({ overRefund: 5000 }); await book({ overRefund: 5000 });
  const p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen'), row = await zeile(p, id), box = row.locator('.returned'), said = []; let yes = false; p.on('dialog', d => { said.push(d.message()); return yes ? d.accept() : d.dismiss(); });
  await expect(box.getByRole('button', { name: 'War falsch eingetragen' })).toHaveCount(2); await box.scrollIntoViewIfNeeded(); await clean(p); await shot(p, info, 'rueck');
  await box.getByRole('button').last().click(); expect(said[0]).toContain('50,00'); expect((await reg()).paidAmount).toBe(11900);
  yes = true; await box.getByRole('button').last().click(); await expect(p.locator('#toast')).toContainText('Rückzahlung aufgehoben.'); expect((await reg()).paidAmount).toBe(16900); await expect(box.getByRole('button')).toHaveCount(1);
});

test('Buchungsliste und DATEV: bei widersprüchlicher Steuer erst fragen', async ({ open }) => {
  const p = await open('admin', '/#/einstellungen'), sent = [], said = []; let yes = false; p.on('dialog', d => { said.push(d.message()); return yes ? d.accept() : d.dismiss(); });
  await p.route(/\/api\/admin\/euer\?/, async r => { const x = await r.fetch(); await r.fulfill({ response: x, json: { ...await x.json(), sample: false, clash: { kind: 'tax', cons: ['Winter-Con'] } } }); });
  await p.route(/\/api\/admin\/euer\/buchungsliste/, r => { sent.push(r.request().url()); return r.fulfill({ json: { name: 'x.csv', csv: 'a' } }); }); await p.goto('/#/einstellungen/guv'); await p.locator('label', { hasText: 'Einnahmenüberschuss' }).first().click();
  await p.locator('#eu-liste').click(); await expect.poll(() => said.length).toBe(1); expect(said[0]).toContain('Winter-Con'); expect(said[0]).toContain('Trotzdem herunterladen?'); expect(sent).toEqual([]);
  yes = true; await p.locator('#eu-liste').click(); await expect.poll(() => sent.length).toBe(1); expect(sent[0]).toContain('trotzdem=1');
});

test('Entwurf und Archiv: Hinweise zu Rechnungen', async ({ open }, info) => {
  const { slug, id, orga } = await setup('draft'), p = await open('admin', '/c/' + slug + '/verwaltung#rechnung', { allow: [409, 403] }); await expect(p.locator('#inv-draft')).toContainText('verbrauchen Rechnungsnummern'); await clean(p); await shot(p, info, 'entwurf');
  await api('cons/status', { slug, status: 'active' }, admin()); await p.reload(); await expect(p.locator('#inv-new')).toBeVisible(); await expect(p.locator('#inv-draft')).toHaveCount(0);
  await orga('rechnungen/erstellen', { registrationId: id, recipient: { name: 'Testa', address: 'Weg 2\n12345 Ort' } }); const said = []; p.on('dialog', d => { said.push(d.message()); return d.dismiss(); });
  await p.goto('/'); const name = 'Weitere Aktionen für Stand-Con ' + slug.slice(3);
  for (const what of ['Archivieren', 'Als Entwurf']) { await p.getByRole('button', { name }).click(); await p.getByRole('menuitem', { name: what }).click(); }
  expect(said).toHaveLength(2); for (const x of said) expect(x).toContain('nicht mehr über „Meine Anmeldung“ herunterladen'); expect((await api('cons', undefined, admin())).cons.find(x => x.slug === slug).status).toBe('active');
});
