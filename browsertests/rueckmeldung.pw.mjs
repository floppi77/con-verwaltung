// Rückmeldung bei jedem Knopf, Mausrad über dem Seitenmenü, Vorschau des Impressums, Farben der Startseite und Reiter der Statistiken.
import { expect, inspect, test } from './umgebung.mjs';

const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
/** Merkt sich jedes Nachleuchten; so geht keines verloren, auch wenn es nur 300 ms dauert. */
const WATCH = { vor: p => p.addInitScript(() => {
  window.tipps = [];
  new MutationObserver(list => { for (const m of list) if (m.target.classList.contains('cv-tipp') && !/\bcv-tipp\b/.test(m.oldValue || '')) window.tipps.push(m.target.id || m.target.textContent.trim()); })
    .observe(document, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
}) };
/** Antippen (ohne die Folge des Knopfs) und gleich nachsehen: Klasse, Rahmen und Platz. */
const tapOnce = b => b.evaluate(e => {
  if (!e.isConnected) return null; // gerade neu gezeichnet

  // nach dem Zuhörer aus i18n.js am selben Ort angemeldet: Der leuchtet noch, die Folge des Knopfs bleibt aus
  document.addEventListener('click', x => { x.preventDefault(); x.stopPropagation(); }, { capture: true, once: true });
  const before = JSON.stringify(e.getBoundingClientRect()); e.click();
  const s = getComputedStyle(e);
  return { glow: e.classList.contains('cv-tipp'), line: s.outlineStyle, width: s.outlineWidth, moved: JSON.stringify(e.getBoundingClientRect()) !== before, anim: s.animationName };
});
const tap = async b => { for (;;) { const r = await tapOnce(b); if (r) return r; } };
const GLOW = { glow: true, line: 'solid', width: '2px', moved: false, anim: 'cv-tipp' };

test('Nachleuchten: jede Seite, auch mit der Tastatur, ohne Sprung', async ({ open }) => {
  const pages = [['admin', '/#/einstellungen/allgemein', '#theme-btn'], ['admin', '/c/demo/verwaltung#ueberblick', '#ovw-new'], ['person', '/c/demo', '#refresh'],
    ['gast', '/c/demo/anmeldung', '#theme-btn'], ['gast', '/c/demo/kueche', '#kue-again'], ['gast', '/rechnung-pruefen', 'button[type=submit]'], ['gast', '/impressum', 'a.btn']];
  for (const [role, url, sel] of pages) {
    const p = await open(role, url), b = p.locator(sel).first();
    await expect(b, url).toBeVisible();
    await p.waitForLoadState('load');
    expect(await tap(b), url).toEqual(GLOW);
    await expect(b, url).not.toHaveClass(/cv-tipp/);
  }
});

test('Nachleuchten: Enter und Leertaste, Schalter, neu gezeichneter Knopf; wenig Bewegung nur mit Rahmen', async ({ open }) => {
  const p = await open('admin', '/c/demo/verwaltung#anmeldungen', WATCH);
  const b = p.locator('#reg-reload'); await expect(b).toBeVisible();
  for (const key of ['Enter', 'Space']) {
    await p.evaluate(() => { window.tipps = []; });
    await b.focus(); await p.keyboard.press(key);
    await expect.poll(() => p.evaluate(() => window.tipps)).toContain('reg-reload');
    await expect(p.locator('#toast')).toHaveText('Liste neu geladen.');
  }
  await p.emulateMedia({ reducedMotion: 'reduce' });
  expect(await tap(b)).toEqual({ ...GLOW, anim: 'none' });
  await p.goto('/c/demo/verwaltung#anmeldung');
  const sw = p.locator('.switch input:enabled').first(); await expect(sw).toBeVisible();
  expect(await tap(sw)).toMatchObject({ glow: true, moved: false });
});

test('Übersicht: „Aktualisieren“ zeigt den Stand und sagt, wenn es nichts Neues gibt', async ({ open }) => {
  const p = await open('admin', '/c/demo/verwaltung#ueberblick'), b = p.locator('#ovw-new');
  await expect(b).toHaveAccessibleName(/^Aktualisieren, Stand \d\d:\d\d Uhr$/);
  await p.route('**/api/c/demo/orga/ueberblick', async r => r.fulfill({ response: await r.fetch() }));
  await b.focus(); await p.keyboard.press('Enter');
  await expect(p.locator('.nl-msg, [role=status].sr-only').filter({ hasText: /Keine neuen Werte|Aktualisiert/ })).toHaveCount(1);
  await expect(b).toBeFocused(); await clean(p);
});

test('Mausrad über dem Seitenmenü: erst das Menü, dann die Seite', async ({ open, isMobile }) => {
  test.skip(isMobile, 'Mausrad gibt es nur am PC');
  const over = async (p, nav) => { const r = await nav.boundingBox(); await p.mouse.move(r.x + r.width / 2, r.y + Math.min(r.height, 300) / 2); };
  const y = p => p.evaluate(() => scrollY);
  const wheelUntil = async (p, done) => { await expect.poll(async () => { await p.mouse.wheel(0, 300); return done(); }, { intervals: [150] }).toBe(true); };
  for (const [url, sel, open_] of [['/#/einstellungen/allgemein', '.set-side', null], ['/c/demo/verwaltung#anmeldung', '#nav', '.vw-ghead']]) {
    for (const height of [1400, 420]) {
      const p = await open('admin', url, { view: { viewport: { width: 1100, height } } }), nav = p.locator(sel);
      await expect(nav.locator('a').first()).toBeVisible();
      if (open_) for (const h of await p.locator(open_ + '[aria-expanded=false]').all()) await h.click();
      // Seite in jedem Fall lang genug zum Scrollen
      await p.evaluate(() => { document.querySelector('#main').style.minHeight = '3000px'; scrollTo(0, 0); });
      const long = await nav.evaluate(e => e.scrollHeight > e.clientHeight + 1);
      if (height === 420) expect(long, url).toBe(true);
      await over(p, nav);
      if (long) {
        await p.mouse.wheel(0, 100);
        await expect.poll(() => nav.evaluate(e => e.scrollTop), url).toBeGreaterThan(0);
        expect(await y(p), url + ' erst das Menü').toBe(0);
        await wheelUntil(p, () => nav.evaluate(e => e.scrollTop + e.clientHeight >= e.scrollHeight - 1));
      }
      await wheelUntil(p, async () => (await y(p)) > 100);
    }
  }
});

test('Impressum: Vorschau im Fenster, auch ungespeichert; Schließen bringt an dieselbe Stelle zurück', async ({ open }) => {
  const p = await open('admin', '/#/einstellungen/impressum'), b = p.locator('#imp-preview'), d = p.locator('dialog.imp-dlg'), card = d.locator('.imp-text');
  await expect(b).toBeVisible();
  await b.click(); await expect(d).toBeVisible(); await expect(d).not.toContainText('Noch nicht gespeichert');
  const shown = { text: await card.textContent(), links: await card.locator('a').evaluateAll(l => l.map(a => a.getAttribute('href'))) };
  const real = await p.context().newPage(); await real.goto('/impressum');
  expect(shown).toEqual({ text: await real.locator('.card').first().textContent(), links: await real.locator('.card a').evaluateAll(l => l.map(a => a.getAttribute('href'))) });
  await real.close();
  await p.keyboard.press('Escape'); await expect(d).toHaveCount(0); await expect(b).toBeFocused();
  await p.locator('#imp-text').fill('Verein <img src=x onerror=alert(1)>\n"A" & B: https://example.org/x?a=1&b=2\nmail@example.org');
  await b.scrollIntoViewIfNeeded(); const at = await p.evaluate(() => scrollY), url = p.url();
  await b.click();
  await expect(d).toContainText('Noch nicht gespeichert'); await expect(card).toContainText('<img src=x onerror=alert(1)>'); await expect(card.locator('img')).toHaveCount(0);
  expect(await card.locator('a').evaluateAll(l => l.map(a => a.getAttribute('href')))).toEqual(['https://example.org/x?a=1&b=2', 'mailto:mail@example.org']);
  await clean(p);
  await d.getByRole('button', { name: 'Schließen' }).click(); await expect(d).toHaveCount(0); await expect(b).toBeFocused();
  await b.click(); await expect(d).toBeVisible(); await p.mouse.click(3, 3); await expect(d).toHaveCount(0); await expect(b).toBeFocused();
  expect(await p.evaluate(() => scrollY)).toBe(at); expect(p.url()).toBe(url);
  await expect(p.locator('#imp-text')).toHaveValue(/^Verein/);
});

test('Farben der Startseite und Reiter der Statistiken', async ({ open }) => {
  const p = await open('admin', '/#/einstellungen/allgemein'), c = p.locator('.theme-start');
  await expect(c.getByRole('heading', { name: 'Farben der Startseite' })).toBeVisible();
  await expect(c).toContainText('Jede Con behält ihre eigenen Farben.');
  // „Wie die aktuelle Con“ steht vor den Vorschauen, die eigenen Schemen danach
  const top = async l => (await l.boundingBox()).y;
  const auto = await top(c.locator('.radio-card')), view = await top(c.locator('.tp')), own = await top(c.getByRole('heading', { name: 'Eigene Farben für die Startseite' }));
  expect(auto).toBeLessThan(view); expect(view).toBeLessThan(own); await clean(p);
  await p.goto('/#/einstellungen/statistik');
  await expect(p.getByRole('tab')).toHaveText(['Überblick', 'Details', 'Frühere Cons']); await clean(p);
});
