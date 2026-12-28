// Vorlagen (Verwaltung einer Con › Con › Vorlagen; nur Admins): diese Con als Vorlage sichern, gesicherte Vorlagen
// ansehen und löschen, zwei Cons oder Vorlagen vergleichen. Server: src/vorlagen.ts und src/vorlagen-vergleich.ts.
import { T, tf, pluralT } from './verwaltung-i18n.js';
import { saveAsTemplate } from './vorlagen-sichern.js';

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

  function value(v, long, source) {
    const body = long && (v.length > 60 || v.includes('\n'))
      ? el('details', { class: 'mini' }, el('summary', { text: T('Text ansehen') }), el('div', { class: 'vg-text', text: v }))
      : el('span', { text: v });
    return el('td', null, el('span', { class: 'vg-src', text: source }), body);
  }
  function compareView(r) {
    const name = x => x.name + ' (' + range(x) + ')';
    if (!r.groups.length) return el('p', { class: 'banner-ok', text: tf('Keine Unterschiede zwischen „{*}“ und „{*}“.', r.a.name, r.b.name) });
    const total = r.groups.reduce((n, g) => n + g.rows.length, 0); // viele Unterschiede: Gruppen zugeklappt mit Anzahl, sonst wird die Liste am Handy endlos
    return el('div', { class: 'vw-sec' },
      el('p', { class: 'help', text: tf('{*}, {*}. Termine zählen ab dem ersten Tag der Con.', pluralT(total, 'Unterschied', 'Unterschiede'), pluralT(r.same, 'gleiche Angabe', 'gleiche Angaben')) }),
      r.groups.map(g => el('details', { class: 'vg-group more', open: total <= 12 || null }, el('summary', { translate: 'no' }, g.title + ' (' + g.rows.length + ')'),
        el('table', { class: 'vg-tbl', translate: 'no' }, // der Server liefert schon übersetzt; Namen und eigene Texte bleiben, wie sie sind
          el('thead', null, el('tr', null, el('th', { text: T('Einstellung') }), el('th', { text: name(r.a) }), el('th', { text: name(r.b) }))),
          el('tbody', null, g.rows.map(x => el('tr', null, el('th', { scope: 'row', text: x.what }), value(x.a, x.long, r.a.name), value(x.b, x.long, r.b.name))))))));
  }

  function compareCard() {
    if (sources().length < 2) return el('div', { class: 'card vw-sec' }, el('h3', { text: T('Unterschiede ansehen') }),
      help(T('Zum Vergleichen brauchst du eine zweite Con oder eine gesicherte Vorlage.')));
    choose();
    const out = el('div', { class: 'vw-sec', 'aria-live': 'polite' });
    const paint = () => { out.replaceChildren(...[busy ? el('p', { class: 'help', role: 'status', text: T('Vergleicht …') }) : failed ? el('p', { class: 'err', text: failed }) : result ? compareView(result) : null].filter(Boolean)); };
    const select = (label, current, set) => {
      const option = (v, text) => { const o = el('option', { value: v, text }); o.selected = v === current; return o; };
      const s = el('select', { 'aria-label': label, onchange: e => { set(e.target.value); result = null; failed = ''; busy = false; run++; go.disabled = false; paint(); } },
        st.cons.length ? el('optgroup', { label: T('Cons') }, st.cons.map(c => option(c.slug, c.name + ' (' + range(c) + ')'))) : null,
        st.templates.length ? el('optgroup', { label: T('Gesicherte Vorlagen') }, st.templates.map(t => option('tpl:' + t.id, t.name + ' (' + range(t) + ')'))) : null);
      return el('label', { class: 'vg-pick' }, el('span', { text: label }), s);
    };
    const go = el('button', { class: 'btn btn-soft btn-sm', type: 'button', disabled: busy, onclick: async () => {
      const n = ++run; busy = true; failed = ''; result = null; go.disabled = true; paint();
      try { const r = await rootApi('/api/admin/vorlagen/vergleich', { a, b }); if (n !== run) return; result = r; }
      catch (e) { if (n !== run) return; failed = e.message; }
      busy = false; k.render();
    } }, T('Unterschiede ansehen'));
    paint();
    return el('div', { class: 'card vw-sec' }, el('h3', { text: T('Unterschiede ansehen') }),
      el('div', { class: 'vg-picks' }, select(T('Erste Auswahl'), a, v => { a = v; }), select(T('Zweite Auswahl'), b, v => { b = v; })),
      el('div', { class: 'actions' }, go), out);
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
