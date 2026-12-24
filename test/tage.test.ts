import { expect, it } from 'vitest';
import { stayText } from '../src/module/anmeldung/buchung';
import { daysText } from '../src/tage';
const show = (d: string) => Number(d.slice(8)) + '.' + Number(d.slice(5, 7)) + '.';
const range = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(from + 'T12:00:00Z') + i * 864e5).toISOString().slice(0, 10));

it('Tage: ab drei am Stück als Zeitraum, sonst einzeln; Lücken, Monatswechsel und Reihenfolge stimmen', () => {
  expect(daysText([], show)).toBe('');
  expect(daysText(['2027-04-21'], show)).toBe('21.4.');
  expect(daysText(['2027-04-21', '2027-04-22'], show)).toBe('21.4., 22.4.');
  expect(daysText(range('2027-04-21', 13), show)).toBe('21.4. – 3.5.');
  expect(daysText(['2027-05-02', '2027-04-30', '2027-05-01', '2027-04-21', '2027-04-22'], show)).toBe('21.4., 22.4., 30.4. – 2.5.');
  expect(daysText(range('2027-03-26', 4), show)).toBe('26.3. – 29.3.'); // Zeitumstellung dazwischen
  expect(daysText(range('2026-12-30', 4), show)).toBe('30.12. – 2.1.');
});
it('Mail „vorher → jetzt“: Tagesgast mit vielen Tagen kurz, mit ein oder zwei Tagen wie bisher', () => {
  expect(stayText({ stay: 'day', days: range('2027-04-21', 13) } as never, 'de')).toBe('Tagesgast Mi., 21.4. – Mo., 3.5.');
  expect(stayText({ stay: 'day', days: range('2027-04-21', 2) } as never, 'de')).toBe('Tagesgast am Mi., 21.4. und Do., 22.4.');
  expect(stayText({ stay: 'day', days: range('2027-04-21', 3) } as never, 'en')).toContain('Day guest Wed');
});
