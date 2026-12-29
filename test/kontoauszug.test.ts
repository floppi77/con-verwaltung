import { describe, expect, it } from 'vitest';
// @ts-expect-error – Browser-Modul ohne Typen
import { centsOf, dayOf, dayStyle, decimalSign, keysOf, matchPayments, readStatement, refsIn } from '../public/kontoauszug.js';
// @ts-expect-error – Browser-Modul ohne Typen
import { parseCsv } from '../public/verwaltung-tabelle.js';

/* Aufbau wie bei den Banken, Inhalt erfunden. */
const BANK: Record<string, string> = {
  sparkasse: `"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"
"DE00";"10.01.27";"10.01.27";"GUTSCHR. UEBERWEISUNG";"DEMO-0042 Anna Beispiel";"Anna Beispiel";"DE11";"X";"1.042,00";"EUR";"Umsatz gebucht"
"DE00";"11.01.27";"11.01.27";"LASTSCHRIFT";"Strom DEMO-0042";"Stadtwerke";"DE12";"X";"-42,00";"EUR";"Umsatz gebucht"
"DE00";"12.01.27";"12.01.27";"GUTSCHR. UEBERWEISUNG";"DEMO-0043";"Ben Test";"DE13";"X";"25,00";"EUR";"Umsatz vorgemerkt"`,
  dkb: `"Girokonto";"DE00"\n"Kontostand vom 12.01.2027:";"100,00 €"\n""\n"Buchungsdatum";"Wertstellung";"Status";"Zahlungspflichtige*r";"Zahlungsempfänger*in";"Verwendungszweck";"Umsatztyp";"IBAN";"Betrag (€)";"Gläubiger-ID"
"10.01.27";"10.01.27";"Gebucht";"Anna Beispiel";"Verein";"DEMO-0042 Anna Beispiel";"Eingang";"DE11";"1.042";""
"11.01.27";"";"Vorgemerkt";"Ben Test";"Verein";"DEMO-0043";"Eingang";"DE13";"25,00";""
"11.01.27";"";"Gebucht";"Verein";"Stadtwerke";"Strom";"Ausgang";"DE12";"-42,5";""`,
  ing: `Umsatzanzeige;Datei erstellt am: 12.01.2027\n\nIBAN;DE00\nBuchung;Wertstellungsdatum;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung
10.01.2027;10.01.2027;Anna Beispiel;Gutschrift;DEMO-0042 Anna Beispiel;2.000,00;EUR;1.042,00;EUR
11.01.2027;11.01.2027;Stadtwerke;Lastschrift;Strom;1.958,00;EUR;-42,00;EUR
12.01.2027;12.01.2027;Ben Test;Gutschrift;DEMO-0043;1.958,00;EUR;25,00;USD`,
  sollhaben: `Buchungstag;Wert;Umsatzart;Begünstigter / Auftraggeber;Verwendungszweck;IBAN;Soll;Haben;Währung
10.1.2027;10.1.2027;Gutschrift;Anna Beispiel;DEMO-0042 Anna Beispiel;DE11;;1.042,00;EUR
11.1.2027;11.1.2027;Lastschrift;Stadtwerke;Strom;DE12;-42,00;;EUR`,
  n26: `"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount"
2027-01-10,2027-01-10,"Anna Beispiel",DE11,"Credit Transfer","DEMO-0042 Anna Beispiel",Haupt,1042.00,
2027-01-11,2027-01-11,Stadtwerke,DE12,"Direct Debit",Strom,Haupt,-42.5,`,
};
describe('Auszüge lesen', () => {
  for (const [name, csv] of Object.entries(BANK)) it(name + ': nur die gebuchte Gutschrift in Euro', () => {
    const r = readStatement(parseCsv(csv)); expect(r.entries).toEqual([{ day: '2027-01-10', cents: 104200, purpose: 'DEMO-0042 Anna Beispiel', name: 'Anna Beispiel', doubt: '' }]);
    expect(r.skipped.outgoing).toBe(1); expect(r.skipped.unclear).toBe(0);
  });
  it('Widersprüchliche oder zweifelhafte Zeilen zählen nie als sicherer Eingang', async () => {
    const lies = async (betrag: string, o: { cur?: string; status?: string; sh?: string; text?: string } = {}) => {
      const z = (x: string[]) => x.map(v => '"' + v + '"').join(';'), csv = [z(['Buchungstag', 'Buchungstext', 'Verwendungszweck', 'Name', 'Betrag', 'Waehrung', 'Status', 'S/H']), z(['10.01.2027', o.text ?? 'Gutschrift', 'DEMO-0042 Anna Beispiel', 'Anna Beispiel', betrag, o.cur ?? '', o.status ?? '', o.sh ?? '']), z(['11.01.2027', 'Lastschrift', 'Strom', 'Stadtwerke', '-1,00', '', '', ''])].join('\n');
      const s = readStatement(parseCsv(csv)), regs = [{ id: 'a', refNo: 42, status: 'confirmed', helper: false, open: 11900, paid: 0, paidMs: null, persons: [{ firstName: 'Anna', lastName: 'Beispiel' }] }];
      const [m] = matchPayments(s.entries, await keysOf(s.entries), regs, { prefix: 'DEMO' }); if (m) return m.kind + (m.why ? ' ' + m.why : '');
      expect(s.left.length).toBe(s.skipped.pending + s.skipped.undone + s.skipped.foreign + s.skipped.unclear); if (s.left.length) expect(s.left[0].text).toContain(betrag.trim());
      return Object.entries(s.skipped).filter(([k, n]) => k === 'outgoing' ? (n as number) > 1 : n).map(([k]) => k).join();
    };
    for (const t of ['119,00', '+119,00', '119,00 H', '119,00 EUR', '119,00 EURO', '€ 119,00', '119,00 €', '119,00 CR']) expect([t, await lies(t)]).toEqual([t, 'exact']);
    for (const t of ['119,00 S', '-119,00', '-119,00 S', '119,00- S', '(-119,00)', '(119,00)', '−119,00 EUR S', '-119,00 DR', '119,00 DR']) expect([t, await lies(t)]).toEqual([t, 'outgoing']);
    for (const t of ['-119,00 H', '+119,00 S', '(119,00) H', '--119,00', '+-119,00', '1 1 9,00', '11 90,0', '0.119,00', '119,00 PLN']) expect([t, await lies(t)]).toEqual([t, 'unclear']);
    for (const [t, cur] of [['119,00 USD', 'EUR'], ['119,00 EUR', 'USD'], ['119,00', 'USD'], ['$119,00', '']]) expect([t, cur, await lies(t, { cur })]).toEqual([t, cur, 'foreign']);
    for (const status of ['Cancelled', 'Canceled', 'Reversed', 'Rejected', 'Returned', 'Storniert', 'Storno', 'Abgelehnt', 'DECLINED', 'Failed', 'Zurückgebucht', 'Refunded']) expect([status, await lies('119,00', { status })]).toEqual([status, 'undone']);
    for (const status of ['Pending', 'Umsatz vorgemerkt', 'Ausstehend', 'noch nicht gebucht']) expect([status, await lies('119,00', { status })]).toEqual([status, 'pending']);
    for (const status of ['', 'gebucht', 'Umsatz gebucht', 'Completed', 'COMPLETED', 'Abgeschlossen', 'Booked']) expect([status, await lies('119,00', { status })]).toEqual([status, 'exact']);
    for (const status of ['Klärung', 'xyz', 'On hold']) expect([status, await lies('119,00', { status })]).toEqual([status, 'check doubt']);
    for (const [sh, k] of [['H', 'exact'], ['Haben', 'exact'], ['CR', 'exact'], ['S', 'outgoing'], ['DR', 'outgoing'], ['Belastung', 'outgoing'], ['?', 'check doubt']]) expect([sh, await lies('119,00', { sh })]).toEqual([sh, k]);
    for (const text of ['STORNO Gutschrift', 'Rücküberweisung', 'Retoure', 'Rücklastschrift']) expect([text, await lies('119,00', { text })]).toEqual([text, 'check doubt']);
  });
  // Aufbau nach öffentlichen Beschreibungen echter Exporte (Quellen: docs/Rechtsraeume.md, „Kontoauszug abgleichen“); Inhalte erfunden
  it('Barclays: Tag zuerst, ganze Pfund ohne Punkt, Komma im Text ohne Anführungszeichen', () => {
    const csv = 'Number,Date,Account,Amount,Subcategory,Memo\n,03/02/2027,20-00-00 12345678,42,Counter Credit,ANNA BEISPIEL\t  DEMO-0042  BGC\n,03/02/2027,20-00-00 12345678,-9.99,Direct Debit,SHOP\n,14/02/2027,20-00-00 12345678,1050.50,Counter Credit,BEISPIEL, KIM DEMO-0043';
    const r = readStatement(parseCsv(csv), 'GBP');
    expect(r.entries.map((e: any) => [e.day, e.cents, e.purpose])).toEqual([['2027-02-03', 4200, 'ANNA BEISPIEL DEMO-0042 BGC'], ['2027-02-14', 105050, 'BEISPIEL KIM DEMO-0043']]); expect(r.skipped).toEqual({ outgoing: 1, pending: 0, undone: 0, foreign: 0, unclear: 0 });
  });
  it('Lloyds: getrennte Spalten für Ausgang und Eingang', () => {
    const csv = "Transaction Date,Transaction Type,Sort Code,Account Number,Transaction Description,Debit Amount,Credit Amount,Balance,\n03/02/2027,FPI,'30-00-00,12345678,A BEISPIEL DEMO-0042,,42.00,142.00,\n04/02/2027,DEB,'30-00-00,12345678,SHOP,9.99,,132.01,";
    const r = readStatement(parseCsv(csv), 'GBP');
    expect(r.entries.map((e: any) => [e.day, e.cents, e.purpose])).toEqual([['2027-02-03', 4200, 'A BEISPIEL DEMO-0042']]); expect(r.skipped).toEqual({ outgoing: 1, pending: 0, undone: 0, foreign: 0, unclear: 0 });
  });
  it('Chase: Monat zuerst, Ausgänge mit Minus, leere Spalte am Ende', () => {
    const csv = 'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nCREDIT,02/03/2027,"Zelle payment from ANNA BEISPIEL DEMO-0042",42.00,QUICKPAY_CREDIT,142.00,,\nDEBIT,02/04/2027,"SHOP",-9.99,DEBIT_CARD,132.01,,';
    const r = readStatement(parseCsv(csv), 'USD');
    expect(r.entries.map((e: any) => [e.day, e.cents, e.purpose])).toEqual([['2027-02-03', 4200, 'Zelle payment from ANNA BEISPIEL DEMO-0042']]); expect(r.skipped).toEqual({ outgoing: 1, pending: 0, undone: 0, foreign: 0, unclear: 0 });
  });
  it('unbekannter Aufbau: klare Absage', () => { expect(readStatement(parseCsv('a;b;c\n1;2;3'))).toEqual({ error: 'columns' }); expect(readStatement([])).toEqual({ error: 'columns' }); });
  it('Pfund und Dollar', () => {
    const csv = 'Date,Description,Amount,Currency\n01/13/2027,DEMO-0042,25.00,USD\n01/02/2027,DEMO-0043,5.00,USD';
    expect(readStatement(parseCsv(csv), 'USD').entries.map((e: any) => [e.day, e.cents])).toEqual([['2027-01-13', 2500], ['2027-01-02', 500]]);
    expect(readStatement(parseCsv(csv), 'EUR')).toMatchObject({ entries: [], skipped: { foreign: 2 } });
  });
});

describe('Beträge und Tage', () => {
  it('jeder Betrag von 1 Cent bis 2000 Euro, deutsch und englisch geschrieben', () => {
    for (let c = 1; c <= 200000; c++) {
      const w = String(Math.floor(c / 100)), f = String(c % 100).padStart(2, '0'), g = w.replace(/\B(?=(\d{3})+$)/g, '.');
      if (centsOf(g + ',' + f, ',') !== c || centsOf('+' + w + ',' + f + ' €', ',') !== c || centsOf(g.replace('.', ',') + '.' + f, '.') !== c || centsOf('-' + w + '.' + f, '.') !== -c) throw new Error('Betrag ' + c);
    }
  });
  it('Vorzeichen in allen Schreibweisen, Unklares wird abgelehnt', () => {
    for (const [t, c] of [['12,50-', -1250], ['12,50 S', -1250], ['12,50 H', 1250], ['(12,50)', -1250], ['−12,50', -1250], ['12,5', 1250], ['12', 1200], ['1.234.567,89', 123456789]] as const) expect(centsOf(t, ','), t).toBe(c);
    for (const t of ['', 'abc', '1.23,45', '1,234', '12,345', '1.2.3', '1,2,3', '12.50', '--5', '1e3', '12,50 JPY']) expect(centsOf(t, ','), t).toBeNull();
    expect(centsOf('1.234', '')).toBeNull(); expect(centsOf('1234', '')).toBe(123400);
  });
  it('Trennzeichen und Datumsform aus der ganzen Spalte; Widersprüche zählen nicht', () => {
    expect(decimalSign(['1.042', '25,00'])).toBe(','); expect(decimalSign(['1,042.00', '25.50'])).toBe('.'); expect(decimalSign(['12,50', '12.50'])).toBe(''); expect(decimalSign(['1.042', '2.000'])).toBe('');
    expect(dayStyle(['01/02/2027', '13/02/2027'])).toBe('dmy'); expect(dayStyle(['01/02/2027', '02/13/2027'])).toBe('mdy'); expect(dayStyle(['13/02/2027', '02/13/2027'])).toBe('');
    expect(dayOf('31.02.2027', 'dmy')).toBe(''); expect(dayOf('29.02.28', 'dmy')).toBe('2028-02-29'); expect(dayOf('2027-01-10T09:00', 'ymd')).toBe('2027-01-10');
  });
});

describe('Zuordnen', () => {
  const reg = (refNo: number, open: number, o: Record<string, unknown> = {}) => ({ id: 'r' + refNo, refNo, status: 'confirmed', helper: false, open, paid: 0, paidMs: null, persons: [{ firstName: 'Anna', lastName: 'Beispiel' }], ...o });
  const p = (first: string, last: string) => ({ persons: [{ firstName: first, lastName: last }] }), known = new Set([4, 42, 43, 420, 2027]);
  const zeile = (purpose: string, cents: number, name = '', day = '2027-01-10') => ({ day, cents, purpose, name });
  const lauf = async (entries: any[], regs: any[], o = {}) => matchPayments(entries, await keysOf(entries), regs, { prefix: 'DEMO', ...o }).map((x: any) => [x.kind, x.why, x.reg && x.reg.refNo]);
  it('Nummer: übliche Schreibweisen ja, Ähnliches nein', () => {
    for (const t of ['DEMO-0042', 'demo 0042 Anna', 'DEMO0042', 'Con: DEMO–0042.', 'SVWZ+DEMO-0042', 'DEMO-42', 'DE MO-0042', 'DEMO-00 42', 'DEMO- 0042', 'EREF 9 DEMO/0042/ANNA']) expect([...refsIn(t, 'DEMO', known)], t).toEqual([42]);
    for (const t of ['', '0042', 'XDEMO-0042', 'DEMO-9999', 'DEMO', 'DEMOKRATIE 0042', 'DEM-0042', 'DEMO-00421']) expect([...refsIn(t, 'DEMO', known)], t).toEqual([]);
    expect([...refsIn('DEMO-0042 und DEMO-0043', 'DEMO', known)].sort()).toEqual([42, 43]); expect([...refsIn('DEMO-0042 2027', 'DEMO', known)]).toEqual([42]);
    expect([...refsIn('SPIELE270042', 'SPIELE27', known)]).toEqual([42]); expect([...refsIn('DEMO-0042', '', known)]).toEqual([]);
  });
  it('Status in mehreren Spalten, Rückläufer und widersprüchliche Währung: nie vorausgewählt', async () => {
    const lies = (csv: string, cur = 'EUR') => readStatement(parseCsv(csv), cur), kopf = 'Datum;Betrag;Währung;Verwendungszweck;Status;Info\n';
    const a = lies(kopf + '22.09.2026;178,50;EUR;DEMO-0001;Reversed;\n23.09.2026;178,50;EUR;DEMO-0002;Pending;\n24.09.2026;178,50;EUR;DEMO-0003;Gebucht;\n');
    expect(a.entries.map((e: any) => [e.purpose, e.cents, e.doubt])).toEqual([['DEMO-0003', 17850, '']]); expect([a.skipped.undone, a.skipped.pending]).toEqual([1, 1]);
    expect(a.left.map((l: any) => l.text)).toEqual(['22.09.2026 · 178,50 · EUR · DEMO-0001 · Reversed', '23.09.2026 · 178,50 · EUR · DEMO-0002 · Pending']); // Betrag, Währung und Status bleiben sichtbar
    expect((await lauf(a.entries, [1, 2, 3].map(n => reg(n, 17850)))).filter((x: any) => x[0] === 'exact')).toEqual([['exact', '', 3]]);
    // Jede Statusspalte zählt, in jeder Reihenfolge. Unbekanntes ist zweifelhaft, nicht falsch
    const s = (x: string, y: string) => { const r = lies(kopf + '22.09.2026;178,50;EUR;DEMO-0001;' + x + ';' + y + '\n'); return r.entries.length ? r.entries[0].doubt || 'gut' : Object.entries(r.skipped).find(e => e[1])![0]; };
    expect([s('Gebucht', 'Umsatz gebucht'), s('', ''), s('Gebucht', 'Umsatz vorgemerkt'), s('Reversed', 'Umsatz gebucht'), s('Gebucht', 'Rückgabe'), s('Gebucht', 'Prüfung läuft')]).toEqual(['gut', 'gut', 'pending', 'undone', 'undone', 'Prüfung läuft']);
    // Adressstatus (PayPal) sagt nichts über die Zahlung
    expect(lies('Datum;Brutto;Währung;Betreff;Status;Adressstatus\n22.09.2026;178,50;EUR;DEMO-0001;Abgeschlossen;Nicht bestätigt\n').entries[0].doubt).toBe('');
    for (const t of ['SEPA-Lastschriftrückgabe', 'Lastschriftrückgabe', 'Rückgabe Lastschrift', 'Rücklastschrift', 'Überweisungsrückruf', 'Storniert', 'Rückerstattung', 'Zurück an Absender'])
      expect(lies('Datum;Betrag;Währung;Buchungstext;Verwendungszweck\n22.09.2026;178,50;EUR;' + t + ';DEMO-0001\n').entries[0].doubt, t).toBe(t);
    expect(lies('Datum;Betrag;Währung;Buchungstext;Verwendungszweck\n22.09.2026;178,50;EUR;Gutschrift;DEMO-0001 Erna Rückert\n').entries[0].doubt).toBe('');
    // Währung an drei Stellen: Alle müssen stimmen
    const w = (b: string, k: string, v: string) => lies('Datum;' + k + ';Währung;Verwendungszweck\n22.09.2026;' + b + ';' + v + ';DEMO-0001\n').skipped.foreign;
    expect([w('178,50', 'Betrag (USD)', 'EUR'), w('EUR 178,50 USD', 'Betrag', 'EUR'), w('178,50', 'Betrag (EUR)', 'USD'), w('178,50 $', 'Betrag', 'EUR')]).toEqual([1, 1, 1, 1]);
    expect([w('178,50', 'Betrag (EUR)', 'EUR'), w('EUR 178,50 €', 'Betrag (€)', 'EUR'), w('178,50', 'Betrag (neu)', 'EUR')]).toEqual([0, 0, 0]);
  });
  it('vorausgewählt wird nur Nummer + genauer Betrag + noch nichts gezahlt', async () => {
    expect(await lauf([zeile('DEMO-0042', 2500)], [reg(42, 2500)])).toEqual([['exact', '', 42]]);
    expect(await lauf([zeile('DEMO-0042', 2499)], [reg(42, 2500)])).toEqual([['check', 'less', 42]]);
    expect(await lauf([zeile('DEMO-0042', 2501)], [reg(42, 2500)])).toEqual([['check', 'more', 42]]);
    expect(await lauf([zeile('DEMO-0042', 2500)], [reg(42, 2500, { paid: 2500, paidMs: 1 })])).toEqual([['check', 'partial', 42]]); // könnte die schon von Hand erfasste erste Hälfte sein
    expect(await lauf([zeile('DEMO-0042', 2500), zeile('DEMO-0042', 2500)], [reg(42, 2500)])).toEqual([['check', 'twice', 42], ['check', 'twice', 42]]);
    expect(await lauf([zeile('DEMO-0042 DEMO-0043', 5000)], [reg(42, 2500), reg(43, 2500)])).toEqual([['manual', 'several', null]]);
  });
  it('nicht buchbar: Helfer, ohne Zusage, schon bezahlt, schon verbucht', async () => {
    expect(await lauf([zeile('DEMO-0042', 2500)], [reg(42, 0, { helper: true })])).toEqual([['manual', 'helper', 42]]);
    for (const status of ['pending', 'waitlist', 'cancelled', 'ghost']) expect(await lauf([zeile('DEMO-0042', 2500)], [reg(42, 2500, { status })])).toEqual([['manual', 'status', 42]]);
    expect(await lauf([zeile('DEMO-0042', 2500)], [reg(42, 0, { paid: 2500, paidMs: 1 })])).toEqual([['done', 'paid', 42]]);
    const z = [zeile('DEMO-0042', 2500)]; expect(await lauf(z, [reg(42, 2500)], { booked: await keysOf(z) })).toEqual([['done', 'booked', null]]);
  });
  it('ohne Nummer nur ein Vorschlag: ganzer Name und genauer Betrag, und nur wenn es genau eine Anmeldung ist', async () => {
    const regs = [reg(42, 2500, p('Jörg', 'Müller')), reg(43, 2500, p('Jörg', 'Müllermann')), reg(44, 5000, p('Zoë', 'von Berg'))];
    expect(await lauf([zeile('Beitrag Con', 2500, 'JOERG MUELLER')], regs)).toEqual([['name', 'name', 42]]);
    expect(await lauf([zeile('Beitrag', 5000, 'von Berg, Zoe')], regs)).toEqual([['name', 'name', 44]]);
    expect(await lauf([zeile('Beitrag', 2000, 'Jörg Müller')], regs)).toEqual([['manual', 'amount', 42]]);
    expect(await lauf([zeile('Beitrag', 2500, 'Müller')], regs)).toEqual([['none', '', null]]);
    expect(await lauf([zeile('Beitrag', 2500, 'Jörg Müller')], [...regs, reg(45, 2500, p('Jörg', 'Müller'))])).toEqual([['manual', 'several', null]]);
  });
  it('Prüfsumme: gleich bei erneutem Einlesen, verschieden bei zwei gleichen Zeilen', async () => {
    const z = [zeile('DEMO-0042', 2500, 'Anna'), zeile('DEMO-0042', 2500, 'Anna'), zeile('DEMO-0042', 2500, 'Anna', '2027-01-11')], a = await keysOf(z), b = await keysOf([zeile('demo-0042 ', 2500, 'ANNA'), ...z.slice(1)]);
    expect(new Set(a).size).toBe(3); expect(b).toEqual(a); expect(a[0]).toMatch(/^[0-9a-f]{64}$/);
  });
});
