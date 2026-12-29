// Aushang für Teilnehmende: mit QR-Code wie bisher, ohne QR-Code mit Zeiten, Essen, Räumen und Programm auf genau einer Seite.
import { admin, api, expect, test } from './umgebung.mjs';
const id = () => Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 6);
const tag = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const EVIL = '<img src=x onerror=alert(1)>';
/** Eigene Con mit drei Tagen; alles weitere je Test. */
const con = async ({ rooms = [], essen, programm = [], module } = {}) => {
  const slug = 'pw-' + id(), K = 'c/' + slug + '/', days = [tag(40), tag(41), tag(42)];
  await api('cons', { name: 'Con ' + slug, slug, firstDay: days[0], lastDay: days[2], startTime: '14:00', endTime: '12:00' }, admin()); await api('cons/status', { slug, status: 'active' }, admin());
  if (rooms.length) await api(K + 'orga/rooms', { rooms }, admin());
  if (essen) await api(K + 'orga/meals', { essen: Object.fromEntries(days.map(d => [d, essen])), plan: Object.fromEntries(days.map(d => [d, Object.keys(essen)])) }, admin());
  for (const [i, title] of programm.entries()) await api(K + 'orga/programm', { title, day: days[i % 3], from: String(8 + i % 12).padStart(2, '0') + ':00', room: '' }, admin());
  if (module) await api(K + 'orga/module', { modules: module }, admin());
  return slug;
};
/** Aushang öffnen; qr = false schaltet vorher den QR-Code aus. */
const aushang = async (open, slug, qr, o = {}) => {
  const p = await open('admin', '/c/' + slug + '/verwaltung#druck', o), sw = p.getByRole('switch', { name: o.lang === 'en' ? 'With QR code to the board' : 'Mit QR-Code zur Pinnwand' });
  await expect(sw).toBeChecked(); if (!qr) await sw.click();
  const [w] = await Promise.all([p.waitForEvent('popup'), p.getByRole('button', { name: o.lang === 'en' ? 'Open notice' : 'Aushang öffnen' }).click()]);
  await expect(w.locator('footer')).toBeVisible();
  return w;
};
const onePage = async w => { expect(await w.locator('.page.one').evaluate(e => e.offsetHeight <= e.offsetWidth * 297 / 210 + 1), 'eine Seite').toBe(true); await expect(w.locator('.page')).toHaveCount(1); };
const FULL = { rooms: [{ name: 'Saal', hint: 'Erdgeschoss' }, { name: 'Kapelle' }], essen: { fruehstueck: '08:30–10:00', abend: '18–20 Uhr' }, programm: ['Begrüßung', 'Turnier'] };

test('Aushang mit QR-Code wie bisher', async ({ open }) => {
  const w = await aushang(open, await con(FULL), true);
  await expect(w.locator('.qr svg')).toBeVisible(); await expect(w.locator('.glance')).toHaveCount(0); await expect(w.locator('.hero h2')).toContainText('Scannen.'); await onePage(w);
});

test('Aushang ohne QR-Code: Zeiten, Essen, Räume und Programm auf einer Seite', async ({ open }) => {
  const slug = await con(FULL), w = await aushang(open, slug, false), box = t => w.locator('.box', { has: w.locator('b.t', { hasText: new RegExp('^' + t + '$') }) });
  await expect(w.locator('.qr')).toHaveCount(0); await expect(w.locator('.url-big')).toContainText('/c/' + slug);
  await expect(box('Zeiten')).toContainText(/Beginn: .+14:00 Uhr/); await expect(box('Essenszeiten')).toContainText(/Frühstück 08:30–10:00 \(\S+–\S+\)/); await expect(box('Essenszeiten')).toContainText('Abendessen 18:00–20:00');
  await expect(box('Räume')).toContainText('Saal (Erdgeschoss), Kapelle'); await expect(box('Programm').locator('.row')).toHaveCount(2); await expect(w.locator('.prog .more')).toBeHidden(); await expect(w.locator('.asof')).toContainText('Stand:');
  expect(await w.locator('.step').count()).toBeGreaterThanOrEqual(4); expect(await w.locator('.help').count()).toBeGreaterThanOrEqual(3); await onePage(w);
});

test('Aushang ohne QR-Code: ausgeschaltete Module und Leeres erscheinen nicht', async ({ open }) => {
  const w = await aushang(open, await con({ ...FULL, module: { essen: false, raeume: false, programm: false } }), false);
  await expect(w.locator('.box')).toHaveCount(1); await expect(w.locator('.box b.t')).toHaveText('Zeiten'); await onePage(w);
  const leer = await aushang(open, await con({ module: { essen: true, raeume: true, programm: true } }), false);
  await expect(leer.locator('.box')).toHaveCount(1); await onePage(leer);
});

test('Aushang ohne QR-Code: Eingaben bleiben Text', async ({ open }) => {
  const w = await aushang(open, await con({ rooms: [{ name: EVIL.slice(0, 28), hint: '<b>fett</b>' }], programm: [EVIL] }), false);
  await expect(w.locator('.prog .row')).toContainText(EVIL); await expect(w.locator('.glance')).toContainText('<img src=x'); await expect(w.locator('.glance')).toContainText('<b>fett</b>');
  await expect(w.locator('main img')).toHaveCount(0);
});

test('Aushang ohne QR-Code: viele Programmpunkte enden mit einem Hinweis, auch auf Englisch', async ({ open }) => {
  const slug = await con({ ...FULL, programm: Array.from({ length: 60 }, (_, i) => 'Programmpunkt ' + (i + 1)) });
  for (const [lang, more] of [['de', 'Weitere Programmpunkte stehen auf der Pinnwand unter „Infos“.'], ['en', 'More programme items are on the board under “Info”.']]) {
    const w = await aushang(open, slug, false, { lang });
    await expect(w.locator('.prog .more')).toHaveText(more); await expect(w.locator('.prog .more')).toBeVisible();
    const n = await w.locator('.prog .row').count(); expect(n).toBeGreaterThan(1); expect(n).toBeLessThan(60); // wie viele passen, hängt von der Schrift des Rechners ab
    await onePage(w);
  }
});
