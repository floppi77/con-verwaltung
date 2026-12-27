// Jede Seite einmal öffnen: keine Skriptfehler, kein „null“ im Text, nichts ragt über den Rand, das iPhone zoomt nicht hinein.
import { expect, inspect, test } from './umgebung.mjs';
const CON = 'ueberblick con aussehen module historie anmeldung texte zimmer essen zahlung rechtliches meldungen rechnung anmeldungen zimmerplan ankunft export rundmail einladungen essensplan essensabfragen kueche kochen rezepte raeume schnellauswahl personen infos programm druck spiele ausgaben orgalinks datenschutz protokoll'.split(' ');
const SETTINGS = 'allgemein sprache impressum zugang admins konten auskunft guv finanzamt zahlungen statistik kennzahlen mail sicherung stoerungen updates verbrauch leistung archiv protokoll'.split(' ');
const PAGES = [['gast', '/'], ['gast', '/c/demo'], ['gast', '/c/demo/anmeldung'], ['gast', '/impressum'], ['person', '/c/demo'], ['admin', '/'], ['admin', '/c/demo'], ['admin', '/c/demo/verwaltung'], ['admin', '/#/einstellungen'], ['admin', '/#/einrichtung'],
  ...CON.map(x => ['admin', '/c/demo/verwaltung#' + x]), ...SETTINGS.map(x => ['admin', '/#/einstellungen/' + x])];
for (const lang of ['de', 'en']) for (const [role, url] of PAGES) test(lang + ' ' + role + ' ' + url, async ({ open }, info) => {
  test.skip(lang === 'en' && /safari-pc|quer/.test(info.project.name), 'Englisch reicht einmal breit und einmal schmal');
  const p = await open(role, url, { lang }); await p.waitForLoadState('networkidle').catch(() => {}); await p.waitForTimeout(300);
  await expect.poll(() => p.locator('body').innerText(), { message: 'lädt noch' }).not.toMatch(/Lädt …|Loading …/);
  // „Räume & Tische“, Module …: auch in zugeklappten Karten nachsehen
  await p.evaluate(() => { for (const d of document.querySelectorAll('main details.fold:not([open])')) d.open = true; }); await p.waitForTimeout(100);
  expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
});
