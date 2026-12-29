// Zweifelhafte Fälle beim Geld: Rückzahlung über 0,
// auffällig hohe Umsatzsteuer bei einer Ausgabe und Rechnung mit Schriftzeichen, die das PDF nicht darstellen kann.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const shot = async (p, info, name) => { if (process.env.CV_SHOTS) await p.screenshot({ path: process.env.CV_SHOTS + '/kz-' + name + '-' + info.project.name + '.png', fullPage: true }); };

/** Eigene Con je Test; people: erfundene Namen, jede Anmeldung ein Tagesgast zu 119,00 mit zugesagtem Platz. */
async function setup(people, modules) {
  const slug = 'kzw-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/';
  await api('cons', { name: 'Zweifel-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin());
  if (modules) await api(c + 'orga/module', { modules }, admin());
  if (people) {
    await api(c + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'KZ', privacyOff: true, dayGuests: true, prices: { dayGuest: 11900 } }, admin());
    for (const [firstName, lastName] of people) {
      const name = firstName + ' ' + lastName;
      await api(c + 'anmeldung', { email: firstName.toLowerCase() + '@example.invalid', inviteOk: false, billing: { name, address: 'Weg 2\n12345 Ort' }, persons: [{ firstName, lastName, stay: 'day', days: [TAG(40)] }] });
    }
  }
  const regs = async () => (await api(c + 'orga/anmeldung/liste', undefined, admin())).registrations.sort((a, b) => a.refNo - b.refNo);
  if (people) for (const r of await regs()) await api(c + 'orga/anmeldung/reg/' + r.id, { status: 'confirmed', notify: false }, admin());
  return { slug, c, regs };
}
/** Alle schreibenden Anfragen der Seite an die Anmeldungen. */
const posts = p => { const out = []; p.on('request', r => { if (r.method() === 'POST' && r.url().includes('/orga/anmeldung/')) out.push(r.url()); }); return out; };

test('Rückzahlung über 0: Haken geht zurück, Meldung am Feld, nichts geht an den Server', async ({ open }, info) => {
  const { slug, c, regs } = await setup([['Testa', 'Erfunden']]), [a] = await regs();
  await api(c + 'orga/anmeldung/reg/' + a.id, { paid: true }, admin()); await api(c + 'orga/anmeldung/reg/' + a.id, { status: 'cancelled', notify: false }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen'), sent = posts(p);
  await p.locator('#reg-more').click(); await p.locator('#fchip-cancelled').click();
  const row = p.locator('.reg-row[data-id="' + a.id + '"]'); await row.locator('summary').first().click();
  const amt = row.getByLabel('Zurückgezahlter Betrag'), done = row.getByRole('switch', { name: 'Zurückgezahlt' });
  await amt.fill('0'); await done.click();
  await expect(done).not.toBeChecked(); await expect(row.locator('.f-err')).toHaveText('Eine Rückzahlung über 0 gibt es nicht. Behältst du den Beitrag, lass den Haken bei „Zurückgezahlt“ weg.');
  await expect(amt).toHaveAttribute('aria-invalid', 'true'); await expect(amt).toBeFocused(); await clean(p); await shot(p, info, 'rueckzahlung');
  expect(sent).toEqual([]); expect((await regs())[0].refund.state).not.toBe('done');
  // Gegenprobe: ein echter Betrag geht durch
  await amt.fill('10'); await expect(row.locator('.f-err')).toHaveCount(0); await done.click();
  await expect.poll(async () => { const r = (await regs())[0].refund; return [r.state, r.amount]; }).toEqual(['done', 1000]); expect(sent).toHaveLength(1);
});

test('Ausgabe: ungewöhnlich hohe Umsatzsteuer fragt nach, „1€2“ ist kein Betrag', async ({ open }, info) => {
  const { slug, c } = await setup(null, { ausgaben: true }), list = async () => (await api(c + 'orga/ausgaben', undefined, admin())).expenses.map(e => [e.amount, e.tax]);
  const p = await open('admin', '/c/' + slug + '/verwaltung#ausgaben'), at = n => p.locator('[name=' + n + ']'), save = p.getByRole('button', { name: 'Ausgabe speichern' });
  const sent = []; p.on('request', r => { if (r.method() === 'POST' && r.url().includes('/orga/ausgaben')) sent.push(r.url()); });
  const asked = []; let yes = false; p.on('dialog', d => { asked.push(d.message()); if (yes) d.accept(); else d.dismiss(); });
  await p.locator('#aus-neu').click(); await at('payee').fill('Erfundener Muster-Markt'); await at('number').fill('KZ-1'); await at('amount').fill('119,00'); await at('tax').fill('118,99');
  await save.click(); await expect.poll(() => asked.length).toBe(1); expect(asked[0]).toContain('ungewöhnlich hoch'); expect(asked[0]).toContain('118,99');
  await expect(at('tax')).toBeFocused(); await expect(at('tax')).toHaveValue('118,99'); await expect(save).toBeEnabled(); expect(sent).toEqual([]); expect(await list()).toEqual([]);
  await at('tax').fill(''); await at('amount').fill('1€2'); await save.click();
  await expect.poll(() => at('amount').evaluate(i => i.validationMessage)).toContain('Bitte einen Betrag eingeben'); await expect(at('amount')).toHaveValue('1€2');
  await clean(p); await shot(p, info, 'ausgabe'); expect(asked).toHaveLength(1); expect(sent).toEqual([]); expect(await list()).toEqual([]);
  // Gegenprobe: nach Zustimmung wird gespeichert
  yes = true; await at('amount').fill('119,00'); await at('tax').fill('118,99'); await save.click(); await expect.poll(list).toEqual([[11900, 11899]]); expect(sent).toHaveLength(1);
});

test('Rechnung: fremde Schriftzeichen beim Empfänger, Meldung und keine Rechnung', async ({ open }, info) => {
  const { slug, c } = await setup([['Testa', 'Erfunden']], { rechnung: true }), count = async () => (await api(c + 'orga/rechnungen', undefined, admin())).invoices.length;
  await api(c + 'orga/rechnungen/aussteller', { name: 'Brettspielverein Beispiel e. V.', address: 'Weg 1\n12345 Ort', taxNo: '12/345/678', numberPrefix: 'KZ' + slug.slice(4, 8) + '-' }, admin());
  await api(c + 'orga/rechnungen/einstellungen', { variant: 'de', taxMode: 'rate', taxRate: 19, dueDays: 14, auto: 'off' }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#rechnung', { allow: [400] });
  await p.locator('#inv-new').click(); await p.getByLabel('Anmeldung mit zugesagtem Platz').selectOption({ index: 1 });
  const name = p.getByLabel('Name des Empfängers'); await expect(name).toHaveValue('Testa Erfunden'); await name.fill('张伟');
  await p.getByRole('button', { name: 'Rechnung erstellen', exact: true }).click();
  await expect(p.locator('.toast')).toContainText('Das PDF kann diese Schriftzeichen nicht darstellen: 张 伟. Bitte trag Name und Anschrift beim Empfänger in lateinischen Buchstaben ein.');
  await clean(p); await shot(p, info, 'rechnung'); await expect(name).toHaveValue('张伟'); expect(await count()).toBe(0);
});

test('Zahlung ohne Tag: Meldung am Feld statt still „heute“', async ({ open }, info) => {
  const { slug, c, regs } = await setup([['Testa', 'Erfunden'], ['Testo', 'Erfunden']]), [a, b] = await regs();
  await api(c + 'orga/anmeldung/reg/' + b.id, { paid: true }, admin()); await api(c + 'orga/anmeldung/reg/' + b.id, { status: 'cancelled', notify: false }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen'), sent = posts(p), msg = 'Bitte den Tag eintragen, an dem das Geld geflossen ist.';
  const row = p.locator('.reg-row[data-id="' + a.id + '"]'); await row.locator('summary').first().click(); await row.locator('summary', { hasText: 'Zahlung mit Betrag erfassen' }).click();
  const day = row.getByLabel('Eingegangen am'), save = row.getByRole('button', { name: 'Zahlung speichern' });
  await row.getByLabel('Insgesamt erhalten').fill('58,23'); await day.fill(''); await save.click();
  await expect(row.locator('.f-err')).toHaveText(msg); await expect(day).toBeFocused(); await expect(day).toHaveAttribute('aria-invalid', 'true'); await clean(p); await shot(p, info, 'ohne-tag'); expect(sent).toEqual([]);
  await day.fill(TAG(0)); await expect(row.locator('.f-err')).toHaveCount(0); await save.click(); await expect.poll(async () => (await regs())[0].paidAmount).toBe(5823); expect(sent).toHaveLength(1);
  // Rückzahlung: derselbe Schutz, der Haken geht zurück
  await p.locator('#reg-more').click(); await p.locator('#fchip-cancelled').click(); const weg = p.locator('.reg-row[data-id="' + b.id + '"]'); await weg.locator('summary').first().click();
  const done = weg.getByRole('switch', { name: 'Zurückgezahlt' }), on = weg.getByLabel('Überwiesen am'); await on.fill(''); await done.click();
  await expect(done).not.toBeChecked(); await expect(weg.locator('.f-err')).toHaveText(msg); expect(sent).toHaveLength(1);
  await on.fill(TAG(0)); await done.click(); await expect.poll(async () => (await regs())[1].refund.state).toBe('done');
});

test('DATEV: Bankkonto auch als Erlös- oder Kostenkonto, Meldung am Feld', async ({ open }, info) => {
  const p = await open('admin', '/#/einstellungen'), sent = [];
  // Die Demo sperrt das Formular; hier so anzeigen wie in einer echten Instanz
  await p.route(/\/api\/admin\/euer\?/, async r => { const x = await r.fetch(); await r.fulfill({ response: x, json: { ...await x.json(), sample: false } }); });
  await p.goto('/#/einstellungen/guv'); p.on('request', r => { if (r.url().includes('/euer/datev')) sent.push(r.url()); });
  await p.locator('label', { hasText: 'Einnahmenüberschuss' }).first().click(); await p.locator('summary', { hasText: 'DATEV-Datei für die Steuerberatung' }).click();
  const other = p.locator('#dv-a-food'); await p.locator('#dv-bank').fill('1200'); await other.fill('1200');
  for (const id of ['#dv-save', '#dv-file']) { await p.locator(id).click(); await expect(p.locator('.f-err')).toHaveText('Das ist dein Bankkonto. Hier gehört ein anderes Konto hin.'); await expect(other).toBeFocused(); await expect(p.locator(id)).toBeEnabled(); }
  await clean(p); await shot(p, info, 'datev'); expect(sent).toEqual([]);
});

// Ein Browser, in dem gerade ein anderer Tag ist als in Berlin: vormittags weit im Westen, sonst weit im Osten
const FERN = Number(new Date().toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).slice(0, 2)) < 11 ? 'Pacific/Pago_Pago' : 'Pacific/Kiritimati';
test('Zahlungstag: Gespeichert wird immer der angezeigte Tag, in der Zeitzone der Con', async ({ open }, info) => {
  const { slug, c, regs } = await setup([['Testa', 'Erfunden']]), [a] = await regs(), url = c + 'orga/anmeldung/reg/' + a.id, tag = async () => new Date((await regs())[0].paidMs).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  const p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen', { view: { timezoneId: FERN } }), sent = []; expect(await p.evaluate(() => new Date().toLocaleDateString('sv-SE'))).not.toBe(TAG(0));
  p.on('request', r => { if (r.method() === 'POST' && r.url().endsWith(a.id)) sent.push(r.postDataJSON()); });
  const row = p.locator('.reg-row[data-id="' + a.id + '"]'), day = row.getByLabel('Eingegangen am'), sum = row.getByLabel('Insgesamt erhalten'), save = row.getByRole('button', { name: 'Zahlung speichern' });
  const auf = async () => { const d = row.locator('summary', { hasText: 'Zahlung mit Betrag erfassen' }); if (!await d.isVisible()) await row.locator('summary').first().click(); if (!await sum.isVisible()) await d.click(); };
  // Neue Zahlung: heute in Berlin steht da und kommt so an
  await auf(); await expect(day).toHaveValue(TAG(0)); await sum.fill('50,00'); await expect(day).toHaveValue(TAG(0)); await save.click(); await expect(p.locator('.toast')).toContainText('Gespeichert: insgesamt 50,00'); expect(sent.at(-1).paidOn).toBe(TAG(0)); expect(await tag()).toBe(TAG(0));
  // Bestehende Zahlung von früher: Ihr Tag steht im Formular. Nur die Referenz geändert: Der Tag bleibt
  await api(url, { paid: true, paidAmount: 5000, paidOn: TAG(-40) }, admin()); await p.reload(); await auf(); await expect(day).toHaveValue(TAG(-40));
  await row.getByLabel('Buchungsreferenz').fill('KZ 7'); await save.click(); await expect.poll(() => sent.length).toBe(2); expect(sent.at(-1).paidOn).toBeUndefined(); expect(await tag()).toBe(TAG(-40));
  // Ausdrücklich auf heute berichtigt: Heute gilt
  await p.reload(); await auf(); await day.fill(TAG(0)); await save.click(); await expect.poll(tag).toBe(TAG(0));
  // Weniger: kein Tag, dafür der Hinweis. Mehr: wieder heute
  await p.reload(); await auf(); await sum.fill('30,00'); await expect(day).toBeHidden(); await expect(row.locator('.warn', { hasText: 'Weniger als bisher eingetragen (50,00' })).toBeVisible(); await clean(p); await shot(p, info, 'weniger');
  await sum.fill('80,00'); await expect(day).toBeVisible(); await expect(day).toHaveValue(TAG(0)); await sum.fill('30,00'); await save.click(); await expect.poll(async () => (await regs())[0].paidAmount).toBe(3000); expect(sent.at(-1).paidOn).toBeUndefined();
  // Rückzahlung: ebenso mit Tag
  await api(url, { status: 'cancelled', notify: false }, admin()); await p.reload(); await p.locator('#reg-more').click(); await p.locator('#fchip-cancelled').click(); await row.locator('summary').first().click();
  await expect(row.getByLabel('Überwiesen am')).toHaveValue(TAG(0)); await row.getByRole('switch', { name: 'Zurückgezahlt' }).click(); await expect.poll(() => sent.at(-1).refundedOn).toBe(TAG(0)); await expect.poll(async () => (await regs())[0].refund.state).toBe('done');
});
