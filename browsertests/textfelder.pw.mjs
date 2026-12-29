// Anfasser unter großen Textfeldern; „Pauschalreise“ und „Einladungstext“ als einklappbare Karten
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const neu = async () => { const slug = 'felder-' + Math.random().toString(36).slice(2, 9); await api('cons', { name: 'Felder-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin()); return slug; };
const height = l => l.evaluate(e => e.offsetHeight);
const bar = t => t.locator('xpath=ancestor-or-self::*[self::textarea or contains(@class,"hl-wrap")][last()]/following-sibling::*[1]');
const drag = async (p, b, dy) => { await b.scrollIntoViewIfNeeded(); await b.evaluate(e => e.scrollIntoView({ block: 'center' })); const r = await b.boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x, y + dy, { steps: 4 }); await p.mouse.up(); };
const shot = async (p, name) => { if (process.env.BILD) await p.screenshot({ path: process.env.BILD + name + '-' + test.info().project.name + '.png' }); };

test('Anfasser: ziehen, Tasten, Doppelklick; Höhe übersteht das Neuzeichnen, Markierung bleibt deckungsgleich', async ({ open }) => {
  const slug = await neu(); const { settings } = await api('c/' + slug + '/orga/anmeldung', undefined, admin());
  await api('c/' + slug + '/orga/anmeldung/einstellungen', { ...settings, privacyText: 'Verantwortlich: [Name eintragen]\n' + 'Zeile\n'.repeat(30) }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#texte'), t = p.locator('#feld-datenschutz textarea'), b = bar(t);
  await p.waitForLoadState('networkidle'); await t.waitFor(); await expect(b).toHaveAttribute('role', 'separator'); await expect(b).toHaveAttribute('aria-label', 'Feld vergrößern oder verkleinern');
  await expect.poll(() => height(t)).toBeGreaterThan(100); const base = await height(t); await expect.poll(async () => (await b.boundingBox())?.height).toBeGreaterThanOrEqual(p.viewportSize().width < 900 ? 24 : 16);
  await drag(p, b, 100); await expect.poll(() => height(t)).toBeGreaterThan(base + 80);
  const same = () => t.evaluate(e => e.offsetHeight - e.parentElement.querySelector('.hl-back').offsetHeight);
  await expect.poll(same).toBe(0); await shot(p, 'gezogen');
  await drag(p, b, -2000); await expect.poll(() => height(t)).toBe(base); // nie kleiner als am Anfang
  await b.focus(); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); expect(await height(t)).toBe(base + 48); await expect(b).toHaveAttribute('aria-valuenow', String(base + 48));
  await p.keyboard.press('ArrowUp'); expect(await height(t)).toBe(base + 24);
  await p.keyboard.press('Enter'); const all = await height(t); expect(all).toBeGreaterThan(base + 24); expect(await t.evaluate(e => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
  await b.dblclick(); await expect.poll(() => height(t)).toBe(base); await b.dblclick(); await expect.poll(() => height(t)).toBe(all); await expect.poll(same).toBe(0);
  await clean(p);
  await p.evaluate(() => { location.hash = '#rechtliches'; }); await p.locator('[data-fold=travel]').waitFor();
  await p.evaluate(() => { location.hash = '#texte'; }); await expect.poll(() => height(t)).toBe(all); await expect.poll(same).toBe(0);
  await expect(p.locator('.anfasser')).toHaveCount(await p.locator('textarea.has-anfasser').count());
});

test('Pauschalreise: zugeklappt mit „Noch offen“, Kopf folgt der Wahl, Zustand bleibt', async ({ open }) => {
  const slug = await neu(), p = await open('admin', '/c/' + slug + '/verwaltung#rechtliches'), card = p.locator('[data-fold=travel]'), head = card.locator('summary').first();
  await head.waitFor(); await expect(card).not.toHaveAttribute('open'); await expect(head).toContainText('Noch offen'); await expect(head).toContainText('Rechtsberatung empfohlen'); await clean(p); await shot(p, 'reise-zu');
  await head.click(); await card.locator('label', { hasText: 'Keine Pauschalreise' }).click(); await expect(head).toContainText('Keine Pauschalreise'); await expect(head).not.toContainText('Noch offen'); await expect(card).toHaveAttribute('open');
  await card.locator('.seg label', { hasText: /^Pauschalreise$/ }).click(); await expect(head).toContainText('Angaben fehlen'); await clean(p); await shot(p, 'reise-ja');
  await p.getByRole('button', { name: 'Verwerfen' }).click(); await expect(head).toContainText('Noch offen'); // Kopf folgt dem Entwurf
  await p.reload(); await head.waitFor(); await expect(card).toHaveAttribute('open'); await head.click(); await expect.poll(() => p.evaluate(() => localStorage.getItem('cv.vwKlapp') || '')).not.toContain('travel');
  await p.reload(); await head.waitFor(); await expect(card).not.toHaveAttribute('open');
});

test('Einladungstext: zu und auf, fehlender Text klappt die Karte beim Verschicken auf', async ({ open }) => {
  const slug = await neu(), p = await open('admin', '/c/' + slug + '/verwaltung#einladungen'), card = p.locator('[data-fold=invText]'), head = card.locator('summary').first();
  await head.waitFor(); await expect(card).not.toHaveAttribute('open'); await expect(head).toContainText('Standardtext'); await clean(p); await shot(p, 'einladung-zu');
  await head.click(); const text = card.locator('textarea'); await text.fill(''); await expect(head).toContainText('Noch nicht versandfertig'); await expect(bar(text)).toHaveClass('anfasser'); await shot(p, 'einladung-leer');
  await head.click(); await expect(card).not.toHaveAttribute('open');
  await p.getByRole('textbox', { name: 'E-Mail-Adressen', exact: true }).fill('anna@example.org'); await p.getByRole('button', { name: 'Per Mail einladen' }).click();
  await expect(p.locator('.toast')).toContainText('Einladungstext'); await expect(card).toHaveAttribute('open'); await expect(text).toBeFocused(); await clean(p);
});
