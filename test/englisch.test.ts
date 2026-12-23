import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { isDeleteWord } from '../src/rules';
import { keep, mailT, t, tf } from '../src/i18n/i18n';
import { DEMO_BLOCKED_MSG, DEMO_NO_MAIL_MSG } from '../src/demo/demo-basis';
import { ARCHIVED_MSG, CLOSED_PIN_MSG, CLOSED_VIEW_MSG, DECIDE_ADMIN_MSG, STALE_LIST } from '../src/con';
import { NEED_FULL } from '../src/names';
import { line, maxPlayers, strongPin } from '../src/rules';

/* Englisch: Voreinstellung der Instanz, persönliche Wahl (Cookie), Fehlermeldungen und Mails. */
const call = async (path: string, body?: unknown, o: { token?: string; reg?: string; lang?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.241' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  if (o.reg) headers['x-reg'] = o.reg;
  if (o.lang) headers.cookie = 'cv_lang=' + o.lang;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let data: any = text; try { data = JSON.parse(text); } catch { /* sprache.js */ }
  return { status: r.status, data };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
/** Deutsche Reste in einer englischen Mail (Namen und Texte der Orga sind englisch bzw. neutral gewählt). */
const GERMAN = /[äöüÄÖÜß]|\b(und|der|die|das|bitte|Bitte|nicht|mit|für|oder|ist|dein|deine|Hallo|Anmeldung|Uhr|du|dich|wir|noch|bis|Zahlung|Betrag|Verwendungszweck|Pinnwand|Zugang|Benutzername|Passwort)\b/;
const residue = (m: { subject: string; body: string }) => (m.subject + '\n' + m.body).split('\n').filter(l => GERMAN.test(l));

it('Wörterbuch: Muster, Inhalte von Menschen ({~}), Mails mit keep, LÖSCHEN/DELETE', () => {
  expect(t('Mail an Mara Möller', 'en')).toBe('Email to Mara Möller');
  expect(t('Es fehlt ein Datenschutztext für die Anmeldeseite.', 'en')).toBe('A privacy text for the registration page is missing.');
  expect(t('Gibt es nicht im Wörterbuch.', 'de')).toBe('Gibt es nicht im Wörterbuch.');
  expect(tf('„{*}“ bringt {*} mit.', 'en', 'Azul', 'Ben')).toBe('Ben is bringing “Azul”.');
  expect(tf('„{*}“ bringt {*} mit.', 'de', 'Azul', 'Ben')).toBe('„Azul“ bringt Ben mit.');
  // Namen in „…“ dürfen deutsche Wörter enthalten, ohne dass der ganze Satz deutsch bleibt
  expect(t('„Spiele und Spaß“ ist schon vergeben – bitte einen anderen wählen.', 'en')).toBe('“Spiele und Spaß” is already taken – please choose another one.');
  expect(t('Demo-Daten sind angelegt.\n\nDemo-Con: https://x.dev/c/demo\nOrga-Link: /c/demo?admin=demo-orga-zum-ausprobieren', 'en')).toMatch(/^Demo data has been created\./);
  // Teile für zusammengesetzte Zeilen bleiben klein (groß nur als ganzer Textknoten auf der Seite, public/i18n.js)
  expect('3 ' + t('Nächte', 'en')).toBe('3 nights');
  expect(t('3 Nächte', 'en')).toBe('3 nights');
  expect(t('Std.', 'en')).toBe('h');
  expect(t('Tisch am 12.12.2026 um 18:14 Uhr von Clara Fu. eröffnet.', 'en')).toMatch(/ opened by Clara Fu\.$/);
  // Text der Orga bleibt, feste Sätze werden englisch, Beträge englisch geschrieben
  const body = 'Hallo ' + keep('Anna') + ',\n\n' + keep('Bitte bis Freitag zahlen.') + '\n\nBetrag: 1.234,50 €';
  expect(mailT(body, 'en')).toBe('Hello Anna,\n\nBitte bis Freitag zahlen.\n\nAmount: €1,234.50');
  expect(mailT(body, 'de')).toBe('Hallo Anna,\n\nBitte bis Freitag zahlen.\n\nBetrag: 1.234,50 €');
  for (const w of ['LÖSCHEN', 'löschen', 'DELETE', ' delete ']) expect(isDeleteWord(w)).toBe(true);
  for (const w of ['', 'LOESCHEN', 'DEL', null]) expect(isDeleteWord(w)).toBe(false);
});

it('Meldungen aus Konstanten, Sperren und Feldnamen sind auf Englisch da', () => {
  for (const m of [DEMO_BLOCKED_MSG, DEMO_NO_MAIL_MSG, ARCHIVED_MSG, CLOSED_PIN_MSG, CLOSED_VIEW_MSG, DECIDE_ADMIN_MSG, STALE_LIST, NEED_FULL,
    'Zu viele Anfragen. Bitte später noch einmal versuchen.', 'Heute wurden schon viele Meldungen geschickt – bitte morgen weiter.',
    'Nicht verschickt:\n{Betrag} fehlt bei 1 Empfänger (z. B. Alex Test) – ergänzen oder {Betrag} aus dem Text nehmen.\n{Preise} ist leer: kein Wert eingetragen.']) {
    const en = t(m, 'en'); expect(en, m).not.toBe(m); expect(en.replace(/„[^“]*“|\{[^}]*\}/g, ''), m).not.toMatch(GERMAN);
  }
  const msg = (f: () => unknown) => { try { f(); } catch (e) { return (e as Error).message; } return ''; };
  // Zu lange Eingaben: auf Deutsch ein richtiger Satz („Bitte den Namen des Spiels kürzen …“), mit jedem Feldnamen auch auf Englisch
  expect(msg(() => line('x'.repeat(101), 100, 'den Namen des Spiels'))).toBe('Bitte den Namen des Spiels kürzen (höchstens 100 Zeichen).');
  for (const label of ['den Namen des Spiels', 'den Vornamen', 'den Nachnamen (Person 2)', 'eine Notiz', 'die Mit-Leitung', 'einen Raum', 'den Titel (Eintrag 3)', 'die Zutat in Zeile 4', 'den BIC'])
    for (const m of [msg(() => line('', 10, label)), msg(() => line('x'.repeat(11), 10, label))]) { const en = t(m, 'en'); expect(en, m).toMatch(/^Please (enter|shorten) /); expect(en, m).not.toMatch(GERMAN); }
  expect(t(msg(() => maxPlayers(99, 'Azul')), 'en')).toBe('Please choose a number of players between 1 and 30. For more places choose “Quiz”.');
  expect(t(msg(() => strongPin('1234')), 'en')).toMatch(/^This PIN is too easy to guess/);
});

it('Sprache für alle (Admin) und eigene Wahl (Cookie): Skript, Fehlermeldungen, Mails auf Englisch', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Meeple Meet', slug: 'meet', firstDay: day(30), lastDay: day(32), startTime: '14:00', endTime: '13:00' } })).data.token;
  const T = { token: admin }, C = 'c/meet/';

  // Voreinstellung: Deutsch; eigene Wahl per Cookie
  expect((await call('sprache.js')).data).toMatch(/CV_LANG="de"/);
  expect((await call('sprache.js', undefined, { lang: 'en' })).data).toMatch(/CV_LANG="en"[\s\S]*i18n-en\.js/);
  expect((await call('admin/login', { username: 'admin', password: 'falsch-falsch' }, { lang: 'en' })).data.error).not.toMatch(GERMAN);
  // Nur Admins stellen die Sprache für alle um
  expect((await call('admin/sprache', { lang: 'en' })).status).toBe(401);
  expect((await call('admin/sprache', { lang: 'fr' }, T)).status).toBe(400);
  expect((await call('admin/sprache', { lang: 'en' }, T)).data).toEqual({ lang: 'en' });
  expect((await call('sprache.js')).data).toMatch(/CV_LANG="en"/);
  expect((await call('sprache.js', undefined, { lang: 'de' })).data).toMatch(/CV_LANG="de"/); // eigene Wahl geht vor

  await call('cons/status', { slug: 'meet', status: 'active' }, T);
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'MM', dayGuests: true, overnight: false, admission: 'orga',
    paymentText: 'Please pay to IBAN DE00 1234.', prices: { dayGuest: 1500 }, freeCancelUntil: day(10) + ' 23:59', cancelNote: 'After that, refunds are not guaranteed.' }, T);

  const mails: { to: string; subject: string; body: string }[] = [], orig = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : (input as Request).url;
    if (url.startsWith('https://script.google.com/')) { mails.push(JSON.parse(String(init?.body))); return new Response('{"ok":true}'); }
    return orig(input as any, init);
  }) as typeof fetch;
  const wait = async (f: () => boolean) => { for (let i = 0; i < 60 && !f(); i++) await new Promise(r => setTimeout(r, 25)); };
  try {
    const a = await call(C + 'anmeldung', { inviteOk: false, email: 'anna@example.org', persons: [{ firstName: 'Anna', lastName: 'Smith', stay: 'day', days: [day(31)] }] }, { lang: 'en' });
    expect(a.status).toBe(201);
    await wait(() => mails.length > 0);
    expect(mails.find(m => m.to === 'anna@example.org')!.subject).toBe('Registration received – Meeple Meet');

    const list = (await call(C + 'orga/anmeldung/liste', undefined, T)).data;
    const id = list.registrations.find((r: any) => r.email === 'anna@example.org').id;
    await call(C + 'orga/anmeldung/entscheiden', { decision: 'zusage', ids: [id], subject: 'You are in: {Con}', body: 'Hi {Vorname},\n\nsee you at {Con} ({Con-Datum}).\n\n{Zahlung}' }, T);
    const yes = mails.find(m => m.subject === 'You are in: Meeple Meet')!;
    expect(yes.body).toMatch(/Please transfer €15\.00\.\nPayment reference: MM-0001\n\nPlease pay to IBAN DE00 1234\./);
    expect(yes.body).toMatch(/\d+(–\d+)? [A-Z][a-z]+ \d{4}/); // {Con-Datum} englisch

    await call(C + 'orga/anmeldung/reg/' + id, { paid: true }, T);
    await wait(() => mails.some(m => /board/i.test(m.subject)));
    await call(C + 'anmeldung/link', { email: 'anna@example.org' }, { lang: 'en' });
    await wait(() => mails.some(m => /^Your registration/.test(m.subject)));
    const tok = mails.find(m => /^Your registration/.test(m.subject))!.body.match(/#t=([\w-]+)/)![1]; // neuer Link, der alte gilt nicht mehr
    expect((await call(C + 'anmeldung/meine/storno', {}, { reg: tok, lang: 'en' })).status).toBe(200);
    await wait(() => mails.some(m => /cancelled/i.test(m.subject)));

    if (process.env.MAILS) console.log(mails.map(m => '### ' + m.subject + '\n' + m.body).join('\n\n'));
    expect(mails.length).toBeGreaterThanOrEqual(5);
    const bad = mails.flatMap(m => residue(m).map(l => m.subject + ' › ' + l));
    expect(bad).toEqual([]);
  } finally { globalThis.fetch = orig; }
});
