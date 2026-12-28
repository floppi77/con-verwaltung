// Rechtsform und Steuern (Land & Recht, Assistent), „Gewinn & Verlust“ für eine Con, Schalter „Bezahlt“ und Beträge von 0 €.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

test('Rechtsform: Vorschläge folgen der Wahl, Schutz abschalten ist nie vorangehakt', async ({ open }) => {
  const p = await open('admin', '/#/einstellungen/land'), box = p.locator('#rechtsform'); await box.waitFor();
  await box.locator('#rf-form').selectOption('privat');
  await expect(box.locator('[data-vorschlag=datenschutz]')).not.toBeChecked(); await expect(box.locator('#rf-steuer')).toHaveCount(0);
  await box.locator('#rf-form').selectOption('verein'); await expect(box).toContainText('§ 54 Abs. 2 BGB');
  await box.locator('#rf-steuer').selectOption('regel'); await expect(box).toContainText('Rechnungen mit Steuer');
  await expect(box).toContainText('keine Rechts- oder Steuerberatung'); await clean(p);
});

test('Rechtsform steht auch im Einrichtungsassistenten, deutsch und englisch', async ({ open }) => {
  for (const lang of ['de', 'en']) {
    const p = await open('admin', '/#/', { lang }); await p.evaluate(() => { sessionStorage.setItem('cv.wiz', '1'); location.hash = '#/einrichtung'; });
    const box = p.locator('#rechtsform'); await box.waitFor(); await box.locator('#rf-form').selectOption('gbr'); await expect(box).toContainText(lang === 'de' ? '§ 721 BGB' : 'personally liable');
    if (process.env.BILD) await p.screenshot({ path: process.env.BILD + '-' + lang + '-' + test.info().project.name + '.png', fullPage: true });
    await clean(p);
  }
});

test('Gewinn & Verlust: eine Con wählen, beim Einnahmenüberschuss bleibt das Jahr', async ({ open }) => {
  const p = await open('admin', '/#/einstellungen/guv'), pick = p.locator('.gv-pick'); await pick.locator('label', { hasText: 'Eine Con' }).click();
  await p.locator('#gv-con').selectOption({ label: await p.locator('#gv-con option', { hasText: 'Demo-Con (Vorjahr)' }).innerText() });
  await expect(p.locator('.gv-hero')).toBeVisible(); await expect(pick).toContainText('Fürs Finanzamt zählt weiter das Jahr'); await clean(p);
  await pick.locator('label', { hasText: 'Einnahmenüberschuss' }).click(); await expect(p.locator('#gv-con')).toHaveCount(0); await expect(p.locator('.gv-when b')).toHaveText(/^20\d\d$/);
});

test('Betrag 0 €: Kasten rechnet nach, „Bezahlt“ bleibt auch bei langem Tippen an', async ({ open }) => {
  const slug = 'null-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/', t = admin();
  await api('cons', { name: 'Null-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, t);
  const cfg = { enabled: true, admission: 'auto', refPrefix: 'N', privacyText: 'D', dayGuests: true, overnight: false, meals: { offered: false } };
  await api(c + 'orga/anmeldung/einstellungen', { ...cfg, prices: { dayGuest: 0 } }, t);
  await api(c + 'anmeldung', { email: 'null@example.invalid', inviteOk: false, persons: [{ firstName: 'Nora', lastName: 'Null', stay: 'day', days: [TAG(40)] }] });
  await api(c + 'orga/anmeldung/einstellungen', { ...cfg, prices: { dayGuest: 2500 } }, t);
  const p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen'); p.on('dialog', d => d.accept());
  const box = p.locator('#unpriced'); await expect(box).toContainText('Eine Anmeldung hat den Betrag'); await clean(p);
  await box.getByRole('button', { name: 'Mit jetzigen Preisen nachrechnen' }).click(); await expect(box).toHaveCount(0);
  const reg = async () => (await api(c + 'orga/anmeldung/liste', undefined, t)).registrations[0]; expect((await reg()).due ?? (await reg()).amount).toBe(2500);
  await p.getByText('Nora Null').first().click(); const sw = p.getByRole('switch', { name: 'Bezahlt' }); await sw.scrollIntoViewIfNeeded();
  const b = await sw.boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down(); await p.waitForTimeout(450); await p.mouse.up();
  await expect(sw).toBeChecked(); await expect.poll(async () => !!(await reg()).paidMs).toBe(true); await p.waitForTimeout(600); await expect(sw).toBeChecked();
});

test('Land & Recht: Hinweis „ungeprüft“ gilt für alles, nicht nur für die Liste', async ({ open }) => {
  for (const [lang, all, part] of [['de', /Alle Vorlagen, Voreinstellungen und Vorschläge der App sind rechtlich ungeprüft, auch zu Themen, die hier nicht stehen/, 'Die Liste ist nicht vollständig'], ['en', /All templates, defaults and suggestions in the app are legally unchecked/, 'This list is not complete']]) {
    const p = await open('admin', '/#/einstellungen/land', { lang }), card = p.locator('.card', { has: p.locator('.law-points') });
    await expect(card.locator('.note.warn')).toHaveText(all); await expect(card).toContainText(part);
  }
});
