// „Mehr“ in Listenzeilen: klappt die selteneren Knöpfe einer Zeile auf, ohne die Seite neu zu zeichnen (offene Formulare bleiben stehen).
import { T } from './verwaltung-i18n.js';

/** open: Set der offenen Zeilen (bleibt beim Neuzeichnen erhalten); label: „Mehr zu …“ für Vorlesehilfen. Liefert Knopf und Kasten. */
export function mehr(el, open, id, label, ...kids) {
  const key = 'mehr-' + id, box = el('div', { class: 'zl-more', id: key }, ...kids);
  const b = el('button', { class: 'btn btn-ghost btn-sm zl-b', type: 'button', id: key + '-b', 'aria-controls': key, 'aria-label': label,
    onclick: () => { open.has(id) ? open.delete(id) : open.add(id); sync(); } }, T('Mehr'));
  const sync = () => { box.hidden = !open.has(id); b.setAttribute('aria-expanded', String(!box.hidden)); };
  sync();
  return { b, box };
}
