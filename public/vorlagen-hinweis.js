// Hinweis zu allen Textvorlagen (Datenschutz, Impressum): Vorschlag, keine Rechtsberatung. Gilt für jedes Land.
// Drei Stellen: sichtbar am Feld (templateNote), vor dem Einfügen zu bestätigen (askTemplate) und als erste Zeile im eingefügten
// Text (templateMark). Die Zeile steht in [eckigen Klammern]: So zählt sie als offene Stelle, bis der Veranstalter sie selbst löscht.
import { T } from './verwaltung-i18n.js';
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
  return n;
}
export const templateMark = () => '[' + T('Vorlage, keine Rechtsberatung: Bitte den ganzen Text vor der Nutzung prüfen oder fachlich prüfen lassen und danach diese Zeile löschen.') + ']\n\n';
/** Vorlagentext für das Land der Instanz in der Sprache der Oberfläche. Ohne deutsche Fassung (GB, USA) gilt die englische. */
export function templateFor(byLand, de, en, english = x => x) {
  const own = byLand[window.CV_LAND], lang = window.CV?.lang === 'en' ? 'en' : 'de';
  return own ? (lang === 'de' && own.de) || english(own.en) : lang === 'en' ? en : de;
}
const abroad = () => !!window.CV_LAND && window.CV_LAND !== 'DE';
const noteText = () => (abroad() ? T('⚖️ Diese Fassung für euer Land ist ein Entwurf und nicht rechtlich geprüft.') + ' ' : '') + T('Die Vorlage ist ein unverbindlicher Vorschlag. Ob sie für eure Veranstaltung und euer Land vollständig und richtig ist, müsst ihr als Veranstalter vor der Nutzung selbst prüfen oder fachlich prüfen lassen. Für den veröffentlichten Text seid ihr verantwortlich.');
export const templateNote = () => el('div', { class: 'note tpl-note' }, el('b', { text: T('Vorlage, keine Rechtsberatung') }), el('div', { text: noteText() }));

/** Vor dem Einfügen bestätigen. replaces: Text, was mit dem bisherigen Inhalt passiert (leer = Feld war leer). Promise<boolean>. */
export function askTemplate(title, replaces) {
  return new Promise(resolve => {
    let result = false;
    const ok = el('button', { class: 'btn btn-primary', type: 'button', disabled: true, onclick: () => { result = true; d.close(); } }, T('Vorlage einfügen'));
    const d = el('dialog', { class: 'pf-dlg', id: 'tpl-dlg', 'aria-label': title },
      el('div', { class: 'card' },
        el('h3', { text: title, style: 'margin:0 0 8px' }), templateNote(),
        replaces ? el('p', { class: 'help', style: 'margin:0', text: replaces }) : null,
        el('label', { class: 'pf-confirm' }, el('input', { type: 'checkbox', onchange: e => { ok.disabled = !e.target.checked; } }),
          el('span', { text: T('Verstanden: Ich prüfe den Text vor der Nutzung oder lasse ihn prüfen.') })),
        el('div', { class: 'pf-actions' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => d.close() }, T('Abbrechen')), ok)));
    d.addEventListener('close', () => { d.remove(); resolve(result); });
    document.body.append(d); d.showModal();
  });
}
