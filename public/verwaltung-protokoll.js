// Modul „Protokoll“ (Verwaltung einer Con › Admin › Protokoll und Einstellungen der Con-Verwaltung, nur Admins): wer hat wann was geändert – Admins, Orga-Links, System.
// Server: src/protokoll.ts. Neueste zuerst, Filter nach Con, Bereich und Person, Suche, „Ältere laden“, Aufbewahrung.
import { ico } from './symbole.js';
import { T, tf } from './verwaltung-i18n.js';
export function protokollSection(k) {
  const { el, rootApi, toast, help, SLUG } = k;
  let st = null, err = '', loading = false, filter = { scope: SLUG ? 'con' : 'all', area: '', actor: '', q: '' }, qTimer = 0;
  const KEEP = { 90: T('3 Monate'), 180: T('6 Monate'), 365: T('12 Monate'), 730: T('24 Monate') };
  const when = ms => new Date(ms).toLocaleString((window.CV?.locale || 'de-DE'), { weekday: 'short', day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  const ICON = { admin: '👤', orga: '🔗', system: '⚙️' };

  function query(before) {
    const p = new URLSearchParams();
    if (filter.scope === 'con') p.set('slug', SLUG); else if (filter.scope !== 'all') p.set('con', filter.scope);
    if (filter.area) p.set('area', filter.area);
    if (filter.actor) p.set('actor', filter.actor);
    if (filter.q.trim()) p.set('q', filter.q.trim());
    if (before) p.set('before', before);
    return '/api/admin/protokoll?' + p;
  }
  async function load(more) {
    if (loading) return;
    loading = true; err = ''; const asked = query(0);
    try {
      const d = await rootApi(query(more && st ? st.next : 0));
      st = more && st ? { ...d, entries: [...st.entries, ...d.entries] } : d;
    } catch (e) { err = e.message; }
    loading = false; k.render();
    if (query(0) !== asked) load(); // inzwischen weitergetippt oder anders gefiltert
  }
  const select = (label, value, options, onchange) => {
    const s = el('select', { 'aria-label': label, onchange: e => onchange(e.target.value) }, options.map(([v, t]) => el('option', { value: v, selected: v === value ? true : null, text: t })));
    return s;
  };

  function entry(x) {
    return el('div', { class: 'log-e' },
      el('div', { class: 'log-h' },
        el('span', { class: 'log-ic' }, ico(ICON[x.actorKind] || '•')),
        el('div', { class: 'log-main' },
          el('b', { text: x.action }),
          el('small', { text: [when(x.ms), x.actor, x.area, filter.scope === 'con' ? '' : x.conName || (x.conId ? '' : T('Instanz'))].filter(Boolean).join(' · ') }))),
      x.detail ? el('div', { class: 'log-d', text: x.detail }) : null);
  }

  function render() {
    if (!st && !err) { load(); return el('p', { class: 'help', text: T('Lädt …') }); }
    if (err && !st) return el('div', { class: 'card vw-sec' }, el('p', { class: 'err', text: err }), el('div', null, el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { err = ''; load(); } }, T('Neu laden'))));
    const set = (key, v) => { filter[key] = v; st = { ...st, entries: [] }; load(); };
    const name = x => (st.names && st.names[x]) || x;
    const q = el('input', { type: 'search', id: 'log-q', placeholder: T('Suchen (z. B. Anmeldung, Name, Einstellung)'), value: filter.q, 'aria-label': T('Protokoll durchsuchen'),
      oninput: e => { filter.q = e.target.value; clearTimeout(qTimer); qTimer = setTimeout(() => load(), 350); } });
    const scopes = [...(SLUG ? [['con', T('Diese Con')]] : []), ['all', T('Alles (alle Cons und Instanz)')], ['_instanz', T('Nur Instanz (Admins, Mail, Cons anlegen)')],
      ...st.cons.filter(c => c.id).map(c => [c.id, tf('Con: {*}', c.name)])];
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'card vw-sec' },
        help(T('Hier steht, wer wann was geändert hat: Admins, Orga-Links und das System (z. B. zeitgesteuerte Mails). Passwörter, Codes und Zugangsdaten stehen nie drin. Nur Admins sehen das Protokoll.')),
        el('div', { class: 'log-f' },
          select(T('Welche Con'), filter.scope, scopes, v => set('scope', v)),
          select(T('Bereich'), filter.area, [['', T('Alle Bereiche')], ...st.areas.map(a => [a, name(a)])], v => set('area', v)),
          select(T('Wer'), filter.actor, [['', T('Alle Personen')], ...st.actors.map(a => [a, name(a)])], v => set('actor', v))),
        q),
      el('div', { class: 'card vw-sec log-list' },
        st.entries.length ? st.entries.map(entry) : help(loading ? T('Lädt …') : T('Keine Einträge') + (filter.q || filter.area || filter.actor ? T(' für diese Auswahl.') : '.')),
        st.more ? el('div', null, el('button', { class: 'btn btn-ghost', type: 'button', disabled: loading ? true : null, onclick: () => load(true) }, T('Ältere laden'))) : null),
      el('div', { class: 'card vw-sec' },
        el('div', { class: 'f' }, el('label', { for: 'log-keep' }, T('Aufbewahren')),
          (s => { s.id = 'log-keep'; return s; })(select(T('Aufbewahren'), String(st.keepDays), st.keepOptions.map(n => [String(n), KEEP[n] || tf('{*} Tage', n)]), async v => {
            try { const r = await rootApi('/api/admin/protokoll/einstellungen', { days: Number(v) }); st.keepDays = r.keepDays; toast(tf('Gespeichert: Einträge bleiben {*}.', (KEEP[r.keepDays]))); load(); }
            catch (e) { toast(e.message, 6000); }
          })),
          help(T('Ältere Einträge löscht die Con-Verwaltung automatisch. Einträge einer gelöschten Con bleiben bis dahin stehen.')))));
  }

  // refresh: beim Öffnen des Bereichs neu laden (kein Selbstaktualisieren)
  return { id: 'protokoll', group: 'admin', ic: '📜', title: T('Protokoll'), sub: T('Wer hat wann was geändert – Admins, Orga-Links, System'), render, refresh: () => { st = null; err = ''; } };
}
