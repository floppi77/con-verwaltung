import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { conDate } from '../src/textvars';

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
  expect((await call(C + 'orga/rundmail', { subject: 'x', body: 'Hallo {Datum}', audience: 'confirmed' }, T)).data.error).toMatch(/Unbekannter Platzhalter \{Datum\}.*\{Con-Datum\}/);
  expect((await call(C + 'orga/rundmail/probe', { subject: 'x', body: '{Zahlungsinfo}', audience: 'confirmed', to: 'me@example.org' }, T)).data.error).toMatch(/\{Zahlungsinfo\} ist leer/);
  const n = (await call(C + 'orga/rundmail', undefined, T)).data.mailings.length;
  expect(n).toBe(0); // nichts eingereiht

  // Löschen
  const d = await call(C + 'orga/textbausteine/loeschen', { id: t.id }, T);
  expect(d.data.templates.map((x: any) => x.name)).toEqual(['Standard']);
});
