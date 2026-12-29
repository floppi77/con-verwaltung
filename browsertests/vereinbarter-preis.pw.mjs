// Neue Preisliste: Wer schon angemeldet ist, behält seinen Preis, solange die Buchung dieselbe bleibt. Dazu der Widerspruch zwischen Steuerstatus und Auswertung.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const shot = async (p, info, name) => { if (process.env.CV_SHOTS) await p.screenshot({ path: process.env.CV_SHOTS + '/vp-' + name + '-' + info.project.name + '.png', fullPage: true }); };

test('Preis gestiegen: Name berichtigen kostet nichts, ein zusätzlicher Tag schon', async ({ open }, info) => {
  const slug = 'vp-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/', set = dayGuest => api(c + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'VP', privacyOff: true, dayGuests: true, prices: { dayGuest } }, admin());
  await api('cons', { name: 'Preis-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin()); await set(11900);
  const { token } = await api(c + 'anmeldung', { email: 'testa@example.invalid', inviteOk: false, persons: [{ firstName: 'Testa', lastName: 'Erfunden', stay: 'day', days: [TAG(40)] }] });
  const betrag = async () => (await api(c + 'orga/anmeldung/liste', undefined, admin())).registrations[0].amount;
  await set(15000); expect(await betrag()).toBe(11900);
  const p = await open('neu', '/c/' + slug + '/anmeldung#t=' + token), weiter = async () => { for (let i = 0; i < 4 && await p.locator('.reg-next:visible').count(); i++) await p.locator('.reg-next').click(); };
  await expect(p.locator('.cost').first()).toContainText('119,00');
  await p.getByRole('button', { name: 'Anmeldung ändern' }).click(); await p.locator('[data-k=last]').first().fill('Berichtigt'); await weiter();
  await expect(p.locator('#cost .sum')).toContainText('119,00'); await expect(p.locator('.reg-go')).toHaveText('Änderungen speichern'); await clean(p); await shot(p, info, 'gleich');
  await p.locator('.reg-go').click(); await expect(p.locator('main')).toContainText('Berichtigt'); expect(await betrag()).toBe(11900);
  // Ein Tag mehr ist eine neue Buchung: Es gelten die jetzigen Preise, und der Knopf sagt es
  await p.getByRole('button', { name: 'Anmeldung ändern' }).click(); await p.locator('.reg-next').click();
  await p.locator('.person .days input').nth(1).check(); await weiter();
  await expect(p.locator('#cost .sum')).toContainText('300,00'); await expect(p.locator('.reg-go')).toHaveText('Zahlungspflichtig ändern'); await shot(p, info, 'neu');
  await p.locator('.reg-go').click(); await expect(p.getByRole('button', { name: 'Anmeldung ändern' })).toBeVisible(); await expect(p.locator('.cost').first()).toContainText('300,00'); expect(await betrag()).toBe(30000);
});

test('Gewinnrechnung: Widerspruch zum Steuerstatus steht als Warnung oben', async ({ open }, info) => {
  const p = await open('admin', '/#/einstellungen/guv');
  for (const [kind, text] of [['tax', 'dass du keine Umsatzsteuer ausweist'], ['none', 'dass du Umsatzsteuer ausweist']]) {
    await p.route('**/api/admin/euer?*', async r => { const x = await r.fetch(), b = await x.json(); await r.fulfill({ response: x, json: { ...b, clash: { kind, cons: ['Demo-Con', 'Spieletag'] } } }); });
    await p.reload(); await p.getByText('Einnahmenüberschuss (EÜR)').first().click(); const w = p.locator('#eu-widerspruch'); await expect(w).toContainText(text); await expect(w).toContainText('„Demo-Con“, „Spieletag“'); await clean(p); await shot(p, info, 'widerspruch-' + kind); await p.unroute('**/api/admin/euer?*');
  }
});
