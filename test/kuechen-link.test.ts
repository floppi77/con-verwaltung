import { expect, it } from 'vitest';
import { C, DB, anmelden, call, con, day, gast } from './hilfen-anmeldung';
// @ts-ignore – reines JavaScript-Modul der Oberfläche
import { combos, groupAllergies, hideNames, persons } from '../public/allergiegruppen.js';

/* Küchen-Link: zeigt das Essen, sonst nichts – ohne Namen, wenn so erstellt, und nur bis zum Ende der Con. */
const kueche = (key: string) => call(C + 'kueche', undefined, { headers: { 'x-kueche': key } });

it('Küchen-Link: mit und ohne Namen, kommt nirgends sonst hinein, sperren, Con-Ende, Archiv, Entwurf', async () => {
  const admin = { token: await con({ meals: { offered: true, nightRule: 'optional', dayRule: 'optional', prices: {} }, askAllergies: true }) };
  const reg = async (first: string, last: string, x: object) => { const r = await anmelden(first.toLowerCase() + '@example.invalid', [{ ...gast(first), lastName: last, meals: true, ...x }] as never); expect([first, r.status, r.data?.error]).toEqual([first, 201, undefined]); };
  await reg('Xaver', 'Zwirbel', { allergies: 'Xaver verträgt keine Nüsse, Milch', diet: 'vegan', nickname: 'Zwirbler' });
  await reg('Yvonne', 'Quastel', { allergies: 'Milch' });
  await reg('Bert', 'Normalo', {});
  await reg('Jörg', 'Mueßler', { allergies: 'Joerg Muessler: Sellerie, joerg@rueckfrage.test, 0151 23456789' });
  await DB().prepare("UPDATE registrations SET status = 'confirmed'").run();
  // Nur Admins erstellen, Auswahl ist Pflicht
  expect((await call(C + 'orga/kueche/links', { names: true })).status).toBe(401);
  expect((await call(C + 'orga/kueche/links', { label: 'x' }, admin)).status).toBe(400);
  const ohne = (await call(C + 'orga/kueche/links', { names: false, label: 'Küche' }, admin)).data, mit = (await call(C + 'orga/kueche/links', { names: true }, admin)).data;
  expect(mit.links.map((l: { names: boolean }) => l.names)).toEqual([false, true]);
  expect((await DB().prepare('SELECT key_hash FROM kitchen_keys').all()).results.some((r: any) => r.key_hash === ohne.key || r.key_hash === mit.key)).toBe(false); // nur der Prüfwert liegt offen
  const a = await kueche(ohne.key), b = await kueche(mit.key);
  expect([a.status, b.status]).toEqual([200, 200]);
  // Ohne Namen: kein Name und keine Kennung irgendwo in der Antwort, die Allergie selbst bleibt
  const txt = JSON.stringify(a.data), ids = (await DB().prepare('SELECT id, person_id FROM registrants').all()).results.flatMap((r: any) => [r.id, r.person_id]).filter(Boolean) as string[];
  for (const w of ['Xaver', 'Zwirbel', 'Yvonne', 'Quastel', 'Bert', 'Normalo', 'example.invalid', ...ids]) expect(txt).not.toContain(w);
  expect(txt).toContain('[Name] verträgt keine Nüsse');
  expect(txt).toContain('Sellerie'); expect(txt).toContain('[Kontakt]'); expect(txt).not.toMatch(/joerg|jörg|mue(?:ss|ß)ler|0151 ?234/i); // andere Schreibweise und Kontaktdaten
  expect(JSON.stringify(b.data)).toContain('Xaver Zwirbel'); expect(JSON.stringify(b.data)).not.toContain('example.invalid');
  for (const i of ids) expect(JSON.stringify(b.data)).not.toContain(i);
  // Verwaltung: für den Ausdruck ohne Namen kommt der Wortlaut auch mit verdeckten Namen
  const vw = (await call(C + 'orga/kueche', undefined, admin)).data.allergies.find((x: { name: string }) => x.name.startsWith('Xaver'));
  expect([vw.text, vw.plain, 'words' in vw]).toEqual(['Xaver verträgt keine Nüsse, Milch', '[Name] verträgt keine Nüsse, Milch', false]);
  // Wer mehrere Allergien hat, bleibt eine Person
  const k = a.data.kitchen, g = groupAllergies(k.allergies);
  expect(k.eaters).toBe(4); expect(persons(k.allergies)).toBe(3);
  expect(g.map((x: { key: string; n: number }) => [x.key, x.n])).toEqual([['milch', 2], ['nuss', 1], ['sellerie', 1]]);
  expect(combos(g).map((c: { n: number; groups: { key: string }[] }) => [c.n, c.groups.map(x => x.key)])).toEqual([[1, ['milch', 'nuss']]]);
  const meal = k.days.flatMap((d: { meals: { total: number; special: number[] }[] }) => d.meals).find((m: { total: number }) => m.total === 4);
  expect(meal.special.length).toBe(3);
  // Der Schlüssel ist keine Anmeldung: als Orga-Schlüssel, Admin-, Personen- oder Konto-Zugang wirkungslos
  expect((await call(C + 'orga/login', { key: mit.key })).status).toBe(403);
  for (const h of ['authorization', 'x-person', 'x-account', 'x-reg', 'x-cv-orga', 'x-kueche', 'x-viewer']) for (const p of ['orga/kueche', 'orga/anmeldung', 'orga/anmeldung/liste', 'orga/people', 'orga/kochen', 'orga/rundmail', 'orga/kueche/links', 'anmeldung/meine', 'me']) {
    const r = await call(C + p, undefined, { headers: { [h]: (h === 'authorization' ? 'Bearer ' : '') + mit.key } });
    expect([p, h, r.status >= 400]).toEqual([p, h, true]);
  }
  expect((await call(C + 'kueche', {}, { headers: { 'x-kueche': mit.key } })).status).toBeGreaterThanOrEqual(400); // nur lesen
  // Falsche Schlüssel, Schlüssel eines anderen Links nach dem Sperren
  expect((await kueche('x'.repeat(40))).status).toBe(403);
  expect((await call(C + 'orga/kueche/links/delete', { id: ohne.links[0].id }, admin)).data.links.length).toBe(1);
  expect((await kueche(ohne.key)).status).toBe(403); expect((await kueche(mit.key)).status).toBe(200);
  expect((await call(C + 'orga/kueche/links/show', { id: mit.links[1].id }, admin)).data.key).toBe(mit.key);
  // Entwurf, Archiv und Con-Ende: keine Daten
  const leer = async (s: number) => { const r = await kueche(mit.key); expect(r.status).toBe(s); expect(Object.keys(r.data)).toEqual(['error']); };
  await DB().prepare("UPDATE cons SET status = 'draft'").run(); await leer(403);
  await DB().prepare("UPDATE cons SET status = 'archived'").run(); await leer(410);
  await DB().prepare("UPDATE cons SET status = 'active', first_day = ?, last_day = ?").bind(day(-5), day(-2)).run(); await leer(410);
  expect((await call(C + 'orga/kueche/links', { names: false }, admin)).status).toBe(409);
});

it('Namen im Freitext verdecken, ohne dass eine Allergie verschwindet', () => {
  expect(hideNames('Anna: Laktose; Annas Bruder Nüsse', ['Anna'])).toBe('[Name]: Laktose; [Name] Bruder Nüsse');
  expect(hideNames('Fisch', ['Peter', 'Fisch'])).toBe('Fisch');
  expect(hideNames('Apfel, Nüsse', ['Eva', 'Apfel'])).toBe('Apfel, Nüsse');
  expect(hideNames('Nüsse oder Apfel', ['Eva', 'Apfel'])).toBe('Nüsse oder Apfel'); expect(hideNames('Nüsse. Kirsche', ['Kirsche'])).toBe('Nüsse. Kirsche');
  expect(hideNames('Anna und Max vertragen keine Nüsse', ['Anna', 'Max'])).toBe('[Name] und [Name] vertragen keine Nüsse');
  const ASK = '[verdeckt: bitte bei der Orga nachfragen]', L = ['Lena', 'Weber'];
  expect(hideNames('Kohl verträgt keine Milch', ['Kohl'])).toBe(ASK + ' verträgt keine Milch'); // „Kohl verträgt sie nicht“ sähe genauso aus
  for (const [text, words, want] of [['Lena Weber, Nüsse', L, '[Name], Nüsse'], ['Weber, Lena, Nüsse', L, '[Name], [Name], Nüsse'], ['Lena Weber / Nüsse', L, '[Name] / Nüsse'], ['Nüsse (Lena Weber)', L, 'Nüsse ([Name])'], ['Lena Weber: Nüsse', L, '[Name]: Nüsse'],
    ['Lena von Weber, Nüsse', ['Lena', 'von', 'Weber'], '[Name] von [Name], Nüsse'], ['Lena, Nüsse', L, ASK + ', Nüsse'], ['Lena Weber', L, ASK], ['Lena Fischer verträgt keine Nüsse', ['Lena', 'Fischer'], '[Name] verträgt keine Nüsse'], ['Mandelbaum: Mandeln', ['Mandelbaum'], '[Name]: Mandeln'],
    ['Lena Fisch, Nüsse', ['Lena', 'Fisch'], ASK + ', Nüsse'], ['kein Apfel', ['Apfel'], 'kein Apfel'], ['Frau Pilz: Nüsse', ['Eva', 'Pilz'], 'Frau ' + ASK + ': Nüsse'], ['Kohl hat Zöliakie', ['Kohl'], ASK + ' hat Zöliakie'], ['Pilze', ['Pilz'], 'Pilze'], ['Rosmarin, Nüsse', ['Rosmarin'], 'Rosmarin, Nüsse'], ['kein Yuzu', ['Yuzu'], 'kein ' + ASK], ['Nüsse von Kiwi', ['von'], 'Nüsse von Kiwi']] as [string, string[], string][]) expect([text, hideNames(text, words)]).toEqual([text, want]);
  // Verdeckte Stellen in den Gruppen: „[Name]“ ist keine Allergie, eine unklare Stelle bleibt sichtbar
  expect(groupAllergies([{ who: '1', text: '[Name], Nüsse' }]).map((g: any) => g.key)).toEqual(['nuss']); expect(groupAllergies([{ who: '1', text: ASK + ', Nüsse' }]).map((g: any) => g.key)).toEqual(['nuss', 'sonst']);
  expect(hideNames('Annanas', ['Anna'])).toBe('Annanas');
  expect(hideNames('Ei a.b axb', ['a.b', '.*'])).toBe('Ei [Name] axb');
});

it('Ohne Namen: auch andere Schreibweisen und Kontaktdaten sind verdeckt, Lebensmittel und Zeiten bleiben', () => {
  const ASK = '[verdeckt: bitte bei der Orga nachfragen]';
  for (const [text, words, want] of [
    ['Mueller verträgt keine Milch', ['Jörg', 'Müller'], '[Name] verträgt keine Milch'], ['Joerg Müller: Nüsse', ['Jörg', 'Mueller'], '[Name]: Nüsse'], ['Weiss hat Zöliakie', ['Weiß'], '[Name] hat Zöliakie'], ['Rene verträgt keine Eier', ['René'], '[Name] verträgt keine Eier'],
    ['Nüsse, bitte lena.weber@example.org fragen', ['Lena', 'Weber'], 'Nüsse, bitte [Kontakt] fragen'], ['Nüsse, lena (at) example.org', ['Lena'], 'Nüsse, [Kontakt]'], ['Senf; Rückfrage: kontakt @ example.invalid', [], 'Senf; Rückfrage: [Kontakt]'], ['Milch, lena.weber@ mail.example.org', [], 'Milch, [Kontakt]'], ['nussfrei @ example.org', [], '[verdeckt: bitte bei der Orga nachfragen]'], ['Nüsse @ Frühstück, Milch @ z.B. Kaffee', [], 'Nüsse @ Frühstück, Milch @ z.B. Kaffee'], ['Milch, Tel. 0151 23456789', ['Lena'], 'Milch, Tel. [Kontakt]'], ['Milch, +49 151 2345678', [], 'Milch, [Kontakt]'], ['Sellerie, siehe https://example.org/lena', [], 'Sellerie, siehe [Kontakt]'], ['Soja @lenaspielt', [], 'Soja [Kontakt]'],
    // Nichts darf still verschwinden
    ['lena@example.org', ['Lena'], ASK], ['nussfrei-lena@example.org', ['Lena'], ASK], ['Fisch', ['Fischer'], 'Fisch'], ['Mandeln', ['Mandel'], 'Mandeln'], ['Milch ab 01.02.2027 wieder erlaubt', [], 'Milch ab 01.02.2027 wieder erlaubt'], ['Medikament um 08:00 und 20:00', [], 'Medikament um 08:00 und 20:00'], ['E 621, E 220', [], 'E 621, E 220'],
  ] as [string, string[], string][]) expect(hideNames(text, words), text).toBe(want);
  expect(hideNames('Nüsse, a@example.org', [], ASK, '[Contact]')).toBe('Nüsse, [Contact]');
  expect(groupAllergies([{ who: '1', text: '[Kontakt], Nüsse' }]).map((g: any) => g.key)).toEqual(['nuss']);
});
