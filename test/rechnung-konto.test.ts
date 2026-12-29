// Was auf der Rechnung steht, muss brauchbar sein: Konto nur mit Kontonummer, ganze Absenderzeile, kein leerer Empfänger. Dazu lesbare Spalten in den Listen fürs Finanzamt.
import { SELF } from 'cloudflare:test';
import { expect, it } from 'vitest';
import { C, DB, call } from './hilfen-anmeldung';
import { start } from './hilfen-steuer';
import { renderInvoice, type Snapshot } from '../src/module/rechnung/layout';
import { invoiceMail } from '../src/module/rechnung/mailtext';

const latin = (b: Uint8Array) => new TextDecoder('latin1').decode(b), hex = (v: string) => Array.from(v, c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
const has = (s: Snapshot, v: string) => { const pdf = latin(renderInvoice(s)); return pdf.includes(hex(v)) || pdf.includes(v); };
const snap = (issuer: Partial<Snapshot['issuer']> = {}, o: Partial<Snapshot> = {}): Snapshot => ({ v: 1, variant: 'de', kind: 'invoice', land: 'DE', currency: 'EUR', number: 'RE-1', issueDate: '2027-06-14', conName: 'C', ref: 'B-0042', periodFrom: '2027-11-25', periodTo: '2027-11-28', dueDate: '2027-06-28',
  issuer: { name: 'Verein', address: 'Weg 1\n12345 Ort', email: '', phone: '', website: '', taxNo: '1/2/3', vatId: '', bank: '', iban: '', bic: '', footer: '', ...issuer }, recipient: { name: 'Zoe', company: '', address: 'Weg 7\n12345 Ort', vatId: '', reference: '' },
  lines: [{ desc: 'Teilnahme', qty: 1, unit: 11900, total: 11900, rate: 19 }], groups: [{ rate: 19, net: 10000, tax: 1900, gross: 11900 }], taxMode: 'rate', taxRate: 19, taxNote: '', gross: 11900, net: 10000, tax: 1900, paid: null, intro: '', outro: '', payInfo: '', ...o });

it('„Auf folgendes Konto“ steht nur mit IBAN oder Kontonummer auf der Rechnung und in der Mail', () => {
  const nur = snap({ bank: 'Musterbank Berlin', bic: 'MUSTDE22' }), iban = snap({ bank: 'Musterbank Berlin', iban: 'DE89 3704 0044 0532 0130 00' }), uk = snap({ bank: 'Test Bank', sortCode: '12-34-56', accountNo: '12345678' }, { variant: 'en-GB', land: 'UK', currency: 'GBP' });
  expect([nur, iban].map(s => has(s, 'auf folgendes Konto'))).toEqual([false, true]); expect(has(uk, '12345678')).toBe(true);
  const mail = (s: Snapshot) => invoiceMail(s, { host: 'con.example.org', code: '' }).body;
  expect(mail(nur)).not.toContain('Musterbank'); expect(mail(iban)).toContain('Musterbank Berlin · IBAN DE89'); expect(mail(uk)).toContain('Account 12345678');
});
it('Die Absenderzeile zeigt die ganze Anschrift und endet ohne loses Trennzeichen', () => {
  const s = snap({ name: 'Brettspielverein Beispiel e.V.', address: 'Musterstraße 14\n23828 Musterstadt\nMusterland' }), punkt = ' ' + String.fromCharCode(0xb7) + ' ';
  expect(has(s, '23828 Musterstadt' + punkt + 'Musterland')).toBe(true);
  const lang = latin(renderInvoice(snap({ name: 'Brettspielverein Beispiel für sehr lange Vereinsnamen e.V.', address: 'Musterstraße am langen Weg 14\n23828 Musterstadt an der Beispielau\nMusterland' })));
  expect(lang).not.toMatch(/20b7(20)?>/); // ein Text, der auf „ ·“ endet
});
it('Fehlende Kontonummer wird gemeldet, ein Name nur aus Emojis abgelehnt, die Adresse im eigenen Netz erwähnt', async () => {
  const { T, neu } = await start(), id = await neu('a@example.org'), mach = (recipient: object) => call(C + 'orga/rechnungen/erstellen', { registrationId: id, recipient }, T);
  const warnt = async (text: string) => ((await call(C + 'orga/rechnungen', undefined, T)).data.warnings.de as string[]).some(w => w.includes(text));
  expect(await warnt('fehlt die Kontonummer')).toBe(true); expect(await warnt('eigenen Netz')).toBe(false);
  const heim = await (await SELF.fetch('http://192.168.1.20:8790/api/' + C + 'orga/rechnungen', { headers: { authorization: 'Bearer ' + T.token } })).json() as any; expect(heim.warnings.de.join()).toContain('192.168.1.20:8790 als Adresse zum Prüfen');
  for (const x of [{ name: '😀', address: 'Weg 2' }, { name: 'Anna', address: '🏠' }]) expect((await mach(x)).status, JSON.stringify(x)).toBe(400);
  const r = await mach({ name: 'Anna 😀', address: 'Weg 2' }); expect(r.status).toBe(201); expect(r.data.warnings.join()).toContain('fehlt die Kontonummer');
  await call(C + 'orga/rechnungen/aussteller', { name: 'Verein', address: 'Weg 1\n12345 Ort', taxNo: '1/2/3', numberPrefix: 'RE-', iban: 'DE89370400440532013000' }, T); expect(await warnt('fehlt die Kontonummer')).toBe(false);
  // Listen fürs Finanzamt: ausgeschriebene Art, deutsches Datum
  const conId = (await DB().prepare('SELECT id FROM cons').first()).id, x = (await call('admin/finanzamt', { conId }, T)).data, inv = String(x.invoicesCsv).split('\r\n').map(l => l.split(';'));
  expect(inv[1][inv[0].indexOf('Phase')]).toBe('Rechnung'); expect(x.positionsCsv).toMatch(/;\d\d\.\d\d\.\d{4}\r\n/); expect(x.positionsCsv).not.toMatch(/\d{4}-\d\d-\d\d/);
});
