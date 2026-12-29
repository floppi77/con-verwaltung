// Neue Steuer für eine Con, in der schon Geld eingegangen ist: Gilt sie auch für diese Zahlungen? Server: taxChange in src/euer.ts.
import { T, tf } from './verwaltung-i18n.js';

/** „Umsatzsteuer 2025: −11,21 €, 2026: +3,00 €.“ (leer, wenn sich nichts ändert) */
export const yearDiff = (years, money) => years.length ? tf('Die Umsatzsteuer ändert sich so: {*}.', years.map(([y, c]) => y + ': ' + (c < 0 ? '−' : '+') + money(Math.abs(c))).join(', ')) : '';
/** Rückfrage vor dem Speichern. Promise: 'all' = alle neu rechnen, 'new' = nur neue Zahlungen, null = abgebrochen. */
export function askTaxChange(el, money, { count, sum, years = [] }) {
  return new Promise(resolve => {
    let result = null;
    const pick = v => () => { result = v; d.close(); };
    const way = (id, v, title, text) => el('button', { class: 'radio-card tw-way', type: 'button', id, onclick: pick(v) }, el('span', { class: 'rf-how' }, el('b', { text: title }), el('small', { text })));
    const d = el('dialog', { class: 'pf-dlg', id: 'tax-dlg', 'aria-labelledby': 'tax-dlg-h' }, el('div', { class: 'card' },
      el('h3', { id: 'tax-dlg-h', style: 'margin:0', text: T('Gilt die neue Steuer auch für bisherige Zahlungen?') }),
      el('p', { style: 'margin:0', text: count === 1 ? tf('Für eine Anmeldung sind schon {*} eingegangen, eine Rechnung gibt es dafür noch nicht.', money(sum)) : tf('Für {*} Anmeldungen sind schon {*} eingegangen, Rechnungen gibt es dafür noch nicht.', count, money(sum)) }),
      way('tax-new', 'new' /* i18n-ok: Wert */, T('Nur für neue Zahlungen'), T('Was schon eingegangen ist, behält seine Steuer. Richtig, wenn du diese Zahlungen schon so gemeldet hast oder sich deine Steuer geändert hat.')),
      way('tax-all', 'all' /* i18n-ok: Wert */, T('Auch für bisherige Zahlungen'), [T('Die Auswertung rechnet sie neu, auch in vergangenen Jahren. Richtig, wenn die alte Einstellung falsch war.'), yearDiff(years, money)].filter(Boolean).join(' ')),
      el('p', { class: 'help', style: 'margin:0' }, T('Es geht um die Auswertung unter „Gewinn & Verlust“. Ausgestellte Rechnungen ändern sich nicht. Bist du unsicher, frag deine Steuerberatung.')),
      el('div', { class: 'pf-actions' }, el('button', { class: 'btn btn-ghost', type: 'button', onclick: pick(null) }, T('Abbrechen')))));
    d.addEventListener('close', () => { d.remove(); resolve(result); });
    document.body.append(d); d.showModal();
  });
}
