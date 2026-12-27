import { exports } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import { plain } from '../src/richtext';
// @ts-ignore – JavaScript-Modul der Oberfläche ohne Typen
import { parseBlocks, parseInline } from '../public/textformat.js';

/* Auszeichnung in den Texten zur Con: Klartext für Mails, und was gerade nicht ausgezeichnet werden soll. */
it('plain: Auszeichnung fällt weg, Inhalt bleibt', () => {
  expect(plain('Das ist **fett** und *kursiv*.')).toBe('Das ist fett und kursiv.');
  expect(plain('## Anreise\nBitte bis 18 Uhr.')).toBe('Anreise\n\nBitte bis 18 Uhr.'.replace('\n\n', '\n\n'));
  expect(plain('Mitbringen:\n- Spiele\n- Schlafsack\n\n1. Erst\n2. Dann')).toBe('Mitbringen:\n\n• Spiele\n• Schlafsack\n\n1. Erst\n2. Dann');
  expect(plain('Mehr unter [unserer Seite](https://example.org/info) und https://example.org/x.')).toBe('Mehr unter unserer Seite (https://example.org/info) und https://example.org/x.');
});
it('plain: unterstrichen', () => {
  expect(plain('Das ist __wichtig__ und **__beides__**.')).toBe('Das ist wichtig und beides.');
  expect(plain('Lücke ____ bleibt, snake_case_name und __ allein')).toBe('Lücke ____ bleibt, snake_case_name und __ allein');
  expect(plain('\\__so__')).toBe('__so__');
  expect(parseInline('__a__')).toEqual([{ u: [{ s: 'a' }] }]);
});
it('plain: nichts Ungewolltes auszeichnen', () => {
  expect(plain('Preis* ab 20 € – *inklusive Frühstück')).toBe('Preis* ab 20 € – *inklusive Frühstück');
  expect(plain('2 * 3 * 4 und a*b*c')).toBe('2 * 3 * 4 und a*b*c');
  expect(plain('Zeichen \\*so\\* bleiben')).toBe('Zeichen *so* bleiben');
  expect(plain('IBAN DE00 0000 0000 0000 0000 00\nVerwendungszweck bitte angeben.')).toBe('IBAN DE00 0000 0000 0000 0000 00\nVerwendungszweck bitte angeben.');
  expect(plain('[Name des Vereins], [Anschrift]')).toBe('[Name des Vereins], [Anschrift]'); // Klammern der Datenschutz-Vorlage
  expect(plain('• Vorname\n• Nachname')).toBe('• Vorname\n• Nachname');
  expect(plain('')).toBe('');
});
it('parseInline: verschachtelt, HTML bleibt Text', () => {
  expect(parseInline('**fett *und kursiv***')).toEqual([{ b: [{ s: 'fett ' }, { i: [{ s: 'und kursiv' }] }] }]);
  const x = parseInline('**<b>x</b>** <img src=x onerror=alert(1)>');
  expect(JSON.stringify(x)).toContain('<img src=x onerror=alert(1)>'); // als Text, nie als Element
  expect(parseInline('[a](javascript:alert(1))')).toEqual([{ s: '[a](javascript:alert(1))' }]); // nur https-Links
});
it('parseBlocks: Absätze, Überschrift, Listen mit Startnummer', () => {
  expect(parseBlocks('Eins\nZwei\n\n## Kopf\n3. a\n4. b').map((b: any) => b.t)).toEqual(['p', 'h', 'ol']);
  expect(parseBlocks('3. a\n4. b')[0]).toMatchObject({ t: 'ol', start: 3, items: ['a', 'b'] });
});

const call = async (path: string, body?: unknown, token?: string) => {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.77' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await (exports as any).default.fetch('https://example.com/api/' + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, data: (await r.json()) as any };
};
const day = (off: number) => new Date(Date.now() + off * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

it('Texte zur Con: Seite bekommt die Auszeichnung, Mails und Platzhalter Klartext', async () => {
  const admin = (await call('setup', { setupCode: 'test-einrichtungscode', instanceName: 'T', password: 'geheim-genug-123',
    con: { name: 'Fmt', slug: 'fmt', firstDay: day(30), lastDay: day(31), startTime: '14:00', endTime: '13:00' } })).data.token;
  const C = 'c/fmt/';
  await call('cons/status', { slug: 'fmt', status: 'active' }, admin);
  const save = await call(C + 'orga/anmeldung/einstellungen', { enabled: true, refPrefix: 'FM', dayGuests: true, overnight: false, meals: { offered: false }, prices: { dayGuest: 1500 },
    infoText: '## Hallo\nBitte **pünktlich** kommen, siehe [Plan](https://example.org/plan).', paymentText: 'An **Verein** zahlen:\n- IBAN DE00' }, admin);
  expect(save.data.error ?? '').toBe('');
  expect(save.status).toBe(200);
  const f = (await call(C + 'anmeldung')).data;
  expect(f.infoText).toContain('**pünktlich**'); // die Seite zeichnet es selbst aus
  const pv = await call(C + 'orga/rundmail/vorschau', { subject: 'Info', body: '{Zahlungsinfo}', audience: 'all' }, admin);
  expect(pv.data.error ?? '').toBe('');
  expect(pv.status).toBe(200);
  expect(pv.data.text).toContain('An Verein zahlen:');
  expect(pv.data.text).not.toMatch(/\*\*|\]\(|^## /m);
});
