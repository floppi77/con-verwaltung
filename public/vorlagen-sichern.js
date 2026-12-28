// „Als Vorlage sichern“: Name abfragen und bei gleichem Namen ausdrücklich nachfragen. Von der Startseite und von Con › Vorlagen genutzt.
import { T, tf } from './verwaltung-i18n.js';

const norm = s => s.trim().replace(/\s+/g, ' ').toLowerCase();
/** load: liefert die gesicherten Vorlagen, save(name): sichert. Ergebnis null = abgebrochen. */
export async function saveAsTemplate({ conName, load, save, toast }) {
  const name = prompt(T('Name der Vorlage:'), conName);
  if (!name || !name.trim()) return null;
  const same = ((await load()).templates || []).find(t => norm(t.name) === norm(name));
  if (same && !confirm(tf('Die Vorlage „{*}“ gibt es schon. Mit dem jetzigen Stand überschreiben?', same.name))) return null;
  const r = await save(name.trim());
  toast(r.replaced ? T('Vorlage aktualisiert.') : T('Als Vorlage gesichert.'));
  return r;
}
