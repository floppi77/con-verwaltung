// Gewinn- und Verlustrechnung: gemeinsame Ansicht für „Ausgaben“ (eine Con) und die App-Einstellungen (alle Cons eines Jahres).
// Aufbau: Ergebnis groß oben mit zwei Balken im Vergleich, darunter Einnahmen und Ausgaben nebeneinander (Handy: untereinander), dann je Con bzw. Ausblick.
import { noticeTop } from './finanz-hinweis.js';
import { T as say, tf as fill } from './verwaltung-i18n.js';
import { landOf } from './laender.js';
import { needField } from './pruefregeln.js';
import { ico } from './symbole.js';
/** USA, englisch: Die Umsatzsteuer heißt dort „sales tax“, nicht „VAT“. */
const taxWord = s => landOf(window.CV_LAND).tax.addOn && window.CV?.lang === 'en' ? s.replace(/^VAT\b/, 'Sales tax').replace(/\bVAT\b/g, 'sales tax') : s; // i18n-ok: englisches Wort
const T = s => taxWord(say(s)), tf = (s, ...a) => taxWord(fill(s, ...a));

export const categories = () => ({ venue: T('Unterkunft und Miete'), food: T('Verpflegung'), helpers: T('Helferkosten'), travel: T('Fahrtkosten'), materials: T('Material'), insurance: T('Versicherung'), vat: T('Umsatzsteuer ans Finanzamt'), other: T('Sonstiges') });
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
    rows.length ? el('ul', null, rows.map(([label, n, pct]) => el('li', null, el('span', null, label, pct ? el('small', { text: pct + '\u00a0%' }) : null), el('span', { class: 'gv-n', text: money(n) }), pct ? el('span', { class: 'gv-share', 'aria-hidden': 'true' }, el('i', { class: cls, style: 'width:' + pct + '%' /* i18n-ok: CSS */ })) : null)))
      : el('p', { class: 'help', text: none }),
    el('div', { class: 'gv-sum' }, el('span', { text: sumLabel }), el('b', { text: money(sum) })));
  return el('div', { class: 'gv' },
    el('div', { class: 'gv-hero' + sign }, el('div', { class: 'gv-res' }, o.span ? el('small', { class: 'gv-span', text: o.span }) : null, el('span', { text: g.word || tf('Ergebnis: {*}', guvWord(g.result)) }), el('b', { text: money(g.result) })),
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

/* ---------- Einnahmenüberschussrechnung (Zahlen: src/euer.ts); Name je Land, z. B. Einnahmen-Ausgaben-Rechnung ---------- */
const L = () => landOf(globalThis.window?.CV_LAND);
const euerNote = () => !L().datev ? T('Es zählt der Tag, an dem Geld geflossen ist. Enthalten sind nur Teilnahmebeiträge und die hier erfassten Ausgaben. Andere Einnahmen (z. B. Getränkekasse, Zuschüsse) und Erstattungen vom Finanzamt fehlen. Eine Vorlage für die Steuerberatung, kein amtlicher Vordruck und keine Steuerberatung.') : T('Es zählt der Tag, an dem Geld geflossen ist. Enthalten sind nur Teilnahmebeiträge und die hier erfassten Ausgaben. Andere Einnahmen (z. B. Getränkekasse, Zuschüsse) und Erstattungen vom Finanzamt fehlen. Regelmäßige Zahlungen rund um den Jahreswechsel (10-Tage-Regel) ordnet die App nicht um. Eine Vorlage für ELSTER oder die Steuerberatung, kein amtlicher Vordruck und keine Steuerberatung.');
/** Einnahmen aus der Margenbesteuerung: 'marge:19' → 19, sonst null */
const marge = r => typeof r === 'string' && r.startsWith('marge:') ? r.slice(6) : null; // i18n-ok: Wert
const percent = r => String(r).replace('.', window.CV?.lang === 'en' ? '.' : ',');
export function euerView(x) {
  const names = categories(), taxed = x.vatIn || x.vatPaid, inc = x.income.map(i => [i.rate === null ? T('Teilnahmebeiträge ohne Umsatzsteuer') : i.rate === 'offen' /* i18n-ok: Wert */ ? T('Teilnahmebeiträge, Steuersatz ungeklärt') : i.rate === 'reise' /* i18n-ok: Wert */ ? T('Reiseleistungen, durch Einkauf gedeckt') : marge(i.rate) !== null ? tf('Marge aus Reiseleistungen mit {*} % (netto)', percent(marge(i.rate))) : tf('Teilnahmebeiträge mit {*} % (netto)', percent(i.rate)), i.net]);
  return { title: T(L().cash), note: euerNote(), word: x.surplus < 0 ? T('Fehlbetrag') : T('Überschuss'), result: x.surplus,
    income: [...inc, ...(x.vatIn ? [[T('Vereinnahmte Umsatzsteuer'), x.vatIn]] : [])], incomeSum: x.incomeSum,
    costs: [...x.costs.map(c => [names[c.category] + (taxed && x.vatPaid ? ' ' + T('(netto)') : ''), c.net]), ...(x.vatPaid ? [[T('Gezahlte Vorsteuer'), x.vatPaid]] : []), ...(x.vatOffice ? [[names.vat, x.vatOffice]] : [])], costSum: x.costSum, outlook: null, cons: null };
}

/** Alle Zahlen als Text für die Druckseite (guvDruck in verwaltung-druck.js). */
export function guvPrintData(g, moneyRaw, o = {}) {
  const money = minus(moneyRaw);
  return { word: guvWord(g.result), head2: g.word, title: g.title, result: money(g.result), neg: g.result < 0, note: g.note || guvNote(),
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
  let st = { mode: 'jahr' /* i18n-ok: Wert */, year: thisYear, start: thisYear + '-07-01', by: 'zahlung' /* i18n-ok: Wert */, view: 'guv' }, data = null, err = '', busy = '', choice = []; // choice: Cons für „Eine Con“, kommt mit jeder Antwort
  try { const x = JSON.parse(localStorage.getItem(KEY) || '{}'); if (/^\d{4}-\d\d-\d\d$/.test(x.start)) st.start = x.start; if (x.mode === 'gj') st.mode = 'gj'; if (x.by === 'con') st.by = 'con'; if (x.view === 'euer') st.view = 'euer'; } catch { /* Voreinstellung */ }
  // Geschäftsjahr: gemerkt wird nur Tag und Monat des Beginns – geöffnet wird immer das laufende
  const today = iso(new Date()); st.start = addYears(st.start, thisYear - Number(st.start.slice(0, 4))); if (st.start > today) st.start = addYears(st.start, -1);
  const span = () => (st.mode === 'gj' ? [st.start, yearEnd(st.start)] : [st.year + '-01-01', st.year + '-12-31']);
  const day = d => new Date(d + 'T12:00:00').toLocaleDateString(window.CV?.locale || 'de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' });
  const single = () => st.mode === 'con' && st.view !== 'euer';
  /** Vorauswahl: die Con, die zuletzt begonnen hat, sonst die nächste. */
  const firstCon = () => (choice.find(c => c.from && c.from <= today) || choice[0])?.id || '';
  const range = () => { const [a, b] = span(); return '?von=' + a + '&bis=' + b; /* i18n-ok: Adresse */ };
  const query = () => st.view === 'euer' ? 'admin/euer' + range() : single() && st.con ? 'admin/guv?con=' + encodeURIComponent(st.con) : 'admin/guv' + range() + '&nach=' + st.by; // i18n-ok: Adresse
  async function load() {
    const q = query(); if (busy === q) return; busy = q;
    try { const x = await rootApi(q); if (x.choice) choice = x.choice; if (busy === q) { data = { q, ...x }; err = ''; } } catch (e) { if (busy === q) { err = e.message; data = { q, cons: [] }; } }
    if (busy === q) { busy = ''; render(); }
  }
  const set = x => { st = { ...st, ...x }; try { localStorage.setItem(KEY, JSON.stringify({ mode: st.mode, start: st.start, by: st.by, view: st.view })); } catch { /* egal */ } render(); };
  const pickMode = mode => set({ mode, ...(mode === 'con' && !choice.some(c => c.id === st.con) ? { con: firstCon() } : {}) });
  const step = n => set(st.mode === 'gj' ? { start: addYears(st.start, n) } : { year: st.year + n });
  const seg = (name, label, cur, opts, pick) => el('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, opts.map(([v, t]) => el('label', null, el('input', { type: 'radio', name, value: v, checked: v === cur ? true : null, onchange: () => pick(v) }), el('span', { text: t }))));
  async function print(g, money, title) {
    const w = window.open('', '_blank'); if (!w) { toast(T('Bitte Pop-ups für diese Seite erlauben.'), 6000); return; }
    const { guvDruck, themeColors } = await import('./verwaltung-druck.js');
    guvDruck(w, { ...guvPrintData(g, money, { date: day }), head: k.instanceName() || T('Con-Verwaltung'), sub: title, by: st.view === 'euer' ? '' : single() ? T('Alle Zahlungen dieser Con, egal in welchem Jahr.') : st.by === 'con' ? T('Alle Zahlungen der Cons, die in diesem Zeitraum beginnen.') : T('Jede Zahlung zählt an dem Tag, an dem sie geflossen ist.'), logo: '', demo: data.sample, date: day(iso(new Date())), c: await themeColors('', k.theme && k.theme()) });
  }
  const moneyTxt = n => (n / 100).toLocaleString(window.CV?.moneyLocale || 'de-DE', { style: 'currency', currency: (data && data.currency) || window.CV.currency });
  function view() {
    const [a, b] = span(), money = moneyTxt;
    if (!data || data.q !== query()) load();
    const ready = data && data.q === query(), isEuer = st.view === 'euer', cons = ready && !isEuer ? data.cons : [], byCategory = {};
    for (const c of cons) for (const [key, n] of Object.entries(c.byCategory)) byCategory[key] = (byCategory[key] || 0) + n;
    const one = single() ? choice.find(c => c.id === st.con) || null : null, title = one ? one.name : day(a) + ' – ' + day(b);
    const g = isEuer ? (ready && data.income ? euerView(data) : null) : guvOf({ paid: cons.reduce((s, c) => s + c.paid, 0), refunded: cons.reduce((s, c) => s + c.refunded, 0), byCategory, ...(one && ready ? { open: data.open, outstanding: data.outstanding } : { cons }) });
    const arrow = (n, label) => el('button', { type: 'button', class: 'btn btn-ghost btn-sm gv-step', id: 'gv-' + (n < 0 ? 'zurueck' : 'vor'), 'aria-label': label, onclick: () => step(n) }, n < 0 ? '‹' : '›');
    return el('div', { class: 'vw-sec' }, noticeTop(k),
      el('div', { class: 'card vw-sec gv-pick' },
        seg('gv-view', T('Auswertung'), st.view, [['guv', T('Gewinn & Verlust')], ['euer', L().datev ? T('Einnahmenüberschuss (EÜR)') : T(L().cash)]], view => set({ view })),
        el('div', { class: 'gv-top' }, seg('gv-mode', T('Zeitraum'), isEuer && st.mode === 'con' ? 'jahr' /* i18n-ok: Wert */ : st.mode, [['jahr' /* i18n-ok: Wert */, T('Kalenderjahr')], ['gj', T('Geschäftsjahr')], ...(isEuer ? [] : [['con', T('Eine Con')]])], pickMode),
        single() ? el('label', { class: 'gv-con' }, el('span', { class: 'sr-only', text: T('Con') }), el('select', { id: 'gv-con', translate: 'no', onchange: e => set({ con: e.target.value }) }, choice.map(c => el('option', { value: c.id, selected: c.id === st.con ? true : null, text: c.name + (c.from ? ' · ' + c.from.slice(0, 4) : '') + (c.exists ? '' : ' (' + T('Con gelöscht') + ')') }))))
        : el('div', { class: 'gv-when' }, arrow(-1, T('Ein Jahr zurück')), el('b', { role: 'status', text: st.mode === 'gj' ? title : String(st.year) }), arrow(1, T('Ein Jahr weiter')),
          st.mode === 'gj' ? el('label', { class: 'gv-start' }, el('span', { text: T('Beginnt am') }), el('input', { type: 'date', id: 'gv-start', value: st.start, onchange: e => { if (e.target.value >= '1990-01-01' && e.target.value < '2100') set({ start: e.target.value }); } })) : null)),
        single() ? el('p', { class: 'help', style: 'margin:0' }, T('Alle Zahlungen dieser Con, egal in welchem Jahr.') + (ready && data.flowFrom ? ' ' + tf('Geflossen vom {*} bis {*}.', day(data.flowFrom), day(data.flowTo)) : '') + ' ' + T('Fürs Finanzamt zählt weiter das Jahr, in dem das Geld geflossen ist.')) :
        isEuer ? null : el('div', { class: 'gv-by' }, el('span', { class: 'lbl', text: T('Was gehört ins Jahr?') }), seg('gv-by', T('Was gehört ins Jahr?'), st.by, [['zahlung' /* i18n-ok: Wert */, T('Zahlungsdatum')], ['con', T('Beginn der Con')]], by => set({ by })),
          el('p', { class: 'help', text: st.by === 'con' ? T('Alle Zahlungen der Cons, die in diesem Zeitraum beginnen.') : T('Jede Zahlung zählt an dem Tag, an dem sie geflossen ist.') }))),
      el('div', { class: 'card vw-sec' }, !ready ? el('p', { class: 'help', text: T('Lädt …') }) : err ? el('div', { class: 'err', role: 'alert', text: err })
        : (isEuer ? !data.count : !cons.length && !(one && (data.open || data.outstanding))) ? el('div', { class: 'gv-none' }, el('b', { text: single() ? T('Für diese Con ist noch kein Geld erfasst.') : T('In diesem Zeitraum ist nichts erfasst.') }), single() ? null : el('p', { class: 'help', text: isEuer ? T('Blättere zu einem anderen Jahr.') : T('Blättere zu einem anderen Jahr oder zähle nach dem Beginn der Con.') }))
        : [data.sample ? el('span', { class: 'badge draft gv-demo', text: T('MUSTER: Demodaten, alles erfunden') }) : null, guvView(el, g, money, { date: day, span: one ? one.name : T('Alle Cons') + ' · ' + (st.mode === 'gj' ? T('Geschäftsjahr') + ' ' + title : T('Kalenderjahr') + ' ' + st.year) }), ...(isEuer ? taxHints(money) : []), el('p', { class: 'help', text: g.note || guvNote() }), el('div', { class: 'actions' }, printButton(el, () => print(isEuer ? { ...g, note: [...taxTexts(money), g.note].filter(Boolean).join(' ') } : g, money, title)))]),
      isEuer && ready && data.count ? exportCard() : null);
  }
  /** Was an der Umsatzsteuer unklar ist oder angenommen wurde. */
  function taxTexts(money) {
    const names = a => a.map(n => (window.CV?.lang === 'en' ? '“' + n + '”' : '„' + n + '“')).join(', '), c = data.clash, list = c?.kind === 'none' /* i18n-ok: Wert */ ? '' : names(data.untaxed);
    return [!c ? '' : c.kind === 'tax' /* i18n-ok: Wert */ ? tf('Unter „Land & Recht“ steht, dass du keine Umsatzsteuer ausweist. In dieser Auswertung stecken aber {*} Umsatzsteuer, weil die Rechnungseinstellungen dieser Cons eine Steuer vorsehen: {*}. Klär, was für diesen Zeitraum gilt, bevor du die Zahlen verwendest.', money(data.vatIn), names(c.cons))
      : tf('Unter „Land & Recht“ steht, dass du Umsatzsteuer ausweist. Diese Cons sind aber ohne Umsatzsteuer gerechnet, so steht es in ihren Rechnungseinstellungen: {*}. Klär, was für diesen Zeitraum gilt, bevor du die Zahlen verwendest.', names(c.cons)),
    data.open ? tf('Bei {*} ist der Steuersatz ungeklärt: Es gibt keine Rechnung, und die Con ist gelöscht oder hat zwei Sätze. Der Betrag steht brutto in den Einnahmen. Bitte von Hand aufteilen.', money(data.open)) : '',
      list ? tf('Ohne Umsatzsteuer gerechnet: {*}. Maßgeblich ist die Einstellung unter Rechnungen in der jeweiligen Con.', list) : '',
      data.income.some(i => i.rate === 'reise' || marge(i.rate) !== null) ? T('Bei Reiseleistungen steckt die Umsatzsteuer nur in der Marge. Gerechnet ist mit den geplanten Einkaufskosten. Die tatsächlichen Kosten vergleicht „Abrechnung der Marge“ unter Rechnungen in der jeweiligen Con.') : '',
      !data.unbilled?.count ? '' : (data.unbilled.count === 1 ? tf('Zu Zahlungen über {*} aus einer Anmeldung gibt es noch keine Rechnung. Die Steuer darauf rechnet die App mit den Einstellungen der Con.', money(data.unbilled.sum)) : tf('Zu Zahlungen über {*} aus {*} Anmeldungen gibt es noch keine Rechnung. Die Steuer darauf rechnet die App mit den Einstellungen der Con.', money(data.unbilled.sum), data.unbilled.count)) + ' ' + T('Sichere die Buchungsliste, sobald du einen Zeitraum gemeldet hast.'),
      !data.unbilled?.final ? '' : data.unbilled.final === 1 ? T('Bei einer Anmeldung mit Anzahlungsrechnung fehlt noch die Schlussrechnung.') : tf('Bei {*} Anmeldungen mit Anzahlungsrechnung fehlt noch die Schlussrechnung.', data.unbilled.final)];
  }
  const taxHints = money => { const [clash, open, none, trips, bare, final] = taxTexts(money); return [clash ? el('div', { class: 'warn', id: 'eu-widerspruch', role: 'note', text: clash }) : null, open ? el('div', { class: 'warn', text: open }) : null, none ? el('p', { class: 'help', text: none }) : null, trips ? el('p', { class: 'help', text: trips }) : null, bare ? el('p', { class: 'help', id: 'eu-ohne', text: bare }) : null, final ? el('p', { class: 'help', id: 'eu-schluss', text: final }) : null].filter(Boolean); };
  const save = (blob, name) => { const a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
  /** Passen Steuerstatus und Rechnungseinstellungen nicht zusammen, vor dem Herunterladen fragen: In der Datei steht der Hinweis nicht. null: abgebrochen. */
  const clashOk = () => { if (!data.clash) return ''; return confirm(taxTexts(moneyTxt)[0] + '\n\n' + T('In der Datei steht dieser Hinweis nicht. Trotzdem herunterladen?')) ? '&trotzdem=1' : null; }; // i18n-ok: Adresse
  async function journal(b) {
    const sure = clashOk(); if (sure === null) return;
    b.disabled = true; try { const r = await rootApi('admin/euer/buchungsliste' + range() + sure); save(new Blob([r.csv], { type: 'text/csv' }), r.name); } catch (e) { toast(e.message, 6000); } finally { b.disabled = false; }
  }
  let datev = null; // Entwurf der DATEV-Angaben
  /** Steht das Bankkonto auch bei Einnahmen oder Ausgaben, das Feld dort markieren (der Server prüft es auch). */
  const bankTwice = () => { const bank = document.getElementById('dv-bank')?.value.trim(), f = bank && [...document.querySelectorAll('[id^=dv-e-],[id^=dv-a-]')].find(x => x.value.trim() === bank); if (f) needField(f, T('Das ist dein Bankkonto. Hier gehört ein anderes Konto hin.')); return !!f; }; // i18n-ok: Selektor
  async function saveDatev() { const r = await rootApi('admin/euer/datev', datev); data.datev = r.datev; datev = null; }
  async function datevFile(b) {
    if (bankTwice()) return;
    const sure = clashOk(); if (sure === null) return;
    b.disabled = true;
    try {
      if (datev) await saveDatev();
      const r = await fetch('/api/admin/euer/datev' + range() + sure, { headers: { authorization: 'Bearer ' + k.token() /* i18n-ok: HTTP */ } });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || T('Das hat nicht geklappt. Bitte noch einmal versuchen.'));
      const [a, z] = span(); save(await r.blob(), 'EXTF_Buchungsstapel_' + a + '_' + z + '.csv');
    } catch (e) { toast(e.message, 8000); } finally { b.disabled = false; }
  }
  function datevForm() {
    const cur = datev || data.datev, edit = fn => e => { datev = datev || JSON.parse(JSON.stringify(data.datev)); fn(datev, e.target.value); };
    const inp = (id, label, value, fn, o = {}) => el('label', { class: 'dv-f' }, el('span', { text: label }), el('input', { type: 'text', id: 'dv-' + id, inputmode: 'numeric', autocomplete: 'off', maxlength: o.max || 8, value: value || '', oninput: edit(fn) }));
    const rates = [...new Set([...data.income.map(i => (i.rate === null ? 'ohne' /* i18n-ok: Wert */ : String(i.rate))), ...Object.keys(cur.income)])], names = categories();
    return el('div', { class: 'vw-sec' },
      el('p', { class: 'help', text: T('Die Nummern bekommst du von deiner Steuerberatung. Trage am besten Automatikkonten ein: Dann rechnet DATEV die Umsatzsteuer selbst heraus. Steuerschlüssel setzt die App nicht.') }),
      el('div', { class: 'dv-grid' }, inp('berater', T('Beraternummer'), cur.consultant, (d, v) => { d.consultant = v; }, { max: 7 }), inp('mandant', T('Mandantennummer'), cur.client, (d, v) => { d.client = v; }, { max: 5 }),
        el('label', { class: 'dv-f' }, el('span', { text: T('Ziffern je Konto') }), el('select', { id: 'dv-laenge', onchange: edit((d, v) => { d.length = Number(v); }) }, [4, 5, 6, 7, 8].map(n => el('option', { value: n, selected: n === cur.length ? true : null, text: String(n) })))),
        inp('bank', T('Bankkonto'), cur.bank, (d, v) => { d.bank = v; })),
      el('h4', { text: T('Konten für Einnahmen') }),
      el('div', { class: 'dv-grid' }, rates.map(r => inp('e-' + r.replace(/[.:]/g, '-'), r === 'ohne' /* i18n-ok: Wert */ ? T('ohne Umsatzsteuer') : r === 'offen' /* i18n-ok: Wert */ ? T('Steuersatz ungeklärt') : r === 'reise' /* i18n-ok: Wert */ ? T('Reiseleistungen (Einkauf)') : marge(r) !== null ? tf('Marge mit {*} %', percent(marge(r))) : tf('mit {*} %', percent(r)), cur.income[r], (d, v) => { d.income[r] = v; }))),
      el('h4', { text: T('Konten für Ausgaben') }),
      el('div', { class: 'dv-grid' }, Object.entries(names).map(([c, n]) => inp('a-' + c, n, cur.costs[c], (d, v) => { d.costs[c] = v; }))),
      el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn btn-soft', id: 'dv-save', 'data-save': 'ja' /* i18n-ok: Wert */, onclick: async e => { if (bankTwice()) return; const b = e.currentTarget; b.disabled = true; try { if (datev) await saveDatev(); toast(T('Gespeichert.')); } catch (x) { toast(x.message, 8000); } finally { b.disabled = false; } } }, T('Angaben speichern')),
        el('button', { type: 'button', class: 'btn btn-primary', id: 'dv-file', onclick: e => datevFile(e.currentTarget) }, T('DATEV-Datei herunterladen'))));
  }
  function exportCard() {
    return el('div', { class: 'card vw-sec' }, el('h3', { text: T('Für die Buchhaltung') }),
      el('p', { class: 'help', text: T('Jede Zahlung in einer Zeile, mit Netto, Umsatzsteuer und Brutto. Öffnet sich in Excel und lässt sich in die meisten Buchhaltungsprogramme einlesen. Die Datei enthält Namen, also vertraulich behandeln.') }),
      el('div', { class: 'actions', style: 'justify-content:flex-start' }, el('button', { type: 'button', class: 'btn btn-soft', id: 'eu-liste', onclick: e => journal(e.currentTarget) }, T('Buchungsliste herunterladen (CSV)'))),
      data.currency !== 'EUR' || !L().datev ? null : el('details', { class: 'mini dv', open: datev ? true : null }, el('summary', { text: T('DATEV-Datei für die Steuerberatung') }),
        data.sample ? el('p', { class: 'help', text: T('In der Demo gesperrt: Hier trägst du sonst Beraternummer und Konten ein und lädst einen Buchungsstapel im DATEV-Format herunter.') }) : datevForm()));
  }
  return { id: 'guv', ic: '💶', title: T('Gewinn & Verlust'), sub: L().datev ? T('Alle Cons eines Jahres oder eine einzelne, auch als Einnahmenüberschuss und für die Buchhaltung') : T('Alle Cons eines Jahres oder eine einzelne, auch für Steuer und Buchhaltung'), render: view };
}
