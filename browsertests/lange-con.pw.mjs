// Lange Cons (bis 14 Tage) und Cons ohne Räume: Die Antwort des Servers wird dafür im Browser angepasst, die Demo-Con bleibt, wie sie ist.
import { expect, test } from './umgebung.mjs';
const days = n => Array.from({ length: n }, (_, i) => { const d = new Date(Date.UTC(2027, 3, 21 + i)); return { date: d.toISOString().slice(0, 10), wd: d.getUTCDay() }; });
const board = async (open, change) => {
  const p = await open('gast', '/c/demo/anmeldung'); // erst eine andere Seite: Die Anpassung muss vor der Pinnwand stehen
  await p.route('**/api/c/demo/board*', async r => { try {
    const a = await r.fetch(); if (a.status() !== 200) return await r.fulfill({ response: a });
    const j = await a.json(); if (j.con?.days) { change(j); j.con.name = 'Probe-Con'; } await r.fulfill({ response: a, json: j });
  } catch (e) { if (!/closed|disposed/.test(e.message)) throw e; } }); // Seite schon zu: egal
  await p.routeWebSocket(/\/live\?/, () => {}); // sonst schickt die Live-Verbindung zwischendurch die echten Tage der Demo
  await p.goto('/c/demo'); await expect(p).toHaveTitle(/Probe-Con/); return p; // Titel: angepasste Antwort ist da (vorher stehen vorläufige Tage in der Leiste)
};
const withDays = n => j => { j.con.days = days(n); j.con.firstDay = j.con.days[0].date; j.con.lastDay = j.con.days.at(-1).date; };
/** Beschriftungen, die breiter sind als ihr Knopf */
const tight = sel => [...document.querySelectorAll(sel)].filter(b => { const r = document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect().width > b.getBoundingClientRect().width + 1; }).map(b => b.textContent);

for (const n of [4, 7, 8, 14]) test('Tagesleiste mit ' + n + ' Tagen: nichts liegt übereinander, der letzte Tag ist erreichbar', async ({ open }) => {
  const p = await board(open, withDays(n)), tabs = p.locator('#days .day'); await expect(tabs).toHaveCount(n + 1);
  expect(await p.evaluate(tight, '#days .day')).toEqual([]);
  const last = tabs.nth(n - 1); await expect(last).toHaveAttribute('aria-label', n > 7 ? /\d\d\.\d\d\., \d+ / : /^[A-Za-z]+, \d+ /); // mit Zahl statt „…“: fertig geladen
  await last.click(); await expect(last).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => p.evaluate(i => { const n = document.getElementById('days'), g = n.children[i].getBoundingClientRect(), w = n.getBoundingClientRect(); return g.left >= w.left - 1 && g.right <= w.right + 1; }, n - 1)).toBe(true); // ganz sichtbar
  expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('Lange Con: Pfeile erscheinen nur, wo es weitergeht', async ({ open }) => {
  const p = await board(open, withDays(14)), left = p.locator('#days-l'), right = p.locator('#days-r'); await expect(p.locator('#days .day')).toHaveCount(15);
  await expect(p.locator('#days .day').first()).toHaveAttribute('aria-label', /\d\d\.\d\d\., \d+ /); // fertig geladen
  await expect(left).toBeHidden(); await expect(right).toBeVisible();
  await expect(async () => { // ändert sich die Breite (Bildlaufleiste, Schrift), rückt die Seite den gewählten Tag wieder in die Mitte: dann noch einmal
    await p.locator('#days').evaluate(n => n.scrollTo({ left: n.scrollWidth, behavior: 'instant' })); await expect(right).toBeHidden({ timeout: 1000 }); await expect(left).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await left.click(); await expect(right).toBeVisible();
});

test('„Tisch eröffnen“ zeigt 14 Tage wochenweise; ohne Räume lässt sich der Raum eintippen', async ({ open }) => {
  const p = await board(open, j => { withDays(14)(j); j.rooms = []; j.spots = []; }); await expect(p.locator('#days .day')).toHaveCount(15);
  await p.evaluate(() => [...document.querySelectorAll('button')].find(b => b.offsetParent && /^\s*Tisch( eröffnen)?\s*$/.test(b.textContent)).click());
  await expect(p.locator('#tag-seg label')).toHaveCount(14); expect(await p.evaluate(tight, '#tag-seg label span')).toEqual([]);
  expect(await p.locator('#tag-seg').evaluate(s => new Set([...s.children].map(l => Math.round(l.getBoundingClientRect().top))).size)).toBe(2);
  await expect(p.locator('#raum-txt')).toBeVisible(); await expect(p.locator('input[name=raum]')).toHaveCount(0);
});
