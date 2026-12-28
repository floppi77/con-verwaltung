import { describe, expect, it } from 'vitest';
// @ts-ignore – JavaScript-Modul der Oberfläche ohne Typen
import { dayRuns, mealGroups, mealTime, upcoming } from '../public/verwaltung-druck.js';

const D = ['2027-11-26', '2027-11-27', '2027-11-28'];
const all = Object.fromEntries(D.map(d => [d, ['fruehstueck', 'mittag', 'abend']]));

describe('Aushang ohne QR-Code', () => {
  it('fasst aufeinanderfolgende Tage zusammen, auch über den Monatswechsel', () => {
    expect(dayRuns(D)).toEqual([[D[0], D[2]]]);
    expect(dayRuns(['2027-12-01', '2027-11-30', '2027-12-03'])).toEqual([['2027-11-30', '2027-12-01'], ['2027-12-03', '2027-12-03']]);
    expect(dayRuns([])).toEqual([]);
  });
  it('zeigt Essenszeiten einheitlich und lässt Angaben ohne Uhrzeit weg', () => {
    expect(mealTime('8-10 Uhr')).toBe('08:00–10:00');
    expect(mealTime('12:30')).toBe('12:30');
    expect(mealTime('ab 18 Uhr')).toBe('ab 18 Uhr');
    expect(mealTime('nach dem Turnier')).toBe('');
    expect(mealTime(undefined)).toBe('');
  });
  it('fasst gleiche Zeiten je Mahlzeit zusammen, nur angebotene zählen', () => {
    const essen = { [D[0]]: { fruehstueck: '08:30–10:00', abend: '18–20 Uhr' }, [D[1]]: { fruehstueck: '08:30–10:00', mittag: 'wird angesagt' }, [D[2]]: { fruehstueck: '09:00–11:00', abend: '18:00–20:00' } };
    expect(mealGroups(essen, { ...all, [D[1]]: ['fruehstueck', 'mittag'] }, D)).toEqual([
      { meal: 'fruehstueck', times: [{ time: '08:30–10:00', dates: [D[0], D[1]] }, { time: '09:00–11:00', dates: [D[2]] }] },
      { meal: 'abend', times: [{ time: '18:00–20:00', dates: [D[0], D[2]] }] },
    ]);
    expect(mealGroups(essen, {}, D)).toEqual([]);
    expect(mealGroups(undefined, null, D)).toEqual([]);
  });
  it('wählt Programmpunkte: vor der Con alle, während der Con nur kommende', () => {
    const items = [{ title: 'b', startMs: 300 }, { title: 'a', startMs: 200 }];
    const names = (now: number) => upcoming(items, 100, now).map((p: { title: string }) => p.title);
    expect(names(50)).toEqual(['a', 'b']);
    expect(names(250)).toEqual(['b']);
    expect(names(400)).toEqual([]);
    expect(upcoming(undefined, 100, 0)).toEqual([]);
  });
});
