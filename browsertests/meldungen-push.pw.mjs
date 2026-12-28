// Verwaltung › Meldungen: Benachrichtigungen auf diesem Gerät. Browser-Dienst und Antwort sind nachgestellt (Service Worker sind im Test aus, der Testserver ist eine Demo).
import { expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const browser = answer => async p => {
  await p.addInitScript(a => {
    let sub = null, perm = 'default';
    const reg = { pushManager: { getSubscription: async () => sub, subscribe: async () => (sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'a', auth: 'b' } }; } }) } };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register: async () => reg, ready: Promise.resolve(reg), addEventListener() {}, controller: null } });
    window.PushManager ||= class {}; window.Notification = { get permission() { return perm; }, requestPermission: async () => (perm = a) };
  }, answer);
};
/** Wie der Server: merkt sich nur, ob das Gerät eingetragen ist. */
const server = async p => { const s = { on: false, asked: [], list: 0 }; await p.route('**/orga/push', r => { const b = r.request().postDataJSON(); s.asked.push(b.action); if (b.action !== 'check') s.on = b.action === 'on'; return r.fulfill({ json: { on: s.on } }); }); p.on('request', r => { if (/orga\/meldungen$/.test(r.url())) s.list++; }); return s; };
const PC = { view: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Test' } }, IOS = { view: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' } };

for (const lang of ['de', 'en']) test('Meldungen: Benachrichtigung ein- und ausschalten ' + lang, async ({ open }) => {
  const p = await open('admin', '/impressum', { ...PC, lang, vor: browser('granted') }), s = await server(p); await p.goto('/c/demo/verwaltung#meldungen');
  const card = p.locator('#rep-push-card'), b = p.locator('#rep-push'), [on, off] = lang === 'en' ? ['Turn on', 'Turn off'] : ['Einschalten', 'Ausschalten'];
  await expect(b).toHaveText(on); await b.click(); await expect(b).toHaveText(off); await expect(card.locator('.badge')).toHaveText(lang === 'en' ? 'On' : 'Eingeschaltet'); expect(s.asked).toEqual(['on']);
  await clean(p); await b.click(); await expect(b).toHaveText(on); await expect(card.locator('.badge')).toHaveCount(0); expect(s.asked).toEqual(['on', 'off']);
  // Zurück zur Seite: neue Meldungen erscheinen von selbst
  const n = s.list; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await expect.poll(() => s.list).toBe(n + 1);
});
test('Meldungen: Benachrichtigung abgelehnt – sagt, wo man es erlaubt', async ({ open }) => {
  const p = await open('admin', '/impressum', { ...PC, vor: browser('denied') }), s = await server(p); await p.goto('/c/demo/verwaltung#meldungen');
  await p.locator('#rep-push').click(); await expect(p.locator('#rep-push-card')).toContainText('Erlaube sie in den Einstellungen des Browsers'); await expect(p.locator('#rep-push')).toHaveCount(0); expect(s.asked).toEqual([]);
});
test('Meldungen: iPhone in Safari – Weg über den Home-Bildschirm', async ({ open }) => {
  const p = await open('admin', '/impressum', { ...IOS, vor: browser('granted') }); await p.goto('/c/demo/verwaltung#meldungen');
  await expect(p.locator('#rep-push-card')).toContainText('Zum Home-Bildschirm'); await expect(p.locator('#rep-push')).toHaveCount(0); await clean(p);
});
