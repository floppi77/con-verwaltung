// Prüf Spiele & Flohmarkt (Verwaltung einer Con › Pinnwand): mitgebrachte Spiele, Wunschspiele und Angebote ansehen, ändern und entfernen –
// direkt hier, ohne die Pinnwand zu laden. Gleiche Schnittstellen wie auf der Pinnwand; dort trägt jede Person ihre eigenen Sachen ein und schreibt Nachrichten.
import { T, tf, pluralT } from './verwaltung-i18n.js';
import { mehr } from './verwaltung-mehr.js';
export function spieleSection(k) {
  const { el, api, toast, help, mods, SLUG } = k;
  const moreOpen = new Set();
  let games = null, market = null, err = '', loading = false, tab = '', q = '', edit = null;
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const who = p => (p.nickname ? p.name + ' (' + p.nickname + ')' : p.name);
  const raw = (tag, text, cls) => el(tag, { translate: 'no', class: cls || null, text });
  const btn = (label, cls, onclick, more) => el('button', { type: 'button', class: 'btn btn-sm ' + cls, onclick, ...more }, label);
  const tabs = () => [mods().spiele && ['brought', T('Mitgebracht'), games ? new Set(games.games.map(g => g.title.toLowerCase())).size : 0],
    mods().spiele && mods().wunschspiele && ['wish', T('Wunschspiele'), games ? games.wishes.length : 0], mods().flohmarkt && ['market', T('Flohmarkt'), market ? market.items.length : 0]].filter(Boolean);
  async function load() {
    if (loading) return; loading = true;
    try { [games, market] = await Promise.all([mods().spiele ? api('games') : null, mods().flohmarkt ? api('market') : null]); err = ''; }
    catch (e) { err = e.message; } finally { loading = false; }
    k.render();
  }
  /** Ändern und danach den frischen Stand zeigen. */
  async function act(b, path, body, msg) {
    b.disabled = true;
    try { await api(path, body); edit = null; toast(msg); await load(); } catch (e) { b.disabled = false; toast(e.message, 6000); }
  }
  const hit = (...parts) => !q.trim() || norm(parts.join(' ')).includes(norm(q.trim()));
  const none = (any, empty) => help(any ? T('Nichts passt zur Suche.') : empty);
  const wants = n => (n ? pluralT(n, 'Person will das spielen', 'Personen wollen das spielen') : '');
  const facts = parts => el('small', null, ...parts.filter(Boolean).flatMap((p, i) => (i ? [' · ', p] : [p])));

  function brought() {
    const groups = new Map();
    games.games.filter(g => hit(g.title, g.name, g.nickname, g.note)).forEach(g => { const key = g.title.toLowerCase(); (groups.get(key) || groups.set(key, []).get(key)).push(g); });
    if (!groups.size) return [none(games.games.length, T('Noch hat niemand ein Spiel eingetragen.'))];
    const of = g => facts([g.lendable ? T('verleihbar') : T('spielt mit'), g.note ? raw('span', g.note) : '']);
    return [...groups.values()].map(list => {
      const t = list[0].title, w = wants(games.interest[list[0].key] || 0), n = tf('{*}× mitgebracht', list.length), many = list.length > 1;
      const m = mehr(el, moreOpen, 'sp-' + list[0].key, tf('Mehr zu {*}', t), ...list.map(g => el('div', { class: 'sp-one' }, el('span', null, raw('b', who(g)), of(g)), el('div', { class: 'actions' },
        btn(g.lendable ? T('Nicht verleihen') : T('Verleihbar'), 'btn-ghost', e => act(e.currentTarget, 'games/' + g.id + '/update', { title: g.title, lendable: !g.lendable, note: g.note }, T('Gespeichert.'))),
        btn(T('Entfernen'), 'btn-ghost danger-link', e => { if (confirm(tf('„{*}“ entfernen?', g.title) + '\n\n' + tf('Der Eintrag von {*} verschwindet aus der Liste.', g.name))) act(e.currentTarget, 'games/' + g.id + '/delete', {}, T('Entfernt.')); })))));
      return el('li', { class: 'sp sp4' }, el('div', { class: 'sp-t' }, raw('b', t), el('small', null, el('span', { class: 'sp-nm' + (many ? ' many' : '') }, n, w ? ' · ' : ''), w)),
        el('span', { class: 'sp-n' + (many ? ' many' : ''), text: n }),
        el('div', { class: 'sp-who' }, ...list.slice(0, 3).map(g => el('span', null, raw('span', who(g)), ' ', of(g))), list.length > 3 ? el('small', { text: tf('und {*} weitere', list.length - 3) }) : null), m.b, m.box);
    });
  }
  function wish() {
    const list = games.wishes.filter(w => hit(w.title, w.name, w.nickname)).sort((a, b) => (games.interest[b.key] || 0) - (games.interest[a.key] || 0) || a.title.localeCompare(b.title, 'de'));
    if (!list.length) return [none(games.wishes.length, T('Noch hat sich niemand ein Spiel gewünscht.'))];
    return list.map(w => el('li', { class: 'sp' }, el('div', { class: 'sp-t' }, raw('b', w.title), el('small', { text: tf('gewünscht von {*}', who(w)) })), el('div', { class: 'sp-who' }, el('span', { text: wants(games.interest[w.key] || 0) })),
      btn(T('Entfernen'), 'btn-ghost danger-link', e => { if (confirm(tf('Wunsch „{*}“ entfernen?', w.title) + '\n\n' + T('Der Wunsch und die Stimmen dazu verschwinden.'))) act(e.currentTarget, 'games/wish/delete', { title: w.title }, T('Entfernt.')); })));
  }
  const STATUS = { available: T('Verfügbar'), reserved: T('Reserviert'), sold: T('Verkauft') };
  function offers() {
    const list = market.items.filter(i => hit(i.title, i.seller.name, i.seller.nickname, i.note));
    if (!list.length) return [none(market.items.length, T('Noch bietet niemand etwas an.'))];
    return list.map(i => {
      const path = 'market/' + i.id, st = (status, label) => (i.status === status ? null : btn(label, 'btn-ghost', e => act(e.currentTarget, path + '/update', { status }, T('Gespeichert.'))));
      const on = edit && edit.id === i.id, m = mehr(el, moreOpen, 'fm-' + i.id, tf('Mehr zu {*}', i.title), el('div', { class: 'actions' },
        btn(on ? T('Abbrechen') : T('Bearbeiten'), 'btn-ghost', () => { edit = on ? null : { id: i.id, title: i.title, price: i.price, condition: i.condition, note: i.note }; k.render(); }),
        st('available', T('Wieder verfügbar')), i.status === 'available' ? st('reserved', T('Reserviert')) : null, st('sold', T('Verkauft')),
        btn(T('Entfernen'), 'btn-ghost danger-link', e => { if (confirm(tf('„{*}“ entfernen?', i.title) + '\n\n' + T('Das Angebot und alle Nachrichten dazu verschwinden.'))) act(e.currentTarget, path + '/delete', {}, T('Entfernt.')); })),
        on ? form(path) : null);
      return el('li', { class: 'sp' }, el('div', { class: 'sp-t' }, el('span', { class: 'sp-h' }, raw('b', i.title), i.status && i.status !== 'available' ? el('span', { class: 'badge draft', text: STATUS[i.status] }) : null), el('small', { text: tf('von {*}', who(i.seller)) })),
        el('div', { class: 'sp-who' }, i.price ? raw('b', i.price) : null, facts([i.condition ? T(i.condition) : '', i.note ? raw('span', i.note) : ''])), m.b, m.box);
    });
  }
  function form(path) {
    const f = (key, label, max) => k.field(label, el('input', { type: 'text', maxlength: max, value: edit[key], 'aria-label': label, oninput: e => { edit[key] = e.target.value; } }));
    const cond = el('select', { 'aria-label': T('Zustand'), onchange: e => { edit.condition = e.target.value; } }, el('option', { value: '', text: T('Keine Angabe') }),
      ...market.conditions.map(c => el('option', { value: c, selected: c === edit.condition ? true : null, text: T(c) }))); // i18n-ok: Werte der Datenbank
    return el('div', { class: 'type-f' },
      el('div', { class: 'cols' }, f('title', T('Spiel'), 100), f('price', T('Preis'), 20)),
      el('div', { class: 'cols' }, k.field(T('Zustand'), cond), f('note', T('Notiz'), 300)),
      el('div', { class: 'actions' }, btn(T('Speichern'), 'btn-primary', e => { const { id, ...x } = edit; if (!x.title.trim()) { toast(T('Bitte den Namen des Spiels eingeben.'), 6000); return; } act(e.currentTarget, path + '/update', x, T('Gespeichert.')); }),
        btn(T('Abbrechen'), 'btn-ghost', () => { edit = null; k.render(); })));
  }
  function render() {
    const again = () => { err = ''; games = market = null; k.render(); };
    // „Neu laden“ sagt Bescheid, auch wenn sich nichts geändert hat
    const reload = async () => { err = ''; await load(); toast(err || T('Liste neu geladen.'), err ? 6000 : undefined); };
    if (!games && !market) {
      if (err) return el('div', { class: 'card vw-sec' }, el('p', { class: 'err', text: err }), el('div', null, btn(T('Nochmal versuchen'), 'btn-ghost', again)));
      load(); return el('p', { class: 'help', text: T('Lädt …') });
    }
    const all = tabs(); if (!all.some(([id]) => id === tab)) tab = all[0][0];
    const list = el('ul', { class: 'zl card sp-list' }), fill = () => list.replaceChildren(...(tab === 'market' ? offers() : tab === 'wish' ? wish() : brought()));
    fill();
    return el('div', { class: 'vw-sec' },
      all.length > 1 ? el('div', { class: 'seg', role: 'radiogroup', 'aria-label': T('Liste') }, all.map(([id, t, n]) => el('label', null,
        el('input', { type: 'radio', name: 'sp-tab', value: id, checked: id === tab ? true : null, onchange: () => { tab = id; edit = null; k.render(); } }), el('span', { text: t + ' (' + n + ')' })))) : null,
      el('div', { class: 'reg-tools' }, el('input', { type: 'search', id: 'sp-q', value: q, placeholder: T('Spiel oder Person suchen'), 'aria-label': T('Spiel oder Person suchen'), oninput: e => { q = e.target.value; fill(); } }),
        Object.assign(btn(T('Neu laden'), 'btn-ghost', reload), { id: 'sp-reload' })),
      list,
      el('p', { class: 'help' }, T('Hier kannst du Einträge ändern oder entfernen, wenn etwas nicht passt. Eigene Spiele eintragen, verkaufen und Nachrichten schreiben geht auf der Pinnwand.'), ' ', el('a', { href: '/c/' + SLUG + '#spiele', target: '_blank', rel: 'noopener' }, T('Auf der Pinnwand öffnen'))));
  }
  // Beim nächsten Öffnen des Bereichs frisch laden (auf der Pinnwand kann sich inzwischen etwas geändert haben)
  addEventListener('hashchange', () => { if (location.hash !== '#spiele') { games = market = null; err = ''; edit = null; } });
  return { id: 'spiele', group: 'pin', ic: '📦', get title() { return mods().spiele && mods().flohmarkt ? T('Spiele & Flohmarkt') : mods().spiele ? T('Mitgebrachte Spiele') : T('Flohmarkt'); },
    sub: T('Mitgebrachte Spiele, Wünsche und Angebote ansehen, ändern, entfernen'), render };
}
