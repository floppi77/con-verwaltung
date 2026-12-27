// Mit der Tastatur bedienen: Fokus übersteht das Neuzeichnen, „Springe zu …“ lässt sich mit den Pfeilen durchgehen
import { expect, test } from './umgebung.mjs';
const V = '/c/demo/verwaltung';
/** Warten, bis das Element neu gebaut ist (die alte Fassung wird vorher markiert). */
const enterAndRedraw = async (p, el) => {
  await el.focus(); await el.evaluate(e => { e.dataset.old = '1'; });
  await p.keyboard.press('Enter'); await expect(el).not.toHaveAttribute('data-old', '1');
};

test('Filter der Anmeldeliste: Fokus bleibt nach Enter auf dem Knopf', async ({ open }) => {
  const p = await open('admin', V + '#anmeldungen'), chip = p.locator('.reg-filter .fchip', { hasText: 'Platz zugesagt' }).first();
  await enterAndRedraw(p, chip); await expect(chip).toBeFocused(); await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await enterAndRedraw(p, chip); await expect(chip).toBeFocused(); await expect(chip).toHaveAttribute('aria-pressed', 'false');
});

test('Knopf ohne id: Fokus bleibt nach dem Neuzeichnen', async ({ open }) => {
  const p = await open('admin', V + '#anmeldungen'), reload = p.locator('.reg-tools button', { hasText: 'Neu laden' });
  await enterAndRedraw(p, reload); await expect(reload).toBeFocused();
});

test('„Springe zu …“: mit den Pfeilen durch die Treffer und zurück', async ({ open }) => {
  const p = await open('admin', V), input = p.locator('#vw-jump'), hits = p.locator('#vw-jump-res a');
  await input.fill('zimmer'); await expect(hits.nth(1)).toBeVisible();
  await expect(p.locator('#vw-jump-res')).not.toHaveAttribute('role', 'listbox');
  await input.press('ArrowDown'); await expect(hits.first()).toBeFocused();
  await p.keyboard.press('ArrowDown'); await expect(hits.nth(1)).toBeFocused();
  await p.keyboard.press('ArrowUp'); await expect(hits.first()).toBeFocused();
  await p.keyboard.press('ArrowUp'); await expect(input).toBeFocused();
  await input.press('ArrowDown'); await p.keyboard.press('Escape'); await expect(input).toBeFocused(); await expect(input).toHaveValue('zimmer');
  const first = await hits.first().getAttribute('href'); await input.press('Enter'); await expect(p).toHaveURL(new RegExp(first + '$'));
});
