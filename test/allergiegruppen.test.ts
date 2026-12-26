import { expect, it } from 'vitest';
// @ts-expect-error Browser-Modul ohne Typen
import { groupAllergies, groupsOf } from '../public/allergiegruppen.js';

const keys = (t: string) => [...groupsOf(t).keys()];
it('Allergiegruppen: gleiche Allergien zusammen, Ähnliches getrennt, nichts geht verloren', () => {
  for (const t of ['Nüsse', 'Erdnüsse', 'Erdnuss', 'Walnuss', 'WALNÜSSE', 'Haselnuss', 'Nussallergie', 'Mandeln', 'Schalenfrüchte', 'peanuts', 'tree nuts', 'Cashewkerne', 'Reagiere sehr stark auf alle Nüsse']) expect([t, keys(t)]).toEqual([t, ['nuss']]);
  for (const t of ['Muskatnuss', 'Kokosnuss', 'Butternut', 'coconut']) expect([t, keys(t)]).toEqual([t, ['=' + t.toLowerCase()]]);
  for (const t of ['Laktose', 'laktoseintolerant', 'Milcheiweiß', 'lactose']) expect([t, keys(t)]).toEqual([t, ['milch']]);
  expect(keys('Kokosmilch')).toEqual(['=kokosmilch']); expect(keys('Buchweizen')).toEqual(['=buchweizen']);
  for (const t of ['Gluten', 'Zöliakie', 'Weizen', 'coeliac']) expect([t, keys(t)]).toEqual([t, ['gluten']]);
  for (const t of ['Ei', 'Eier', 'Hühnereiweiß', 'eggs']) expect([t, keys(t)]).toEqual([t, ['ei']]);
  expect(keys('Reis')).toEqual(['=reis']); expect(keys('Tintenfisch')).toEqual(['meer']); expect(keys('shellfish')).toEqual(['meer']); expect(keys('Fisch')).toEqual(['fisch']);
  expect(keys('Erdnuss, Laktose und Kiwi')).toEqual(['nuss', 'milch', '=kiwi']);
  expect(keys('Nüsse, außerdem vertrage ich gar keine rohen Zwiebeln')).toEqual(['nuss', 'sonst']); // ganzer Satz: „Weitere Angaben“
  // Andere Trennungen: die zweite Allergie darf nicht verschwinden
  for (const t of ['Nüsse oder Kiwi', 'Nüsse. Kiwi', 'Nüsse | Kiwi', 'nuts or kiwi', 'Nüsse sowie Kiwi', 'Keine bekannt. Nur Erdnüsse oder Kiwi']) expect([t, keys(t)]).toEqual([t, ['nuss', '=kiwi']]);
  expect(keys('evtl. Nüsse')).toEqual(['nuss']); expect(keys('Nüsse oder so')).toEqual(['nuss']); expect(keys('Nüsse (auch Kirsche, Apfel)')).toEqual(['nuss', '=apfel']);
  expect(keys('???')).toEqual(['=']);
  const g = groupAllergies([{ name: 'A', who: '1', text: 'Erdnuss' }, { name: 'B', who: '2', text: 'Walnuss, kiwi' }, { name: 'B.', who: '2', text: 'Nüsse' }, { name: 'C', who: '3', text: 'Kiwi!' }, { name: 'D', who: '4', text: 'bitte vorher kurz mit mir sprechen' }]);
  expect(g.map((x: any) => [x.key, x.n, x.items.length])).toEqual([['=kiwi', 2, 2], ['nuss', 2, 3], ['sonst', 1, 1]]); // Person mit zwei Angaben zählt einmal
});
