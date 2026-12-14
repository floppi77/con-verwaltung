import { env, exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { buildMessage, deliver } from '../src/mailsend';

/* Kontaktformular unter dem Impressum: Empfangsadresse in den Einstellungen, Versand über den Mailversand. */
const call = async (path: string, body?: unknown, token?: string, ip = '203.0.113.' + Math.floor(Math.random() * 200)) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': ip };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: await r.json().catch(() => null) as any };
};
const page = async () => (exports as any).default.fetch('https://example.com/impressum').then((r: Response) => r.text()) as Promise<string>;
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const DB = () => (env as any).DB;

it('Kontaktformular: nur mit Empfangsadresse und Mailversand, mit Schutz vor Missbrauch', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Kontakt', slug: 'kontakt', firstDay: day(20), lastDay: day(22), startTime: '14:00', endTime: '13:00' } })).data.token;
  const checks = async () => (await call('c/kontakt/orga/pruefung', undefined, admin)).data.checks.map((c: any) => c.text) as string[];
  await call('admin/impressum', { text: 'Verein\nStraße 1\n12345 Ort\nE-Mail: info@example.org' }, admin);
  let r = await call('admin/impressum', undefined, admin);
  expect(r.data).toMatchObject({ contact: '', mail: false });
  // ohne zweiten Kontaktweg: Hinweis; ohne E-Mail im Text: anderer Hinweis
  expect((await checks()).some(t => /zweiter schneller Kontaktweg/.test(t))).toBe(true);
  await call('admin/impressum', { text: 'Verein\nStraße 1' }, admin);
  expect((await checks()).some(t => /fehlt eine E-Mail-Adresse/.test(t))).toBe(true);
  await call('admin/impressum', { text: 'Verein\nStraße 1\nE-Mail: info@example.org\nTelefon: 0123 456789' }, admin);
  expect((await checks()).some(t => /Impressum fehlt/.test(t))).toBe(false);
  await call('admin/impressum', { text: 'Verein\nStraße 1\nE-Mail: info@example.org' }, admin);

  // Empfangsadresse: prüfen, speichern; der Text bleibt dabei unverändert
  expect((await call('admin/impressum', { contact: 'keine-adresse' }, admin)).status).toBe(400);
  r = await call('admin/impressum', { contact: 'orga@kontakt.invalid' }, admin);
  expect(r.data).toMatchObject({ contact: 'orga@kontakt.invalid', mail: false, text: 'Verein\nStraße 1\nE-Mail: info@example.org' });
  // ohne Mailversand: kein Formular, Senden geht nicht
  expect(await page()).not.toContain('id="kontakt"');
  expect((await call('kontakt', { name: 'A', email: 'a@example.org', message: 'Hallo dort' })).status).toBe(503);

  // Mailversand eingerichtet (Testadresse .invalid: es geht nichts wirklich raus)
  await DB().prepare("INSERT INTO settings (key, value) VALUES ('mail', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(JSON.stringify({ kind: 'appsscript', perDay: 90, url: 'https://script.google.com/x', secret: 's' })).run();
  const html = await page();
  expect(html).toContain('id="kontakt"');
  expect(html).toContain('/kontakt.js');
  expect(html).not.toContain('orga@kontakt.invalid'); // Empfangsadresse steht nicht auf der Seite
  expect((await checks()).some(t => /zweiter schneller Kontaktweg/.test(t))).toBe(false);

  const ip = '198.51.100.7', msg = { name: 'Anna', email: 'anna@example.org', message: 'Gibt es noch Plätze?' };
  expect((await call('kontakt', { ...msg, email: 'nix' }, undefined, ip)).status).toBe(400);
  expect((await call('kontakt', { ...msg, message: '' }, undefined, ip)).status).toBe(400);
  expect((await call('kontakt', { ...msg, website: 'http://spam' }, undefined, ip)).data).toEqual({ ok: true }); // Bot: still verworfen
  for (let i = 0; i < 9; i++) expect((await call('kontakt', msg, undefined, ip)).data).toEqual({ ok: true }); // Tageslimit 90 → 9 je Stunde
  expect((await call('kontakt', msg, undefined, ip)).status).toBe(429); // darüber gesperrt
  expect((await call('kontakt', msg)).status).toBe(200); // andere Adresse geht

  // Impressum aus: kein Formular
  await call('admin/impressum', { off: true }, admin);
  expect((await call('kontakt', msg)).status).toBe(503);
  // Empfangsadresse leeren
  r = await call('admin/impressum', { contact: '', off: false }, admin);
  expect(r.data.contact).toBe('');
});

it('Antwort-an: in der SMTP-Nachricht und bei den Diensten', async () => {
  const m = buildMessage({ from: 'a@example.org', fromName: 'A', to: 'b@example.org', subject: 'S', body: 'x', replyTo: 'c@example.org' });
  expect(m).toContain('\r\nReply-To: <c@example.org>\r\n');
  expect(buildMessage({ from: 'a@example.org', fromName: 'A', to: 'b@example.org', subject: 'S', body: 'x' })).not.toContain('Reply-To');
  const sent: any[] = [];
  const fetcher = (async (_u: string, o: any) => { sent.push(JSON.parse(o.body)); return new Response('{"ok":true}', { status: 201 }); }) as unknown as typeof fetch;
  await deliver({ kind: 'brevo', perDay: 1, from: 'a@example.org' } as any, 'k', { to: 'b@example.org', subject: 'S', body: 'x', replyTo: 'c@example.org' }, { fetcher });
  await deliver({ kind: 'appsscript', perDay: 1, url: 'https://x', secret: 's' } as any, '', { to: 'b@example.org', subject: 'S', body: 'x', replyTo: 'c@example.org\nBcc: d@example.org' }, { fetcher });
  expect(sent[0].replyTo).toEqual({ email: 'c@example.org' });
  expect(sent[1].replyTo).toBeUndefined(); // eingeschleuste Zeile: keine gültige Adresse → kein Antwort-an
});

it('die Mail ans Orga-Postfach gibt es auch auf Englisch', async () => {
  const { mailT, keep } = await import('../src/i18n/i18n');
  const body = 'Über das Kontaktformular unter dem Impressum (' + keep('https://x/impressum') + ') kam diese Nachricht:\n\n' +
    'Name: ' + keep('Jörg') + '\nE-Mail: ' + keep('j@example.org') + '\n\n' + keep('Grüße aus Köln') + '\n\n' +
    '— \nAntworten geht direkt an die Absenderin bzw. den Absender (Antwort-an). Die Con-Verwaltung speichert die Nachricht nicht.';
  const en = mailT(body, 'en');
  expect(en).toContain('This message came in via the contact form below the legal notice (https://x/impressum):');
  expect(en).toContain('Name: Jörg\nEmail: j@example.org\n\nGrüße aus Köln');
  expect(en).toContain('Replying goes directly to the sender');
  expect(mailT('Kontaktformular: ' + keep('Jörg'), 'en')).toBe('Contact form: Jörg');
});
