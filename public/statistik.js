// Einstellungen › Finanzen & Zahlen › „Statistiken“: Zahlen zu den Cons (GET admin/statistik), nur Zahlen, keine Personen.
// Drei Reiter: Nützlich, Nerdkram und Gesichert (die bisherige Seite „Kennzahlen“, kennzahlen.js).
// Jeder Reiter entsteht erst als Liste von Karten; Anzeige und CSV nehmen dieselbe Liste.
import { statsSection } from './kennzahlen.js';
import { csvBlob } from './verwaltung-tabelle.js';
import { T, tf } from './verwaltung-i18n.js';
import { clock, refresher } from './neu-laden.js';

const KEY = 'cv.statistik', PATH = 'admin/statistik', HOME = '#/einstellungen/statistik';
const loc = () => window.CV?.locale || 'de-DE';
const clockTxt = s => (window.CV?.clock ? window.CV.clock(s) : s);
const num = n => Number(n).toLocaleString(loc());
const share = (a, b) => (b > 0 ? (a > 0 && a / b < 0.005 ? '< ' + (0.01).toLocaleString(loc(), { style: 'percent' }) : (a / b).toLocaleString(loc(), { style: 'percent', maximumFractionDigits: 0 })) : '');
const sum = list => (list || []).reduce((a, b) => a + b, 0);
/** Einzahl oder Mehrzahl als ganzer Satzteil: one('1 Woche'), many('{*} Wochen'). */
const plural = (n, one, many) => (n === 1 ? T(one) : tf(many, num(n)));
const date = (iso, o) => new Date(iso + 'T12:00:00Z').toLocaleDateString(loc(), { timeZone: 'UTC', ...(o || { day: 'numeric', month: 'long', year: 'numeric' }) });
const weekday = (i, long) => new Date(Date.UTC(2024, 0, 1 + i, 12)).toLocaleDateString(loc(), { timeZone: 'UTC', weekday: long ? 'long' : 'short' }); // 1.1.2024 war ein Montag
const hourTxt = h => clockTxt(String(h).padStart(2, '0') + ':00');
const duration = m => { const h = Math.floor(m / 60), r = Math.round(m % 60); return !h ? tf('{*} Min.', num(r)) : !r ? tf('{*} Std.', num(h)) : tf('{*} Std. {*} Min.', num(h), r); };
const span = hours => (hours < 1 ? T('unter 1 Stunde') : hours < 48 ? plural(Math.round(hours), '1 Stunde', '{*} Stunden') : plural(Math.round(hours / 24), '1 Tag', '{*} Tage'));
const year = c => c.firstDay.slice(0, 4);
const conLabel = c => (c.name.includes(year(c)) ? c.name : c.name + ' ' + year(c));

const MAIL = { anmeldung: T('Rund um die Anmeldung'), zusage: T('Zusagen und Absagen'), einladung: T('Einladungen'), erinnerung: T('Erinnerungen'), zugang: T('Zugänge und PIN'), rundmail: T('Rundmails'), rechnung: T('Rechnungen'), auskunft: T('Datenauskunft'), sonstige: T('Sonstige') };

/* ---------- Bausteine der Karten ---------- */
/** unit: kleine Einheit neben der großen Zahl; o.note: Zusatz unter dem Namen eines Balkens. */
const item = (label, v, show, sub, o) => ({ label, v, show: show ?? (typeof v === 'number' ? num(v) : v), sub, ...o });
const card = (title, blocks, o = {}) => ({ title, blocks: blocks.filter(b => b && (b.items ? b.items.length : b.text)), ...o });
const tiles = items => ({ type: 'tiles', items: items.filter(Boolean) });
const bars = (items, title) => ({ type: 'hbars', items, title });
/** Säulen: ticks = Beschriftung unter den Säulen (je Säule, '' = keine), axis = [links, rechts]. */
const cols = (items, o = {}) => ({ type: 'cols', items, ...o });
const facts = items => ({ type: 'facts', items: items.filter(Boolean) });
const say = text => ({ type: 'text', text });
const hourCols = (values, title) => cols(values.map((n, h) => item(hourTxt(h), n)), { title, ticks: values.map((_, h) => (h % 6 ? '' : hourTxt(h))) });

/** Teilnehmende: bei mehreren Cons Balken je Con, bei einer Säulen je Tag. */
function personsCard(d) {
  if (d.selected.length === 1) {
    const days = d.regs?.perDay;
    if (!days || !sum(days.map(x => x.n))) return null;
    const few = days.length <= 7;
    return card(T('Teilnehmende je Tag'), [cols(days.map(x => item(date(x.date, { weekday: 'long', day: 'numeric', month: 'long' }), x.n)), {
      all: few, ticks: few ? days.map(x => date(x.date, { weekday: 'short' })) : null, axis: few ? null : [date(days[0].date, { day: 'numeric', month: 'short' }), date(days[days.length - 1].date, { day: 'numeric', month: 'short' })] })]);
  }
  const list = d.cons.filter(c => d.selected.includes(c.id) && c.persons !== null).sort((a, b) => a.firstDay.localeCompare(b.firstDay)).slice(-12);
  if (!sum(list.map(c => c.persons))) return null;
  return card(T('Teilnehmende je Con'), [bars(list.map(c => item(conLabel(c), c.persons, undefined, undefined, c.running || c.future ? { note: T('Stand jetzt') } : null)))]);
}
function weeksCard(R) {
  const w = R.weeks || [];
  let hi = w.length - 1; while (hi >= 0 && !w[hi]) hi--;
  if (hi < 0) return null;
  const top = Math.min(hi, 52), name = i => (i === 0 ? T('Letzte Woche vor Beginn') : i === 52 && hi >= 52 ? T('52 Wochen oder mehr vorher') : plural(i, '1 Woche vorher', '{*} Wochen vorher'));
  const items = [];
  for (let i = top; i >= 0; i--) items.push(item(name(i), i === 52 ? sum(w.slice(52)) : w[i] || 0));
  const m = R.medianLeadDays;
  const half = m === null ? null : say(!m ? T('Die Hälfte hat sich erst zum Beginn angemeldet.')
    : tf('Die Hälfte war {*} vor Beginn angemeldet.', m >= 7 ? plural(Math.round(m / 7), '1 Woche', '{*} Wochen') : plural(Math.round(m), '1 Tag', '{*} Tage')));
  return card(T('Wann melden sich die Leute an?'), [half, cols(items, { all: items.length <= 7, axis: top ? [name(top), T('letzte Woche')] : [T('letzte Woche'), ''] })]);
}

function useful(d) {
  const R = d.regs && (d.regs.registrations || sum(Object.values(d.regs.status).map(s => s.persons))) ? d.regs : null;
  const I = d.invites?.sent ? d.invites : null, B = d.board?.tables ? d.board : null, mails = d.mails.total;
  const status = R?.status;
  const head = card('', [tiles([
    R && item(T('Zugesagt'), status.confirmed.persons, undefined, T('Personen')),
    R && item(T('Anmeldungen'), R.registrations),
    R && item(T('Warteliste'), status.waitlist.persons, undefined, T('Personen')),
    R && item(T('Storniert'), status.cancelled.persons, undefined, T('Personen')),
    I && item(T('Einladungen'), I.sent),
    mails && item(T('E-Mails verschickt'), mails),
  ])], { plain: true });
  const stand = R ? [['confirmed', T('Zugesagt')], ['pending', T('Offen')], ['waitlist', T('Warteliste')], ['cancelled', T('Storniert')]].map(([k, l]) => item(l, status[k].persons)) : [];
  const known = [];
  if (R) {
    if (R.overnight || R.dayGuests) known.push(item(T('Übernachtung'), R.overnight, plural(R.overnight, '1 Person', '{*} Personen')), item(T('Tagesgäste'), R.dayGuests, plural(R.dayGuests, '1 Person', '{*} Personen')));
    if (R.beds) known.push(item(T('Zimmer belegt'), share(R.bedsUsed, R.beds), undefined, tf('{*} von {*} Betten', num(R.bedsUsed), num(R.beds))));
    if (R.paid?.due) known.push(item(T('Bezahlt'), tf('{*} von {*}', num(R.paid.paid), num(R.paid.due)), undefined, T('Anmeldungen')));
    if (R.returning !== null) known.push(item(T('Schon einmal dabei'), R.returning, plural(R.returning, '1 Person', '{*} Personen')));
    if (R.medianAnswerHours !== null) known.push(item(T('Bis zur Zusage dauert es meist'), span(R.medianAnswerHours)));
    if (R.medianPayDays !== null) known.push(item(T('Bis zur Zahlung dauert es meist'), R.medianPayDays ? plural(Math.round(R.medianPayDays), '1 Tag', '{*} Tage') : T('weniger als einen Tag')));
  }
  const games = B ? B.games.slice(0, 5).map(g => item(g.name, g.tables, plural(g.tables, '1 Partie', '{*} Partien'))) : [];
  return [head, personsCard(d), R && weeksCard(R),
    I && card(T('Einladungen'), [bars([item(T('Eingeladen'), I.sent), item(T('Angemeldet'), I.registered, tf('{*} ({*})', num(I.registered), share(I.registered, I.sent))), item(T('Zugesagt'), I.confirmed, tf('{*} ({*})', num(I.confirmed), share(I.confirmed, I.sent)))]),
      I.reminded ? facts([item(T('Davon erinnert'), I.reminded)]) : null], { pair: 'stand' }),
    sum(stand.map(x => x.v)) ? card(T('Stand der Anmeldungen'), [bars(stand)], { hint: T('Gezählt in Personen.'), pair: 'stand' }) : null,
    card(T('Gut zu wissen'), [facts(known)], { pair: 'wissen' }),
    B && card(T('Pinnwand'), [tiles([item(T('Partien'), B.tables), B.offered ? item(T('Plätze besetzt'), share(B.seats, B.offered), undefined, tf('{*} von {*}', num(B.seats), num(B.offered))) : null, B.people ? item(T('Mitspielende'), B.people) : null]),
      games.length ? bars(games, T('Die beliebtesten Spiele')) : null], { pair: 'wissen' }),
  ];
}

/** „1.284 Stunden am Tisch, das sind 53 Tage am Stück.“ (ganze Sätze, damit sie sich übersetzen lassen). */
function tableTime(h) {
  if (h === 1) return T('1 Stunde am Tisch.');
  if (h < 24) return tf('{*} Stunden am Tisch.', num(h));
  return h < 48 ? tf('{*} Stunden am Tisch, das ist 1 Tag am Stück.', num(h)) : tf('{*} Stunden am Tisch, das sind {*} Tage am Stück.', num(h), num(Math.floor(h / 24)));
}

function nerd(d) {
  const R = d.regs, B = d.board, M = d.mails;
  const kinds = M.byKind.map(x => item(MAIL[x.kind] || MAIL.sonstige, x.n));
  const month = (m, o) => date(m + '-15', o);
  const mailCard = M.total ? card(T('E-Mails'), [
    tiles([item(T('E-Mails insgesamt'), M.total), M.best ? item(T('Rekordtag'), M.best.n, undefined, date(M.best.day), { unit: T(M.best.n === 1 ? 'E-Mail' : 'E-Mails') }) : null]),
    bars(kinds, T('Nach Art')),
    sum(M.months.map(x => x.n)) ? cols(M.months.map(x => item(month(x.month, { month: 'long', year: 'numeric' }), x.n)), { title: T('Je Monat'), axis: [month(M.months[0].month, { month: 'short', year: 'numeric' }), month(M.months[M.months.length - 1].month, { month: 'short', year: 'numeric' })] }) : null,
  ], { hint: tf('E-Mails werden vollständig gezählt seit {*}. Davor zählen nur Einladungen, Zusagen, Rundmails, Zugänge und Rechnungen.', date(M.since)) }) : null;
  const hours = R && sum(R.hours) ? card(T('Anmeldungen nach Uhrzeit'), [hourCols(R.hours)], { pair: 'wann' }) : null;
  const week = R && sum(R.weekdays) ? card(T('Anmeldungen nach Wochentag'), [cols(R.weekdays.map((n, i) => item(weekday(i, true), n)), { all: true, ticks: R.weekdays.map((_, i) => weekday(i)) })], { pair: 'wann' }) : null;
  const out = [mailCard, hours, week];
  if (B) {
    const h = Math.round(B.minutes / 60), pd = B.perDay && sum(B.perDay.map(x => x.n)) ? B.perDay : null;
    const starts = sum(B.startHours) ? hourCols(B.startHours, T('Startzeiten')) : null;
    const days = pd ? cols(pd.map(x => item(date(x.date, { weekday: 'long', day: 'numeric', month: 'long' }), x.n)), { title: T('Partien je Tag'), all: pd.length <= 7, ticks: pd.length <= 7 ? pd.map(x => date(x.date, { weekday: 'short' })) : null }) : null;
    out.push(card(T('Am Spieltisch'), [
      h ? say(tableTime(h)) : null,
      tiles([
        B.personMinutes ? item(T('Stunden, wenn man alle Mitspielenden zusammenzählt'), Math.round(B.personMinutes / 60)) : null,
        B.longest ? item(T('Längste Partie'), duration(B.longest.minutes), undefined, B.longest.game) : null,
        B.biggest ? item(T('Größte Runde'), B.biggest.players, undefined, B.biggest.game, { unit: T(B.biggest.players === 1 ? 'Person' : 'Personen') }) : null,
        B.latest ? item(T('Späteste Partie'), clockTxt(B.latest.clock), undefined, B.latest.game) : null,
        B.gameCount ? item(T('Verschiedene Spiele'), B.gameCount) : null,
        B.longestName ? item(T('Zeichen im längsten Spielnamen'), B.longestName.chars, undefined, B.longestName.game) : null,
      ]), starts, days]));
    out.push(card(T('Drumherum'), [tiles([['chat', T('Nachrichten im Chat')], ['direct', T('Direkte Nachrichten')], ['marketItems', T('Angebote auf dem Flohmarkt')], ['marketSold', T('Davon verkauft')],
      ['brought', T('Mitgebrachte Spiele')], ['wishes', T('Wunschspiele')], ['waitJoined', T('Auf eine Warteliste gesetzt')], ['waitPromoted', T('Davon nachgerückt')], ['changes', T('Einträge im Verlauf')]]
      .map(([k, l]) => (B[k] ? item(l, B[k]) : null)))]));
  }
  if (d.selected.length > 1) {
    const best = key => d.cons.filter(c => d.selected.includes(c.id) && c[key] > 0).sort((a, b) => b[key] - a[key])[0];
    const big = best('persons'), busy = best('tables');
    out.push(card(T('Rekorde'), [tiles([big ? item(T('Größte Con'), big.persons, undefined, conLabel(big), { unit: T(big.persons === 1 ? 'Person' : 'Personen') }) : null, busy ? item(T('Meiste Partien'), busy.tables, undefined, conLabel(busy)) : null])]));
  }
  return out;
}

/** Ehrliche Hinweise zur Herkunft: gesicherte Kennzahlen und gelöschte Daten. */
function origin(d) {
  const out = [], R = d.regs, B = d.board;
  if (R?.savedCons) out.push(plural(R.savedCons, 'Bei 1 Con sind die Anmeldedaten schon gelöscht, hier zählen die gesicherten Kennzahlen.', 'Bei {*} Cons sind die Anmeldedaten schon gelöscht, hier zählen die gesicherten Kennzahlen.'));
  if (R?.lostCons) out.push(plural(R.lostCons, 'Bei 1 Con sind die Anmeldedaten gelöscht und nichts gesichert. Sie fehlt hier.', 'Bei {*} Cons sind die Anmeldedaten gelöscht und nichts gesichert. Sie fehlen hier.'));
  if (B?.savedCons) out.push(plural(B.savedCons, 'Bei 1 Con sind die Pinnwand-Daten schon gelöscht, hier zählen die gesicherten Kennzahlen.', 'Bei {*} Cons sind die Pinnwand-Daten schon gelöscht, hier zählen die gesicherten Kennzahlen.'));
  if (B?.lostCons) out.push(plural(B.lostCons, 'Bei 1 Con sind die Pinnwand-Daten gelöscht und nichts gesichert. Sie fehlt hier.', 'Bei {*} Cons sind die Pinnwand-Daten gelöscht und nichts gesichert. Sie fehlen hier.'));
  return out;
}

export function statistikSection(k) {
  const { el, rootApi, toast, field } = k;
  const saved = statsSection(k);
  let state = { sel: 'all', custom: false, tab: 'nuetzlich' };
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) state = { sel: Array.isArray(s.sel) && s.sel.length ? s.sel.map(String) : 'all', custom: !!s.custom, tab: ['nuetzlich', 'nerd', 'gesichert'].includes(s.tab) ? s.tab : 'nuetzlich' }; } catch { /* Voreinstellung */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* nur für jetzt */ } };
  let d = null, err = '', busy = false, seq = 0, wanted = ''; // wanted: Kürzel der Con aus „Statistiken dieser Con“

  const path = () => '/api/' + PATH + '?cons=' + (state.sel === 'all' ? 'all' : state.sel.map(encodeURIComponent).join(','));
  const again = refresher({ el, data: () => d, redraw: () => k.render(), loading: () => busy, load: () => { const no = seq; return rootApi(path()).then(r => { if (no === seq) { d = r; err = ''; } }); } });
  /** Kürzel → ID; eine gelöschte Con kann dasselbe Kürzel gehabt haben. */
  const idOfSlug = (slug, list) => {
    const hit = list.filter(x => x.slug === slug);
    return (hit.find(x => x.state !== 'deleted') || hit[0])?.id;
  };
  function load() {
    const no = ++seq;
    busy = true; err = ''; again.reset();
    rootApi(path()).then(r => {
      if (no !== seq) return;
      d = r; busy = false;
      if (wanted) {
        const id = idOfSlug(wanted, r.cons); wanted = '';
        if (id) { state.sel = [id]; state.custom = false; keep(); if (r.selected.length !== 1 || r.selected[0] !== id) { load(); return; } }
      }
      if (state.sel !== 'all') { // gelöschte Cons aus der Wahl nehmen
        const left = state.sel.filter(id => r.cons.some(c => c.id === id));
        if (left.length !== state.sel.length) { state.sel = left.length ? left : 'all'; if (!left.length) state.custom = false; keep(); }
      }
      k.render();
    }).catch(e => { if (no === seq) { busy = false; err = e.message; k.render(); } });
    k.render();
  }
  const pick = (sel, custom) => { const same = String(sel) === String(state.sel); state.sel = sel; state.custom = custom; keep(); if (same) k.render(); else load(); };

  /* ---------- Kopf ---------- */
  function chooser() {
    const all = d.cons, one = !state.custom && state.sel !== 'all' && state.sel.length === 1;
    const label = c => conLabel(c) + (c.state === 'deleted' ? ' · ' + T('gelöscht') : c.state === 'draft' ? ' · ' + T('Entwurf') : '');
    const select = el('select', { id: 'st-sel', onchange: e => {
      const v = e.target.value;
      if (v === 'all') pick('all', false);
      else if (v === 'custom') pick(state.sel === 'all' ? all.map(c => c.id) : state.sel, true);
      else pick([v], false);
    } }, el('option', { value: 'all', text: T('Alle Cons') }), all.map(c => el('option', { value: c.id, text: label(c) })), el('option', { value: 'custom', text: T('Eigene Auswahl …') }));
    select.value = state.custom ? 'custom' : one ? state.sel[0] : state.sel === 'all' ? 'all' : 'custom';
    const picked = state.sel === 'all' ? all.map(c => c.id) : state.sel;
    const list = cardsOf(state.tab);
    return el('div', { class: 'card vw-sec st-pick' }, el('div', { class: 'st-head' }, field(T('Welche Cons zählen?'), select), again.button('st-new'),
      list.length ? el('button', { class: 'btn btn-soft btn-sm', type: 'button', id: 'st-csv', onclick: csv }, T('Als CSV (Excel)')) : null),
      select.value === 'custom' ? el('fieldset', { class: 'st-checks' }, el('legend', { class: 'sr-only', text: T('Eigene Auswahl') }), all.map(c => el('label', null,
        el('input', { type: 'checkbox', id: 'st-c-' + c.id, checked: picked.includes(c.id), onchange: e => {
          const next = all.map(x => x.id).filter(id => (id === c.id ? e.target.checked : picked.includes(id)));
          if (!next.length) { e.target.checked = true; toast(T('Mindestens eine Con muss zählen.')); return; }
          pick(next, true);
        } }), el('span', { text: label(c) })))) : null, again.status());
  }
  const TABS = [['nuetzlich', T('Nützlich')], ['nerd', T('Nerdkram')], ['gesichert', T('Gesichert')]];
  function tabs() {
    const go = id => { state.tab = id; keep(); k.render(); document.getElementById('st-tab-' + id)?.focus(); };
    return el('div', { class: 'st-tabs', role: 'tablist', 'aria-label': T('Ansicht'), onkeydown: e => {
      const i = TABS.findIndex(x => x[0] === state.tab), next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault(); go(TABS[(next + TABS.length) % TABS.length][0]);
    } }, TABS.map(([id, label]) => el('button', { type: 'button', class: 'st-tab', role: 'tab', id: 'st-tab-' + id, 'aria-selected': String(state.tab === id), 'aria-controls': 'st-panel', tabindex: state.tab === id ? '0' : '-1', onclick: () => go(id) }, label)));
  }

  /* ---------- Karten zeichnen ---------- */
  const tileView = b => el('ul', { class: 'st-tiles' + ([5, 6].includes(b.items.length) ? ' three' : '') }, b.items.map(x => el('li', null,
    el('span', { class: 'st-num' }, el('b', { class: 'st-big' + (String(x.show).length > 15 ? ' long huge' : String(x.show).length > 6 ? ' long' : ''), text: x.show }), x.unit ? el('span', { class: 'st-unit', text: x.unit }) : null),
    el('span', { text: x.label }), x.sub ? el('small', { text: x.sub }) : null)));
  function barView(b) {
    const max = Math.max(1, ...b.items.map(x => x.v)), room = Math.max(...b.items.map(x => String(x.show).length));
    return el('ul', { class: 'st-bars' }, b.items.map(x => el('li', null, el('span', { class: 'st-l' }, x.label, x.note ? el('small', { text: x.note }) : null),
      el('span', { class: 'st-track' }, el('span', { class: 'st-hfill', 'aria-hidden': 'true', style: `--p:${(x.v / max).toFixed(4)};--r:${room + 2}ch` }), el('b', { text: x.show })))));
  }
  /** Säulen: Beschriftet ist der höchste Wert; die anderen zeigt die Zeile darüber bei Tipp, Überfahren oder Fokus (Pfeiltasten). */
  function colView(b, title) {
    const values = b.items.map(x => x.v), max = Math.max(1, ...values), top = values.indexOf(Math.max(...values)), n = b.items.length;
    const all = b.all && max < 1000, read = el('p', { class: 'st-read', 'aria-hidden': 'true', text: ' ' });
    const text = x => x.label + ': ' + x.show;
    const show = i => { read.textContent = text(b.items[i]); };
    const buttons = b.items.map((x, i) => el('button', { type: 'button', class: 'st-col', tabindex: i === top ? '0' : '-1', 'aria-label': text(x),
      onclick: e => { show(i); e.currentTarget.focus({ preventScroll: true }); }, onfocus: () => show(i), onpointerenter: () => show(i),
      onkeydown: e => {
        const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: n - 1 }[e.key];
        if (next === undefined || !buttons[next]) return;
        e.preventDefault(); buttons[i].tabIndex = -1; buttons[next].tabIndex = 0; buttons[next].focus();
      } },
    el('span', { class: 'st-box', 'aria-hidden': 'true' }, el('span', { class: 'st-plot' },
      x.v ? el('span', { class: 'st-fill', style: `--p:${(x.v / max).toFixed(4)}` }) : null,
      x.v && (all || i === top) ? el('span', { class: 'st-n' + (all ? '' : i < n * 0.2 ? ' l' : i > n * 0.8 - 1 ? ' r' : ''), style: `--p:${(x.v / max).toFixed(4)}`, text: num(x.v) }) : null)),
    b.ticks ? el('span', { class: 'st-tick' + (all ? '' : ' free'), 'aria-hidden': 'true', text: b.ticks[i] }) : null));
    return el('div', { class: 'st-chart' },
      el('div', { class: 'st-cols', role: 'group', 'aria-label': title, style: `grid-template-columns:repeat(${n},minmax(0,1fr))`, onpointerleave: () => { read.textContent = ' '; } }, buttons), // i18n-ok: CSS
      b.axis ? el('div', { class: 'st-axis', 'aria-hidden': 'true' }, el('span', { text: b.axis[0] }), el('span', { text: b.axis[1] })) : null, read);
  }
  const blockView = (b, title) => [b.title ? el('h4', { class: 'st-h', text: b.title }) : null,
    b.type === 'tiles' ? tileView(b) : b.type === 'hbars' ? barView(b) : b.type === 'cols' ? colView(b, b.title || title) : b.type === 'text' ? el('p', { class: 'st-say', text: b.text })
      : el('dl', { class: 'st-facts' }, b.items.map(x => el('div', null, el('dt', { text: x.label }), el('dd', null, el('b', { text: x.show }), x.sub ? el('small', { text: ' ' + x.sub }) : null))))];
  const cardView = c => el('div', { class: c.plain ? 'st-plain' : 'card vw-sec' }, c.title ? el('h3', { text: c.title }) : null, c.blocks.flatMap(b => blockView(b, c.title)), c.hint ? el('p', { class: 'help', text: c.hint }) : null);
  /** Zwei kurze Karten eines Paars kommen am PC nebeneinander; fehlt eine, bleibt die andere breit. */
  const rows = list => {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const c = list[i], next = list[i + 1];
      if (c.pair && next?.pair === c.pair) { out.push(el('div', { class: 'st-row' }, cardView(c), cardView(next))); i++; }
      else out.push(cardView(c));
    }
    return out;
  };
  const cardsOf = tab => (tab === 'nerd' ? nerd(d) : useful(d)).filter(c => c && c.blocks.length);

  function csv() {
    const plain = v => (typeof v === 'number' ? String(v).replace('.', ',') : String(v));
    const counted = d.cons.filter(c => d.selected.includes(c.id)).map(conLabel).join(', ');
    const rows = [[T('Reiter'), T('Abschnitt'), T('Bezeichnung'), T('Wert'), T('Zusatz')], ['', '', T('Cons'), counted, '']];
    for (const [tab, name] of TABS.slice(0, 2)) for (const c of cardsOf(tab)) for (const b of c.blocks) {
      const where = [c.title || T('Überblick'), b.title].filter(Boolean).join(': ');
      if (b.type === 'text') rows.push([name, where, b.text, '', '']);
      else for (const x of b.items) rows.push([name, where, x.label, plain(typeof x.v === 'number' ? x.v : x.show), [x.unit, x.note, x.sub].filter(Boolean).join(' · ')]);
    }
    const a = el('a', { href: URL.createObjectURL(csvBlob(rows)), download: 'statistik.csv' }); document.body.append(a); a.click(); a.remove(); // i18n-ok: Dateiname
  }

  function panel() {
    if (state.tab === 'gesichert') return saved.render();
    if (!d) return err ? el('div', { class: 'vw-sec' }, el('div', { class: 'warn', role: 'alert', text: err }), el('div', { class: 'actions' }, el('button', { class: 'btn btn-soft', type: 'button', onclick: load }, T('Noch einmal versuchen'))))
      : el('p', { class: 'help', text: T('Lädt …') });
    const list = cardsOf(state.tab), notes = origin(d);
    return el('div', { class: 'vw-sec', translate: 'no', 'aria-busy': String(busy) },
      err ? el('div', { class: 'warn', role: 'alert', text: err }) : null,
      list.length ? rows(list) : el('div', { class: 'card' }, el('p', { class: 'help', text: T('Noch keine Zahlen. Sie erscheinen, sobald sich jemand anmeldet oder eine Partie eingetragen ist.') })),
      notes.length ? el('div', { class: 'card vw-sec st-origin' }, el('h3', { text: T('Woher die Zahlen kommen') }), notes.map(t => el('p', { class: 'help', text: t }))) : null);
  }
  function render() {
    if (state.tab !== 'gesichert' && !d && !busy && !err) queueMicrotask(() => { if (!d && !busy && !err) load(); });
    return el('div', { class: 'vw-sec st' },
      d && state.tab !== 'gesichert' ? el('div', { class: 'st-plain', translate: 'no' }, chooser()) : null,
      tabs(),
      el('div', { id: 'st-panel', role: 'tabpanel', 'aria-labelledby': 'st-tab-' + state.tab }, panel()));
  }
  /** Alte Adresse „kennzahlen“ und Verweis „Statistiken dieser Con“ (statistik/<Kürzel>). */
  function open(what) {
    if (what === 'kennzahlen') state.tab = 'gesichert';
    else { wanted = what.slice('statistik/'.length); state.tab = 'nuetzlich'; d = null; }
    keep();
  }
  return { id: 'statistik', ic: '📊', title: T('Statistiken'), sub: T('Zahlen zu euren Cons'), render, open, home: HOME, refresh: () => { again.reset(); seq++; d = null; err = ''; busy = false; saved.refresh(); } };
}
