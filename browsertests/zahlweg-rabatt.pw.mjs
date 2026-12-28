// Rabatt je Zahlungsweg und Kartenzahlung: in der Verwaltung einstellen, anmelden, ändern – der Betrag auf dem Bildschirm ist immer der gespeicherte.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const cent = t => Math.round(Number(t.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.')) * 100);
async function eigene(x = {}) {
  const slug = 'rab-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/';
  await api('cons', { name: 'Rabatt-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin());
  await api(c + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'RAB', privacyOff: true, overnight: false, dayGuests: true, admission: 'auto', meals: { offered: false }, prices: { dayGuest: 3333 },
    payTransfer: true, payHolder: 'Spieleverein', payIban: 'DE89 3704 0044 0532 0130 00', payPaypal: true, paypalTo: 'MeinVerein', payByCard: true, cardLink: 'https://buy.stripe.com/test_abc', ...x }, admin());
  return { slug, c };
}
const weiter = p => p.locator('.reg-next:visible').click();
/** Bis zum letzten Schritt: zwei Personen, die zweite nur an einem Tag. */
async function ausfuellen(p, mail) {
  await p.locator('[data-k=email]').fill(mail); await p.locator('[data-k=first]').first().fill('Anna'); await p.locator('[data-k=last]').first().fill('Beispiel');
  await p.getByRole('button', { name: /Begleitperson hinzufügen/ }).click(); await p.locator('[data-k=first]').nth(1).fill('Ben'); await p.locator('[data-k=last]').nth(1).fill('Beispiel');
  await weiter(p); await p.locator('.person').nth(1).locator('.days input').first().uncheck();
  for (let i = 0; i < 3 && await p.locator('.reg-next:visible').count(); i++) await weiter(p);
  await expect(p.locator('#cost')).toBeVisible();
}

test('Rabatt und Karte einstellen: speichert, prüft am Feld, zieht beim Umbenennen mit', async ({ open }) => {
  const { slug, c } = await eigene({ payPaypal: false, payByCard: false, cardLink: '' }), p = await open('admin', '/c/' + slug + '/verwaltung#zahlung'), way = k => p.locator('.way[data-rule=' + k + ']').getByRole('switch').first(), dis = k => p.locator('[data-rule="discount:' + k + '"]');
  const save = async () => { await p.locator('#save').click(); await expect(p.locator('#savebar')).toBeHidden(); return (await api(c + 'orga/anmeldung', undefined, admin())).settings.wayDiscounts; };
  await dis('transfer').fill('2,5'); await clean(p); expect(await save()).toEqual({ transfer: { kind: 'percent', amount: 250 } });
  await dis('transfer').fill('60'); await expect(p.locator('body')).toContainText('höchstens 50 %'); await dis('transfer').fill('drei'); await expect(p.locator('body')).toContainText('Rabatt: bitte eine Zahl'); await dis('transfer').fill('');
  await way('payByCard').click(); await p.locator('[data-rule=cardLink]').fill('https://pay.example/x'); await expect(p.locator('.way[data-rule=payByCard]')).toContainText('Bei diesem Anbieter geben Teilnehmende den Betrag selbst ein.');
  await p.locator('[data-rule=cardLink]').fill('https://buy.stripe.com/test_abc'); await expect(p.locator('.way[data-rule=payByCard]')).toContainText('frei wählbarem Betrag'); await expect(p.locator('.ref-ex[role=status]')).toHaveText('Als Zahlungsart steht dort: Überweisung oder Karte');
  await way('payOther').click(); await p.locator('.way-o .way-dis input').fill('5'); await p.locator('[data-rule="other:0:name"]').pressSequentially('Bar'); await expect(p.locator('[data-rule="discount:other:Bar"]')).toHaveValue('5'); await p.locator('[data-rule="other:0:info"]').fill('am Einlass'); await clean(p); await save(); await expect(p.locator('.way[data-rule=payOther] .way-dis')).toBeVisible();
  await p.locator('.way[data-rule=payOther] [data-rule="discount:other:Bar"]').fill('1,50'); await p.locator('.way[data-rule=payOther] .way-dis select').selectOption('fixed'); expect(await save()).toEqual({ 'other:Bar': { kind: 'fixed', amount: 150 } });
  await p.locator('[data-rule="other:0:name"]').fill('Bar vor Ort'); expect(await save()).toEqual({ 'other:Bar vor Ort': { kind: 'fixed', amount: 150 } });
  expect((await api(c + 'anmeldung')).payChoice.map(w => [w.key, w.discount?.amount || 0])).toEqual([['transfer', 0], ['card', 0], ['other:Bar vor Ort', 150]]);
});
for (const [name, wayDiscounts, soll] of [['Prozent', { transfer: { kind: 'percent', amount: 333 } }, 3 * 3333 + 2 * 3333 - 333 - 222], ['fester Betrag', { transfer: { kind: 'fixed', amount: 750 } }, 5 * 3333 - 750]])
  test('Anmelden mit Rabatt (' + name + '): Betrag im Formular, danach und in der Datenbank gleich; ändern bis zur Zahlung', async ({ open }) => {
    const { slug, c } = await eigene({ wayDiscounts }), p = await open('gast', '/c/' + slug + '/anmeldung'), mail = 'anna-' + slug + '@example.org', sum = async () => cent(await p.locator('#cost .sum span').last().textContent()), db = async () => (await api(c + 'orga/anmeldung/liste', undefined, admin())).registrations.find(r => r.email === mail);
    p.setDefaultTimeout(8000); await ausfuellen(p, mail); expect(await sum()).toBe(5 * 3333); await expect(p.locator('#cost-sum')).toContainText('Zahlungsart noch wählen'); await clean(p);
    await p.getByText('Nein', { exact: true }).last().click(); await p.locator('.reg-go').click(); await expect(p.locator('#pay-choice .f').first()).toContainText(/fehlt|wählen/i); // ohne Wahl geht nichts raus
    await p.getByRole('radio', { name: /PayPal/ }).check(); expect(await sum()).toBe(5 * 3333); await p.getByRole('radio', { name: /Überweisung/ }).check(); expect(await sum()).toBe(soll); await expect(p.locator('#cost')).toContainText('Rabatt: Überweisung'); await clean(p);
    await p.locator('.reg-go').click(); await expect(p.locator('.banner.ok')).toBeVisible(); expect(await db()).toMatchObject({ amount: soll, payWay: 'transfer' }); expect(cent(await p.locator('.cost .sum span').last().textContent())).toBe(soll);
    await expect(p.locator('main')).toContainText('Zahlungsart: Überweisung'); await expect(p.locator('.pay')).toContainText('IBAN'); await expect(p.locator('.pay')).not.toContainText('PayPal'); await clean(p);
    // Karte: voller Preis, Link mit Betrag und Nummer
    await p.getByRole('button', { name: 'Anmeldung ändern' }).click(); for (let i = 0; i < 3 && await p.locator('.reg-next:visible').count(); i++) await weiter(p);
    await p.getByRole('radio', { name: /Karte/ }).check(); await expect(p.locator('.reg-go')).toHaveText('Zahlungspflichtig ändern'); await p.locator('.reg-go').click(); await expect(p.getByRole('link', { name: 'Mit Karte bezahlen' })).toHaveAttribute('href', /^https:\/\/buy\.stripe\.com\/test_abc\?prefilled_amount=16665&client_reference_id=RAB-0001$/);
    const r = await db(); expect(r).toMatchObject({ amount: 5 * 3333, payWay: 'card' }); await clean(p);
    // Admin stellt zurück, bezahlt: Die Wahl steht fest
    const v = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen'); await v.locator('.reg-row[data-id="' + r.id + '"] summary').first().click(); await v.getByRole('button', { name: /bearbeiten/i }).first().click();
    const d = v.locator('dialog'); await d.getByLabel('Zahlungsart').selectOption('transfer'); await expect(d.locator('.bk-changes')).toContainText('Zahlungsart: Karte → Überweisung'); await clean(v); await d.getByRole('button', { name: 'Nur speichern' }).click(); await expect(d).toHaveCount(0); expect((await db()).amount).toBe(soll);
    await api(c + 'orga/anmeldung/reg/' + r.id, { paid: true }, admin()); await p.reload(); await expect(p.locator('main')).toContainText('Zahlung ist eingegangen'); await p.getByRole('button', { name: 'Anmeldung ändern' }).click(); await expect(p.locator('#pay-choice')).toHaveCount(0);
  });
test('Englisch: Zahlungsart, Rabatt und Karte ohne deutsche Reste', async ({ open }) => {
  const { slug } = await eigene({ wayDiscounts: { transfer: { kind: 'percent', amount: 250 } } }), v = await open('admin', '/c/' + slug + '/verwaltung#zahlung', { lang: 'en' });
  await expect(v.locator('.pay-ways')).toContainText('Discount for this method'); await expect(v.locator('.pay-ways')).not.toContainText(/Rabatt|Zahlungslink|Anbieter/); await clean(v);
});
