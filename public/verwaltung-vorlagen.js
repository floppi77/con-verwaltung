// Vorlagen (Verwaltung einer Con › Con › Vorlagen; nur Admins): diese Con als Vorlage sichern, gesicherte Vorlagen
// ansehen und löschen, zwei Cons oder Vorlagen vergleichen. Server: src/vorlagen.ts und src/vorlagen-vergleich.ts.
import { T, tf, pluralT } from './verwaltung-i18n.js';
import { saveAsTemplate } from './vorlagen-sichern.js';
import { ico } from './symbole.js';

const ICON = { 'Allgemeines': 'kalender', 'Module': 'baustein', 'Anmeldung': 'formular', 'Preise & Zahlung': 'geld', 'Übernachtung & Zimmer': 'bett', 'Essen': 'essen', 'Räume & Tische': 'tuer', 'Programm': 'megafon', 'Texte': 'text' }; // i18n-ok: Kennungen vom Server

export function vorlagenSection(k) {
  const { el, api, rootApi, toast, help, SLUG, conName } = k;
  let st = null, err = '', saving = false, a = '', b = '', result = null, busy = false, failed = '', run = 0;
  const locale = () => window.CV?.locale || 'de-DE';
  const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString(locale(), { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const range = x => x.firstDay === x.lastDay ? day(x.firstDay) : day(x.firstDay) + ' – ' + day(x.lastDay);
  const length = x => pluralT(Math.round((Date.parse(x.lastDay) - Date.parse(x.firstDay)) / 864e5) + 1, 'Tag', 'Tage');
  const list = () => rootApi('/api/admin/vorlagen');

  async function load() {
    try {
      const [v, c] = await Promise.all([list(), rootApi('/api/cons')]);
      st = { templates: v.templates || [], cons: c.cons || [] }; err = '';
    } catch (e) { err = e.message; }
    k.render();
  }
  /** Gesicherte Vorlagen und Cons, gruppiert wie beim Anlegen einer neuen Con. */
  const sources = () => [...st.templates.map(t => 'tpl:' + t.id), ...st.cons.map(c => c.slug)];
  function choose() {
    const all = sources();
    if (!all.includes(a)) { a = st.templates.length ? 'tpl:' + st.templates[0].id : all.find(x => x !== SLUG) || ''; result = null; }
    if (!all.includes(b) || b === a) { b = a !== SLUG && all.includes(SLUG) ? SLUG : all.find(x => x !== a) || ''; result = null; }
  }

  async function save(btn) {
    saving = true; btn.disabled = true;
    try {
      const r = await saveAsTemplate({ conName: conName(), load: list, save: name => api('orga/vorlage', { name }), toast });
      if (r) { result = null; await load(); }
    } catch (e) { toast(e.message, 6000); }
    saving = false; btn.disabled = false;
  }
  async function remove(t) {
    if (!confirm(tf('Vorlage „{*}“ löschen? Die Cons selbst bleiben, wie sie sind.', t.name))) return;
    try { await rootApi('/api/admin/vorlagen/loeschen', { id: t.id }); toast(T('Vorlage gelöscht.')); result = null; await load(); }
    catch (e) { toast(e.message, 6000); }
  }

  function row(t) {
    return el('li', { class: 'vg-item' },
      el('span', { translate: 'no' }, el('b', { text: t.name }), el('br'),
        el('small', { text: tf('Aus „{*}“, gesichert am {*}, {*}', t.from, new Date(t.savedMs).toLocaleDateString(locale(), { day: 'numeric', month: 'numeric', year: 'numeric' }), length(t)) })),
      el('button', { class: 'btn btn-ghost btn-sm danger-link', type: 'button', 'aria-label': tf('Vorlage „{*}“ löschen', t.name), onclick: () => remove(t) }, T('Löschen')));
  }

  const letter = side => el('span', { class: 'vg-ab vg-' + side, 'aria-hidden': 'true', text: side.toUpperCase() });
  function value(v, long, side, source) {
    const cut = long && (v.length > 110 || v.includes('\n')), empty = v === T('leer');
    return el('td', { class: 'vg-v vg-' + side + (empty ? ' vg-empty' : '') }, el('span', { class: 'sr-only', text: source + ': ' }), letter(side),
      cut ? el('span', null, v.replace(/\s+/g, ' ').slice(0, 100).replace(/\s+\S*$/, '') + ' …', el('details', { class: 'mini' }, el('summary', { text: T('Ganzen Text ansehen') }), el('div', { class: 'vg-text', text: v })))
        : el('span', { text: v }));
  }
  /** „Nur hier“: Räume, Tarife, Schalter, die es bloß auf einer Seite gibt, als Stichworte statt als lange Liste „dabei / nicht dabei“. */
  function onlyHere(g, r) {
    return ['a', 'b'].flatMap(side => [['only', T('Nur in „{*}“')], ['switch', T('Nur in „{*}“ eingeschaltet')]].map(([kind, text]) => {
      const rows = g.rows.filter(x => x.kind === kind && x.side === side); if (!rows.length) return null;
      return el('div', { class: 'vg-only vg-' + side }, el('p', null, letter(side), el('b', { text: text.replace('{*}', r[side].name) })), el('ul', null, rows.map(x => el('li', { text: x.what }))));
    })).filter(Boolean);
  }
  function compareView(r) {
    if (!r.groups.length) return el('p', { class: 'banner-ok', text: tf('Keine Unterschiede zwischen „{*}“ und „{*}“.', r.a.name, r.b.name) });
    const total = r.groups.reduce((n, g) => n + g.rows.length, 0), open = total <= 12 || innerWidth > 800; // am Handy sonst endlos
    return el('div', { class: 'vg-res' },
      el('div', { class: 'vg-sum' }, el('b', { text: pluralT(total, 'Unterschied', 'Unterschiede') }), el('span', { text: pluralT(r.same, 'gleiche Angabe', 'gleiche Angaben') }),
        el('span', { class: 'vg-bar', 'aria-hidden': 'true', style: `--p:${(100 * total / (total + r.same)).toFixed(1)}%` })),
      help(T('Termine zählen ab dem ersten Tag der Con.')),
      r.groups.map(g => { const values = g.rows.filter(x => !x.kind);
        return el('details', { class: 'vg-group', open: open || null }, el('summary', { translate: 'no' }, el('span', { class: 'vg-ic' }, ico(ICON[g.key] || 'liste')), el('b', { text: g.title }), el('span', { class: 'vg-n', text: String(g.rows.length) })),
          el('div', { class: 'vg-body', translate: 'no' }, // der Server liefert schon übersetzt; Namen und eigene Texte bleiben, wie sie sind
            values.length ? el('table', { class: 'vg-tbl' }, el('thead', null, el('tr', null, el('th', null, el('span', { class: 'sr-only', text: T('Einstellung') })), ['a', 'b'].map(s => el('th', { class: 'vg-' + s }, letter(s), ' ', r[s].name)))),
              el('tbody', null, values.map(x => el('tr', null, el('th', { scope: 'row', text: x.what }), value(x.a, x.long, 'a', r.a.name), value(x.b, x.long, 'b', r.b.name))))) : null,
            onlyHere(g, r))); }));
  }

  let paint = () => {};
  async function compare() {
    const n = ++run; busy = true; failed = ''; result = null; paint();
    try { const r = await rootApi('/api/admin/vorlagen/vergleich', { a, b }); if (n !== run) return; result = r; }
    catch (e) { if (n !== run) return; failed = e.message; }
    busy = false; paint();
  }
  function compareCard() {
    if (sources().length < 2) return el('div', { class: 'card vw-sec' }, el('h3', { text: T('Unterschiede ansehen') }),
      help(T('Zum Vergleichen brauchst du eine zweite Con oder eine gesicherte Vorlage.')));
    choose();
    const out = el('div', { class: 'vg-out', 'aria-live': 'polite' });
    paint = () => { out.replaceChildren(...[busy ? el('p', { class: 'help', role: 'status', text: T('Vergleicht …') }) : failed ? el('p', { class: 'err', text: failed }) : result ? compareView(result) : null].filter(Boolean)); };
    const pick = (side, label, current, set) => {
      const option = (v, text) => { const o = el('option', { value: v, text }); o.selected = v === current; return o; };
      return el('label', { class: 'vg-pick vg-' + side }, el('span', null, letter(side), T(label)), el('select', { 'aria-label': T(label), onchange: e => { set(e.target.value); compare(); } },
        st.cons.length ? el('optgroup', { label: T('Cons') }, st.cons.map(c => option(c.slug, c.name + ' (' + range(c) + ')'))) : null,
        st.templates.length ? el('optgroup', { label: T('Gesicherte Vorlagen') }, st.templates.map(t => option('tpl:' + t.id, t.name + ' (' + range(t) + ')'))) : null));
    };
    const swap = el('button', { class: 'btn btn-ghost vg-swap', type: 'button', 'aria-label': T('Auswahl tauschen'), title: T('Auswahl tauschen'), onclick: () => { [a, b] = [b, a]; result = null; k.render(); } }, el('span', { 'aria-hidden': 'true', text: '⇄' }));
    if (!result && !busy && !failed) compare(); else paint();
    return el('div', { class: 'card vw-sec' }, el('h3', { text: T('Unterschiede ansehen') }),
      el('div', { class: 'vg-picks' }, pick('a', 'Erste Auswahl', a, v => { a = v; }), swap, pick('b', 'Zweite Auswahl', b, v => { b = v; })), out);
  }

  function render() {
    if (!st && !err) { load(); return el('p', { class: 'help', role: 'status', text: T('Lädt …') }); }
    if (err) return el('div', { class: 'card vw-sec' }, el('p', { class: 'err', text: err }), el('div', null, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { err = ''; st = null; k.render(); } }, T('Neu laden'))));
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        help(T('Eine Vorlage hält die Einstellungen einer Con fest, ohne Personen, Anmeldungen und Nachrichten. „Neue Con“ bietet sie an, auch wenn die Con längst gelöscht ist.')),
        el('div', { class: 'actions' }, el('button', { class: 'btn btn-primary', type: 'button', disabled: saving, onclick: e => save(e.currentTarget) }, T('Diese Con als Vorlage sichern')))),
      el('div', { class: 'card vw-sec' }, el('h3', { text: T('Gesicherte Vorlagen') }),
        st.templates.length ? el('ul', { class: 'vg-list' }, st.templates.map(row)) : help(T('Noch keine Vorlage. Sichere diese Con, dann kannst du sie für eine neue Con wählen.'))),
      compareCard());
  }
  return { id: 'vorlagen', group: 'con', ic: '🗂️', title: T('Vorlagen'), sub: T('Einstellungen für spätere Cons aufheben und vergleichen'), render, refresh: () => { st = null; err = ''; result = null; failed = ''; busy = false; run++; } };
}
