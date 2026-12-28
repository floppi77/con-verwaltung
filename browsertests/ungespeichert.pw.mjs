// Rückfrage bei ungespeicherten Änderungen: Menü, Zurück-Taste, andere Seite; Verwaltung (gemeinsame Leiste) und Einstellungen (Karte mit eigenem „Speichern“).
import { expect, test } from './umgebung.mjs';

const pop = p => p.locator('dialog.leave-pop');
const goto = (p, hash) => p.evaluate(h => { location.hash = h; }, hash);

test('Verwaltung: Zurück, ohne Speichern, Speichern', async ({ open }) => {
  const p = await open('admin', '/c/demo/verwaltung#essen');
  const f = p.locator('main input[inputmode=decimal]').first(); await f.waitFor(); const alt = await f.inputValue();
  await goto(p, '#texte'); await expect(p.locator('.vw-head h2')).toHaveText('Texte'); // nichts geändert: keine Frage
  await expect(pop(p)).toHaveCount(0);
  await goto(p, '#essen'); await f.waitFor();

  await f.fill('77,00'); await f.blur(); await expect(p.locator('#savebar')).toBeVisible();
  await goto(p, '#texte'); await expect(pop(p)).toBeVisible(); await expect(pop(p)).toContainText('Änderungen: ');
  await pop(p).getByRole('button', { name: 'Zurück' }).click(); await expect(pop(p)).toHaveCount(0);
  await expect(p).toHaveURL(/#essen$/); await expect(f).toHaveValue('77,00');

  await goto(p, '#texte'); await pop(p).getByRole('button', { name: 'Ohne Speichern weiter' }).click();
  await expect(p).toHaveURL(/#texte$/); await expect(p.locator('#savebar')).toBeHidden();
  await goto(p, '#essen'); await expect(f).toHaveValue(alt);

  await f.fill('78,00'); await f.blur(); await goto(p, '#texte'); await pop(p).getByRole('button', { name: 'Speichern und weiter' }).click();
  await expect(p).toHaveURL(/#texte$/); await p.reload(); await goto(p, '#essen'); await expect(f).toHaveValue('78,00');
  await f.fill(alt); await f.blur(); await p.locator('#save').click(); await expect(p.locator('#savebar')).toBeHidden();
});

test('Verwaltung: ungültige Eingabe bleibt stehen, Verweis auf andere Seite fragt', async ({ open }) => {
  const p = await open('admin', '/c/demo/verwaltung#essen');
  const f = p.locator('main input[inputmode=decimal]').first(); await f.waitFor();
  await f.fill('abc'); await f.blur(); await goto(p, '#texte'); await pop(p).getByRole('button', { name: 'Speichern und weiter' }).click(); await expect(pop(p)).toHaveCount(0);
  await expect(p).toHaveURL(/#essen$/); await expect(f).toHaveValue('abc');
  await p.locator('a[href="/c/demo"]').first().evaluate(a => a.click()); await expect(pop(p)).toBeVisible();
  await pop(p).getByRole('button', { name: 'Ohne Speichern weiter' }).click(); await expect(p).toHaveURL(/\/c\/demo$/);
});

test('Einstellungen: Karte mit eigenem Speichern', async ({ open }) => {
  const p = await open('admin', '/#/einstellungen/allgemein');
  const f = p.locator('.set-body input[type=text]').first(); await f.waitFor(); const alt = await f.inputValue();
  await f.fill(alt + ' X'); await goto(p, '#/einstellungen/sprache'); await expect(pop(p)).toBeVisible();
  await pop(p).getByRole('button', { name: 'Zurück' }).click(); await expect(pop(p)).toHaveCount(0); await expect(f).toHaveValue(alt + ' X');
  await goto(p, '#/'); await pop(p).getByRole('button', { name: 'Ohne Speichern weiter' }).click(); await expect(p).toHaveURL(/#\/$/);
  await goto(p, '#/einstellungen/allgemein'); await expect(f).toHaveValue(alt);
});
