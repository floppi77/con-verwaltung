// Hinweis zu den Finanzfunktionen: vor der ersten Rechnung, beim Einschalten des Moduls und oben auf den Auswertungen. Dazu: fremde Schrift markiert das richtige Feld, Bargeld-Hinweis bei den Zahlungswegen.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const shot = async (p, info, name, locator) => {
  if (!process.env.CV_SHOTS) return;
  for (const colorScheme of ['light', 'dark']) { await p.emulateMedia({ colorScheme }); await p.waitForTimeout(150); await locator.screenshot({ path: process.env.CV_SHOTS + '/rh-' + name + '-' + (info.project.name === 'chrome-pc' ? 'pc' : 'hd') + '-' + colorScheme + '.png' }); }
  await p.emulateMedia({ colorScheme: 'light' });
};
async function setup() {
  const slug = 'rhw-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/';
  await api('cons', { name: 'Hinweis-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin());
  await api(c + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'RH', privacyOff: true, dayGuests: true, prices: { dayGuest: 11900 } }, admin());
  await api(c + 'orga/module', { modules: { rechnung: true } }, admin());
  await api(c + 'orga/rechnungen/aussteller', { name: 'Brettspielverein Beispiel e. V.', address: 'Weg 1\n12345 Ort', taxNo: '12/345/678', numberPrefix: 'RH' + slug.slice(4, 8) + '-' }, admin());
  await api(c + 'anmeldung', { email: 'anna@example.invalid', inviteOk: false, billing: { name: '张伟', address: 'Weg 2\n12345 Ort' }, persons: [{ firstName: 'Wei', lastName: 'Zhang', stay: 'day', days: [TAG(40)] }] });
  const id = (await api(c + 'orga/anmeldung/liste', undefined, admin())).registrations[0].id; await api(c + 'orga/anmeldung/reg/' + id, { status: 'confirmed', notify: false }, admin());
  return { slug, c };
}
/** Die Prüfinstanz ist eine Demo und fragt nicht; deshalb antwortet hier ein nachgestellter Server. */
async function asking(p) {
  const st = { sent: [], seen: null }, notice = () => ({ v: 2, seen: st.seen });
  await p.exposeFunction('cvSent', b => { st.body = JSON.parse(b); }); await p.addInitScript(() => { const f = window.fetch; window.fetch = (u, o) => { if (/hinweis$/.test(String(u?.url || u)) && o?.body) window.cvSent(o.body); return f(u, o); }; }); // Firefox gibt Playwright den Inhalt einer Anfrage nicht heraus
  const confirm = async r => { st.sent.push(r.request().postDataJSON() ?? st.body); st.seen = { ms: Date.now(), by: 'lea', app: '0.98.7' }; await r.fulfill({ status: 201, json: { ok: true, notice: notice() } }); };
  const patch = async r => { if (r.request().method() !== 'GET') return r.fallback(); const res = await r.fetch(), d = await res.json(); await r.fulfill({ response: res, json: { ...d, notice: notice() } }); };
  await p.route('**/orga/rechnungen', patch); await p.route('**/orga/module', patch);
  await p.route('**/orga/rechnungen/hinweis', confirm); await p.route('**/api/admin/finanzhinweis', r => r.request().method() === 'POST' ? confirm(r) : r.fulfill({ json: { notice: notice() } }));
  return st;
}
const english = p => p.context().addCookies([{ name: 'cv_lang', value: 'en', url: new URL(p.url()).origin }]);
for (const lang of ['de', 'en']) test('Vor der ersten Rechnung steht der Hinweis, danach nicht mehr (' + lang + ')', async ({ open }, info) => {
  const { slug } = await setup(), p = await open('admin', '/c/' + slug + '/verwaltung'), st = await asking(p);
  if (lang === 'en') await english(p);
  await p.goto('/c/' + slug + '/verwaltung#rechnung'); await p.reload(); const card = p.locator('#fin-notice'), go = card.locator('#fin-notice-go');
  await expect(card).toContainText(lang === 'en' ? 'Before you use the finance features' : 'Bevor du die Finanzfunktionen nutzt'); await expect(p.locator('#inv-new')).toHaveCount(0); await expect(go).toBeDisabled(); await clean(p); await shot(p, info, 'hinweis-' + lang, card);
  // Umfang, Grenzen und Fehlerliste stehen in der App, der Haken bleibt dabei stehen
  await card.locator('#fin-notice-ok').check(); await card.locator('.fin-link').click(); const win = p.locator('#fin-limits');
  await expect(win.locator('.fin-text h3').first()).toHaveText(lang === 'en' ? 'What the app does' : 'Was die App macht');
  const only = lang === 'en' ? '0.98.13 only' : 'nur 0.98.13', until = lang === 'en' ? 'up to 0.98.13' : 'bis 0.98.13';
  await expect(win.locator('.fin-rows li')).toContainText([only, only, until]);
  await expect(win).not.toContainText('**'); await expect(win).not.toContainText('](');
  await clean(p); await shot(p, info, 'lesen-' + lang, win); await win.getByRole('button', { name: lang === 'en' ? 'Close' : 'Schließen' }).click(); await expect(win).toHaveCount(0); await expect(card.locator('.fin-link')).toBeFocused();
  await expect(go).toBeEnabled(); await go.click(); await expect(p.locator('#inv-new')).toBeVisible(); await expect(card).toHaveCount(0); expect(st.sent).toEqual([{ ok: true, v: 2 }]);
  const line = p.locator('.fin-line'); await expect(line).toBeVisible(); await expect(line).toContainText(lang === 'en' ? 'confirmed by lea' : 'bestätigt von lea');
  // Später noch einmal lesen: derselbe Text, der bestätigte Satz, wer und wann; ohne Haken und ohne neue Bestätigung
  const again = line.getByRole('button', { name: lang === 'en' ? 'View the notice' : 'Hinweis ansehen' }), read = p.locator('#fin-read'); await again.click();
  await expect(read).toContainText(lang === 'en' ? 'No till, no bookkeeping' : 'Keine Kasse, keine Buchhaltung'); await expect(read.locator('.fin-seen')).toContainText(lang === 'en' ? 'confirmed by lea' : 'bestätigt von lea'); await expect(read.locator('input')).toHaveCount(0);
  await clean(p); await shot(p, info, 'nochmal-' + lang, read); await read.getByRole('button', { name: lang === 'en' ? 'Close' : 'Schließen' }).click(); await shot(p, info, 'zeile-' + lang, p.locator('main')); await again.click(); await read.getByRole('button', { name: lang === 'en' ? 'Close' : 'Schließen' }).click(); await expect(read).toHaveCount(0); await expect(again).toBeFocused(); expect(st.sent.length).toBe(1);
});
test('Rechnungen einschalten fragt nach dem Hinweis; Abbrechen lässt das Modul aus', async ({ open }, info) => {
  const { slug, c } = await setup(); await api(c + 'orga/module', { modules: { rechnung: false } }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung'), st = await asking(p); p.on('dialog', d => d.accept());
  await p.goto('/c/' + slug + '/verwaltung#module'); await p.reload(); const an = async () => (await api(c + 'orga/module', undefined, admin())).choice.rechnung;
  const sw = p.getByRole('switch', { name: 'Rechnungen', exact: true }).or(p.getByRole('checkbox', { name: 'Rechnungen', exact: true })).first(), win = p.locator('#fin-notice');
  await expect(p.locator('details.fold').first()).toBeVisible(); await p.locator('details.fold').evaluateAll(l => l.forEach(d => { d.open = true; })); // am Handy zugeklappt
  await sw.click(); await expect(win).toBeVisible(); await expect(win.locator('#fin-notice-go')).toBeDisabled(); await clean(p); await shot(p, info, 'einschalten', win);
  await win.getByRole('button', { name: 'Abbrechen' }).click(); await expect(win).toHaveCount(0); await expect(sw).not.toBeChecked(); expect(await an()).toBe(false); expect(st.sent).toEqual([]);
  await sw.click(); await win.locator('#fin-notice-ok').check(); await win.locator('#fin-notice-go').click(); await expect(win).toHaveCount(0); await expect(sw).toBeChecked(); expect(await an()).toBe(true); expect(st.sent).toEqual([{ ok: true, v: 2 }]);
  // Einmal bestätigt: Beim nächsten Mal geht es ohne Frage
  await sw.click(); await expect(sw).not.toBeChecked(); await sw.click(); await expect(sw).toBeChecked(); expect(st.sent.length).toBe(1);
});
test('Auswertungen: Der Hinweis steht oben und sperrt nichts; eine Bestätigung gilt für beide Seiten', async ({ open }, info) => {
  const p = await open('admin', '/#/einstellungen/guv'), st = await asking(p); await p.reload();
  const top = p.locator('#fin-top'), card = p.locator('#fin-notice'); await expect(card).toBeVisible(); await expect(p.locator('.gv-pick')).toBeVisible(); await clean(p); await shot(p, info, 'guv', top);
  await p.goto('/#/einstellungen/finanzamt'); await expect(card).toBeVisible(); await expect(p.getByRole('button', { name: 'ZIP herunterladen' }).first()).toBeEnabled(); await clean(p);
  await card.locator('#fin-notice-ok').check(); await card.locator('#fin-notice-go').click(); await expect(card).toHaveCount(0); await expect(top).toContainText('bestätigt von lea'); expect(st.sent).toEqual([{ ok: true, v: 2 }]); await shot(p, info, 'bestaetigt', top);
  const read = p.locator('#fin-read'), lesen = async () => { await top.getByRole('button', { name: 'Hinweis ansehen' }).click(); await expect(read.locator('.fin-seen')).toContainText('Ich prüfe Steuersätze'); await clean(p); await read.getByRole('button', { name: 'Schließen' }).click(); await expect(read).toHaveCount(0); }; await lesen();
  await p.goto('/#/einstellungen/guv'); await expect(top).toContainText('bestätigt von lea'); await expect(card).toHaveCount(0); await lesen(); expect(st.sent.length).toBe(1);
  await p.goto('/#/einstellungen/land'); await expect(p.getByText('Ob sie steuerlich stimmen, prüft ihr selbst.')).toBeVisible(); await clean(p);
});
test('Fremde Schrift: Die Meldung steht am Namen, nicht an einem anderen Feld', async ({ open }, info) => {
  const { slug } = await setup(), p = await open('admin', '/c/' + slug + '/verwaltung#rechnung', { allow: [400] }); p.on('dialog', d => d.accept());
  await p.locator('#inv-new').click(); await p.locator('select').first().selectOption({ index: 1 }); const name = p.locator('[data-rec="name"]'); await expect(name).toHaveValue('张伟');
  await p.getByRole('button', { name: 'Rechnung erstellen', exact: true }).click();
  await expect(name).toHaveAttribute('aria-invalid', 'true'); await expect(p.locator('.f-err')).toHaveText(['Bitte lateinische Buchstaben verwenden.']); await expect(p.locator('[data-rec="reference"]')).not.toHaveAttribute('aria-invalid', 'true'); await shot(p, info, 'schrift', name.locator('xpath=..'));
  await name.fill('Wei Zhang'); await expect(p.locator('.f-err')).toHaveCount(0); await p.getByRole('button', { name: 'Rechnung erstellen', exact: true }).click(); await expect(p.locator('.invs')).toContainText('Wei Zhang');
});
test('Weiterer Zahlungsweg: Hinweis, dass die App keine Kasse ist', async ({ open }, info) => {
  const { slug } = await setup(), p = await open('admin', '/c/' + slug + '/verwaltung#zahlung'), way = p.getByRole('checkbox', { name: /Weiterer Zahlungsweg/ }).or(p.getByRole('switch', { name: /Weiterer Zahlungsweg/ })).first();
  await expect(p.locator('#pay-cash')).toHaveCount(0); await way.click(); const note = p.locator('#pay-cash'); await expect(note).toContainText('Die App ist keine Kasse'); await expect(p.locator('[data-rule="other:0:name"]')).toHaveAttribute('placeholder', 'SEPA-Lastschrift'); await clean(p); await shot(p, info, 'bargeld', p.locator('[data-rule="otherWays"]'));
});
