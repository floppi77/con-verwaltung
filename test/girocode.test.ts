import { describe, expect, it } from 'vitest';
import { giroText, ibanOk, ibansIn, ibanText, payCard, payImage, qrPng } from '../src/girocode';
import { withAccount } from '../src/textvars';
// @ts-expect-error – Browser-Modul ohne Typen
import * as web from '../public/konto.js';

/* Zahl-QR-Code. IBANs: die bekannten Beispielkonten aus Norm und Lehrbuch, keine echten. */
const DE = 'DE89370400440532013000', AT = 'AT611904300234573201', NL = 'NL91ABNA0417164300', GB = 'GB82WEST12345698765432';
const konto = { holder: 'Spieleverein Musterstadt e. V.', iban: DE, bic: 'COBADEFFXXX' }, s = { payHolder: konto.holder, payIban: ibanText(DE), payBic: konto.bic };

describe('IBAN', () => {
  it('erkennt gültige, jeden Zahlendreher und jede falsche Ziffer', () => {
    for (const x of [DE, AT, NL, GB, ibanText(DE)]) { expect(ibanOk(x), x).toBe(true); expect(web.ibanOk(x), x).toBe(true); }
    for (let i = 2; i < DE.length; i++) for (let d = 0; d < 10; d++) {
      const x = DE.slice(0, i) + d + DE.slice(i + 1); if (x === DE) continue;
      expect(ibanOk(x), x).toBe(false); expect(web.ibanOk(x), x).toBe(false);
    }
    for (let i = 4; i < DE.length - 1; i++) { const x = DE.slice(0, i) + DE[i + 1] + DE[i] + DE.slice(i + 2); if (x !== DE) expect(ibanOk(x), x).toBe(false); }
    for (const x of ['', 'DE', DE.slice(0, 21), DE + '0', 'XX' + DE.slice(2)]) { expect(ibanOk(x), x).toBe(false); expect(web.ibanOk(x), x).toBe(false); }
  });
  it('findet Konten mitten im Text – Browser und Server gleich', () => {
    const text = 'Bitte überweisen.\n\nName: Spieleverein Musterstadt e. V.\nIBAN: DE89 3704 0044 0532 0130 00\nBIC: COBADEFFXXX\nVerwendungszweck: {Verwendungszweck}';
    expect(ibansIn(text)).toEqual([DE]);
    expect(web.accountIn(text)).toEqual({ iban: DE, holder: 'Spieleverein Musterstadt e. V.', bic: 'COBADEFFXXX' });
    expect(ibansIn('Konto ' + ibanText(DE) + ' oder ' + AT)).toEqual([DE, AT]);
    for (const t of ['', 'Barzahlung vor Ort', 'IBAN: DE00 0000 0000 0000 0000 00', 'Bestellnummer DE12345']) { expect(ibansIn(t), t).toEqual([]); expect(web.accountIn(t), t).toBeNull(); }
  });
});

describe('Doppeltes im Zahlungstext', () => {
  const acc = { iban: ibanText(DE), holder: 'Spieleverein Musterstadt e. V.', bic: 'COBADEFFXXX' }, ref = 'SPIEL27-0042 Anna Beispiel';
  const text = 'Bitte überweise den Betrag auf folgendes Konto.\n\nName: Spieleverein Musterstadt e. V.\n**IBAN:** ' + DE + '\nBIC: COBADEFFXXX\nVerwendungszweck: ' + ref + '\n\nFrist: 14 Tage.';
  it('nur ganze Zeilen mit denselben Angaben fallen weg, alles andere bleibt', () => {
    expect(web.withoutPayLines(text, acc, [ref])).toBe('Bitte überweise den Betrag auf folgendes Konto.\n\nFrist: 14 Tage.');
    expect(web.withoutPayLines(text, null, [ref])).toBe(text.replace('\nVerwendungszweck: ' + ref, '')); // kein Konto eingetragen: die Kontozeilen bleiben
    expect(web.withoutPayLines(text, { ...acc, iban: AT }, [])).toBe(text); // anderes Konto: nichts anfassen
    const satz = 'Bitte an ' + ibanText(DE) + ' (Spieleverein) überweisen.'; expect(web.withoutPayLines(satz, acc, [ref])).toBe(satz);
    for (const t of ['', 'Bar vor Ort', 'Name: Spieleverein Musterstadt e. V.']) expect(web.withoutPayLines(t, acc, [ref]), t).toBe(t);
    expect(web.withoutPayLines('- Sort Code: 12-34-56\n- Account number: 12345678', { holder: 'X', account: '12345678', sort: '12-34-56' }, [])).toBe('');
  });
});

describe('Inhalt des Codes', () => {
  it('entspricht dem Aufbau der Norm, Betrag auf den Cent', () => {
    expect(giroText(konto, 4200, 'DEMO-0042 Anna Beispiel')).toBe(['BCD', '002', '1', 'SCT', 'COBADEFFXXX', 'Spieleverein Musterstadt e. V.', DE, 'EUR42.00', '', '', 'DEMO-0042 Anna Beispiel'].join('\n'));
    for (const [c, t] of [[1, 'EUR0.01'], [5, 'EUR0.05'], [10, 'EUR0.10'], [99, 'EUR0.99'], [100, 'EUR1.00'], [1999, 'EUR19.99'], [872700, 'EUR8727.00'], [99999999999, 'EUR999999999.99']] as const)
      expect(giroText(konto, c, 'X')!.split('\n')[7]).toBe(t);
  });
  it('jeder Betrag von 1 Cent bis 1000 Euro kommt unverändert zurück', () => {
    for (let c = 1; c <= 100000; c++) { const [e, z] = giroText(konto, c, 'X')!.split('\n')[7].slice(3).split('.'); if (z.length !== 2 || Number(e) * 100 + Number(z) !== c) throw new Error('Betrag ' + c + ' → ' + e + '.' + z); }
  });
  it('lieber kein Code als ein falscher', () => {
    for (const c of [0, -1, 12.5, NaN, Infinity, 100000000000]) expect(giroText(konto, c, 'X'), String(c)).toBeNull();
    expect(giroText(null, 100, 'X')).toBeNull();
    expect(giroText({ ...konto, iban: 'DE89370400440532013001' }, 100, 'X')).toBeNull();
    expect(giroText(konto, 100, '  ')).toBeNull();
    expect(giroText(konto, 100, 'x'.repeat(141))).toBeNull();
  });
  it('Zeilenumbrüche in Name oder Zweck verschieben keine Felder; zu lang: erst fällt der BIC weg', () => {
    const t = giroText({ ...konto, holder: 'Verein\nEUR1.00' }, 4200, 'DEMO-0042\r\nAnna')!.split('\n');
    expect(t).toHaveLength(11); expect(t[5]).toBe('Verein EUR1.00'); expect(t[7]).toBe('EUR42.00'); expect(t[10]).toBe('DEMO-0042 Anna');
    const lang = giroText({ ...konto, holder: 'Ä'.repeat(35) }, 4200, 'x'.repeat(90))!; // mit BIC 221 Bytes, ohne 210
    expect(lang.split('\n')[4]).toBe(''); expect(new TextEncoder().encode(lang).length).toBeLessThanOrEqual(213);
    expect(giroText({ ...konto, holder: 'Ä'.repeat(70) }, 4200, 'ß'.repeat(100))).toBeNull();
  });
});

describe('Bild und Text', () => {
  it('PNG: Kopf, Größe, Prüfsummen; Anhang nur mit Konto und offenem Betrag', async () => {
    const b = await qrPng(giroText(konto, 4200, 'DEMO-0042')!), v = new DataView(b.buffer);
    expect([...b.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(v.getUint32(16)).toBe(v.getUint32(20)); expect(v.getUint32(16) % 8).toBe(0);
    const img = await payImage(s, 4200, 'DEMO-0042'); expect(img!.name).toBe('QR-Code-Ueberweisung.png'); expect(img!.type).toBe('image/png');
    expect(await payImage(s, 0, 'DEMO-0042')).toBeNull(); expect(await payImage({}, 4200, 'DEMO-0042')).toBeNull();
    expect(payCard(s, 0, 'X')).toBeNull(); expect(payCard(s, 4200, 'DEMO-0042')).toMatchObject({ iban: ibanText(DE), cents: 4200, ref: 'DEMO-0042' });
  });
  it('Konto steht im Zahlungstext genau einmal', () => {
    const mit = 'Bitte an IBAN DE89 3704 0044 0532 0130 00 überweisen.';
    expect(withAccount(mit, s as any)).toBe(mit);
    expect(withAccount('Bitte bis 1. Mai.', s as any)).toBe('Bitte bis 1. Mai.\n\nEmpfänger: Spieleverein Musterstadt e. V.\nIBAN: DE89 3704 0044 0532 0130 00\nBIC: COBADEFFXXX');
    expect(withAccount('', s as any, 'en')).toMatch(/^Payee: /);
    expect(withAccount('Bar vor Ort', {} as any)).toBe('Bar vor Ort');
  });
});
