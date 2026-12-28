// Ausgaben › „Belege auslagern“: ZIP mit den richtigen Dateien, Entfernen erst nach Download und Bestätigung. Die Testseite läuft als Demo, dort sind Belege gesperrt; deshalb antwortet hier der Test.
import crypto from 'node:crypto'; import fs from 'node:fs';
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const TAG = off => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const body = { a: '%PDF-1.4 Beleg A %%EOF', b: '%PDF-1.4 Beleg B %%EOF' }, sha = t => crypto.createHash('sha256').update(t).digest('hex');
const row = (id, o) => ({ id, conName: 'Beleg-Con', date: '2026-05-02', category: 'food', number: '4711', payee: 'Markt & Söhne', note: '', amount: 1250, tax: 0, travel: 0, currency: 'EUR', paidDate: '2026-05-02', createdMs: 1, paidRecordedMs: 1, cancelledMs: null, cancelReason: '', receipt: 'pdf', hash: sha(body[id[0]] || ''), gone: 0, ...o });

test('Belege auslagern: herunterladen, bestätigen, entfernen', async ({ open }) => {
  const slug = 'aus-' + Math.random().toString(36).slice(2, 9), c = 'c/' + slug + '/'; let gone = false, sent = null, broken = true;
  await api('cons', { name: 'Beleg-Con', slug, firstDay: TAG(40), lastDay: TAG(42), startTime: '14:00', endTime: '13:00', status: 'active' }, admin()); await api(c + 'orga/module', { modules: { ausgaben: true } }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung'), A = 'a0000001-0000', Z = 'b0000002-0000';
  await p.route('**/api/' + c + 'orga/ausgaben', async r => r.fulfill({ json: { ...await api(c + 'orga/ausgaben', undefined, admin()), demo: false, expenses: [row(A, { gone: gone ? 1 : 0 }), row(Z, { number: '=2+3', date: '2026-05-01', gone: gone ? 1 : 0 }), row('ohne', { receipt: '', hash: '', payee: 'Ohne Beleg' })] } }));
  await p.route('**/orga/ausgaben/beleg?id=*', r => { const id = new URL(r.request().url()).searchParams.get('id'); return r.fulfill({ contentType: 'application/octet-stream', body: broken && id === A ? 'kaputt' : body[id[0]] }); });
  await p.route('**/orga/ausgaben/belege-entfernen', r => { sent = r.request().postDataJSON(); gone = true; return r.fulfill({ json: { removed: 2 } }); });
  await p.goto('/c/' + slug + '/verwaltung#ausgaben'); const card = p.locator('#aus-belege-karte'); await expect(card).toContainText('2 Belege in der Datenbank'); if (!await p.locator('#aus-zip').isVisible()) await card.locator('summary').click();
  await expect(p.locator('#aus-weg')).toHaveCount(0); await clean(p); // ohne Download kein Entfernen
  await p.locator('#aus-zip').click(); await expect(p.locator('.toast')).toContainText('kam beschädigt an'); await expect(p.locator('#aus-weg')).toHaveCount(0); broken = false; // falsche Prüfsumme: nichts anbieten
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('#aus-zip').click()]), zip = fs.readFileSync(await file.path()).toString('utf8');
  expect(file.suggestedFilename()).toMatch(/^Belege_\d{4}-\d\d-\d\d_2\.zip$/); for (const t of ['2026-05-02_Markt-Söhne_4711_a0000001.pdf', '2026-05-01_Markt-Söhne_2-3_b0000002.pdf', body.a, body.b, sha(body.a), '"\'=2+3"', '/Belege.csv']) expect(zip).toContain(t);
  const off = p.locator('#aus-weg'); await expect(off).toBeDisabled(); await expect(p.locator('#aus-weg-teil')).toContainText('Heruntergeladen: 2 Belege'); await clean(p);
  if (process.env.BILD) await card.screenshot({ path: process.env.BILD + '-aus-' + test.info().project.name + '.png' });
  await p.locator('#aus-ok').check(); await expect(off).toBeEnabled(); p.once('dialog', d => d.dismiss()); await off.click(); expect(sent).toBeNull(); // Rückfrage verneint
  p.once('dialog', d => { expect(d.message()).toContain('nicht rückgängig'); d.accept(); }); await off.click(); await expect(p.locator('.toast')).toContainText('2 Belege entfernt');
  expect(sent).toEqual({ confirm: true, items: [{ id: Z, hash: sha(body.b) }, { id: A, hash: sha(body.a) }] }); await expect(card).toHaveCount(0);
  await p.locator('#mehr-aus-' + A + '-b').click(); await expect(p.locator('.zl')).toContainText('Der Beleg liegt nicht mehr in der App'); await expect(p.getByRole('button', { name: 'Beleg herunterladen' })).toHaveCount(0); await clean(p);
});
