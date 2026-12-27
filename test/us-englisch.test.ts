// Land USA: Die englischen Texte erscheinen in amerikanischer Schreibweise, Texte von Menschen bleiben unberührt.
import { describe, expect, it } from 'vitest';
import EN from '../src/i18n/en.json';
import { runWithLand } from '../src/land';
import { t, tf } from '../src/i18n/i18n';
// @ts-ignore – reines JavaScript-Modul
import { toUS, usDictionary } from '../public/us-englisch.js';

describe('Amerikanische Schreibweise', () => {
  it('Wörter, Groß- und Kleinschreibung, Beugung', () => {
    for (const [gb, us] of [['The organisers recognise it', 'The organizers recognize it'], ['Organiser link', 'Organizer link'], ['Programme and programmes', 'Program and programs'], ['Colours: grey', 'Colors: gray'], ['cancelled, cancelling, cancellation', 'canceled, canceling, cancellation'],
      ['Tick the box, untick it, the tick is saved, ticked', 'Check the box, uncheck it, the check mark is saved, checked'], ['Licence', 'License'], ['Package holiday', 'Travel package'], ['favourite', 'favorite'], ['Postcode City', 'ZIP code City'], ['Zelle or cheque', 'Zelle or check']]) expect(toUS(gb)).toBe(us);
  });
  it('Platzhalter, Adressen, Marken und ähnliche Wörter bleiben', () => {
    for (const x of ['{Organisers} {1}', 'https://example.org/organisers/colour', '<b class="colour">x</b>', 'promise, exercise, otherwise, advise, precise, raise', 'ticket, sticker, stick', 'our hour, four, tour', 'programmed']) expect(toUS(x)).toBe(x);
  });
  it('ganzes Wörterbuch: gleiche Schlüssel, gleiche Lücken, keine britischen Reste', () => {
    const us = usDictionary(EN) as Record<string, string>, slots = (s: string) => (s.match(/\{[^}]*\}/g) || []).join();
    expect(Object.keys(us)).toEqual(Object.keys(EN));
    for (const [k, v] of Object.entries(EN as Record<string, string>)) { expect(slots(us[k]), k).toBe(slots(v)); expect(us[k].replace(/\{[^}]*\}/g, ''), k).not.toMatch(/\b(organis(e|ing|ation)|recognis|programmes?\b|colour|favourite|cancelled|ticked)/i); }
  });
  it('nur mit Land USA, je Anfrage getrennt; Namen bleiben', () => {
    const de = Object.keys(EN).find(k => /\borganisers\b/.test((EN as Record<string, string>)[k]) && !/\{/.test(k))!;
    expect(runWithLand('GB', () => t(de, 'en'))).toContain('organisers'); expect(runWithLand('US', () => t(de, 'en'))).toContain('organizers'); expect(runWithLand('DE', () => t(de, 'en'))).toContain('organisers'); expect(runWithLand('US', () => t(de, 'de'))).toBe(de);
    const key = Object.keys(EN).find(k => /\{\*\}/.test(k) && /colour|organis/i.test((EN as Record<string, string>)[k]) && (k.match(/\{\*\}/g) || []).length === 1)!;
    expect(runWithLand('US', () => tf(key, 'en', 'Colour Organisers Club'))).toContain('Colour Organisers Club');
  });
});
