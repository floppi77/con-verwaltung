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
  await api(C + 'anmeldung', { email: mail, inviteOk: false, persons: [{ firstName: 'Paula', lastName: name, stay: 'day', days: [day] }] });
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

test('„Update verfügbar“ sehen weder Gäste noch andere Admins', async ({ open }) => {
  const other = (await api('demo/login', {})).token; expect(other).toBeTruthy();
  for (const [role, o] of [['gast', {}], ['person', {}], ['admin', { storage: { 'cv.adminToken': other } }]]) {
    const p = await open(role, '/c/demo', { ...o, newest: '98.0.0' }); let asked = 0; p.on('request', r => { if (/raw\.githubusercontent/.test(r.url())) asked++; });
    // Die Demo verbindet einen neuen Demo-Admin beim ersten Besuch mit seiner Person und lädt dafür selbst neu – trifft das unser Neuladen, gilt ihres
    await p.reload().catch(e => { if (role !== 'admin' || !/ERR_ABORTED/.test(e.message)) throw e; return p.waitForLoadState(); }); await p.waitForTimeout(1500); await expect(p.locator('#leiste')).toHaveCount(role === 'admin' ? 1 : 0); await expect(p.locator('#ls-up')).toHaveCount(0); expect(asked).toBe(0);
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
  const reg = await api(C + 'anmeldung', { email: mail, inviteOk: false, persons: [{ firstName: 'Dora', lastName: name, stay: 'day', days: [day] }] });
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
  await p.reload(); await p.waitForTimeout(700); const seat = (await api(K + 'board')).tables.find(x => x.id === t2).players.find(x => x.personId === as.Anton.id).id;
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
  await expect(p.locator('.f:has(#n-name) .f-err')).toHaveText('Bitte einen Namen für die Con eingeben.'); await expect(p.locator('#n-name')).toBeFocused(); await clean(p);
  await p.fill('#n-name', 'Probe-Con'); await p.locator('#n-name').blur(); await expect(p.locator('.f:has(#n-name) .f-err')).toHaveCount(0);
  await p.goto(V + '#programm'); await p.locator('main button:visible', { hasText: 'Programmpunkt' }).first().click(); await p.locator('main button:visible', { hasText: 'Programmpunkt anlegen' }).click();
  await expect(p.locator('main .f-err')).toHaveText('Bitte einen Titel eingeben.'); await clean(p); await p.keyboard.type('Quiz'); await expect(p.locator('main .f-err')).toHaveCount(0);
  await p.goto(V + '#rezepte'); await p.locator('main button:visible', { hasText: 'Neues Rezept' }).click(); await p.locator('main button:visible', { hasText: /^Speichern/ }).click(); await expect(p.locator('main .f-err')).toHaveText('Bitte einen Namen für das Rezept eingeben.');
});

test('Zahlungsinfo getippt, dann gleich ins Kontofeld: Die Eingabe geht nicht verloren', async ({ open }) => {
  const p = await open('admin', V + '#texte'), t = p.locator('textarea[data-rule=paymentText], main textarea').last(); await p.locator('#pay-holder').waitFor(); await expect(async () => { for (const f of ['#pay-iban', '#pay-holder']) { await p.fill(f, ''); await expect(p.locator(f)).toHaveValue('', { timeout: 500 }); } }).toPass();
  await t.click(); await t.press('End'); await p.keyboard.type(' Danke'); await p.locator('#pay-holder').click(); await p.keyboard.type('Testkonto'); await expect(p.locator('#pay-holder')).toHaveValue('Testkonto'); await expect(p.locator('#pay-holder')).toBeFocused();
  await t.fill('Empfänger: Verein, IBAN DE89 3704 0044 0532 0130 00'); await expect(p.locator('.pay-found')).toContainText('steht schon ein Konto'); await p.locator('.pay-found button').click(); await expect(p.locator('#pay-iban')).toHaveValue(/DE89/); await expect(p.locator('.pay-found')).toBeHidden();
  // Lange Meldung in der Speicherleiste: am Handy über den Knöpfen, nicht in einer schmalen Spalte daneben
  await p.fill('#pay-iban', 'DE66 0000 0000 0000 0000 42'); await expect(p.locator('#save-state')).toContainText('andere IBAN'); expect(await p.evaluate(() => document.getElementById('save-state').getBoundingClientRect().width)).toBeGreaterThan(280); await clean(p);
});

test('Orga-Link: Hilfe vor Ort – Vorplanung, Preise, Rechnungen und Einladungen fehlen; einziger Raum ist beim Tisch-Eröffnen schon gewählt', async ({ open }) => {
  const { slug, K } = await laufend([]); await api(K + 'orga/module', { modules: { rechnung: true } }, admin()); await api(K + 'orga/rooms', { rooms: [{ name: 'Saal' }] }, admin());
  const { key } = await api(K + 'orga/keys', { label: 'Olaf' }, admin()), p = await open('gast', '/c/' + slug + '?admin=' + key); await p.waitForTimeout(900); await nein(p);
  await p.locator('#create:visible, #fab:visible').first().click(); await expect(p.locator('input[name=raum]')).toHaveCount(1); await expect(p.locator('input[name=raum]')).toBeChecked();
  const weg = /#(con|aussehen|module|anmeldung|texte|zimmer|essen|einladungen|rechnung|ausgaben|orgalinks)$/, links = q => q.evaluate(() => [...document.querySelectorAll('a[href*="#"]')].map(a => a.getAttribute('href')));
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
  expect(t).toMatch(/Erdbeeren\s+1 Person/); expect(t).toContain('Angegeben: „Nüsse oder Erdbeeren“'); expect(t).toContain('„[Name] verträgt keine Milch (Kiwi)“'); expect(t).not.toMatch(/Olga|Paul|Probe/); await clean(p);
  // Meine Anmeldung und Formular: Hinweis genau einmal, auch bei mehreren Personen; ohne Verpflegung keiner
  const m = await open('gast', '/c/' + essen + '/anmeldung#t=' + regs[0].token); await expect(m.locator('.reg-al')).toHaveCount(1); await expect(m.locator('.reg-al')).toContainText('unbedingt direkt mit der Orga'); await clean(m);
  const f = await open('gast', '/c/' + essen + '/anmeldung'); await f.locator('[data-k=email]').fill('neu@example.org'); await expect(f.locator('.reg-al')).toBeHidden();
  for (let n = 0; n < 4 && !await f.locator('.reg-al:visible').count(); n++) { await f.evaluate(fill, 'Neu'); await next(f); }
  await expect(f.locator('.reg-al')).toBeVisible(); await expect(f.locator('.reg-al')).toContainText('auch, wenn du hier nichts einträgst'); await clean(f);
  await f.locator('.reg-steps button').first().click(); await f.locator('button:visible', { hasText: 'Begleitperson hinzufügen' }).click(); await expect(f.locator('.person')).toHaveCount(2); await expect(f.locator('.reg-al')).toHaveCount(1);
  const o = await open('gast', '/c/' + ohneEssen + '/anmeldung'); await expect(o.locator('[data-k=email]').first()).toBeVisible(); await expect(o.locator('.reg-al')).toHaveCount(0);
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
  await expect(ohne.locator('body')).toContainText('das sind keine zusätzlichen Personen'); await expect(mit.locator('body')).toContainText('das sind keine zusätzlichen Personen'); await expect(en.locator('body')).toContainText('they are not additional people');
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
  expect((await row.innerText()).replace(/\s+/g, ' ')).toBe('Azul Läuft 14:00 – 16:00 Uhr · Saal · Tisch 3 · 1/4 Spieler'); await clean(p);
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
  const W = { aussehen: 'Farben Farbe Design Farbschema color colours branding', con: 'Adresse Uhrzeit Zeitzone address venue timezone', module: 'Funktionen features', texte: 'IBAN Überweisung Datenschutz bank+transfer privacy', anmeldung: 'Frist Kinder Stornofrist deadline minors',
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
  await p.locator('button', { hasText: 'Begleitperson hinzufügen' }).click(); await expect(b.locator('[data-k=first]')).toBeFocused(); await set(a, 'Mira', 'Somer'); await set(b, 'Mira', 'Klein'); await b.locator('input[aria-label="Unter 18"]').check({ force: true });
  await expect(ward).toHaveValue('Mira Somer'); await a.locator('[data-k=last]').fill('Sommer'); await expect(ward).toHaveValue('Mira Sommer');
  await a.locator('[data-k=first]').fill('Ina'); await expect(ward).toHaveValue('Ina Sommer');
  // Selbst eingetragener Name bleibt
  await ward.fill('Oma Else'); await a.locator('[data-k=last]').fill('Berg'); await expect(ward).toHaveValue('Oma Else'); await clean(p);
  // Bis zum Abschluss: gleiche Vornamen stehen mit Nachnamen in den Kosten
  await a.locator('[data-k=first]').fill('Mira'); await p.locator('[data-k=email]').fill('mira@example.org'); for (let n = 0; n < 5 && !await p.locator('.cost-who').first().isVisible(); n++) { await p.evaluate(fill, 'Berg'); await next(p); }
  await expect(p.locator('.cost-who')).toContainText(['Mira Berg', 'Mira Klein']); await clean(p);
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
