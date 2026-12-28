// Con › Module: kurze Sätze, Einzelheiten unter „Mehr“, am PC zwei Spalten; Anmeldung: alle Fristen in einer Karte
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const neu = async () => { const slug = 'seite-' + Math.random().toString(36).slice(2, 9); await api('cons', { name: 'Seiten-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin()); return slug; };

test('Module: Kacheln, „Mehr“ schaltet nichts um, Spalten je nach Breite', async ({ open }) => {
  const slug = await neu(), p = await open('admin', '/c/' + slug + '/verwaltung#module'), fold = p.locator('details.fold', { hasText: 'Tisch-Chat' });
  await p.locator('.mod-row').first().waitFor({ state: 'attached' }); const wide = p.viewportSize().width >= 900;
  expect(await fold.evaluate(d => d.open)).toBe(wide); if (!wide) await fold.locator('summary').first().click(); // am Handy zugeklappt
  const row = fold.locator('.mod-row', { hasText: 'Tisch-Chat' }), sw = row.getByRole('switch'); await expect(sw).toBeChecked();
  expect(await fold.locator('.mod-row .switch small:not(.mod-needs)').evaluateAll(a => Math.max(...a.map(x => x.textContent.length)))).toBeLessThanOrEqual(60);
  await row.getByText('Mehr', { exact: true }).click(); await expect(row).toContainText('Kurze Absprachen'); await expect(sw).toBeChecked();
  const cols = await fold.locator('.mod-row').evaluateAll(a => new Set(a.map(x => Math.round(x.getBoundingClientRect().left))).size); expect(cols).toBe(p.viewportSize().width < 700 ? 1 : 2);
  await clean(p); if (process.env.BILD) await p.screenshot({ path: process.env.BILD + '-mod-' + test.info().project.name + '.png', fullPage: true });
  await sw.click(); await expect(p.locator('.toast')).toContainText('„Tisch-Chat“ ausgeschaltet'); // Umschalten geht weiter
  await expect.poll(async () => (await api('c/' + slug + '/orga/module', undefined, admin())).active.chat).toBe(false);
});

test('Module: Kernmodul gekennzeichnet, Ausschalten nennt die Folgen, Einschalten holt nur das eine zurück', async ({ open }) => {
  const slug = await neu(), p = await open('admin', '/c/' + slug + '/verwaltung#module'), core = p.locator('.mod-core'), state = async () => (await api('c/' + slug + '/orga/module', undefined, admin())).active;
  await core.first().waitFor({ state: 'attached' }); await expect(core).toHaveCount(3); // Pinnwand, Anmeldung, Essen
  await p.locator('details.fold').evaluateAll(l => l.forEach(d => { d.open = true; }));
  const board = core.first(); await expect(board).toContainText('Kernmodul'); await expect(board).toContainText('Alle anderen Module unter „Pinnwand“ brauchen dieses.'); await clean(p);
  const asked = []; p.on('dialog', d => { asked.push(d.message()); d.accept(); });
  await board.getByRole('switch').click(); await expect.poll(async () => (await state()).pinnwand).toBe(false);
  expect(asked[0]).toContain('bis du sie einzeln wieder einschaltest'); expect(asked[0]).not.toContain('alles wieder da');
  await expect(board.getByRole('switch')).toBeEnabled(); await board.getByRole('switch').click(); await expect.poll(async () => (await state()).pinnwand).toBe(true); expect((await state()).chat).toBe(false);
});

test('Anmeldung: vier Karten, Fristen zusammen, Stornofrist mit Zusatzfeld', async ({ open }) => {
  const slug = await neu(), p = await open('admin', '/c/' + slug + '/verwaltung#anmeldung'), main = p.locator('main'); await main.getByRole('heading', { name: 'Fristen' }).waitFor();
  const card = p.locator('.card', { has: p.getByRole('heading', { name: 'Fristen' }) }).last();
  for (const t of ['Offen ab', 'Anmeldeschluss', 'Ändern und Stornieren bis', 'Kostenlos stornieren bis']) await expect(card).toContainText(t);
  await expect(card.getByText('Danach gilt')).toBeHidden(); await clean(p);
  await card.getByLabel(/Kostenlos stornieren bis/).fill(TAG(20) + 'T12:00'); await expect(card.getByText('Danach gilt')).toBeVisible(); await clean(p);
  if (process.env.BILD) await p.screenshot({ path: process.env.BILD + '-anm-' + test.info().project.name + '.png', fullPage: true });
});

test('Hinweise: Der Weg im Text ist ein Link, beim Datenschutz bis zum Feld', async ({ open }) => {
  const slug = await neu(); const { settings } = await api('c/' + slug + '/orga/anmeldung', undefined, admin()); await api('c/' + slug + '/orga/anmeldung/einstellungen', { ...settings, privacyText: 'Verantwortlich: [Name eintragen]' }, admin());
  for (const lang of ['de', 'en']) {
    const p = await open('admin', '/c/' + slug + '/verwaltung#anmeldung', { lang }), note = p.locator('.warn li a[href="#texte"]');
    await expect(note).toHaveText(lang === 'de' ? 'Anmeldung einrichten › Texte' : 'Set up registration › Texts'); await clean(p);
    await note.click(); await expect(p).toHaveURL(/#texte$/); await expect(p.locator('#feld-datenschutz')).toBeFocused(); await expect(p.locator('#feld-datenschutz')).toBeInViewport();
    await p.locator('.warn li a[href="#texte"]').click(); await expect(p.locator('#feld-datenschutz')).toBeFocused(); await clean(p); // schon auf der Seite
  }
});

test('Tippen gleich nach dem Öffnen: Kommen Zusatzdaten an, bleiben Feld, Schreibmarke und Eingabe', async ({ open }) => {
  const slug = await neu(); let los; const halt = new Promise(r => { los = r; });
  const p = await open('admin', '/c/' + slug + '/verwaltung#zahlung', { vor: q => q.route('**/orga/textbausteine*', async r => { await halt; return r.continue(); }) });
  const f = p.locator('[data-rule=refPrefix]'); await f.fill(''); await f.focus(); await p.keyboard.type('SPE'); await p.keyboard.press('ArrowLeft');
  await expect(p.getByText('Lädt Platzhalter')).toHaveCount(1); los(); await expect(p.getByText('Lädt Platzhalter')).toHaveCount(0);
  await expect(f).toBeFocused(); await p.keyboard.type('IEL'); await expect(f).toHaveValue('SPIELE'); await expect(p.locator('.pay-ref .ref-ex')).toContainText('SPIELE-0042');
});
