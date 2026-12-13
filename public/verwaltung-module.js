// Con › Module: was diese Con nutzt. Je Modul ein Schalter mit kurzer Beschreibung, geordnet nach Bereichen.
// Server: src/modulkatalog.ts (Katalog, Abhängigkeiten), src/modulverwaltung.ts (lesen, speichern – nur Admins).
export function moduleSection(k) {
  const { el, api, toast, help } = k;
  let st = null, err = '', saving = false;

  async function load() {
    err = '';
    try { st = await api('orga/module'); } catch (e) { err = e.message; }
    k.render();
  }
  const titleOf = id => (st.catalog.find(m => m.id === id) || {}).title || id;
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
    saving = true; k.render();
    try {
      st = await api('orga/module', { modules: changes });
      toast(msg || 'Gespeichert.');
      await k.reload(); // Verwaltung neu: Bereiche ein- bzw. ausblenden
    } catch (e) { toast(e.message, 7000); }
    saving = false; k.render();
  }
  function toggle(m, on) {
    const changes = { [m.id]: on };
    if (!on) {
      const dep = dependents(m.id, st.choice);
      if (dep.length && !confirm('„' + m.title + '“ ausschalten?\n\nDamit gehen auch aus: ' + dep.map(titleOf).join(', ') + '.\n\nDaten bleiben erhalten – nach dem Einschalten ist alles wieder da.')) { k.render(); return; }
      dep.forEach(d => { changes[d] = false; });
      save(changes, '„' + m.title + '“ ausgeschaltet' + (dep.length ? ', dazu ' + dep.map(titleOf).join(', ') : '') + '.');
    } else {
      const req = requirements(m.id, st.choice);
      if (req.length && !confirm('„' + m.title + '“ einschalten?\n\nDafür wird auch eingeschaltet: ' + req.map(titleOf).join(', ') + '.')) { k.render(); return; }
      req.forEach(d => { changes[d] = true; });
      save(changes, '„' + m.title + '“ eingeschaltet' + (req.length ? ', dazu ' + req.map(titleOf).join(', ') : '') + '.');
    }
  }
  const only = ids => () => Object.fromEntries(st.catalog.map(m => [m.id, ids.includes(m.id)]));
  const PRESETS = [
    ['Alles', () => Object.fromEntries(st.catalog.map(m => [m.id, true]))],
    ['Nur Pinnwand', only(['pinnwand', 'raeume', 'chat', 'spiele', 'wunschspiele', 'flohmarkt', 'statistik', 'spielpartner', 'programm', 'meinplan', 'schnellauswahl', 'essen', 'protokoll'])],
    ['Schlank: nur Spieltische', only(['pinnwand', 'chat', 'protokoll'])],
    ['Nur Anmeldung', () => Object.fromEntries(st.catalog.map(m => [m.id, ['anmeldung', 'zimmer', 'zahlung', 'einladungen', 'rundmail', 'essen', 'protokoll'].includes(m.id)]))],
  ];

  function row(m) {
    const on = st.choice[m.id], active = st.active[m.id];
    const blockers = [...m.needs.filter(n => !st.active[n]), ...(m.needsAny && !m.needsAny.some(n => st.active[n]) ? [m.needsAny.map(titleOf).join(' oder ')] : [])];
    const needs = [...m.needs.map(titleOf), ...(m.needsAny ? [m.needsAny.map(titleOf).join(' oder ')] : [])];
    const i = el('input', { type: 'checkbox', role: 'switch', 'aria-label': m.title, checked: on ? true : null, disabled: !st.canEdit || saving ? true : null,
      onchange: e => toggle(m, e.target.checked) });
    return el('label', { class: 'switch mod-row' + (on && !active ? ' mod-blocked' : '') },
      el('span', null,
        el('b', null, el('span', { class: 'mod-ic', 'aria-hidden': 'true', text: m.ic }), m.title,
          on && !active ? el('span', { class: 'badge', text: 'aus, weil ' + blockers.map(b => titleOf(b)).join(', ') + ' aus ist' }) : null),
        el('small', { text: m.desc }),
        needs.length ? el('small', { class: 'mod-needs', text: 'Braucht: ' + needs.join(', ') }) : null),
      i);
  }

  function render() {
    if (!st) { if (err) return el('div', { class: 'card vw-sec' }, el('p', { class: 'err', text: err }), el('button', { class: 'btn btn-ghost', type: 'button', onclick: load }, 'Neu laden')); load(); return el('p', { class: 'help', text: 'Lädt …' }); }
    const areas = [...new Set(st.catalog.map(m => m.area))];
    return el('div', { class: 'vw-sec' },
      help('Wähle, was diese Con nutzt. Ausgeschaltete Module verschwinden aus Verwaltung, Pinnwand und Anmeldung, ihre Adressen antworten nicht mehr. Daten bleiben erhalten – nach dem Einschalten ist alles wieder da. Mindestens „Pinnwand“ oder „Anmeldung“ bleibt an.'),
      st.canEdit ? null : el('div', { class: 'banner', role: 'note', text: 'Module schaltet nur ein Admin um. Du siehst hier, was diese Con nutzt.' }),
      st.canEdit ? el('div', { class: 'card vw-sec' }, el('h3', { text: 'Schnell wählen' }),
        el('div', { class: 'actions' }, PRESETS.map(([t, f]) => el('button', { class: 'btn btn-soft btn-sm', type: 'button', disabled: saving ? true : null,
          onclick: () => { if (confirm('„' + t + '“ übernehmen? Alle Schalter werden entsprechend gesetzt. Daten bleiben erhalten.')) save(f(), '„' + t + '“ übernommen.'); } }, t))),
        help('„Nur Pinnwand“: ohne Anmeldung, Zimmer, Konten, Einladungen, Rundmail, Kochen. „Schlank“: Spieltische mit Tisch-Chat, sonst nichts – für kleine Spieletreffen. „Nur Anmeldung“: ohne Pinnwand und alles, was sie braucht.')) : null,
      areas.map(a => el('div', { class: 'card vw-sec' }, el('h3', { text: a }), st.catalog.filter(m => m.area === a).map(row))));
  }

  return { id: 'module', group: 'con', ic: '🧩', title: 'Module', sub: 'Was diese Con nutzt: Pinnwand, Anmeldung, Essen …', render, refresh: () => { st = null; } };
}
