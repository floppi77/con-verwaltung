// Änderungshistorie (Verwaltung einer Con › Con › Änderungshistorie; Admins und Orga-Links, Modul „Protokoll“):
// Einstellungen, die geändert wurden – mit „Wiederherstellen“. Server: src/module/protokoll/historie.ts.
export function historieSection(k) {
  const { el, api, toast, help } = k;
  let st = null, err = '', busy = 0;
  const when = ms => new Date(ms).toLocaleString((window.CV?.locale || 'de-DE'), { weekday: 'short', day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  const ICON = { admin: '👤', orga: '🔗', system: '⚙️' };
  async function load() {
    try { st = await api('orga/historie'); err = ''; } catch (e) { err = e.message; }
    k.render();
  }
  async function restore(x) {
    if (!confirm('Auf den Stand vor dieser Änderung zurücksetzen?\n\n' + x.action + ' (' + when(x.ms) + ')\nBetrifft: ' + x.parts.join(', '))) return;
    busy = x.id; k.render();
    try {
      try { await api('orga/historie/wiederherstellen', { id: x.id }); }
      catch (e) {
        // seitdem schon wieder geändert: nachfragen
        if (!e.data?.conflict) throw e;
        if (!confirm(e.message)) { busy = 0; k.render(); return; }
        await api('orga/historie/wiederherstellen', { id: x.id, force: true });
      }
      // Einstellungen stecken in vielen Bereichen: Seite neu laden, damit überall der wiederhergestellte Stand gilt
      location.hash = 'historie'; location.reload();
    } catch (e) { busy = 0; if (e.message) toast(e.message, 6000); k.render(); }
  }
  function entry(x) {
    // jeder Teil ein eigenes Element, damit „Betrifft:“ usw. übersetzt werden (Name des Orga-Links bleibt, wie er ist)
    const meta = [el('span', { text: when(x.ms) }), el('span', { translate: 'no', text: x.actor }), el('span', { text: 'Betrifft: ' + x.parts.join(', ') }),
      x.restoredMs ? el('span', { text: 'Wiederhergestellt am ' + when(x.restoredMs) }) : null].filter(Boolean)
      .flatMap((m, i) => i ? [' · ', m] : [m]);
    return el('div', { class: 'log-e' },
      el('div', { class: 'log-h' },
        el('span', { class: 'log-ic', 'aria-hidden': 'true', text: ICON[x.actorKind] || '•' }),
        el('div', { class: 'log-main' },
          el('b', { translate: 'no', text: x.action }), // kommt schon übersetzt vom Server
          el('small', null, ...meta)),
        x.canRestore ? el('button', { class: 'btn btn-ghost btn-sm', type: 'button', disabled: busy ? true : null, onclick: () => restore(x) }, busy === x.id ? 'Setzt zurück …' : 'Wiederherstellen')
          : el('small', { class: 'help', text: 'nur Admins' })),
      x.detail ? el('div', { class: 'log-d', translate: 'no', text: x.detail }) : null);
  }
  function render() {
    if (!st && !err) { load(); return el('p', { class: 'help', text: 'Lädt …' }); }
    if (err && !st) return el('div', { class: 'card vw-sec' }, el('p', { class: 'err', text: err }), el('div', null, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { err = ''; load(); } }, 'Neu laden')));
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        help('Geänderte Einstellungen der Con: Zeitraum, Name und Aussehen, Module, Anmeldung, Essensplan, Räume und Tische, Schnellauswahl. „Wiederherstellen“ setzt genau das zurück, was bei diesem Eintrag geändert wurde – auch ein Wiederherstellen lässt sich so wieder zurücknehmen.'),
        help('Nicht rückgängig zu machen: verschickte Mails und Push-Nachrichten, gelöschte Daten, Zahlungen sowie Änderungen an Anmeldungen und Personen. Die stehen nur im Protokoll (für Admins).')),
      el('div', { class: 'card vw-sec log-list' },
        st.entries.length ? st.entries.map(entry) : help('Noch keine geänderten Einstellungen.')));
  }
  return { id: 'historie', group: 'con', ic: '↩️', title: 'Änderungshistorie', sub: 'Geänderte Einstellungen ansehen und wiederherstellen', render, refresh: () => { st = null; err = ''; busy = 0; } };
}
