import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { conDate, fillText, VARS } from '../src/textvars';
import englishNames from '../src/i18n/placeholders.json';
// @ts-ignore – erzeugte JS-Datei (tools/datenschutz-vorlage.mjs) ohne Typen
import { DATENSCHUTZ_VORLAGE } from '../public/datenschutz-vorlage.js';

it('Alle Platzhalter funktionieren auf Deutsch und Englisch, auch gemischt', () => {
  const values = Object.fromEntries(VARS.map(v => [v.key, v.key]));
  for (const [de, en] of Object.entries(englishNames)) {
    expect(fillText(`{${de}} {${en}}`, values)).toBe(`${de} ${de}`);
  }
  expect(fillText('Event ({Con-Date}) in {Con-Location}:', { 'Con-Datum': '2027' })).toBe('Event (2027):');
});

const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.170' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Con-Datum: kurz und lesbar', () => {
  const c = (a: string, b: string) => conDate({ first_day: a, last_day: b } as any);
  expect(c('2027-11-25', '2027-11-28')).toBe('25.–28. November 2027');
  expect(c('2027-10-30', '2027-11-02')).toBe('30. Oktober – 2. November 2027');
  expect(c('2027-12-30', '2028-01-02')).toBe('30. Dezember 2027 – 2. Januar 2028');
  expect(c('2027-11-25', '2027-11-25')).toBe('25. November 2027');
});

it('Textbausteine speichern und Platzhalter vor dem Versand prüfen (unbekannt, leer, je Empfänger)', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Text', slug: 'text', firstDay: day(30), lastDay: day(31), startTime: '14:00', endTime: '13:00' } })).data.token;
  const C = 'c/text/', T = { token: admin };
  await call('cons/status', { slug: 'text', status: 'active' }, T);
  await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'TX', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 1500 } }, T);
  await call(C + 'anmeldung', { inviteOk: false, email: 'a@example.org', persons: [{ firstName: 'Anna', lastName: 'Albers', stay: 'day', days: [day(30)] }] });
  await call('admin/mail', { url: 'https://script.google.com/macros/s/ABC_def-123/exec', secret: 'geheim-geheim-geheim' }, T);

  // Übersicht: Platzhalter je Art, leere Con-Werte markiert
  const ov = (await call(C + 'orga/textbausteine', undefined, T)).data;
  expect(ov.templates).toEqual([]);
  const ab = ov.vars.rundmail.find((v: any) => v.key === 'Anmeldeschluss');
  expect(ab.empty).toMatch(/kein Anmeldeschluss/);
  expect(ov.vars.einladung.map((v: any) => v.key)).not.toContain('Betrag');
  for (const kind of ['rundmail', 'zusage', 'seite']) {
    expect(ov.vars[kind]).toContainEqual(expect.objectContaining({ key: 'Verwendungszweck', person: true, value: 'TX-0042' }));
  }
  expect(ov.vars.einladung.map((v: any) => v.key)).not.toContain('Verwendungszweck');
  expect(ov.vars.seite).toContainEqual(expect.objectContaining({ key: 'Verwendungszweck', english: 'Payment-Reference', paymentOnly: true }));
  const preview = (body: object) => call(C + 'orga/anmeldung/texte-vorschau', body, T);
  expect((await preview({ paymentText: '{Verwendungszweck} / {Payment-Reference}' })).data).toMatchObject({ paymentText: 'TX-0042 / TX-0042', empty: [], exampleRef: true });
  expect((await preview({ infoText: '{Payment-Reference}' })).status).toBe(400);
  expect((await preview({ privacyText: '{Verwendungszweck}' })).status).toBe(400);
  expect((await preview({ paymentText: '{First-Name}' })).status).toBe(400);

  // speichern, gleicher Name überschreibt, unbekannte Platzhalter werden abgelehnt
  expect((await call(C + 'orga/textbausteine', { kind: 'rundmail', name: 'Zahlung', subject: 'Erinnerung', body: 'Hallo {Vornam}' }, T)).data.error).toMatch(/Unbekannter Platzhalter \{Vornam\}/);
  const s1 = await call(C + 'orga/textbausteine', { kind: 'rundmail', name: 'Zahlung', subject: 'Erinnerung {Nummer}', body: 'Hallo {Vorname}, bitte {Betrag} überweisen.' }, T);
  expect(s1.data).toMatchObject({ ok: true, replaced: false });
  const s2 = await call(C + 'orga/textbausteine', { kind: 'rundmail', name: 'zahlung', subject: 'Erinnerung {Nummer}', body: 'Hallo {Vorname}, bitte {Betrag} bis {Anmeldeschluss}.' }, T);
  expect(s2.data.replaced).toBe(true);
  expect(s2.data.templates).toHaveLength(1);
  await call(C + 'orga/textbausteine', { kind: 'einladung', name: 'Standard', subject: 'Einladung: {Con}', body: 'Hallo {Vorname}, {Con} am {Con-Datum}!' }, T);

  // Versand: leerer Wert (kein Anmeldeschluss) → nichts verschickt, Hinweis wo
  const t = s2.data.templates[0];
  const bad = await call(C + 'orga/rundmail', { subject: t.subject, body: t.body, audience: 'confirmed' }, T);
  expect(bad.status).toBe(400);
  expect(bad.data.error).toMatch(/\{Anmeldeschluss\} ist leer: Es ist kein Anmeldeschluss eingetragen/);
  expect((await call(C + 'orga/rundmail', { subject: 'x', body: 'Hallo {Datum}', audience: 'confirmed' }, T)).data.error).toMatch(/Unbekannter Platzhalter \{Datum\}\. Meinst du \{Con-Datum\}\?/);
  expect((await call(C + 'orga/rundmail/probe', { subject: 'x', body: '{Zahlungsinfo}', audience: 'confirmed', to: 'me@example.org' }, T)).data.error).toMatch(/\{Zahlungsinfo\} ist leer/);
  const n = (await call(C + 'orga/rundmail', undefined, T)).data.mailings.length;
  expect(n).toBe(0); // nichts eingereiht

  // Löschen
  const d = await call(C + 'orga/textbausteine/loeschen', { id: t.id }, T);
  expect(d.data.templates.map((x: any) => x.name)).toEqual(['Standard']);
});

it('Platzhalter in Infotext, Datenschutz und Zahlungsinfo: auf der Anmeldeseite, in „Meine Anmeldung“ und nach „Neue Con aus Vorlage“ mit den neuen Angaben', async () => {
  const admin = (await call('admin/login', { password: 'geheim-genug-123' })).data.token;
  const T = { token: admin }, C = 'c/platz-27/';
  await call('cons', { name: 'Platz 27', slug: 'platz-27', subtitle: 'Burg Spielstein', place: 'Musterstadt', firstDay: '2027-11-25', lastDay: '2027-11-28', startTime: '14:00', endTime: '13:00', status: 'active' }, T);
  const base = { enabled: true, refPrefix: 'PL', dayGuests: true, overnight: true, roomChoice: true, priceByType: true, closesAt: '2027-11-01 23:59', freeCancelUntil: '2027-10-15 23:59', cancelNote: '',
    meals: { offered: true, overnight: 'optional', dayGuests: 'required', veg: true }, prices: { dayGuest: 1500, dayGuestMeals: 0, night: 0, nightMeals: 0 } };
  await call(C + 'orga/anmeldung/zimmerarten', { name: 'Doppelzimmer', short: 'DZ', beds: 2, count: 2, priceNight: 3000, priceNightMeals: 4500 }, T);
  // unbekannte und Personen-Platzhalter werden beim Speichern abgelehnt
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, infoText: 'Hallo {Vorname}' }, T)).data.error).toMatch(/Infotext: unbekannter Platzhalter \{Vorname\}/);
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, privacyText: '{Kon}' }, T)).data.error).toMatch(/Datenschutz: unbekannter Platzhalter/);
  // die Datenschutz-Vorlage (Knopf „Datenschutz-Vorlage einfügen“) lässt sich speichern; offene [Stellen] werden angemahnt
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, privacyText: DATENSCHUTZ_VORLAGE }, T)).status).toBe(200);
  expect((await call(C + 'orga/anmeldung', undefined, T)).data.warnings.join(' ')).toMatch(/eckigen Klammern/);
  expect((await call(C + 'anmeldung')).data.privacyText).toContain('die Platz 27 (25.–28. November 2027) in Musterstadt:');
  await call(C + 'orga/anmeldung/einstellungen', { ...base, privacyText: DATENSCHUTZ_VORLAGE.replace(/\[[^\]\n]+\]/g, 'x') }, T);
  expect((await call(C + 'orga/anmeldung', undefined, T)).data.warnings.join(' ')).not.toMatch(/eckigen Klammern/);
  const texts = {
    infoText: '{Con} vom {Startdatum} bis {Enddatum} ({Untertitel}, {Jahr})\nBeginn: {Beginn}\nEnde: {Ende}\n{Preise}\nAnmelden bis {Anmeldeschluss}: {Anmeldelink}',
    privacyText: 'Datenschutzhinweise zur {Con} ({Con-Datum}). {Storno-Frist}',
    paymentText: 'Bitte bis zum {Anmeldeschluss} überweisen – Stichwort {Con}.',
  };
  expect((await call(C + 'orga/anmeldung/einstellungen', { ...base, ...texts }, T)).status).toBe(200);
  // Verwaltung bekommt die Texte zum Bearbeiten unverändert
  expect((await call(C + 'orga/anmeldung', undefined, T)).data.settings.infoText).toBe(texts.infoText);
  // Platzhalter-Knöpfe bekommen den Wert mit, der eingesetzt würde (persönliche mit der Beispielperson)
  const tv = (await call(C + 'orga/textbausteine', undefined, T)).data.vars;
  expect(tv.seite.find((v: any) => v.key === 'Con').value).toBe('Platz 27');
  expect(tv.seite.find((v: any) => v.key === 'Startdatum').value).toBe('25. November 2027');
  expect(tv.rundmail.find((v: any) => v.key === 'Vorname')).toMatchObject({ value: 'Anna', person: true });
  expect(tv.rundmail.find((v: any) => v.key === 'Nummer').value).toBe('PL-0042');
  const form = (await call(C + 'anmeldung')).data;
  expect(form.infoText.replace(/\u00a0/g, ' ')).toBe('Platz 27 vom 25. November 2027 bis 28. November 2027 (Burg Spielstein, 2027)\nBeginn: Donnerstag, 25. November 2027, 14:00 Uhr\nEnde: Sonntag, 28. November 2027, 13:00 Uhr\n' +
    'Übernachtung pro Nacht:\n– Doppelzimmer: 30,00 € (mit Verpflegung 45,00 €)\nTagesgäste pro Tag: 15,00 € inkl. Verpflegung\nAnmelden bis 1. November 2027, 23:59 Uhr: https://example.com/c/platz-27/anmeldung');
  expect(form.privacyText).toBe('Datenschutzhinweise zur Platz 27 (25.–28. November 2027). Stornierung bis 15. Oktober 2027, 23:59 Uhr kostenfrei.');
  // Vorschau mit Hinweis auf leere Platzhalter
  const pv = (await call(C + 'orga/anmeldung/texte-vorschau', { infoText: 'Ab {Anmeldestart}, für alle ab {Für-alle-ab}', privacyText: '', paymentText: '{Con}' }, T)).data;
  expect(pv.paymentText).toBe('Platz 27');
  expect(pv.empty).toHaveLength(2);
  expect(pv.empty[0]).toMatch(/\{Anmeldestart\} ist leer/);
  expect((await call(C + 'orga/textbausteine', undefined, T)).data.vars.seite.map((v: any) => v.key)).not.toContain('Vorname');
  // Zahlungsinfo in „Meine Anmeldung“
  const r = await call(C + 'anmeldung', { inviteOk: false, email: 'p@example.org', persons: [{ firstName: 'Pia', lastName: 'P', stay: 'day', days: ['2027-11-26'] }] });
  expect(r.status).toBe(201);
  const me = await (exports as any).default.fetch('https://example.com/api/' + C + 'anmeldung/meine', { headers: { 'x-reg': r.data.token, 'cf-connecting-ip': '203.0.113.171' } });
  expect(((await me.json()) as any).paymentText).toBe('Bitte bis zum 1. November 2027, 23:59 Uhr überweisen – Stichwort Platz 27.');
  // nächstes Jahr: Vorlage übernehmen, Texte passen sich an
  await call('cons', { name: 'Platz 28', slug: 'platz-28', firstDay: '2028-11-23', lastDay: '2028-11-26', startTime: '15:00', endTime: '12:00', copyFrom: 'platz-27', status: 'active' }, T);
  await call('c/platz-28/orga/anmeldung/einstellungen', { ...(await call('c/platz-28/orga/anmeldung', undefined, T)).data.settings, enabled: true, closesAt: '2028-11-01 18:00' }, T);
  const f28 = (await call('c/platz-28/anmeldung')).data;
  expect(f28.infoText).toMatch(/^Platz 28 vom 23\. November 2028 bis 26\. November 2028 \(Burg Spielstein, 2028\)\nBeginn: Donnerstag, 23\. November 2028, 15:00 Uhr/);
  expect(f28.infoText).toContain('Anmelden bis 1. November 2028, 18:00 Uhr: https://example.com/c/platz-28/anmeldung');
});
