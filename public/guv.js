// Gewinn- und Verlustrechnung: gemeinsame Ansicht für „Ausgaben“ (eine Con) und die App-Einstellungen (alle Cons eines Jahres).
// Aufbau: Ergebnis groß oben mit zwei Balken im Vergleich, darunter Einnahmen und Ausgaben nebeneinander (Handy: untereinander), dann je Con bzw. Ausblick.
import { T, tf } from './verwaltung-i18n.js';
import { ico } from './symbole.js';

export const categories = () => ({ venue: T('Unterkunft und Miete'), food: T('Verpflegung'), helpers: T('Helferkosten'), travel: T('Fahrtkosten'), materials: T('Material'), insurance: T('Versicherung'), other: T('Sonstiges') });
export const guvWord = n => (n > 0 ? T('Gewinn') : n < 0 ? T('Verlust') : T('Ausgeglichen'));
export const guvNote = () => T('Gezählt wird, was wirklich geflossen ist: Teilnahmebeiträge und bezahlte Ausgaben, alles brutto. Andere Einnahmen (z. B. Getränkekasse oder Zuschüsse) kennt die App nicht. Ersetzt keine Buchführung und keine Steuerberatung.');

/** Zahlen → Aufstellung. x: { paid, refunded, byCategory, open?, outstanding?, cons? } in Cent */
export function guvOf(x) {
  const names = categories(), costs = Object.entries(x.byCategory).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([c, n]) => [names[c], n]);
  const income = x.paid - x.refunded, spent = costs.reduce((a, [, n]) => a + n, 0), open = x.open || 0, outstanding = x.outstanding || 0;
  return { income: [[T('Teilnahmebeiträge'), x.paid], ...(x.refunded ? [[T('Rückzahlungen'), -x.refunded]] : [])], incomeSum: income, costs, costSum: spent, result: income - spent,
    outlook: open || outstanding ? { open, outstanding, end: income - spent + open - outstanding } : null, cons: x.cons || null };
}
const minus = f => n => f(n).replace('-', '−'); // echtes Minuszeichen, bündig mit den Ziffern
const share = (n, sum) => (sum > 0 ? Math.round(n / sum * 100) : 0);

/** g: guvOf(…); money: Cent → Text; o.date: Datum → Text (für die Spalte je Con) */
export function guvView(el, g, moneyRaw, o = {}) {
  const money = minus(moneyRaw);
  const top = Math.max(g.incomeSum, g.costSum, 1), sign = g.result < 0 ? ' neg' : g.result > 0 ? ' pos' : '';
  const bar = (label, n, cls) => el('div', { class: 'gv-bar' }, el('span', { text: label }), el('span', { class: 'gv-track', 'aria-hidden': 'true' }, el('i', { class: cls, style: 'width:' + Math.max(0, n / top * 100).toFixed(1) + '%' /* i18n-ok: CSS */ })), el('b', { text: money(n) }));
  const block = (title, rows, none, sumLabel, sum, cls) => el('section', { class: 'gv-col' }, el('h4', null, el('i', { class: 'gv-dot ' + cls, 'aria-hidden': 'true' }), title),
    rows.length ? el('ul', null, rows.map(([label, n, pct]) => el('li', null, el('span', null, label, pct ? el('small', { text: pct + ' %' }) : null), el('span', { class: 'gv-n', text: money(n) }), pct ? el('span', { class: 'gv-share', 'aria-hidden': 'true' }, el('i', { class: cls, style: 'width:' + pct + '%' /* i18n-ok: CSS */ })) : null)))
      : el('p', { class: 'help', text: none }),
    el('div', { class: 'gv-sum' }, el('span', { text: sumLabel }), el('b', { text: money(sum) })));
  return el('div', { class: 'gv' },
    el('div', { class: 'gv-hero' + sign }, el('div', { class: 'gv-res' }, el('span', { text: tf('Ergebnis: {*}', guvWord(g.result)) }), el('b', { text: money(g.result) })),
      el('div', { class: 'gv-bars' }, bar(T('Einnahmen'), g.incomeSum, 'in'), bar(T('Ausgaben'), g.costSum, 'out'))),
    el('div', { class: 'gv-cols' }, block(T('Einnahmen'), g.income.filter(([, n]) => n), T('Noch keine Zahlungen.'), T('Summe Einnahmen'), g.incomeSum, 'in'),
      block(T('Ausgaben'), g.costs.map(([l, n]) => [l, n, share(n, g.costSum)]), T('Noch keine bezahlten Ausgaben'), T('Summe Ausgaben'), g.costSum, 'out')),
    g.outlook ? el('section', { class: 'gv-look' }, el('h4', { text: T('Ausblick mit offenen Posten') }),
      el('div', { class: 'gv-steps' }, ...[[T('Noch erwartete Beiträge'), g.outlook.open, '+'], [T('Noch zu zahlende Ausgaben'), g.outlook.outstanding, '−']].filter(x => x[1]).map(([l, n, s]) => el('div', null, el('span', { text: l }), el('b', { text: s + ' ' + money(n) }))),
        el('div', { class: 'gv-end' + (g.outlook.end < 0 ? ' neg' : '') }, el('span', { text: tf('Voraussichtlich: {*}', guvWord(g.outlook.end)) }), el('b', { text: money(g.outlook.end) })))) : null,
    g.cons && g.cons.length ? el('section', { class: 'gv-cons' }, el('h4', { text: T('Je Con') }),
      el('table', null, el('thead', null, el('tr', null, el('th', { text: T('Con') }), el('th', { text: T('Einnahmen') }), el('th', { text: T('Ausgaben') }), el('th', { text: T('Ergebnis') }))),
        el('tbody', null, g.cons.map(c => { const inc = c.paid - c.refunded, r = inc - c.spent;
          return el('tr', null, el('th', { scope: 'row' }, el('span', { translate: 'no', text: c.name }), el('small', { text: [c.from && o.date ? o.date(c.from) : '', c.exists ? '' : T('Con gelöscht')].filter(Boolean).join(' · ') })),
            el('td', { 'data-l': T('Einnahmen'), text: money(inc) }), el('td', { 'data-l': T('Ausgaben'), text: money(c.spent) }), el('td', { 'data-l': T('Ergebnis'), class: r < 0 ? 'neg' : 'pos', text: money(r) })); })))) : null);
}

/** Alle Zahlen als Text für die Druckseite (guvDruck in verwaltung-druck.js). */
export function guvPrintData(g, moneyRaw, o = {}) {
  const money = minus(moneyRaw);
  return { word: guvWord(g.result), result: money(g.result), neg: g.result < 0, note: guvNote(),
    income: g.income.map(([l, n]) => [l, money(n)]), incomeSum: money(g.incomeSum), costs: g.costs.map(([l, n]) => [l, money(n), share(n, g.costSum)]), costSum: money(g.costSum),
    bars: [g.incomeSum, g.costSum].map(n => Math.max(0, n / Math.max(g.incomeSum, g.costSum, 1) * 100)),
    outlook: g.outlook ? [...(g.outlook.open ? [[T('Noch erwartete Beiträge'), '+ ' + money(g.outlook.open)]] : []), ...(g.outlook.outstanding ? [[T('Noch zu zahlende Ausgaben'), '− ' + money(g.outlook.outstanding)]] : []), [tf('Voraussichtlich: {*}', guvWord(g.outlook.end)), money(g.outlook.end)]] : null,
    cons: g.cons && g.cons.length ? g.cons.map(c => [c.name, [c.from && o.date ? o.date(c.from) : '', c.exists ? '' : T('Con gelöscht')].filter(Boolean).join(' · '), money(c.paid - c.refunded), money(c.spent), money(c.paid - c.refunded - c.spent), c.paid - c.refunded - c.spent < 0]) : null };
}
export const printButton = (el, onclick) => el('button', { type: 'button', class: 'btn btn-soft', onclick }, ico('drucker'), ' ', T('Drucken / als PDF sichern'));

/* ---------- App-Einstellungen › Gewinn & Verlust: alle Cons eines Kalender- oder Geschäftsjahres ---------- */
const KEY = 'cv.guv', iso = d => d.toISOString().slice(0, 10), addYears = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCFullYear(d.getUTCFullYear() + n); return iso(d); };
/** Letzter Tag eines Jahres ab `day` („1.7.2026“ → „30.6.2027“). */
export const yearEnd = day => { const d = new Date(addYears(day, 1) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return iso(d); };

export function guvSection(k) {
  const { el, rootApi, toast, render } = k, thisYear = new Date().getFullYear();
  let st = { mode: 'jahr' /* i18n-ok: Wert */, year: thisYear, start: thisYear + '-07-01', by: 'zahlung' /* i18n-ok: Wert */ }, data = null, err = '', busy = '';
  try { const x = JSON.parse(localStorage.getItem(KEY) || '{}'); if (/^\d{4}-\d\d-\d\d$/.test(x.start)) st.start = x.start; if (x.mode === 'gj') st.mode = 'gj'; if (x.by === 'con') st.by = 'con'; } catch { /* Voreinstellung */ }
  // Geschäftsjahr: gemerkt wird nur Tag und Monat des Beginns – geöffnet wird immer das laufende
  const today = iso(new Date()); st.start = addYears(st.start, thisYear - Number(st.start.slice(0, 4))); if (st.start > today) st.start = addYears(st.start, -1);
  const span = () => (st.mode === 'gj' ? [st.start, yearEnd(st.start)] : [st.year + '-01-01', st.year + '-12-31']);
  const day = d => new Date(d + 'T12:00:00').toLocaleDateString(window.CV?.locale || 'de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' });
  const query = () => { const [a, b] = span(); return 'admin/guv?von=' + a + '&bis=' + b + '&nach=' + st.by; /* i18n-ok: Adresse */ };
  async function load() {
    const q = query(); if (busy === q) return; busy = q;
    try { const x = await rootApi(q); if (busy === q) { data = { q, ...x }; err = ''; } } catch (e) { if (busy === q) { err = e.message; data = { q, cons: [] }; } }
    if (busy === q) { busy = ''; render(); }
  }
  const set = x => { st = { ...st, ...x }; try { localStorage.setItem(KEY, JSON.stringify({ mode: st.mode, start: st.start, by: st.by })); } catch { /* egal */ } render(); };
  const step = n => set(st.mode === 'gj' ? { start: addYears(st.start, n) } : { year: st.year + n });
  const seg = (name, label, cur, opts, pick) => el('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, opts.map(([v, t]) => el('label', null, el('input', { type: 'radio', name, value: v, checked: v === cur ? true : null, onchange: () => pick(v) }), el('span', { text: t }))));
  async function print(g, money, title) {
    const w = window.open('', '_blank'); if (!w) { toast(T('Bitte Pop-ups für diese Seite erlauben.'), 6000); return; }
    const { guvDruck, themeColors } = await import('./verwaltung-druck.js');
    guvDruck(w, { ...guvPrintData(g, money, { date: day }), head: k.instanceName() || T('Con-Verwaltung'), sub: title, by: st.by === 'con' ? T('Alle Zahlungen der Cons, die in diesem Zeitraum beginnen.') : T('Jede Zahlung zählt an dem Tag, an dem sie geflossen ist.'), logo: '', demo: data.sample, date: day(iso(new Date())), c: await themeColors('', k.theme && k.theme()) });
  }
  function view() {
    const [a, b] = span(), title = day(a) + ' – ' + day(b), money = n => (n / 100).toLocaleString(window.CV?.locale || 'de-DE', { style: 'currency', currency: (data && data.currency) || window.CV.currency });
    if (!data || data.q !== query()) load();
    const ready = data && data.q === query(), cons = ready ? data.cons : [], byCategory = {};
    for (const c of cons) for (const [key, n] of Object.entries(c.byCategory)) byCategory[key] = (byCategory[key] || 0) + n;
    const g = guvOf({ paid: cons.reduce((s, c) => s + c.paid, 0), refunded: cons.reduce((s, c) => s + c.refunded, 0), byCategory, cons });
    const arrow = (n, label) => el('button', { type: 'button', class: 'btn btn-ghost btn-sm gv-step', id: 'gv-' + (n < 0 ? 'zurueck' : 'vor'), 'aria-label': label, onclick: () => step(n) }, n < 0 ? '‹' : '›');
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec gv-pick' },
        el('div', { class: 'gv-top' }, seg('gv-mode', T('Zeitraum'), st.mode, [['jahr' /* i18n-ok: Wert */, T('Kalenderjahr')], ['gj', T('Geschäftsjahr')]], mode => set({ mode })),
        el('div', { class: 'gv-when' }, arrow(-1, T('Ein Jahr zurück')), el('b', { role: 'status', text: st.mode === 'gj' ? title : String(st.year) }), arrow(1, T('Ein Jahr weiter')),
          st.mode === 'gj' ? el('label', { class: 'gv-start' }, el('span', { text: T('Beginnt am') }), el('input', { type: 'date', id: 'gv-start', value: st.start, onchange: e => { if (e.target.value >= '1990-01-01' && e.target.value < '2100') set({ start: e.target.value }); } })) : null)),
        el('div', { class: 'gv-by' }, el('span', { class: 'lbl', text: T('Was gehört ins Jahr?') }), seg('gv-by', T('Was gehört ins Jahr?'), st.by, [['zahlung' /* i18n-ok: Wert */, T('Zahlungsdatum')], ['con', T('Beginn der Con')]], by => set({ by })),
          el('p', { class: 'help', text: st.by === 'con' ? T('Alle Zahlungen der Cons, die in diesem Zeitraum beginnen.') : T('Jede Zahlung zählt an dem Tag, an dem sie geflossen ist.') }))),
      el('div', { class: 'card vw-sec' }, !ready ? el('p', { class: 'help', text: T('Lädt …') }) : err ? el('div', { class: 'err', role: 'alert', text: err })
        : !cons.length ? el('div', { class: 'gv-none' }, el('b', { text: T('In diesem Zeitraum ist nichts erfasst.') }), el('p', { class: 'help', text: T('Blättere zu einem anderen Jahr oder zähle nach dem Beginn der Con.') }))
        : [data.sample ? el('span', { class: 'badge draft gv-demo', text: T('MUSTER – Demodaten, alles erfunden') }) : null, guvView(el, g, money, { date: day }), el('p', { class: 'help', text: guvNote() }), el('div', { class: 'actions' }, printButton(el, () => print(g, money, title)))]));
  }
  return { id: 'guv', ic: '💶', title: T('Gewinn & Verlust'), sub: T('Alle Cons zusammen, je Kalender- oder Geschäftsjahr'), render: view };
}
