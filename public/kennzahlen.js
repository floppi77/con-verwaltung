// Kennzahlen einer Con (Plan 12a): Anzeige der gesicherten Zahlen – in „Daten nach der Con“ und unter Startseite › Einstellungen › Kennzahlen.
// Nur Zahlen, keine Personen. „<3“ = eine oder zwei (könnte auf einzelne Personen schließen lassen).

import { csvBlob } from './verwaltung-tabelle.js';

const num = v => v === '<3' ? '< 3' : String(v);
const loc = () => window.CV?.locale || 'de-DE';
const dayTxt = d => new Date(d + 'T12:00:00Z').toLocaleDateString(loc(), { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });
const msTxt = ms => new Date(ms).toLocaleDateString(loc(), { day: 'numeric', month: 'numeric', year: 'numeric' });
const hours = h => (Math.round(h * 10) / 10).toLocaleString(loc());

/** Zusammenfassung der gesicherten Zahlen (beide Teile, soweit vorhanden). */
export function statsView(el, s) {
  const line = (...kids) => el('p', { style: 'margin:4px 0' }, ...kids);
  const fact = (label, v) => el('span', { class: 'kz-fact' }, el('span', { text: label }), ' ', el('b', { text: v }));
  const out = [];
  const R = s.regs, B = s.board;
  if (R) {
    out.push(el('h4', { class: 'kz-h', text: 'Anmeldung' }),
      line(fact('Teilnehmende:', String(R.persons)), fact('Übernachtung:', String(R.overnight)), fact('Tagesgäste:', String(R.dayGuests)),
        fact('Anmeldungen:', String(R.registrations)), R.roomUse !== null ? fact('Zimmer belegt:', R.roomUse + ' %') : null),
      line(el('span', { text: 'Je Tag:' }), ' ', Object.entries(R.perDay).map(([d, n]) => dayTxt(d) + ' ' + num(n)).join(' · ')),
      R.perWeek.length > 1 ? line(el('span', { text: 'Anmeldungen je Woche vor Beginn (neueste zuerst):' }), ' ', R.perWeek.map(num).join(' · ')) : null);
  }
  if (B) {
    const peak = Object.entries(B.heat).sort((a, b) => b[1] - a[1]).slice(0, 3);
    out.push(el('h4', { class: 'kz-h', text: 'Pinnwand' }),
      line(fact('Tische:', String(B.tables)), fact('mit Mitspielenden:', String(B.withPlayers)), fact('voll:', String(B.full)),
        fact('Plätze:', String(B.seats)), fact('verschiedene Spielende:', String(B.people))),
      peak.length ? line(el('span', { text: 'Stoßzeiten:' }), ' ', peak.map(([k, n]) => dayTxt(k.slice(0, 10)) + ' ' + k.slice(11) + ':00 (' + n + ')').join(' · ')) : null,
      Object.keys(B.rooms).length ? line(el('span', { text: 'Räume (Stunden):' }), ' ', Object.entries(B.rooms).map(([r, h]) => r + ' ' + hours(h)).join(' · ')) : null,
      line(fact('Warteliste eingetragen:', num(B.waitlist.joined)), fact('nachgerückt:', num(B.waitlist.promoted)), fact('längste Warteliste:', String(B.waitlist.longest))),
      B.games.length ? el('table', { class: 'kz-games' },
        el('thead', null, el('tr', null, el('th', { text: 'Spiel' }), el('th', { text: 'Partien' }), el('th', { text: 'Spielende' }), el('th', { text: 'Will ich spielen' }))),
        el('tbody', null, ...B.games.slice(0, 10).map(g => el('tr', null, el('td', { text: g.game }), el('td', { text: String(g.tables) }), el('td', { text: num(g.players) }), el('td', { text: num(g.want) }))))) : null);
  }
  out.push(el('p', { class: 'help' }, ...[s.regsMs ? 'Anmeldung gesichert am ' + msTxt(s.regsMs) + '.' : '', s.boardMs ? 'Pinnwand gesichert am ' + msTxt(s.boardMs) + '.' : '']
    .filter(Boolean).map(x => el('span', { text: x + ' ' })), el('span', { text: '„< 3“ steht für eine oder zwei – damit niemand erkennbar wird.' })));
  return el('div', { class: 'kz' }, ...out);
}

/** Kennzahlen für den Vergleich (Plan 12b): Bezeichnung und Wert je Con (null = nicht gesichert). */
const sumRooms = B => Math.round(Object.values(B.rooms).reduce((a, h) => a + h, 0) * 10) / 10;
export const COMPARE = [
  ['Teilnehmende', s => s.regs?.persons], ['Übernachtung', s => s.regs?.overnight], ['Tagesgäste', s => s.regs?.dayGuests], ['Anmeldungen', s => s.regs?.registrations],
  ['Zimmer belegt (%)', s => s.regs?.roomUse ?? null], ['Tische', s => s.board?.tables], ['davon voll', s => s.board?.full], ['Plätze belegt', s => s.board?.seats],
  ['Verschiedene Spielende', s => s.board?.people], ['Warteliste eingetragen', s => s.board?.waitlist.joined], ['Nachgerückt', s => s.board?.waitlist.promoted],
  ['Raumnutzung (Stunden)', s => s.board ? sumRooms(s.board) : null],
];
const val = v => v === undefined || v === null ? null : v;
/** Veränderung zur vorherigen Con, z. B. „+16 (+33 %)“ – nur bei echten Zahlen. */
function delta(a, b) {
  if (typeof a !== 'number' || typeof b !== 'number') return '';
  const d = Math.round((b - a) * 10) / 10, pct = a ? Math.round((b - a) / a * 100) : null;
  return (d > 0 ? '+' : '') + d.toLocaleString(loc()) + (pct !== null ? ' (' + (pct > 0 ? '+' : '') + pct + ' %)' : '');
}
/** CSV für die Planung: eine Zeile je Con, Spalten wie im Vergleich (Bezeichnungen in der Sprache der Oberfläche). */
export function compareCsv(list) {
  const tr = x => (window.CV && window.CV.t ? window.CV.t(x) : x);
  const cons = list.slice().sort((a, b) => a.firstDay.localeCompare(b.firstDay));
  return csvBlob([[tr('Con'), tr('Von'), tr('Bis'), ...COMPARE.map(([l]) => tr(l))],
    ...cons.map(s => [s.conName, s.firstDay, s.lastDay, ...COMPARE.map(([, f]) => { const v = val(f(s)); return v === null ? '' : v === '<3' ? '<3' : String(v).replace('.', ','); })])]);
}
/** Vergleich über Cons: Tabelle (älteste links), Veränderung zur vorherigen, Balken der Teilnehmenden. */
export function compareView(el, list) {
  const cons = list.slice().sort((a, b) => a.firstDay.localeCompare(b.firstDay)).slice(-6), last = cons[cons.length - 1], prev = cons[cons.length - 2];
  const year = s => s.firstDay.slice(0, 4), today = new Date().toLocaleDateString('sv-SE');
  // Noch laufende Con (Demo, oder von Hand gesichert): Zahlen sind ein Zwischenstand
  const sub = s => !s.deleted && s.lastDay >= today ? el('small', { class: 'help', text: 'läuft noch' }) : el('small', { class: 'help', text: year(s) });
  const head = el('tr', null, el('th', { text: 'Kennzahl' }), ...cons.map(s => el('th', null, s.conName, el('br'), sub(s))),
    el('th', null, 'Veränderung', el('br'), el('small', { class: 'help', text: 'zur vorherigen' })));
  const rows = COMPARE.map(([label, f]) => el('tr', null, el('td', { text: label }),
    ...cons.map(s => { const v = val(f(s)); return el('td', { class: 'num', text: v === null ? '–' : typeof v === 'number' ? v.toLocaleString(loc()) : num(v) }); }),
    el('td', { class: 'num', text: delta(val(f(prev)), val(f(last))) })));
  const max = Math.max(1, ...cons.map(s => typeof s.regs?.persons === 'number' ? s.regs.persons : 0));
  const bars = el('div', { class: 'kz-bars', role: 'img', 'aria-label': 'Teilnehmende je Con' },
    ...cons.map(s => { const n = typeof s.regs?.persons === 'number' ? s.regs.persons : 0;
      return el('div', { class: 'kz-bar' }, el('span', { class: 'kz-bar-l', text: s.conName + ' ' + year(s) }),
        el('span', { class: 'kz-bar-t' }, el('span', { class: 'kz-bar-f', style: 'width:' + Math.round(n / max * 100) + '%' })), el('b', { text: n ? String(n) : '–' })); }));
  return el('div', { class: 'kz' }, el('h4', { class: 'kz-h', text: 'Teilnehmende' }), bars,
    el('div', { class: 'kz-scroll' }, el('table', { class: 'kz-games kz-cmp' }, el('thead', null, head), el('tbody', null, ...rows))));
}

/** Startseite › Einstellungen › Kennzahlen: alle gesicherten Kennzahlen (auch gelöschter Cons), einzeln löschen. */
export function statsSection(k) {
  const { el, rootApi, toast, help } = k;
  let list = null, err = '', open = '';
  const load = () => rootApi('/api/admin/kennzahlen').then(r => { list = r.stats; err = ''; }).catch(e => { err = e.message; }).finally(() => k.render());
  function render() {
    if (!list) { if (!err) load(); return err ? el('div', { class: 'warn', role: 'alert', text: err }) : el('p', { class: 'help', text: 'Lädt …' }); }
    return el('div', { class: 'vw-sec' },
      help('Beim Löschen der Anmelde- oder Pinnwand-Daten einer Con (und vor dem Löschen der ganzen Con) sichert die App zuerst Kennzahlen – nur Zahlen, keine Namen. Sie bleiben hier, bis du sie löschst.'),
      !list.length ? el('p', { class: 'help', text: 'Noch keine Kennzahlen gesichert.' }) : null,
      list.length > 1 ? el('div', { class: 'card vw-sec' }, el('h3', { style: 'margin:0', text: 'Vergleich' }),
        el('p', { class: 'help', text: 'Die letzten sechs Cons nebeneinander, älteste links. „–“: dieser Teil wurde nicht gesichert.' }), compareView(el, list),
        el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => {
          const a = el('a', { href: URL.createObjectURL(compareCsv(list)), download: 'kennzahlen-vergleich.csv' }); document.body.append(a); a.click(); a.remove();
        } }, 'Als CSV (Excel)'))) : null,
      ...list.map(s => el('div', { class: 'card vw-sec' },
        el('h3', { style: 'margin:0' }, s.conName, ' ', el('small', { class: 'help', text: dayTxt(s.firstDay) + ' – ' + dayTxt(s.lastDay) + ' ' + s.lastDay.slice(0, 4) + (s.deleted ? ' · Con gelöscht' : '') })),
        open === s.conId ? statsView(el, s) : null,
        el('div', { class: 'actions' },
          el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: () => { open = open === s.conId ? '' : s.conId; k.render(); } }, open === s.conId ? 'Zuklappen' : 'Ansehen'),
          el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: async () => {
            if (!confirm('Kennzahlen von „' + s.conName + '“ löschen? Das lässt sich nicht rückgängig machen.')) return;
            try { list = (await rootApi('/api/admin/kennzahlen/loeschen', { conId: s.conId })).stats; toast('Kennzahlen gelöscht.'); k.render(); } catch (e) { toast(e.message, 6000); }
          } }, 'Löschen')))));
  }
  return { id: 'kennzahlen', ic: '📊', title: 'Kennzahlen', sub: 'Gesicherte Zahlen vergangener Cons', render };
}
