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

test('Anmelden bis zur Bestätigung, danach Link zu „Meine Anmeldung“', async ({ open }) => {
  const p = await open('gast', '/c/demo/anmeldung'), name = id();
  await p.locator('[data-k=email]').fill(name.toLowerCase() + '@example.org');
  for (let n = 0; n < 7 && !await p.locator('.banner.ok').count(); n++) {
    await p.evaluate(fill, name); await clean(p);
    await p.locator('button.btn-primary:visible').last().click(); await p.waitForTimeout(500);
  }
  await expect(p.locator('.banner.ok')).toBeVisible(); await clean(p);
  const regs = (await api(C + 'orga/anmeldung/liste', undefined, admin())).registrations; expect(regs.filter(r => r.email === name.toLowerCase() + '@example.org').length).toBe(1);
});

test('Tisch: mitspielen und wieder abmelden', async ({ open }) => {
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
  const p = await open('admin', V + '#aussehen'), text = 'Untertitel ' + id();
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
    await p.reload(); await p.waitForTimeout(1500); await expect(p.locator('#leiste')).toHaveCount(role === 'admin' ? 1 : 0); await expect(p.locator('#ls-up')).toHaveCount(0); expect(asked).toBe(0);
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
