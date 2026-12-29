import { expect, it } from 'vitest';
// @ts-ignore – reines JavaScript-Modul der Oberfläche
import { centsIn } from '../public/betrag.js';

it('Beträge aus Eingabefeldern: ganze Cent, deutsche und englische Schreibweise', () => {
  for (const [t, c] of [['', 0], ['0', 0], ['12', 1200], ['12,5', 1250], ['12,50', 1250], ['12.50', 1250], [' 1 000,05 ', 100005], ['1.000,50', 100050], ['1,000.50', 100050], ['1.000', 100000], ['007', 700], ['12,50 €', 1250], ['0,29', 29], ['1,15', 115], ['99999,99', 9999999]] as const)
    expect([t, centsIn(t, { symbol: '€' })]).toEqual([t, c]);
  expect(centsIn('1,000', { lang: 'en' })).toBe(100000); expect(centsIn('£1,234.56', { lang: 'en', symbol: '£' })).toBe(123456);
});
it('Nicht eindeutig oder ungültig: nachfragen statt falsch buchen', () => {
  for (const t of ['1,000', '12,345', '-5', '+5', '1e3', 'abc', '12,', ',50', '1.00.000', '12,50,00', '100000', '٣', 'NaN', '0x10', '1€2', '€', '12 34,56', '1 2,34', '1 2 3', '0.125', '0,125', '01.234', '12\n34', '12,50 € 3', '€€5']) expect([t, centsIn(t)]).toEqual([t, null]);
  for (const t of ['1.000', '0,125', '0.125', '01,234', '1€2']) expect([t, centsIn(t, { lang: 'en', symbol: '€' })]).toEqual([t, null]);
  for (const t of ['1€2', '€', '1 2 €', '€1€']) expect([t, centsIn(t, { symbol: '€' })]).toEqual([t, null]);
});
it('Jeder Betrag bis 1.000 € kommt in jeder Schreibweise auf den Cent genau zurück', () => {
  for (let c = 0; c <= 100000; c += 7) { const e = Math.floor(c / 100), r = String(c % 100).padStart(2, '0'); expect(centsIn(e + ',' + r)).toBe(c); expect(centsIn(e + '.' + r)).toBe(c); }
});
