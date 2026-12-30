// Gebucht und berechnet wird nur, was auf dem Bildschirm stand. Dazu: Rückzahlung aufheben, Rückfrage vor Dateien für die Buchhaltung, Hinweise bei Entwurf und Archiv.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const shot = async (p, info, name) => { if (process.env.CV_SHOTS) await p.screenshot({ path: process.env.CV_SHOTS + '/st-' + name + '-' + info.project.name + '.png' }); };
async function setup(status = 'active', names = ['Testa']) {
  const slug = 'st-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/', orga = (path, b) => api(c + 'orga/' + path, b, admin());
  await api('cons', { name: 'Stand-Con ' + slug.slice(3), slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin());
  await orga('anmeldung/einstellungen', { enabled: true, refPrefix: 'ST', privacyOff: true, dayGuests: true, admission: 'orga', prices: { dayGuest: 11900 } }); await orga('module', { modules: { rechnung: true } });
  await orga('rechnungen/aussteller', { name: 'Brettspielverein Beispiel e. V.', address: 'Weg 1\n12345 Ort', taxNo: '12/345/678', numberPrefix: 'ST' + slug.slice(3, 7) + '-' }); await orga('rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: 19, dueDays: 14, auto: 'off' });
  for (const firstName of names) await api(c + 'anmeldung', { email: firstName.toLowerCase() + '@example.invalid', inviteOk: false, persons: [{ firstName, lastName: 'Erfunden', stay: 'day', days: [TAG(40)] }] });
  const regs = async () => (await orga('anmeldung/liste')).registrations.sort((a, b) => a.refNo - b.refNo);
  const ids = (await regs()).map(x => x.id), reg = async (id = ids[0]) => (await regs()).find(x => x.id === id), book = b => orga('anmeldung/reg/' + ids[0], b);
  for (const id of ids) await orga('anmeldung/reg/' + id, { status: 'confirmed', notify: false });
  if (status !== 'active') await api('cons/status', { slug, status }, admin());
  const mehr = async (days, id = ids[0]) => { const x = await reg(id); await orga('anmeldung/reg/' + id + '/buchung', { updatedMs: x.updatedMs, email: x.email, persons: x.persons.map(p => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, stay: 'day', days: days.map(TAG) })) }); };
  return { slug, id: ids[0], ids, reg, book, mehr, orga, rechnungen: async () => (await orga('rechnungen')).invoices };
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
  await expect(p.locator('#toast')).toContainText('Als bezahlt markiert: 50,00');
});

test('Gleiche Beträge: Der Festbetrag gilt nur für die eigene Anmeldung und den nächsten Klick', async ({ open }) => {
  const { slug, ids: [a, b, c], reg, book, mehr } = await setup('active', ['Testa', 'Testb', 'Testc']);
  const p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen', { allow: [409] }), toast = p.locator('#toast');
  const A = await zeile(p, a), B = await zeile(p, b), C = await zeile(p, c), amount = A.getByLabel('Betrag', { exact: true }).first();
  const label = row => row.locator('label.switch', { hasText: 'Bezahlt' });
  // Die Antwort mit der neuen Liste anhalten, bis B gebucht ist. Der alte Stand von A ist dann noch im Speicher.
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  await p.route('**/orga/anmeldung/liste', async route => { await wait; await route.continue(); }, { times: 1 });
  try {
    await amount.fill('238'); await amount.press('Tab'); await expect(toast).toContainText('Betrag festgesetzt.');
    await label(B).click(); await expect(toast).toContainText('Als bezahlt markiert: 119,00');
    expect((await reg(b)).paidAmount).toBe(11900);
  } finally { release(); }
  await expect(B.getByRole('switch', { name: 'Bezahlt' })).toBeEnabled(); await expect(label(A)).toContainText('238,00');
  await amount.fill('357'); await amount.press('Tab'); await expect(label(A)).toContainText('357,00');
  // Von außen A auf den ersten Festbetrag zurücksetzen und C auf den zweiten verlängern.
  await book({ amountOverride: 23800 }); await mehr([40, 41, 42], c);
  await expect(label(C)).toContainText('119,00'); await label(C).click(); await expect(toast).toContainText('wurde inzwischen geändert');
  expect((await reg(c)).paidMs).toBeNull(); await expect(label(C)).toContainText('357,00');
  await expect(label(A)).toContainText('238,00'); await label(A).click(); await expect(toast).toContainText('Als bezahlt markiert: 238,00');
  expect((await reg(a)).paidAmount).toBe(23800);
});

test('Festbetrag eingeben und „Bezahlt“ bis nach dem Laden der Liste gedrückt halten', async ({ open }) => {
  const { slug, id, reg } = await setup(), p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen'), row = await zeile(p, id);
  const label = row.locator('label.switch', { hasText: 'Bezahlt' }), amount = row.getByLabel('Betrag', { exact: true }).first();
  await amount.fill('67,89');
  await label.hover();
  const loads = ['/orga/anmeldung/liste', '/orga/people'].map(path => p.waitForResponse(r => r.url().endsWith(path)).then(r => r.finished()));
  await p.mouse.down(); await amount.blur(); await Promise.all(loads); await p.mouse.up();
  await expect(p.locator('#toast')).toContainText('Als bezahlt markiert: 67,89');
  expect((await reg()).paidAmount).toBe(6789);
});

test('Berichtigung nach aufgehobener Rückzahlung zeigt Kürzung je Zahlungstag', async ({ open }, info) => {
  const { slug, id, reg, book } = await setup();
  await book({ paid: true, paidAmount: 20000, paidOn: '2022-12-31' }); await book({ overRefund: 8100 });
  const at = (await reg()).returned[0].at;
  await book({ paid: true, paidAmount: 16900, paidOn: '2023-01-02' }); await book({ paid: true, paidAmount: 17900, paidOn: '2023-01-02' });
  await book({ undoRefund: at, taxOk: true });
  const p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen', { view: { timezoneId: 'Pacific/Kiritimati' } }), row = await zeile(p, id);
  await row.locator('summary', { hasText: 'Zahlung mit Betrag erfassen' }).click();
  const sum = row.getByLabel('Insgesamt erhalten'), note = row.getByRole('note').filter({ hasText: 'Weniger als bisher' }), cuts = note.locator('li');
  await sum.fill('220'); await expect(cuts).toHaveText(['Zahlung vom 2.1.2023 um 40,00 € kürzen.']);
  await sum.fill('260'); await expect(note).toBeHidden();
  await sum.fill('190'); await expect(cuts).toHaveText(['Zahlung vom 2.1.2023 um 60,00 € kürzen.', 'Zahlung vom 31.12.2022 um 10,00 € kürzen.']);
  await clean(p); await shot(p, info, 'kuerzen'); await row.getByRole('button', { name: 'Zahlung speichern' }).click();
  await expect(p.locator('#toast')).toContainText('Zahlung gespeichert.');
  expect((await reg()).paymentParts.map(x => [new Date(x.ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }), x.amount])).toEqual([['2022-12-31', 19000]]);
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
