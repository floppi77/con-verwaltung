// Zweifelhafte Fälle beim Geld: Kontoauszug mit Storno-, widersprüchlichen und abgebrochenen Zeilen, Rückzahlung über 0,
// auffällig hohe Umsatzsteuer bei einer Ausgabe und Rechnung mit Schriftzeichen, die das PDF nicht darstellen kann.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DE = iso => iso.split('-').reverse().join('.');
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

test('Kontoauszug mit Status und leerer Info-Spalte: Zurückgebuchtes und Vorgemerktes wird nicht vorausgewählt, steht aber da', async ({ open }) => {
  const { slug, regs } = await setup([['Testa', 'Erfunden'], ['Probo', 'Ausgedacht'], ['Dritta', 'Beispiel']]), [a, b, d] = await regs(), p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen'), sent = posts(p);
  const rows = [['Datum', 'Betrag', 'Währung', 'Verwendungszweck', 'Status', 'Info'], [DE(TAG(-2)), '119,00', 'EUR', a.ref, 'Reversed', ''], [DE(TAG(-2)), '119,00', 'EUR', b.ref, 'Pending', ''], [DE(TAG(-1)), '119,00', 'EUR', d.ref, 'Gebucht', '']];
  await p.locator('#reg-bank').click(); await p.locator('#bank-file').setInputFiles({ name: 'auszug.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.map(r => r.join(';')).join('\r\n'), 'utf8') });
  const exact = p.locator('.card', { has: p.getByRole('heading', { name: 'Passt genau' }) }); await expect(exact.locator('.bank-row')).toHaveCount(1); await expect(exact).toContainText(d.ref); await expect(exact.getByRole('checkbox')).toBeChecked(); await expect(p.locator('.bank-row input:checked')).toHaveCount(1);
  const main = p.locator('main'); await main.locator('details', { hasText: 'Reversed' }).first().evaluate(x => { x.open = true; }).catch(() => {}); await expect(main).toContainText('119,00 · EUR · ' + a.ref + ' · Reversed'); await expect(main).toContainText('119,00 · EUR · ' + b.ref + ' · Pending'); expect(sent).toEqual([]);
});

test('Kontoauszug: nur die saubere Zeile ist vorausgewählt, nicht gezählte Zeilen stehen mit Grund darunter', async ({ open }, info) => {
  const { slug, regs } = await setup([['Testa', 'Erfunden'], ['Probo', 'Ausgedacht']]), [a, b] = await regs();
  const p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen'), sent = posts(p);
  const rows = [['Buchungstag', 'Name Zahlungsbeteiligter', 'Buchungstext', 'Verwendungszweck', 'Betrag', 'Status'],
    [DE(TAG(-1)), 'Testa Erfunden', 'Gutschrift', a.ref + ' Testa Erfunden', '119,00', 'gebucht'],
    [DE(TAG(-1)), 'Probo Ausgedacht', 'Storno Gutschrift', b.ref + ' Probo Ausgedacht', '119,00', 'gebucht'],
    [DE(TAG(-2)), 'Widerspruch Beispiel', 'Gutschrift', 'Zeile mit zwei Zeichen', '-119,00 H', 'gebucht'],
    [DE(TAG(-2)), 'Abbruch Beispiel', 'Gutschrift', 'Abgebrochene Zahlung', '119,00', 'Cancelled']];
  await p.locator('#reg-bank').click();
  await p.locator('#bank-file').setInputFiles({ name: 'auszug.csv', mimeType: 'text/csv', buffer: Buffer.from(rows.map(r => r.join(';')).join('\r\n'), 'utf8') });
  const group = title => p.locator('.card', { has: p.getByRole('heading', { name: title }) }), exact = group('Passt genau'), check = group('Bitte ansehen');
  await expect(exact.locator('.bank-row')).toHaveCount(1); await expect(exact).toContainText(a.ref); await expect(exact.getByRole('checkbox')).toBeChecked();
  await expect(check.locator('.bank-row')).toHaveCount(1); await expect(check).toContainText(b.ref); await expect(check.getByRole('checkbox')).not.toBeChecked();
  await expect(check.locator('.bank-why')).toContainText('Im Auszug steht dazu „Storno Gutschrift“. Prüfe zuerst, ob das Geld wirklich auf dem Konto ist.');
  await expect(p.locator('#bank-foot')).toContainText('in 1 Zahlung'); await expect(p.locator('.bank-row', { hasText: 'Beispiel' })).toHaveCount(2); // beide nur in der zugeklappten Karte
  const left = p.locator('#bank-left'); await expect(left.locator('summary')).toHaveText('Nicht berücksichtigte Zeilen ansehen (2)'); await expect(left.locator('.bank-row').first()).toBeHidden();
  await left.locator('summary').click(); await expect(left.locator('.bank-row')).toHaveCount(2);
  const odd = left.locator('.bank-row', { hasText: 'Widerspruch Beispiel' }), stop = left.locator('.bank-row', { hasText: 'Abbruch Beispiel' });
  await expect(odd).toContainText('Betrag oder Tag nicht eindeutig'); await expect(odd).toContainText('-119,00 H'); await expect(odd).toContainText('Zeile mit zwei Zeichen');
  await expect(stop).toContainText('Storniert oder abgelehnt'); await expect(stop).toContainText('Cancelled'); await expect(stop).toContainText('Abgebrochene Zahlung');
  await clean(p); await shot(p, info, 'auszug');
  expect(sent).toEqual([]); expect((await regs()).map(r => r.paidMs || 0)).toEqual([0, 0]);
});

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
