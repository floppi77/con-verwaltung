// Die wichtigsten Wege einmal ganz durchgehen – so, wie Teilnehmende und Orga sie gehen. Jeder Test legt sich seine Daten selbst an.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const C = 'c/demo/', id = () => 'T' + Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 6);
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const V = '/c/demo/verwaltung';

/** Pflichtfelder des gerade sichtbaren Schritts ausfüllen. */
const fill = name => { const vis = e => e.offsetParent !== null, set = (i, v) => { i.value = v; for (const t of ['input', 'change']) i.dispatchEvent(new Event(t, { bubbles: true })); };
  [...document.querySelectorAll('.person input[type=text]')].filter(vis).slice(0, 2).forEach((i, k) => { if (!i.value) set(i, ['Erna', name][k]); });
  const groups = {}; for (const r of [...document.querySelectorAll('input[type=radio]')].filter(vis)) (groups[r.name] ||= []).push(r);
  for (const g of Object.values(groups)) if (!g.some(r => r.checked)) g.at(-1).click();
  for (const s of [...document.querySelectorAll('select')].filter(vis)) if (!s.value) { const o = [...s.options].find(x => x.value && !x.disabled); if (o) set(s, o.value); }
  for (const x of [...document.querySelectorAll('input[type=checkbox]')].filter(vis)) if (!x.checked && (x.required || /Datenschutz/.test(x.closest('label')?.textContent || ''))) x.click(); };

/** „Weiter“ bzw. „Absenden“ und warten, bis der nächste Schritt oder die Bestätigung da ist (unter Last dauert das Absenden länger). */
const next = async p => { const step = () => document.querySelector('.banner.ok') ? 'fertig' : [...document.querySelectorAll('main h2')].map(h => h.textContent).find(t => /^Schritt \d/.test(t)) || '', before = await p.evaluate(step);
  await p.locator('button.btn-primary:visible').last().click(); await expect.poll(() => p.evaluate(step), { timeout: 10000 }).not.toBe(before); };

test('Anmelden bis zur Bestätigung, danach Link zu „Meine Anmeldung“', async ({ open }) => {
  const p = await open('gast', '/c/demo/anmeldung'), name = id();
  await p.locator('[data-k=email]').fill(name.toLowerCase() + '@example.org');
  for (let n = 0; n < 7 && !await p.locator('.banner.ok').count(); n++) {
    await p.evaluate(fill, name); await clean(p);
    await next(p);
  }
  await expect(p.locator('.banner.ok')).toBeVisible(); await clean(p);
  const regs = (await api(C + 'orga/anmeldung/liste', undefined, admin())).registrations; expect(regs.filter(r => r.email === name.toLowerCase() + '@example.org').length).toBe(1);
});

test('Tisch: mitspielen und wieder abmelden', async ({ open }) => {
  test.slow(); // läuft beim Kaltstart als einer der ersten: auf GitHub mit Safari-Technik schon 29 s von 30 erlaubten
  const host = (await api('demo/person', {}, admin())).person, b = await api(C + 'board'), con = b.con, game = 'Test ' + id();
  const day = con.days ? con.days.at(-1).date || con.days.at(-1) : con.lastDay, room = b.rooms[0].name;
  await api(C + 'tables', { game, day, clock: '10:00', duration: 60, room, maxPlayers: 4, hostPlays: false }, admin(), host.token);
  const p = await open('person', '/c/demo'); await p.waitForTimeout(500);
  const card = p.locator('article.card', { hasText: game }); if (!await card.count()) for (const t of await p.locator('#days button, .days button').all()) { await t.click(); await p.waitForTimeout(250); if (await card.count()) break; }
  await card.locator('button.main', { hasText: 'Mitspielen' }).click(); await clean(p); await p.locator('#join-save').click(); await expect(card).toContainText('Du bist dabei');
  await clean(p); await p.reload(); await p.waitForTimeout(700);
  const again = p.locator('article.card', { hasText: game }); if (!await again.count()) for (const t of await p.locator('#days button, .days button').all()) { await t.click(); await p.waitForTimeout(250); if (await again.count()) break; }
  await again.locator('button[aria-label=Abmelden]').click(); await p.locator('#confirm-yes').click(); await expect(again.locator('button.main', { hasText: 'Mitspielen' })).toBeVisible();
});

test('Verwaltung: Untertitel ändern, speichern, neu laden', async ({ open }) => {
  const { slug } = await laufend([]), p = await open('admin', '/c/' + slug + '/verwaltung#aussehen'), text = 'Untertitel ' + id(); // eigene Con: PC- und Handy-Lauf speichern sonst gleichzeitig dieselbe
  const f = p.getByLabel(/^Untertitel/).first(), old = await f.inputValue(); await f.fill(text);
  await p.locator('#savebar button.btn-primary').click(); await expect(p.locator('#savebar')).toBeHidden();
  await p.reload(); await expect(p.getByLabel(/^Untertitel/).first()).toHaveValue(text);
  await p.getByLabel(/^Untertitel/).first().fill(old); await p.locator('#savebar button.btn-primary').click(); await expect(p.locator('#savebar')).toBeHidden();
});

test('Ungültige Eingabe: Meldung steht sofort am Feld, nichts wird gespeichert', async ({ open }) => {
  const p = await open('admin', V + '#anmeldung'), f = p.locator('[data-rule=closesAt], [data-rule=closesAt] input').first();
  await p.getByLabel(/^Offen ab/).first().fill('2030-02-01T10:00'); await f.fill('2030-01-01T10:00'); await expect(p.locator('body')).toContainText('Der Anmeldeschluss muss nach dem Beginn der Anmeldung liegen.'); await clean(p);
});

test('Papierkorb: Anmeldung löschen und zurückholen', async ({ open }) => {
  const name = id(), mail = name.toLowerCase() + '@example.org'; const T = admin();
  const day = (await api(C + 'anmeldung')).days[0];
  await api(C + 'anmeldung', { email: mail, inviteOk: false, payWay: 'transfer', persons: [{ firstName: 'Paula', lastName: name, stay: 'day', days: [day] }] });
  const reg = (await api(C + 'orga/anmeldung/liste', undefined, T)).registrations.find(r => r.email === mail);
  await api(C + 'orga/anmeldung/reg/' + reg.id + '/delete', { confirm: String(reg.refNo) }, T);
  const p = await open('admin', V + '#anmeldungen'); await p.locator('.fmore', { hasText: 'Mehr Filter' }).click(); await p.locator('.fchip', { hasText: 'Papierkorb' }).click();
  const row = p.locator('.zl li, .types .type, .card', { hasText: name }).last(); await expect(row).toBeVisible(); await clean(p);
  p.on('dialog', d => d.accept()); await row.locator('button', { hasText: 'Zurückholen' }).click(); await expect(p.locator('body')).toContainText('Wieder da');
  expect((await api(C + 'orga/anmeldung/liste', undefined, T)).registrations.some(r => r.email === mail)).toBe(true);
});

test('Menüs zeigen alle Bereiche, ohne „Weniger anzeigen“', async ({ open }) => {
  const p = await open('admin', V); await expect(p.locator('#nav .vw-ghead').first()).toBeVisible(); await expect(p.locator('#vw-all')).toHaveCount(0);
  const ids = await p.locator('#nav .vw-gitems a').evaluateAll(l => l.map(a => a.getAttribute('href'))); for (const x of ['#historie', '#kochen', '#druck', '#datenschutz', '#protokoll']) expect(ids).toContain(x);
  await p.goto('/#/einstellungen'); const set = p.locator('.set-side .vw-gitems a'); await expect(set.first()).toBeAttached(); await expect(p.locator('#vw-all')).toHaveCount(0);
  const all = await set.evaluateAll(l => l.map(a => a.getAttribute('href'))); for (const x of ['sprache', 'auskunft', 'finanzamt', 'stoerungen', 'archiv']) expect(all).toContain('#/einstellungen/' + x);
});

test('„Update verfügbar“ steht für den Haupt-Admin oben auf jeder Seite und lässt sich ausblenden', async ({ open }) => {
  const SITES = ['/c/demo', V, '/c/demo/anmeldung', '/#/einstellungen/sprache', '/#/neu'];
  const newest = '98.' + Math.floor(Math.random() * 1e6) + '.0'; // eigene Nummer: Ausblenden gilt auf dem Testserver für alle Durchläufe
  const p = await open('admin', SITES[0], { newest }), up = p.locator('#ls-up');
  for (const x of SITES) { await p.goto(x); await expect(up).toContainText('Update verfügbar'); await expect(up).toHaveCount(1); await clean(p); }
  await up.locator('a').click(); await expect(p).toHaveURL(/#\/einstellungen\/updates$/); await expect(up).toHaveCount(0); // dort steht der große Hinweis
  await p.goto('/#/'); await expect(p.locator('.set-side, .section-h').first()).toBeVisible(); await expect(up).toHaveCount(0);
  await p.goto(V); await up.locator('button').click(); await expect(up).toContainText('Ausgeblendet'); await expect(up).toHaveCount(0, { timeout: 8000 });
  for (const x of SITES) { await p.goto(x); await expect(p.locator('#leiste')).toBeVisible(); await p.waitForTimeout(250); await expect(up).toHaveCount(0); }
});

test('„Was neu ist“ öffnet die Änderungsliste in der Sprache der Seite', async ({ open }) => {
  for (const [lang, file] of [['de', 'CHANGELOG.md'], ['en', 'CHANGELOG.en.md']]) { const p = await open('admin', '/#/einstellungen/updates', { lang }); await expect(p.locator('a[href*=CHANGELOG]').first()).toHaveAttribute('href', new RegExp('/blob/main/' + file.replace(/\./g, '\\.') + '$')); }
});

test('„Update verfügbar“ sehen weder Gäste noch andere Admins', async ({ open }) => {
  const other = (await api('demo/login', {})).token; expect(other).toBeTruthy();
  for (const [role, o] of [['gast', {}], ['person', {}], ['admin', { storage: { 'cv.adminToken': other } }]]) {
    const p = await open(role, '/c/demo', { ...o, newest: '98.0.0' }); let asked = 0; p.on('request', r => { if (/raw\.githubusercontent/.test(r.url())) asked++; });
    // Die Demo verbindet einen neuen Demo-Admin beim ersten Besuch mit seiner Person und lädt dafür selbst neu – trifft das unser Neuladen, gilt ihres
    await p.reload().catch(e => { if (role !== 'admin' || !/ERR_ABORTED|canceled by policy/.test(e.message)) throw e; return p.waitForLoadState(); }); await p.waitForTimeout(1500); await expect(p.locator('#leiste')).toHaveCount(role === 'admin' ? 1 : 0); await expect(p.locator('#ls-up')).toHaveCount(0); expect(asked).toBe(0);
  }
});

test('Neue Version: erst sichern, Herunterladen ist freiwillig, dann holen', async ({ open }) => {
  const p = await open('admin', '/#/'), headers = { 'access-control-allow-origin': '*' };
  await p.route('https://raw.githubusercontent.com/**/package.json', r => r.fulfill({ headers, json: { version: '99.0.0' } })); await p.route('https://api.github.com/**', r => r.fulfill({ headers, json: {} }));
  await p.route('**/api/admin/github', r => r.fulfill({ json: { repo: 'anna/con-verwaltung' } })); await p.goto('/#/einstellungen/updates'); await p.reload();
  const b = p.locator('button', { hasText: 'Jetzt sichern' }); await expect(b).toBeEnabled(); await expect(p.locator('a', { hasText: 'Update holen (GitHub)' })).toBeVisible();
  let files = 0; p.on('download', () => files++); await b.click(); await expect(p.locator('body')).toContainText('✓ Gesichert.'); expect(files).toBe(0); await clean(p); // sichern lädt nichts herunter
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator('button', { hasText: 'Herunterladen' }).first().click()]); expect(d.suggestedFilename()).toMatch(/^con-verwaltung-sicherung-\d{4}-\d\d-\d\d\.json$/); await expect(p.locator('body')).toContainText('✓ Heruntergeladen.');
});

test('Einnahmen-Überschuss: Zahlen da, Buchungsliste lässt sich laden', async ({ open }, info) => {
  const p = await open('admin', '/#/einstellungen/guv'); await p.locator('label', { hasText: 'Einnahmenüberschuss' }).first().click(); await expect(p.locator('.gv-hero')).toContainText(/Überschuss|Fehlbetrag/); await clean(p);
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator('#eu-liste').click()]); expect(d.suggestedFilename()).toMatch(/Buchungsliste.*\.csv$/);
});

test('Zugang mit einem Tipp: Der Link aus der Mail meldet an', async ({ open }) => {
  const T = admin(), reg = (await api(C + 'orga/anmeldung/liste', undefined, T)).registrations.find(r => r.status === 'confirmed' && r.paidMs && r.persons.length === 1);
  await api(C + 'orga/anmeldung/reg/' + reg.id + '/zugang', {}, T); // „Zugang schicken“: landet in der Demo im Postausgang
  const mail = (await api('demo/postausgang', undefined, T)).mails.find(m => JSON.stringify(m).includes(reg.email) && /konto=/.test(JSON.stringify(m)));
  const link = (JSON.stringify(mail || '').match(/https?:\/\/[^\s"\\<>]*konto=[^\s"\\<>]*/) || [''])[0];
  expect(link).toMatch(/^https?:/); const p = await open('gast', new URL(link).pathname + new URL(link).search + new URL(link).hash);
  await expect.poll(() => p.evaluate(() => JSON.parse(localStorage.getItem('cv.account') || 'null')?.username || '')).not.toBe(''); await clean(p);
});

test('Ersetzter Anmelde-Link: Rückfrage nennt den nächsten Schritt und führt zum Anmeldefenster', async ({ open }) => {
  const T = admin(), reg = (await api(C + 'orga/anmeldung/liste', undefined, T)).registrations.filter(r => r.status === 'confirmed' && r.paidMs && r.persons.length === 1).at(-1);
  await api(C + 'orga/anmeldung/reg/' + reg.id + '/zugang', {}, T);
  const link = async () => ((await api('demo/postausgang', undefined, T)).mails.find(m => m.to === reg.email && /#konto=/.test(m.body)) || { body: '' }).body.match(/#konto=([\w-]+)/)?.[1];
  const alt = await link(); expect(alt).toBeTruthy(); await api(C + 'konto/link/neu', { token: alt }); expect(await link()).not.toBe(alt);
  const p = await open('gast', '/c/demo#konto=' + alt, { allow: [404] }); await expect(p.locator('#confirm-h')).toHaveText('Link gilt nicht mehr'); await clean(p);
  await expect(p.locator('#confirm-yes')).toHaveText('Neuen Link anfordern'); await p.locator('#confirm-yes').click();
  await expect(p.locator('#devicemodal')).toBeVisible(); await expect(p.locator('#acct-forgot')).toBeVisible(); await clean(p);
});

test('Kontoauszug abgleichen: Beispiel einlesen, Zahlungen eintragen', async ({ open }) => {
  const p = await open('admin', V + '#anmeldungen'); await p.locator('#reg-bank').click();
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator('button', { hasText: 'Beispiel-Auszug' }).click()]);
  await p.locator('input[type=file]').first().setInputFiles(await d.path()); await expect(p.locator('.bank-row, .bank-t').first()).toBeVisible(); await clean(p);
});

test('Datenauskunft: selbst anfordern, sie geht nur an die eigene Adresse', async ({ open }) => {
  const name = id(), mail = name.toLowerCase() + '@example.org', day = (await api(C + 'anmeldung')).days[0];
  const reg = await api(C + 'anmeldung', { email: mail, inviteOk: false, payWay: 'transfer', persons: [{ firstName: 'Dora', lastName: name, stay: 'day', days: [day] }] });
  const p = await open('gast', '/c/demo/anmeldung#t=' + reg.token); p.on('dialog', d => d.accept());
  await p.locator('summary', { hasText: 'Welche Daten sind über mich gespeichert?' }).click(); await clean(p);
  await p.locator('button', { hasText: 'Meine Daten anfordern' }).click(); await expect(p.locator('details.more [role=status]').first()).toContainText('Es wird keine Mail verschickt'); await clean(p);
  const mails = (await api('demo/postausgang', undefined, admin())).mails.filter(m => /gespeicherten Daten/.test(m.subject) && m.body.includes(name)); expect(mails.map(m => m.to)).toEqual([mail]);
});

/** Eigene kleine Con je Test, damit sich die Tests nicht gegenseitig stören. */
const eigene = async (days = 1, set = {}) => { const slug = 'pw-' + id().toLowerCase(), d = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  await api('cons', { name: 'Con ' + slug, slug, firstDay: d(40), lastDay: d(40 + days), startTime: '14:00', endTime: '12:00' }, admin()); await api('cons/status', { slug, status: 'active' }, admin());
  await api('c/' + slug + '/orga/anmeldung/einstellungen', { enabled: true, privacyText: 'Datenschutz', dayGuests: true, overnight: true, meals: { offered: false }, prices: { dayGuest: 0 }, ...set }, admin()); return slug; };

test('Entwurf und Archiv: Besucher bekommen einen Hinweis, die Seite läuft ohne Fehler weiter', async ({ open }) => {
  for (const status of ['draft', 'archived']) {
    const slug = await eigene(); await api('cons/status', { slug, status }, admin());
    const p = await open('gast', '/c/' + slug, { allow: [404, 410] }); await p.waitForTimeout(700); await p.setViewportSize({ width: 700, height: 600 }); await p.waitForTimeout(300);
    await expect(p.locator('main')).toContainText(status === 'draft' ? 'gibt es nicht' : 'vorbei');
  }
});

test('Verwaltung ohne Anmeldung: Admins melden sich gleich dort an', async ({ open }) => {
  const slug = await eigene(), p = await open('gast', '/c/' + slug + '/verwaltung', { allow: [401, 403] });
  await p.getByRole('button', { name: 'Als Admin anmelden' }).click(); await expect(p.locator('dialog[open]')).toContainText('Admin-Anmeldung'); await expect(p.locator('dialog[open]')).not.toContainText('abgelaufen'); await clean(p);
});

test('Kostenlose Con mit vielen Tagen: keine Rede von Zahlung, Tage als Zeitraum, ohne Zimmerart keine Übernachtung', async ({ open }) => {
  const slug = await eigene(12), p = await open('gast', '/c/' + slug + '/anmeldung'), name = id();
  await p.locator('[data-k=email]').fill(name.toLowerCase() + '@example.org');
  for (let n = 0; n < 7 && !await p.locator('.banner.ok').count(); n++) {
    await p.evaluate(fill, name); await clean(p); await expect(p.locator('main')).not.toContainText(/Übernachtung|Verwendungszweck/);
    await next(p);
  }
  await expect(p.locator('main')).toContainText('(13 Tage)'); await expect(p.locator('main')).not.toContainText(/Infos zur Zahlung|Zahlungsbestätigung|überweis/); await clean(p);
});

test('Kopieren klappt auch ohne HTTPS (Heimnetz)', async ({ open }) => {
  const slug = await eigene(), r = await api('c/' + slug + '/anmeldung', { email: 'kopie@example.org', inviteOk: false, persons: [{ firstName: 'Kai', lastName: 'Kopie', stay: 'day', days: [(await api('c/' + slug + '/anmeldung')).con.firstDay] }] });
  const p = await open('gast', '/c/' + slug + '/anmeldung#t=' + r.token); await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }));
  await p.getByRole('button', { name: /kopieren/i }).first().click(); await expect(p.locator('body')).toContainText('Link kopiert.');
  await p.evaluate(() => { const t = document.createElement('textarea'); t.id = 'probe'; document.body.append(t); t.focus(); }); await p.keyboard.press('Control+V'); await expect(p.locator('#probe')).toHaveValue(new RegExp('/c/' + slug + '/anmeldung#t='));
});

test('Schnell weitergeklickt: Eine verspätete Antwort überschreibt die neue Seite nicht', async ({ open }) => {
  const p = await open('admin', '/#/'); await expect(p.locator('.section-h').first()).toBeVisible();
  for (const [hash, route] of [['#/neu', '**/api/admin/vorlagen'], ['#/einrichtung', '**/api/admin/mail']]) {
    let free, asked = new Promise(ok => { free = ok; }), hold; await p.route(route, async r => { free(); await new Promise(ok => { hold = ok; }); await r.continue(); });
    await p.evaluate(h => { location.hash = h; }, hash); await asked; await p.evaluate(() => { location.hash = '#/'; }); await expect(p.locator('.section-h').first()).toBeVisible();
    const done = p.waitForResponse(route); hold(); await done; await p.waitForTimeout(400); await expect(p.locator('main')).not.toContainText('Schritt 1 von'); await expect(p.locator('.section-h').first()).toBeVisible(); await p.unroute(route);
  }
});

test('Einrichtungsassistent: Standort der Datenbank zuerst, mit Schritten für die EU; Region in Klartext, außerhalb Europas als Warnung', async ({ open }) => {
  const p = await open('admin', '/#/'); let region = 'WEUR', jurisdiction = '';
  await p.route('**/api/admin/verbrauch', r => r.fulfill({ json: { owner: true, configured: false, region, place: { WEUR: 'Westeuropa', ENAM: 'Osten Nordamerikas' }[region] || '', jurisdiction, limits: {}, size: 1, sizeLimit: 5e8 } }));
  await p.goto('/#/einrichtung'); await expect(p.getByRole('heading', { name: 'Standort der Datenbank' })).toBeVisible(); await expect(p.locator('#wiz-region')).toHaveText('Eure Datenbank läuft gerade hier: Westeuropa.');
  await p.locator('#wiz-eu summary').click(); await expect(p.locator('ol.wiz-eu li')).toHaveCount(5); await expect(p.locator('.wiz-code')).toContainText('con-verwaltung-eu');
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await p.getByRole('button', { name: 'Weiter' }).click(); await expect(p.getByRole('heading', { name: 'Land, Sprache und Farben' })).toBeVisible();
  region = 'ENAM'; await p.getByRole('button', { name: 'Zurück' }).click(); await p.reload(); await expect(p.locator('#wiz-region')).toHaveClass('warn'); await expect(p.locator('#wiz-region')).toContainText('Osten Nordamerikas');
  region = ''; await p.reload(); await expect(p.getByRole('heading', { name: 'Standort der Datenbank' })).toBeVisible(); await expect(p.locator('#wiz-region')).toHaveCount(0);
  // Beim Veröffentlichen nachgesehen: fest in der EU = nichts zu tun; nicht festgelegt = klar gesagt
  jurisdiction = 'eu'; await p.reload(); await expect(p.locator('.wiz-done')).toHaveText('Eure Datenbank liegt fest in der EU.'); await expect(p.locator('#wiz-eu')).toHaveCount(0);
  await p.goto('/#/einstellungen/verbrauch'); await expect(p.locator('.set-body')).toContainText('Standort: fest in der EU.');
  jurisdiction = 'none'; region = 'WEUR'; await p.goto('/#/einrichtung'); await p.reload(); await expect(p.locator('.wiz')).toContainText('Fest auf die EU beschränkt ist sie nicht.'); await expect(p.locator('#wiz-eu')).toHaveCount(1);
  await p.goto('/#/einstellungen/verbrauch'); await expect(p.locator('.set-body')).toContainText('Standort zurzeit: Westeuropa. Fest auf die EU beschränkt ist die Datenbank nicht.');
});

test('E-Mail-Versand: Proton Mail mit Server, Port und Schritten schon ausgefüllt, Absender folgt dem Benutzernamen', async ({ open }) => {
  const p = await open('admin', '/#/einstellungen/mail'); await p.goto('/#/e-mail-versand'); await p.getByText('Eigenes Postfach (SMTP)').first().click();
  await p.locator('select').filter({ has: p.locator('option[value=proton]') }).selectOption('proton');
  await expect(p.getByLabel(/^Postausgangsserver/)).toHaveValue('smtp.protonmail.ch'); await expect(p.getByLabel(/^Port und Verschlüsselung/)).toHaveValue('587'); await expect(p.locator('main')).toContainText('SMTP-Token');
  await expect(p.getByRole('link', { name: 'Proton-Hilfe: SMTP-Token anlegen' })).toHaveAttribute('href', 'https://proton.me/de/support/smtp-submission');
  await p.getByPlaceholder(/^deine Adresse mit eigener Domain/).fill('orga@eure-con.de'); await expect(p.locator('#mail-from')).toHaveValue('orga@eure-con.de'); expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('E-Mail-Versand: alle Postfach-Anbieter stehen in Schritt 1, ein Tipp wählt aus und führt zur Anleitung', async ({ open }) => {
  const p = await open('admin', '/#/e-mail-versand'), pv = p.locator('.mail-pv'); await expect(pv.locator('button')).toHaveText(['GMX', 'WEB.DE', 'T-Online (Telekom)', 'Gmail', 'Posteo', 'Proton Mail', 'Anderer Anbieter']);
  await pv.getByRole('button', { name: 'Proton Mail' }).click(); await expect(pv.getByRole('button', { name: 'Proton Mail' })).toHaveAttribute('aria-pressed', 'true'); await expect(p.locator('input[name=mailway]').first()).toBeChecked();
  await expect(p.locator('#mail-step2')).toBeFocused(); await expect(p.locator('#mail-step2')).toBeInViewport(); await expect(p.getByLabel(/^Postausgangsserver/)).toHaveValue('smtp.protonmail.ch'); await expect(p.locator('select').first()).toHaveValue('proton');
  await pv.getByRole('button', { name: 'Anderer Anbieter' }).click(); await expect(p.getByLabel(/^Postausgangsserver/)).toHaveValue(''); await expect(pv.locator('[aria-pressed=true]')).toHaveCount(1);
  await p.getByLabel(/^Name des Anbieters/).fill('IONOS'); await pv.getByRole('button', { name: 'GMX' }).click(); await expect(p.getByLabel(/^Name des Anbieters/)).toHaveCount(0); await pv.getByRole('button', { name: 'Anderer Anbieter' }).click(); await expect(p.getByLabel(/^Name des Anbieters/)).toHaveValue('IONOS'); await expect(p.locator('main')).toContainText('Vorschlag für IONOS: 100');
  // gespeichert: der Name steht oben und in den Einstellungen
  await p.route('**/api/admin/mail', r => r.fulfill({ json: { configured: true, perDayDefaults: {}, kind: 'smtp', preset: 'other', label: 'IONOS', host: 'smtp.ionos.de', port: 465, security: 'tls', user: 'a@b.de', from: 'a@b.de', perDay: 100, hasSecret: true } }));
  await p.reload(); await expect(p.locator('main .note').first()).toContainText('Zurzeit eingerichtet: IONOS'); await p.goto('/#/einstellungen/mail'); await expect(p.locator('main')).toContainText('Eingerichtet: IONOS · höchstens 100 am Tag'); await p.unrouteAll(); await p.goto('/#/e-mail-versand'); await expect(pv).toBeVisible();
  for (const width of [320, 375, 768]) { await p.setViewportSize({ width, height: 700 }); expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'Breite ' + width).toBeLessThanOrEqual(0); } await clean(p);
});

/* Verbindung bricht mitten in der Antwort ab: Das zählt als Verbindungsfehler, nie als leere Antwort. */
const cut = (p, url) => p.route(url, r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"li' }), { times: 1 });
test('Abgebrochene Antwort – Startseite: verständliche Meldung statt Absturz', async ({ open }) => {
  const p = await open('admin', '/#/'); await cut(p, '**/api/cons'); await p.reload(); await expect(p.locator('main')).toContainText('Keine Verbindung zum Server');
  await p.reload(); await expect(p.locator('.section-h').first()).toBeVisible();
});
test('Abgebrochene Antwort – Rechnung prüfen: nie „echt“', async ({ open }) => {
  const p = await open('gast', '/rechnung-pruefen'); await cut(p, '**/api/rechnung-pruefen*'); await p.fill('#nr', 'R-1'); await p.fill('#code', 'ABCD'); await p.locator('#f button[type=submit]').click();
  await expect(p.locator('#out')).not.toContainText('Prüfe …'); await expect(p.locator('#out')).not.toContainText('echt'); await expect(p.locator('#out')).toContainText('Keine Verbindung zum Server');
});
test('Abgebrochene Antwort – Vorabprüfung: nie „keine Funde“', async ({ open }) => {
  const p = await open('admin', V); await cut(p, '**/orga/pruefung');
  expect(await p.evaluate(async () => { try { return await (await import('/pruefung.js')).loadChecks('demo', localStorage.getItem('cv.adminToken')); } catch (e) { return e.message; } })).toContain('Keine Verbindung zum Server');
});
test('Abgebrochene Antwort – Leiste: „Update verfügbar“ kommt beim nächsten Seitenaufruf', async ({ open }) => {
  const newest = '97.' + Math.floor(Math.random() * 1e6) + '.0', p = await open('gast', '/impressum', { newest }); await p.evaluate(t => localStorage.setItem('cv.adminToken', t), admin());
  await p.route('**/api/eigen/pruefen', r => r.fulfill({ json: { latest: { possible: true, version: newest } } })); // selbst gehostet fragt die Seite den eigenen Container statt GitHub
  await cut(p, '**/api/admin/me'); await p.goto('/c/demo'); await p.waitForTimeout(1200); await p.goto('/c/demo/anmeldung'); await expect(p.locator('#ls-up')).toContainText('Update verfügbar');
});

test('Entwurf: Als Admin auf der Pinnwand einen Tisch eröffnen und die Anmeldeseite ansehen', async ({ open }) => {
  const slug = await eigene(1, { enabled: false }), withForm = await eigene(), game = 'Entwurf ' + id(); for (const x of [slug, withForm]) await api('cons/status', { slug: x, status: 'draft' }, admin());
  const p = await open('admin', '/c/' + slug); const lost = []; p.on('console', m => { if (/WebSocket/.test(m.text())) lost.push(m.text()); });
  await p.reload(); await expect(p.locator('#status-txt')).toContainText('Aktualisiert');
  await p.locator('#create:visible, #fab:visible').first().click(); await p.fill('#spiel', game);
  await p.fill('#raum-txt', 'Saal');
  for (const [k, v] of [['#ersteller', 'Dora'], ['#ersteller-last', 'Entwurf'], ['#erstellerpin', '4826']]) await p.fill(k, v);
  await p.locator('#save').click(); await expect(p.locator('article.card', { hasText: game }).first()).toBeVisible({ timeout: 10000 }); await p.waitForTimeout(400); expect(lost).toEqual([]); // keine Live-Verbindung bei Entwürfen
  await p.goto('/c/' + withForm + '/anmeldung'); await expect(p.locator('main')).not.toContainText('gibt es nicht'); await expect(p.locator('[data-k=email]').first()).toBeVisible();
  // aus der Con-Auswahl: Vorschau, die nichts sendet – mit dem Hinweis, was Besucher zurzeit sehen; zurück geht es zur echten Seite
  await p.locator('#ls-pick').click(); await p.locator('#ls-menu a', { hasText: 'Anmeldeseite (Vorschau)' }).click(); const bar = p.locator('main .banner', { hasText: 'Vorschau der Anmeldeseite' });
  await expect(bar).toContainText('nichts gesendet'); await expect(p.locator('[data-k=email]').first()).toBeVisible(); await clean(p);
  await bar.getByRole('link', { name: 'Echte Anmeldeseite öffnen' }).click(); await expect(p.locator('[data-k=email]').first()).toBeVisible(); await expect(p.locator('main .banner', { hasText: 'Vorschau' })).toHaveCount(0);
});

test('Leeres Passwort: Hinweis am Formular, nichts wird abgeschickt', async ({ open }) => {
  const p = await open('gast', '/'), sent = []; p.on('request', r => { if (/login/.test(r.url())) sent.push(r.url()); });
  await p.locator('#admin-btn').click(); for (let i = 0; i < 6; i++) await p.locator('#login-form [type=submit]').click();
  await expect(p.locator('#login-err')).toHaveText('Bitte das Passwort eingeben.'); await expect(p.locator('#login-pw')).toBeFocused(); expect(sent).toEqual([]);
});

test('Verwaltung: Handy drehen löscht keine Eingaben, alte Meldungen bleiben nicht über dem nächsten Bereich stehen', async ({ open }) => {
  const p = await open('admin', V + '#personen'); await p.setViewportSize({ width: 390, height: 780 }); await p.locator('#pp-neu').click();
  const f = p.locator('.pp-new input'); await f.nth(0).fill('Helga'); await f.nth(1).fill('Hansen');
  await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(300); await expect(f.nth(0)).toHaveValue('Helga'); await expect(f.nth(1)).toHaveValue('Hansen');
  await expect(p.locator('#nav')).toBeVisible(); await p.setViewportSize({ width: 390, height: 780 }); await p.waitForTimeout(300); await expect(f.nth(1)).toHaveValue('Hansen'); await clean(p);
  await p.locator('.pp-new .btn-primary').click(); await expect(p.locator('#toast')).toBeVisible(); await p.waitForTimeout(800);
  await p.evaluate(() => { location.hash = '#raeume'; }); await expect(p.locator('#toast')).toBeHidden();
});

/** Laufende Con mit Räumen und Tischen, dazu angemeldete Personen: { slug, C, day(n), as: { Vorname: { token, id, storage } } } */
const laufend = async names => {
  const slug = 'pw-' + id().toLowerCase(), day = n => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }), K = 'c/' + slug + '/', con = { name: 'Con ' + slug, slug, firstDay: day(-1), lastDay: day(2), startTime: '00:00', endTime: '23:00' }, as = {};
  await api('cons', con, admin()); await api('cons/status', { slug, status: 'active' }, admin());
  await api(K + 'orga/rooms', { rooms: [{ name: 'Saal' }, { name: 'Kapelle' }] }, admin()); await api(K + 'orga/tische', { spots: [{ name: '3', room: 'Saal' }] }, admin());
  await api(K + 'orga/settings', { ...con, tableFields: { room: true, spot: true, duration: true, description: true } }, admin());
  for (const n of names) { const r = await api(K + 'identify', { name: n + ' Test', firstName: n, lastName: 'Test', pin: '4826' }), x = { ...r.person, token: r.token }; as[n] = { token: r.token, id: x.id, storage: { ['cv.' + slug + '.people']: JSON.stringify({ [x.name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')]: x }), ['cv.' + slug + '.push.hint']: '1' } }; }
  return { slug, K, day, as };
};
const nein = async p => { if (await p.locator('#confirmmodal[open]').count()) await p.locator('#confirm-no').click(); };

test('Partie verlegt, dann gelöscht: Mitspielende sehen es sofort und auch nach dem Neuladen', async ({ open }) => {
  const { slug, K, day, as } = await laufend(['Hanna', 'Anton']), t = { day: day(1), clock: '14:00', game: 'Brass', room: 'Saal', spot: '3', maxPlayers: 4, hostPlays: true, durationMin: 120 };
  const tid = (await api(K + 'tables', t, '', as.Hanna.token)).id; await api(K + 'tables/' + tid + '/join', {}, '', as.Anton.token);
  const p = await open('gast', '/c/' + slug, { storage: as.Anton.storage }), news = p.locator('.tnews'); await expect(p.locator('#status-txt')).toContainText('Aktualisiert'); await p.waitForTimeout(500); await nein(p); await expect(news).toHaveCount(0);
  await api(K + 'tables/' + tid + '/edit', { ...t, clock: '16:30', room: 'Kapelle', spot: '' }, '', as.Hanna.token);
  await expect(news).toContainText('„Brass“ wurde verlegt. Jetzt:', { timeout: 10000 }); await expect(news).toContainText('16:30 · Kapelle'); await clean(p);
  await api(K + 'tables/' + tid + '/status', { status: 'deleted' }, '', as.Hanna.token); await expect(news).toContainText('findet nicht statt', { timeout: 10000 }); await expect(news).toHaveCount(1);
  await p.reload(); await expect(news).toContainText('findet nicht statt'); await nein(p); await news.locator('button').click(); await expect(news).toHaveCount(0); await p.reload(); await p.waitForTimeout(700); await expect(news).toHaveCount(0);
  // Von der Leitung entfernt → Hinweis; auf dem Gerät abgemeldet → keiner
  const t2 = (await api(K + 'tables', { ...t, game: 'Catan' }, '', as.Hanna.token)).id, t3 = (await api(K + 'tables', { ...t, game: 'Heat', clock: '18:00', spot: '' }, '', as.Hanna.token)).id; for (const x of [t2, t3]) await api(K + 'tables/' + x + '/join', {}, '', as.Anton.token);
  await p.reload(); await expect(p.locator('#status-txt')).toContainText('Aktualisiert', { timeout: 15000 }); await p.waitForTimeout(700); // erst wenn die Seite den Stand kennt, kann sie merken, dass etwas fehlt
  const seat = (await api(K + 'board')).tables.find(x => x.id === t2).players.find(x => x.personId === as.Anton.id).id;
  await api(K + 'tables/' + t2 + '/remove', { seatId: seat }, '', as.Hanna.token); await expect(news).toContainText('Bei „Catan“', { timeout: 10000 }); await expect(news).toContainText('nicht mehr eingetragen');
  await p.evaluate(k => localStorage.setItem(k, '{}'), 'cv.' + slug + '.people'); await p.reload(); await expect(p.locator('#status-txt')).toContainText('Aktualisiert'); await p.waitForTimeout(700); await expect(news).toHaveCount(0);
});

test('Tisch eröffnen: fehlender Raum steht am Feld; Folgetisch nach Mitternacht am nächsten Tag; eigenes Löschen ohne Hinweis', async ({ open }) => {
  const { slug, K, day, as } = await laufend(['Hanna', 'Anton']), p = await open('gast', '/c/' + slug, { storage: as.Hanna.storage }); await expect(p.locator('#status-txt')).toContainText('Aktualisiert'); await p.waitForTimeout(400); await nein(p);
  await p.locator('#create:visible, #fab:visible').first().click(); await p.fill('#spiel', 'Azul'); await p.locator('#save').click();
  await expect(p.locator('#modal-error')).toHaveText('Bitte wähle einen Raum.'); await expect(p.locator('#modal-error')).toBeInViewport(); expect(await p.locator('#modal-error').evaluate(e => !!e.nextElementSibling?.contains(document.querySelector('#rooms')))).toBe(true); await clean(p);
  await p.locator('#modal [data-close]:visible').first().click(); await p.waitForTimeout(400); // Schließen geht über „Zurück“
  const tid = (await api(K + 'tables', { day: day(1), clock: '22:30', game: 'Spätpartie', room: 'Saal', spot: '3', maxPlayers: 4, hostPlays: true, durationMin: 120 }, '', as.Hanna.token)).id;
  await p.goto('/c/' + slug + '?t=' + tid); const card = p.locator('article.card', { hasText: 'Spätpartie' }).first(), manage = async () => { if (!await card.locator('button:visible', { hasText: 'Verwalten' }).count()) await card.locator('button[aria-label=Mehr]:visible').click(); await card.locator('button:visible', { hasText: 'Verwalten' }).click(); };
  await expect(card).toBeVisible(); await p.waitForTimeout(500); await nein(p); await manage(); await p.locator('dialog[open] button', { hasText: 'Neuer Tisch mit diesen' }).click(); await expect(p.locator('#uhrzeit')).toHaveValue('00:30');
  expect(await p.evaluate(() => document.querySelector('input[name=tag]:checked').parentElement.innerText.trim().slice(0, 2))).toBe(new Date(day(2) + 'T12:00:00Z').toLocaleDateString('de-DE', { weekday: 'short' }).slice(0, 2));
  await p.locator('#modal [data-close]:visible').first().click(); await manage(); await p.locator('dialog[open] button', { hasText: 'Tisch löschen' }).click(); await p.locator('#confirm-yes').click(); await expect(card).toHaveCount(0); await p.waitForTimeout(800); await expect(p.locator('.tnews')).toHaveCount(0);
});

test('Neu laden ganz oben: Die Seite bleibt oben, die Filterzeile sichtbar', async ({ open }) => {
  const { slug, K, day, as } = await laufend(['Hanna']); for (let h = 10; h < 18; h++) await api(K + 'tables', { day: day(0), clock: '23:' + h, game: 'Spiel ' + h, room: 'Saal', maxPlayers: 4, hostPlays: h === 10, durationMin: 60 }, '', as.Hanna.token);
  const p = await open('gast', '/c/' + slug, { storage: as.Hanna.storage }); await expect(p.locator('article.card, .dauer').first()).toBeVisible();
  for (let i = 0; i < 3; i++) { await p.evaluate(() => scrollTo(0, 600)); await p.waitForTimeout(150); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200); await p.reload(); await expect(p.locator('article.card, .dauer').first()).toBeVisible(); await p.waitForTimeout(700); expect(await p.evaluate(() => scrollY)).toBe(0); await expect(p.locator('#f-free')).toBeVisible(); }
});

test('Verwaltung: Fehlendes steht am Feld – neue Con, Programmpunkt, Rezept', async ({ open }) => {
  const p = await open('admin', '/#/neu'), leer = p.locator('input[name=n-mode][value=leer]'); await p.locator('input[name=n-mode][value=leer], #n-from').first().waitFor({ state: 'attached' }); if (await leer.count()) { await leer.check({ force: true }); await p.locator('form.wiz [type=submit]').click(); }
  await p.locator('#n-from').waitFor(); await p.locator('form.wiz [type=submit]').click();
  await expect(p.locator('.f:has(#n-name) .f-err')).toHaveText('Bitte einen Namen für die Con eingeben.'); await expect(p.getByText('Bitte einen Namen für die Con eingeben.').filter({ visible: true })).toHaveCount(1); await expect(p.locator('#n-name')).toBeFocused(); await clean(p);
  await p.fill('#n-name', 'Probe-Con'); await p.locator('#n-name').blur(); await expect(p.locator('.f:has(#n-name) .f-err')).toHaveCount(0);
  await p.goto(V + '#programm'); await p.locator('main button:visible', { hasText: 'Programmpunkt' }).first().click(); await p.locator('main button:visible', { hasText: 'Programmpunkt anlegen' }).click();
  await expect(p.locator('main .f-err')).toHaveText('Bitte einen Titel eingeben.'); await clean(p); await p.keyboard.type('Quiz'); await expect(p.locator('main .f-err')).toHaveCount(0);
  await p.goto(V + '#rezepte'); await p.locator('main button:visible', { hasText: 'Neues Rezept' }).click(); await p.locator('main button:visible', { hasText: /^Speichern/ }).click(); await expect(p.locator('main .f-err')).toHaveText('Bitte einen Namen für das Rezept eingeben.');
});

test('Zahlungsinfo getippt, dann gleich ins Kontofeld: Die Eingabe geht nicht verloren', async ({ open }) => {
  const p = await open('admin', V + '#zahlung'), t = p.locator('main .rich-ed textarea'); await p.locator('#pay-holder').waitFor(); await expect(async () => { for (const f of ['#pay-iban', '#pay-holder']) { await p.fill(f, ''); await expect(p.locator(f)).toHaveValue('', { timeout: 500 }); } }).toPass();
  await t.click(); await t.press('End'); await p.keyboard.type(' Danke'); await p.locator('#pay-holder').click(); await p.keyboard.type('Testkonto'); await expect(p.locator('#pay-holder')).toHaveValue('Testkonto'); await expect(p.locator('#pay-holder')).toBeFocused();
  await t.fill('Empfänger: Verein, IBAN DE89 3704 0044 0532 0130 00'); await expect(p.locator('.pay-found')).toContainText('steht schon ein Konto'); await p.locator('.pay-found button').click(); await expect(p.locator('#pay-iban')).toHaveValue(/DE89/); await expect(p.locator('.pay-found')).toContainText('stehen doppelt');
  // Lange Meldung in der Speicherleiste: am Handy über den Knöpfen, nicht in einer schmalen Spalte daneben
  await p.fill('#pay-iban', 'DE66 0000 0000 0000 0000 42'); await expect(p.locator('#save-state')).toContainText('andere IBAN'); expect(await p.evaluate(() => document.getElementById('save-state').getBoundingClientRect().width)).toBeGreaterThan(280); await clean(p);
});

test('Orga-Link: Hilfe vor Ort – Vorplanung, Preise, Rechnungen und Einladungen fehlen; einziger Raum ist beim Tisch-Eröffnen schon gewählt', async ({ open }) => {
  const { slug, K } = await laufend([]); await api(K + 'orga/module', { modules: { rechnung: true } }, admin()); await api(K + 'orga/rooms', { rooms: [{ name: 'Saal' }] }, admin());
  const { key } = await api(K + 'orga/keys', { label: 'Olaf' }, admin()), p = await open('gast', '/c/' + slug + '?admin=' + key); await p.waitForTimeout(900); await nein(p);
  await p.locator('#create:visible, #fab:visible').first().click(); await expect(p.locator('input[name=raum]')).toHaveCount(1); await expect(p.locator('input[name=raum]')).toBeChecked();
  const weg = /#(con|aussehen|module|anmeldung|texte|zimmer|essen|zahlung|einladungen|rechnung|ausgaben|orgalinks)$/, links = q => q.evaluate(() => [...document.querySelectorAll('a[href*="#"]')].map(a => a.getAttribute('href')));
  await p.goto('/c/' + slug + '/verwaltung'); await expect(p.locator('body')).toContainText('Teilnehmende'); await expect(p.locator('body')).not.toContainText('Anmeldung einrichten'); expect((await links(p)).filter(h => weg.test(h))).toEqual([]);
  for (const h of ['rechnung', 'einladungen', 'essen']) { await p.goto('/c/' + slug + '/verwaltung#' + h); await p.waitForTimeout(400); await expect(p.locator('main')).not.toContainText(/Rechnungsaussteller|Von Hand|Tarife/); }
  await clean(p);
});

test('Orga-Link zu einem Entwurf: gleich mit Namen und Tagen der Con, ohne „gibt es nicht“', async ({ open }) => {
  const slug = 'pw-' + id().toLowerCase(); await api('cons', { name: 'Entwurf ' + slug, slug, firstDay: '2027-05-01', lastDay: '2027-05-03', startTime: '14:00', endTime: '12:00' }, admin());
  const { key } = await api('c/' + slug + '/orga/keys', { label: 'Olaf' }, admin()), p = await open('gast', '/c/' + slug + '?admin=' + key, { allow: [404] }); // die erste Abfrage kommt noch ohne Zugang
  await expect(p.locator('header')).toContainText('Entwurf ' + slug); await expect(p.locator('#days')).toContainText('Mo'); await expect(p.locator('#days')).not.toContainText('Do'); await expect(p.locator('#status-txt')).toContainText('Aktualisiert'); await expect(p.locator('body')).not.toContainText('gibt es nicht'); await clean(p);
});

test('Küche: Ausdruck ohne Namen nennt nur Anzahlen, der mit Namen alle Personen', async ({ open }) => {
  const p = await open('admin', '/c/demo/verwaltung#kueche'); await expect(p.locator('.allergy-list').first()).toBeVisible();
  const names = [...new Set(await p.locator('.allergy-list .al-name').allTextContents())]; expect(names.length).toBeGreaterThan(2);
  await p.evaluate(() => { const o = window.open.bind(window); window.open = (...a) => { const w = o(...a); if (w) w.print = () => {}; return w; }; });
  const print = async label => { const [w] = await Promise.all([p.waitForEvent('popup'), p.getByRole('button', { name: label, exact: true }).click()]); await expect(w.locator('h1')).toBeVisible(); const t = await w.locator('body').innerText(); await w.close(); return t; };
  const mit = await print('Mit Namen drucken'), ohne = await print('Ohne Namen drucken');
  for (const n of names) { expect(mit).toContain(n); expect(ohne).not.toContain(n); }
  expect(ohne).toMatch(/Nüsse\s+Angegeben: „.+“\s+\d+ Person/); expect(ohne).toMatch(/vegan\s+\d+ Person/); await clean(p);
});
test('Allergien: der Ausdruck ohne Namen verliert keine Angabe und nennt niemanden; die Anmeldung bittet um das Gespräch mit der Orga', async ({ open }) => {
  const essen = await eigene(1, { meals: { offered: true, nightRule: 'optional', dayRule: 'optional', prices: {} } }), ohneEssen = await eigene(), K = 'c/' + essen + '/', day = (await api(K + 'anmeldung')).con.firstDay;
  const regs = []; for (const [firstName, allergies] of [['Olga', 'Nüsse oder Erdbeeren'], ['Paul', 'Paul verträgt keine Milch (Kiwi)']]) regs.push(await api(K + 'anmeldung', { email: firstName.toLowerCase() + '@example.org', inviteOk: false, persons: [{ firstName, lastName: 'Probe', stay: 'day', days: [day], meals: true, allergies }] }));
  for (const r of (await api(K + 'orga/anmeldung/liste', undefined, admin())).registrations) await api(K + 'orga/anmeldung/entscheiden', { ids: [r.id], decision: 'zusage', subject: 'Zusage', body: 'Hallo {Vorname}, du bist dabei.' }, admin());
  const p = await open('admin', '/c/' + essen + '/verwaltung#kueche'); await expect(p.locator('.allergy-list').first()).toContainText('Erdbeeren');
  await p.evaluate(() => { const o = window.open.bind(window); window.open = (...a) => { const w = o(...a); if (w) w.print = () => {}; return w; }; });
  const [w] = await Promise.all([p.waitForEvent('popup'), p.getByRole('button', { name: 'Ohne Namen drucken', exact: true }).click()]); await expect(w.locator('h1')).toBeVisible(); const t = await w.locator('body').innerText(); await w.close();
  expect(t).toMatch(/Erdbeeren\s+Angegeben: „Nüsse oder Erdbeeren“\s+1 Person/); expect(t).toMatch(/Kiwi\s+Angegeben: „.+“\s+1 Person/); expect(t).toContain('„[Name] verträgt keine Milch (Kiwi)“'); expect(t).not.toMatch(/Olga|Paul|Probe/); await clean(p);
  // Meine Anmeldung und Formular: Hinweis genau einmal, auch bei mehreren Personen; ohne Verpflegung keiner
  const m = await open('gast', '/c/' + essen + '/anmeldung#t=' + regs[0].token); await expect(m.locator('.reg-al')).toHaveCount(1); await expect(m.locator('.reg-al')).toContainText('unbedingt direkt mit der Orga'); await clean(m);
  const f = await open('gast', '/c/' + essen + '/anmeldung'); await f.locator('[data-k=email]').fill('neu@example.org'); await expect(f.locator('.reg-al')).toBeHidden();
  for (let n = 0; n < 4 && !await f.locator('.reg-al:visible').count(); n++) { await f.evaluate(fill, 'Neu'); await next(f); }
  await expect(f.locator('.reg-al')).toBeVisible(); await expect(f.locator('.reg-al')).toContainText('auch, wenn du hier nichts einträgst'); await clean(f);
  await f.locator('.reg-steps button').first().click(); await f.locator('button:visible', { hasText: 'Begleitperson hinzufügen' }).click(); await expect(f.locator('.person')).toHaveCount(2); await expect(f.locator('.reg-al')).toHaveCount(1);
  const o = await open('gast', '/c/' + ohneEssen + '/anmeldung'); await expect(o.locator('[data-k=email]').first()).toBeVisible(); await expect(o.locator('.reg-al')).toHaveCount(0);
});
test('Küche: Ausdrucke holen immer den neuesten Stand; ohne Verbindung steht die alte Uhrzeit mit Hinweis darauf', async ({ open }) => {
  const slug = await eigene(1, { meals: { offered: true, nightRule: 'optional', dayRule: 'optional', prices: {} } }), K = 'c/' + slug + '/', day = (await api(K + 'anmeldung')).con.firstDay;
  const neu = async (firstName, allergies) => { await api(K + 'anmeldung', { email: firstName.toLowerCase() + '@example.org', inviteOk: false, persons: [{ firstName, lastName: 'Probe', stay: 'day', days: [day], meals: true, allergies }] });
    const r = (await api(K + 'orga/anmeldung/liste', undefined, admin())).registrations.find(x => x.persons[0].firstName === firstName); await api(K + 'orga/anmeldung/entscheiden', { ids: [r.id], decision: 'zusage', subject: 'Zusage', body: 'Hallo {Vorname}, du bist dabei.' }, admin()); };
  await neu('Olga', 'Sellerie');
  const p = await open('admin', '/c/' + slug + '/verwaltung#kueche', { allow: [503] }), box = p.locator('.allergy-list').first(); await expect(box).toContainText('Sellerie');
  const { key } = await api(K + 'orga/kueche/links', { names: false, label: 'Test' }, admin()), k = await open('gast', '/c/' + slug + '/kueche#k=' + key, { allow: [503] }); await expect(k.locator('main')).toContainText('Sellerie');
  for (const x of [p, k]) await x.evaluate(() => { const o = window.open.bind(window); window.open = (...a) => { const w = o(...a); if (w) w.print = () => {}; return w; }; });
  const print = async (x, label) => { const [w] = await Promise.all([x.waitForEvent('popup'), x.getByRole('button', { name: label, exact: true }).click()]); await expect(w.locator('h1')).toBeVisible(); const t = await w.locator('body').innerText(); await w.close(); return t; };
  await p.locator('#k-print summary').click(); await neu('Paul', 'Lupine'); await expect(box).not.toContainText('Lupine'); // die offene Seite kennt Paul noch nicht
  for (const [x, label] of [[p, 'Ohne Namen drucken'], [p, 'Mit Namen drucken'], [k, 'Übersicht drucken']]) { const t = await print(x, label); expect(t).toContain('Lupine'); expect(t).not.toContain('Achtung'); }
  await expect(box).toContainText('Lupine'); await expect(k.locator('main')).toContainText('Lupine');
  await expect(p.locator('#k-print')).toHaveAttribute('open', ''); // aufgeklappte Liste bleibt beim Neuladen offen
  for (const x of [p, k]) await x.route(/\/(orga\/)?kueche$/, r => r.request().resourceType() === 'document' ? r.fallback() : r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"Kurz überlastet"}' }));
  await neu('Rita', 'Sesam');
  for (const [x, label] of [[p, 'Ohne Namen drucken'], [k, 'Übersicht drucken']]) { const t = await print(x, label); expect(t).toMatch(/Achtung: Stand von .+\. Der neueste Stand ließ sich gerade nicht laden\./); expect(t).toContain('Lupine'); expect(t).not.toContain('Sesam'); }
});
test('Kochplan und Einkaufsliste: beide Ausdrucke öffnen sich mit Uhrzeit, in der Verwaltung und über den Küchen-Link', async ({ open }) => {
  const slug = await eigene(1, { meals: { offered: true, nightRule: 'optional', dayRule: 'optional', prices: {} } }), K = 'c/' + slug + '/', day = (await api(K + 'anmeldung')).con.firstDay;
  await api(K + 'orga/meals', { essen: { [day]: { abend: '18:00' } }, selfCater: true }, admin());
  await api(K + 'orga/kochen/rezept', { day, meal: 'abend', title: 'Nudeln mit Tomaten', base: 4, target: 'alle', items: [{ name: 'Nudeln', amount: '500', unit: 'g' }], steps: ['Wasser kochen'] }, admin());
  const { key } = await api(K + 'orga/kueche/links', { names: false, label: 'Test' }, admin()), p = await open('admin', '/c/' + slug + '/verwaltung#kochen'), k = await open('gast', '/c/' + slug + '/kueche#k=' + key);
  for (const [x, labels] of [[p, ['Einkaufsliste drucken', 'Kochplan & Bestellungen drucken']], [k, ['Einkaufsliste drucken', 'Kochplan drucken']]]) for (const label of labels) {
    await expect(x.getByRole('button', { name: label, exact: true })).toBeVisible(); await x.evaluate(() => { window.__o ||= window.open.bind(window); window.open = (...a) => { const w = window.__o(...a); if (w) w.print = () => {}; return w; }; });
    const [w] = await Promise.all([x.waitForEvent('popup'), x.getByRole('button', { name: label, exact: true }).click()]); await expect(w.locator('h1')).toContainText(label.startsWith('Einkauf') ? 'Einkaufsliste · ' : 'Kochplan und Bestellungen · ');
    const t = await w.locator('body').innerText(); expect(t).toMatch(/Stand \d{1,2}\.\d{1,2}\.\d{4}, \d{2}:\d{2}/); expect(t).not.toMatch(/undefined|\{\*\}|Achtung: Stand/); expect(t).toContain('Nudeln'); await w.close();
  }
  await clean(p); await clean(k);
});
test('Küche: gleiche Allergien in einer Zeile mit Anzahl, Namen und Tage erst unter „Mehr“', async ({ open }) => {
  const p = await open('admin', '/c/demo/verwaltung#kueche'), box = p.locator('.allergy-list').first(), row = box.locator('.al > li', { hasText: 'Nüsse' }).first();
  await expect(row).toContainText(/\d+ Person/); await expect(row.locator('.al-name').first()).toBeHidden(); await row.locator('.zl-b').click(); await expect(row.locator('.al-name').first()).toBeVisible(); await expect(row.locator('.al-p small').first()).toContainText(/(Mo|Di|Mi|Do|Fr|Sa|So)/);
  const veg = p.locator('.diet-list .al > li').first(); await expect(veg.locator('.al-name').first()).toBeHidden(); await veg.locator('.zl-b').click(); await expect(veg.locator('.al-name').first()).toBeVisible(); await clean(p);
});

test('Küchen-Link: erstellen, öffnen ohne Anmeldung, drucken; gesperrt zeigt er nichts mehr', async ({ open }) => {
  const { slug, K } = await laufend([]); await api(K + 'orga/module', { modules: { essen: true } }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#kueche'), name = 'Jugendhof'; p.on('dialog', d => d.accept());
  await p.locator('main input[placeholder*="Jugendhof"]').fill(name); await p.locator('main button', { hasText: 'Küchen-Link erstellen' }).click();
  const url = p.locator('main input[readonly]').last(); await expect(url).toHaveValue(/\/kueche#k=/); const ziel = new URL(await url.inputValue()); await clean(p);
  const k = await open('gast', ziel.pathname + ziel.hash, { allow: [401, 403, 404, 410] }); await expect(k.locator('main')).toContainText('Nur zum Ansehen.'); await clean(k);
  await k.evaluate(() => { const o = window.open.bind(window); window.open = (...a) => { const w = o(...a); if (w) w.print = () => {}; return w; }; });
  const [w] = await Promise.all([k.waitForEvent('popup'), k.locator('button', { hasText: 'Übersicht drucken' }).click()]); await expect(w.locator('h1')).toBeVisible(); await w.close();
  await p.locator('main button', { hasText: 'Sperren' }).first().click(); await expect(p.locator('main')).not.toContainText('Sperren');
  await k.reload(); await expect(k.locator('body')).toContainText('nichts (mehr) zu sehen'); await expect(k.locator('body')).not.toContainText('Nur zum Ansehen.');
});
test('Küchen-Link in der Demo: ohne Namen steht kein Name auf der Seite, mit Namen schon; auch auf Englisch', async ({ open }) => {
  const a = await open('admin', '/c/demo/verwaltung#kueche'); await expect(a.locator('.allergy-list').first()).toBeVisible(); const namen = [...new Set(await a.locator('.allergy-list .al-name').allTextContents())]; expect(namen.length).toBeGreaterThan(2);
  const ohne = await open('gast', '/c/demo/kueche#k=demo-kueche-ohne-namen-ansehen'), mit = await open('gast', '/c/demo/kueche#k=demo-kueche-mit-namen-ansehen'), en = await open('gast', '/c/demo/kueche#k=demo-kueche-ohne-namen-ansehen', { lang: 'en' });
  await expect(ohne.locator('body')).toContainText('Das sind keine zusätzlichen Personen'); await expect(mit.locator('body')).toContainText('Das sind keine zusätzlichen Personen'); await expect(en.locator('body')).toContainText('They are not additional people');
  const o = await ohne.content(), m = await mit.content(); for (const n of namen) { expect(o).not.toContain(n); expect(m).toContain(n); }
  await clean(ohne); await clean(mit); await clean(en);
});

test('Fehler am Feld: fehlender Betreff und unbekannter Platzhalter in der Rundmail, vergebener Admin-Name', async ({ open }) => {
  const p = await open('admin', '/c/demo/verwaltung#rundmail', { allow: [400, 409] }), subj = p.locator('main input[aria-label=Betreff]'), box = p.locator('main textarea[aria-label=Text]').first(); await expect(subj).toBeVisible(); p.on('dialog', d => d.accept());
  await box.fill('Hallo {Vornme}, bis bald!'); await subj.fill('Infos'); await p.locator('main button.btn-primary').first().click(); await expect(p.locator('main .f-err')).toContainText('{Vornme}'); await expect(box).toBeFocused(); await clean(p);
  await p.goto('/#/einstellungen/admins'); const name = p.locator('main input[placeholder="z. B. kim"]'); await name.fill('x'); await p.getByRole('button', { name: 'Einladen', exact: true }).click();
  await expect(p.locator('.f-err')).toBeVisible(); await expect(name).toBeFocused(); await clean(p);
});

test('Laufende Partie: eine schmale Zeile mit Zeit, Ort und Spielerzahl; Antippen öffnet die Karte; zum Beginn von selbst', async ({ open }) => {
  const { slug, K, day, as } = await laufend(['Hanna', 'Anton']), mk = (game, clock, spot) => api(K + 'tables', { day: day(1), clock, game, room: 'Saal', spot, maxPlayers: 4, hostPlays: true, durationMin: 120 }, '', as.Hanna.token);
  await mk('Azul', '14:00', '3'); await mk('Brass', '16:00', '');
  const p = await open('gast', '/c/' + slug, { storage: as.Anton.storage }); await expect(p.locator('#status-txt')).toContainText('Aktualisiert'); const start = (await api(K + 'board')).tables.find(t => t.game === 'Azul').startMs;
  await p.clock.install({ time: start - 40e3 }); await p.reload(); await expect(p.locator('#status-txt')).toContainText('Aktualisiert'); await p.clock.runFor(1000); await nein(p);
  const tag = p.locator('#days button').nth(2); await tag.click(); const row = p.locator('.live-g .dauer'), azul = p.locator('article.card', { hasText: 'Azul' }); await expect(azul).toBeVisible(); await expect(row).toHaveCount(0);
  await p.clock.runFor(75e3); await expect(row).toHaveCount(1); await expect(azul).toHaveCount(0); await expect(p.locator('article.card', { hasText: 'Brass' })).toBeVisible();
  expect((await row.innerText()).replace(/\s+/g, ' ')).toBe('Azul Läuft 14:00–16:00 Uhr · Saal · Tisch 3 · 1/4 Spieler'); await clean(p);
  await row.locator('button').click(); await expect(azul.locator('button:visible', { hasText: 'Mitspielen' })).toBeVisible(); await expect(row).toHaveCount(0);
  await azul.locator('.card-toggle').click(); await expect(row).toHaveCount(1);
});

test('Farbschema: Vorschau in Hell und Dunkel, drei eigene Farben, Hinweis bei Nähe zu einer Signalfarbe', async ({ open }) => {
  const { slug, K } = await laufend([]), p = await open('admin', '/c/' + slug + '/verwaltung#aussehen'), panels = p.locator('.tp-p'), own = p.locator('.own-row input[type=text]');
  await expect(panels).toHaveCount(2); const v = (i, k) => panels.nth(i).evaluate((e, k) => getComputedStyle(e).getPropertyValue(k).trim(), k);
  await expect.poll(async () => await v(0, '--bg') !== await v(1, '--bg')).toBe(true); /* Farben kommen vom Server, bis dahin erben beide die Seite */ for (const i of [0, 1]) for (const t of ['Läuft', 'Warnung', 'Fehler', 'Regelerklärer benötigt']) await expect(panels.nth(i).locator('.tp-sig')).toContainText(t);
  // Hell und Dunkel nebeneinander, auch am Handy nichts abgeschnitten
  const [a, b] = [await panels.nth(0).boundingBox(), await panels.nth(1).boundingBox()]; expect(Math.abs(a.y - b.y)).toBeLessThan(2); expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
  expect(await p.evaluate(() => [...document.querySelectorAll('.schemes *')].filter(e => e.clientWidth && getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1).length)).toBe(0);
  await p.locator('.swatch', { hasText: 'Hafen' }).click(); await expect(own.nth(0)).toHaveValue('#1d4e89'); await expect(p.locator('.tp-hint')).toBeHidden(); const live = await v(0, '--live'), alt = await v(0, '--gold');
  // Nur die Vorschau wechselt: Die Seite selbst behält ihre Farben, bis gespeichert ist
  const seite = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brand').trim()), vorher = '#1e6b3c'; await expect.poll(() => v(0, '--brand')).toBe('#1d4e89'); await p.waitForTimeout(400); expect(await seite()).toBe(vorher); expect((await api(K + 'board')).con.theme).toBe('gruen');
  await own.nth(1).fill('#c04010'); await expect(p.locator('input[name=theme][value=eigen]')).toBeChecked(); await expect(p.locator('.tp-hint')).toContainText('Zweite Farbe'); expect(await v(0, '--gold')).not.toBe(alt); expect(await v(0, '--live')).toBe(live);
  await own.nth(1).fill('#c0'); await expect(own.nth(1)).toHaveAttribute('aria-invalid', ''); await own.nth(1).fill('#117a5c'); await expect(p.locator('.tp-hint')).toBeHidden(); await own.nth(2).fill('#8a3ea0');
  await p.locator('#savebar button.btn-primary').click(); await expect(p.locator('#savebar')).toBeHidden(); expect((await api(K + 'board')).con.theme).toBe('#1d4e89,#117a5c,#8a3ea0');
  await expect.poll(seite).toBe('#1d4e89');
  await p.reload(); await expect(own.nth(2)).toHaveValue('#8a3ea0'); await expect(p.locator('input[name=theme][value=eigen]')).toBeChecked(); await clean(p);
});

test('Mein Plan: geöffnet zeigt er einen verlegten Programmpunkt von selbst, ferne Termine in Tagen', async ({ open }) => {
  const { slug, K, as } = await laufend(['Hanna']), con = await api(K + 'board'), day = con.con.days.at(-1).date, put = x => api(K + 'orga/programm', { title: 'Quiz', day, from: '20:00', to: '22:00', note: '', ...x }, admin());
  const { programme: [{ id: pid }] } = await put({ id: '', room: 'Raum Eins' }), p = await open('gast', '/c/' + slug, { storage: as.Hanna.storage }); await expect(p.locator('#status-txt')).toContainText('Aktualisiert'); await nein(p);
  await p.locator('#f-plan').click(); const plan = p.locator('#plan-body'); await expect(plan).toContainText('Raum Eins');
  await put({ id: pid, room: 'Raum Zwei', from: '20:30' }); await expect(plan).toContainText('Raum Zwei', { timeout: 12000 }); await expect(plan).toContainText('20:30'); await expect(plan).not.toContainText('Raum Eins');
  await api(K + 'orga/programm/delete', { id: pid }, admin()); await expect(plan).not.toContainText('Quiz', { timeout: 12000 }); await clean(p);
  const far = 'pw-' + id().toLowerCase(), d = n => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }); await api('cons', { name: 'Fern', slug: far, firstDay: d(90), lastDay: d(91), startTime: '10:00', endTime: '18:00' }, admin()); await api('cons/status', { slug: far, status: 'active' }, admin());
  await api('c/' + far + '/orga/programm', { id: '', title: 'Quiz', day: d(90), from: '20:00', to: '22:00', room: '', note: '' }, admin()); const q = await open('admin', '/c/' + far); await expect(q.locator('#status-txt')).toContainText('Aktualisiert'); await nein(q); await q.locator('#f-plan').click(); await expect(q.locator('#pl-next')).toContainText('in 90 Tagen');
});

test('Gesperrte Pinnwand fragt nicht weiter ab', async ({ open }) => {
  const { slug, K } = await laufend([]), c = (await api(K + 'board')).con; await api(K + 'orga/settings', { name: c.name, subtitle: '', firstDay: c.firstDay, lastDay: c.lastDay, startTime: c.startTime, endTime: c.endTime, boardClosed: true }, admin());
  const p = await open('gast', '/c/' + slug, { allow: [401] }); await expect(p.locator('#gate')).toBeVisible(); let n = 0; p.on('request', r => { if (/\/board(\?|$)/.test(r.url())) n++; });
  await p.clock.install(); await p.reload(); await expect(p.locator('#gate')).toBeVisible(); n = 0; await p.clock.runFor(200e3); await p.waitForTimeout(300); expect(n).toBe(0);
});

test('„Tisch eröffnen“ passt in jeder Handybreite in den Knopf', async ({ open }) => {
  const p = await open('person', '/c/demo'); await expect(p.locator('#status-txt')).toContainText('Aktualisiert'); await nein(p); const bad = [];
  // auch mit klassischer Bildlaufleiste (15 px schmaler); gemessen wird, ob Symbol und Schrift innerhalb des Knopfs liegen
  for (const bar of [0, 15]) { await p.evaluate(b => { document.querySelector('.mobile-dock').style.right = b + 'px'; }, bar);
    for (const w of [320, 340, 360, 375, 390, 414, 430, 431, 445, 460, 461, 480, 520, 700]) {
      await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(60);
      const r = await p.evaluate(() => [...document.querySelectorAll('.mobile-dock .btn')].filter(e => e.getBoundingClientRect().width && getComputedStyle(e).display !== 'none').flatMap(e => { const o = e.getBoundingClientRect(), k = [...e.children].map(c => c.getBoundingClientRect()).filter(c => c.width); const l = Math.min(...k.map(c => c.left)), x = Math.max(...k.map(c => c.right)); return l < o.left || x > o.right ? [e.id + ' ' + Math.round(x - l) + '>' + Math.round(o.width)] : []; }));
      if (r.length) bad.push(w + (bar ? ' mit Leiste' : '') + ': ' + r.join(', '));
    } }
  expect(bad).toEqual([]);
});

test('„Springe zu …“ findet deutsche und englische Wörter, egal in welcher Sprache die Seite steht', async ({ open }) => {
  const W = { aussehen: 'Farben Farbe Design Farbschema color colours branding', con: 'Adresse Uhrzeit Zeitzone address venue timezone', module: 'Funktionen features', texte: 'Datenschutz privacy', zahlung: 'IBAN Überweisung Verwendungszweck PayPal bank+transfer payment+reference', anmeldung: 'Frist Kinder Stornofrist deadline minors',
    zimmer: 'Unterkunft Betten accommodation beds', essen: 'Tarif Preise fees discount', anmeldungen: 'Kontoabgleich Rückzahlung Papierkorb bank+statement refund participants', ankunft: 'einchecken check-in', export: 'Namensschilder badges', kueche: 'Allergien allergies', kochen: 'Einkaufsliste groceries',
    raeume: 'Raumplan Karte floor+plan map', infos: 'Nachricht announcement', programm: 'Turnier program tournament', druck: 'Tischaufsteller poster', orgalinks: 'Helfer organizers volunteers', datenschutz: 'DSGVO erase', ausgaben: 'Gewinn profit', rechnung: 'Quittung receipt', spiele: 'Flohmarkt marketplace', protokoll: 'Protokoll audit', historie: 'rückgängig undo' };
  for (const lang of ['de', 'en']) {
    const p = await open('admin', V, { lang }); await expect(p.locator('#vw-jump')).toBeVisible();
    expect(await p.evaluate(W => { const i = document.querySelector('#vw-jump'), bad = []; for (const [id, ws] of Object.entries(W)) for (const w of ws.split(' ')) { i.value = w.replace('+', ' '); i.dispatchEvent(new Event('input', { bubbles: true })); if (!document.querySelector('#vw-jump-res a[href="#' + id + '"]')) bad.push(w + ' → ' + id); } return bad; }, W), lang).toEqual([]);
  }
});

test('Protokoll: Suche auf Englisch, der Cursor bleibt beim Tippen im Feld', async ({ open }) => {
  const { slug, K } = await laufend([]); await api(K + 'orga/infos', { title: 'Hallo', text: 'Test' }, admin()).catch(() => {}); const p = await open('admin', '/c/' + slug + '/verwaltung#protokoll', { lang: 'en' });
  const f = p.locator('#log-q'); await expect(p.locator('.log-e').first()).toBeVisible(); const word = (await p.locator('.log-e b').first().innerText()).split(' ')[0]; await f.pressSequentially(word, { delay: 120 }); await expect(p.locator('.log-e').first()).toContainText(word);
  await f.pressSequentially('qqq', { delay: 200 }); await expect(p.locator('.log-e')).toHaveCount(0); await expect(f).toHaveValue(word + 'qqq'); await expect(f).toBeFocused();
});

test('Anmeldung: Aufsichtsperson folgt der Namenskorrektur, gleiche Vornamen in den Kosten unterscheidbar', async ({ open }) => {
  const p = await open('gast', '/c/demo/anmeldung'), a = p.locator('.person').nth(0), b = p.locator('.person').nth(1), set = async (x, f, l) => { await x.locator('[data-k=first]').fill(f); await x.locator('[data-k=last]').fill(l); }, ward = b.locator('[data-k=guardian]');
  await p.locator('button', { hasText: 'Begleitperson hinzufügen' }).click(); await expect(b.locator('[data-k=first]')).toBeFocused(); await set(a, 'Mira', 'Somer'); await set(b, 'Mira', 'Klein'); const u18 = b.locator('input[aria-label="Unter 18"]'); await u18.evaluate(e => e.scrollIntoView({ block: 'center' })); await u18.check({ force: true }); // sonst liegt er je nach Schrift unter der festen Leiste
  await expect(ward).toHaveValue('Mira Somer'); await a.locator('[data-k=last]').fill('Sommer'); await expect(ward).toHaveValue('Mira Sommer');
  await a.locator('[data-k=first]').fill('Ina'); await expect(ward).toHaveValue('Ina Sommer');
  // Selbst eingetragener Name bleibt
  await ward.fill('Oma Else'); await a.locator('[data-k=last]').fill('Berg'); await expect(ward).toHaveValue('Oma Else'); await clean(p);
  // Bis zum Abschluss: gleiche Vornamen stehen mit Nachnamen in den Kosten
  await a.locator('[data-k=first]').fill('Mira'); await p.locator('[data-k=email]').fill('mira@example.org'); for (let n = 0; n < 5 && !await p.locator('.cost-who').first().isVisible(); n++) { await p.evaluate(fill, 'Berg'); await next(p); }
  await expect(p.locator('.cost-who')).toContainText(['Mira Berg', 'Mira Klein']); await clean(p);
});

test('Anmeldung: Zwei teilen sich ein Zimmer, einer Person ist es egal; ein Kind steht bei seiner Aufsichtsperson', async ({ open }) => {
  const p = await open('gast', '/c/demo/anmeldung'), name = id(), card = p.locator('#rooms-card'), who = ['Tina', 'Kim', 'Max', 'Lea'];
  await p.locator('[data-k=email]').fill(name.toLowerCase() + '@example.org');
  for (let i = 0; i < 4; i++) {
    if (i) await p.locator('button', { hasText: 'Begleitperson hinzufügen' }).click();
    const x = p.locator('.person').nth(i); await x.locator('[data-k=first]').fill(who[i]); await x.locator('[data-k=last]').fill(name);
    if (i === 1) await x.locator('input[aria-label="Unter 18"]').check(); // Aufsicht: Tina, die einzige Erwachsene
  }
  await next(p); await card.locator('input[value=split]').check();
  await expect(card.locator('select')).toHaveCount(3); // Tina und Kim zusammen in einer Zeile
  for (const n of ['Tina und Kim', 'Max']) await card.locator('select[aria-label="Zimmer für ' + n + '"]').selectOption('1');
  await expect(card).toContainText('Zimmer A: Tina, Kim und Max · Egal: Lea'); await clean(p);
  for (let n = 0; n < 6 && !await p.locator('.banner.ok').count(); n++) { await p.evaluate(fill, name); await next(p); }
  await expect(p.locator('.kv dd', { hasText: /zusammen mit|getrennt von/ })).toHaveText(['zusammen mit Kim und Max', 'zusammen mit Tina und Max', 'zusammen mit Tina und Kim']);
});

test('Anmeldung: Zimmer selbst aufteilen, in „Meine Anmeldung“ sehen und auf „Alle zusammen“ ändern', async ({ open }) => {
  const p = await open('gast', '/c/demo/anmeldung'), name = id(), card = p.locator('#rooms-card'), who = ['Tina', 'Max', 'Lea'];
  await p.locator('[data-k=email]').fill(name.toLowerCase() + '@example.org');
  for (let i = 0; i < 3; i++) {
    if (i) await p.locator('button', { hasText: 'Begleitperson hinzufügen' }).click();
    const x = p.locator('.person').nth(i); await x.locator('[data-k=first]').fill(who[i]); await x.locator('[data-k=last]').fill(name);
  }
  await p.evaluate(fill, name); await next(p);
  await expect(card).toBeVisible(); await card.locator('input[value=split]').check();
  for (const [n, room] of [['Tina', '1'], ['Max', '1'], ['Lea', '2']]) await card.locator('select[aria-label="Zimmer für ' + n + '"]').selectOption(room);
  await expect(card).toContainText('Zimmer A: Tina und Max · Zimmer B: Lea'); await clean(p);
  for (let n = 0; n < 5 && !await p.locator('.banner.ok').count(); n++) { await p.evaluate(fill, name); await next(p); } // „fill“ lässt die schon getroffene Aufteilung stehen
  const dd = p.locator('.kv dd', { hasText: /zusammen mit|getrennt von/ });
  await expect(dd).toHaveText(['zusammen mit Max; getrennt von Lea', 'zusammen mit Tina; getrennt von Lea', 'getrennt von Tina und Max']); await clean(p);
  await p.locator('button', { hasText: 'Anmeldung ändern' }).click(); await next(p); await expect(card.locator('input[value=split]')).toBeChecked();
  await card.locator('input[value=together]').check(); await clean(p);
  for (let n = 0; n < 3 && await p.locator('.reg-next:visible').count(); n++) await next(p);
  await expect(p.locator('#cost')).toContainText('Zimmeraufteilung: Alle zusammen in ein Zimmer'); await p.locator('.reg-go').click();
  await expect(dd).toHaveText(['zusammen mit Max und Lea', 'zusammen mit Tina und Lea', 'zusammen mit Tina und Max']); await clean(p);
});

test('Anmeldung: Sprachwechsel im Abschluss behält Schritt, Tarif und Bemerkung, nichts bleibt liegen', async ({ open }) => {
  const p = await open('gast', '/c/demo/anmeldung'), name = id(), last = p.locator('main h2.step-h'), note = p.locator('[data-step="4"] textarea').first(); await p.locator('[data-k=email]').fill(name.toLowerCase() + '@example.org');
  for (let n = 0; n < 5 && !await note.isVisible(); n++) { await p.evaluate(fill, name); await next(p); } await expect(note).toBeVisible();
  const tariff = () => p.evaluate(() => document.querySelector('input[name=tariff0]:checked')?.value); await p.evaluate(() => document.querySelectorAll('input[name=tariff0]')[1].click()); const t = await tariff(); expect(t).toBeTruthy(); await note.fill('Komme später'); await p.evaluate(() => scrollTo(0, 0));
  await Promise.all([p.waitForEvent('load'), p.evaluate(() => window.CV.setLang('en'))]); await expect(note).toBeVisible(); await expect(note).toHaveValue('Komme später'); expect(await tariff()).toBe(t); await expect(last).toContainText('4');
  expect(await p.evaluate(() => Object.keys(sessionStorage).filter(k => /sprachwechsel/.test(k)))).toEqual([]); expect(await p.evaluate(() => JSON.stringify(localStorage))).not.toContain('Komme später');
  // Normales Neuladen: wie bisher nur der Entwurf ohne Tarif und Bemerkung
  await p.reload(); await expect(p.locator('[data-k=email]')).toBeVisible(); await expect(p.locator('[data-k=email]')).toHaveValue(name.toLowerCase() + '@example.org'); expect(await tariff()).toBeUndefined(); await expect(note).toHaveValue('');
});

test('Vorlagen: Hinweis „keine Rechtsberatung“ sichtbar, vor dem Einfügen zu bestätigen, Zeile bleibt als offene Stelle', async ({ open }) => {
  const W = { de: ['Impressum-Vorlage einfügen', 'Datenschutz-Vorlage einfügen', 'Vorlage, keine Rechtsberatung', 'Angaben gemäß'], en: ['Insert legal notice template', 'Insert privacy template', 'Template, not legal advice', 'Information according'] };
  for (const lang of ['de', 'en']) for (const [k, path, sel, first] of [[0, '/#/einstellungen/impressum', '#imp-text', W[lang][3]], [1, V + '#texte', '.rich-ed textarea', lang === 'en' ? 'Privacy notice' : 'Datenschutzhinweise']]) {
    const p = await open('admin', path, { lang }), btn = p.locator('button', { hasText: W[lang][k] }).first(), d = p.locator('#tpl-dlg'); await expect(btn).toBeVisible(); await expect(p.locator('.tpl-note').first()).toContainText(W[lang][2]);
    const ta = k ? p.locator('.card', { has: btn }).locator('textarea') : p.locator(sel), before = await ta.inputValue(), ok = d.locator('.btn-primary');
    await btn.click(); await expect(d).toContainText(W[lang][2]); await expect(ok).toBeDisabled(); await clean(p); await d.locator('.btn-ghost').click(); await expect(d).toHaveCount(0); expect(await ta.inputValue()).toBe(before);
    await btn.click(); await d.locator('input').check(); await ok.click(); await expect(d).toHaveCount(0); await expect.poll(() => ta.inputValue()).toMatch(new RegExp('^\\[' + W[lang][2] + '[^\\]\\n]+\\]\\n\\n' + first)); await clean(p);
  }
});

test('Farb-Vorschau: „Hell“ ist beim Öffnen auch im dunklen Modus hell, und zurück auf das erste Schema wechselt wieder', async ({ open }) => {
  const { slug } = await laufend([]), p = await open('admin', '/c/' + slug + '/verwaltung#aussehen'), hell = p.locator('.tp-p').first(), dunkel = p.locator('.tp-p').nth(1); await hell.waitFor();
  await p.emulateMedia({ colorScheme: 'dark' }); await p.reload(); await hell.waitFor();
  const bg = q => q.evaluate(e => getComputedStyle(e).getPropertyValue('--bg').trim() + '|' + getComputedStyle(e).getPropertyValue('--brand').trim()), licht = async q => { const h = (await bg(q)).split('|')[0].replace('#', ''); return parseInt(h.length === 3 ? h[0] + h[0] : h.slice(0, 2), 16); };
  await expect.poll(() => licht(hell)).toBeGreaterThan(200); await expect.poll(() => licht(dunkel)).toBeLessThan(80);
  const wahl = k => p.evaluate(v => { const i = [...document.querySelectorAll('input[type=radio]')].find(x => x.value === v); i.click(); }, k), gruen = await bg(hell);
  await wahl('blau'); await expect.poll(() => bg(hell)).not.toBe(gruen); await wahl('gruen'); await expect.poll(() => bg(hell)).toBe(gruen);
  // Nach einem Update darf keine Farbdatei der alten Version aus dem Zwischenspeicher kommen
  for (const u of ['/api/theme.css?t=gruen', '/c/' + slug + '/theme.css?t=gruen']) expect(await p.evaluate(async x => (await fetch(x)).headers.get('cache-control'), u), u).toBe('no-cache');
});

test('Zahlung: eigener Bereich, Verwendungszweck mit Beispiel, Kontodaten stehen nicht doppelt', async ({ open }) => {
  const { slug } = await laufend([]), p = await open('admin', '/c/' + slug + '/verwaltung#zahlung'), t = p.locator('main .rich-ed textarea'), ex = p.locator('.pay-ref .ref-ex'); await p.locator('#pay-iban').waitFor();
  await p.locator('[data-rule=refPrefix]').fill('spiele 27'); await expect(ex).toContainText('SPIELE27-0042'); await p.locator('[data-rule=refPrefix]').blur(); await expect(p.locator('[data-rule=refPrefix]')).toHaveValue('SPIELE27');
  const name = p.locator('.pay-ref').getByRole('switch'); if (!(await name.isChecked())) await name.click(); await expect(ex).toContainText('SPIELE27-0042 Anna Beispiel');
  await p.fill('#pay-holder', 'Testverein e. V.'); await p.fill('#pay-iban', 'DE89 3704 0044 0532 0130 00');
  await t.fill('Bitte überweise.\nEmpfänger: Testverein e. V.\nIBAN: DE89370400440532013000\nVerwendungszweck: {Verwendungszweck}\nFrist: 14 Tage.'); await expect(p.locator('.pay-found')).toContainText('stehen doppelt'); await clean(p);
  await p.locator('.pay-found button').click(); await expect(t).toHaveValue('Bitte überweise.\nFrist: 14 Tage.'); await expect(p.locator('.pay-found')).toBeHidden();
  // ohne Überweisung bleibt der Verwendungszweck erreichbar (PayPal und Co. brauchen ihn auch)
  await p.locator('.way[data-rule=payTransfer]').getByRole('switch').first().click(); await expect(p.locator('#pay-iban')).toHaveCount(0); await expect(p.locator('.pay-ref')).toBeVisible(); await clean(p);
  await p.goto('/c/' + slug + '/verwaltung#texte'); await p.locator('dialog.leave-pop').getByRole('button', { name: 'Ohne Speichern weiter' }).click(); await expect(p.locator('main')).toContainText('Infotext zur Con'); await expect(p.locator('main')).not.toContainText('Zahlungswege');
  await p.goto('/c/' + slug + '/verwaltung#rechtliches'); await expect(p.locator('main')).toContainText('Widerrufsrecht'); await expect(p.locator('main')).not.toContainText('Zahlungsart');
});

test('Zahlungsart auf der Anmeldeseite: folgt jeder Eingabe, nennt Unfertiges und steht nach dem Speichern genau so auf der echten Seite', async ({ open }) => {
  test.slow(); // fünfzehnmal speichern: Safari-Technik auf den Prüfrechnern braucht dafür länger als eine Minute
  const slug = await eigene(1, { payTransfer: true }), p = await open('admin', '/c/' + slug + '/verwaltung#zahlung'), line = p.locator('.ref-ex[role=status]'), miss = p.locator('.ref-ex[role=status] + .note'), way = k => p.locator('.way[data-rule=' + k + ']').getByRole('switch').first(); await p.locator('.pay-ways').waitFor();
  const steht = t => expect(line).toHaveText('Als Zahlungsart steht dort: ' + t); await steht('Überweisung'); await expect(miss).toBeHidden();
  // ohne weiteren Schalter: schon beim Tippen
  await way('payPaypal').click(); await expect(miss).toContainText('PayPal'); await steht('Überweisung'); await p.locator('[data-rule=paypalTo]').pressSequentially('MeinVerein'); await steht('Überweisung oder PayPal'); await expect(miss).toBeHidden();
  await p.locator('[data-rule=paypalTo]').fill('Mein Verein!'); await steht('Überweisung'); await p.locator('[data-rule=paypalTo]').fill('MeinVerein');
  await way('payWero').click(); await expect(miss).toContainText('Wero'); await p.locator('[data-rule=weroTo]').fill('verein@example.org'); await steht('Überweisung, PayPal oder Wero');
  await way('payOther').click(); await p.locator('[data-rule="other:0:name"]').fill('Bar vor Ort'); await expect(miss).toContainText('Bar vor Ort'); await p.locator('[data-rule="other:0:info"]').fill('am Einlass'); await steht('Überweisung, PayPal, Wero oder Bar vor Ort'); await expect(miss).toBeHidden(); await clean(p);
  // alle Kombinationen: Vorschau = echte Anmeldeseite (ganz ohne Weg lässt die App nicht speichern)
  const keys = ['payTransfer', 'payPaypal', 'payWero', 'payOther'];
  for (const n of [15, 14, 12, 13, 9, 8, 10, 11, 3, 2, 6, 7, 5, 4, 1]) { // alle 15 mit möglichst wenigen Klicks: von einer zur nächsten ändert sich fast immer nur ein Schalter
    for (const [i, k] of keys.entries()) if (await way(k).isChecked() !== !!(n >> i & 1)) await way(k).click();
    const names = ['Überweisung', 'PayPal', 'Wero', 'Bar vor Ort'].filter((_, i) => n >> i & 1), soll = names.length < 2 ? names[0] : names.slice(0, -1).join(', ') + ' oder ' + names.at(-1); await steht(soll);
    await p.locator('button:visible', { hasText: /^Speichern$/ }).first().click(); await expect(p.locator('#savebar')).toBeHidden(); expect((await api('c/' + slug + '/anmeldung')).payWay).toBe(soll);
  }
  await p.locator('summary', { hasText: 'selbst formulieren' }).click(); await p.locator('[data-rule=payWay]').fill('Nur bar'); await steht('Nur bar'); await p.locator('[data-rule=payWay]').fill(''); await steht('Überweisung'); await clean(p);
});

test('Beim Speichern nimmt der Bereich nichts an, bis die Antwort da ist – nichts Getipptes geht unbemerkt verloren', async ({ open }) => {
  const slug = await eigene(1, { payTransfer: true }), p = await open('admin', '/c/' + slug + '/verwaltung#zahlung', { allow: [500] }), info = p.locator('[data-rule=paymentText], textarea').first(); await p.locator('.pay-ways').waitFor();
  let los, halt = new Promise(r => { los = r; }), kaputt = false; await p.route('**/orga/anmeldung/einstellungen', async r => { await halt; return kaputt ? r.fulfill({ status: 500, json: { error: 'Probefehler' } }) : r.continue(); });
  await info.fill('Bitte bis Ende Mai.'); await p.locator('#save').click();
  await expect(p.locator('#save-state')).toHaveText('Wird gespeichert …'); await expect(p.locator('#main')).toHaveAttribute('inert', ''); await expect(p.locator('#save')).toBeDisabled();
  await p.evaluate(() => document.querySelector('#main textarea').focus()); await p.keyboard.type('verloren'); await expect(info).toHaveValue('Bitte bis Ende Mai.');
  los(); await expect(p.locator('#savebar')).toBeHidden(); await expect(p.locator('#main')).not.toHaveAttribute('inert'); await info.fill('Bitte bis Ende Juni.');
  kaputt = true; await p.locator('#save').click(); await expect(p.locator('#save-state')).toContainText('Probefehler'); await expect(p.locator('#main')).not.toHaveAttribute('inert'); await expect(info).toHaveValue('Bitte bis Ende Juni.'); await expect(p.locator('#save')).toBeEnabled(); // Fehler: alles bleibt stehen
});

test('Demo-Leiste: Einklappen sitzt links in derselben Ecke wie das Ausklappen, auch mit der Tastatur', async ({ open }) => {
  const p = await open('gast', '/c/demo/anmeldung', { storage: { 'cv.demo.barMin': '0' } }), bar = p.locator('.demo-bar'), tog = p.locator('.demo-tog'); await expect(tog).toBeVisible();
  const box = await tog.boundingBox(); expect(box.x).toBeLessThan(24); expect(box.y).toBeLessThan(24); await clean(p);
  await tog.click(); await expect(bar).toHaveClass(/demo-min/); await expect(tog).toBeHidden(); expect((await bar.boundingBox()).x).toBe(0); await expect(bar).toBeFocused();
  await p.keyboard.press('Enter'); await expect(bar).not.toHaveClass(/demo-min/); await expect(tog).toBeFocused(); await p.keyboard.press('Enter'); await expect(bar).toHaveClass(/demo-min/);
});

test('Topmenü: Allgemeines und gewählte Con sind durch eine Linie getrennt, jede Beschriftung passt in ihren Knopf', async ({ open }, info) => {
  test.skip(info.project.name.endsWith('-quer'), 'Breite wird hier selbst gesetzt');
  for (const lang of ['de', 'en']) { const p = await open('admin', V, { lang }), sep = p.locator('.ls-sep'); await expect(sep).toBeVisible();
    for (const width of [280, 320, 344, 360, 375, 390, 430, 479, 480, 768, 999, 1000, 1300]) {
      await p.setViewportSize({ width, height: 800 }); await p.waitForTimeout(60);
      const r = await p.evaluate(() => { const R = e => e.getBoundingClientRect(), s = R(document.querySelector('.ls-sep')), b = [...document.querySelectorAll('.ls-in .ls-b')].filter(e => e.offsetParent);
        return { links: s.left - R(document.querySelector('#ls-einstellungen')).right, rechts: R(document.querySelector('.ls-con')).left - s.right, raus: b.filter(e => R(e).right > innerWidth).length, schmal: Math.min(...b.map(e => R(e).width)), text: R(document.querySelector('#ls-cons .ls-t')).width > 2,
          eng: b.filter(e => !e.classList.contains('ls-pick')).filter(e => { const t = e.querySelector('.ls-t'), g = document.createRange(); g.selectNodeContents(t); const q = g.getBoundingClientRect(); return R(t).width > 2 && (q.left < R(e).left || q.right > R(e).right); }).map(e => e.textContent) }; });
      const wo = lang + ' ' + width; expect(r.links, wo).toBeGreaterThan(1); expect(r.rechts, wo).toBeGreaterThan(1); expect(r.eng, wo).toEqual([]); expect(r.raus, wo).toBe(0); expect(r.schmal, wo).toBeGreaterThan(35); expect(r.text, wo).toBe(width >= 310); // darunter nur Symbole
    } await p.context().close(); }
});

test('Küche: Tage und Mahlzeiten stehen in einer Zeile, kein Wort zerbricht – vom schmalen Handy bis zum Tablet neben dem Menü', async ({ open }, info) => {
  test.skip(info.project.name !== 'chrome-handy', 'Breite wird hier selbst gesetzt');
  for (const lang of ['de', 'en']) {
    const p = await open('admin', V + '#kueche', { view: { locale: lang === 'en' ? 'en-GB' : 'de-DE' } }); await p.context().addCookies([{ name: 'cv_lang', value: lang, url: new URL(p.url()).origin }]); await p.reload();
    await p.locator('main .ko-day').first().waitFor(); expect(await p.locator('main .ko-top .ko-c').count()).toBe(3); // vegetarisch, vegan, Allergie: die engste Fassung
    for (const width of [320, 344, 360, 375, 390, 412, 430, 431, 480, 560, 768, 820, 1024, 1280]) {
      await p.setViewportSize({ width, height: 700 });
      const two = await p.locator('main .ko-t > h3, main .ko-t > b').evaluateAll(l => l.filter(x => { const g = document.createRange(); g.selectNodeContents(x); return new Set([...g.getClientRects()].map(q => Math.round(q.top))).size > 1; }).map(x => x.textContent));
      expect(two, lang + ' ' + width).toEqual([]);
      const broken = await p.locator('main .ko-day .ko-t').evaluateAll(l => l.flatMap(x => { const out = [], w = document.createTreeWalker(x, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) for (const m of n.data.matchAll(/[^\s–-]+/g)) { const g = document.createRange(); g.setStart(n, m.index); g.setEnd(n, m.index + m[0].length); if (new Set([...g.getClientRects()].map(q => Math.round(q.top))).size > 1) out.push(m[0]); } return out; }));
      expect(broken, lang + ' ' + width).toEqual([]);
      // Zahlen stehen unter ihrer Spalte
      const off = await p.locator('main .ko').evaluate(k => { const right = x => Math.round(x.getBoundingClientRect().right), head = [...k.querySelectorAll('.ko-top .ko-n, .ko-top .ko-c')].map(right); return [...k.querySelectorAll('.ko-day .ko-r')].filter(z => [...z.querySelectorAll(':scope > .ko-n, :scope > .ko-c')].some((x, i) => Math.abs(right(x) - head[i]) > 1)).length; });
      expect(off, lang + ' ' + width).toBe(0); await clean(p);
    }
  }
});

test('Küche: Zahlen je Tag, volle Tage umschalten, Küchen-Link zeigt dasselbe; Essensabfragen erklären den Unterschied zur Anmeldung', async ({ open }) => {
  // Drei Tage; vegetarisch sind drei Personen, aber nie mehr als eine am selben Tag
  const slug = await eigene(2, { dayGuests: true, meals: { offered: true, dayGuests: 'optional', veg: true }, prices: { dayGuest: 0, dayGuestMeals: 0 }, askAllergies: true, admission: 'auto' });
  const D = [40, 41, 42].map(n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10));
  for (const [i, d] of D.entries()) await api('c/' + slug + '/anmeldung', { email: 'veg' + i + '@example.invalid', inviteOk: false, persons: [{ firstName: 'Vera' + 'abc'[i], lastName: 'Test', stay: 'day', days: [d], meals: true, diet: 'veg', allergies: i ? '' : 'Haselnuss' }] });
  await api('c/' + slug + '/orga/meals', { essen: {}, plan: Object.fromEntries(D.map(d => [d, ['mittag', 'abend']])) }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#kueche'), ko = p.locator('main .ko'), veg = p.locator('.diet-list'); await ko.waitFor();
  await expect(ko.locator('.ko-day')).toHaveCount(D.length); await expect(ko.locator('.ko-day').first().locator('.ko-n')).toHaveText(/^1 Person$/);
  await expect(veg).toContainText('höchstens 1 je Mahlzeit'); await expect(veg).toContainText('zusammen ' + D.length + ' verschiedene Personen'); await expect(p.locator('main')).toContainText('Das sind keine zusätzlichen Personen');
  await ko.locator('summary').first().click(); await expect(ko.locator('.ko-who').first()).toContainText('Haselnuss'); await clean(p);
  const full = p.getByRole('radio', { name: /^Volle Tage/ }); await full.click(); await expect(full).toBeChecked(); await expect(p.locator('main')).toContainText('Gezählt in vollen Tagen'); await p.reload(); await expect(full).toBeChecked();
  await expect(ko.locator('details[open]')).toHaveCount(0); await clean(p);
  const { key } = await api('c/' + slug + '/orga/kueche/links', { names: false }, admin()), q = await open('neu', '/c/' + slug + '/kueche#k=' + key); await q.locator('.ko').waitFor();
  await expect(q.locator('main')).toContainText('Gezählt in vollen Tagen'); await expect(q.locator('.diet-list')).toContainText('höchstens 1 je Mahlzeit'); await expect(q.locator('body')).not.toContainText('Vera'); await clean(q);
  // Essensabfragen: was die Anmeldung schon fragt, steht oben; im Formular warnt es bei doppelten Mahlzeiten
  await p.goto('/c/' + slug + '/verwaltung#essensabfragen'); await expect(p.locator('.tw-top')).toContainText('fragt schon die Anmeldung ab'); await expect(p.locator('.tw')).toHaveCount(2); await expect(p.locator('main .warn')).toContainText('in vollen Tagen'); await clean(p);
  await p.getByRole('button', { name: 'Neue Essensabfrage' }).click(); const twice = p.locator('main .warn[role=status]'); await expect(twice).toBeHidden();
  await p.locator('main .room-box').first().getByLabel('Abendessen').check(); await expect(twice).toContainText('fragt schon die Anmeldung ab'); await p.locator('main .room-box').first().getByLabel('Abendessen').uncheck(); await expect(twice).toBeHidden(); await clean(p);
});

test('Orga-Hinweise mit QR-Code: der Link steht danach erklärt in der Liste, Sperren warnt vor unbrauchbaren Ausdrucken', async ({ open }) => {
  const slug = await eigene(), p = await open('admin', '/c/' + slug + '/verwaltung#druck'); await api('c/' + slug + '/orga/keys', { label: 'Anna' }, admin());
  await p.getByRole('switch', { name: 'Mit QR-Code für den Orga-Modus' }).click(); await p.getByLabel('Bezeichnung des Orga-Links').fill('Blatt Theke');
  const [w] = await Promise.all([p.waitForEvent('popup'), p.getByRole('button', { name: 'Orga-Hinweise öffnen' }).click()]); await expect(w.locator('body')).toContainText('Der QR-Code ist ein Schlüssel'); await w.close();
  await p.goto('/c/' + slug + '/verwaltung#orgalinks'); const sheet = p.locator('.type', { hasText: 'Blatt Theke' }), anna = p.locator('.type', { hasText: 'Anna' });
  await expect(sheet).toContainText('Dieser Link steckt im QR-Code auf den gedruckten Orga-Hinweisen'); await expect(anna).toBeVisible(); await expect(anna).not.toContainText('QR-Code'); await clean(p);
  const asked = []; p.on('dialog', d => { asked.push(d.message()); return d.dismiss(); });
  await sheet.getByRole('button', { name: 'Sperren' }).click(); await anna.getByRole('button', { name: 'Sperren' }).click(); await expect.poll(() => asked.length).toBe(2); expect(asked[0]).toContain('neu ausdrucken'); expect(asked[1]).not.toContain('neu ausdrucken');
});

test('Monatssicherungen: Schalter, Kennzeichen, Hinweis auf den Datenschutztext, Rückfrage beim Ausschalten', async ({ open }) => {
  // Antworten nachgestellt: Die Einstellung gilt für die ganze Instanz, die anderen Tests laufen gleichzeitig
  const p = await open('admin', '/#/einstellungen/allgemein'), b = (d, kind = 'auto') => ({ id: 'b' + d, atMs: Date.now() - d * 864e5, kind, version: '0.92.2', bytes: 240000, rows: 900 }), sent = []; let on = false, again = true;
  const body = () => ({ backups: [b(0.2), b(1.2), ...(on ? [b(30), b(61)] : [])], keepDays: 7, keepMonths: 6, monthly: on, owner: true, texts: on ? [{ slug: 'eigen', name: 'Eigene Con', known: false }, ...(again ? [{ slug: 'alt', name: 'Alte Con', known: true }] : [])] : [] });
  await p.route('**/api/admin/sicherung', r => r.fulfill({ json: body() })); await p.route('**/api/admin/sicherung/monatlich', r => { on = r.request().postDataJSON().on; sent.push(on); again = sent.length < 2; return r.fulfill({ json: { ...body(), adjusted: [{ slug: 'demo', name: 'Demo-Con', signed: true }] } }); });
  await p.goto('/#/einstellungen/sicherung'); const sw = p.getByRole('switch', { name: 'Zusätzlich je eine Sicherung pro Monat' }); await expect(sw).not.toBeChecked(); await expect(p.locator('main')).not.toContainText('Monatlich');
  await sw.click(); await expect(sw).toBeChecked(); await expect(p.locator('.sys-row .badge', { hasText: 'Monatlich' })).toHaveCount(2); const box = p.locator('.okbox');
  await expect(box).toContainText('Datenschutzhinweis angepasst'); await expect(box).toContainText('nach 7 Tagen gelöscht werden und eine je Monat nach 6 Monaten'); await expect(box).toContainText('Rundmail'); await expect(box.locator('a', { hasText: 'Demo-Con' })).toHaveAttribute('href', '/c/demo/verwaltung#texte');
  await expect(p.locator('.warn', { hasText: 'selbst formuliert' })).toContainText('Eigene Con'); await clean(p);
  await p.getByRole('button', { name: 'Jetzt anpassen' }).click(); await expect(p.getByRole('button', { name: 'Jetzt anpassen' })).toHaveCount(0); await expect(p.locator('.warn', { hasText: 'Alte Con' })).toHaveCount(0);
  const asked = []; p.on('dialog', d => { asked.push(d.message()); return asked.length === 1 ? d.dismiss() : d.accept(); });
  await sw.click(); await expect.poll(() => asked.length).toBe(1); await expect(sw).toBeChecked(); expect(asked[0]).toContain('2 älteren Monatssicherungen');
  await sw.click(); await expect(sw).not.toBeChecked(); expect(sent).toEqual([true, true, false]); await expect(p.locator('.sys-row')).toHaveCount(2); await expect(box).toContainText('jetzt wieder, dass Sicherungen nach 7 Tagen');
});

test('Knopfzeile der Tischkarten: Text bleibt im Knopf, auch bei Admins an einem vollen Tisch; Nachricht ist nicht der Tisch-Chat', async ({ open }) => {
  const { slug, K, day, as } = await laufend(['Hanna', 'Anton', 'Berta', 'Carla']), t = { day: day(1), clock: '14:00', game: 'Codenames', room: 'Saal', spot: '3', maxPlayers: 2, hostPlays: true, durationMin: 120 };
  const tid = (await api(K + 'tables', t, '', as.Hanna.token)).id; await api(K + 'tables/' + tid + '/join', {}, '', as.Anton.token);
  // Ragt der Inhalt eines Knopfs über seinen Rand? (Ausnahme: die kleine Zahl am Chat)
  const zuEng = p => p.evaluate(() => [...document.querySelectorAll('.cact .btn')].filter(b => { const q = b.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(b); return q.width && !b.querySelector('.chat-n') && [...g.getClientRects()].some(r => r.width && (r.left < q.left - 1 || r.right > q.right + 1)); }).map(b => b.textContent + ' ' + Math.round(b.getBoundingClientRect().width) + 'px'));
  for (const [role, o, lang] of [['admin', {}, 'de'], ['admin', {}, 'en'], ['gast', { storage: as.Berta.storage }, 'de'], ['gast', { storage: as.Anton.storage }, 'de']]) {
    const p = await open(role, '/c/' + slug, { ...o, lang }), card = p.locator('.card[data-id="' + tid + '"]'); await expect(p.locator('#status-txt')).toContainText(lang === 'en' ? 'Updated' : 'Aktualisiert'); await p.waitForTimeout(400); await nein(p);
    await p.evaluate(id => { if (!document.querySelector('.card[data-id="' + id + '"]')) document.querySelectorAll('#days button')[2]?.click(); }, tid); await card.waitFor();
    const v = p.viewportSize(); for (const w of v.width > 700 ? [1440, 1100, 768, 740] : v.width > v.height ? [v.width] : [430, 375, 340, 320]) { await p.setViewportSize({ width: w, height: v.height }); await p.waitForTimeout(120); expect(await zuEng(p), role + ' ' + lang + ' ' + w).toEqual([]); }
    await p.setViewportSize(v);
    if (lang === 'de') { const sitzt = as.Anton.storage === o.storage; await expect(card.locator('.cact .btn[aria-label^="Chat"]')).toHaveCount(sitzt ? 1 : 0); // Tisch-Chat nur für die, die am Tisch sitzen
      if (role === 'admin') await card.locator('.dots').click();
      await expect(card.getByRole('button', { name: 'Nachricht an Hanna' })).toHaveCount(sitzt ? 0 : 1); await clean(p); }
  }
});

const tag = n => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const conSet = (slug, first, last, extra = {}) => api('c/' + slug + '/orga/settings', { name: 'Con ' + slug, subtitle: '', firstDay: first, lastDay: last, startTime: '00:00', endTime: '23:00', ...extra }, admin());

test('Ankunft: Fehlende, Spätere und schon Abgereiste getrennt, abhaken geht in jeder Gruppe', async ({ open }) => {
  const slug = 'pw-' + id().toLowerCase();
  await api('cons', { name: 'Con ' + slug, slug, firstDay: tag(-2), lastDay: tag(2), startTime: '00:00', endTime: '23:00' }, admin()); await api('cons/status', { slug, status: 'active' }, admin());
  await api('c/' + slug + '/orga/anmeldung/einstellungen', { enabled: true, privacyText: 'Datenschutz', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 0 }, closesAt: tag(2) + ' 22:00' }, admin());
  await api('c/' + slug + '/anmeldung', { email: 'tuer@example.org', inviteOk: false, persons: [['Heute', 0], ['Morgen', 1], ['Gestern', -1]].map(([n, o]) => ({ firstName: n, lastName: 'Gast', stay: 'day', days: [tag(o)] })) });
  const regs = (await api('c/' + slug + '/orga/anmeldung/liste', undefined, admin())).registrations;
  for (const r of regs) if (r.status !== 'confirmed') await api('c/' + slug + '/orga/anmeldung/reg/' + r.id, { status: 'confirmed' }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#ankunft'), main = p.locator('main');
  await expect(main.locator('h3.list-h')).toHaveText(['Fehlen noch (1)', 'Kommen später (1)', 'Zeitraum schon vorbei (1)']);
  await expect(p.locator('#arr-count')).toContainText('0 angekommen'); await expect(p.locator('#arr-count')).toContainText('1 fehlt noch'); await expect(p.locator('#arr-count')).toContainText('1 kommt später'); await clean(p);
  await p.locator('#arr-q').fill('Morgen'); await expect(main.locator('h3.list-h')).toHaveText(['Kommen später (1)']);
  await main.getByRole('checkbox', { name: 'Morgen Gast ist angekommen' }).check();
  await expect(main.locator('h3.list-h')).toHaveText(['Angekommen (1 von 3)']); await clean(p);
});

test('Einladung ohne frühere Con: keine „Letzte Con“ und kein „Alle früheren Cons“', async ({ open }) => {
  const slug = await eigene();
  const p = await open('admin', '/logo.svg');
  await p.route('**/orga/einladungen', async r => { const a = await r.fetch(), d = await a.json();
    await r.fulfill({ response: a, json: { ...d, sources: [{ slug: 'spaeter', name: 'Spiele-Con 2027', firstDay: tag(400), lastDay: tag(401), consented: 1, open: 1, registered: 0, earlier: false }], last: '', all: null } }); });
  await p.goto('/c/' + slug + '/verwaltung#einladungen');
  await expect(p.locator('input[name=inv-scope]')).toHaveCount(1); await expect(p.locator('input[name=inv-scope][value=one]')).toBeChecked();
  await expect(p.locator('main')).not.toContainText(/Letzte Con|Alle früheren Cons/); await expect(p.locator('main')).toContainText('Spiele-Con 2027'); await clean(p);
});

test('Pinnwand: Fußtext nennt den passenden Weg zurück, eigene Felder mit Doppelpunkt, ein Strich bleibt weg', async ({ open }) => {
  const zu = await eigene(), a = await open('admin', '/c/' + zu);
  await expect(a.locator('#foot-relogin')).toContainText('Zugangs-Mail'); await expect(a.locator('.footer-note')).not.toContainText('Name und PIN');
  const slug = await eigene(1, { enabled: false });
  await conSet(slug, tag(40), tag(41), { tableFields: { extra: { on: true, label: 'Bitte mitbringen' }, extra2: { on: true, label: 'Sprache?' }, extra3: { on: true, label: 'Leer' } } });
  const who = await api('c/' + slug + '/identify', { name: 'Anna Alt', firstName: 'Anna', lastName: 'Alt', pin: '4826' });
  await api('c/' + slug + '/tables', { day: tag(40), clock: '14:00', game: 'Azul', room: 'Saal', durationMin: 120, maxPlayers: 4, hostPlays: true, extra: 'Stifte', extra2: 'Englisch', extra3: '-' }, undefined, who.token);
  const p = await open('gast', '/c/' + slug);
  await expect(p.locator('#foot-relogin')).toContainText('Name und PIN');
  await expect(p.locator('#list')).toContainText('Bitte mitbringen: Stifte'); await expect(p.locator('#list')).toContainText('Sprache? Englisch'); await expect(p.locator('#list')).not.toContainText('Leer'); await clean(p);
});

test('Ausgebuchte Zimmerart: neu mit Hinweis ohne Umbruch im Wort, beim Ändern nicht an der eigenen; erstattet lässt sich „Bezahlt“ nicht ausschalten', async ({ open }) => {
  const slug = await eigene(2, { admission: 'auto', dayGuests: false }), K = 'c/' + slug + '/', orga = K + 'orga/anmeldung/';
  const types = (await api(orga + 'zimmerarten', { name: 'Doppelzimmer', beds: 2, count: 1, priceNight: 2000, priceNightMeals: 2000 }, admin())).lodgingTypes; await api(orga + 'zimmerarten', { name: 'Mehrbettzimmer', beds: 4, count: 1, priceNight: 1000, priceNightMeals: 1000 }, admin());
  const F = await api(K + 'anmeldung'), night = n => ({ firstName: n, lastName: 'Voll', stay: 'night', days: F.nights, lodgingTypeId: types[0].id, gender: 'w', smoker: 'nein', roomGroup: 1 });
  const reg = await api(K + 'anmeldung', { email: 'voll@example.invalid', inviteOk: false, persons: [night('Ada'), night('Bea')] }); expect(reg.status).toBe('confirmed');
  const p = await open('neu', '/c/' + slug + '/anmeldung'), pick = p.locator('.rooms-pick').first(), full = pick.locator('.full'); await p.locator('[data-k=email]').fill('neu@example.org'); await p.evaluate(fill, 'Neu'); await next(p);
  await expect(full).toHaveCount(1); await expect(full).toHaveText('ausgebucht, Warteliste');
  expect(await pick.locator('b', { hasText: 'Doppelzimmer' }).evaluate(e => { const r = document.createRange(); r.selectNodeContents(e); return r.getClientRects().length; })).toBe(1); await clean(p);
  const q = await open('neu', '/c/' + slug + '/anmeldung#t=' + reg.token); await q.locator('button', { hasText: 'Anmeldung ändern' }).click(); await next(q); await expect(q.locator('.rooms-pick').first()).toBeVisible(); await expect(q.locator('.rooms-pick .full')).toHaveCount(0); await clean(q);
  const id0 = (await api(orga + 'liste', undefined, admin())).registrations[0].id; for (const b of [{ paid: true }, { status: 'cancelled' }, { refunded: true }]) await api(orga + 'reg/' + id0, b, admin());
  const no = await fetch(new URL('/api/' + orga + 'reg/' + id0, p.url()), { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + admin() }, body: JSON.stringify({ paid: false }) }); expect(no.status).toBe(409);
});

test('Verbrauch: Balken und Säulen, Einrichten mit Konto-ID, Schlüssel entfernen', async ({ open }) => {
  const p = await open('admin', '/#/', { allow: [400] }), iso = i => new Date(Date.now() - i * 864e5).toISOString().slice(0, 10), sent = [];
  const base = { owner: true, configured: false, limits: { read: 5e6, written: 1e5, requests: 1e5, live: 1e5 }, size: 5115904, sizeLimit: 5e8, resetMs: (Math.floor(Date.now() / 864e5) + 1) * 864e5 };
  const days = [0, 0, 0, 0, 5300000, 4600000, 3969394].map((read, i) => ({ date: iso(6 - i), read, written: i === 6 ? 96989 : 10, requests: 700, live: 0 })), full = { ...base, configured: true, days, plan: 'free', planFrom: 'billing', atMs: Date.now() };
  let state = base;
  await p.route('**/api/admin/verbrauch', r => { if (r.request().method() === 'GET') return r.fulfill({ json: state }); const b = r.request().postDataJSON(); sent.push(b); if (b.off) return r.fulfill({ json: state = base }); return b.account ? r.fulfill({ json: state = full }) : r.fulfill({ status: 400, json: { error: 'Bitte trage zusätzlich die Konto-ID ein.', needAccount: true } }); });
  await p.goto('/#/einstellungen/verbrauch');
  await expect(p.getByRole('meter')).toHaveCount(1); await expect(p.locator('#vb-acc')).toBeHidden(); await expect(p.locator('.vb-steps a')).toHaveAttribute('href', /^https:\/\/dash\.cloudflare\.com\/profile\/api-tokens\?permissionGroupKeys=.*account_analytics.*read.*billing.*read/);
  await expect(p.locator('#vb-plan')).toHaveAttribute('href', 'https://dash.cloudflare.com/?to=/:account/workers/plans');
  await p.locator('#vb-key').fill('k'.repeat(40)); await p.getByRole('button', { name: 'Verbinden' }).click();
  await expect(p.getByText('Bitte trage zusätzlich die Konto-ID ein.').filter({ visible: true })).toHaveCount(1);
  await expect(p.locator('#vb-acc')).toBeFocused(); await expect(p.locator('#vb-key')).toHaveValue('k'.repeat(40)); await p.locator('#vb-acc').fill('a'.repeat(32)); await p.getByRole('button', { name: 'Verbinden' }).click();
  await expect(p.getByRole('meter')).toHaveCount(5); expect(sent[1]).toEqual({ token: 'k'.repeat(40), account: 'a'.repeat(32) }); await expect(p.locator('#vb-key')).toHaveCount(0);
  await expect(p.getByRole('meter', { name: 'Gelesene Zeilen' })).toHaveAttribute('aria-valuenow', '79'); await expect(p.locator('.vb-row.near')).toContainText('Wird knapp'); await expect(p.locator('.vb-row.full')).toContainText('Fast aufgebraucht');
  await expect(p.locator('.vb-row.near')).toContainText('3,97 Mio. von 5 Mio.'); await expect(p.locator('.vb-row.near')).toContainText('noch 1,03 Mio.');
  // Säulen: Höhe = Anteil an der Tagesgrenze, über der Grenze nicht höher als die Linie
  const h = await p.locator('.vb-col').evaluateAll(l => l.map(x => Math.round(x.getBoundingClientRect().height))), top = h[4]; expect(h[5] / top).toBeCloseTo(0.92, 1); expect(h[6] / top).toBeCloseTo(0.79, 1); expect(h[0]).toBeLessThan(5);
  // Mit der Tastatur: Safari gibt einem angeklickten Auswahlpunkt keinen Fokus. Er muss nach dem Neuzeichnen auf dem gewählten Punkt bleiben
  await p.locator('#vb-m-written').focus(); await p.keyboard.press('Space'); await expect(p.locator('#vb-m-written')).toBeChecked(); await expect(p.locator('#vb-m-written')).toBeFocused(); await expect(p.locator('.vb-limit')).toContainText('Tageslimit: 100.000'); await expect(p.locator('.vb-cols li').last()).toContainText('96 %');
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  p.on('dialog', d => d.accept()); await p.getByRole('button', { name: 'Schlüssel entfernen' }).click(); await expect(p.locator('#vb-key')).toBeVisible(); expect(sent[2]).toEqual({ off: true });
});

test('Fehlermeldung steht nur am Feld, nicht noch einmal im Kasten; ein neuer Text im Kasten ist wieder zu sehen', async ({ open }) => {
  const p = await open('admin', '/#/', { allow: [400] }), viel = 'Dieser Schlüssel darf mehr als nötig: Er kommt auch an die Datenbank. Bitte lege einen eigenen an, der nur die Rechte „Account Analytics: Read“ und „Billing: Read“ hat.', aus = 'Cloudflare antwortet gerade nicht. Bitte versuche es später noch einmal.';
  let text = viel; await p.route('**/api/admin/verbrauch', r => r.request().method() === 'GET' ? r.fulfill({ json: { owner: true, configured: false, limits: { read: 5e6, written: 1e5, requests: 1e5, live: 1e5 }, size: 1e6, sizeLimit: 5e8 } }) : r.fulfill({ status: 400, json: { error: text } }));
  await p.goto('/#/einstellungen/verbrauch'); const key = p.locator('#vb-key'), go = p.getByRole('button', { name: 'Verbinden' }), mal = t => p.getByText(t).filter({ visible: true });
  await key.fill('k'.repeat(40)); await go.click(); await expect(p.locator('.f:has(#vb-key) .f-err')).toHaveText(viel); await expect(mal(viel)).toHaveCount(1); await expect(key).toBeFocused();
  await go.click(); await expect(p.locator('.f:has(#vb-key) .f-err')).toHaveText(viel); await expect(mal(viel)).toHaveCount(1); // gleicher Fehler noch einmal
  text = aus; await go.click(); await expect(mal(aus)).toHaveCount(1); // anderer Fehler
  text = viel; await key.fill('x'.repeat(40)); await expect(p.locator('.f:has(#vb-key) .f-err')).toHaveCount(0); await go.click(); await expect(mal(viel)).toHaveCount(1); await expect(mal(aus)).toHaveCount(0);
});

test('Verbrauch: bezahlter Tarif zeigt den Abrechnungsmonat, unbekannter Tarif einen Hinweis', async ({ open }) => {
  const p = await open('admin', '/#/'), iso = i => new Date(Date.now() - i * 864e5).toISOString().slice(0, 10), days = [900000, 0, 1200000, 3969394, 2400000, 50000, 61000000].map((read, i) => ({ date: iso(6 - i), read, written: 10 * i, requests: 700, live: 0 }));
  const paid = { owner: true, configured: true, plan: 'paid', planFrom: 'billing', limits: { read: 25e9, written: 5e7, requests: 1e7, live: 1e6 }, size: 2.4e9, sizeLimit: 10e9, days, month: { from: '2026-12-13', read: 20e9, written: 51e6, requests: 1e6, live: 5000 }, resetMs: Date.UTC(2027, 0, 13, 12), atMs: Date.now() };
  let state = paid; await p.route('**/api/admin/verbrauch', r => r.fulfill({ json: state })); await p.goto('/#/einstellungen/verbrauch');
  await expect(p.getByRole('heading', { name: 'Diesen Monat verbraucht' })).toBeVisible(); await expect(p.locator('.vb-plan')).toHaveText('Workers Paid'); await expect(p.locator('.set-body')).toContainText('Gezählt wird seit 13. Dezember, der nächste Monat beginnt am 13. Januar.');
  await expect(p.locator('.vb-row.near')).toContainText('20 Mrd. von 25 Mrd.'); await expect(p.locator('.vb-row.full')).toContainText('Kostet jetzt extra'); await expect(p.locator('.vb-row.full')).toContainText('1 Mio. darüber'); await expect(p.locator('.set-body')).toContainText('2,4 GB von 10 GB');
  await expect(p.locator('#vb-plan')).toHaveCount(0); await expect(p.locator('.set-body')).not.toContainText('nichts mehr'); // kein Upgrade-Hinweis, kein Stopp
  await expect(p.locator('.vb-limit')).toHaveText('Angaben in Millionen'); expect(await p.locator('.vb-n').allTextContents()).toEqual(['0,9', '0', '1,2', '4', '2,4', '0,1', '61']); expect(await p.locator('.vb-n').evaluateAll(l => l.every(x => x.scrollWidth <= x.closest('li').clientWidth + 1))).toBe(true);
  expect(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  state = { ...paid, plan: 'free', planFrom: 'unknown', month: undefined, limits: { read: 5e6, written: 1e5, requests: 1e5, live: 1e5 }, sizeLimit: 5e8, size: 5e6 }; await p.locator('#vb-new').click();
  await expect(p.locator('.set-body .warn')).toContainText('Der Tarif ließ sich nicht feststellen'); await expect(p.locator('.vb-plan')).toHaveText('Kostenloser Tarif'); await expect(p.locator('#vb-plan')).toBeVisible();
});
const missing = p => p.evaluate(() => [...document.querySelectorAll('[aria-invalid=true]')].filter(x => x.getClientRects().length).length);
test('Pflichtfelder der Anmeldung: Text unter jedem Feld, mit dem Feld verknüpft, beim Tippen weg', async ({ open }) => {
  const p = await open('gast', '/c/demo/anmeldung'), first = p.locator('[data-k=first]').first(); await p.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(first).toHaveAttribute('aria-invalid', 'true'); expect(await missing(p)).toBe(3);
  expect(await first.evaluate(i => document.getElementById(i.getAttribute('aria-describedby').split(' ').pop()).textContent)).toBe('Bitte ausfüllen.');
  await first.fill('Ada'); await expect(first).not.toHaveAttribute('aria-invalid', /./); expect(await missing(p)).toBe(2); await clean(p);
});
test('Pflichtfelder der Pinnwand: roter Rand am Feld, der Hinweis steht nur einmal da', async ({ open }) => {
  const p = await open('person', '/c/demo'), game = p.locator('#spiel'); await expect(p.locator('#status-txt')).toContainText('Aktualisiert'); await p.waitForTimeout(400); await nein(p); await p.locator('#create:visible, #fab:visible').first().click(); await p.locator('#save').click();
  await expect(game).toHaveAttribute('aria-invalid', 'true'); await expect(game).toBeFocused(); await expect(p.getByText('Bitte gib den Namen des Spiels ein.')).toHaveCount(1); await clean(p);
  await game.fill('Azul'); await expect(game).not.toHaveAttribute('aria-invalid', /./);
});
test('Pflichtfelder der Verwaltung: Das gemeinte Feld wird markiert und angesprungen', async ({ open }) => {
  const p = await open('admin', V + '#infos'), note = p.locator('main textarea:visible').first(); await p.locator('main button:visible', { hasText: 'Mitteilung veröffentlichen' }).click();
  await expect(note).toHaveAttribute('aria-invalid', 'true'); await expect(note).toBeFocused(); await expect(p.locator('main .f-err')).toHaveText('Bitte einen Text eingeben.'); await clean(p);
  await note.fill('x'); await expect(p.locator('main .f-err')).toHaveCount(0);
  await p.goto(V + '#raeume'); await p.locator('main button', { hasText: 'Raum hinzufügen' }).first().evaluate(b => { for (let x = b; x; x = x.parentElement) if (x.tagName === 'DETAILS') x.open = true; b.click(); });
  await expect(p.locator('main .f-err')).toHaveText('Bitte einen Namen eingeben.');
});
test('Pflichtfelder: Rechnung prüfen meldet Fehlendes in der Sprache der App, nicht des Browsers', async ({ open }) => {
  const p = await open('gast', '/rechnung-pruefen', { lang: 'en' }); await p.locator('#nr').press('Enter'); await expect(p.locator('.f-err').first()).toHaveText('Please fill this in.'); expect(await missing(p)).toBe(2); await clean(p);
});
test('Küche ohne Namen: Kontrollansicht zeigt vor dem Weitergeben, was auf Ausdruck und Link steht', async ({ open }) => {
  const p = await open('admin', V + '#kueche'), print = p.locator('details#k-print'); await print.locator('summary').click();
  await expect(print).toContainText('So stehen die Allergie-Angaben ohne Namen da'); await expect(print.locator('li').first()).toBeVisible(); await clean(p);
});
test('Allergie-Angabe ändern: in der Küche berichtigen, die Einordnung steht darunter, in der Anmeldung steht danach dasselbe', async ({ open }) => {
  const p = await open('admin', V + '#kueche'), print = p.locator('details#k-print'), t = p.locator('dialog textarea'), save = p.locator('dialog .btn-primary'); await print.locator('summary').click();
  await print.locator('li', { hasText: /^Erdnüsse, Laktose/ }).first().getByRole('button').click(); const name = (await p.locator('dialog h3').innerText()).replace(/^Allergie-Angabe von | ändern$/g, '');
  await t.fill(''); await save.click(); await expect(t).toHaveAttribute('aria-invalid', 'true'); await expect(t).toBeFocused();
  await t.fill('nein danke'); await expect(p.locator('dialog [role=status]')).toContainText('keine Allergie'); const text = 'Erdnüsse, Drachenfrucht ' + Date.now() % 1e6;
  await t.fill(text); await expect(p.locator('dialog [role=status] b')).toContainText('Nüsse'); await save.click(); await expect(p.locator('dialog')).toHaveCount(0);
  await expect(p.locator('details#k-print li', { hasText: text })).toHaveCount(1); await clean(p);
  await p.goto(V + '#anmeldungen'); await expect(p.locator('.allergy-tag').first()).toBeVisible(); await p.locator('main details').evaluateAll(l => l.forEach(d => { d.open = true; }));
  await expect(p.locator('.per', { hasText: name }).locator('.allergy-box').first()).toContainText(text); await clean(p);
});
test('Adresse ohne Con: Verwaltung und Anmeldung führen zur Startseite statt in eine Sackgasse', async ({ open }) => {
  for (const [who, path] of [['gast', '/verwaltung'], ['gast', '/anmeldung'], ['admin', '/verwaltung']]) {
    const p = await open(who, path); await expect.poll(() => new URL(p.url()).pathname, { message: who + ' ' + path }).toBe('/'); await expect(p.locator('main')).toContainText('Demo'); await clean(p);
  }
});
test('Pinnwand: Filterzeile endet auf schmalen Handys am Rand, Textknöpfe unten sind mit dem Finger gut zu treffen', async ({ open }) => {
  const p = await open('admin', '/c/demo'), touch = await p.evaluate(() => matchMedia('(pointer:coarse)').matches); await expect(p.locator('#open-rules')).toBeAttached();
  for (const width of [320, 340, 359, 360, 375, 768, 1024]) {
    await p.setViewportSize({ width, height: 700 }); expect(await p.locator('.f-row').evaluate(e => Math.round(e.getBoundingClientRect().right) - innerWidth), 'Breite ' + width).toBeLessThanOrEqual(0);
    if (touch || width <= 760) for (const id of ['#open-rules', '#open-device']) expect(await p.locator(id).evaluate(e => e.getBoundingClientRect().height), id + ' ' + width).toBeGreaterThanOrEqual(44);
  }
});

test('Übernachtung: Auswahl wechseln, Hinweis bei 0 Plätzen, ohne Zimmer keine „Tagesgäste“', async ({ open }) => {
  const slug = await eigene(), p = await open('admin', '/c/' + slug + '/verwaltung#zimmer');
  await expect(p.locator('#main .warn b', { hasText: '0 Plätze mit Übernachtung' })).toBeVisible(); await clean(p);
  await p.locator('#main .seg label', { hasText: 'Jeder kümmert sich selbst darum' }).click();
  await expect(p.getByLabel(/^Plätze pro Tag/)).toBeVisible(); await expect(p.locator('#main .card').first()).not.toContainText('Tagesgäste'); await clean(p); // die Hinweise oben gelten bis zum Speichern dem alten Stand
  await p.locator('#savebar button.btn-primary').click(); await expect(p.locator('#savebar')).toBeHidden(); await expect(p.locator('#main')).not.toContainText('Tagesgäste');
  const g = await open('gast', '/c/' + slug + '/anmeldung'), name = id();
  await g.locator('[data-k=email]').fill(name.toLowerCase() + '@example.org');
  for (let n = 0; n < 7 && !await g.locator('.banner.ok').count(); n++) {
    await g.evaluate(fill, name); await clean(g); await expect(g.locator('main')).not.toContainText('Tagesgast'); await next(g);
  }
  await expect(g.locator('.banner.ok')).toBeVisible();
});

test('Übernachtung: Gesamtzahl der Plätze eintragen, ohne Zimmer als Gast anmelden', async ({ open }) => {
  const slug = await eigene(1, { dayGuests: false, admission: 'auto' }), p = await open('admin', '/c/' + slug + '/verwaltung#zimmer');
  await p.locator('#main .seg label', { hasText: 'Gesamtzahl eintragen' }).click();
  await p.getByLabel(/^Übernachtungsplätze insgesamt/).fill('12'); await expect(p.locator('#main')).toContainText('12 Plätze mit Übernachtung.'); await expect(p.locator('#main')).not.toContainText('Zimmerart bei der Anmeldung wählen'); await clean(p);
  await p.locator('#savebar button.btn-primary').click(); await expect(p.locator('#savebar')).toBeHidden();
  await p.reload(); await expect(p.getByLabel(/^Übernachtungsplätze insgesamt/)).toHaveValue('12');
  const g = await open('gast', '/c/' + slug + '/anmeldung'), name = id(), mail = name.toLowerCase() + '@example.org';
  await g.locator('[data-k=email]').fill(mail);
  for (let n = 0; n < 7 && !await g.locator('.banner.ok').count(); n++) { await g.evaluate(fill, name); await clean(g); await next(g); }
  await expect(g.locator('.banner.ok')).toBeVisible();
  const reg = (await api('c/' + slug + '/orga/anmeldung/liste', undefined, admin())).registrations.find(r => r.email === mail);
  expect(reg.status).toBe('confirmed'); expect(reg.persons[0].stay).toBe('night');
});

test('Felder beim Tisch eröffnen: Gruppen statt „Selten gebraucht“, Schalter speichern', async ({ open }) => {
  const { slug } = await laufend([]), p = await open('admin', '/c/' + slug + '/verwaltung#raeume');
  const card = p.locator('#main details', { hasText: 'Felder beim Tisch eröffnen' });
  await card.locator('summary').click();
  await expect(p.locator('#main')).not.toContainText('Selten gebraucht');
  await expect(card.locator('h4')).toHaveText(['Ort', 'Dauer', 'Zur Partie', 'Regeln', 'Eigene Felder']); await clean(p);
  for (const n of ['Dauerspiele für alle', 'Schwierigkeit']) await card.getByRole('switch', { name: n }).check();
  await p.locator('#savebar button.btn-primary').click(); await expect(p.locator('#savebar')).toBeHidden();
  await p.reload();
  for (const n of ['Dauerspiele für alle', 'Schwierigkeit']) await expect(p.locator('#main').getByRole('switch', { name: n, includeHidden: true })).toBeChecked();
});
