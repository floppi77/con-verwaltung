// „Wer möchte mit wem in ein Zimmer?“ – gemeinsame Texte für Anmeldeseite und Verwaltung.
// roomGroup je Person: 0 = egal, 1–6 = Zimmer A–F innerhalb der Anmeldung. Gleiche Zahl = zusammen, verschiedene Zahlen = getrennt.
import { T, tf } from './verwaltung-i18n.js';
/** „Tina“, „Tina und Max“, „Tina, Max und Lea“ */
export const nameList = names => (names.length < 2 ? names[0] || '' : names.slice(0, -1).join(', ') + ' ' + T('und') + ' ' + names[names.length - 1]);
/** „Zimmer B“ bzw. „Egal“ – nur die Aufteilung der Anmeldung, keine Zimmernummer im Haus. */
export const roomName = g => (g ? T('Zimmer') + ' ' + String.fromCharCode(64 + g) : T('Egal'));
/** „zusammen mit Max; getrennt von Lea“ – leer, wenn sich nichts ergibt. persons: alle Personen derselben Anmeldung. */
export function roomSplitText(persons, p, name) {
  if (p.stay !== 'night' || !p.roomGroup) return '';
  const others = persons.filter(x => x !== p && (x.id == null || x.id !== p.id) && x.stay === 'night' && x.roomGroup);
  const names = same => others.filter(x => (x.roomGroup === p.roomGroup) === same).map(x => name(x, persons.indexOf(x)));
  const together = names(true), apart = names(false);
  return [together.length ? tf('zusammen mit {*}', nameList(together)) : '', apart.length ? tf('getrennt von {*}', nameList(apart)) : ''].filter(Boolean).join('; ');
}
