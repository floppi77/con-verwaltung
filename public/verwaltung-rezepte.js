// Rezeptsammlung (für alle Cons der Instanz): mitgelieferte Vorlagen und eigene Rezepte mit Allergenen und Zubereitung,
// Kochanleitung und Allergen-Übersicht. Kochen & Einkaufen übernimmt daraus Rezepte in eine Mahlzeit (picker).
import { mitIco } from './symbole.js';
import { needField } from './pruefregeln.js';
import { PAPER, T, tf, pluralT, tH, htmlLang, printBar } from './verwaltung-i18n.js';
export const DIET = { fleisch: { ic: '🥩', t: 'mit Fleisch' }, vegetarisch: { ic: '🥕', t: 'vegetarisch' }, vegan: { ic: '🌱', t: 'vegan' } }; // i18n-ok: Anzeige über T(DIET[…].t); in der Druckseite deutsch
/** „Ergibt ca. 8 Stück“ im Hinweis gilt für die Grundmenge des Rezepts – auf n Personen umrechnen (auch „8–10“). Andere Zahlen bleiben. */
export function scaleNote(note, base, n) {
  if (!note || !base || !n || n === base) return note || '';
  const f = x => String(Math.max(1, Math.round(Number(String(x).replace(',', '.')) * n / base)));
  return note.replace(/(ergibt\s+(?:ca\.\s*|etwa\s+|rund\s+|circa\s+)?|makes\s+(?:approx\.\s*|about\s+)?)(\d+(?:[.,]\d+)?)(?:(\s*[–-]\s*)(\d+(?:[.,]\d+)?))?/giu,
    (_, pre, a, dash, b) => pre + f(a) + (b ? dash + f(b) : ''));
}
export const ALLERGEN_NOTE = T('Allergene sind aus den Zutaten abgeleitet – bei Fertigprodukten (Brühe, Gewürzmischungen, Würstchen, Brot …) immer die Packung prüfen.');

export function recipeLibrary(h) {
  const { el, api, toast, help, field, btn, busy, input, failed, rerender, qtyTxt, conName } = h;
  let lib = null, req = null, err = '';
  let tab = 'rezepte', q = '', diet = '', without = '', openId = null, persons = 4, edit = null; // edit: { r: Rezept | null, copy }
  let pq = '', pdiet = ''; // Auswahl in Kochen & Einkaufen
  function load() {
    if (req) return;
    err = '';
    req = api('orga/rezeptsammlung').then(r => { lib = r; }).catch(e => { err = e.message; }).finally(() => { req = null; rerender(); });
  }
  const reload = () => { lib = null; load(); };
  const norm = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('de-DE');
  let compiled = null;
  /** Allergene aus dem Zutatennamen (dieselbe Tabelle wie auf dem Server). */
  function guess(name) {
    compiled ||= lib.rules.map(r => ({ re: new RegExp(r.re, 'iu'), not: r.not ? new RegExp(r.not, 'iu') : null, a: r.a || [], m: r.m || [] }));
    const n = String(name).toLocaleLowerCase('de-DE'), a = new Set(), m = new Set();
    for (const r of compiled) if (r.re.test(n) && !(r.not && r.not.test(n))) { r.a.forEach(x => a.add(x)); r.m.forEach(x => m.add(x)); }
    const keys = lib.allergens.map(x => x.key);
    return { allergens: keys.filter(k => a.has(k)), maybe: keys.filter(k => m.has(k) && !a.has(k)) };
  }
  const chips = (a = [], m = [], none = T('keine Allergene erkannt')) => el('div', { class: 'al-chips' },
    a.length || m.length ? [...a.map(x => el('span', { class: 'al-chip', text: T(x) })), ...m.map(x => el('span', { class: 'al-chip maybe', title: T('kann enthalten sein – Packung prüfen'), text: T(x) + '?' }))]
      : el('span', { class: 'al-none', text: none }));
  const dietBadge = d => el('span', { class: 'rl-diet rl-' + d, text: DIET[d].ic + ' ' + T(DIET[d].t) });
  const scaled = (r, n) => r.items.map(it => ({ ...it, amount: it.amount === null ? null : it.amount * n / r.base }));
  /** Zeile unter dem Rezeptnamen: Kategorie (Eingabe, bleibt wie sie ist) · Zeit und weitere Angaben (Text der App, übersetzbar). */
  const meta = (category, ...rest) => { const s = el('span'); if (category) s.append(el('span', { translate: 'no', text: category })); rest.filter(Boolean).forEach(x => { if (s.childNodes.length) s.append(' · '); s.append(x); }); return s; };
  const itemText = it => (qtyTxt(it.amount, it.unit) ? qtyTxt(it.amount, it.unit) + ' ' : '') + it.name;
  const matches = (r, text, d, wo) => (!d || r.diet === d) && (!wo || (!r.allergens.includes(wo) && !r.maybe.includes(wo)))
    && norm(text).split(/\s+/).every(t => !t || norm(r.title + ' ' + r.category + ' ' + r.items.map(i => i.name).join(' ')).includes(t));
  /** Filter: Ernährung als Knöpfe. */
  const dietFilter = (get, set) => el('div', { class: 'rl-filter', role: 'group', 'aria-label': T('Ernährung') },
    [['', T('Alle')], ...Object.entries(DIET).map(([k, v]) => [k, v.ic + ' ' + T(v.t)])].map(([k, t]) =>
      el('button', { type: 'button', class: 'rl-pill', 'aria-pressed': String(get() === k), onclick: () => { set(k); rerender(); } }, t)));
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  /** Ein Rezept drucken (für n Personen): Zutaten zum Abhaken, Zubereitung, Allergene. */
  function printRecipe(r, n) {
    const w = window.open('', '_blank'); if (!w) { toast(T('Bitte Pop-ups für diese Seite erlauben.'), 6000); return; }
    const al = [r.allergens.map(T).join(', '), r.maybe.length ? tf('kann enthalten: {*}', r.maybe.map(T).join(', ')) : ''].filter(Boolean).join(' · ') || T('keine Allergene erkannt');
    w.document.write('<!doctype html><html lang="' + htmlLang() + '"><head><meta charset="utf-8"><title>' + esc(r.title) + '</title><style>body{font:11pt system-ui,sans-serif;margin:14mm}h1{font-size:18pt;margin:0 0 4px}h2{font-size:12pt;margin:14px 0 4px}table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #ccc;padding:4px 6px;vertical-align:top}td.box{width:18px}td:nth-child(2){width:110px;white-space:nowrap}.m{color:#555}.al{border:2px solid #e0a040;border-radius:8px;padding:6px 10px;margin:10px 0}ol{padding-left:20px}li{margin:4px 0}.noprint{margin-bottom:10px}@media print{.noprint{display:none}body{margin:0}}@page{size:' + PAPER.size + ';margin:12mm}</style></head><body>' +
      printBar() + '<h1>' + esc(r.title) + '</h1>' +
      '<p class="m">' + esc([T(DIET[r.diet].t), r.category, r.minutes ? tf('ca. {*} Min.', r.minutes) : '', tf('für {*} (Rezept für {*})', pluralT(n, 'Person', 'Personen'), r.base)].filter(Boolean).join(' · ')) + (conName() ? ' · ' + esc(conName()) : '') + '</p>' +
      tH('<div class="al"><b>Allergene:</b> {*}<br><small>{*}</small></div>', al, ALLERGEN_NOTE) +
      '<h2>' + esc(T('Zutaten')) + '</h2><table><tbody>' + scaled(r, n).map(it => '<tr><td class="box">☐</td><td>' + esc(qtyTxt(it.amount, it.unit)) + '</td><td>' + esc(it.name) + (it.pantry ? ' ' + tH('<span class="m">(Vorrat)</span>') : '') + '</td></tr>').join('') + '</tbody></table>' +
      (r.steps.length ? '<h2>' + esc(T('Zubereitung')) + '</h2><ol>' + r.steps.map(s => '<li>' + esc(s) + '</li>').join('') + '</ol>' : '') +
      (r.note ? tH('<p><b>Hinweis:</b> {*}</p>', scaleNote(r.note, r.base, n)) : '') + '</body></html>');
    w.document.close(); w.focus(); setTimeout(() => { try { w.print(); } catch { /* Knopf */ } }, 300);
  }

  /* ---------- Bereich „Rezeptsammlung“ ---------- */
  function section() {
    if (!lib) { if (err) return failed(err, load); load(); return el('p', { class: 'help', text: T('Lädt …') }); }
    if (edit) return editor(edit);
    const tabs = el('div', { class: 'rl-tabs', role: 'tablist' }, [['rezepte', T('📖 Rezepte')], ['anleitung', T('🧑‍🍳 Kochanleitung')], ['allergene', T('⚠️ Allergene')]].map(([k, t]) =>
      el('button', { type: 'button', role: 'tab', class: 'rl-tab', 'aria-selected': String(tab === k), onclick: () => { tab = k; openId = null; rerender(); } }, mitIco(t))));
    const body = tab === 'anleitung' ? guideView() : tab === 'allergene' ? allergenView() : openId ? detail() : list();
    return el('div', { class: 'vw-sec' }, help(T('Rezepte für alle Cons dieser Seite: 20 Vorlagen (mit Fleisch, vegetarisch, vegan) und eure eigenen. Unter Kochen & Einkaufen übernimmst du ein Rezept in eine Mahlzeit – die Einkaufsliste rechnet es auf die Mitessenden hoch.')), tabs, body);
  }
  function list() {
    const search = input({ type: 'search', ph: T('Suchen: Name, Zutat, Kategorie …'), label: T('Rezepte suchen'), value: q });
    search.addEventListener('input', () => { q = search.value; draw(); });
    const wo = el('select', { 'aria-label': T('Ohne Allergen'), onchange: () => { without = wo.value; draw(); } },
      el('option', { value: '', text: T('Alle Allergene') }), lib.allergens.map(a => el('option', { value: a.key, selected: without === a.key ? true : null, text: tf('ohne {*}', T(a.label || a.key)) })));
    const grid = el('div', { class: 'rl-grid' }), count = el('small', { class: 'help', 'aria-live': 'polite' }), woNote = el('p', { class: 'help', text: ALLERGEN_NOTE }); // gefiltert wird nur nach erkannten Allergenen
    function draw() {
      const rs = lib.recipes.filter(r => matches(r, q, diet, without));
      count.textContent = rs.length + (rs.length === 1 ? T(' Rezept') : T(' Rezepte')); woNote.hidden = !without;
      grid.replaceChildren(...(rs.length ? rs.map(r => el('button', { type: 'button', class: 'rl-card', onclick: () => { openId = r.id; persons = r.base; rerender(); window.scrollTo({ top: 0 }); } },
        el('b', { class: 'rl-title', translate: 'no', text: r.title }),
        el('span', { class: 'rl-meta' }, dietBadge(r.diet), meta(r.category, r.minutes ? tf('{*} Min.', r.minutes) : '')),
        chips(r.allergens, r.maybe, T('keine Allergene erkannt')),
        r.builtin && !r.modified ? null : el('small', { class: 'rl-src', text: r.builtin ? T('Vorlage, angepasst') : T('eigenes Rezept') })))
        : [help(T('Nichts gefunden – Suche oder Filter ändern.'))]));
    }
    draw();
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'rl-tools' }, search, el('div', { class: 'rl-tools-row' }, dietFilter(() => diet, v => { diet = v; }), wo), woNote),
      el('div', { class: 'actions' }, btn(T('+ Neues Rezept'), 'btn-primary', () => { edit = { r: null }; rerender(); }), count),
      grid,
      lib.hidden.length ? el('details', { class: 'card rl-hidden' }, el('summary', { text: tf('Ausgeblendete Vorlagen ({*})', lib.hidden.length) }),
        el('div', { class: 'persons' }, lib.hidden.map(x => el('div', { class: 'occ-row' }, el('span', { text: x.title }),
          lib.canEdit === false ? null : btn(T('Wieder einblenden'), 'btn-ghost btn-sm', e => busy(e.currentTarget, async () => { await api('orga/rezeptsammlung/zuruecksetzen', { id: x.id }); reload(); toast(T('Wieder da.')); })))))) : null);
  }
  function detail() {
    const r = lib.recipes.find(x => x.id === openId);
    if (!r) { openId = null; return list(); }
    const n = el('input', { type: 'number', min: 1, max: 500, value: persons, inputmode: 'numeric', 'aria-label': T('Für wie viele Personen'), class: 'rl-n' });
    const ing = el('ul', { class: 'rl-ing' }), noteEl = r.note ? el('p', { class: 'rl-note' }) : null;
    const draw = () => { if (noteEl) noteEl.replaceChildren(el('b', { text: T('Hinweis: ') }), scaleNote(r.note, r.base, persons)); ing.replaceChildren(...scaled(r, persons).map(it => el('li', null, el('b', { text: qtyTxt(it.amount, it.unit) || '' }), el('span', { translate: 'no', text: it.name }),
      it.pantry ? el('small', { class: 'rl-pantry', text: T('Vorrat') }) : null, it.allergens.length || it.maybe.length ? chips(it.allergens, it.maybe) : null))); };
    const setN = v => { persons = Math.max(1, Math.min(500, Math.round(Number(v) || 1))); n.value = persons; draw(); };
    n.addEventListener('input', () => { if (n.value) setN(n.value); });
    draw();
    const del = r.builtin ? btn(T('Vorlage ausblenden'), 'btn-ghost danger-link', e => { if (!confirm(tf('Vorlage „{*}“ ausblenden? Du kannst sie unten in der Liste wieder einblenden.', r.title))) return; busy(e.currentTarget, async () => { await api('orga/rezeptsammlung/loeschen', { id: r.id }); openId = null; reload(); toast(T('Ausgeblendet.')); }); })
      : btn(T('Löschen'), 'btn-ghost danger-link', e => { if (!confirm(tf('Rezept „{*}“ löschen? Das lässt sich nicht rückgängig machen. Schon übernommene Rezepte in Mahlzeiten bleiben.', r.title))) return; busy(e.currentTarget, async () => { await api('orga/rezeptsammlung/loeschen', { id: r.id }); openId = null; reload(); toast(T('Gelöscht.')); }); });
    return el('div', { class: 'card vw-sec rl-detail' },
      el('div', null, btn(T('‹ Alle Rezepte'), 'btn-ghost btn-sm', () => { openId = null; rerender(); })),
      el('div', { class: 'rl-head' }, el('h3', { translate: 'no', text: r.title }),
        el('span', { class: 'rl-meta' }, dietBadge(r.diet), meta(r.category, r.minutes ? tf('ca. {*} Min.', r.minutes) : '', r.builtin ? (r.modified ? T('Vorlage, angepasst') : T('Vorlage')) : T('eigenes Rezept')))),
      el('div', { class: 'allergy-box rl-al' }, el('b', { text: T('Allergene: ') }), chips(r.allergens, r.maybe), el('small', { text: ALLERGEN_NOTE })),
      el('div', { class: 'rl-cols' },
        el('div', { class: 'rl-col' }, el('div', { class: 'rl-nrow' }, el('b', { text: T('Zutaten für') }),
          btn('−', 'btn-ghost btn-sm rl-step', () => setN(persons - 1), { 'aria-label': T('Eine Person weniger') }), n,
          btn('+', 'btn-ghost btn-sm rl-step', () => setN(persons + 1), { 'aria-label': T('Eine Person mehr') }), el('span', { text: T('Personen') })),
          el('small', { class: 'help', text: tf('Rezept für {*}, hochgerechnet und handlich gerundet.', pluralT(r.base, 'Person', 'Personen')) }), ing),
        el('div', { class: 'rl-col' }, el('b', { text: T('Zubereitung') }),
          r.steps.length ? el('ol', { class: 'rl-steps' }, r.steps.map(s => el('li', { translate: 'no', text: s }))) : help(T('Keine Schritte eingetragen.')),
          noteEl)),
      el('div', { class: 'actions' },
        lib.canEdit === false ? null : btn(T('Bearbeiten'), 'btn-soft', () => { edit = { r }; rerender(); }),
        btn(T('Als Kopie anlegen'), 'btn-ghost', () => { edit = { r, copy: true }; rerender(); }),
        btn(mitIco(T('🖨️ Drucken')), 'btn-ghost', () => printRecipe(r, persons)),
        lib.canEdit !== false && r.builtin && r.modified ? btn(T('Original wiederherstellen'), 'btn-ghost', e => { if (!confirm(tf('Deine Änderungen an „{*}“ verwerfen und die Vorlage wiederherstellen?', r.title))) return; busy(e.currentTarget, async () => { await api('orga/rezeptsammlung/zuruecksetzen', { id: r.id }); reload(); toast(T('Vorlage wiederhergestellt.')); }); }) : null,
        lib.canEdit === false ? null : del),
      lib.canEdit === false ? help(T('Die Sammlung gilt für alle Cons: Ändern und Löschen kann nur ein Admin. Mit „Als Kopie anlegen“ machst du dein eigenes Rezept daraus.')) : null);
  }

  /* ---------- Rezept bearbeiten oder neu anlegen ---------- */
  function editor(v) {
    const r = v.r, src = r || { title: '', category: '', diet: 'vegetarisch', minutes: 30, base: 4, items: [], steps: [], note: '' }; /* i18n-ok: Druckseite/Datenwert */
    const title = input({ max: 80, value: v.copy ? tf('{*} (Kopie)', src.title) : src.title, ph: T('z. B. Nudelauflauf'), label: T('Name') });
    const cats = [...new Set(lib.recipes.map(x => x.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de'));
    const category = el('input', { type: 'text', maxlength: 40, value: src.category, placeholder: T('z. B. Pasta, Suppe, Curry'), list: 'rl-cats', 'aria-label': T('Kategorie') });
    let dietV = src.diet;
    const dietSeg = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': T('Ernährung') }, Object.entries(DIET).map(([k, d]) =>
      el('label', null, el('input', { type: 'radio', name: 'rl-diet', value: k, checked: dietV === k, onchange: () => { dietV = k; } }), d.ic + ' ' + T(d.t))));
    const minutes = el('input', { type: 'number', min: 0, max: 1440, value: src.minutes || '', inputmode: 'numeric', 'aria-label': T('Zeit in Minuten') });
    const base = el('select', { 'aria-label': T('Rezept für') }, [1, 2, 3, 4].map(k => el('option', { value: k, selected: src.base === k ? true : null, text: k + (k === 1 ? T(' Person') : T(' Personen')) })));
    const rows = el('div', { class: 'recipe-rows' });
    const add = btn(T('+ Zutat'), 'btn-ghost btn-sm', () => addRow().focus());
    const itemField = (kind, label, control) => el('label', { class: 'recipe-' + kind }, el('span', { class: 'recipe-field-label', text: label }), control);
    const STATE = ['', 'a', 'm'], STATE_T = { '': T('nein'), a: T('enthält'), m: T('kann enthalten') };
    function addRow(it = { amount: null, unit: 'g', name: '', allergens: [], maybe: [], pantry: false }) {
      const st = Object.fromEntries(lib.allergens.map(x => [x.key, it.allergens.includes(x.key) ? 'a' : it.maybe.includes(x.key) ? 'm' : '']));
      let prev = it.name;
      const a = el('input', { type: 'text', inputmode: 'decimal', value: it.amount === null ? '' : String(it.amount).replace('.', ',') });
      const u = el('select', null, lib.units.map(x => el('option', { value: x, selected: x === it.unit, text: T(x) })));
      const nm = el('input', { type: 'text', value: it.name, maxlength: 80, placeholder: T('z. B. Nudeln') });
      const sum = el('span', { class: 'al-sum' }), grid = el('div', { class: 'al-grid' });
      const pantry = el('input', { type: 'checkbox', checked: it.pantry });
      const drawSum = () => { const A = Object.keys(st).filter(k => st[k] === 'a'), M = Object.keys(st).filter(k => st[k] === 'm');
        sum.textContent = A.length || M.length ? [A.join(', '), M.length ? tf('{*} (kann)', M.join(', ')) : ''].filter(Boolean).join(' · ') : T('keine'); };
      const drawGrid = () => grid.replaceChildren(...lib.allergens.map(x => el('button', { type: 'button', class: 'al-toggle s-' + (st[x.key] || 'n'), 'aria-label': tf('{*}: {*} (tippen zum Ändern)', T(x.key), (STATE_T[st[x.key]])),
        onclick: () => { st[x.key] = STATE[(STATE.indexOf(st[x.key]) + 1) % 3]; drawGrid(); drawSum(); } }, el('b', { text: T(x.key) }), el('small', { text: STATE_T[st[x.key]] }))));
      // Anderer Name → neu vorschlagen. Von Hand Ergänztes (das die Tabelle beim alten Namen nicht kannte) bleibt:
      // lieber ein Allergen zu viel als eines zu wenig.
      nm.addEventListener('change', () => {
        const name = nm.value.trim();
        if (name === prev) return;
        const old = guess(prev), g = guess(name);
        for (const k of Object.keys(st)) {
          const now = g.allergens.includes(k) ? 'a' : g.maybe.includes(k) ? 'm' : '';
          const own = st[k] && !old.allergens.includes(k) && !old.maybe.includes(k) ? st[k] : '';
          st[k] = now === 'a' || own === 'a' ? 'a' : now || own;
        }
        prev = name; drawGrid(); drawSum();
      });
      drawGrid(); drawSum();
      const row = el('div', { class: 'recipe-item lib' },
        itemField('name', T('Zutat'), nm),
        el('div', { class: 'recipe-measures' }, itemField('amount', T('Menge'), a), itemField('unit', T('Einheit'), u)),
        el('button', { class: 'x-btn recipe-remove', type: 'button', 'aria-label': T('Zutat entfernen'), text: '✕', onclick: () => { const next = row.nextElementSibling || row.previousElementSibling; row.remove(); (next?.querySelector('.recipe-name input') || add).focus(); } }),
        el('div', { class: 'recipe-extra' },
          el('label', { class: 'rl-check' }, pantry, T('Vorrat (Salz, Öl, Gewürze …)')),
          el('details', { class: 'al-pick' }, el('summary', null, el('span', { text: T('Allergene: ') }), sum), help(T('Tippen wechselt: nein → enthält → kann enthalten. Beim Eintippen einer Zutat schlägt die Allergen-Tabelle vor.')), grid)));
      row._get = () => ({ amount: a.value.trim(), unit: u.value, name: nm.value.trim(), pantry: pantry.checked,
        allergens: Object.keys(st).filter(k => st[k] === 'a'), maybe: Object.keys(st).filter(k => st[k] === 'm') });
      rows.append(row);
      return nm;
    }
    (src.items.length ? src.items : [undefined]).forEach(it => addRow(it));
    const steps = el('textarea', { rows: 6, placeholder: T('Ein Schritt pro Zeile, z. B.\nZwiebeln würfeln und glasig dünsten.\nTomaten zugeben und 20 Min. köcheln.'), 'aria-label': T('Zubereitung') });
    steps.value = src.steps.join('\n');
    const note = input({ max: 300, value: src.note, ph: T('z. B. Dazu passt Reis.'), label: T('Hinweis') });
    const save = btn(T('Speichern'), 'btn-primary', () => !title.value.trim() ? needField(title, T('Bitte einen Namen für das Rezept eingeben.')) : busy(save, async () => {
      const res = await api('orga/rezeptsammlung/speichern', { id: r && !v.copy ? r.id : undefined, title: title.value.trim(), category: category.value.trim(), diet: dietV,
        minutes: minutes.value, base: Number(base.value), items: [...rows.children].map(x => x._get()).filter(x => x.name), steps: steps.value, note: note.value.trim() });
      edit = null; openId = res.id; persons = Number(base.value); lib = null; load(); toast(T('Gespeichert.'));
    }));
    return el('div', { class: 'card vw-sec' },
      el('h3', { text: r && !v.copy ? tf('Rezept bearbeiten{*}', r.builtin ? T(' (Vorlage – das Original lässt sich wiederherstellen)') : '') : T('Neues Rezept') }),
      field(T('Name'), title),
      el('div', { class: 'cols' }, field(T('Kategorie'), category, null, 'optional'), field(T('Zeit in Minuten'), minutes, null, T('ungefähr')), field(T('Rezept für'), base, T('Die Mengen unten gelten für so viele Personen.'))),
      el('datalist', { id: 'rl-cats' }, cats.map(c => el('option', { value: c }))),
      el('div', { class: 'f' }, el('span', { class: 'lbl', text: T('Ernährung') }), dietSeg),
      el('div', { class: 'f recipe-items' }, el('span', { class: 'lbl', text: T('Zutaten') }),
        el('div', { class: 'recipe-columns', 'aria-hidden': 'true' }, el('span', { text: T('Zutat') }), el('span', { text: T('Menge') }), el('span', { text: T('Einheit') })),
        rows, el('div', null, add)),
      field(T('Zubereitung'), steps, T('Ein Schritt pro Zeile.')),
      field(T('Hinweis'), note, T('Steht „Ergibt ca. 8 Stück“ darin, rechnet die App die Zahl mit der Personenzahl um.'), 'optional'),
      el('div', { class: 'actions' }, btn(T('Abbrechen'), 'btn-ghost', () => { edit = null; rerender(); }), save));
  }

  /* ---------- Kochanleitung und Allergene ---------- */
  function guideView() {
    return el('div', { class: 'rl-guide' }, lib.guide.map(s => el('div', { class: 'card rl-gcard' }, el('h3', { text: s.title }), el('ul', null, s.points.map(p => el('li', { text: p }))))));
  }
  function allergenView() {
    return el('div', { class: 'vw-sec' },
      el('div', { class: 'allergy-box' }, el('b', { text: T('Die 14 Hauptallergene (EU) ') }), el('span', { text: window.CV_LAND === 'US' ? tf('In den USA sind neun davon nach Bundesrecht kennzeichnungspflichtig: Milch, Eier, Fisch, Krebstiere, Schalenfrüchte, Erdnüsse, Weizen, Soja und Sesam. Die App prüft auf alle 14. {*} Fragt bei Allergien lieber einmal mehr nach – die Liste „Küche“ zeigt alle Angaben aus der Anmeldung.', ALLERGEN_NOTE) : tf('müssen bei Essen für andere angegeben werden. {*} Fragt bei Allergien lieber einmal mehr nach – die Liste „Küche“ zeigt alle Angaben aus der Anmeldung.', ALLERGEN_NOTE) })),
      el('div', { class: 'rl-guide' }, lib.allergens.map(a => {
        const inR = lib.recipes.filter(r => r.allergens.includes(a.key)), mayR = lib.recipes.filter(r => r.maybe.includes(a.key));
        return el('div', { class: 'card rl-gcard' }, el('h3', { text: T(a.label) }), el('p', { class: 'help', text: tf('Steckt z. B. in: {*}', T(a.info)) }),
          el('small', { class: 'help', text: inR.length || mayR.length ? tf('In der Sammlung: {*}', [inR.map(r => r.title).join(', '), mayR.length ? tf('vielleicht in {*}', mayR.map(r => r.title).join(', ')) : ''].filter(Boolean).join(' · ')) : T('In keinem Rezept der Sammlung.') }));
      })));
  }

  /* ---------- Auswahl für Kochen & Einkaufen ---------- */
  function picker(onPick, onCancel) {
    if (!lib) { if (err) return failed(err, load); load(); return el('p', { class: 'help', text: T('Rezeptsammlung lädt …') }); }
    const search = input({ type: 'search', ph: T('Rezept suchen …'), label: T('Rezept suchen'), value: pq });
    const box = el('div', { class: 'rl-pick-list' });
    const draw = () => { const rs = lib.recipes.filter(r => matches(r, pq, pdiet, ''));
      box.replaceChildren(...(rs.length ? rs.map(r => el('button', { type: 'button', class: 'rl-pick', onclick: () => { pq = ''; pdiet = ''; onPick(r); } },
        el('span', { class: 'rl-pick-t' }, el('b', { translate: 'no', text: r.title }), el('small', { text: DIET[r.diet].ic + ' ' + T(DIET[r.diet].t) + (r.minutes ? tf(' · {*} Min.', r.minutes) : '') + ' · ' + tf('für {*}', r.base) })),
        chips(r.allergens, r.maybe, T('keine Allergene erkannt')))) : [help(T('Nichts gefunden.'))])); };
    search.addEventListener('input', () => { pq = search.value; draw(); });
    draw();
    return el('div', { class: 'cook-team-form' }, el('b', { text: T('Aus der Rezeptsammlung') }), search, dietFilter(() => pdiet, v => { pdiet = v; }), box,
      help(T('Nach der Auswahl legst du fest, für wen gekocht wird – Mengen, Zutaten und Zubereitung kannst du für diese Mahlzeit noch anpassen.')),
      el('div', { class: 'actions' }, btn(T('Abbrechen'), 'btn-ghost btn-sm', onCancel), el('a', { class: 'btn btn-ghost btn-sm', href: '#rezepte' }, T('Zur Rezeptsammlung'))));
  }

  return { section, picker, chips, printRecipe, load, get data() { return lib; } };
}
