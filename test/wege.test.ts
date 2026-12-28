import { expect, it } from 'vitest';
// @ts-ignore – reines JavaScript-Modul (auch im Browser)
import { splitPaths } from '../public/wege.js';

const P = [['Anmeldung einrichten › Texte', '#texte'], ['Anmeldung einrichten › Texte › Info', '#info'], ['Con › Module', '#module'], ['Participants › registrations', '#anmeldungen']];
it('macht Wegangaben zu Links und lässt den übrigen Text stehen', () => {
  expect(splitPaths('Es fehlt etwas (Anmeldung einrichten › Texte).', P)).toEqual(['Es fehlt etwas (', { text: 'Anmeldung einrichten › Texte', href: '#texte' }, ').']);
  expect(splitPaths('Con › Module', P)).toEqual([{ text: 'Con › Module', href: '#module' }]);
  expect(splitPaths('Under Participants › Registrations you', P)[1]).toEqual({ text: 'Participants › Registrations', href: '#anmeldungen' });
});
it('nimmt den längsten Weg und trifft nur ganze Wörter', () => {
  expect(splitPaths('Anmeldung einrichten › Texte › Info', P)).toEqual([{ text: 'Anmeldung einrichten › Texte › Info', href: '#info' }]);
  for (const s of ['MeineCon › Module', 'Con › Modulen', 'ohne Weg', '', 'Fremd › Ziel']) expect(splitPaths(s, P).join('')).toBe(s);
  expect(splitPaths(null, P)).toEqual(['']);
});
