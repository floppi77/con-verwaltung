// Änderungshistorie (Verwaltung einer Con › Con › Änderungshistorie; Admins und Orga-Links, Modul „Protokoll“):
// Einstellungen, die geändert wurden – mit „Wiederherstellen“. Server: src/module/protokoll/historie.ts.
// Filter nach Person und Zeitraum erst ab vielen Einträgen; „neu“ = seit dem letzten Besuch (je Con im Browser gemerkt);
// nach „Wiederherstellen“ ein Hinweis mit „Rückgängig“ (stellt den neuen Eintrag wieder her).
import { ico } from './symbole.js';
import { T, tf, pluralT } from './verwaltung-i18n.js';
const FILTER_FROM = 8;
export function historieSection(k) {
  const { el, api, toast, help } = k;
  let st = null, err = '', busy = 0, who = '', span = 'all', seenBefore = null;
  const slug = (location.pathname.match(/^\/c\/([^/]+)/) || [])[1] || '';
  const KEY_SEEN = 'cv.' + slug + '.histSeen', KEY_UNDO = 'cv.' + slug + '.histUndo';
  const get = (store, key) => { try { return store.getItem(key); } catch { return null; } };
  const set = (store, key, v) => { try { v == null ? store.removeItem(key) : store.setItem(key, v); } catch { /* privat */ } };
  const when = ms => new Date(ms).toLocaleString((window.CV?.locale || 'de-DE'), { weekday: 'short', day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  const ICON = { admin: '👤', orga: '🔗', system: '⚙️' };
  async function load() {
    try {
      st = await api('orga/historie'); err = '';
      // „neu“: alles nach dem höchsten Eintrag des letzten Besuchs (beim allerersten Besuch nichts markieren)
      const top = st.entries.reduce((m, x) => Math.max(m, x.id), 0);
      if (seenBefore === null) { const s = get(localStorage, KEY_SEEN); seenBefore = s == null ? top : Number(s) || 0; }
      set(localStorage, KEY_SEEN, String(top));
    } catch (e) { err = e.message; }
    k.render();
  }
  /** Nach dem Neuladen: „Wiederhergestellt … – Rückgängig“ (einmal, bis man es schließt oder nutzt). */
  function undoBanner() {
    let u = null; try { u = JSON.parse(get(sessionStorage, KEY_UNDO) || 'null'); } catch { /* kaputt */ }
    if (!u || !u.id) return null;
    const close = () => { set(sessionStorage, KEY_UNDO, null); k.render(); };
    return el('div', { class: 'banner-ok hist-undo', role: 'status' },
      el('span', null, T('Wiederhergestellt: '), el('b', { translate: 'no', text: u.action })),
      el('div', { class: 'actions' },
        el('button', { class: 'btn btn-soft btn-sm', type: 'button', disabled: busy ? true : null, onclick: async () => {
          busy = -1; k.render();
          try { await api('orga/historie/wiederherstellen', { id: u.id, force: true }); set(sessionStorage, KEY_UNDO, null); location.hash = 'historie'; location.reload(); }
          catch (e) { busy = 0; toast(e.message, 6000); k.render(); }
        } }, T('Rückgängig')),
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: close }, T('Schließen'))));
  }
  async function restore(x) {
    if (!confirm(tf('Auf den Stand vor dieser Änderung zurücksetzen?\n\n{*} ({*})\nBetrifft: {*}', x.action, when(x.ms), x.parts.join(', ')))) return;
    busy = x.id; k.render();
    try {
      let r;
      try { r = await api('orga/historie/wiederherstellen', { id: x.id }); }
      catch (e) {
        // seitdem schon wieder geändert: nachfragen
        if (!e.data?.conflict) throw e;
        if (!confirm(e.message)) { busy = 0; k.render(); return; }
        r = await api('orga/historie/wiederherstellen', { id: x.id, force: true });
      }
      if (r && r.undoId) set(sessionStorage, KEY_UNDO, JSON.stringify({ id: r.undoId, action: x.action }));
      // Einstellungen stecken in vielen Bereichen: Seite neu laden, damit überall der wiederhergestellte Stand gilt
      location.hash = 'historie'; location.reload();
    } catch (e) { busy = 0; if (e.message) toast(e.message, 6000); k.render(); }
  }
  function entry(x) {
    // jeder Teil ein eigenes Element, damit „Betrifft:“ usw. übersetzt werden (Name des Orga-Links bleibt, wie er ist)
    const meta = [el('span', { text: when(x.ms) }), el('span', { translate: 'no', text: x.actor }), el('span', { text: tf('Betrifft: {*}', x.parts.join(', ')) }),
      x.restoredMs ? el('span', { text: tf('Wiederhergestellt am {*}', when(x.restoredMs)) }) : null].filter(Boolean)
      .flatMap((m, i) => i ? [' · ', m] : [m]);
    const isNew = seenBefore !== null && x.id > seenBefore;
    return el('div', { class: 'log-e' + (isNew ? ' log-new' : '') },
      el('div', { class: 'log-h' },
        el('span', { class: 'log-ic' }, ico(ICON[x.actorKind] || '•')),
        el('div', { class: 'log-main' },
          isNew ? el('span', { class: 'badge', text: T('neu') }) : null,
          el('b', { translate: 'no', text: x.action }), // kommt schon übersetzt vom Server
          el('small', null, ...meta)),
        x.canRestore ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', disabled: busy ? true : null, onclick: () => restore(x) }, busy === x.id ? T('Setzt zurück …') : T('Wiederherstellen'))
          : el('small', { class: 'help', text: T('nur Admins') })),
      x.detail ? el('div', { class: 'log-d', translate: 'no', text: x.detail }) : null);
  }
  const SPANS = [['all', T('Alle Zeiten')], ['day', T('Letzte 24 Stunden')], ['week', T('Letzte 7 Tage')], ['month', T('Letzte 30 Tage')]];
  const SPAN_MS = { day: 864e5, week: 7 * 864e5, month: 30 * 864e5 };
  const list = () => st.entries.filter(x => (!who || x.actor === who) && (span === 'all' || x.ms >= Date.now() - SPAN_MS[span]));
  function filterBar() {
    if (st.entries.length < FILTER_FROM) return null;
    const people = [...new Set(st.entries.map(x => x.actor))].sort((a, b) => a.localeCompare(b));
    const p = el('select', { 'aria-label': T('Wer'), onchange: e => { who = e.target.value; k.render(); } },
      el('option', { value: '', text: T('Alle Personen') }), ...people.map(n => { const o = el('option', { value: n, translate: 'no', text: n }); o.selected = n === who; return o; }));
    const z = el('select', { 'aria-label': T('Zeitraum'), onchange: e => { span = e.target.value; k.render(); } },
      ...SPANS.map(([v, t]) => { const o = el('option', { value: v, text: t }); o.selected = v === span; return o; }));
    const n = list().length;
    return el('div', { class: 'hist-filter' }, p, z, el('small', { class: 'help', text: n === st.entries.length ? pluralT(n, 'Eintrag', 'Einträge') : tf('{*} von {*}', n, pluralT(st.entries.length, 'Eintrag', 'Einträgen')) }));
  }
  function render() {
    if (!st && !err) { load(); return el('p', { class: 'help', text: T('Lädt …') }); }
    if (err && !st) return el('div', { class: 'card vw-sec' }, el('p', { class: 'err', text: err }), el('div', null, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { err = ''; load(); } }, T('Neu laden'))));
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        help(T('Geänderte Einstellungen der Con: Zeitraum, Name und Aussehen, Module, Anmeldung, Essensplan, Räume und Tische, Schnellauswahl. „Wiederherstellen“ setzt genau das zurück, was bei diesem Eintrag geändert wurde – auch ein Wiederherstellen lässt sich so wieder zurücknehmen.')),
        help(T('Nicht rückgängig zu machen: verschickte Mails und Push-Nachrichten, gelöschte Daten, Zahlungen sowie Änderungen an Anmeldungen und Personen. Die stehen nur im Protokoll (für Admins).'))),
      undoBanner(),
      filterBar(),
      el('div', { class: 'card vw-sec log-list' },
        st.entries.length ? (list().length ? list().map(entry) : help(T('Keine Einträge für diese Auswahl.'))) : help(T('Noch keine geänderten Einstellungen.'))));
  }
  return { id: 'historie', group: 'con', ic: '↩️', title: T('Änderungshistorie'), sub: T('Geänderte Einstellungen ansehen und wiederherstellen'), render, refresh: () => { st = null; err = ''; busy = 0; } };
}
