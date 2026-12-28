// Statistiken: Die Antworten der Schnittstelle sind nachgestellt (feste Beispieldaten nach dem Vertrag).
import fs from 'node:fs';
import { expect, inspect, test } from './umgebung.mjs';
import { alle, eine, leer, riesig, antwort } from './statistik-daten.mjs';

const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const HOME = '/#/einstellungen/statistik';
/** Schnittstelle nachstellen; asked sammelt die verlangten Cons. */
const route = async (p, data = antwort, asked = []) => {
  await p.route('**/api/admin/statistik*', r => { const q = new URL(r.request().url()).searchParams.get('cons'); asked.push(q); return r.fulfill({ json: typeof data === 'function' ? data(q) : data }); });
  return asked;
};
const open_ = async (open, o = {}, data) => { const p = await open('admin', '/#/', o); const asked = await route(p, data); await p.goto(HOME); await expect(p.locator('#st-sel')).toBeVisible(); return { p, asked }; };
const card = (p, title) => p.locator('#st-panel .card').filter({ has: p.getByRole('heading', { name: title, exact: true }) });
const tile = (p, label) => p.locator('.st-tiles li').filter({ has: p.getByText(label, { exact: true }) }).locator('b');

test('Statistiken: Kacheln, Prozentwerte, Balken je Con, Säulen mit Tastatur', async ({ open }) => {
  const { p, asked } = await open_(open);
  await expect(tile(p, 'Zugesagt').first()).toHaveText('1.284'); await expect(tile(p, 'E-Mails verschickt')).toHaveText('3.210');
  await expect(card(p, 'Einladungen')).toContainText('150 (75 %)'); await expect(card(p, 'Einladungen')).toContainText('120 (60 %)');
  await expect(card(p, 'Gut zu wissen')).toContainText('80 %'); await expect(card(p, 'Gut zu wissen')).toContainText('90 von 100');
  await expect(card(p, 'Pinnwand')).toContainText('75 %'); await expect(card(p, 'Teilnehmende je Con').locator('li')).toHaveCount(3);
  await expect(card(p, 'Teilnehmende je Con').locator('li').first()).toContainText('Winterspiele 2025'); await expect(card(p, 'Teilnehmende je Con').locator('li').last()).toContainText('Stand jetzt');
  await expect(card(p, 'Wann melden sich die Leute an?')).toContainText('Die Hälfte war 14 Wochen vor Beginn angemeldet.');
  await expect(p.locator('#st-panel')).toContainText('Bei 1 Con sind die Anmeldedaten schon gelöscht'); await expect(p.locator('#st-new')).toHaveText(/^Stand \d\d:\d\d Uhr$/);
  // Säulen: ein Tabstopp je Bild (der höchste), Pfeile wandern, die Zeile darüber sagt den Wert
  const weeks = card(p, 'Wann melden sich die Leute an?'), col = weeks.locator('.st-col[tabindex="0"]');
  await expect(col).toHaveCount(1); await col.focus(); await expect(weeks.locator('.st-read')).toContainText(': 60');
  await p.keyboard.press('ArrowRight'); await expect(weeks.locator('.st-col:focus')).toHaveAttribute('aria-label', /Woche/);
  await weeks.locator('.st-col').first().click(); await expect(weeks.locator('.st-read')).toContainText('vorher: ');
  const n = asked.length; await p.locator('#st-tab-nerd').click(); await p.locator('#st-tab-nuetzlich').click(); expect(asked.length).toBe(n);
  await p.locator('#st-new').click(); await expect.poll(() => asked.length).toBe(n + 1); await clean(p);
});

test('Statistiken: eine Con und eigene Auswahl, Wahl wird gemerkt, Unbekanntes verworfen', async ({ open }) => {
  const { p, asked } = await open_(open, { storage: { 'cv.statistik': JSON.stringify({ sel: ['weg'], tab: 'nuetzlich' }) } });
  await expect.poll(() => p.evaluate(() => JSON.parse(localStorage.getItem('cv.statistik')).sel)).toBe('all'); await expect(p.locator('#st-sel')).toHaveValue('all');
  await p.locator('#st-sel').selectOption('b'); await expect.poll(() => asked.at(-1)).toBe('b');
  await expect(card(p, 'Teilnehmende je Tag').locator('.st-col')).toHaveCount(3);
  await p.locator('#st-sel').selectOption('custom'); await expect(p.locator('.st-checks input')).toHaveCount(4); await expect(p.locator('#st-c-b')).toBeChecked();
  await p.locator('#st-c-b').click(); await expect(p.locator('#st-c-b')).toBeChecked(); // eine muss zählen
  await p.locator('#st-c-a').check(); await expect.poll(() => asked.at(-1)).toBe('b,a'); await expect(p.locator('#st-c-a')).toBeFocused();
  await p.reload(); await expect(p.locator('#st-sel')).toHaveValue('custom'); expect(asked.at(-1)).toBe('b,a'); await expect(p.locator('#st-c-a')).toBeChecked();
});

test('Statistiken: Reiter mit der Tastatur, Details, alte Adresse kennzahlen', async ({ open }) => {
  const { p } = await open_(open);
  await p.locator('#st-tab-nuetzlich').focus(); await p.keyboard.press('ArrowRight');
  await expect(p.locator('#st-tab-nerd')).toBeFocused(); await expect(p.locator('#st-tab-nerd')).toHaveAttribute('aria-selected', 'true');
  await expect(card(p, 'Am Spieltisch')).toContainText('1.284 Stunden am Tisch, das sind 53 Tage am Stück.'); await expect(card(p, 'Rekorde')).toContainText('Sommercon 2026');
  await expect(card(p, 'E-Mails')).toContainText('vollständig gezählt seit 27. Dezember 2026'); await expect(card(p, 'E-Mails')).toContainText('Zusagen und Absagen'); await clean(p);
  await p.keyboard.press('End'); await expect(p.locator('#st-tab-gesichert')).toBeFocused(); await expect(p.locator('#st-sel')).toHaveCount(0);
  await expect(p.locator('#st-panel')).toContainText('sichert die App zuerst Kennzahlen');
  await p.keyboard.press('Home'); await expect(p.locator('#st-tab-nuetzlich')).toBeFocused(); await expect(p.locator('#st-sel')).toBeVisible();
  await p.goto('/#/'); await p.goto('/#/einstellungen/kennzahlen');
  await expect(p.locator('#st-tab-gesichert')).toHaveAttribute('aria-selected', 'true'); await expect(p).toHaveURL(/#\/einstellungen\/statistik$/);
});

test('Einstellungen: Lädt im Hintergrund noch etwas nach, bleibt der Fokus am gewählten Knopf', async ({ open }) => {
  let go, asked; const gate = new Promise(r => { go = r; }), hit = new Promise(r => { asked = r; });
  const p = await open('admin', '/#/', { vor: async q => { await q.route('**/api/cons', async r => { asked(); await gate; await r.continue(); }); } });
  await route(p); await hit; await p.goto(HOME); const tab = p.locator('#st-tab-nerd'); // „cons“ fragt die Seite erst, wenn sie ihren Status kennt
  await expect(p.locator('#st-sel')).toBeVisible(); await tab.focus(); await tab.evaluate(e => { e.dataset.alt = '1'; });
  go(); await expect(tab).not.toHaveAttribute('data-alt'); await expect(tab).toBeFocused(); // neu gezeichnet, Fokus geblieben
});

test('Statistiken: Verweis aus der Verwaltung wählt die Con vor', async ({ open }) => {
  const p = await open('admin', '/c/demo/verwaltung#ueberblick'); let demo;
  const asked = await route(p, q => { const x = q === 'all' ? alle : eine; return { ...x, cons: demo, selected: q === 'all' ? demo.map(c => c.id) : [q] }; });
  const real = await p.evaluate(async () => (await (await fetch('/api/cons', { headers: { authorization: 'Bearer ' + localStorage.getItem('cv.adminToken') } })).json()).cons.find(c => c.slug === 'demo'));
  demo = [{ ...alle.cons[0], id: 'demo-id', slug: 'demo', name: real.name, firstDay: real.firstDay, lastDay: real.lastDay }, alle.cons[1]];
  await p.locator('#ovw-stats').click(); await expect(p.locator('#st-sel')).toHaveValue('demo-id'); expect(asked).toEqual(['all', 'demo-id']);
});

test('Statistiken: leere Instanz und Fehler', async ({ open }) => {
  const { p } = await open_(open, {}, leer);
  await expect(p.locator('#st-panel')).toContainText('Noch keine Zahlen.'); await expect(p.locator('.st-tiles li')).toHaveCount(0); await expect(p.locator('#st-csv')).toHaveCount(0); await clean(p);
  await p.locator('#st-tab-nerd').click(); await expect(p.locator('#st-panel')).toContainText('Noch keine Zahlen.'); await clean(p);
});

test('Statistiken: sehr große Zahlen und lange Namen passen bei jeder Breite', async ({ open }) => {
  const { p } = await open_(open, {}, riesig);
  await p.addStyleTag({ content: '*{font-family:"DejaVu Sans",Verdana,sans-serif!important}' });
  for (const width of [320, 375, 768, 1280]) {
    await p.setViewportSize({ width, height: 800 });
    for (const tab of ['nuetzlich', 'nerd']) {
      await p.locator('#st-tab-' + tab).click(); await clean(p);
      // nichts ragt aus seiner Karte oder Kachel, keine Säulenzahl abgeschnitten
      expect(await p.locator('.st-tiles li, .st-big, .st-track, .st-n, .st-tab, .st-tick.free').evaluateAll(l => l.filter(e => {
        if (!e.textContent) return false;
        const box = e.closest('.card, .st-plain, .st').getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect();
        return r.right > box.right + 1 || r.left < box.left - 1 || (e.matches('.st-tiles li, .st-big, .st-tab') && e.scrollWidth > e.clientWidth + 1);
      }).map(e => e.className + ' ' + e.textContent)), tab + ' ' + width).toEqual([]);
    }
  }
});

test('Statistiken: Englisch', async ({ open }) => {
  const { p } = await open_(open, { lang: 'en' });
  await expect(p.getByRole('tab', { name: 'Overview' })).toBeVisible(); await expect(tile(p, 'Confirmed').first()).toHaveText('1,284');
  await expect(card(p, 'When do people register?')).toContainText('Half had registered 14 weeks before the start.');
  const german = /Zugesagt|Anmeld|Teilnehm|Wochen|Stunden|Partie|Frühere|Zählen/;
  await expect(p.locator('#st-panel')).not.toContainText(german); await p.locator('#st-tab-nerd').click(); await expect(card(p, 'At the gaming table')).toContainText('1,284 hours at the table, that is 53 days non-stop.'); await expect(p.locator('#st-panel')).not.toContainText(german); await clean(p);
});

test('Statistiken: CSV enthält beide Reiter', async ({ open }) => {
  const { p } = await open_(open);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('#st-csv').click()]);
  expect(dl.suggestedFilename()).toBe('statistik.csv'); const csv = fs.readFileSync(await dl.path(), 'utf8');
  expect(csv).toContain('Reiter;Abschnitt;Bezeichnung;Wert;Zusatz'); expect(csv).toContain('Überblick;Überblick;Zugesagt;1284;Personen'); expect(csv).toContain('Details;Am Spieltisch;Längste Partie;');
});

/** Säulen: Höhe = Wert / Höchstwert der Zeichenfläche; Balken: Breite im Verhältnis zum Wert. Höchstens 1 px daneben. */
const measure = p => p.locator('#st-panel').evaluate(root => {
  const bad = [], value = s => Number(s.replace(/\s*\(.*$/, '').replace(/[^0-9]/g, ''));
  for (const chart of root.querySelectorAll('.st-cols')) {
    const list = [...chart.querySelectorAll('.st-col')].map(b => ({ v: value(b.ariaLabel.slice(b.ariaLabel.lastIndexOf(': ') + 2)), h: b.querySelector('.st-fill')?.getBoundingClientRect().height || 0, plot: b.querySelector('.st-plot').getBoundingClientRect().height }));
    const max = Math.max(...list.map(x => x.v));
    for (const x of list) if (Math.abs(x.h - x.v / max * x.plot) > 1 || x.plot < 100) bad.push('Säule ' + chart.ariaLabel + ' ' + x.v + ': ' + x.h);
  }
  for (const chart of root.querySelectorAll('.st-bars')) {
    const list = [...chart.querySelectorAll('.st-track')].map(t => ({ v: value(t.textContent), w: t.querySelector('.st-hfill').getBoundingClientRect().width, t: t.getBoundingClientRect().width }));
    const top = list.reduce((a, b) => (b.v > a.v ? b : a));
    for (const x of list) if (Math.abs(x.w - x.v / top.v * top.w) > 1 || top.w < top.t * 0.4) bad.push('Balken ' + x.v + ': ' + x.w + ' von ' + top.w);
  }
  return { bad, charts: root.querySelectorAll('.st-cols, .st-bars').length };
});
/** Wörter in Kacheln, die mitten im Wort umbrechen. */
const broken = p => p.locator('.st-tiles li > span:not(.st-num), .st-unit, .st-big').evaluateAll(l => l.flatMap(e => {
  const out = [], node = e.firstChild;
  for (const m of e.textContent.matchAll(/[^\s-]+/g)) { const r = document.createRange(); r.setStart(node, m.index); r.setEnd(node, m.index + m[0].length); if (r.getClientRects().length > 1) out.push(m[0]); }
  return out;
}));

test('Statistiken: Säulen und Balken passen zu den Werten, Kacheln ohne Wortbruch', async ({ open }) => {
  const { p } = await open_(open);
  await p.addStyleTag({ content: '*{font-family:"DejaVu Sans",Verdana,sans-serif!important;animation:none!important}' });
  for (const width of [320, 375, 1280]) {
    await p.setViewportSize({ width, height: 800 });
    for (const con of ['all', 'b']) {
      await p.locator('#st-tab-nuetzlich').click(); await p.locator('#st-sel').selectOption(con);
      await expect(card(p, con === 'b' ? 'Teilnehmende je Tag' : 'Teilnehmende je Con')).toBeVisible();
      for (const tab of ['nuetzlich', 'nerd']) {
        await p.locator('#st-tab-' + tab).click();
        const m = await measure(p); expect(m.charts, tab).toBeGreaterThan(3); expect(m.bad, tab + ' ' + width).toEqual([]);
        expect(await broken(p), tab + ' ' + width).toEqual([]); await clean(p);
      }
    }
  }
});

// Ein Stand, der sich beim Neuladen ändert: 14:30 bzw. 14:31 UTC
const narrow = { view: { viewport: { width: 320, height: 640 }, timezoneId: 'UTC' } };
test('Statistiken: Knopf mit Stand: Laden, Haken, „keine neuen Werte“ und Fehler; Fokus und Inhalt bleiben', async ({ open }) => {
  let data = alle, fail = false;
  const p = await open('admin', '/#/', { allow: [500], ...narrow });
  await p.route('**/api/admin/statistik*', r => (fail ? r.fulfill({ status: 500, json: { error: 'Server gerade nicht erreichbar.' } }) : r.fulfill({ json: data })));
  await p.goto(HOME); const b = p.locator('#st-new'), msg = p.locator('.st-pick [role=status]');
  await expect(b).toHaveText('Stand 14:30 Uhr'); await expect(b).toHaveAccessibleName('Aktualisieren, Stand 14:30 Uhr'); await expect(b).toHaveAttribute('title', 'Aktualisieren, Stand 14:30 Uhr'); await expect(msg).toHaveText('');
  const box = await b.boundingBox(), icon = await b.locator('svg').innerHTML();
  await b.focus(); await p.keyboard.press('Enter');
  await expect(b).toHaveText('Lädt …'); await expect(b).toHaveAttribute('aria-busy', 'true'); await expect(b.locator('svg.spin')).toHaveCount(1); await expect(tile(p, 'Zugesagt')).toHaveText('1.284');
  expect((await b.boundingBox()).width).toBeCloseTo(box.width, 0);
  await expect(msg).toHaveText('Keine neuen Werte seit dem letzten Abruf.'); await expect(b).toBeFocused(); await expect(b).toHaveText('Stand 14:30 Uhr');
  expect(await b.locator('svg').innerHTML()).not.toBe(icon); // Haken
  await expect.poll(() => b.locator('svg').innerHTML(), { timeout: 6000 }).toBe(icon); await expect(b).toBeFocused();
  data = { ...alle, atMs: alle.atMs + 60000, mails: { ...alle.mails, total: 3300 } }; await b.click();
  await expect(b).toHaveText('Stand 14:31 Uhr'); await expect(msg).toHaveText('Aktualisiert.'); await expect(msg).toHaveClass('sr-only'); await expect(tile(p, 'E-Mails verschickt')).toHaveText('3.300');
  fail = true; await b.click();
  await expect(msg).toHaveText('Das Laden hat nicht geklappt. Bitte noch einmal versuchen. Server gerade nicht erreichbar.'); await expect(b).toHaveText('Stand 14:31 Uhr'); await expect(tile(p, 'E-Mails verschickt')).toHaveText('3.300'); await expect(b).toBeFocused(); expect(await b.locator('svg').innerHTML()).toBe(icon); await clean(p);
  fail = false; await b.click(); await expect(msg).toHaveText('Keine neuen Werte seit dem letzten Abruf.'); await clean(p);
});

test('Verbrauch: Knopf mit Stand gibt Rückmeldung und behält bei Fehlern die alten Werte', async ({ open }) => {
  const day = (i, read) => ({ date: new Date(Date.now() - i * 864e5).toISOString().slice(0, 10), read, written: 10, requests: 700, live: 5 });
  const base = { owner: true, configured: true, plan: 'free', days: [day(1, 100), day(0, 2000)], month: {}, limits: { read: 5e6, written: 1e5, requests: 1e5, live: 1e5 }, size: 1e6, sizeLimit: 5e8, atMs: alle.atMs, resetMs: alle.atMs + 36e5 };
  let data = base, status = 200;
  const p = await open('admin', '/#/', { allow: [500], ...narrow });
  await p.route('**/api/admin/verbrauch', r => r.fulfill({ status, json: status === 200 ? data : { error: 'Server gerade nicht erreichbar.' } }));
  await p.goto('/#/einstellungen/verbrauch'); const b = p.locator('#vb-new'), msg = p.locator('.set-body [role=status].nl-msg, .set-body [role=status].sr-only');
  await expect(b).toHaveText('Stand 14:30 Uhr'); await expect(p.locator('.set-body')).toContainText('Cloudflare zählt mit einigen Minuten Verzögerung'); expect((await p.locator('.set-body').innerText()).match(/Stand \d\d:\d\d/g)).toHaveLength(1);
  await b.focus(); await p.keyboard.press('Enter');
  await expect(b).toHaveText('Lädt …'); await expect(p.locator('.vb-row').first()).toBeVisible();
  await expect(msg).toHaveText('Keine neuen Werte seit dem letzten Abruf.'); await expect(b).toBeFocused();
  data = { ...base, atMs: base.atMs + 60000, days: [day(1, 100), day(0, 3000)] }; await b.click(); await expect(b).toHaveText('Stand 14:31 Uhr'); await expect(msg).toHaveText('Aktualisiert.'); await expect(p.locator('.set-body')).toContainText('3.000');
  status = 500; await b.click(); await expect(msg).toContainText('nicht geklappt'); await expect(p.locator('.set-body')).toContainText('3.000'); await expect(b).toHaveText('Stand 14:31 Uhr'); await expect(b).toBeFocused(); await clean(p);
  // Cloudflare antwortet nicht: Der Server schickt nur den Hinweis, die alten Zahlen bleiben
  status = 200; data = { owner: true, configured: true, error: 'Cloudflare antwortet gerade nicht.', limits: base.limits, size: 1e6, sizeLimit: 5e8, atMs: base.atMs + 120000 };
  await b.click(); await expect(msg).toContainText('Cloudflare antwortet gerade nicht.'); await expect(p.locator('.set-body')).toContainText('3.000'); await expect(b).toHaveText('Stand 14:31 Uhr');
  status = 200; data = base; await b.click(); await expect(b).toHaveText('Stand 14:30 Uhr'); await expect(msg).not.toContainText('nicht geklappt'); await clean(p);
});

test('Statistiken: Knopf auf Englisch im 12-Stunden-Format', async ({ open }) => {
  const p = await open('admin', '/#/', { lang: 'en', ...narrow, vor: q => q.addInitScript(() => { Object.defineProperty(window, 'CV_TIME', { get: () => '12h', set() {} }); }) });
  await route(p); await p.goto(HOME); const b = p.locator('#st-new');
  await expect(b).toHaveText(/^As of 2:30\sPM$/); await expect(b).toHaveAccessibleName(/^Refresh, as of 2:30\sPM$/); await b.click(); await expect(p.locator('.st-pick [role=status]')).toHaveText('No new values since the last refresh.'); await clean(p);
});

test('Statistiken: Felder füllen jede Zeile bis zum Rand, egal wie viele es sind', async ({ open }) => {
  const { p } = await open_(open); await p.locator('.st-tiles').first().waitFor();
  const rest = await p.locator('.st-tiles').first().evaluate(u => { const max = u.children.length, bad = [];
    for (let n = max; n > 0; n--) { while (u.children.length > n) u.lastElementChild.remove(); u.style.setProperty('--c', ({ 1: 1, 2: 2, 3: 3, 5: 3, 6: 3 })[n] || 4);
      const r = u.getBoundingClientRect().right, rows = {}; for (const x of u.children) { const b = x.getBoundingClientRect(); rows[Math.round(b.top)] = Math.max(rows[Math.round(b.top)] || 0, b.right); }
      if (Object.values(rows).some(x => Math.abs(x - r) > 1.5)) bad.push(n); }
    return { max, bad }; });
  expect(rest.max).toBeGreaterThanOrEqual(4); expect(rest.bad).toEqual([]);
});

test('Überblick einer Con: Zahlenfelder füllen jede Zeile bis zum Rand', async ({ open }) => {
  const p = await open('admin', '/c/demo/verwaltung#ueberblick'); await p.locator('.nums .num').first().waitFor();
  expect(await p.locator('.nums').evaluate(u => { const r = u.getBoundingClientRect().right, rows = {}; for (const x of u.children) { const b = x.getBoundingClientRect(); rows[Math.round(b.top)] = Math.max(rows[Math.round(b.top)] || 0, b.right); } return Object.values(rows).filter(x => Math.abs(x - r) > 1.5).length; })).toBe(0);
  if (p.viewportSize().width < 700) await p.setViewportSize({ width: 320, height: 700 });
  expect(await p.locator('.nums .num').evaluateAll(l => l.filter(x => [...x.children].some(y => y.scrollWidth > y.clientWidth + 1 && getComputedStyle(y).display !== 'inline')).map(x => x.textContent))).toEqual([]);
  await clean(p);
});
