import { expect, it } from 'vitest';
// @ts-ignore – Text der Datei, vom Testwerkzeug geladen
import symbole from '../public/symbole.js?raw';

// @ts-ignore – Vite-Funktion, im Worker-Typ unbekannt
const files = import.meta.glob('../public/*.js', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const FOOD = new Set(['🥩', '🥕', '🌱']); // Kennzeichen an Rezepten, gewollt farbig

it('Jeder Bereich im Seitenmenü hat ein einfarbiges Linien-Symbol, kein buntes Emoji', () => {
  const known = new Set([...symbole.slice(symbole.indexOf('const EMOJI')).matchAll(/'([^']+)': '[a-z]+'/g)].map(m => m[1])), bunt: string[] = []; let n = 0;
  for (const [f, text] of Object.entries(files)) for (const m of text.matchAll(/\bic: '([^']+)'/g)) { if (FOOD.has(m[1])) continue; n++; if (!known.has(m[1]) && !new RegExp('\\b' + m[1] + ": '<").test(symbole)) bunt.push(f + ' ' + m[1]); }
  expect(n).toBeGreaterThan(30); expect(bunt).toEqual([]);
});
