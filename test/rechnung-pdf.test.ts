// Rechnungs-PDF: Kopf mit langem Ausstellernamen, deutsche Zahlen und Daten, Umlaute in den Signaturangaben.
import { expect, it } from 'vitest';
import { invoicePdf, type Snapshot } from '../src/module/rechnung/layout';
import { deductAdvance } from '../src/module/rechnung/tax';
import { textWidth } from '../src/pdf';

const issuer = { name: 'Brettspielfreunde Musterstadt-Süd e. V.', address: 'Weg 1\n12345 Ort', email: 'a@example.org', phone: '', website: '', taxNo: '12/345/678', vatId: '', bank: 'Bank', iban: 'DE89 3704 0044 0532 0130 00', bic: '', footer: '' };
const base: Snapshot = { v: 1, currency: 'EUR', variant: 'de', kind: 'invoice', number: 'RE-2026-0002', issueDate: '2026-12-22', conName: 'Testcon', ref: 'Q-0001', periodFrom: '2027-01-21', periodTo: '2027-01-23', dueDate: '2027-01-05',
  issuer, recipient: { name: 'Anna Test', company: '', address: 'Gasse 1\n12345 Ort', vatId: '', reference: '' }, lines: [{ desc: 'Tagesgast pro Tag', qty: 2, unit: 2500, total: 5000, rate: 7.5, net: 4651, tax: 349 }],
  groups: [{ rate: 7.5, net: 4651, tax: 349, gross: 5000 }], taxMode: 'rate', taxRate: 7.5, taxNote: '', gross: 5000, net: 4651, tax: 349, paid: null, intro: '', outro: '', payInfo: '' };
const texts = (s: Snapshot) => invoicePdf(s).pages[0].ops.flatMap(o => { const m = /BT \/(F\d) ([\d.]+) Tf ([\d.-]+) ([\d.-]+) Td <([0-9a-f]*)>/.exec(o); return m ? [{ bold: m[1] === 'F2', size: +m[2], x: +m[3], y: 841.89 - +m[4], t: new TextDecoder('windows-1252').decode(Uint8Array.from(m[5].match(/../g) || [], h => parseInt(h, 16))) }] : []; });

it.each([['Rechnung', 'regular'], ['Anzahlungsrechnung', 'advance'], ['Schlussrechnung', 'final']] as const)('Kopf: langer Ausstellername ragt nicht in den Titel „%s“ und steht über der Adresse', (title, phase) => {
  for (const name of ['Verein', issuer.name, 'Gemeinnütziger Förderverein der Brettspielfreunde Musterstadt-Süd und Umgebung e. V.']) {
    const ts = texts({ ...base, phase, issuer: { ...issuer, name } }), h = ts.find(t => t.size === 22)!;
    expect(h.t).toBe(title);
    const head = ts.filter(t => t.bold && t.y < 100 && t.x < h.x && name.includes(t.t)), addr = ts.find(t => t.t.startsWith('Weg 1'))!;
    expect(head.map(t => t.t).join(' ')).toBe(name);
    for (const t of head) { expect(t.x + textWidth(t.t, t.size, true), name).toBeLessThan(h.x); expect(t.y).toBeLessThan(addr.y - 7); }
  }
});
it('deutsche Rechnung schreibt Prozent mit Komma – auch in der Positionszeile', () => {
  const all = texts(base).map(t => t.t).join(' | ');
  expect(all, 'Kontrolle: Summe mit Komma').toContain('7,5');
  expect(all.match(/7\.5 %/g)).toBeNull();
});
it('deutsche Schlussrechnung schreibt das Datum der Anzahlung deutsch', () => {
  const lines = [{ desc: 'x', qty: 1, unit: 5000, total: 5000, rate: 7.5 }];
  deductAdvance(lines, { ...base, number: 'RE-2026-0001', groups: [{ rate: 7.5, net: 930, tax: 70, gross: 1000 }] }, true);
  expect(lines[1].desc).toContain('22.12.2026');
});
it('Signaturangabe im PDF: Umlaute im Namen des Ausstellers bleiben lesbar', async () => {
  const issuer = { name: 'Förderverein Spiele', address: 'Weg 1', email: '', phone: '', website: '', taxNo: '1', vatId: '', bank: '', iban: '', bic: '', footer: '' };
  const pdf = invoicePdf({ v: 1, variant: 'de', kind: 'invoice', number: 'RE-1', issueDate: '2026-12-22', conName: 'T', ref: 'Q', periodFrom: '', periodTo: '', dueDate: '', issuer, recipient: { name: 'A', company: '', address: 'B', vatId: '', reference: '' }, lines: [], taxMode: 'none', taxRate: 0, taxNote: '', gross: 0, net: 0, tax: 0, paid: null, intro: '', outro: '', payInfo: '' });
  const b = new TextDecoder('latin1').decode(await pdf.buildSigned(async () => new Uint8Array(8), { name: issuer.name, reason: 'Rechnung RE-1', time: new Date() }));
  const hex = (key: string) => (new RegExp('/' + key + ' <FEFF([0-9a-fA-F]+)>').exec(b)?.[1].match(/.{4}/g) || []).map(h => String.fromCharCode(parseInt(h, 16))).join('');
  expect([hex('Name'), hex('Reason')]).toEqual([issuer.name, 'Rechnung RE-1']);
});
it('Zu viel bezahlt: Die Rechnung nennt den Betrag, statt „Noch zu zahlen 0,00 €“', () => {
  const t = (paid: number, variant: 'de' | 'en-GB' = 'de') => texts({ ...base, variant, paid: { date: '2026-12-20', amount: paid } }).map(x => x.t).join(' | ');
  expect(t(8000)).toContain('Zu viel bezahlt | 30,00 €'); expect(t(8000)).not.toContain('Noch zu zahlen'); expect(t(8000, 'en-GB')).toContain('Overpaid | €30.00');
  expect(t(5000)).toContain('Noch zu zahlen | 0,00 €'); expect(t(2000)).toContain('Noch zu zahlen | 30,00 €');
});
it('Leistung mit 0 %: Grund steht auf der Rechnung, deutsch mit Leerzeichen vor dem Prozentzeichen', () => {
  const zero = { ...base, groups: [...base.groups!, { rate: 0, net: 100, tax: 0, gross: 100 }], gross: 5100, net: 4751, zeroNote: 'durchlaufender Posten' };
  expect(texts(zero).map(x => x.t).join(' | ')).toContain('Leistungen mit 0 %: durchlaufender Posten'); expect(texts(zero).map(x => x.t)).toContain('Nettobetrag (7,5 %)');
  expect(texts({ ...zero, variant: 'en-GB' }).map(x => x.t).join(' | ')).toContain('Items at 0%: durchlaufender Posten');
});
