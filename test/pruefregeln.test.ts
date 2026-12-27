import { describe, expect, it } from 'vitest';
// @ts-expect-error – Browser-Modul ohne Typen
import { conProblems, regProblems } from '../public/pruefregeln.js';
import { defaultRegSettings, regSettingsInput } from '../src/module/anmeldung/registration';
import { conInput } from '../src/validate';

/* Die Verwaltung prüft schon beim Eingeben (public/pruefregeln.js). Beide Seiten müssen dasselbe ablehnen – mit demselben Satz. */
type P = { key: string; text: string; args?: unknown[]; missing?: boolean };
const satz = (p: P) => (p.args || []).reduce<string>((t, a) => t.replace('{*}', String(a)), p.text);
const fehler = (fn: () => unknown) => { try { fn(); return ''; } catch (e) { return (e as Error).message; } };

const con = { slug: 'test', name: 'Test', first_day: '2027-11-25', last_day: '2027-11-28', start_time: '14:00', end_time: '12:00', time_zone: 'Europe/Berlin', settings: '{}' } as any;
const basis = { ...defaultRegSettings(con), opensAt: '2027-05-01 10:00', closesAt: '2027-10-01 10:00' } as any;

describe('Eingaberegeln der Verwaltung', () => {
  const faelle: [string, Record<string, unknown>, string][] = [
    ['alles in Ordnung', {}, ''],
    ['Schluss vor Beginn', { closesAt: '2027-04-01 10:00' }, 'closesAt'],
    ['Schluss gleich Beginn', { closesAt: '2027-05-01 10:00' }, 'closesAt'],
    ['für alle nach Anmeldeschluss', { access: 'phase', publicFrom: '2027-10-02 10:00' }, 'publicFrom'],
    ['für alle gleich Anmeldeschluss', { access: 'phase', publicFrom: '2027-10-01 10:00' }, 'publicFrom'],
    ['für alle vor „Offen ab“', { access: 'phase', publicFrom: '2027-04-30 10:00' }, 'publicFrom'],
    ['für alle fehlt', { access: 'phase', publicFrom: '' }, 'publicFrom'],
    ['für alle passt', { access: 'phase', publicFrom: '2027-06-01 10:00' }, ''],
    ['kostenlos stornieren nach „Ändern bis“', { editUntil: '2027-09-01 10:00', freeCancelUntil: '2027-09-02 10:00' }, 'freeCancelUntil'],
    ['kostenlos stornieren nach Anmeldeschluss', { freeCancelUntil: '2027-10-02 10:00' }, 'freeCancelUntil'],
    ['kostenlos stornieren nach Con-Beginn', { closesAt: '', freeCancelUntil: '2027-11-26 10:00' }, 'freeCancelUntil'],
    ['Tagesgäste mit Komma', { maxDayGuests: 1.5 }, 'maxDayGuests'],
    ['Tagesgäste zu viele', { maxDayGuests: 5001 }, 'maxDayGuests'],
    ['Warteliste negativ', { maxWaitlist: -1 }, 'maxWaitlist'],
    ['Warteliste 0', { maxWaitlist: 0 }, ''],
    ['weder Tag noch Nacht', { dayGuests: false, overnight: false }, 'stay'],
    ['Tarif ohne Name', { tariffs: [{ label: ' ', kind: 'fixed', per: 'unit', amount: 500 }] }, 'tariff:0:label'],
    ['Tarif doppelt', { tariffs: [{ label: 'Kind', kind: 'fixed', per: 'unit', amount: 500 }, { label: 'kind', kind: 'fixed', per: 'unit', amount: 500 }] }, 'tariff:1:label'],
    ['Tarif 120 %', { tariffs: [{ label: 'Kind', kind: 'percent', per: 'unit', amount: 120 }] }, 'tariff:0:amount'],
    ['Tarif ohne Betrag', { tariffs: [{ label: 'Kind', kind: 'fixed', per: 'unit', amount: 0 }] }, 'tariff:0:amount'],
    ['Konto passt', { payHolder: 'V', payIban: 'CH93 0076 2011 6238 5295 7' }, ''],
    ['QR-IBAN', { payHolder: 'V', payIban: 'CH44 3199 9123 0008 8901 2' }, 'payIban'],
    ['Sort Code zu lang', { payHolder: 'V', paySort: '1234567', payAccount: '12345678' }, 'paySort'],
    ['Routingnummer mit falscher Prüfsumme', { payHolder: 'V', payRouting: '021000022', payAccount: '12345678' }, 'payRouting'],
    ['Kontonummer mit Buchstaben', { payHolder: 'V', paySort: '123456', payAccount: '12a45678' }, 'payAccount'],
    ['Kontonummer ohne Sort Code', { payHolder: 'V', payAccount: '12345678' }, 'paySort'],
    ['Sort Code ohne Kontonummer', { payHolder: 'V', paySort: '12-34-56' }, 'payAccount'],
    ['Kontonummer ohne Inhaber', { paySort: '12-34-56', payAccount: '12345678' }, 'payHolder'],
    ['Sales Tax 8,875 %', { salesTax: '8,875' }, ''],
    ['Sales Tax 30 %', { salesTax: '30' }, 'salesTax'],
    ['Sales Tax mit Text', { salesTax: 'viel' }, 'salesTax'],
  ];
  it.each(faelle)('Anmeldung: %s – Browser und Server sagen dasselbe', (_name, change, key) => {
    const s = { ...basis, ...change }, list: P[] = regProblems(s, { begin: '2027-11-25 14:00' });
    expect(list.map(p => p.key)).toEqual(key ? [key] : []);
    const server = fehler(() => regSettingsInput(s, con, basis));
    if (change.tariffs && key === 'tariff:1:label') expect(server).toContain('gibt es zweimal');
    else expect(server).toBe(key ? satz(list[0]) : '');
  });

  const c = { slug: 'test', name: 'Test', subtitle: '', place: '', firstDay: '2027-11-25', lastDay: '2027-11-28', startTime: '14:00', endTime: '12:00' };
  it.each([
    ['alles in Ordnung', {}, ''],
    ['Ende vor Anfang', { lastDay: '2027-11-24' }, 'lastDay'],
    ['zu lang', { lastDay: '2027-12-12' }, 'lastDay'],
    ['ein Tag, Ende vor Beginn', { lastDay: '2027-11-25' }, 'endTime'],
    ['ohne Namen', { name: ' ' }, 'name'],
    ['ohne ersten Tag', { firstDay: '' }, 'firstDay'],
    ['ohne Uhrzeit', { endTime: '' }, 'endTime'],
    ['sieben Zeilen Ort', { place: '1\n2\n3\n4\n5\n6\n7' }, 'place'],
  ] as [string, Record<string, unknown>, string][])('Con: %s', (_name, change, key) => {
    const d = { ...c, ...change }, list: P[] = conProblems(d);
    expect(list.map(p => p.key)).toEqual(key ? [key] : []);
    expect(fehler(() => conInput(d))).toBe(key ? satz(list[0]) : '');
  });
  it('Jahreszahl wird noch getippt: keine Meldung', () => {
    expect(regProblems({ ...basis, access: 'phase', publicFrom: '0002-06-01 10:00' }, {})).toEqual([]);
    expect(conProblems({ ...c, lastDay: '0202-11-28' })).toEqual([]);
  });
  it('„Tische eröffnen ab“, Bilder und eigene Felder', () => {
    const keys = (d: object) => conProblems({ ...c, ...d }).map((p: P) => p.key + (p.missing ? '?' : ''));
    expect(keys({ tablesFrom: '2027-11-28 12:00' })).toEqual(['tablesFrom']);
    expect(keys({ tablesFrom: '2027-11-28 11:59' })).toEqual([]);
    expect(keys({ logoUrl: 'http://bild.de/x.png' })).toEqual(['logoUrl']);
    expect(keys({ logoUrl: 'https:/' })).toEqual(['logoUrl?']); // wird gerade getippt
    expect(keys({ tableFields: { extra2: { on: true, label: ' ' } } })).toEqual(['extra2?']);
  });
});
