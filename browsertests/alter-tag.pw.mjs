// Ein Tippfehler im Jahr verschiebt Geld in ein anderes Steuerjahr: Die App fragt nach. Dazu: Ausgabenliste am Handy, Namen nicht mitten im Wort getrennt.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }), Y = Number(TAG(0).slice(0, 4));
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
async function setup() {
  const slug = 'alt-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/', post = (p, b) => api(c + p, b, admin());
  await api('cons', { name: 'Datums-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin());
  await post('orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'DT', privacyOff: true, dayGuests: true, prices: { dayGuest: 5000 } });
  await api(c + 'anmeldung', { email: 'anna@example.invalid', inviteOk: false, persons: [{ firstName: 'Anna', lastName: 'Datum', stay: 'day', days: [TAG(40)] }] });
  const id = (await api(c + 'orga/anmeldung/liste', undefined, admin())).registrations[0].id; await post('orga/anmeldung/reg/' + id, { status: 'confirmed', notify: false });
  return { slug, c, id, post };
}
const fragen = p => { const l = { text: [], ja: false }; p.on('dialog', d => { l.text.push(d.message()); return l.ja ? d.accept() : d.dismiss(); }); return l; };
test('Zahlung aus einem früheren Jahr: erst nach Rückfrage, ein Tag aus diesem Jahr ohne', async ({ open }) => {
  const { slug, c, id } = await setup(), p = await open('admin', '/c/' + slug + '/verwaltung#anmeldungen'), l = fragen(p), stand = async () => (await api(c + 'orga/anmeldung/liste', undefined, admin())).registrations.find(r => r.id === id);
  const auf = async () => { const s = p.locator('summary', { hasText: 'Zahlung mit Betrag erfassen' }); if (!(await s.isVisible().catch(() => false))) await p.locator('#reg-' + id + ' summary, [data-id="' + id + '"] summary').first().click(); await s.click(); return p.locator('details', { has: s }).last(); };
  const box = await auf(); await box.locator('input[inputmode=decimal]').fill('20,00'); await box.locator('input[type=date]').fill((Y - 1) + '-03-04'); await box.getByRole('button', { name: 'Zahlung speichern' }).click();
  await expect.poll(() => l.text.length).toBe(1); expect(l.text[0]).toContain('4.3.' + (Y - 1)); expect(l.text[0]).toContain('zählt dann im Jahr ' + (Y - 1)); expect((await stand()).paidMs).toBeNull(); await expect(box.locator('input[type=date]')).toBeFocused();
  l.ja = true; await box.getByRole('button', { name: 'Zahlung speichern' }).click(); await expect.poll(async () => (await stand()).paidAmount).toBe(2000); expect(new Date((await stand()).paidMs).getUTCFullYear()).toBe(Y - 1);
});
test('Ausgabe von vor über einem Jahr: erst nach Rückfrage; die Liste bleibt am Handy lesbar', async ({ open }, info) => {
  const { slug, post, c } = await setup(); await post('orga/module', { modules: { ausgaben: true } }); for (const [i, payee] of ['Brettspielgroßhandel Musterstadt GmbH', 'Jugendherberge Beispielhausen'].entries()) await post('orga/ausgaben', { payee, number: 'A-' + i, category: 'materials', amount: 123456, date: TAG(-3), ...(i ? { paidDate: TAG(-2) } : {}) });
  const p = await open('admin', '/c/' + slug + '/verwaltung#ausgaben'), l = fragen(p), at = n => p.locator('[name=' + n + ']'), zahl = async () => (await api(c + 'orga/ausgaben', undefined, admin())).expenses.length;
  // Kein Name bricht mitten im Wort um: Jedes Wort steht in einer Zeile
  const woerter = () => p.locator('.aus-t b').evaluateAll(l => l.flatMap(b => { const t = b.firstChild, out = []; for (const m of t.data.matchAll(/\S+/g)) { const r = document.createRange(); r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length); if (r.getClientRects().length > 1) out.push(m[0]); } return out; }));
  await expect(p.locator('.aus')).toHaveCount(2); expect(await woerter()).toEqual([]); await clean(p);
  if (process.env.CV_SHOTS) await p.locator('.aus').first().locator('xpath=ancestor::*[contains(@class,"card")][1]').screenshot({ path: process.env.CV_SHOTS + '/aus-' + info.project.name + '.png' });
  if (info.project.name === 'chrome-handy') { await p.setViewportSize({ width: 320, height: 700 }); expect(await woerter()).toEqual([]); await clean(p); if (process.env.CV_SHOTS) await p.locator('.aus').first().locator('xpath=ancestor::*[contains(@class,"card")][1]').screenshot({ path: process.env.CV_SHOTS + '/aus-320.png' }); }
  await p.locator('#aus-neu').click(); await at('payee').fill('Markt'); await at('number').fill('B-1'); await at('amount').fill('12,50'); await at('date').fill((Y - 2) + '-05-06'); await p.getByRole('button', { name: 'Ausgabe speichern' }).click();
  await expect.poll(() => l.text.length).toBe(1); expect(l.text[0]).toContain('6.5.' + (Y - 2)); expect(await zahl()).toBe(2); l.ja = true; await p.getByRole('button', { name: 'Ausgabe speichern' }).click(); await expect.poll(zahl).toBe(3); expect(l.text.length).toBe(2);
});
