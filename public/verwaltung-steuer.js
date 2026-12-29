// Rechnungen › Einstellungen: Preise nach Leistungen aufteilen (Verpflegung, Getränke, Programm, eigene Leistung), jede mit eigenem Steuersatz.
// Gerechnet wird mit denselben Regeln wie auf dem Server (steuer.js); die Beispiele zeigen das Ergebnis für die Preise dieser Con.
import { T, tf } from './verwaltung-i18n.js';
import { centsIn } from './betrag.js';
import { flag } from './pflichtfelder.js';
import { ico } from './symbole.js';
import { MAX_OTHERS, othersOf, rateText, servicesOf, splitHas, splitOn, taxInMargin } from './steuer.js';

const LEGS = ['meals', 'program'];
const blankLeg = () => ({ kind: 'fixed', amount: '', rate: '', name: '' });
const filled = x => !!(x.amount.trim() || x.name.trim() || x.rate.trim());
/** Kennung im Formular: other, other2, other3 … */
const otherAt = i => 'other' + (i ? i + 1 : '');
/** Fester Betrag fürs Eingabefeld, immer mit zwei Nachkommastellen: 250 → „2,50“, englisch „2.50“ */
const sum = c => num((c / 100).toFixed(2));
const num = v => v == null || v === '' ? '' : String(v).replace('.', window.CV?.lang === 'en' ? '.' : ',');
const cents = v => centsIn(String(v ?? '').replace('%', ''), { lang: window.CV?.lang, symbol: window.CV?.currencySymbol });
const rateIn = v => { const t = String(v ?? '').trim().replace(',', '.').replace(/\s*%$/, ''); return /^\d{1,2}(\.\d{1,4})?$/.test(t) ? Number(t) : null; };

/** Gespeicherte Aufteilung → Eingabefelder (Text). */
export function splitDraft(split) {
  const leg = x => ({ kind: x?.kind || 'fixed', amount: !x ? '' : x.kind === 'percent' ? num(x.amount / 100) : sum(x.amount), rate: num(x?.rate), name: x?.name || '', drinks: !x?.drinks ? '' : x.drinksKind === 'fixed' ? sum(x.drinks) : num(x.drinks / 100), drinksKind: x?.drinksKind === 'fixed' ? 'fixed' : 'percent', drinksRate: num(x?.drinksRate) });
  return { on: splitOn(split), ...Object.fromEntries(['night', 'day'].map(s => [s, { ...Object.fromEntries(LEGS.map(k => [k, leg(split?.[s]?.[k])])), others: othersOf(split?.[s]).map(x => { const { kind, amount, rate, name } = leg(x); return { kind, amount, rate, name }; }) }])) };
}
/** Eingabefelder → Aufteilung zum Speichern. problems: [Feld, Meldung]. */
export function splitOut(d) {
  const out = {}, problems = [];
  if (!d.on) return { out: null, problems };
  for (const s of ['night', 'day']) {
    const res = {}; let pct = 0;
    for (const [k, x, own] of [...LEGS.map(k => [k, d[s][k]]), ...d[s].others.map((x, i) => [otherAt(i), x, true])]) {
      const at = s + '.' + k, amount = cents(x.amount);
      if (amount === null || (x.kind === 'percent' && amount > 10000)) { problems.push([at + '.amount', T(x.kind === 'percent' ? 'Bitte einen Anteil von 0 bis 100 % eintragen.' : 'Bitte einen Betrag wie 12,50 eintragen.')]); continue; }
      if (!amount) { if (own) problems.push([at + '.amount', T('Bitte einen Anteil eintragen oder die Leistung entfernen.')]); continue; }
      if (x.kind === 'percent' && (pct += amount) > 10000) problems.push([at + '.amount', T('Die Anteile ergeben zusammen mehr als 100 %.')]);
      const rate = rateIn(x.rate); if (rate === null) problems.push([at + '.rate', T('Bitte einen Steuersatz eintragen, z. B. 7.')]);
      const v = { kind: x.kind, amount, rate };
      if (own) { v.name = x.name.trim(); if (!v.name) problems.push([at + '.name', T('Bitte einen Namen eintragen.')]); if (res.other) (res.more ||= []).push(v); else res.other = v; continue; }
      if (k === 'meals') {
        const fixed = x.drinksKind === 'fixed', drinks = cents(x.drinks);
        if (drinks === null || drinks > (fixed ? 1000000 : 10000)) problems.push([at + '.drinks', T(fixed ? 'Bitte einen Betrag wie 12,50 eintragen.' : 'Bitte einen Anteil von 0 bis 100 % eintragen.')]);
        else if (drinks) { v.drinks = drinks; if (fixed) v.drinksKind = 'fixed'; v.drinksRate = rateIn(x.drinksRate); if (v.drinksRate === null) problems.push([at + '.drinksRate', T('Bitte einen Steuersatz eintragen, z. B. 19.')]); }
      }
      res[k] = v;
    }
    if (Object.keys(res).length) out[s] = res;
  }
  return { out, problems };
}
/** Meldungen an die Felder setzen und zum ersten springen. */
export function showProblems(root, problems) {
  let first = null; for (const [at, text] of problems) { const i = root.querySelector('[data-split="' + at + '"]'); if (i) { const box = i.closest('details.sp-leg'); if (box) box.open = true; flag(i, text); first ||= i; } } // i18n-ok: Selektor
  first?.focus();
}

/** Kasten für eine Gästegruppe oder die Einkaufskosten: farbiger Kopf mit Symbol, darunter der Inhalt. tone: 'a' oder 'b'. */
const group = (el, icon, title, tone, ...kids) => el('section', { class: 'sp-grp sp-' + tone }, el('h5', null, ico(icon), el('span', { text: title })), ...kids);
/** Erklärung zum Aufklappen, die man meist nur einmal liest. */
const mini = (el, ...texts) => el('details', { class: 'mini' }, el('summary', { text: T('Mehr dazu') }), ...texts.filter(Boolean).map(t => el('p', { class: 'help', text: t })));

/** o: { el, field, help, money, prices, offers: {night, day}, rates(): {main, night, day} als Eingabetext, code } */
export function splitBox(d, o) {
  const legOf = key => ['main', 'drinks', 'program', 'other'].includes(key) ? key : 'food'; // Farbe je Leistung, in Eingabe und Beispiel gleich
  const { el, field, help } = o, body = el('div', { class: 'vw-sec' }), sum = {}, rest = {}, left = {};
  const NAME = { food: T('Speisen'), meals: T('Verpflegung'), drinks: T('Getränke'), program: T('Programm') };
  const draw = () => { o.changed?.(); for (const s of Object.keys(sum)) {
    const { out, problems } = splitOut({ ...d, on: true }), p = out?.[s], bad = problems.some(x => x[0].startsWith(s + '.')), rates = o.rates(), main = rateIn(String(rates[s] ?? '').trim() || rates.main);
    if (rest[s]) {
      rest[s].textContent = main === null ? '–' : rateText(main, window.CV?.lang === 'en');
      // Was je Preis übrig bleibt, gerechnet wie in den Beispielen; mehrere Preise als Spanne
      const all = bad ? [] : o.prices[s].map(x => servicesOf(x.cents, p, x.fed, main ?? 0).find(y => y.key === 'main')?.cents || 0), lo = Math.min(...all), hi = Math.max(...all);
      left[s].textContent = !all.length ? '–' : lo === hi ? o.money(lo) : tf('{*} bis {*}', o.money(lo), o.money(hi));
    }
    sum[s].replaceChildren(...(bad || main === null || !splitHas(p) ? [help(T('Sobald Beträge und Steuersätze eingetragen sind, stehen hier Beispiele mit den Preisen dieser Con.'))] : o.prices[s].map(x => {
      const parts = servicesOf(x.cents, p, x.fed, main), want = [x.fed && p.meals, p.program, ...othersOf(p)].reduce((a, y) => a + (y && y.kind === 'fixed' ? y.amount : 0), 0);
      return el('div', { class: 'sv-ex' }, el('div', { class: 'sv-h' }, el('b', { text: T(x.label) }), el('b', { text: o.money(x.cents) })),
        el('div', { class: 'sv-bar', 'aria-hidden': 'true' }, ...parts.filter(y => y.cents > 0).map(y => el('i', { 'data-leg': legOf(y.key), 'data-n': y.n, style: 'flex-grow:' + y.cents }))),
        ...parts.map(y => el('div', { class: 'sv-l', 'data-leg': legOf(y.key), 'data-n': y.n }, el('span', { text: y.key === 'main' ? (s === 'night' ? T('Übernachtung') : T('Teilnahme')) : y.name || NAME[y.key] }), el('span', { class: 'sv-r', text: rateText(y.rate, window.CV?.lang === 'en') }), el('span', { text: o.money(y.cents) }))),
        want > x.cents ? el('p', { class: 'warn', text: T('Die Beträge sind zusammen höher als dieser Preis. Bitte prüfen.') }) : null,
        x.fed && p.meals?.drinksKind === 'fixed' && p.meals.drinks > parts.filter(y => ['food', 'meals', 'drinks'].includes(y.key)).reduce((a, y) => a + y.cents, 0) ? el('p', { class: 'warn', text: T('Der Betrag für Getränke ist höher als der Anteil der Verpflegung. Dann zählt der ganze Anteil als Getränke.') }) : null);
    })));
  } };
  /** Eingabefeld einer Leistung. x: ihr Entwurf, at: Kennung für Fehlermeldungen. */
  const text = (x, at, key, a = {}) => el('input', { type: 'text', inputmode: key === 'name' ? null : 'decimal', maxlength: key === 'name' ? 40 : 9, value: x[key], 'data-split': at + '.' + key, oninput: e => { x[key] = e.target.value; (a.after || draw)(); }, placeholder: a.placeholder });
  const unit = (x, key, label, order, after) => el('select', { 'aria-label': label, onchange: e => { x[key] = e.target.value; (after || draw)(); } }, ...order.map(v => el('option', { value: v, selected: x[key] === v ? true : null }, v === 'fixed' ? window.CV.currencySymbol : '%')));
  /** Eine Zeile je Leistung: Farbpunkt und Name, Anteil am Preis, Steuersatz. Am Handy rutschen die beiden Felder unter den Namen. */
  const line = (legName, name, amount, rate, cls) => el('div', { class: 'sp-row' + (cls ? ' ' + cls : ''), 'data-leg': legName, role: typeof name === 'string' ? 'group' : null, 'aria-label': typeof name === 'string' ? name : null }, typeof name === 'string' ? el('div', { class: 'sp-name', text: name }) : name, amount, rate);
  const amountOf = (x, at, key, kind, label, unitLabel, order, after) => field(label, el('div', { class: 'way-dis' }, text(x, at, key, { placeholder: '0', after }), unit(x, kind, unitLabel, order, after)));
  const plain = (x, at, leg, name, after) => line(leg, name, amountOf(x, at, 'amount', 'kind', T('Anteil am Preis'), T('Angabe in'), ['fixed', 'percent'], after), field(T('Steuersatz in %'), text(x, at, 'rate', { after })));
  /** Weitere Leistungen: Ist eine aufgeklappt, steht darunter gleich die nächste bereit. Leere zählen nicht und werden nicht gespeichert. */
  const extras = s => {
    const box = el('div', { class: 'sp-more' }), list = [];
    const sync = () => { // ausgefüllte der Reihe nach nummerieren, damit Fehler und Farben zur richtigen Zeile gehören
      const full = list.filter(z => filled(z.x)); d[s].others = full.map(z => z.x);
      [...full, ...list.filter(z => !filled(z.x))].forEach((z, i) => { z.node.dataset.n = i; for (const f of z.node.querySelectorAll('[data-split]')) f.dataset.split = s + '.' + otherAt(i) + '.' + f.dataset.split.split('.').pop(); // i18n-ok: Selektor
        z.title.textContent = T('Weitere Leistung') + (z.x.name.trim() ? ': ' + z.x.name.trim() : ''); z.drop.hidden = !filled(z.x); });
      draw();
    };
    const offer = () => { const last = list.at(-1); if (list.length < MAX_OTHERS && (!last || last.node.open || filled(last.x))) put(blankLeg(), false); };
    const put = (x, open) => {
      const z = { x }, at = s + '.other';
      z.title = el('span', { translate: 'no' }); z.drop = el('button', { type: 'button', class: 'btn btn-ghost btn-sm', onclick: () => {
        const i = list.indexOf(z); list.splice(i, 1); z.node.remove(); offer(); sync(); (list[i] || list.at(-1)).node.querySelector('summary').focus(); box.dispatchEvent(new Event('change', { bubbles: true })); // i18n-ok: Ereignisname
      } }, T('Entfernen'));
      z.node = el('details', { class: 'sp-leg', 'data-leg': 'other', open: open ? true : null, ontoggle: () => {
        if (z.node.open) offer(); else while (list.length > 1 && !filled(x) && list.at(-1) !== z && !filled(list.at(-1).x) && !list.at(-1).node.open) list.pop().node.remove(); // wieder zugeklappt: nicht zwei leere anbieten
        sync();
      } }, el('summary', null, z.title), plain(x, at, null, field(T('Name der Leistung'), text(x, at, 'name', { placeholder: T('z. B. Shuttle'), after: sync })), sync), el('div', { class: 'sp-drop' }, z.drop));
      list.push(z); box.append(z.node);
    };
    for (const x of d[s].others) put(x, true);
    offer(); return { box, sync };
  };
  const rows = s => {
    const fed = o.prices[s].some(x => x.fed), m = d[s].meals, more = extras(s);
    const node = el('div', { class: 'sp-rows' },
      el('div', { class: 'sp-row sp-head', 'aria-hidden': 'true' }, el('span', { class: 'sp-name', text: T('Leistung im Preis') }), el('span', { class: 'f', text: T('Anteil am Preis') }), el('span', { class: 'f', text: T('Steuersatz in %') })),
      fed ? plain(m, s + '.meals', 'food', T('Verpflegung')) : null,
      fed ? line('drinks', T('Davon Getränke'), amountOf(m, s + '.meals', 'drinks', 'drinksKind', T('Anteil an der Verpflegung'), T('Getränke angeben in'), ['percent', 'fixed']), field(T('Steuersatz Getränke in %'), text(m, s + '.meals', 'drinksRate')), 'sp-sub') : null,
      plain(d[s].program, s + '.program', 'program', T('Programm')), more.box,
      o.margin && s === 'night' ? null : el('div', { class: 'sp-row sp-rest', 'data-leg': 'main' }, el('div', { class: 'sp-name', text: s === 'night' ? T('Übernachtung') : T('Teilnahme') }), el('span', { class: 'f' }, left[s] = el('b'), el('small', { text: T('Rest des Preises') })), rest[s] = el('b', { class: 'f' })));
    more.sync(); return node;
  };
  const stays = ['night', 'day'].filter(s => o.prices[s].length);
  // Angebotene Teilnahmearten ohne Preis: als Warnung mit dem Weg dorthin
  const offers = o.offers || {}, missing = [offers.night === 'none' ? T('Für Übernachtungsgäste ist noch kein Preis eingetragen.') : '', offers.day === 'none' ? T(offers.night === 'off' ? 'Für Teilnehmende ist noch kein Preis eingetragen.' : 'Für Tagesgäste ist noch kein Preis eingetragen.') : ''].filter(Boolean);
  const lack = () => !missing.length && stays.length ? [] : [el('div', { class: 'warn', role: 'note' }, (missing.join(' ') || T('Diese Con hat noch keinen Preis.')) + ' ', el('a', { href: '#essen', text: T('Preise eintragen') }))];
  const fill = () => { for (const s of Object.keys(sum)) { delete sum[s]; delete rest[s]; delete left[s]; } body.replaceChildren(...(!d.on ? [] : !stays.length ? lack() : [...lack(),
    help(o.margin ? T('Trage je Nacht oder Tag ein, welcher Teil des Preises auf deine eigenen Leistungen entfällt.') : T('Trage je Nacht oder Tag ein, welcher Teil des Preises auf jede Leistung entfällt. Der Rest ist die Übernachtung oder die Teilnahme.')),
    mini(el, o.margin ? T('Dieser Teil wird normal versteuert. Teilnehmende zahlen dadurch weder mehr noch weniger.') : T('Teilnehmende zahlen dadurch weder mehr noch weniger. Ermäßigungen und Rabatte verteilen sich anteilig. Die Rechnung nennt jede Leistung einzeln, die Gewinnrechnung trennt nach Steuersätzen.'),
      !o.code || o.code === 'DE' ? T('Hinweis für Deutschland: Enthält ein Preis Speisen und Getränke zusammen, beanstandet es die Finanzverwaltung nicht, wenn 30 % davon als Getränke gelten (Abschnitt 10.1 Abs. 12 UStAE).') : null),
    ...stays.map(s => group(el, s === 'night' ? 'bett' : 'kalender', s === 'night' ? T('Übernachtungsgäste, je Nacht') : o.prices.night.length ? T('Tagesgäste, je Tag') : T('Teilnehmende, je Tag'), s === 'night' ? 'a' : 'b',
      rows(s), o.prices[s].some(x => x.fed) && o.prices[s].some(x => !x.fed) ? help(T('Verpflegung zählt nur bei Personen, die mit Verpflegung angemeldet sind.')) : null,
      o.margin && s === 'night' ? null : el('div', { class: 'sp-sum' }, el('h6', { text: o.margin ? T('Beispiele je Tag') : T('So steht es auf der Rechnung') }), sum[s] = el('div', { class: 'sv-exs', 'aria-live': 'polite' }))))]).filter(Boolean)); draw(); };
  const box = el('input', { type: 'checkbox', checked: d.on ? true : null, onchange: e => { d.on = e.target.checked; fill(); } });
  fill();
  return { node: el('div', { class: 'vw-sec' }, el('label', { class: 'checks' }, box, el('span', null, o.margin ? T('Eigene Leistungen getrennt versteuern') : T('Preise nach Leistungen aufteilen'))),
    help(o.margin ? T('Nur nötig, wenn ein nennenswerter Teil des Preises für eigene Leistungen ist, zum Beispiel selbst gekochtes Essen oder ein eigenes Programm.') : T('Für Pauschalpreise mit mehreren Steuersätzen, zum Beispiel Zimmer, Essen und Getränke.')), body), draw };
}

/* ---------- Margenbesteuerung für Reiseleistungen (Deutschland § 25 UStG, Österreich § 23 UStG) ---------- */
export const marginLand = code => ['', 'DE', 'AT'].includes(code || '');
/** Gespeicherte Einkaufskosten → Eingabefelder. day: Steuersatz der Tagesgäste (normal versteuert). */
export function marginDraft(cfg, code, types = []) {
  const m = cfg.margin, eur = v => v ? sum(v) : '';
  return { rate: num(m?.rate ?? (code === 'AT' ? 20 : 19)), stay: eur(m?.stay), meals: eur(m?.meals), types: Object.fromEntries(Object.entries(m?.types || {}).filter(([k]) => types.some(t => t.id === k)).map(([k, v]) => [k, sum(v)])), day: num(cfg.dayRate ?? cfg.taxRate),
    parts: splitDraft({ night: m?.own, day: cfg.split?.day }) };
}
/** Eingabefelder → Einstellungen zum Speichern. */
export function marginOut(d, cfg, hasDay) {
  const problems = [], money = (v, at) => { const n = cents(v); if (n === null) problems.push([at, T('Bitte einen Betrag wie 12,50 eintragen.')]); return n || 0; };
  const rate = rateIn(d.rate), day = rateIn(d.day), own = splitOut(d.parts); if (rate === null) problems.push(['m.rate', T('Bitte einen Steuersatz eintragen, z. B. 19.')]);
  const margin = { rate, stay: money(d.stay, 'm.stay'), meals: money(d.meals, 'm.meals'), types: Object.fromEntries(Object.entries(d.types).filter(([, v]) => String(v).trim()).map(([k, v]) => [k, money(v, 'm.t.' + k)])), own: own.out?.night };
  if (hasDay && day === null) problems.push(['m.day', T('Bitte einen Steuersatz eintragen, z. B. 7.')]);
  return { margin, own: own.out?.night, problems: [...problems, ...own.problems], body: { margin, taxRate: String(day ?? cfg.taxRate ?? rate), dayRate: hasDay ? String(d.day).trim() : cfg.dayRate, split: { ...(cfg.split?.night ? { night: cfg.split.night } : {}), ...(own.out?.day ? { day: own.out.day } : {}) } } };
}
/** o: { el, field, help, money, prices, types: [{id, name}], code } */
export function marginBox(d, o) {
  const { el, field, help } = o, night = o.prices.night, hasDay = o.prices.day.length > 0, fed = night.some(x => x.fed), ex = el('div', { class: 'sv-exs', 'aria-live': 'polite' }), both = el('div', { class: 'warn', hidden: true, text: T('Verpflegung steht hier als Einkauf und zugleich als eigene Leistung. Bitte nur eines davon eintragen.') });
  const text = (get, set, at, a = {}) => el('input', { type: 'text', inputmode: 'decimal', maxlength: 9, value: get, 'data-split': at, oninput: e => { set(e.target.value); draw(); }, ...a });
  const own = splitBox(d.parts, { ...o, margin: true, rates: () => ({ main: d.day, night: d.rate, day: d.day }), changed: () => draw() });
  function draw() {
    const { margin: m, problems } = marginOut(d, {}, hasDay), bad = problems.some(p => p[0].startsWith('m.') || p[0].startsWith('night.')); both.hidden = !(m.meals > 0 && m.own?.meals);
    ex.replaceChildren(...(bad || !(m.stay || Object.values(m.types).some(Boolean)) ? [help(T('Sobald die Einkaufskosten eingetragen sind, stehen hier Beispiele mit den Preisen dieser Con.'))] : night.map(x => {
      const parts = servicesOf(x.cents, m.own, x.fed, m.rate), price = parts.find(y => y.key === 'main')?.cents || 0, cost = (m.types[x.type] ?? m.stay) + (x.fed ? m.meals : 0), left = Math.max(0, price - cost), mine = x.cents - price;
      const line = (a, b, cls) => el('div', { class: 'sv-l' + (cls || '') }, el('span', { text: a }), el('span', { class: 'sv-r' }), el('span', { text: b }));
      return el('div', { class: 'sv-ex' }, el('div', { class: 'sv-h' }, el('b', { text: T(x.label) }), el('b', { text: o.money(x.cents) })),
        mine ? line(T('Eigene Leistungen (normal versteuert)'), o.money(mine)) : null, line(T('Einkauf'), o.money(cost)), line(T('Marge'), o.money(left)), line(tf('Darin {*} Umsatzsteuer', rateText(m.rate, window.CV?.lang === 'en')), o.money(taxInMargin(left, m.rate))),
        cost > price ? el('p', { class: 'warn', text: T('Der Einkauf kostet mehr als dieser Preis. Dann fällt keine Umsatzsteuer an. Der Verlust mindert die Marge anderer Personen nicht.') }) : null);
    })));
  }
  const node = el('div', { class: 'vw-sec' },
    el('div', { class: 'warn', text: T('Gilt, wenn du Unterkunft oder Essen einkaufst und im eigenen Namen weiterverkaufst (Deutschland § 25 UStG, Österreich § 23 UStG). Umsatzsteuer fällt dann nur auf deinen Aufschlag an, die Marge. Aus dem Einkauf gibt es keine Vorsteuer. Für Kleinunternehmer ist das nicht gedacht. Ob es für deine Con gilt, klärst du bitte vorher steuerlich.') + ' ' + T('Eine Ausnahme kann gelten, wenn der Eintritt zu einer Messe, einem Seminar oder einem Kongress im Vordergrund steht und Zimmer oder Essen nur dazugehören.') }),
    !night.length ? el('div', { class: 'warn', text: T('Hier übernachtet bisher niemand, oder es fehlen Preise. Ohne Übernachtung ist die Teilnahme keine Reiseleistung und wird normal versteuert.') }) : null,
    field(T('Steuersatz auf die Marge in %'), text(d.rate, v => { d.rate = v; }, 'm.rate'), T('Liegt die Unterkunft außerhalb der EU, ist die Marge meist steuerfrei. Dann 0 eintragen.')),
    group(el, 'beleg', T('Einkaufskosten je Person und Nacht'), 'a', help(T('Was du selbst bezahlst, mit Umsatzsteuer. Damit rechnen Rechnung und Gewinnrechnung. Kennst du die Kosten noch nicht genau, trage eine Schätzung ein. Teilnehmende sehen diese Beträge nicht.')),
      el('div', { class: 'sp-two' }, field(T('Übernachtung'), text(d.stay, v => { d.stay = v; }, 'm.stay', { placeholder: '0' })), fed ? field(T('Verpflegung'), text(d.meals, v => { d.meals = v; }, 'm.meals', { placeholder: '0' })) : null),
      o.types.length > 1 ? el('details', { open: Object.values(d.types).some(v => String(v).trim()) ? true : null }, el('summary', { text: T('Andere Kosten je Zimmerart') }), help(T('Leer übernimmt den Betrag von oben.')),
        el('div', { class: 'sp-two' }, ...o.types.map(t => field(t.name, text(d.types[t.id] || '', v => { d.types[t.id] = v; }, 'm.t.' + t.id))))) : null),
    hasDay ? field(night.length ? T('Steuersatz für Tagesgäste in %') : T('Steuersatz für Teilnehmende in %'), text(d.day, v => { d.day = v; own.draw(); }, 'm.day'), T('Ohne Übernachtung ist es keine Reiseleistung. Der ganze Preis wird normal versteuert.')) : null,
    own.node, both, night.length ? el('div', { class: 'sp-sum' }, el('h6', { text: T('Beispiele je Nacht') }), ex) : null);
  draw(); return { node };
}
