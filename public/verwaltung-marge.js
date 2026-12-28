// Rechnungen › Abrechnung der Marge (nur Admins, nur bei „Nur die Marge versteuern“): geplante und tatsächliche Einkaufskosten im Vergleich. Zahlen: src/marge.ts.
import { T, tf } from './verwaltung-i18n.js';
import { rateText } from './steuer.js';

/** o: { el, help, foldCard, money, data: Antwort von orga/rechnungen/marge } */
export function margeCard({ el, help, foldCard, money, data }) {
  const r = data?.report; if (!r) return null;
  const line = (label, key, strong) => el('tr', { class: strong ? 'mg-sum' : null }, el('th', { scope: 'row', text: label }), el('td', { text: money(r.plan[key]) }), el('td', { text: r.real ? money(r.real[key]) : '–' }));
  const people = r.guests === 1 ? T('1 Übernachtungsgast') : tf('{*} Übernachtungsgäste', r.guests), diff = r.real ? r.real.tax - r.plan.tax : 0;
  const warn = text => el('div', { class: 'warn', text });
  const save = () => { const a = el('a', { href: URL.createObjectURL(new Blob([data.csv], { type: 'text/csv' })), download: data.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); };
  return foldCard('inv-marge', el('h3', { text: T('Abrechnung der Marge') }), r.guests ? people + ' · ' + tf('{*} Umsatzsteuer', money((r.real || r.plan).tax)) : T('noch keine Übernachtungsgäste'), { open: false },
    help(T('Zählt alle zugesagten Anmeldungen mit Übernachtung, zum vereinbarten Preis und je Person einzeln. Ein Verlust bei einer Person mindert die Marge der anderen nicht.')),
    !r.guests ? null : el('table', { class: 'mg' }, el('thead', null, el('tr', null, el('td'), el('th', { scope: 'col', text: T('Geplant') }), el('th', { scope: 'col', text: T('Tatsächlich') }))),
      el('tbody', null, line(T('Preis der Reiseleistung'), 'price'), line(T('Einkauf'), 'cost'), line(T('Marge'), 'margin'), line(T('davon ohne Steuer'), 'base'), line(tf('davon Umsatzsteuer ({*})', rateText(r.rate, window.CV?.lang === 'en')), 'tax', true))),
    r.guests && r.noCost ? warn(tf(r.noCost === 1 ? 'Bei {*} Person fehlen Einkaufskosten. Dort zählt der ganze Preis als Marge.' : 'Bei {*} Personen fehlen Einkaufskosten. Dort zählt der ganze Preis als Marge.', r.noCost)) : null,
    r.otherInvoices ? warn(tf(r.otherInvoices === 1 ? '{*} Rechnung ist mit einer anderen Steuerart ausgestellt. Bitte prüfen und bei Bedarf stornieren.' : '{*} Rechnungen sind mit einer anderen Steuerart ausgestellt. Bitte prüfen und bei Bedarf stornieren.', r.otherInvoices)) : null,
    !r.guests ? null : help(!r.real ? T('„Tatsächlich“ füllt sich, sobald du unter „Ausgaben“ Rechnungen als „für Übernachtungsgäste eingekauft“ erfasst.') : T('„Tatsächlich“ verteilt die eingekauften Ausgaben im Verhältnis der geplanten Kosten auf alle Übernachtungsgäste. Vollständig ist es erst, wenn alle Rechnungen für Unterkunft und Essen erfasst sind.')),
    r.real && diff ? help(diff > 0 ? tf('Gegenüber der Planung fallen {*} mehr Umsatzsteuer an. Rechnung und Gewinnrechnung bleiben bei den geplanten Kosten. Den Unterschied meldest du in der Regel nachträglich.', money(diff)) : tf('Gegenüber der Planung fallen {*} weniger Umsatzsteuer an. Rechnung und Gewinnrechnung bleiben bei den geplanten Kosten. Den Unterschied meldest du in der Regel nachträglich.', money(-diff))) : null,
    r.boughtOpen ? help(tf('Davon sind {*} noch nicht bezahlt.', money(r.boughtOpen))) : null,
    r.open ? help(tf('Von Teilnehmenden stehen noch {*} aus.', money(r.open))) : null,
    r.kept ? help(tf('Nach Stornierungen einbehalten: {*}. Das zählt hier nicht mit, weil es in der Regel keine Reiseleistung ist. Bitte steuerlich klären.', money(r.kept))) : null,
    help(T('Die Tabelle zeigt jede Anmeldung einzeln. Sie liegt auch in den Daten fürs Finanzamt. Die Aufzeichnung ist vorgeschrieben.')),
    el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft', type: 'button', id: 'mg-csv', onclick: save }, T('Abrechnung herunterladen (CSV)'))));
}
