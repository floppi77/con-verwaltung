// Speichern bei Überlast: Die App sendet neue Tische selbst noch einmal, ohne doppelt anzulegen oder Erfolg als Fehler zu melden.
import { admin, api, expect, test } from './umgebung.mjs';

/** Eigene kleine Con mit einer angemeldeten Person. */
const eigene = async () => {
  const slug = 'pw-' + crypto.randomUUID().slice(0, 8), K = 'c/' + slug + '/', d = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  await api('cons', { name: 'Con ' + slug, slug, firstDay: d(40), lastDay: d(42), startTime: '08:00', endTime: '20:00' }, admin()); await api('cons/status', { slug, status: 'active' }, admin());
  const r = await api(K + 'identify', { name: 'Hanna Test', firstName: 'Hanna', lastName: 'Test', pin: '4826' }), x = { ...r.person, token: r.token };
  return { slug, storage: { ['cv.' + slug + '.people']: JSON.stringify({ [x.name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')]: x }), ['cv.' + slug + '.push.hint']: '1' } };
};
const seite = async (open, o) => { const p = await open('gast', '/c/' + o.slug, { storage: o.storage, allow: [503] }); await expect(p.locator('#status-txt')).toContainText('Aktualisiert'); return p; };
const oeffnen = async (p, game) => { await p.locator('#create:visible, #fab:visible').first().click(); await p.fill('#spiel', game); await p.fill('#raum-txt', 'Saal'); await p.locator('#save').click(); };
const anzahl = async (con, game) => (await api('c/' + con + '/board', undefined, admin())).tables.filter(t => t.game === game).length;

test('Tisch eröffnen bei Überlast und verlorener Antwort: genau ein Tisch, keine Fehlermeldung', async ({ open }) => {
  const con = await eigene(), p = await seite(open, con);
  const keys = []; let round = 0;
  await p.route('**/api/c/*/tables', async r => {
    keys.push(r.request().postDataJSON().once); round++;
    if (round === 1) return r.fulfill({ status: 503, json: { error: 'Gerade ist sehr viel los.', busy: true } });
    if (round === 2) { await r.fetch(); return r.abort(); } // gespeichert, aber die Antwort kommt nie an
    return r.continue();
  });
  const game = 'Überlast ' + Date.now(); await oeffnen(p, game); await expect(p.locator('#toasts')).toContainText('versucht es gleich noch einmal'); await expect(p.locator('#save')).toBeDisabled();
  await expect(p.locator('#modal')).toBeHidden({ timeout: 15000 }); await expect(p.locator('article.card', { hasText: game }).first()).toBeVisible();
  expect([round, new Set(keys).size, typeof keys[0]]).toEqual([3, 1, 'string']); expect(await anzahl(con.slug, game)).toBe(1);
});

test('Gespeichert, aber der neue Stand lädt nicht: Erfolg melden statt Fehler', async ({ open }) => {
  const con = await eigene(), p = await seite(open, con);
  let saved = false, failed = 0; const game = 'Nachladen ' + Date.now();
  await p.route('**/api/c/*/board**', r => (saved && failed < 1 ? (failed++, r.fulfill({ status: 503, json: { error: 'Gerade ist sehr viel los.', busy: true } })) : r.continue()));
  await p.route('**/api/c/*/tables', async r => { const a = await r.fetch(); saved = true; return r.fulfill({ response: a }); });
  await oeffnen(p, game); await expect(p.locator('#modal')).toBeHidden({ timeout: 15000 }); await expect(p.locator('#modal-error')).toHaveText('');
  await expect(p.locator('article.card', { hasText: game }).first()).toBeVisible({ timeout: 15000 }); expect([failed, await anzahl(con.slug, game)]).toEqual([1, 1]);
});

test('Bleibt die Überlast, steht der Grund im Fenster und alle Eingaben bleiben', async ({ open }) => {
  const con = await eigene(), p = await seite(open, con); let n = 0;
  await p.route('**/api/c/*/tables', r => { n++; return r.fulfill({ status: 503, json: { error: 'Gerade ist sehr viel los. Bitte ein paar Sekunden warten und noch einmal versuchen.', busy: true } }); });
  await oeffnen(p, 'Bleibt stehen'); await expect(p.locator('#save')).toBeDisabled(); await expect(p.locator('#modal-error')).toContainText('Gerade ist sehr viel los', { timeout: 15000 });
  await expect(p.locator('#spiel')).toHaveValue('Bleibt stehen'); await expect(p.locator('#save')).toBeEnabled(); expect(n).toBe(3);
});

test('Zum ersten Mal da und zweimal getippt: ein Tisch, einmal dabei, keine Fehlermeldung', async ({ open }) => {
  const con = await eigene(), game = 'Doppelt ' + Date.now();
  const { con: c } = await api('c/' + con.slug + '/board'); await api('c/' + con.slug + '/orga/settings', { ...c, signupOnlyDuring: false }, admin()); // Mitspielen schon vor Beginn
  /** Neue Person auf einem neuen Gerät, langsames Netz: Name und PIN gehen vor dem Speichern noch zum Server. */
  const neu = async () => {
    const p = await open('gast', '/c/' + con.slug, { storage: { ['cv.' + con.slug + '.push.hint']: '1' } }); await expect(p.locator('#status-txt')).toContainText('Aktualisiert');
    for (const [path, ms] of [['name', 500], ['identify', 700]]) await p.route('**/api/c/*/' + path, async r => { await new Promise(x => setTimeout(x, ms)); return r.continue(); });
    p.gesendet = []; p.on('request', r => { if (r.method() === 'POST') p.gesendet.push(new URL(r.url()).pathname.split('/').pop()); }); return p;
  };
  const wer = async (p, id, pin, first) => { await p.fill('#' + id, first); await p.fill('#' + id + '-last', 'Neuling'); await p.fill('#' + pin, '4826'); };
  const zweimal = async (p, id) => { p.gesendet.length = 0; await p.locator(id).click(); await p.waitForTimeout(150); await p.locator(id).click({ force: true }); };
  const p = await neu(); await p.locator('#create:visible, #fab:visible').first().click(); await p.fill('#spiel', game); await p.fill('#raum-txt', 'Saal'); await wer(p, 'ersteller', 'erstellerpin', 'Nora');
  await zweimal(p, '#save'); await expect(p.locator('#modal')).toBeHidden({ timeout: 15000 }); await p.waitForTimeout(1200);
  expect(p.gesendet.filter(x => ['name', 'identify', 'tables'].includes(x))).toEqual(['name', 'identify', 'tables']); expect(await anzahl(con.slug, game)).toBe(1);
  const q = await neu(); await q.locator('article.card', { hasText: game }).first().getByRole('button', { name: /Mitspielen/ }).click(); await wer(q, 'joinname', 'joinpin', 'Otto');
  await zweimal(q, '#join-save'); await expect(q.locator('#joinmodal')).toBeHidden({ timeout: 15000 }); await q.waitForTimeout(1200); await expect(q.locator('#join-error')).toHaveText('');
  expect(q.gesendet.filter(x => x === 'name' || x === 'identify')).toEqual(['name', 'identify']);
  expect((await api('c/' + con.slug + '/board', undefined, admin())).tables.find(x => x.game === game).players).toHaveLength(2);
});

const VOLL = 'Unsere Server sind gerade überlastet, weil sehr viele gleichzeitig zugreifen. Bitte probiere es in ein paar Sekunden noch einmal.';
const voll = r => r.fulfill({ status: 503, json: { error: VOLL, busy: true } });

test('Überlast im Hintergrund: kurze Meldung, die von selbst verschwindet, sobald es wieder geht', async ({ open }) => {
  const con = await eigene(), p = await seite(open, con), note = p.locator('#cv-voll'); let zu = true;
  await p.route('**/api/c/*/board**', r => (zu ? voll(r) : r.continue()));
  // Von Hand aktualisiert: steht schon als Meldung da, nicht doppelt
  await p.waitForTimeout(1600); // so lange fasst die Seite Abrufe zusammen
  await p.locator('#refresh').click(); await expect(p.locator('#toasts')).toContainText(VOLL); await p.waitForTimeout(700); await expect(note).toHaveCount(0);
  await expect(p.locator('#toasts')).not.toContainText(VOLL, { timeout: 8000 });
  // Von selbst aktualisiert: Meldung oben, vollständig im Bild, mit × zu schließen
  const still = () => p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); // wie beim Zurückkehren zur Seite
  await still(); await expect(note).toBeVisible();
  await expect(note).toContainText(VOLL); await expect(note).toHaveCount(1);
  const b = await note.boundingBox(), v = p.viewportSize(); expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width && b.height < 130, JSON.stringify(b)).toBe(true);
  zu = false; await p.locator('#refresh').click(); await expect(note).toHaveCount(0, { timeout: 7000 });
});

test('Mitspielen und Spiel eintragen bei Überlast: die Seite versucht es selbst noch einmal', async ({ open }) => {
  const con = await eigene(), { con: c } = await api('c/' + con.slug + '/board'); await api('c/' + con.slug + '/orga/settings', { ...c, signupOnlyDuring: false }, admin());
  const host = await api('c/' + con.slug + '/identify', { name: 'Gastgeber Test', firstName: 'Gastgeber', lastName: 'Test', pin: '4827' }), game = 'Runde ' + Date.now();
  await api('c/' + con.slug + '/tables', { day: c.firstDay, clock: '12:00', game, room: 'Saal', maxPlayers: 4, durationMin: 60, hostPlays: true }, undefined, host.token);
  const p = await seite(open, con), keys = []; let n = 0;
  await p.route('**/api/c/*/tables/*/join', async r => { keys.push(r.request().postDataJSON().once); if (++n === 1) return voll(r); if (n === 2) { await r.fetch(); return r.abort(); } return r.continue(); }); // beim zweiten Mal gespeichert, Antwort verloren
  const card = p.locator('article.card', { hasText: game }).first(); await card.getByRole('button', { name: 'Mitspielen', exact: true }).first().click(); await p.locator('#jsave, #joinform button[type=submit]').first().click();
  await expect(p.locator('#toasts')).toContainText('Die Seite versucht es gleich von selbst noch einmal'); await expect(p.locator('#cv-voll')).toHaveCount(0);
  await expect(card).toContainText('Hanna', { timeout: 15000 }); await expect.poll(() => n, { timeout: 15000 }).toBe(3); await expect(p.locator('#joinmodal')).toBeHidden(); expect([n, new Set(keys).size, typeof keys[0]]).toEqual([3, 1, 'string']);
  const t = (await api('c/' + con.slug + '/board', undefined, admin())).tables.find(x => x.game === game); expect(t.players.filter(x => x.name.startsWith('Hanna')).length, JSON.stringify(t.players)).toBe(1);
});

test('Tageslimit: Meldung mit Uhrzeit und Bitte an die Orga bleibt stehen, auf Startseite, Anmeldung und Verwaltung', async ({ open }) => {
  const con = await eigene(), LIMIT = 'Für heute ist das Tageslimit unserer Datenbank erreicht. Ab 01:00 Uhr geht es von selbst weiter, alles Gespeicherte bleibt erhalten. Bitte gib der Orga Bescheid.';
  for (const [rolle, pfad] of [['gast', '/'], ['gast', '/c/' + con.slug + '/anmeldung'], ['admin', '/c/' + con.slug + '/verwaltung'], ['gast', '/c/' + con.slug]]) {
    const p = await open(rolle, pfad, { allow: [503], vor: x => x.route('**/api/**', r => (/sprache|i18n|theme/.test(r.request().url()) ? r.continue() : r.fulfill({ status: 503, json: { error: LIMIT, limit: true } }))) });
    await expect(p.locator('body')).toContainText(LIMIT, { timeout: 15000 });
    expect(await p.evaluate(() => /Keine Verbindung|abgelaufen|NaN|undefined/.test(document.body.innerText)), pfad).toBe(false);
  }
});
