// Verbrauch, selbst gehostet: Die Antworten der Schnittstelle sind nachgestellt (der Testserver ist die Cloudflare-Fassung).
import { expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const iso = i => new Date(Date.now() - i * 864e5).toISOString().slice(0, 10);
const days = [0, 0, 1200, 3400, 90000, 4600000, 3969394].map((read, i) => ({ date: iso(6 - i), read, written: i === 6 ? 96989 : 10, requests: 700, live: 5 }));
const none = { read: null, written: null, requests: null, live: null };
/** Wie im Container: Die Seite weiß, dass sie selbst gehostet ist (window.CV_SELF). */
const SELF = { vor: async p => { await p.addInitScript(() => { window.CV_SELF = true; }); await p.route('**/api/eigen/**', r => r.fulfill({ json: {} })); } };
const base = { self: true, owner: true, configured: true, days, month: { from: iso(20), read: 12500000, written: 200000, requests: 15000, live: 400 }, limits: none, period: 'day', size: 5115904, sizeLimit: null, atMs: Date.now(), resetMs: Date.now() + 36e5 };

test('Verbrauch selbst gehostet: ohne Grenzen nur Zahlen', async ({ open }) => {
  const p = await open('admin', '/#/', SELF);
  await p.route('**/api/admin/verbrauch', r => r.fulfill({ json: base })); await p.goto('/#/einstellungen/verbrauch');
  const body = p.locator('.set-body');
  await expect(p.getByRole('heading', { name: 'Heute verbraucht' })).toBeVisible(); await expect(p.locator('.vb-plan')).toHaveText('Eigener Server');
  await expect(p.getByRole('meter')).toHaveCount(0); await expect(body).toContainText('3,97 Mio.'); await expect(body).toContainText('Diesen Monat: 12,5 Mio.'); await expect(body).toContainText('5,1 MB');
  await expect(body).toContainText('Was die App heute verbraucht hat'); await expect(body).not.toContainText(/Cloudflare|Tarif(?!grenze)|Schlüssel|%/); await expect(p.locator('.vb-cols li')).toHaveCount(7);
  await expect(p.locator('#vb-own')).not.toHaveAttribute('open', /.*/); await expect(p.locator('#vb-l-read')).toBeHidden(); await clean(p);
});

test('Verbrauch selbst gehostet: eigene Grenzen eintragen, Fehler am Feld, Balken', async ({ open }) => {
  const p = await open('admin', '/#/', { ...SELF, allow: [400] }), sent = []; let state = base;
  await p.route('**/api/admin/verbrauch', r => {
    if (r.request().method() === 'GET') return r.fulfill({ json: state });
    const b = r.request().postDataJSON(); sent.push(b);
    if (b.limits.written === 'viel') return r.fulfill({ status: 400, json: { error: 'Geschriebene Zeilen: Bitte eine ganze Zahl von mindestens 1 eintragen oder das Feld leer lassen.', field: 'written' } });
    return r.fulfill({ json: state = { ...base, limits: { ...none, read: 5000000, written: 90000 }, sizeLimit: 5e8 } });
  });
  await p.goto('/#/einstellungen/verbrauch'); await p.locator('#vb-own summary').click();
  await p.locator('#vb-l-read').fill('5.000.000'); await p.locator('#vb-l-written').fill('viel'); await p.locator('#vb-l-sizeMb').fill('500');
  // Neu zeichnen (anderer Wert im Säulenbild, „Aktualisieren“) verliert keine Eingaben
  await p.locator('#vb-m-written').focus(); await p.keyboard.press('Space'); await p.locator('#vb-new').click(); await expect(p.locator('#vb-new')).not.toHaveAttribute('aria-busy', 'true'); await expect(p.locator('#vb-own')).toHaveAttribute('open', ''); await expect(p.locator('#vb-l-read')).toHaveValue('5.000.000');
  await p.getByRole('button', { name: 'Speichern' }).click();
  await expect(p.locator('.f:has(#vb-l-written) .f-err')).toContainText('mindestens 1'); await expect(p.locator('#vb-l-written')).toBeFocused();
  expect(sent[0]).toEqual({ period: 'day', limits: { read: '5000000', written: 'viel', requests: '', live: '', sizeMb: '500' } });
  await p.locator('#vb-l-written').fill('90000'); await p.getByRole('button', { name: 'Speichern' }).click();
  await expect(p.getByRole('meter')).toHaveCount(3); await expect(p.getByRole('meter', { name: 'Gelesene Zeilen' })).toHaveAttribute('aria-valuenow', '79');
  await expect(p.locator('.vb-row.full').first()).toContainText('Grenze erreicht'); await expect(p.locator('.vb-row.full').first()).toContainText('6.989 darüber'); await expect(p.locator('.set-body')).toContainText('5,1 MB von 500 MB');
  await p.locator('#vb-m-read').focus(); await p.keyboard.press('Space'); await expect(p.locator('.vb-limit')).toContainText('Tageslimit: 5 Mio.'); await clean(p);
});

test('Verbrauch selbst gehostet: Monatsgrenze; neu geholt wird nur bei geschlossener Karte', async ({ open }) => {
  const p = await open('admin', '/#/', SELF); let gets = 0;
  await p.clock.install();
  await p.route('**/api/admin/verbrauch', r => { gets++; return r.fulfill({ json: { ...base, period: 'month', limits: { ...none, read: 10000000 } } }); });
  await p.goto('/#/einstellungen/verbrauch');
  await expect(p.getByRole('heading', { name: 'Diesen Monat verbraucht' })).toBeVisible(); await expect(p.locator('.vb-row.full')).toContainText('2,5 Mio. darüber');
  await expect(p.locator('.set-body')).toContainText('Heute: 700'); await expect(p.locator('.vb-limit')).not.toContainText('Tageslimit');
  // Karte startet zugeklappt; ist sie offen, wird nicht von selbst neu geholt
  await expect(p.locator('#vb-own')).not.toHaveAttribute('open', /.*/); await expect(p.locator('.set-body')).not.toContainText('keine Tarifgrenze'); await p.locator('#vb-own summary').click(); await expect(p.locator('#vb-own')).toHaveAttribute('open', ''); await p.locator('#vb-l-written').fill('123');
  const before = gets; await p.clock.runFor(95_000); expect(gets).toBe(before); await expect(p.locator('#vb-l-written')).toHaveValue('123');
  await p.locator('#vb-own summary').click(); await p.clock.runFor(35_000); await expect.poll(() => gets).toBeGreaterThan(before);
  await expect(p.locator('#vb-own')).not.toHaveAttribute('open', /.*/);
});

test('Verbrauch selbst gehostet: andere Admins sehen die Werte, aber keine Eingabe; 320 px ohne Überlauf', async ({ open }) => {
  const p = await open('admin', '/#/', { ...SELF, view: { viewport: { width: 320, height: 640 } } });
  await p.route('**/api/admin/verbrauch', r => r.fulfill({ json: { ...base, owner: false, limits: { read: 1, written: 90000, requests: 10, live: null }, sizeLimit: 5e8 } }));
  await p.goto('/#/einstellungen/verbrauch'); await expect(p.getByRole('meter')).toHaveCount(4); await expect(p.locator('#vb-own')).toHaveCount(0);
  // Zahlen über den Säulen stoßen nicht zusammen, auch nicht mit einer breiten Schrift und lauter dreistelligen Werten
  const wide = days.map((d, i) => ({ ...d, read: [1000, 1030, 1000, 980, 1210, 60000, 1070][i] }));
  await p.unroute('**/api/admin/verbrauch'); await p.route('**/api/admin/verbrauch', r => r.fulfill({ json: { ...base, days: wide, owner: false, limits: { read: 1000, written: 90000, requests: 10, live: null }, sizeLimit: 5e8 } }));
  await p.locator('#vb-new').click(); await p.addStyleTag({ content: '*{font-family:"DejaVu Sans",Verdana,sans-serif!important}' }); await expect(p.locator('.vb-n').first()).toContainText('100');
  for (const width of [320, 344, 360, 374, 375, 390, 412, 430]) {
    await p.setViewportSize({ width, height: 640 });
    expect(await p.locator('.vb-n').evaluateAll(l => { const q = l.map(x => { const g = document.createRange(); g.selectNodeContents(x); return g.getBoundingClientRect(); }); return q.filter((x, i) => i && x.left < q[i - 1].right + 1).length; }), 'Breite ' + width).toBe(0);
    if (width < 375) await expect(p.locator('.vb-pc')).toBeVisible(); else await expect(p.locator('.vb-pc')).toBeHidden(); await clean(p);
  }
  await p.unroute('**/api/admin/verbrauch'); await p.route('**/api/admin/verbrauch', r => r.fulfill({ json: base })); await p.locator('#vb-new').click();
  await expect(p.locator('#vb-own summary')).toBeVisible(); await p.locator('#vb-own summary').click(); await expect(p.locator('#vb-l-sizeMb')).toBeVisible(); await clean(p);
});
