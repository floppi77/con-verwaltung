// Rückfragen zum Essen (unter „Mitteilungen“) und zusätzlich abgefragte Mahlzeiten bei der Anmeldung (unter „Verpflegung & Preise“).
import { admin, api, expect, inspect, test } from './umgebung.mjs';
const id = () => 'T' + Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 6);
const clean = async p => expect(await p.evaluate(inspect)).toEqual({ text: [], wide: 0, out: [], zoom: [] });
const day = n => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

/** Eigene Con, Beginn übermorgen; anmeldung: mit Anmeldung samt Verpflegung (dann sehen die Pinnwand nur Angemeldete). */
const eigene = async (anmeldung = true) => {
  const slug = 'pw-' + id().toLowerCase();
  await api('cons', { name: 'Con ' + slug, slug, firstDay: day(2), lastDay: day(3), startTime: '14:00', endTime: '12:00' }, admin()); await api('cons/status', { slug, status: 'active' }, admin());
  if (anmeldung) await api('c/' + slug + '/orga/anmeldung/einstellungen', { enabled: true, privacyText: 'Datenschutz', dayGuests: true, overnight: true, meals: { offered: true, dayGuests: 'optional' }, prices: { dayGuest: 0, dayGuestMeals: 0 } }, admin());
  return slug;
};
const rueckfrage = (slug, kind, title, extra = {}) => api('c/' + slug + '/orga/mealpolls', { kind, title, active: true, slots: [{ day: day(3), meal: 'mittag' }], ...extra }, admin());

test('Formular verlangt eine Art und legt jede Art an', async ({ open }) => {
  test.slow();
  const slug = await eigene(), p = await open('admin', '/c/' + slug + '/verwaltung#infos');
  p.on('dialog', d => d.accept());
  const radio = p.getByRole('radio', { name: 'Mit Rückfrage zum Essen' });
  for (const [art, titel] of [['Wer isst mit?', 'Mittag am Sonntag'], ['Etwas anderes stattdessen', 'Pizza statt Abendessen'], ['Zusätzlich', 'Grillen']]) {
    await p.locator('.seg label', { hasText: 'Mit Rückfrage zum Essen' }).click(); await expect(radio).toBeChecked();
    const neu = p.locator('#mitt-neu');
    await expect(neu.locator('input[type=radio][name=mp-kind]:checked')).toHaveCount(0);
    await neu.getByLabel('Titel').fill(titel); await neu.locator('.room-box').last().getByLabel('Mittagessen').check();
    await neu.getByRole('button', { name: 'Speichern' }).click(); await expect(neu.locator('.f-err')).toHaveText('Bitte wähle eine Art.');
    await neu.locator('.pick', { hasText: art }).click(); await expect(neu.locator('.f-err')).toHaveCount(0);
    await expect(neu.locator('.help[role=status]')).toContainText('So zählt es');
    await expect(neu.getByLabel('Titel')).toHaveValue(titel); await clean(p);
    await neu.getByRole('button', { name: 'Speichern' }).click();
    const item = p.locator('.type', { hasText: titel }); await expect(item).toContainText(art); await expect(item).toContainText('aktiv');
  }
  await expect(p.locator('main .warn')).toHaveCount(0); await clean(p);
});

test('Ausgeschaltete Rückfragen stehen getrennt; kein Schnellknopf für eine einzelne Mahlzeit', async ({ open }) => {
  const slug = await eigene(); await rueckfrage(slug, 'extra', 'Kuchen', { active: false });
  const p = await open('admin', '/c/' + slug + '/verwaltung#infos');
  await expect(p.locator('.card', { hasText: 'Ausgeschaltete Rückfragen' })).toContainText('Kuchen');
  await p.locator('.seg label', { hasText: 'Mit Rückfrage zum Essen' }).click();
  const neu = p.locator('#mitt-neu'); await neu.locator('.pick', { hasText: 'Wer isst mit?' }).click();
  await expect(neu).toContainText('Wer sich mit Essen angemeldet hat, zählt schon.'); await expect(neu).not.toContainText('letzten Tag'); await clean(p);
});

for (const [kind, zeile, nein] of [['mit', 'Deine Antwort zählt für die Küche.', 'Ich esse nicht mit'], ['statt', 'Statt des normalen Essens.', 'Nein, danke'], ['extra', 'Zusätzlich zum normalen Essen.', 'Nein, danke']]) {
  test('Pinnwand-Karte, Art ' + kind, async ({ open }) => {
    const slug = await eigene(false); await rueckfrage(slug, kind, 'Frage ' + kind); // ohne Anmeldung: Die Pinnwand ist für alle offen
    const p = await open('gast', '/c/' + slug), card = p.locator('article.lunch', { hasText: 'Frage ' + kind });
    await expect(card).toContainText(zeile); await expect(card.getByRole('button', { name: new RegExp('^' + nein) })).toBeVisible(); await clean(p);
    await card.getByRole('button', { name: new RegExp('^' + nein) }).click();
    // Ohne Anmeldung zählt ein Nein bei „Wer isst mit?“ erst mit Name und PIN: Das Formular geht auf, die Karte bleibt
    if (kind === 'mit') { await expect(card).toContainText('Sonst rechnet die Küche weiter mit dir.'); await expect(card.getByRole('button', { name: 'Ich esse nicht mit' })).toBeVisible(); await clean(p);
      await p.addStyleTag({ content: '.lunch *{letter-spacing:.5em!important}' }); await clean(p); // breite oder groß gestellte Schrift: nichts ragt über den Rand, kein Knopf wird abgeschnitten
      expect(await card.locator('.row2 button').evaluateAll(l => l.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent))).toEqual([]); }
    else await expect(card).toHaveCount(0);
  });
}

test('Alter Link #essensabfragen führt zu den Mitteilungen; alte Abfrage ohne Art warnt', async ({ open }) => {
  const slug = await eigene(); await api('c/' + slug + '/orga/mealpolls', { title: 'Alte Abfrage', active: true, slots: [{ day: day(3), meal: 'abend' }] }, admin());
  const p = await open('admin', '/c/' + slug + '/verwaltung#essensabfragen');
  await expect(p).toHaveURL(/#infos$/); await expect(p.locator('main .warn')).toContainText('noch nicht festgelegt'); await clean(p);
  await p.getByRole('button', { name: 'Art wählen' }).click(); await expect(p.getByRole('button', { name: 'Speichern' })).toBeVisible(); await expect(p.locator('input[type=radio][value=statt]')).not.toBeChecked(); await clean(p);
  await p.goto('/c/' + slug + '/verwaltung#essensplan'); await p.locator('main .meal-plan-days').waitFor();
  await p.goto('/c/' + slug + '/verwaltung#essensabfragen'); await expect(p).toHaveURL(/#infos$/);
});

test('Zusätzlich Mahlzeiten abfragen: ein Knopf, Mahlzeiten aus dem Essensplan, Verlust von Antworten wird gemeldet', async ({ open }) => {
  const slug = await eigene(), K = 'c/' + slug + '/', A = admin(); await api(K + 'orga/meals', { essen: {}, plan: { [day(2)]: ['abend'], [day(3)]: ['fruehstueck', 'mittag'] } }, A);
  const p = await open('admin', '/c/' + slug + '/verwaltung#essensplan');
  await p.locator('main .meal-plan-days').waitFor(); await expect(p.locator('main')).not.toContainText('Zusätzlich Mahlzeiten abfragen'); await clean(p);
  await p.goto('/c/' + slug + '/verwaltung#essen'); const karte = p.locator('#mahlzeiten');
  await expect(karte).toContainText('zählt in der Küche an jedem Tag bei allen Mahlzeiten'); await expect(karte.getByRole('button')).toHaveText(['Mahlzeiten abfragen']); await clean(p);
  // Offene Eingaben im Formular darüber bleiben beim Speichern der Abfrage stehen
  const hinweis = p.getByLabel(/^Hinweis der Küche/); await hinweis.fill('Ohne Nüsse');
  await karte.getByRole('button', { name: 'Mahlzeiten abfragen' }).click();
  const tag1 = karte.locator('.room-box').first(), tag2 = karte.locator('.room-box').last();
  await expect(tag1.locator('label')).toHaveText(['Abendessen']); await expect(tag2.locator('label')).toHaveText(['Ganzer Tag', 'Frühstück', 'Mittagessen']);
  await tag2.getByLabel('Ganzer Tag').check(); await tag2.getByLabel('Mittagessen').check(); await expect(tag2.getByLabel('Ganzer Tag')).not.toBeChecked(); await tag1.getByLabel('Abendessen').check(); await clean(p);
  await karte.getByRole('button', { name: 'Speichern' }).click();
  await expect(karte).toContainText('Wird bei der Anmeldung abgefragt'); await expect(karte.locator('.occ-row')).toHaveCount(2); await expect(karte.locator('.occ-row').last()).toContainText('0 ja · 0 nein');
  await expect(hinweis).toHaveValue('Ohne Nüsse'); await expect(karte.getByRole('button', { name: 'Weitere Mahlzeiten abfragen' })).toBeVisible(); await clean(p);
  // Eine Antwort liegt vor: Wer die Mahlzeit wieder herausnimmt, wird vorher gefragt
  const slots = (await api(K + 'anmeldung')).mealQuestions[0].slots, mittag = slots.find(x => x.meal === 'mittag').id;
  await api(K + 'anmeldung', { email: slug + '@example.invalid', inviteOk: false, persons: [{ firstName: 'Anna', lastName: 'Muster', stay: 'day', days: [day(3)], meals: true, mealAnswers: { [mittag]: false } }] });
  const q = await open('admin', '/c/' + slug + '/verwaltung#essen'), k2 = q.locator('#mahlzeiten'), fragen = []; q.on('dialog', d => { fragen.push(d.message()); d.dismiss(); });
  await expect(k2.locator('.occ-row').last()).toContainText('dazu 1 ohne Zusage'); await k2.getByRole('button', { name: 'Bearbeiten' }).click();
  await k2.locator('.room-box').last().getByLabel('Mittagessen').uncheck(); await k2.getByRole('button', { name: 'Speichern' }).click();
  expect(fragen).toHaveLength(1); expect(fragen[0]).toContain('Mittagessen: 0 ja · 0 nein, dazu 1 ohne Zusage'); await expect(k2.getByRole('button', { name: 'Speichern' })).toBeVisible(); await clean(q);
});

test('Anmeldeseite: alle abgefragten Mahlzeiten in einem Block, nur an den eigenen Tagen, Pflicht je Zeile', async ({ open }) => {
  const slug = await eigene(), K = 'c/' + slug + '/', A = admin(); await api(K + 'orga/meals', { essen: {}, plan: { [day(2)]: ['abend'], [day(3)]: ['mittag'] } }, A);
  await api(K + 'orga/mealpolls', { signup: true, note: 'Manche reisen früher ab.', slots: [{ day: day(2), meal: 'abend' }, { day: day(3), meal: 'mittag' }] }, A);
  for (const [lang, frage, rest] of [['de', 'Isst du bei diesen Mahlzeiten mit?', 'Bei allen anderen Mahlzeiten rechnet die Küche mit dir'], ['en', 'Are you having these meals?', 'The kitchen counts you in for all other meals']]) {
    const p = await open('neu', '/c/' + slug + '/anmeldung', { lang }); const block = p.locator('.mqs').first(); await block.waitFor({ state: 'attached' });
    await expect(block).toContainText(frage); await expect(block.getByText('Manche reisen früher ab.')).toHaveCount(1); await expect(block.locator('.mq')).not.toHaveCount(0);
    await clean(p); await expect(block.locator('[role=radiogroup]').first()).toHaveAttribute('aria-label', lang === 'de' ? /^(Abendessen|Mittagessen) am / : /^(Dinner|Lunch) on /);
  }
});

test('Preise: Hinweis auf getrennte Preise richtet sich nach Steuer und Rechtsform', async ({ open }) => {
  const slug = await eigene(), K = 'c/' + slug + '/', A = admin();
  const p = await open('admin', '/c/' + slug + '/verwaltung#essen'), box = p.locator('#preis-steuer');
  await expect(box).toContainText('Laut „Land & Recht“ weist du keine Umsatzsteuer aus.'); await clean(p); // Demo: eingetragener Verein, Kleinunternehmer
  await api(K + 'orga/module', { modules: { rechnung: true } }, A); const cfg = (await api(K + 'orga/rechnungen', undefined, A)).cfg; await api(K + 'orga/rechnungen/einstellungen', { ...cfg, taxMode: 'rate', taxRate: '19' }, A);
  await p.reload(); await expect(box).toContainText('verschiedene Steuersätze'); await clean(p);
  await box.getByRole('link', { name: 'Preise nach Leistungen aufteilen' }).click(); await expect(p).toHaveURL(/#rechnung$/); await expect(p.locator('#inv-cfg')).toHaveAttribute('open', ''); await clean(p);
});

test('Mehrere Personen auf einem Handy: „Ich esse nicht mit“ fragt, für wen es gilt', async ({ open }) => {
  const slug = await eigene(false); await rueckfrage(slug, 'mit', 'Mittag am Sonntag');
  const people = {}; for (const [firstName, lastName] of [['Mona', 'Muster'], ['Kim', 'Muster']]) { const r = await api('c/' + slug + '/identify', { firstName, lastName, pin: '4826' }); people[r.person.name.toLowerCase()] = { ...r.person, token: r.token }; }
  const p = await open('gast', '/c/' + slug, { storage: { ['cv.' + slug + '.people']: JSON.stringify(people) } }), card = p.locator('article.lunch', { hasText: 'Mittag am Sonntag' });
  await card.getByRole('button', { name: /^Ich esse nicht mit/ }).click(); await expect(card).toContainText('Wer isst nicht mit?'); await clean(p);
  await card.getByRole('button', { name: 'Ich esse nicht mit' }).click(); await expect(card.locator('.err')).toHaveText('Bitte wähle mindestens eine Person.');
  await card.locator('label', { hasText: 'Kim' }).click(); await card.getByRole('button', { name: 'Ich esse nicht mit' }).click();
  await expect(p.locator('#toast, .toast').first()).toContainText('Die Küche rechnet ohne Kim');
  const mine = async n => (await api('c/' + slug + '/meals/mine', undefined, undefined, people[Object.keys(people).find(k => k.startsWith(n))].token)).entries.length;
  await expect.poll(() => mine('kim')).toBe(1); expect(await mine('mona')).toBe(0);
});

test('Absage einer angemeldeten Person: Küche zieht ab und sagt, wie die Zahl entsteht', async ({ open }) => {
  const slug = await eigene(), K = 'c/' + slug + '/', A = admin();
  await api(K + 'orga/meals', { essen: {}, plan: { [day(2)]: ['abend'], [day(3)]: ['mittag'] } }, A);
  // Anna ist mit Essen angemeldet; ihr Platz auf der Pinnwand gehört zur Anmeldung
  const name = { firstName: 'Anna', lastName: 'Muster' }, r = await api(K + 'anmeldung', { email: slug + '@example.invalid', inviteOk: false, persons: [{ ...name, stay: 'day', days: [day(2), day(3)], meals: true }] });
  const reg = (await api(K + 'orga/anmeldung/liste', undefined, A)).registrations.find(x => x.ref === r.ref);
  if (reg.status !== 'confirmed') await api(K + 'orga/anmeldung/entscheiden', { ids: [reg.id], decision: 'zusage', subject: 'Zusage', body: 'Hallo' }, A);
  await expect.poll(async () => (await api(K + 'orga/people', undefined, A)).people.length).toBeGreaterThan(0); // die Zusage legt den Platz auf der Pinnwand an
  await api(K + 'orga/people/' + (await api(K + 'orga/people', undefined, A)).people[0].id + '/pin', { pin: '4826' }, A); const me = await api(K + 'identify', { ...name, pin: '4826' });
  await rueckfrage(slug, 'mit', 'Mittag am Sonntag'); await rueckfrage(slug, 'statt', 'Pizza', { slots: [{ day: day(2), meal: 'abend' }] });
  const p = await open('gast', '/c/' + slug, { storage: { ['cv.' + slug + '.people']: JSON.stringify({ [me.person.name.toLowerCase()]: { ...me.person, token: me.token } }) } }), karte = t => p.locator('article.lunch', { hasText: t });
  const cell = async (d, m) => (await api(K + 'orga/kueche', undefined, A)).days.find(x => x.date === day(d)).meals.find(c => c.meal === m);
  expect((await cell(3, 'mittag')).total).toBe(1);
  await karte('Mittag am Sonntag').getByRole('button', { name: 'Eintragen' }).click(); await expect(karte('Mittag am Sonntag')).toContainText('Laut Anmeldung isst du mit. Deine Antwort hier geht vor.'); await clean(p);
  await karte('Mittag am Sonntag').getByRole('button', { name: 'Abbrechen' }).click(); await karte('Mittag am Sonntag').getByRole('button', { name: /^Ich esse nicht mit/ }).click(); await expect(karte('Mittag am Sonntag')).toHaveCount(0);
  await karte('Pizza').getByRole('button', { name: 'Eintragen' }).click(); await karte('Pizza').getByRole('button', { name: 'Ich esse mit' }).click(); await expect(karte('Pizza')).toHaveCount(0);
  expect(await cell(3, 'mittag')).toMatchObject({ total: 0, reg: 1, off: 1 }); expect(await cell(2, 'abend')).toMatchObject({ total: 0, reg: 1, moved: 1 });
  await p.evaluate(() => document.getElementById('open-infos').click());
  await expect(p.locator('.mm-row', { hasText: 'Mittag am Sonntag' })).toContainText('Du isst nicht mit'); await expect(p.locator('.mm-row', { hasText: 'Pizza' })).toContainText('Du isst mit'); await clean(p);
  const q = await open('admin', '/c/' + slug + '/verwaltung#kueche'), ko = q.locator('.ko');
  await expect(ko).toContainText('1 laut Anmeldung, 1 abgemeldet'); await expect(ko).toContainText('1 laut Anmeldung, 1 isst etwas anderes'); await expect(ko).toContainText('statt Abendessen'); await clean(q);
});
