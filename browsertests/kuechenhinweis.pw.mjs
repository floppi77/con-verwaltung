// Hinweis der Küche: in der Verwaltung eintragen, auf der Anmeldeseite zwischen Ernährung und Allergien, als reiner Text.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const TEXT = 'Wir kochen vegetarisch und vegan.\nGlutenfrei geht nach Absprache.\n<img src=x onerror="window.boese=1"> Spuren von Nüssen: Donaudampfschifffahrtsgesellschaftskapitänsmützenhalterungen.';
async function eigene(kitchenNote) {
  const slug = 'kh-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/';
  await api('cons', { name: 'Küchen-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin());
  await api(c + 'orga/anmeldung/einstellungen', { enabled: true, privacyOff: true, overnight: false, dayGuests: true, prices: { dayGuest: 1000, dayGuestMeals: 2200 },
    meals: { offered: true, dayGuests: 'optional', veg: true, vegan: true, ...(kitchenNote === undefined ? {} : { kitchenNote }) } }, admin());
  return { slug, c };
}
const weiter = p => p.locator('.reg-next:visible').click();
/** Zwei Personen bis zum Schritt „Essen“. */
async function zumEssen(p) {
  await p.locator('[data-k=email]').fill('a@example.org'); await p.locator('[data-k=first]').first().fill('Anna'); await p.locator('[data-k=last]').first().fill('Beispiel');
  await p.getByRole('button', { name: /Begleitperson hinzufügen|Add a companion|Add companion/ }).click(); await p.locator('[data-k=first]').nth(1).fill('Ben'); await p.locator('[data-k=last]').nth(1).fill('Beispiel');
  for (let i = 0; i < 3 && !await p.locator('.person textarea').first().isVisible(); i++) await weiter(p);
  await expect(p.locator('.person textarea').first()).toBeVisible();
}
const shot = async (p, info, name) => {
  if (!['chrome-pc', 'chrome-handy'].includes(info.project.name)) return;
  for (const scheme of ['light', 'dark']) { await p.emulateMedia({ colorScheme: scheme }); await p.screenshot({ path: '/tmp/claude-1000/s/012718925719/scratchpad/n/kh-' + name + '-' + info.project.name.slice(7) + '-' + scheme + '.png', fullPage: true }); }
  await p.emulateMedia({ colorScheme: 'light' });
};

test('Anmeldeseite: nach der Ernährung, vor den Allergien, reiner Text, zweite Person eingeklappt', async ({ open }, info) => {
  const { slug } = await eigene(TEXT), p = await open('gast', '/c/' + slug + '/anmeldung'); await zumEssen(p);
  const a = p.locator('.person').nth(0), b = p.locator('.person').nth(1);
  await expect(a.locator('div.reg-kn b')).toHaveText('Hinweis der Küche'); await expect(a.locator('div.reg-kn p')).toHaveText(TEXT, { useInnerText: true });
  await expect(a.locator('div.reg-kn p')).toHaveAttribute('translate', 'no'); await expect(p.locator('.reg-kn img')).toHaveCount(0); expect(await p.evaluate(() => window.boese)).toBeUndefined();
  const top = async l => (await l.boundingBox()).y;
  expect(await top(a.getByRole('radiogroup', { name: /Ernährung/ }))).toBeLessThan(await top(a.locator('.reg-kn')));
  expect(await top(a.locator('.reg-kn'))).toBeLessThan(await top(a.locator('textarea')));
  await expect(b.locator('details.reg-kn summary')).toHaveText('Hinweis der Küche'); await expect(b.locator('details.reg-kn p')).toBeHidden(); expect(await b.locator('.reg-kn summary').evaluate(e => getComputedStyle(e, '::before').content)).toContain('›');
  await expect(p.locator('.reg-al')).toBeVisible(); await clean(p); await shot(p, info, 'anmeldung');
  await b.locator('.reg-kn summary').click(); await expect(b.locator('.reg-kn p')).toBeVisible(); await clean(p);
  const view = p.viewportSize(); await p.setViewportSize({ width: 320, height: 667 }); await clean(p); await p.setViewportSize(view);
});

test('Ohne Text erscheint nichts', async ({ open }) => {
  const { slug } = await eigene(), p = await open('gast', '/c/' + slug + '/anmeldung'); await zumEssen(p);
  await expect(p.locator('.reg-kn')).toHaveCount(0); await expect(p.locator('body')).not.toContainText('Hinweis der Küche');
});

test('Verwaltung: eintragen, speichern, abschalten; englische Seite', async ({ open }, info) => {
  const { slug, c } = await eigene(), v = await open('admin', '/c/' + slug + '/verwaltung#essen'), feld = v.getByLabel('Hinweis der Küche');
  await expect(feld).toHaveAttribute('maxlength', '600'); await feld.fill('Glutenfrei geht nach Absprache.\nKeine Nüsse garantiert.');
  await v.locator('#save').click(); await expect(v.locator('#savebar')).toBeHidden();
  expect((await api(c + 'anmeldung')).meals.kitchenNote).toBe('Glutenfrei geht nach Absprache.\nKeine Nüsse garantiert.');
  await clean(v); await shot(v, info, 'verwaltung');
  const view = v.viewportSize(); await v.setViewportSize({ width: 320, height: 667 }); await clean(v); await v.setViewportSize(view);
  await v.getByRole('switch', { name: /Verpflegung anbieten/ }).click(); await expect(feld).toHaveCount(0);
  const en = await open('gast', '/c/' + slug + '/anmeldung', { lang: 'en' }); await zumEssen(en);
  await expect(en.locator('div.reg-kn b')).toHaveText('Note from the kitchen'); await expect(en.locator('div.reg-kn p')).toHaveText('Glutenfrei geht nach Absprache.\nKeine Nüsse garantiert.', { useInnerText: true });
});
