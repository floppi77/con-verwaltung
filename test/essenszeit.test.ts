import { describe, expect, it } from 'vitest';
// @ts-ignore – JavaScript-Modul der Oberfläche ohne Typen
import { joinSpan, spanError, splitSpan } from '../public/essenszeit.js';
import { mealSpan } from '../src/module/pinnwand/programm';

describe('Essensplan: Beginn und Ende', () => {
  it('liest bisherige Schreibweisen in zwei Zeitfelder', () => {
    expect(splitSpan('12:00–13:30')).toEqual({ from: '12:00', to: '13:30' });
    expect(splitSpan('8.00 bis 10.00 Uhr')).toEqual({ from: '08:00', to: '10:00' });
    expect(splitSpan('8-10 Uhr')).toEqual({ from: '08:00', to: '10:00' });
    expect(splitSpan('6:00–7:30 PM')).toEqual({ from: '18:00', to: '19:30' });
    expect(splitSpan('12:30')).toEqual({ from: '12:30', to: '' });
    expect(splitSpan('')).toEqual({ from: '', to: '' });
  });
  it('lässt Text ohne Uhrzeit stehen, statt ihn zu verschlucken', () => {
    for (const t of ['nach dem Turnier', 'ab 18 Uhr', '25:00–26:00', '12:00–13:30, Nachschlag ab 14']) expect(splitSpan(t)).toBeNull();
    expect(spanError('nach dem Turnier')).toBe('');
  });
  it('meldet fehlenden Beginn und vertauschte Zeiten', () => {
    expect(spanError(joinSpan('', '13:30'))).toBe('from');
    expect(spanError(joinSpan('13:30', '12:00'))).toBe('order');
    expect(spanError(joinSpan('12:00', '12:00'))).toBe('order');
    expect(spanError(joinSpan('12:00', '13:30'))).toBe('');
    expect(spanError(joinSpan('12:00', ''))).toBe('');
  });
  it('speichert so, dass „Mein Plan“ und Kalender von–bis kennen', () => {
    const s = mealSpan('2027-11-26', joinSpan('12:00', '13:30'), 'Europe/Berlin')!;
    expect([s.point, (s.e - s.s) / 60e3]).toEqual([false, 90]);
  });
});
