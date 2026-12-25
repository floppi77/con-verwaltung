import { expect, it } from 'vitest';
import type { ConRow } from '../src/con';
import { fillText, purgeTexts } from '../src/textvars';
// @ts-expect-error – gebaute Browser-Datei ohne Typen
import { DATENSCHUTZ_VORLAGE, DATENSCHUTZ_VORLAGE_EN } from '../public/datenschutz-vorlage.js';

/* Löschfristen-Platzhalter: Termin aus „automatisch löschen“, leer ohne Automatik. */
const con = (autoPurge: Record<string, number>, last_day = '2027-11-28') => ({ id: 'x', slug: 'x', name: 'Con', subtitle: '', first_day: '2027-11-25', last_day,
  start_time: '15:00', end_time: '14:00', time_zone: 'Europe/Berlin', status: 'active', settings: JSON.stringify({ autoPurge }), rev: 1 }) as ConRow;

it('setzt den Termin nach dem letzten Con-Tag ein', () => {
  const v = purgeTexts(con({ sensitive: 3, regs: 90, board: 1 }));
  expect(v['Löschung sensible Daten']).toBe('3 Tage nach der Con (am 1. Dezember 2027)');
  expect(v['Löschung Anmeldedaten']).toBe('90 Tage nach der Con (am 26. Februar 2028)');
  expect(v['Löschung Pinnwand']).toBe('1 Tag nach der Con (am 29. November 2027)');
  expect(v['Löschung Nachrichten']).toBe('nach der Con von Hand, sobald wir sie nicht mehr brauchen');
  expect(purgeTexts(con({ messages: 14 }), 'en')['Löschung Nachrichten']).toBe('14 days after the con (on 12 December 2027)');
  expect(purgeTexts(con({ sensitive: 5 }))['Löschung sensible Daten']).toBe('nach der Con von Hand, sobald wir sie nicht mehr brauchen'); // keine angebotene Frist
});

it('die Vorlage nutzt alle vier Platzhalter', () => {
  const out = fillText(DATENSCHUTZ_VORLAGE, purgeTexts(con({ sensitive: 3, messages: 14, regs: 90, board: 90 })));
  expect(out).toContain('löschen wir 3 Tage nach der Con (am 1. Dezember 2027); die Con endet am');
  expect(out).toContain('Push-Abos löschen wir 14 Tage nach der Con (am 12. Dezember 2027).');
  expect(out).not.toMatch(/\{Löschung/);
});

it('die englische Vorlage hat dieselben Platzhalter wie die deutsche', () => {
  const keys = (t: string) => [...new Set(t.match(/\{[^{}\n]+\}/g))].sort();
  expect(keys(DATENSCHUTZ_VORLAGE_EN)).toEqual(keys(DATENSCHUTZ_VORLAGE));
  expect(DATENSCHUTZ_VORLAGE_EN.startsWith('Privacy notice for registration')).toBe(true);
  const out = fillText(DATENSCHUTZ_VORLAGE_EN, purgeTexts(con({ sensitive: 3, messages: 14, regs: 90, board: 90 }), 'en'));
  expect(out).toContain('is deleted 3 days after the con (on 1 December 2027); the con ends on');
  expect(out).not.toMatch(/\{Löschung/);
});
