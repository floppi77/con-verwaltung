// Verwaltungsseite einer Con (/c/<kürzel>/verwaltung) – Phase 9a: Anmeldung, Texte, Übernachtung & Zimmer, Verpflegung & Preise.
// Anmeldung über die Pinnwand: Admin-Anmeldung oder Orga-Link (gleiche Sitzung, gleicher Browser-Speicher).
const $ = id => document.getElementById(id);
const SLUG = (location.pathname.match(/^\/c\/([a-z0-9-]{3,40})/) || [])[1] || '';
const API = '/api/c/' + SLUG + '/';
const ls = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const token = () => ls('cv.' + SLUG + '.orgaSession') || ls('cv.adminToken');

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k === 'text') n.textContent = v;
    else if (k === 'value') n.value = v;
    else if (k === 'checked') n.checked = !!v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
  return n;
}
async function api(path, body) {
  const headers = { 'content-type': 'application/json' }, t = token();
  if (t) headers.authorization = 'Bearer ' + t;
  let res;
  try { res = await fetch(API + path, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error('Keine Verbindung zum Server. Bitte gleich noch einmal versuchen.'); }
  let data = {};
  try { data = await res.json(); } catch { /* leer */ }
  if (!res.ok) { const e = new Error(data.error || 'Unbekannter Fehler (' + res.status + ').'); e.status = res.status; throw e; }
  return data;
}
let toastTimer = 0;
function toast(msg, ms = 3500) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

/* ---------- Geld und Zeit ---------- */
const euro = c => (c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const euroTxt = c => euro(c) + ' €';
function parseEuro(s) {
  const t = String(s ?? '').trim().replace(/\s|€/g, '');
  if (!t) return 0;
  if (!/^\d{1,5}([.,]\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t.replace(',', '.')) * 100);
}
const toLocal = s => s ? s.replace(' ', 'T') : '';
const fromLocal = s => s ? s.replace('T', ' ').slice(0, 16) : '';
const fmtDate = d => new Date(d + 'T12:00:00Z').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });

/* ---------- Zustand ---------- */
let data = null;        // Antwort von GET orga/anmeldung
let draft = null;       // bearbeitete Einstellungen
let saved = '';         // gespeicherter Stand als JSON
const bad = new Set();  // Felder mit ungültiger Eingabe
const clone = o => JSON.parse(JSON.stringify(o));
const dirty = () => !!draft && JSON.stringify(draft) !== saved;
function syncSave() {
  const d = dirty() || bad.size > 0;
  $('savebar').hidden = !d;
  $('save-state').textContent = bad.size ? 'Bitte Eingaben prüfen' : 'Nicht gespeichert';
}
function accept(d) {
  data = d; draft = clone(d.settings); saved = JSON.stringify(d.settings); bad.clear(); syncSave();
}
window.addEventListener('beforeunload', e => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- Bausteine ---------- */
const help = t => el('p', { class: 'help', text: t });
function field(label, input, hint, opt) {
  const target = input.matches('input,textarea,select') ? input : input.querySelector('input,textarea,select') || input;
  const id = target.id || ('f' + Math.random().toString(36).slice(2, 8)); target.id = id; target.removeAttribute('aria-label');
  return el('div', { class: 'f' }, el('label', { for: id }, label, opt ? el('span', { class: 'opt', text: ' (' + opt + ')' }) : null), input, hint ? help(hint) : null);
}
function sw(title, sub, get, set) {
  const i = el('input', { type: 'checkbox', role: 'switch', 'aria-label': title, checked: get(), onchange: () => { set(i.checked); changed(); } });
  return el('label', { class: 'switch' }, el('span', null, el('b', { text: title }), sub ? el('small', { text: sub }) : null), i);
}
function seg(name, options, get, set) {
  return el('div', { class: 'seg', role: 'radiogroup' }, options.map(([v, t]) =>
    el('label', null, el('input', { type: 'radio', name, value: v, checked: get() === v, onchange: () => { set(v); changed(); } }), t)));
}
function text(get, set, o = {}) {
  const i = el(o.multi ? 'textarea' : 'input', { type: o.multi ? null : (o.type || 'text'), class: o.big ? 'big' : null, maxlength: o.max, placeholder: o.ph, value: get() ?? '', inputmode: o.mode,
    oninput: () => { set(i.value); changed(false); } });
  return i;
}
function when(key) {
  return text(() => toLocal(draft[key]), v => { draft[key] = fromLocal(v); }, { type: 'datetime-local' });
}
function money(get, set, label) {
  const key = label;
  const i = el('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', value: get() ? euro(get()) : '', 'aria-label': label,
    oninput: () => { const c = parseEuro(i.value); if (c === null) { bad.add(key); i.setAttribute('aria-invalid', 'true'); } else { bad.delete(key); i.removeAttribute('aria-invalid'); set(c); } changed(false); refreshExamples(); },
    onblur: () => { const c = parseEuro(i.value); if (c !== null) i.value = c ? euro(c) : ''; } });
  return el('div', { class: 'money' }, i);
}
/** Nach einer Änderung: Speichern-Leiste; bei Auswahlfeldern auch neu zeichnen (abhängige Felder). */
function changed(rerender = true) { syncSave(); if (rerender) render(); }

/* ---------- Bereiche ---------- */
const SECTIONS = [
  { id: 'anmeldung', ic: '📝', title: 'Anmeldung', sub: 'Offen von–bis, Plätze, Warteliste', render: secGeneral },
  { id: 'texte', ic: '📄', title: 'Texte', sub: 'Infotext, Datenschutz, Zahlungsinfo', render: secTexts },
  { id: 'zimmer', ic: '🛏️', title: 'Übernachtung & Zimmer', sub: 'Tagesgäste, Zimmerarten, Zimmer', render: secRooms },
  { id: 'essen', ic: '🍽️', title: 'Verpflegung & Preise', sub: 'Essen, vegetarisch/vegan, Preise', render: secMeals },
];
const narrow = () => matchMedia('(max-width:760px)').matches;
const current = () => SECTIONS.find(s => s.id === location.hash.slice(1)) || (narrow() ? null : SECTIONS[0]);

function renderNav() {
  const nav = $('nav'), cur = current();
  nav.replaceChildren(el('h3', { text: 'Anmeldung zur Con' }),
    ...SECTIONS.map(s => el('a', { href: '#' + s.id, 'aria-current': cur && cur.id === s.id ? 'page' : null },
      el('span', { class: 'ic', 'aria-hidden': 'true', text: s.ic }), el('span', null, s.title, el('small', { text: s.sub })), el('span', { class: 'chev', 'aria-hidden': 'true', text: '›' }))),
    el('h3', { text: 'Pinnwand' }),
    el('a', { href: '/c/' + SLUG + '#einstellungen' }, el('span', { class: 'ic', 'aria-hidden': 'true', text: '⚙️' }),
      el('span', null, 'Pinnwand-Einstellungen', el('small', { text: 'Con & Aussehen, Räume, Personen, Infos, Essen' })), el('span', { class: 'chev', 'aria-hidden': 'true', text: '›' })));
}
function render() {
  if (!data) return;
  const cur = current();
  $('vw').classList.toggle('list', !cur);
  renderNav();
  if (!cur) return;
  const keep = document.activeElement && document.activeElement.id;
  const main = $('main');
  main.replaceChildren(...[
    el('a', { class: 'btn btn-ghost btn-sm vw-crumb', href: '#', onclick: e => { e.preventDefault(); history.pushState(null, '', location.pathname); route(); } }, '‹ Alle Bereiche'),
    el('div', { class: 'vw-head' }, el('h2', { text: cur.title }), el('p', { text: cur.sub })),
    data.warnings.length ? el('div', { class: 'warn', role: 'note' }, el('b', { text: 'Hinweise' }), el('ul', null, data.warnings.map(w => el('li', { text: w })))) : null,
    cur.render()].filter(Boolean));
  if (keep && $(keep)) $(keep).focus();
}
function route() { render(); if (current()) window.scrollTo(0, 0); }
window.addEventListener('hashchange', () => { route(); const m = $('main'); if (current() && narrow()) m.focus({ preventScroll: true }); });
matchMedia('(max-width:760px)').addEventListener('change', render);

/** Adresse der Anmeldeseite zum Weitergeben (Orga sieht sie auch, solange die Anmeldung aus ist). */
function regLink() {
  const url = location.origin + '/c/' + SLUG + '/anmeldung';
  const i = el('input', { type: 'text', readonly: true, value: url, 'aria-label': 'Adresse der Anmeldeseite' });
  return el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Anmeldeseite' }),
    el('div', { class: 'linkrow' }, i,
      el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(url); toast('Adresse kopiert.'); } catch { i.select(); } } }, 'Kopieren'),
      el('a', { class: 'btn btn-ghost btn-sm', href: url, target: '_blank', rel: 'noopener' }, 'Öffnen')),
    help(saved && JSON.parse(saved).enabled ? 'Diese Adresse an die Teilnehmenden weitergeben (z. B. per Mail oder als QR-Code).' : 'Noch ausgeschaltet: Die Seite zeigt „noch nicht freigeschaltet“.'));
}
/* Anmeldung allgemein */
function secGeneral() {
  const c = data.counts || {}, total = (c.confirmed || 0) + (c.waitlist || 0) + (c.ghost || 0);
  const ex = (draft.refPrefix || 'CON') + '-0042';
  return el('div', { class: 'vw-sec' },
    el('div', { class: 'card vw-sec' },
      sw('Anmeldung ist offen', 'Solange aus, sieht niemand das Formular. Die Orga kann trotzdem alles vorbereiten.', () => draft.enabled, v => { draft.enabled = v; }),
      regLink(),
      el('div', { class: 'cols' },
        field('Offen ab', when('opensAt'), 'Leer = sofort, sobald eingeschaltet.', 'freiwillig'),
        field('Anmeldeschluss', when('closesAt'), 'Leer = bis zum Beginn der Con.', 'freiwillig')),
      field('Ändern und Stornieren bis', when('editUntil'), 'Bis dahin können Teilnehmende ihre Anmeldung selbst ändern oder stornieren. Leer = bis zum Anmeldeschluss.', 'freiwillig')),
    el('div', { class: 'card vw-sec' },
      el('h3', { text: 'Plätze und Warteliste' }),
      field('Höchstzahl Teilnehmende', text(() => draft.maxPeople ?? '', v => { const n = v.trim() === '' ? null : Number(v); draft.maxPeople = Number.isFinite(n) ? n : v; }, { type: 'number', mode: 'numeric', ph: 'unbegrenzt' }),
        'Zählt Personen (auch Begleitpersonen). Danach kommen neue Anmeldungen auf die Warteliste – wer nachrückt, wählst du aus.', 'leer = unbegrenzt'),
      el('div', { class: 'stat' }, total
        ? [el('span', { text: (c.confirmed || 0) + ' bestätigt' }), el('span', { text: (c.waitlist || 0) + ' auf der Warteliste' }), c.ghost ? el('span', { text: c.ghost + ' geghostet' }) : null, c.cancelled ? el('span', { text: c.cancelled + ' storniert' }) : null]
        : el('span', { text: 'Noch keine Anmeldungen' }))),
    el('div', { class: 'card vw-sec' },
      el('h3', { text: 'Verwendungszweck' }),
      field('Kürzel', text(() => draft.refPrefix, v => { draft.refPrefix = v.toUpperCase().replace(/[^A-Z0-9-]/g, ''); }, { max: 10, ph: 'z. B. VPS27' }),
        'Jede Anmeldung bekommt eine Nummer für die Überweisung, z. B. „' + ex + '“.')));
}

/* Texte */
function secTexts() {
  return el('div', { class: 'vw-sec' },
    el('div', { class: 'card vw-sec' },
      field('Infotext zur Con', text(() => draft.infoText, v => { draft.infoText = v; }, { multi: true, big: true, max: 5000, ph: 'Ort, Anreise, Ablauf, was mitbringen …' }),
        'Steht über dem Anmeldeformular. Absätze mit einer Leerzeile; Adressen mit https:// werden anklickbar.')),
    el('div', { class: 'card vw-sec' },
      field('Datenschutz', text(() => draft.privacyText, v => { draft.privacyText = v; }, { multi: true, max: 2000, ph: 'Wer speichert was wofür und wie lange …' }),
        'Teilnehmende müssen diesen Text bei der Anmeldung bestätigen.')),
    el('div', { class: 'card vw-sec' },
      field('Zahlungsinfo', text(() => draft.paymentText, v => { draft.paymentText = v; }, { multi: true, max: 1000, ph: 'Kontoinhaber, IBAN, Zahlungsfrist …' }),
        'Erscheint mit Betrag und Verwendungszweck in der Bestätigung. Die App bucht nichts ab.')));
}

/* Übernachtung & Zimmer */
let editType = null; // id der geöffneten Zimmerart oder 'neu'
function secRooms() {
  const types = data.lodgingTypes, beds = types.reduce((a, t) => a + t.beds * t.count, 0), rooms = types.reduce((a, t) => a + t.count, 0);
  return el('div', { class: 'vw-sec' },
    el('div', { class: 'card vw-sec' },
      sw('Tagesgäste', 'Anmeldung ohne Übernachtung, Tage einzeln wählbar.', () => draft.dayGuests, v => { draft.dayGuests = v; }),
      sw('Übernachtung', 'Anmeldung mit Zimmer; Nächte einzeln wählbar (' + data.nights.map(fmtDate).join(', ') + ').', () => draft.overnight, v => { draft.overnight = v; })),
    draft.overnight ? el('div', { class: 'card vw-sec' },
      el('h3', { text: 'Zimmerarten' }),
      help(types.length ? rooms + ' Zimmer mit ' + beds + ' Betten. Die Anmeldeseite bietet nur Zimmerarten mit freien Betten an.' : 'Lege fest, welche Zimmer es gibt – z. B. Einzel-, Doppel- und Mehrbettzimmer.'),
      el('div', { class: 'types' }, types.map(typeCard), editType === 'neu' ? typeForm(null) : null),
      editType === 'neu' ? null : el('div', null, el('button', { class: 'btn btn-soft', type: 'button', onclick: () => { editType = 'neu'; render(); focusFirst('.type-f input'); } }, '+ Zimmerart hinzufügen'))) : null);
}
const focusFirst = sel => setTimeout(() => { const i = document.querySelector(sel); if (i) i.focus(); }, 0);
function typeCard(t) {
  const occ = t.rooms.reduce((a, r) => a + r.occupied, 0);
  const price = euroTxt(t.priceNight) + ' / Nacht' + (t.priceNightMeals ? ' · mit Essen ' + euroTxt(t.priceNightMeals) : '');
  return el('div', { class: 'type' },
    el('div', { class: 'type-h' },
      el('div', { class: 'grow' }, el('b', { text: t.name }), el('small', { text: t.count + ' Zimmer · ' + t.beds + (t.beds === 1 ? ' Bett' : ' Betten') + ' je Zimmer · ' + (t.beds * t.count) + ' Betten' + (occ ? ' · ' + occ + ' belegt' : '') }), el('small', { text: price + ' (pro Person)' })),
      editType === t.id ? null : el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => { editType = t.id; render(); focusFirst('.type-f input'); } }, 'Bearbeiten')),
    editType === t.id ? typeForm(t) : null,
    t.rooms.length ? el('details', { class: 'rooms' }, el('summary', { text: 'Zimmernamen (' + t.rooms.length + ')' }),
      el('div', { class: 'room-list' }, t.rooms.map(r => {
        const i = el('input', { type: 'text', value: r.label, maxlength: 30, 'aria-label': 'Name von Zimmer ' + r.label });
        const save = async () => { const v = i.value.trim(); if (!v || v === r.label) { i.value = r.label; return; }
          try { const d = await api('orga/anmeldung/zimmer/' + r.id, { label: v }); data.lodgingTypes = d.lodgingTypes; r.label = v; toast('Zimmer umbenannt.'); }
          catch (e) { toast(e.message, 5000); i.value = r.label; } };
        i.addEventListener('change', save); i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } });
        return el('div', { class: 'room' }, i, el('span', { class: 'occ', text: r.occupied + '/' + t.beds }));
      }))) : null);
}
function typeForm(t) {
  const v = t ? { ...t } : { name: '', short: '', beds: 2, count: 1, priceNight: 0, priceNightMeals: 0 };
  const err = el('div', { class: 'err', role: 'alert' });
  const name = el('input', { type: 'text', maxlength: 40, value: v.name, placeholder: 'z. B. Doppelzimmer' });
  const short = el('input', { type: 'text', maxlength: 8, value: v.short, placeholder: 'z. B. DZ' });
  const beds = el('input', { type: 'number', min: 1, max: 30, inputmode: 'numeric', value: v.beds });
  const count = el('input', { type: 'number', min: 0, max: 500, inputmode: 'numeric', value: v.count });
  const pn = el('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', value: v.priceNight ? euro(v.priceNight) : '' });
  const pm = el('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', value: v.priceNightMeals ? euro(v.priceNightMeals) : '' });
  const go = el('button', { class: 'btn btn-primary', type: 'submit' }, t ? 'Speichern' : 'Anlegen');
  const f = el('form', { class: 'type-f', novalidate: true, onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    const a = parseEuro(pn.value), b = parseEuro(pm.value);
    if (a === null || b === null) { err.textContent = 'Preise bitte wie „35,00“ eingeben.'; return; }
    go.disabled = true;
    try {
      const d = await api('orga/anmeldung/zimmerarten', { id: t ? t.id : undefined, name: name.value, short: short.value, beds: Number(beds.value), count: Number(count.value), priceNight: a, priceNightMeals: b });
      data.lodgingTypes = d.lodgingTypes; data.warnings = d.warnings; editType = null; render(); toast(t ? 'Zimmerart gespeichert.' : 'Zimmerart angelegt.');
    } catch (x) { err.textContent = x.message; go.disabled = false; }
  } },
    err,
    el('div', { class: 'cols' }, field('Name', name), field('Kürzel für Zimmernamen', short, 'Neue Zimmer heißen z. B. „DZ 1“, „DZ 2“ …')),
    el('div', { class: 'cols' }, field('Betten pro Zimmer', beds), field('Anzahl Zimmer', count, t ? 'Weniger: freie Zimmer fallen von hinten weg.' : null)),
    el('div', { class: 'cols' }, field('Preis pro Person und Nacht', el('div', { class: 'money' }, pn)),
      field('… mit Essen', el('div', { class: 'money' }, pm), draft.meals.offered ? 'Paketpreis mit Verpflegung. Leer = Nachtpreis plus „Verpflegung pro Tag“.' : 'Nur wenn Verpflegung angeboten wird.', 'freiwillig')),
    el('div', { class: 'row' },
      t ? el('button', { class: 'btn btn-ghost', type: 'button', style: 'margin-right:auto;color:var(--danger)', onclick: async () => {
        if (!confirm('Zimmerart „' + t.name + '“ mit allen ' + t.count + ' Zimmern löschen?')) return;
        try { const d = await api('orga/anmeldung/zimmerarten/' + t.id + '/delete', {}); data.lodgingTypes = d.lodgingTypes; data.warnings = d.warnings; editType = null; render(); toast('Zimmerart gelöscht.'); }
        catch (x) { err.textContent = x.message; } } }, 'Löschen') : null,
      el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => { editType = null; render(); } }, 'Abbrechen'), go));
  return f;
}

/* Verpflegung & Preise */
function secMeals() {
  const m = draft.meals;
  return el('div', { class: 'vw-sec' },
    el('div', { class: 'card vw-sec' },
      sw('Verpflegung anbieten', 'Essen über die Anmeldung buchen. Aus: Es gibt kein Essen über die Con.', () => m.offered, v => { m.offered = v; }),
      m.offered ? el('div', { class: 'sub' },
        draft.overnight ? el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Bei Übernachtung' }),
          seg('mo', [['included', 'Immer dabei'], ['optional', 'Wählbar']], () => m.overnight, v => { m.overnight = v; }),
          help(m.overnight === 'included' ? 'Übernachtungsgäste zahlen den Preis „mit Essen“ der Zimmerart.' : 'Übernachtungsgäste wählen: Zimmer allein oder mit Essen.')) : null,
        draft.dayGuests ? el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Für Tagesgäste' }),
          seg('md', [['none', 'Keine'], ['optional', 'Wählbar'], ['required', 'Pflicht']], () => m.dayGuests, v => { m.dayGuests = v; })) : null,
        el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Ernährung zur Auswahl' }),
          el('div', { class: 'checks' },
            el('label', null, el('input', { type: 'checkbox', checked: m.veg, onchange: e => { m.veg = e.target.checked; changed(); } }), 'vegetarisch'),
            el('label', null, el('input', { type: 'checkbox', checked: m.vegan, onchange: e => { m.vegan = e.target.checked; changed(); } }), 'vegan')),
          help('Allergien und Unverträglichkeiten können immer als Freitext angegeben werden.'))) : null),
    el('div', { class: 'card vw-sec' },
      el('h3', { text: 'Preise' }),
      el('div', { class: 'cols' },
        draft.dayGuests ? field('Tagesgast pro Tag', money(() => draft.prices.dayGuest, c => { draft.prices.dayGuest = c; }, 'Tagesgast pro Tag')) : null,
        m.offered ? field('Verpflegung pro Tag', money(() => draft.prices.mealsDay, c => { draft.prices.mealsDay = c; }, 'Verpflegung pro Tag'),
          'Für Tagesgäste – und für Übernachtung, wenn eine Zimmerart keinen Preis „mit Essen“ hat.') : null),
      help(draft.overnight ? 'Preise pro Nacht (ohne und mit Essen) stehen bei den Zimmerarten unter „Übernachtung & Zimmer“.' : ''),
      examples()));
}
const refreshExamples = () => { const o = $('examples'); if (o) o.replaceWith(examples()); };
/** Beispielrechnung, damit die Orga sieht, was herauskommt. */
function examples() {
  const n = data.nights.length, d = data.days.length, m = draft.meals, rows = [];
  const mealsDay = draft.prices.mealsDay;
  if (draft.overnight) for (const t of data.lodgingTypes) {
    const inc = m.offered && m.overnight === 'included', opt = m.offered && m.overnight === 'optional';
    const withMeals = t.priceNightMeals || (t.priceNight + mealsDay);
    if (!inc) rows.push([t.name + ', ' + n + (n === 1 ? ' Nacht' : ' Nächte'), n * t.priceNight]);
    if (inc || opt) rows.push([t.name + ' mit Essen, ' + n + (n === 1 ? ' Nacht' : ' Nächte'), n * withMeals]);
  }
  if (draft.dayGuests) {
    rows.push(['Tagesgast, 1 Tag' + (m.offered && m.dayGuests === 'required' ? ' mit Essen' : ''), draft.prices.dayGuest + (m.offered && m.dayGuests === 'required' ? mealsDay : 0)]);
    if (m.offered && m.dayGuests === 'optional') rows.push(['Tagesgast mit Essen, 1 Tag', draft.prices.dayGuest + mealsDay]);
    if (d > 1) rows.push(['Tagesgast, alle ' + d + ' Tage' + (m.offered && m.dayGuests === 'required' ? ' mit Essen' : ''), d * (draft.prices.dayGuest + (m.offered && m.dayGuests === 'required' ? mealsDay : 0))]);
  }
  if (!rows.length) return el('div', { id: 'examples' });
  return el('div', { class: 'f', id: 'examples' }, el('span', { class: 'lbl', text: 'Beispiele pro Person' }),
    el('div', { class: 'stat' }, rows.map(([t, c]) => el('span', { text: t + ': ' + euroTxt(c) }))));
}

/* ---------- Speichern ---------- */
$('save').addEventListener('click', async () => {
  if (bad.size) { toast('Bitte die rot markierten Eingaben prüfen (Preise wie „35,00“).', 5000); return; }
  const b = $('save'); b.disabled = true;
  try { accept(await api('orga/anmeldung/einstellungen', draft)); render(); toast('Gespeichert.'); }
  catch (e) { toast(e.message, 6000); }
  finally { b.disabled = false; }
});
$('discard').addEventListener('click', () => { draft = JSON.parse(saved); bad.clear(); syncSave(); render(); });

/* ---------- Start ---------- */
async function start() {
  $('to-board').href = '/c/' + SLUG; $('vw-home').href = '/c/' + SLUG + '/verwaltung';
  $('vw-home').addEventListener('click', e => { e.preventDefault(); history.pushState(null, '', location.pathname); route(); });
  try {
    const d = await api('orga/anmeldung');
    accept(d);
    document.title = d.con.name + ' · Verwaltung'; $('con-name').textContent = d.con.name;
    if (d.con.logoUrl) { $('con-logo').src = d.con.logoUrl; }
    route();
  } catch (e) {
    if (!token() || e.status === 403) e.status = 401; // ohne Anmeldung: Entwürfe melden 404 – trotzdem den Hinweis zur Anmeldung zeigen
    $('vw').classList.remove('list'); $('nav').replaceChildren();
    $('main').replaceChildren(el('div', { class: 'card lock' },
      el('div', { style: 'font-size:40px', text: '🔒' }),
      el('h2', { text: e.status === 401 || e.status === 403 ? 'Nur für die Orga' : 'Das hat nicht geklappt' }),
      el('p', { class: 'help', text: e.status === 401 || e.status === 403
        ? 'Melde dich zuerst auf der Pinnwand an – ganz unten „Admin-Anmeldung“ oder über deinen Orga-Link – und öffne dann wieder diese Seite.'
        : e.message }),
      el('a', { class: 'btn btn-primary', href: '/c/' + SLUG }, 'Zur Pinnwand')));
  }
}
start();
