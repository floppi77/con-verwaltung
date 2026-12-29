// Con › Module: was diese Con nutzt. Je Modul eine Kachel mit Schalter und einem kurzen Satz, Einzelheiten unter „Mehr“. Am PC zwei Spalten, am Handy eine.
// Server: src/modulkatalog.ts (Katalog, Abhängigkeiten), src/modulverwaltung.ts (lesen, speichern – nur Admins).
import { ico } from './symbole.js';
import { T, tf } from './verwaltung-i18n.js';
import { askNotice } from './finanz-hinweis.js';
export function moduleSection(k) {
  const { el, api, toast, help } = k;
  let st = null, err = '', saving = false; const open = new Set(); // aufgeklappte „Mehr“
  const wide = () => matchMedia('(min-width:900px)').matches; // i18n-ok: CSS

  async function load() {
    err = '';
    try { st = await api('orga/module'); } catch (e) { err = e.message; }
    k.render();
  }
  const titleOf = id => T((st.catalog.find(m => m.id === id) || {}).title || id);
  const byId = id => st.catalog.find(m => m.id === id);
  /** Ausschalten: alle eingeschalteten Module, die (auch über Umwege) dieses brauchen – deren Schalter gehen mit aus. */
  function dependents(id, choice) {
    const off = new Set([id]);
    let more = true;
    while (more) {
      more = false;
      for (const m of st.catalog) {
        if (off.has(m.id) || !choice[m.id]) continue;
        const needsGone = m.needs.some(n => off.has(n)) || (m.needsAny && m.needsAny.every(n => off.has(n) || !choice[n]));
        if (needsGone) { off.add(m.id); more = true; }
      }
    }
    off.delete(id); return [...off];
  }
  /** Einschalten: was dieses Modul braucht und aus ist – wird mit eingeschaltet (bei „Pinnwand oder Anmeldung“ die erste). */
  function requirements(id, choice) {
    const on = new Set(), walk = x => {
      const m = byId(x);
      for (const n of m.needs) if (!choice[n] && !on.has(n)) { on.add(n); walk(n); }
      if (m.needsAny && !m.needsAny.some(n => choice[n] || on.has(n))) { on.add(m.needsAny[0]); walk(m.needsAny[0]); }
    };
    walk(id); return [...on];
  }
  async function save(changes, msg) {
    // Rechnungen einschalten: Vorher bestätigt ein Admin einmal den Hinweis zu den Finanzfunktionen
    if (changes.rechnung && !st.choice.rechnung && st.notice && !st.notice.seen) {
      const seen = await askNotice(el, { v: st.notice.v, rootApi: k.rootApi });
      if (!seen) { k.render(); return; }
      st.notice = seen;
    }
    saving = true; k.render();
    try {
      st = await api('orga/module', { modules: changes });
      toast(msg || T('Gespeichert.'));
      await k.reload(); // Verwaltung neu: Bereiche ein- bzw. ausblenden
    } catch (e) { toast(e.message, 7000); }
    saving = false; k.render();
  }
  function toggle(m, on) {
    const changes = { [m.id]: on };
    if (!on) {
      const dep = dependents(m.id, st.choice);
      if (dep.length && !confirm(tf('„{*}“ ausschalten?\n\nDamit gehen auch aus: {*}.\n\nWas dort eingetragen ist, bleibt gespeichert. Die Module bleiben aber aus, bis du sie einzeln wieder einschaltest.', T(m.title), dep.map(titleOf).join(', ')))) { k.render(); return; }
      dep.forEach(d => { changes[d] = false; });
      save(changes, tf('„{*}“ ausgeschaltet{*}.', T(m.title), dep.length ? tf(', dazu {*}', dep.map(titleOf).join(', ')) : ''));
    } else {
      const req = requirements(m.id, st.choice);
      if (req.length && !confirm(tf('„{*}“ einschalten?\n\nDafür wird auch eingeschaltet: {*}.', T(m.title), req.map(titleOf).join(', ')))) { k.render(); return; }
      req.forEach(d => { changes[d] = true; });
      save(changes, tf('„{*}“ eingeschaltet{*}.', T(m.title), req.length ? tf(', dazu {*}', req.map(titleOf).join(', ')) : ''));
    }
  }
  const only = ids => () => Object.fromEntries(st.catalog.map(m => [m.id, ids.includes(m.id)]));
  const PRESETS = [
    [T('Alles'), () => Object.fromEntries(st.catalog.map(m => [m.id, true]))],
    [T('Nur Pinnwand'), only(['pinnwand', 'raeume', 'chat', 'spiele', 'wunschspiele', 'flohmarkt', 'statistik', 'spielpartner', 'programm', 'meinplan', 'schnellauswahl', 'essen', 'protokoll'])],
    [T('Schlank: nur Spieltische'), only(['pinnwand', 'chat', 'protokoll'])],
    [T('Nur Anmeldung'), () => Object.fromEntries(st.catalog.map(m => [m.id, ['anmeldung', 'zimmer', 'zahlung', 'einladungen', 'rundmail', 'essen', 'protokoll'].includes(m.id)]))],
  ];

  /** Kernmodul: Alle anderen Module desselben Bereichs brauchen es, direkt oder über ein anderes. */
  const allOn = () => Object.fromEntries(st.catalog.map(m => [m.id, true]));
  function isCore(m) {
    const others = st.catalog.filter(x => x.area === m.area && x.id !== m.id), dep = dependents(m.id, allOn());
    return others.length > 0 && others.every(x => dep.includes(x.id));
  }

  function row(m) {
    const core = isCore(m);
    const on = st.choice[m.id], active = st.active[m.id];
    const blockers = [...m.needs.filter(n => !st.active[n]), ...(m.needsAny && !m.needsAny.some(n => st.active[n]) ? [m.needsAny.map(titleOf).join(' ' + T('oder') + ' ')] : [])];
    const i = el('input', { type: 'checkbox', role: 'switch', 'aria-label': T(m.title), checked: on ? true : null, disabled: !st.canEdit || saving ? true : null,
      onchange: e => toggle(m, e.target.checked) });
    const label = el('label', { class: 'switch' },
      el('span', null,
        el('b', null, el('span', { class: 'mod-ic' }, ico(m.ic)), T(m.title), core ? el('span', { class: 'badge core', text: T('Kernmodul') }) : null,
          on && !active ? el('span', { class: 'badge', text: tf('aus, weil {*} aus ist', blockers.map(b => titleOf(b)).join(', ')) }) : null),
        el('small', { text: T(m.short) }), core ? el('small', { text: tf('Alle anderen Module unter „{*}“ brauchen dieses.', T(m.area)) }) : null,
        !on && blockers.length ? el('small', { class: 'mod-needs', text: tf('Braucht: {*}', blockers.map(b => titleOf(b)).join(', ')) }) : null),
      i);
    // „Mehr“ steht außerhalb des Schalters: Ein Klick darauf soll nichts umschalten
    return el('div', { class: 'mod-row' + (core ? ' mod-core' : '') + (on ? '' : ' mod-off') + (on && !active ? ' mod-blocked' : '') }, label,
      el('details', { class: 'mini', open: open.has(m.id) ? true : null, ontoggle: e => { open[e.target.open ? 'add' : 'delete'](m.id); } }, el('summary', { 'aria-label': tf('Mehr zu {*}', T(m.title)), text: T('Mehr') }), el('p', { text: T(m.desc) })));
  }

  function render() {
    if (!st) { if (err) return el('div', { class: 'card vw-sec' }, el('p', { class: 'err', text: err }), el('button', { class: 'btn btn-ghost', type: 'button', onclick: load }, T('Neu laden'))); load(); return el('p', { class: 'help', text: T('Lädt …') }); }
    const areas = [...new Set(st.catalog.map(m => m.area))];
    return el('div', { class: 'vw-sec' },
      help(T('Schalte aus, was diese Con nicht braucht. Was eingetragen ist, bleibt gespeichert. Hängen andere Module daran, gehen sie mit aus und müssen einzeln wieder eingeschaltet werden. „Pinnwand“ oder „Anmeldung“ bleibt immer an.')),
      st.canEdit ? null : el('div', { class: 'banner', role: 'note', text: T('Module schaltet nur ein Admin um. Du siehst hier, was diese Con nutzt.') }),
      st.canEdit ? el('div', { class: 'card vw-sec' }, el('h3', { text: T('Schnell wählen') }),
        el('div', { class: 'actions' }, PRESETS.map(([t, f]) => el('button', { class: 'btn btn-soft btn-sm', type: 'button', disabled: saving ? true : null,
          onclick: () => { if (confirm(tf('„{*}“ übernehmen? Alle Schalter werden neu gesetzt. Was eingetragen ist, bleibt gespeichert.', t))) save(f(), tf('„{*}“ übernommen.', t)); } }, t))),
        el('details', { class: 'mini' }, el('summary', { text: T('Was ist der Unterschied?') }),
          el('ul', null, [T('„Nur Pinnwand“ lässt Anmeldung, Zimmer, Konten, Einladungen, Rundmail und Kochen weg.'), T('„Schlank“ behält nur Spieltische und Tisch-Chat, gut für kleine Spieletreffen.'), T('„Nur Anmeldung“ lässt die Pinnwand weg und alles, was sie braucht.')].map(text => el('li', { text }))))) : null,
      areas.map(a => { const ms = st.catalog.filter(m => m.area === a);
        return k.foldCard('mod-' + a, el('h3', { text: T(a) }), tf('{*} von {*} an', ms.filter(m => st.active[m.id]).length, ms.length), { keep: true, open: wide() }, el('div', { class: 'mod-grid' }, [...ms].sort((x, y) => isCore(y) - isCore(x)).map(row))); }));
  }

  return { id: 'module', group: 'con', ic: '🧩', title: T('Module'), sub: T('Was diese Con nutzt: Pinnwand, Anmeldung, Essen …'), render, refresh: () => { st = null; } };
}
