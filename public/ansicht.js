// Einfache Ansicht: Das Menü zeigt anfangs nur Bereiche, die jede Con braucht. „Alles anzeigen“ holt den Rest dazu; das merkt sich das Gerät,
// für die Verwaltung einer Con und die Einstellungen gemeinsam. Versteckt ist nur der Menüpunkt: Suche, Links und Hinweise führen weiter überall hin.
import { T, pluralT } from './verwaltung-i18n.js';
const KEY = 'cv.ansicht';
/** Seltener gebrauchte Bereiche. Was ein Admin eigens einschalten muss (Rechnungen, Ausgaben), steht bewusst nicht dabei. */
const MORE = new Set(['historie', 'einladungen', 'essensabfragen', 'kochen', 'rezepte', 'schnellauswahl', 'druck', 'spiele', 'datenschutz', 'protokoll', // Verwaltung einer Con
  'sprache', 'auskunft', 'finanzamt', 'zahlungen', 'kennzahlen', 'stoerungen', 'leistung', 'archiv']); // Einstellungen
let all = (() => { try { return localStorage.getItem(KEY) === 'alles'; /* i18n-ok: Wert */ } catch { return false; } })();
/** Bereiche einer Gruppe fürs Menü. Der geöffnete bleibt immer dabei; eine Gruppe nur aus seltenen Bereichen erscheint ganz. */
export function visible(list, cur) {
  if (all) return list;
  const few = list.filter(s => !MORE.has(s.id));
  return few.length ? list.filter(s => !MORE.has(s.id) || (cur && cur.id === s.id)) : list;
}
/** Schalter unter dem Menü. hidden: Zahl der ausgeblendeten Bereiche. */
export function viewToggle(el, ico, hidden, redraw) {
  if (!all && !hidden) return null;
  return el('button', { type: 'button', class: 'vw-view', id: 'vw-all', 'aria-pressed': String(all), onclick: () => {
    all = !all; try { localStorage.setItem(KEY, all ? 'alles' /* i18n-ok: Wert */ : ''); } catch { /* privat: gilt nur für diese Seite */ }
    redraw(); document.getElementById('vw-all')?.focus({ preventScroll: true });
  } }, el('span', { class: 'ic' }, ico('liste')), el('span', null, el('b', { text: all ? T('Weniger anzeigen') : T('Alles anzeigen') }),
    el('small', { text: all ? T('nur das Wichtigste') : pluralT(hidden, 'weiterer Bereich', 'weitere Bereiche') })));
}
