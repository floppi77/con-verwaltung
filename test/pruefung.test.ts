import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { t } from '../src/i18n/i18n';

/* Vorabprüfung: Regeln feuern, kritisch/Empfehlung stimmen, jeder Text hat Englisch. */
const call = async (path: string, body?: unknown, o: { token?: string } = {}) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.243' };
  if (o.token) headers.authorization = 'Bearer ' + o.token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = () => (env as any).DB;

it('Vorabprüfung: kritische Punkte und Empfehlungen, nur für die Orga, alles übersetzt', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'Testverein', password: 'geheim-genug-123',
    con: { name: 'Prüfcon', slug: 'pruef', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '13:00' } })).data.token;
  const T = { token: admin }, C = 'c/pruef/';
  expect((await call(C + 'orga/pruefung')).status).toBe(401);
  const con = await DB().prepare("SELECT id FROM cons WHERE slug = 'pruef'").first();

  // Alles, was schiefgehen kann: Pinnwand zu, Anmeldung aus, Essensplan mit fremdem Tag und ohne Mahlzeiten, Zimmerart ohne Zimmer
  await DB().prepare('UPDATE cons SET settings = ? WHERE id = ?').bind(JSON.stringify({ boardClosed: true, selfCater: true,
    essen: { [day(5)]: { abend: '18:00' } }, mealPlan: { [day(20)]: [], [day(21)]: [], [day(22)]: [] } }), con.id).run();
  await DB().prepare("INSERT INTO lodging_types (id, con_id, name, short, beds, price_night, sort) VALUES ('lt1', ?, 'Doppelzimmer', 'DZ', 2, 3000, 0)").bind(con.id).run();
  const rs = { enabled: false, dayGuests: true, overnight: true, roomChoice: true, prices: { dayGuest: 1500, dayGuestMeals: 0, night: 0, nightMeals: 0 },
    closesAt: day(21) + ' 12:00', editUntil: day(22) + ' 10:00', paymentText: '', infoText: 'Anmeldung bis {Anmeldestart}.',
    privacyText: 'Fragen an [Kontaktadresse].' };
  await DB().prepare('INSERT OR REPLACE INTO reg_settings (con_id, data, updated_ms) VALUES (?, ?, ?)').bind(con.id, JSON.stringify(rs), Date.now()).run();

  const r = await call(C + 'orga/pruefung', undefined, T);
  expect(r.status).toBe(200);
  const checks = r.data.checks as { level: string; text: string; link: string; label: string }[];
  const has = (level: string, re: RegExp) => expect(checks.some(c => c.level === level && re.test(c.text)), level + ' ' + re).toBe(true);
  has('empfehlung', /E-Mail-Versand ist nicht eingerichtet/); // Anmeldung noch zu
  has('empfehlung', /eine Stelle in \[eckigen Klammern\]/); // Anmeldung noch zu: nur Empfehlung
  has('empfehlung', /^Infotext: \{Anmeldestart\} bleibt leer\. Es ist kein Anmeldebeginn/);
  has('empfehlung', /Preise, aber noch keinen Zahlungsweg/);
  has('empfehlung', /^Es gibt kein Impressum/); // Instanz ohne Impressum
  expect((await call(C + 'orga/pruefung', { reg: { ...rs, enabled: true } }, T)).data.checks.some((c: any) => c.level === 'kritisch' && /noch keinen Zahlungsweg/.test(c.text))).toBe(true);
  has('empfehlung', /nur für Angemeldete, aber noch kann niemand hinein/);
  expect(checks.find(c => /nur für Angemeldete/.test(c.text))!.link).toBe('/c/pruef/verwaltung#anmeldung');
  has('empfehlung', /endet erst nach Beginn der Con/);
  has('empfehlung', /„Ändern bis“ liegt nach dem Anmeldeschluss/);
  has('empfehlung', /Zimmerart „Doppelzimmer“ hat keine Zimmer/);
  has('empfehlung', /Tage außerhalb der Con \(/);
  has('empfehlung', /Essensplan hat keine Mahlzeiten/);
  has('empfehlung', /Automatisches Löschen nach der Con ist aus/);
  expect(checks.find(c => /E-Mail-Versand/.test(c.text))!.link).toBe('/#/e-mail-versand');
  expect(checks.find(c => /Zahlung/.test(c.text))!.link).toBe('/c/pruef/verwaltung#zahlung');

  // Gibt es schon eine Person (von der Orga angelegt), kommt sie hinein – kein Hinweis mehr
  expect((await call(C + 'orga/people/create', { name: 'Helga', firstName: 'Helga', lastName: 'Helfer', pin: '7391' }, T)).status).toBeLessThan(300);
  expect((await call(C + 'orga/pruefung', undefined, T)).data.checks.some((c: any) => /nur für Angemeldete/.test(c.text))).toBe(false);
  await DB().prepare('DELETE FROM people WHERE con_id = ?').bind(con.id).run();

  // Ungespeicherte Einstellungen (beim Öffnen der Anmeldung): Zahlungstext da, Datenschutz ohne Klammern, aber ohne E-Mail
  const draft = { ...rs, enabled: true, closesAt: '', editUntil: '', paymentText: 'IBAN folgt', infoText: '', privacyText: 'Verantwortlich ist der Testverein.' };
  const d2 = (await call(C + 'orga/pruefung', { reg: draft }, T)).data;
  expect(d2.invalid).toBeUndefined();
  const r2 = d2.checks as typeof checks;
  expect(r2.some(c => /noch keinen Zahlungsweg/.test(c.text))).toBe(false);
  expect(r2.some(c => /nur für Angemeldete/.test(c.text))).toBe(false);
  expect(r2.some(c => c.level === 'kritisch' && /keine E-Mail-Adresse/.test(c.text))).toBe(true);
  expect(r2.some(c => c.level === 'kritisch' && /E-Mail-Versand ist nicht eingerichtet/.test(c.text))).toBe(true);
  expect(r2.some(c => c.level === 'empfehlung' && /kein Anmeldeschluss/.test(c.text))).toBe(true);
  const r3 = (await call(C + 'orga/pruefung', { reg: { ...draft, privacyText: '' } }, T)).data.checks as typeof checks;
  expect(r3.some(c => c.level === 'kritisch' && /keinen Datenschutztext/.test(c.text))).toBe(true);

  // Englisch: jeder Text und jede Abschnittsbezeichnung
  for (const c of [...checks, ...r2, ...r3]) {
    expect(t(c.text, 'en'), c.text).not.toBe(c.text);
    expect(t(c.label, 'en'), c.label).not.toBe(c.label);
  }
});
