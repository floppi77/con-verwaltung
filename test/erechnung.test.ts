// E-Rechnung (EN 16931): XML aus dem Schnappschuss. Beträge wie auf der Rechnung, fehlende Pflichtangaben werden gemeldet statt geraten.
import { expect, it } from 'vitest';
import { eInvoice, eInvoiceHint, placeOf } from '../src/module/rechnung/erechnung';
import type { InvLine, Snapshot } from '../src/module/rechnung/layout';
import { totals } from '../src/module/rechnung/tax';

const issuer = { name: 'Spieleverein e. V.', address: 'Weg 1\n12345 Musterstadt', email: 'orga@example.invalid', phone: '+49 30 123456', website: '', taxNo: '12/345/67890', vatId: 'DE123456789', bank: '', iban: 'DE89 3704 0044 0532 0130 00', bic: 'COBADEFFXXX', footer: '' };
const line = (desc: string, qty: number, unit: number, rate: number | null, o: Partial<InvLine> = {}): InvLine => ({ desc, qty, unit, total: qty * unit, rate, serviceDays: ['2027-03-12', '2027-03-11'], ...o });
function snap(lines: InvLine[], o: Partial<Snapshot> = {}): Snapshot {
  const groups = totals(lines), add = (k: 'net' | 'tax' | 'gross') => groups.reduce((a, g) => a + g[k], 0);
  return { v: 1, currency: 'EUR', variant: 'de', kind: 'invoice', number: 'RE-2027-0001', issueDate: '2027-02-01', conName: 'Muster-Con', ref: 'MC-0007', periodFrom: '2027-03-11', periodTo: '2027-03-13', dueDate: '2027-02-15', land: 'DE', groups, issuer,
    recipient: { name: 'Anna Beispiel', company: 'Beispiel GmbH & Co. KG', address: 'Allee 5\n54321 Beispielort', vatId: '', reference: '' }, lines, taxMode: 'rate', taxRate: 19, taxNote: '', net: add('net'), tax: add('tax'), gross: add('gross'), paid: null, intro: '', outro: '', payInfo: '', ...o };
}
const all = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<ram:${tag}[^>]*>([^<]*)</ram:${tag}>`, 'g'))].map(m => m[1]);

it('Rechnung mit zwei Steuersätzen: Beträge wie im Schnappschuss, Rabatt als negative Menge', () => {
  const s = snap([line('Übernachtung', 3, 3333, 7), line('Verpflegung', 3, 1250, 19), line('Rabatt: PayPal', 1, -333, 7)]), { xml, missing } = eInvoice(s, 'xrechnung', 'gast@example.invalid');
  expect(missing).toEqual([]);
  expect(all(xml!, 'GrandTotalAmount')).toEqual(['134.16']); expect(all(xml!, 'DuePayableAmount')).toEqual(['134.16']);
  expect(all(xml!, 'TaxBasisTotalAmount')).toEqual([(s.net / 100).toFixed(2)]); expect(all(xml!, 'TaxTotalAmount')).toEqual([(s.tax / 100).toFixed(2)]);
  expect(all(xml!, 'CalculatedAmount')).toEqual(s.groups!.map(g => (g.tax / 100).toFixed(2))); expect(all(xml!, 'BilledQuantity')).toEqual(['3', '3', '-1']); expect(all(xml!, 'ChargeAmount').every(x => !x.startsWith('-'))).toBe(true);
  expect(all(xml!, 'CategoryCode')).toEqual(['S', 'S', 'S', 'S', 'S']); expect(xml).toContain('<ram:Name>Beispiel GmbH &amp; Co. KG</ram:Name>'); expect(xml).toContain('xrechnung_3.0'); expect(all(xml!, 'BuyerReference')).toEqual(['MC-0007']);
  expect(xml).toContain('<ram:IBANID>DE89370400440532013000</ram:IBANID>');
  expect(eInvoice(s, 'en16931').xml).not.toContain('xrechnung'); // eingebettet ins PDF
});

it('Kleinunternehmer, steuerfreie Leistung und Marge: eine Zeile ohne Steuer mit Grund', () => {
  const small = eInvoice(snap([line('Teilnahme', 2, 4000, null)], { taxMode: 'none', taxNote: 'Steuerbefreiung für Kleinunternehmer gemäß § 19 UStG.', issuer: { ...issuer, vatId: '' } }), 'en16931').xml!;
  expect(all(small, 'CategoryCode')).toEqual(['E', 'E']); expect(all(small, 'ExemptionReason')).toEqual(['Steuerbefreiung für Kleinunternehmer gemäß § 19 UStG.']); expect(all(small, 'TaxTotalAmount')).toEqual(['0.00']);
  expect(small).toContain('<ram:SellerTradeParty><ram:ID>12/345/67890</ram:ID>'); // ohne USt-IdNr. eine andere Kennung
  const mixed = eInvoice(snap([line('Tagesgast', 1, 2140, 7), line('Reiseleistung', 2, 5000, null), line('Kurtaxe', 2, 250, 0)], { margin: { rate: 19, cover: 0 }, taxNote: 'Sonderregelung für Reisebüros', zeroNote: 'Durchlaufender Posten' }), 'en16931').xml!;
  expect(all(mixed, 'BasisAmount')).toEqual(['20.00', '105.00']); expect(all(mixed, 'ExemptionReason')).toEqual(['Sonderregelung für Reisebüros Durchlaufender Posten']); expect(mixed).not.toContain('>19<'); // Steuersatz der Marge bleibt geheim
});

it('Storno verweist auf die Rechnung, gezahlte Beträge werden abgezogen', () => {
  const s = snap([line('Übernachtung', 2, -5350, 7)], { kind: 'cancellation', number: 'RE-2027-0002', dueDate: '', cancels: { number: 'RE-2027-0001', date: '2027-02-01' } }), x = eInvoice(s, 'en16931').xml!;
  expect(all(x, 'TypeCode')[0]).toBe('384'); expect(all(x, 'IssuerAssignedID')).toEqual(['RE-2027-0001']); expect(all(x, 'GrandTotalAmount')).toEqual(['-107.00']); expect(all(x, 'BilledQuantity')).toEqual(['-2']);
  const p = eInvoice(snap([line('Übernachtung', 1, 10700, 7)], { paid: { date: '2027-01-30', amount: 5000 } }), 'en16931').xml!; expect(all(p, 'TotalPrepaidAmount')).toEqual(['50.00']); expect(all(p, 'DuePayableAmount')).toEqual(['57.00']);
});

it('Fehlt etwas oder geht eine Summe nicht auf, gibt es keine Datei', () => {
  const s = snap([line('Übernachtung', 1, 10700, 7), line('Kurtaxe', 1, 250, 0)]);
  expect(eInvoice(s, 'en16931')).toEqual({ xml: null, missing: ['taxReason'] });
  expect(eInvoice({ ...s, zeroNote: 'Durchlaufender Posten', issuer: { ...issuer, address: 'Nur eine Zeile', phone: '', email: '', taxNo: '', vatId: '' } }, 'xrechnung').missing).toEqual(['sellerAddress', 'sellerTax', 'sellerPhone', 'sellerEmail', 'buyerEmail']);
  const ok = snap([line('Übernachtung', 1, 10700, 7)]); expect(eInvoice({ ...ok, net: ok.net + 1 }, 'en16931')).toEqual({ xml: null, missing: ['sums'] }); expect(eInvoice({ ...ok, groups: undefined }, 'en16931').missing).toEqual(['taxTable']);
});

it('Anschrift: Straße, Postleitzahl, Ort und Land, im Zweifel nicht raten', () => {
  expect(placeOf('Weg 1\n12345 Ort', 'DE')).toEqual({ street: ['Weg 1'], zip: '12345', city: 'Ort', country: 'DE' });
  expect(placeOf('Hof 2\r\nHinterhaus\r\nA-1010 Wien', 'DE')).toEqual({ street: ['Hof 2', 'Hinterhaus'], zip: '1010', city: 'Wien', country: 'AT' });
  expect(placeOf('Gasse 3\n8001 Zürich\nSchweiz', 'DE')).toMatchObject({ zip: '8001', city: 'Zürich', country: 'CH' });
  for (const x of ['', 'Weg 1', 'Weg 1\nOrt', 'Weg 1\n1010 Wien', '12345 Ort', 'Weg 1\nD-1010 Wien', 'Weg 1\nA-1010 Wien\nSchweiz', 'a\nb\nc\nd\n12345 Ort']) expect(placeOf(x, 'DE'), x).toBeNull();
});

it('Hinweis auf die Pflicht zur E-Rechnung: nur an Unternehmen im Inland, über 250 €, ab 2027 bzw. 2028', () => {
  const s = snap([line('Übernachtung', 3, 10000, 7)]), hint = (o: Partial<Snapshot> = {}) => eInvoiceHint({ ...s, ...o });
  expect(hint()).toContain('800.000 €'); expect(hint({ issueDate: '2028-01-02', periodTo: '2028-03-13' })).toContain('genügt nicht');
  expect(hint({ issueDate: '2026-12-30' })).toBe(''); // Anzahlung vor dem Stichtag
  expect(hint({ issueDate: '2027-01-10', periodTo: '2026-12-30' })).toBe(''); // Leistung noch aus 2026
  expect(hint({ issueDate: '2028-01-05', periodTo: '2027-12-30' })).toContain('genügt nicht'); // die Frist endet mit 2027, auch für Leistungen aus 2027
  // § 27 Abs. 38 UStG und FAQ des BMF: Leistungen aus 2026 bis 30.06.2027 als PDF, danach Pflicht ohne Umsatzgrenze. Vor der Leistung zählt der Tag der Rechnung.
  const art = (issueDate: string, periodTo: string) => { const t = hint({ issueDate, periodTo }); return !t ? 'nichts' : t.includes('800.000') ? 'je nach Umsatz' : 'Pflicht'; };
  expect([['2026-12-31', '2027-01-08'], ['2026-12-31', '2028-01-08'], ['2027-01-01', '2027-01-08'], ['2027-12-31', '2028-01-08'], ['2028-01-01', '2028-01-08'], ['2028-01-08', '2028-01-08'], ['2027-01-10', '2027-01-08'], ['2028-01-10', '2028-01-08'],
    ['2027-06-30', '2026-12-31'], ['2027-07-01', '2026-12-31'], ['2028-02-01', '2026-12-31'], ['2027-12-31', '2027-12-31'], ['2028-01-01', '2027-12-31']].map(([a, b]) => art(a, b)))
    .toEqual(['nichts', 'nichts', 'je nach Umsatz', 'je nach Umsatz', 'Pflicht', 'Pflicht', 'je nach Umsatz', 'Pflicht', 'nichts', 'Pflicht', 'Pflicht', 'je nach Umsatz', 'Pflicht']);
  expect(hint({ recipient: { ...s.recipient, company: '' } })).toBe(''); expect(hint({ recipient: { ...s.recipient, company: '', vatId: 'DE123456789' } })).not.toBe('');
  // Rechtsform im Namensfeld statt bei „Firma“: derselbe Hinweis. Gewöhnliche Namen lösen ihn nicht aus
  const name = (n: string) => hint({ recipient: { ...s.recipient, company: '', name: n } }) !== '';
  for (const n of ['Test GmbH', 'Test UG (haftungsbeschränkt)', 'Muster & Co. KG', 'Spielekreis e. V.', 'Spielekreis e.V.', 'Brettspielverein Ort', 'Muster gGmbH, Anna Test', 'Muster GbR', 'Test Ltd.']) expect(name(n), n).toBe(true);
  for (const n of ['Anna Test', 'Agnes Kgoma', 'Eva Verena Vogel', 'Hugo Ohg', 'E. V. Muster', 'Inca Ltdorf', 'Magda Ug']) expect(name(n), n).toBe(false);
  expect(hint({ gross: 25000 })).toBe(''); expect(hint({ taxMode: 'none' })).toBe(''); expect(hint({ taxMode: 'none', margin: { rate: 19, cover: 0 } })).not.toBe('');
  expect(hint({ kind: 'cancellation' })).toBe(''); expect(hint({ land: 'AT' })).toBe(''); 
  // Es zählt das Land des Veranstalters, nicht die Ausführung. Ohne gewähltes Land ist nur die deutsche Ausführung ein Anzeichen
  expect(hint({ variant: 'en-GB' })).toContain('800.000 €'); expect(hint({ variant: 'en-GB', land: undefined })).toBe(''); expect(hint({ land: undefined })).toContain('800.000 €');
  // Anschrift oder USt-IdNr. aus dem Ausland: keine Behauptung, dass die Pflicht gilt
  const an = (address: string, vatId = '') => { const t = hint({ issueDate: '2028-01-05', recipient: { ...s.recipient, company: 'Muster SARL', address, vatId } }); return t.includes('Ausland') ? 'fraglich' : t ? 'Pflicht' : ''; };
  expect([an('Weg 1\n12345 Ort'), an('Weg 1\n12345 Ort\nDeutschland'), an('Weg 1\nD-12345 Ort'), an('Hof Nord\nWeg 1\n12345 Ort'), an('Weg 1\n12345 Ort', 'DE 123456789')]).toEqual(Array(5).fill('Pflicht'));
  expect([an('1 rue Test\n75001 Paris\nFrankreich'), an('1 rue Test\nF-75001 Paris'), an('Weg 1\n1010 Wien\nÖsterreich'), an('Weg 1\n12345 Ort', 'FR12345678901'), an('1 Test St\nLondon', 'GB 123456789')]).toEqual(Array(5).fill('fraglich'));
});
