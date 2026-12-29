// Umsatzsteuer aufteilen und DATEV-Datei bauen: gegen eine zweite, anders gebaute Rechnung (ganze Zahlen mit BigInt) geprüft.
import { describe, expect, it } from 'vitest';
import { type Entry, type TaxGroup, cp1252, datevMissing, datevText, euerOf, journalCsv, split, stand, taxIn } from '../src/euer';

/** Kaufmännisch gerundetes Netto mit ganzen Zahlen: Satz in Zehntausendstel Prozent. */
const nettoBig = (gross: number, rate: number) => { const n = BigInt(gross) * 1000000n * 2n, d = 1000000n + BigInt(Math.round(rate * 10000)); return Number((n / d + 1n) / 2n); };
let seed = 20261223; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };

describe('Umsatzsteuer', () => {
  it('jeder Betrag bis 2.000 € bei 19, 7, 5,5, 20 und 8,875 %: gleich wie mit ganzen Zahlen gerechnet', () => {
    for (const rate of [19, 7, 5.5, 20, 8.875]) for (let g = 0; g <= 200000; g++) if (g - taxIn(g, rate) !== nettoBig(g, rate)) throw new Error(g + ' zu ' + rate);
    expect(taxIn(11900, 19)).toBe(1900); expect(taxIn(10700, 7)).toBe(700); expect(taxIn(100, null)).toBe(0); expect(taxIn(100, 'offen')).toBe(0);
  });
  it('Raten in beliebiger Stückelung: kein Cent zu viel oder zu wenig, am Ende die Steuer der Rechnung', () => {
    for (let round = 0; round < 3000; round++) {
      const rates = [[19], [19, 7], [7, 19, null]][rnd(3)] as (number | null)[], groups: TaxGroup[] = rates.map(rate => { const gross = 1 + rnd(30000); return { rate, gross, tax: taxIn(gross, rate) }; });
      const total = groups.reduce((a, g) => a + g.gross, 0), sums = groups.map(() => ({ gross: 0, net: 0, tax: 0 })); let paid = 0;
      while (paid < total) {
        const next = Math.min(total, paid + 1 + rnd(12000)), parts = split(groups, paid, next);
        expect(parts.reduce((a, p) => a + p.gross, 0)).toBe(next - paid);
        for (const p of parts) { expect(p.net + p.tax).toBe(p.gross); const s = sums[groups.findIndex(g => g.rate === p.rate)]; s.gross += p.gross; s.net += p.net; s.tax += p.tax; }
        paid = next;
      }
      expect(sums).toEqual(groups.map(g => ({ gross: g.gross, net: g.gross - g.tax!, tax: g.tax })));
      // Alles zurück: genau das Gegenteil. Zu viel gezahlt: Summe stimmt trotzdem
      expect(split(groups, total, 0).reduce((a, p) => a + p.tax, 0)).toBe(-groups.reduce((a, g) => a + g.tax!, 0));
      const over = total + 1 + rnd(5000); expect(stand(groups, over).reduce((a, p) => a + p.gross, 0)).toBe(over);
    }
  });
});

const E = (o: Partial<Entry>): Entry => ({ day: '2027-01-10', kind: 'pay', con: 'Test-Con', ref: 'TC-0001', name: 'Anna Beispiel', category: null, rate: 19, gross: 11900, net: 10000, tax: 1900, invoices: [], ...o });
const rows = [E({}), E({ day: '2027-01-11', rate: 7, gross: 10700, net: 10000, tax: 700 }), E({ day: '2027-02-01', kind: 'refund', gross: -11900, net: -10000, tax: -1900 }), E({ day: '2027-03-01', rate: null, gross: 5000, net: 5000, tax: 0, con: 'Verein' }),
  E({ day: '2027-03-31', kind: 'cost', category: 'venue', rate: null, gross: -23800, net: -20000, tax: -3800, ref: 'Rg. 12/2027 Übernachtung', name: 'Haus "Höhe"; Łódź 日本' }), E({ day: '2027-12-31', kind: 'cost', category: 'vat', rate: null, gross: -700, net: -700, tax: 0, ref: 'USt', name: 'Finanzamt' })];

it('Aufstellung: netto, Umsatzsteuer und Überschuss', () => {
  expect(euerOf(rows)).toEqual({ income: [{ rate: 19, net: 0, tax: 0, gross: 0 }, { rate: 7, net: 10000, tax: 700, gross: 10700 }, { rate: null, net: 5000, tax: 0, gross: 5000 }], incomeNet: 15000, vatIn: 700, incomeSum: 15700,
    costs: [{ category: 'venue', net: 20000 }], costNet: 20000, vatPaid: 3800, vatOffice: 700, costSum: 24500, surplus: -8800, open: 0, untaxed: ['Verein'], taxed: ['Test-Con'] });
  expect(rows.reduce((a, r) => a + r.gross, 0)).toBe(-8800); // Überschuss = einfach alles Geld zusammengezählt
});

describe('DATEV-Format', () => {
  const cfg = { consultant: '29098', client: '55003', length: 4, bank: '1200', income: { '19': '8400', '7': '8300', ohne: '8200' }, costs: { venue: '4210', vat: '1780' } };
  const text = datevText(rows, cfg, '2027-01-01', '2027-12-31', new Date('2027-12-31T10:11:12.345Z')), lines = text.split('\r\n');
  it('Kopfzeile: 31 Felder, jedes nach der Formatbeschreibung', () => {
    const f = lines[0].split(';'); expect(f.length).toBe(31);
    const rx = [/^"EXTF"$/, /^700$/, /^21$/, /^"Buchungsstapel"$/, /^13$/, /^20\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(2[0-3]|[01]\d)[0-5]\d[0-5]\d{4}$/, /^$/, /^"\w{0,2}"$/, /^"\w{0,25}"$/, /^"\w{0,25}"$/, /^\d{4,7}$/, /^\d{1,5}$/, /^20270101$/, /^[4-8]$/, /^20270101$/, /^20271231$/,
      /^"[\w.\-/ ]{0,30}"$/, /^"([A-Z]{2}){0,2}"$/, /^[12]$/, /^(0|30|40|50|64)$/, /^[01]$/, /^"[A-Z]{3}"$/, /^$/, /^""$/, /^$/, /^$/, /^"(\d{2}){0,2}"$/, /^\d{0,4}$/, /^$/, /^""$/, /^".{0,16}"$/];
    rx.forEach((r, i) => expect(f[i], 'Kopffeld ' + (i + 1)).toMatch(r)); expect(f[5]).toBe('20271231111112345'); // deutsche Zeit
    expect(datevText(rows, cfg, '2027-01-01', '2027-12-31', new Date('2027-12-31T23:30:05.000Z')).split(';')[5]).toBe('20280101003005000'); // kurz nach Mitternacht ist schon der nächste Tag
  });
  it('Zeilen: 125 Felder, Betrag immer positiv, Seite nach Richtung, Muster wie im Beispiel von DATEV', () => {
    expect(lines[1].split(';').length).toBe(125); expect(lines[1].split(';')[113]).toBe('Festschreibung'); expect(lines.length).toBe(rows.length + 3); expect(lines.at(-1)).toBe('');
    const data = lines.slice(2, -1).map(l => { const out: string[] = []; for (const m of l.matchAll(/(?:^|;)("(?:[^"]|"")*"|[^;]*)/g)) out.push(m[1]); return out; });
    for (const d of data) { expect(d.length).toBe(125); expect(d[0]).toMatch(/^(?!0{1,10},00)\d{1,10},\d{2}$/); expect(d[1]).toMatch(/^"[SH]"$/); expect(d[6]).toMatch(/^\d{1,9}$/); expect(d[7]).toMatch(/^\d{1,9}$/); expect(d[9]).toMatch(/^\d{4}$/); expect(d[10]).toMatch(/^"[\w$&%*+\-/]{0,36}"$/); expect(d[13]).toMatch(/^"[^"]{0,60}"$/); expect(d[113]).toBe('0'); }
    expect(data.map(d => [d[0], d[1], d[6], d[7], d[9]])).toEqual([['119,00', '"S"', '1200', '8400', '1001'], ['107,00', '"S"', '1200', '8300', '1101'], ['119,00', '"H"', '1200', '8400', '0102'], ['50,00', '"S"', '1200', '8200', '0103'], ['238,00', '"H"', '1200', '4210', '3103'], ['7,00', '"H"', '1200', '1780', '3112']]);
    expect(data[4][10]).toBe('"Rg-12/2027-Uebernachtung"');
    // Leere Textfelder in Anführungszeichen, leere Zahlenfelder nicht – Muster einer Zeile aus der Dokumentation von DATEV ab Feld 88
    expect(data[0].slice(87).map(x => x === '""' ? 'T' : x === '' ? '-' : 'x').join('')).toBe('---T---TT-T---TT-T-T-TT-T-x---T-TT-T--');
    // Kontostand aus der Datei = Summe aller Geldbewegungen
    expect(data.reduce((a, d) => a + (d[1] === '"S"' ? 1 : -1) * Number(d[0].replace(',', '')), 0)).toBe(rows.reduce((a, r) => a + r.gross, 0));
  });
  it('fehlende Konten werden genannt, Windows-1252 stimmt', () => {
    expect(datevMissing(cfg, rows)).toEqual([]); expect(datevMissing({ ...cfg, bank: '', income: { '19': '8400' }, costs: {} }, [...rows, E({ rate: 'offen' })])).toEqual(['Bankkonto', 'Teilnahmebeiträge mit 7 %', 'Teilnahmebeiträge ohne Umsatzsteuer', 'Unterkunft und Miete', 'Umsatzsteuer ans Finanzamt', 'Teilnahmebeiträge mit ungeklärtem Steuersatz']);
    expect([...cp1252('Aä€ß–Ł日ő')]).toEqual([0x41, 0xe4, 0x80, 0xdf, 0x96, 0x3f, 0x3f, 0x6f]);
  });
});
it('Buchungsliste: Formeln entschärft, Summe stimmt', () => {
  const csv = journalCsv([...rows, E({ name: '=1+1', gross: 5, net: 4, tax: 1 })], 'EUR', false).split('\r\n').slice(1, -1).map(l => l.split(';'));
  expect(csv.at(-1)![5]).toBe("'=1+1"); expect(csv.at(-1)!.slice(9, 12)).toEqual(['0,04', '0,01', '0,05']); const en = journalCsv([E({ name: 'Beispiel, Anna', ref: '12,50' })], 'EUR', true, 'en').split('\r\n')[1];
  expect(en).toBe('1,2027-01-10,Income,Test-Con,"12,50","Beispiel, Anna",Participation fee,,19,100.00,19.00,119.00,EUR,Demo data'); expect(csv[2].slice(9, 12)).toEqual(['-100,00', '-19,00', '-119,00']);
});
