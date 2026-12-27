// Kurz nach einem Update liefert der Server alte und neue Dateien gemischt aus: Die Seite muss sich selbst fangen (public/stoerung.js).
import { expect, test } from './umgebung.mjs';

const JS = { 'content-type': 'text/javascript' };
const SEITEN = [
  ['Startseite: Einbindung fehlt', 'admin', '/#/', '**/system.js', { headers: JS, body: 'export const alt = 1;' }, '#main .con-card, #main .card'],
  ['Verwaltung: Datei fehlt', 'admin', '/c/demo/verwaltung', '**/verwaltung-druck.js', { status: 404, body: '' }, '#nav .vw-ghead'],
  ['Anmeldung: Skript fehlt', 'gast', '/c/demo/anmeldung', '**/anmeldung.js', { status: 404, body: '' }, '#main form, #main .card'],
  ['Pinnwand: altes Skript passt nicht', 'person', '/c/demo', '**/con-api.js*', { headers: JS, body: 'window.alt = 1;' }, '#list .card, #list article'],
];
/** Öffnet die Seite so, dass die Datei bei den ersten `times` Aufrufen der Seite nicht passt (nach Seitenaufrufen gezählt: Safari holt eine
    vorab geladene, fehlgeschlagene Datei von selbst noch einmal). Zählt Seitenaufrufe und gemeldete Störungen. */
async function mixed(open, [, role, url, file, answer], times, o = {}) {
  const p = await open(role, '/logo.svg', { errorsOk: true, ...o }), n = { nav: 0, loads: 0, reports: [] };
  await p.route('**/api/stoerung', r => { n.reports.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true } }); });
  await p.route(file, r => n.nav <= times ? r.fulfill(answer) : r.fallback());
  p.on('request', r => { if (r.isNavigationRequest() && r.frame() === p.mainFrame()) n.nav++; });
  p.on('load', () => n.loads++);
  return { p, n, go: () => p.goto(url) };
}

for (const s of SEITEN) test('Gemischte Dateien – ' + s[0], async ({ open }) => {
  const { p, n, go } = await mixed(open, s, 1); await go();
  await expect(p.locator('#cv-neuladen')).toContainText('lädt sich gleich von selbst neu');
  await expect(p.locator(s[5]).first()).toBeVisible({ timeout: 12000 }); await expect(p.locator('#cv-neuladen')).toHaveCount(0);
  await expect.poll(() => n.loads).toBe(2); expect(n.reports).toEqual([]); // „load“ kann nach dem ersten Inhalt kommen. Geheilt: keine Störung melden
  await expect.poll(() => p.evaluate(() => sessionStorage.getItem('cv.neuladen'))).toBeNull();
});

test('Dauerhaft kaputt: höchstens fünfmal neu laden, dann Knopf und genau eine Meldung', async ({ open }) => {
  const { p, n, go } = await mixed(open, SEITEN[0], 6, { lang: 'en' }); await p.clock.install(); await go();
  for (let i = 1; i <= 5; i++) { await p.clock.runFor(2000); await expect(p.locator('#cv-neuladen')).toContainText('will reload by itself'); await Promise.all([p.waitForEvent('load'), p.clock.runFor(26000)]); }
  await p.clock.runFor(2000); await expect(p.locator('#cv-neuladen')).toContainText('could not be loaded'); await p.clock.runFor(120000);
  expect(n.loads).toBe(6); expect(n.reports.length).toBeGreaterThan(0); expect(new Set(n.reports.map(r => r.message + r.at)).size).toBe(n.reports.length);
  await p.locator('#cv-neuladen button').click(); await expect(p.locator('#main .card').first()).toBeVisible(); await expect(p.locator('#cv-neuladen')).toHaveCount(0);
});

test('Steht die Seite, lädt ein späterer Fehler sie nicht neu (Eingaben bleiben), er wird gemeldet', async ({ open }) => {
  const { p, n, go } = await mixed(open, SEITEN[2], 0); await go(); await expect(p.locator('#main form, #main .card').first()).toBeVisible();
  await p.evaluate(() => { setTimeout(() => { throw new Error('Probefehler'); }, 0); }); await expect.poll(() => n.reports.length).toBe(1);
  await p.waitForTimeout(3500); expect(n.loads).toBe(1); await expect(p.locator('#cv-neuladen')).toHaveCount(0);
});

test('Ohne Netz: Startseite sagt es, statt neu zu laden', async ({ open }) => {
  const { p, n, go } = await mixed(open, SEITEN[0], 0); await p.route('**/api/status', r => r.abort()); await go();
  await expect(p.locator('#main .err')).toContainText('Keine Verbindung'); await p.waitForTimeout(3000); expect(n.loads).toBe(1); await expect(p.locator('#cv-neuladen')).toHaveCount(0);
});

test('Seite verlassen, während noch Dateien laden: keine Störung (Firefox meldet Abgebrochenes als Fehler); fehlt die Datei wirklich, kommt die Meldung', async ({ open }) => {
  const { p, n, go } = await mixed(open, SEITEN[2], 0), da = () => expect(p.locator('#main form, #main .card').first()).toBeVisible(); await go(); await da();
  // type=text/plain: Der Browser lädt nichts, das Fehler-Ereignis kommt genau wie beim Abbruch
  const fail = weg => p.evaluate(w => { const s = document.createElement('script'); s.type = 'text/plain'; s.src = '/pinnwand-probe.js'; document.head.append(s); s.dispatchEvent(new Event('error')); if (w) location.reload(); }, weg);
  await fail(true); await expect.poll(() => n.loads).toBe(2); await da(); await p.waitForTimeout(2000); expect(n.reports).toEqual([]);
  await fail(false); await expect.poll(() => n.reports.length, { timeout: 8000 }).toBe(1); expect(n.reports[0]).toMatchObject({ message: 'Script not loaded', at: 'pinnwand-probe.js' });
});
