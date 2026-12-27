// Suchwörter für „Springe zu …“: jeder Bereich hat welche, auf Deutsch und Englisch; Wörter eines ausgeschalteten Moduls zählen nicht mit.
import { expect, it } from 'vitest';
// @ts-expect-error Skript der Oberfläche ohne Typen
import { MODULE_WORDS, SECTION_WORDS, wordsFor } from '../public/suchwoerter.js';
const quellen = (import.meta as any).glob(['../public/verwaltung.js', '../public/verwaltung-*.js', '!../public/verwaltung-instanz.js', '!../public/verwaltung-finanzamt.js'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

it('jeder Bereich der Verwaltung hat deutsche und englische Suchwörter', () => {
  const ids = [...new Set(Object.values(quellen).flatMap(s => [...s.matchAll(/\bid: ?'([a-z]+)', ?(?:group: ?'[a-z]+', ?)?ic: ?'/g)].map(m => m[1])))];
  expect(ids.length).toBeGreaterThan(30);
  expect(ids.filter(id => !SECTION_WORDS[id]), 'fehlt in suchwoerter.js').toEqual([]);
  expect(Object.keys(SECTION_WORDS).filter(id => !ids.includes(id)), 'Bereich gibt es nicht').toEqual([]);
  for (const id of ids) expect(wordsFor(id).trim().split(/\s+/).length, id).toBeGreaterThan(5);
  for (const [id, w] of Object.entries(SECTION_WORDS as Record<string, any>)) if (id !== 'spiele') expect(!!w.de && !!w.en, id).toBe(true);
});
it('ausgeschaltetes Modul: seine Wörter führen nicht in einen Bereich ohne die Funktion', () => {
  expect(wordsFor('zahlung')).toContain('IBAN'); expect(wordsFor('texte')).not.toContain('IBAN'); expect(wordsFor('zahlung')).toContain('payment');
  expect(wordsFor('anmeldungen', { zahlung: false })).not.toMatch(/refund|Rückzahlung/); expect(wordsFor('anmeldungen', { zahlung: false })).toContain('waiting list');
  expect(MODULE_WORDS.zahlung).toMatch(/IBAN.*refund/);
});
