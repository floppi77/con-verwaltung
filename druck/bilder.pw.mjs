// Nimmt alle Bilder der Anleitungen auf (Deutsch und Englisch), aus der Demo-Con mit erfundenen Personen. Ausgabe: druck/bilder/<sprache>-<name>.jpg
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { admin, api, expect, test } from '../browsertests/umgebung.mjs';
test.beforeAll(() => api('admin/name', { instanceName: 'Spieleverein Musterstadt' }, admin()));
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'bilder'); fs.mkdirSync(OUT, { recursive: true });
const PC = [1040, 700, 1.35], HD = [390, 800, 1.5], V = '/c/demo/verwaltung#', E = '/#/einstellungen/', K = 'c/demo/';
const NEXT = JSON.parse(fs.readFileSync(path.join(OUT, '../../package.json'), 'utf8')).version.replace(/\d+$/, n => +n + 1); // für „Update verfügbar“
const auf = id => p => p.evaluate(x => document.getElementById(x).click(), id), tisch = /Tisch eröffnen|Open a table|Open table/;
/** Eine Testperson meldet sich an und bekommt die Zusage; zurück kommt die Adresse von „Meine Anmeldung“. */
const meine = async lang => {
  const f = await api(K + 'anmeldung'), day = f.con.firstDay, mealAnswers = Object.fromEntries((f.mealQuestions || []).flatMap(q => q.slots.map(x => [x.id, true]))), r = await api(K + 'anmeldung', { email: 'anna.' + lang + '@example.invalid', inviteOk: false, payWay: 'transfer', persons: [{ firstName: 'Anna', lastName: 'Beispiel', stay: 'day', days: [day], mealAnswers }] });
  const x = (await api(K + 'orga/anmeldung/liste?q=Beispiel', undefined, admin())).registrations.find(y => y.ref === r.ref);
  if (!x) throw new Error('Testanmeldung nicht gefunden: ' + r.ref); if (r.status !== 'confirmed') await api(K + 'orga/anmeldung/entscheiden', { ids: [x.id], decision: 'zusage', subject: 'Zusage', body: 'Hallo {Vorname}\n{Zahlung}' }, admin()).catch(e => console.log(e.message));
  return '/c/demo/anmeldung#t=' + r.token;
};
const kueche = async () => '/c/demo/kueche#k=' + (await api(K + 'orga/kueche/links', { names: false, label: 'Küche' }, admin())).key;
/** Noch nicht eingerichtete Instanz: nur die Antwort des Servers nachgestellt. */
const leer = p => p.route('**/api/status', async r => { const x = await r.fetch(), d = await x.json(); await r.fulfill({ json: { ...d, setupDone: false, setupPossible: true, demo: false } }); });
/** Obere Leiste mit Nummern und Klammern darunter: links gilt für alle Cons, rechts nur für die gewählte. */
const leiste = (p, lang) => p.evaluate(([all, one]) => {
  const b = [...document.querySelectorAll('.leiste .ls-b')].filter(e => e.offsetParent), strip = document.createElement('div'), top = document.querySelector('.ls-in').getBoundingClientRect().bottom;
  strip.style.cssText = 'position:fixed;left:0;right:0;top:' + top + 'px;height:86px;background:#fff;z-index:99;font:600 15px "Noto Sans",sans-serif;color:#1c2b23';
  const put = (x, y, css, text = '') => { const e = document.createElement('div'); e.style.cssText = 'position:absolute;left:' + x + 'px;top:' + y + 'px;' + css; e.textContent = text; strip.append(e); return e; };
  b.forEach((e, i) => { const q = e.getBoundingClientRect(); put(q.x + q.width / 2 - 13, 8, 'width:26px;height:26px;border-radius:50%;background:#1b5e3a;color:#fff;display:grid;place-items:center;font-size:14px', String(i + 1)); });
  for (const [from, to, text] of [[0, 1, all], [2, 5, one]]) { const x = b[from].getBoundingClientRect().x + 4, w = b[to].getBoundingClientRect().right - 4 - x; put(x, 40, 'width:' + w + 'px;height:9px;border:solid #1b5e3a;border-width:0 2px 2px;border-radius:0 0 7px 7px'); put(x + w / 2, 55, 'transform:translateX(-50%);white-space:nowrap', text); }
  document.body.append(strip);
}, lang === 'en' ? ['For all cons', 'Only for the selected con'] : ['Für alle Cons', 'Nur für die gewählte Con']);
/** [Name, Rolle, Adresse, Größe, Vorbereitung(p, sprache), { h: Höhe, voll: mit Leiste und Menü, ab: Text, bei dem der Ausschnitt beginnt, vor: vor dem Öffnen }]. Verwaltung und Einstellungen: ohne „voll“ nur der rechte Teil. */
const BILDER = [
  ['start', 'admin', '/', PC, null, { h: 470, voll: 1 }],
  ['leiste', 'admin', V + 'ueberblick', PC, leiste, { h: 134, voll: 1 }],
  ['einstellungen', 'admin', '/#/einstellungen', PC, null, { h: 640, voll: 1 }],
  ['ueberblick', 'admin', V + 'ueberblick', PC, null, { h: 640, voll: 1 }],
  ['aussehen', 'admin', V + 'aussehen', PC, null, { h: 700, ab: '.tp-p' }],
  ['module', 'admin', V + 'module', PC, null, { h: 520 }],
  ['raeume', 'admin', V + 'raeume', PC, p => p.evaluate(() => { document.querySelectorAll('main details.fold')[2].open = true; }), { h: 640 }],
  ['zimmer', 'admin', V + 'zimmer', PC, null, { h: 620 }],
  ['preise', 'admin', V + 'essen', PC, null, { h: 560 }],
  ['zahlung', 'admin', V + 'zahlung', PC, null, { h: 640 }],
  ['texte', 'admin', V + 'texte', PC, null, { h: 520 }],
  ['einladungen', 'admin', V + 'einladungen', PC, null, { h: 560 }],
  ['anmeldungen', 'admin', V + 'anmeldungen', PC, null, { h: 620 }],
  ['zusage', 'admin', V + 'anmeldungen', PC, async p => { await p.getByRole('checkbox', { name: /: Vera Lorenz$/ }).check(); /* beim Namen: Zugesagte haben kein Kästchen */ await p.getByRole('button', { name: /^(Zusage|Accept)/ }).first().click(); }, { h: 700, dlg: 1 }],
  ['zimmerplan', 'admin', V + 'zimmerplan', PC, null, { h: 600 }],
  ['kueche', 'admin', V + 'kueche', PC, null, { h: 760 }],
  ['rueckfrage', 'admin', V + 'infos', PC, async p => { await p.getByText(/^(Mit Rückfrage zum Essen|With a question about meals)$/).first().click(); await p.locator('.picks input').first().check(); await p.locator('.picks').first().evaluate(e => { e.closest('.card').scrollIntoView(); scrollBy(0, -130); }); }, { h: 700, ab: '.picks' }],
  ['mahlzeiten', 'admin', V + 'essen', PC, async p => { await p.locator('#mahlzeiten .occ-row').first().waitFor(); await p.waitForTimeout(400); await p.locator('#mahlzeiten').getByRole('button', { name: /^(Bearbeiten|Edit)$/ }).click(); await p.locator('#mahlzeiten').evaluate(e => { document.querySelectorAll('.vw-top, #leiste').forEach(x => { x.style.position = 'static'; }); e.scrollIntoView(); scrollBy(0, -12); }); }, { h: 600 }],
  ['essensplan', 'admin', V + 'essensplan', PC, null, { h: 560 }],
  ['rezepte', 'admin', V + 'rezepte', PC, null, { h: 560 }],
  ['personen', 'admin', V + 'personen', PC, null, { h: 480 }],
  ['programm', 'admin', V + 'programm', PC, null, { h: 480 }],
  ['spiele', 'admin', V + 'spiele', PC, null, { h: 560 }],
  ['druck', 'admin', V + 'druck', PC, null, { h: 520 }],
  ['orgalinks', 'admin', V + 'orgalinks', PC, null, { h: 330 }],
  ['datenschutz', 'admin', V + 'datenschutz', PC, null, { h: 600 }],
  ['guv', 'admin', E + 'guv', PC, null, { h: 720 }],
  ['rechnungen', 'admin', V + 'rechnung', PC, null, { h: 640 }],
  ['statistik', 'admin', E + 'statistik', PC, p => p.locator('.st-tile, .st-kachel, [role=tabpanel]').first().waitFor(), { h: 820 }],
  ['sicherung', 'admin', E + 'sicherung', PC, async p => { await p.locator('.set-body .btn-primary').first().click(); await p.locator('.sys-row').first().waitFor(); await p.waitForTimeout(3500); }, { h: 520 }],
  ['verbrauch', 'admin', E + 'verbrauch', PC, async p => { await p.locator('.vb-week').waitFor(); await p.locator('.set-body .note').evaluate(n => n.remove()); }, { h: 860 }],
  ['updates', 'admin', '/', PC, null, { h: 470, voll: 1, newest: NEXT }],
  ['mail', 'admin', E + 'mail', PC, p => p.locator('.set-body .btn').first().click(), { h: 640, voll: 1 }],
  ['einrichten', 'gast', '/', PC, null, { h: 560, voll: 1, vor: leer }],
  ['assistent', 'admin', '/#/einrichtung', PC, null, { h: 600, voll: 1 }],
  ['h-pinnwand', 'person', '/c/demo', HD],
  ['h-admin', 'admin', '/c/demo', HD],
  ['h-neu', 'person', '/c/demo', HD, p => p.locator('button', { hasText: tisch }).filter({ visible: true }).first().click()],
  ['h-plan', 'person', '/c/demo', HD, auf('f-plan')],
  ['h-raeume', 'person', '/c/demo', HD, auf('f-rooms')],
  ['h-spiele', 'person', '/c/demo', HD, async p => { await auf('open-games')(p); await p.waitForTimeout(500); await auf('tab-brought')(p); }],
  ['h-wunsch', 'person', '/c/demo', HD, async p => { await auf('open-games')(p); await p.waitForTimeout(500); await auf('tab-wish')(p); }],
  ['h-markt', 'person', '/c/demo', HD, async p => { await auf('open-games')(p); await p.waitForTimeout(500); await auf('tab-market')(p); }],
  ['h-infos', 'person', '/c/demo', HD, auf('open-infos')],
  ['h-anmeldung', 'gast', '/c/demo/anmeldung', HD],
  ['h-zimmerwahl', 'gast', '/c/demo/anmeldung', HD, async p => {
    await p.locator('[data-k=email]').fill('tina@example.org');
    for (const [i, first] of ['Tina', 'Max', 'Lea'].entries()) { if (i) await p.locator('button', { hasText: /Begleitperson hinzufügen|companion/ }).first().click(); const x = p.locator('.person').nth(i); await x.locator('[data-k=first]').fill(first); await x.locator('[data-k=last]').fill('Beispiel'); }
    await p.locator('.reg-next').click(); await p.locator('#rooms-card input[value=split]').check(); const s = p.locator('#rooms-card select'); await s.nth(0).selectOption('1'); await s.nth(1).selectOption('1');
    await p.evaluate(() => { document.getElementById('rooms-card').scrollIntoView(); scrollBy(0, -90); }); }],
  ['h-meine', 'gast', meine, HD, p => p.evaluate(() => { document.querySelector('.pay-ways, .pay').closest('.card').scrollIntoView(); scrollBy(0, -70); })],
  ['h-ankunft', 'admin', V + 'ankunft', HD],
  ['h-kueche', 'gast', kueche, HD],
  ['h-verwaltung', 'admin', '/c/demo/verwaltung', HD],
];
const nur = (process.env.NUR || '').split(',').filter(Boolean), sprachen = (process.env.SPRACHEN || 'de,en').split(',');
for (const lang of sprachen) for (const [name, role, url, [width, height, scale], prep, o = {}] of BILDER) {
  if (nur.length && !nur.includes(name)) continue;
  test(lang + ' ' + name, async ({ open }) => {
    const p = await open(role, typeof url === 'function' ? await url(lang) : url, { lang, errorsOk: !!o.vor, vor: o.vor, newest: o.newest, view: { viewport: { width, height: width > 700 ? (o.h || height) + 160 : height }, deviceScaleFactor: scale, ...(width < 700 ? { isMobile: true, hasTouch: true } : {}) } });
    await p.addStyleTag({ content: '.demo-bar,.demo-dlg{display:none!important} *{caret-color:transparent!important;scrollbar-width:none!important} *,*::before,*::after{animation:none!important;transition:none!important}' });
    await p.waitForLoadState('networkidle').catch(() => {}); await p.waitForTimeout(700);
    if (await p.locator('#confirmmodal[open]').count()) await p.locator('#confirm-no').click();
    if (prep) { await prep(p, lang); await p.waitForTimeout(600); }
    expect(await p.evaluate(() => document.body.innerText)).not.toMatch(/Lädt …|Loading …/);
    await p.evaluate(() => { for (const e of document.querySelectorAll('.banner')) if (e.textContent.startsWith('🧪')) e.remove(); }); // Hinweise, die es nur in der Demo gibt
    if (o.ab) { await p.locator(o.ab).first().evaluate(e => e.closest('.card').scrollIntoView()); await p.evaluate(() => scrollBy(0, -130)); await p.waitForTimeout(200); }
    const file = path.join(OUT, lang + '-' + name + '.jpg'), clip = await p.evaluate(({ o, width, height }) => {
      if (width < 700) return { x: 0, y: 0, width, height };
      const dlg = o.dlg && [...document.querySelectorAll('dialog[open]')].pop(); if (dlg) { const r = dlg.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, innerHeight - r.y) }; }
      if (o.voll) return { x: 0, y: 0, width, height: o.h };
      const m = (document.querySelector('.vw-main') || document.querySelector('.set-wrap').lastElementChild).getBoundingClientRect(), a = o.ab && document.querySelector(o.ab)?.closest('.card')?.getBoundingClientRect(), y = Math.max(0, (a || m).y - 10);
      return { x: m.x - 12, y, width: m.width + 24, height: Math.min(o.h, Math.max(m.bottom, 0) - y + 12, innerHeight - y) };
    }, { o: { h: o.h, voll: o.voll, ab: o.ab, dlg: o.dlg }, width, height });
    const shot = await p.screenshot({ path: file, type: 'jpeg', quality: 72, clip });
    expect(shot.length, 'fast leeres Bild: ' + file).toBeGreaterThan(9000);
  });
}
