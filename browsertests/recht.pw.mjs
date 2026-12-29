// Zahlungswege, Melden, Rechtliches und Empfängerliste der Einladungen – einmal so, wie Orga und Teilnehmende sie bedienen.
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const id = () => 'T' + Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 6), V = '/c/demo/verwaltung';
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
/** Eigene Con je Test: Die Einstellungen der Demo-Con benutzen die anderen Tests gleichzeitig. */
const eigene = async set => { const slug = 'rw-' + id().toLowerCase(), d = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  await api('cons', { name: 'Con ' + slug, slug, firstDay: d(40), lastDay: d(42), startTime: '14:00', endTime: '12:00' }, admin()); await api('cons/status', { slug, status: 'active' }, admin());
  await api('c/' + slug + '/orga/anmeldung/einstellungen', { enabled: true, privacyText: 'Datenschutz', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 1999 }, admission: 'auto', refPrefix: 'RW', ...set }, admin()); return slug; };

test('Zahlungswege: einschalten, Fehler steht am Feld, Teilnehmende sehen alle Wege mit dem richtigen Betrag', async ({ open }) => {
  const slug = await eigene(), p = await open('admin', '/c/' + slug + '/verwaltung#zahlung'), w = p.locator('.card.pay-ways'), way = k => w.locator('.way[data-rule=' + k + ']');
  await expect(way('payTransfer').getByRole('switch').first()).toBeChecked(); await expect(way('payPaypal').getByRole('switch')).not.toBeChecked();
  await way('payPaypal').getByRole('switch').click(); await w.locator('[data-rule=paypalTo]').fill('Mein Verein'); await expect(w).toContainText('nur Buchstaben und Ziffern');
  await w.locator('[data-rule=paypalTo]').fill('https://paypal.me/MeinVerein'); await expect(w).not.toContainText('nur Buchstaben und Ziffern'); await expect(w.locator('a[href="https://paypal.me/MeinVerein/42.50EUR"]')).toBeVisible();
  await way('payWero').getByRole('switch').click(); await w.locator('[data-rule=weroTo]').fill('0170 1234567');
  await way('payOther').getByRole('switch').click(); await w.locator('[data-rule="other:0:name"]').fill('Bar'); await w.locator('[data-rule="other:0:info"]').fill('Am Einlass'); await clean(p);
  await way('payTransfer').getByRole('switch').first().click(); await expect(p.locator('#pay-iban')).toHaveCount(0);
  await p.locator('#save').click(); await expect.poll(async () => (await api('c/' + slug + '/orga/anmeldung', undefined, admin())).settings.payOther).toBe(true);

  const day = (await api('c/' + slug + '/anmeldung')).con.firstDay, r = await api('c/' + slug + '/anmeldung', { email: 'zahl@example.org', inviteOk: false, persons: ['Kai', 'Kim'].map(firstName => ({ firstName, lastName: 'Zahl', stay: 'day', days: [day] })) });
  const m = await open('gast', '/c/' + slug + '/anmeldung#t=' + r.token), pay = m.locator('.pay-ways');
  await expect(pay.locator('a', { hasText: 'Mit PayPal bezahlen' })).toHaveAttribute('href', 'https://paypal.me/MeinVerein/39.98EUR'); await expect(pay).toContainText('0170 1234567'); await expect(pay).toContainText('Am Einlass'); await expect(pay).toContainText('RW-0001');
  await expect(pay).not.toContainText('Überweisung'); await clean(m);
  const g = await open('gast', '/c/' + slug + '/anmeldung'); await expect(g.locator('.pay-way')).toContainText('PayPal, Wero oder Bar'); await expect(g.locator('main')).not.toContainText('MeinVerein');
});

test('Melden: intimes Bild ohne Zugang zur Pinnwand melden, die Orga sieht die Meldung mit Frist und beantwortet sie', async ({ open }) => {
  const slug = await eigene(), p = await open('gast', '/c/' + slug, { allow: [400, 401] }), txt = 'Bild am Tisch ' + id();
  await p.getByRole('button', { name: 'Beitrag oder Bild melden' }).click(); const d = p.locator('#rep-dlg'); await expect(d).toContainText('entscheidet immer ein Mensch'); await clean(p);
  await d.getByRole('button', { name: 'Etwas melden' }).click(); await d.locator('button[type=submit]').click(); await expect(d.locator('.err')).not.toBeEmpty(); // noch nichts ausgefüllt
  await d.locator('#rep-reason').selectOption('intim'); await expect(d.locator('#rep-intim')).toBeVisible(); await d.locator('#rep-text').fill(txt); await d.locator('.rep-sure input').check(); await clean(p);
  await d.locator('button[type=submit]').click(); await expect(d).toContainText('Deine Meldung ist eingegangen'); await clean(p);
  const o = await open('admin', '/c/' + slug + '/verwaltung#meldungen'), card = o.locator('.rep-card', { hasText: txt }); await expect(card).toContainText('Bitte sofort ansehen'); await clean(o);
  await card.getByRole('button', { name: 'Antworten' }).click(); await card.locator('textarea').fill('Danke, das Bild ist entfernt.'); await card.getByRole('button', { name: 'Antwort senden' }).click();
  await expect(o.locator('.rep-card', { hasText: txt })).toContainText('Danke, das Bild ist entfernt.');
});

test('Regeln & Melden steht auch unten auf der offenen Pinnwand', async ({ open }) => {
  const p = await open('person', '/c/demo'); await p.locator('#open-rules').click(); await expect(p.locator('#rep-dlg')).toContainText('Etwas melden'); await clean(p);
});

test('Rechtliches: Pauschalreise „Ja“ nur mit vollständigen Angaben, Hinweise auf Rechtsberatung sichtbar', async ({ open }) => {
  const slug = await eigene(), p = await open('admin', '/c/' + slug + '/verwaltung#rechtliches'); await expect(p.locator('.law-tag').first()).toBeVisible(); await clean(p);
  const save = body => api('c/' + slug + '/orga/anmeldung/einstellungen', { enabled: true, privacyText: 'D', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 1999 }, ...body }, admin());
  await expect(save({ travel: { status: 'ja' } })).rejects.toThrow(/Pauschalreise: Es fehlt noch/);
});

test('Englisch: Kosten ohne deutsche Reste, Beträge in englischer Schreibweise', async ({ open }) => {
  const slug = await eigene(), day = (await api('c/' + slug + '/anmeldung')).con.firstDay, r = await api('c/' + slug + '/anmeldung', { email: 'kosten@example.org', inviteOk: false, persons: ['Kai', 'Kim'].map(firstName => ({ firstName, lastName: 'Zahl', stay: 'day', days: [day] })) });
  const p = await open('gast', '/c/' + slug + '/anmeldung#t=' + r.token, { lang: 'en' }), cost = p.locator('.cost'); await expect(cost).toContainText('Kai: Participation × 1'); await expect(cost.locator('.sum')).toHaveText(/Total\s*€39\.98/); await expect(cost).not.toContainText(/Tagesgast|,98/);
});

test('Anmeldung: fehlende Aufsichtsperson fällt schon beim „Weiter“ auf, nicht erst nach dem Absenden', async ({ open }) => {
  const slug = await eigene(), p = await open('gast', '/c/' + slug + '/anmeldung'); await p.locator('[data-k=email]').fill('kind@example.org'); await p.locator('[data-k=first]').fill('Kim'); await p.locator('[data-k=last]').fill('Kind');
  const minor = p.getByRole('switch', { name: 'Unter 18' }), next = () => p.locator('main button:visible', { hasText: 'Weiter' }).last().click();
  for (let i = 0; i < 2 && !await minor.isVisible(); i++) await next();
  await minor.click(); for (const d of await p.locator('.days input:visible').all()) await d.check(); await next();
  await expect(p.locator('#form-err')).toContainText('Aufsichtsperson'); await expect(p.locator('[data-k=guardian]')).toBeVisible(); await clean(p);
});

test('Einladung prüfen: Empfänger sehen, suchen und einzelne ausnehmen', async ({ open }) => {
  const p = await open('admin', V + '#einladungen'); await p.locator('main button', { hasText: /prüfen/i }).first().click();
  const list = p.locator('.inv-guests'); await expect(list.locator('.inv-guest').first()).toBeVisible(); await clean(p);
  const sum = p.locator('.card', { has: list }).locator('b[role=status]'), [, n] = (await sum.textContent()).match(/von (\d+)/).map(Number);
  expect(n).toBeGreaterThan(1); await expect(sum).toHaveText(`${n} von ${n} ausgewählt`);
  await list.locator('input').first().uncheck(); await expect(sum).toHaveText(`${n - 1} von ${n} ausgewählt`); await expect(list.locator('.inv-guest.off')).toHaveCount(1); await clean(p);
});

test('USA auf Englisch: „sales tax“ statt „VAT“ in der Auswertung; anderswo bleibt „VAT“', async ({ open }) => {
  const p = await open('admin', V + '#ausgaben', { lang: 'en' }); await p.waitForTimeout(600);
  const word = land => p.evaluate(async l => { const old = window.CV_LAND; window.CV_LAND = l; const x = (await import('/guv.js')).categories().vat; window.CV_LAND = old; return x; }, land);
  expect(await word('US')).toMatch(/sales tax/i); expect(await word('GB')).toMatch(/VAT/);
});

test('Land & Recht: Überweisung und weitere Zahlungswege je Land; „Entwurf, nicht rechtlich geprüft“ steht auch bei Deutschland', async ({ open }) => {
  const p = await open('admin', '/#/einstellungen/land'), sel = p.locator('#land'), facts = p.locator('.land-facts'), seen = { DE: ['IBAN und BIC', 'PayPal, Wero'], AT: ['IBAN und BIC', 'PayPal, Wero'], CH: ['IBAN und BIC', 'TWINT'], GB: ['Sort Code', 'PayPal'], US: ['Routing-Nummer', 'Venmo'], XX: ['alle Kontoarten', 'in Euro auch Wero'] };
  for (const [land, words] of Object.entries(seen)) {
    await sel.selectOption(land); for (const w of [...words, 'in jeder Con unter Zahlung']) await expect(facts).toContainText(w);
    await expect(p.locator('.note', { hasText: 'nicht rechtlich geprüft' })).toBeVisible();
  }
});

// je Land ein eigener Test: mit iPhone-Technik auf GitHub reicht die Zeit nicht für alle vier nacheinander
for (const [land, exempt] of [['DE', ['occasional', 'nonprofit', 'closed']], ['AT', ['occasional', 'nonprofit', 'closed']], ['GB', ['occasional', 'nonprofit', 'closed']], ['CH', ['occasional']]]) test(`Pauschalreise (${land}): Jugendherberge spricht dagegen, Kreuzfahrt dafür, jede Antwort zeigt echte Fragen`, async ({ open }) => {
  const slug = await eigene();
  const p = await open('admin', '/logo.svg');
  await p.route('**/api/sprache.js*', async r => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace(/CV_LAND="[A-Z]{2}"/, 'CV_LAND="' + land + '"') }); });
  await p.goto('/c/' + slug + '/verwaltung#rechtliches'); await p.locator('[data-fold=travel] > summary').click();
  const card = p.locator('.card', { has: p.locator('h3', { hasText: 'Pauschalreise' }) }), opt = key => card.locator('.seg', { has: p.locator('input[name=travel-' + key + ']') });
  const say = (key, yes) => opt(key).locator('label', { hasText: yes ? 'Ja' : 'Nein' }).click();
  const ok = async t => { await expect(card.locator('.note').first()).toContainText(t); await expect(card).not.toContainText('[object'); await expect(card).not.toContainText('undefined'); };
  // Jugendherberge: eigene Anreise, kein festes Programm
  await say('stay', true); await ok('übrigen Fragen'); await say('transport', false); await ok('übrigen Fragen'); await say('extras', false); await ok('einzige Reiseleistung'); await expect(opt('occasional')).toHaveCount(0);
  // Extras als Nebensache, dann als Hauptsache
  await say('extras', true); await ok('übrigen Fragen'); await say('major', false); await ok('nur Nebensache'); await say('major', true); await ok('übrigen Fragen');
  // Schiff: Die Frage nach Extras entfällt
  await say('transport', true); await expect(opt('extras')).toHaveCount(0); await ok('übrigen Fragen');
  for (const k of exempt) { await ok('übrigen Fragen'); await say(k, true); }
  await ok('Spricht gegen die Pflichten'); await say(exempt.at(-1), false); await ok('zwei verschiedene Reiseleistungen');
  // Tagesfahrt ohne Übernachtung
  await say('stay', false); await say('extras', true); await say('major', true); await say('short', true); await ok('Kurze Tagesreisen');
  await clean(p); await p.close();
});
