// Vorlagen: über „⋯“ auf der Startseite sichern, in der Verwaltung ansehen, vergleichen und löschen
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const setUp = async () => {
  const id = Math.random().toString(36).slice(2, 8), a = 'vl-a-' + id, b = 'vl-b-' + id;
  await api('cons', { name: 'Vorlagen-Con ' + id, slug: a, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin());
  await api('cons', { name: 'Kurze Con ' + id, slug: b, firstDay: TAG(80), lastDay: TAG(81), startTime: '14:00', endTime: '13:00', status: 'draft' }, admin());
  await api('c/' + a + '/orga/anmeldung/einstellungen', { opensAt: TAG(1) + ' 10:00', closesAt: TAG(26) + ' 23:59', infoText: 'Bringt Spiele mit.\n' + 'Ein langer Infotext. '.repeat(20), prices: { night: 3500 } }, admin());
  return { id, a, b };
};

test('Vorlagen: sichern, vergleichen, löschen', async ({ open }) => {
  const { id, a, b } = await setUp(), name = 'Stand ' + id;
  // Startseite: „⋯“ der Con-Karte
  const home = await open('admin', '/');
  home.on('dialog', d => d.type() === 'prompt' ? d.accept(name) : d.accept());
  await home.getByRole('button', { name: 'Weitere Aktionen für Vorlagen-Con ' + id }).click();
  await clean(home);
  await home.getByRole('menuitem', { name: 'Als Vorlage sichern' }).click();
  await expect(home.locator('.toast')).toContainText('Als Vorlage gesichert.');

  // Ort & Zeitraum: nur noch der Hinweis mit Link
  const p = await open('admin', '/c/' + a + '/verwaltung#con');
  await expect(p.getByRole('link', { name: 'Con › Vorlagen' })).toBeVisible();
  await expect(p.getByRole('button', { name: 'Als Vorlage sichern' })).toHaveCount(0);
  await p.getByRole('link', { name: 'Con › Vorlagen' }).click();
  const item = p.locator('.vg-item').filter({ hasText: name });
  await expect(item).toContainText('Aus „Vorlagen-Con ' + id + '“'); await expect(item).toContainText('3 Tage');

  // gleicher Name: Rückfrage, dann überschrieben
  const asked = [];
  p.on('dialog', d => { asked.push(d.message()); d.type() === 'prompt' ? d.accept(name) : d.accept(); });
  await p.getByRole('button', { name: 'Diese Con als Vorlage sichern' }).click();
  await expect(p.locator('#toast')).toContainText('Vorlage aktualisiert.');
  expect(asked.join('|')).toContain('gibt es schon');

  // ohne Unterschied: Vorlage gegen dieselbe Con; mit Unterschied: gegen die kurze Con
  const left = p.getByLabel('Erste Auswahl'), right = p.getByLabel('Zweite Auswahl');
  await left.selectOption({ label: await left.locator('option', { hasText: name }).textContent() });
  await right.selectOption(a);
  await expect(p.getByText('Keine Unterschiede zwischen')).toBeVisible(); await clean(p);
  await right.selectOption(b); await expect(p.getByText('Keine Unterschiede zwischen')).toHaveCount(0);
  await expect(p.locator('.vg-group').first()).toBeVisible();
  await p.locator('.vg-group').evaluateAll(l => l.forEach(d => { d.open = true; }));
  // Auswahl tauschen: Seiten wechseln, der Vergleich läuft neu
  const was = await left.inputValue(); await p.getByRole('button', { name: 'Auswahl tauschen' }).click(); await expect(right).toHaveValue(was); await expect(left).toHaveValue(b);
  await expect(p.locator('.vg-group').first()).toBeVisible(); await p.locator('.vg-group').evaluateAll(l => l.forEach(d => { d.open = true; }));
  await expect(p.locator('.vg-group', { hasText: 'Allgemeines' })).toContainText('3 Tage');
  await expect(p.locator('.vg-group', { hasText: 'Preise & Zahlung' })).toContainText('35,00');
  await p.locator('.vg-tbl summary').first().click(); await expect(p.locator('.vg-text').first()).toContainText('Ein langer Infotext.');
  await clean(p);

  // Löschen
  await item.getByRole('button', { name: 'Vorlage „' + name + '“ löschen' }).click();
  await expect(p.locator('#toast')).toContainText('Vorlage gelöscht.'); await expect(item).toHaveCount(0); await clean(p);
});

// Bilder zum Ansehen: BILD=<Pfad-Anfang> (nur am PC)
test('Vorlagen: Bilder', async ({ open }) => {
  test.skip(!process.env.BILD || test.info().project.name !== 'chrome-pc');
  const { id, a, b } = await setUp();
  await api('c/' + a + '/orga/vorlage', { name: 'Stand ' + id }, admin());
  const shots = [['pc-hell', { view: { viewport: { width: 1200, height: 900 } } }], ['handy', { view: { viewport: { width: 390, height: 844 } } }], ['handy320', { view: { viewport: { width: 320, height: 700 } } }],
    ['dunkel', { view: { viewport: { width: 1200, height: 900 }, colorScheme: 'dark' } }], ['englisch', { view: { viewport: { width: 1200, height: 900 } }, lang: 'en' }]];
  for (const [n, o] of shots) {
    const p = await open('admin', '/c/' + a + '/verwaltung#vorlagen', o);
    await p.locator('.vg-picks select').nth(1).selectOption(b);
    await p.locator('.vg-group').first().waitFor(); for (const g of (await p.locator('.vg-group:not([open]) > summary').all()).slice(0, 1)) await g.click(); await expect(p.locator('.vg-tbl').first()).toBeVisible(); await clean(p);
    await p.screenshot({ path: process.env.BILD + '-' + n + '.png', fullPage: true });
  }
});
