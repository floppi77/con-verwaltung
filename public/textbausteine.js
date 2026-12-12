// Textbausteine für Rundmail und Einladungen: laden, speichern, löschen; Platzhalter einsetzen; Prüfung schon beim Schreiben.
// Der Server prüft beim Versand noch einmal (auch je Empfänger, z. B. fehlender Vorname) und verschickt dann nichts.
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
  return n;
}
const TOKEN = /\{([^{}\n]{1,40})\}/g;
const norm = k => k.toLowerCase().replace(/[\s_]/g, '-');

let cache = null, loading = null;
/** Textbausteine und Platzhalter laden (einmal je Seite, danach aus dem Speicher). */
export function loadTemplates(api, force) {
  if (cache && !force) return Promise.resolve(cache);
  if (!loading) loading = api('orga/textbausteine').then(d => { cache = d; return d; }).finally(() => { loading = null; });
  return loading;
}

/** Was vor dem Versand zu beheben ist – dieselben Regeln wie auf dem Server (ohne die Prüfung je Empfänger). */
export function problems(kind, texts) {
  if (!cache) return [];
  const vars = cache.vars[kind], by = new Map(vars.map(v => [norm(v.key), v])), out = [], seen = new Set();
  for (const t of texts) for (const m of String(t || '').matchAll(TOKEN)) {
    const v = by.get(norm(m[1]));
    if (seen.has(m[1])) continue; seen.add(m[1]);
    if (!v) out.push('Unbekannter Platzhalter {' + m[1] + '}');
    else if (v.empty) out.push('{' + v.key + '} ist leer: ' + v.empty);
  }
  return out;
}

/** Ein Platzhalter mit Wert und Hinweis (aus dem Speicher; null, solange nichts geladen ist). */
export const varInfo = (kind, key) => cache?.vars[kind]?.find(v => norm(v.key) === norm(key)) || null;

const DIRECT = 'cv.platzhalterDirekt';
const lsGet = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const lsSet = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* privates Fenster */ } };
const cursors = new Map();   // Feld-Schlüssel → [Anfang, Ende] der zuletzt gewählten Stelle (überlebt das Neuzeichnen der Seite)
const pickState = new Map(); // Auswahl-Id → { key: angetippter Platzhalter, target: Zielfeld }

/** Nach dem Speichern neu laden (z. B. neue Daten der Con → andere Werte in der Vorschau). */
export function forgetTemplates() { cache = null; }

/** Stelle im Feld merken – per Klick, Tippen oder Markieren (nicht beim Hineinspringen mit Tab, das markiert alles). */
function trackCursor(key, f) {
  const save = e => { if (e && e.key === 'Tab') return; cursors.set(key, [f.selectionStart ?? f.value.length, f.selectionEnd ?? f.value.length]); };
  f.addEventListener('click', save); f.addEventListener('keyup', save); f.addEventListener('input', () => save());
  f.addEventListener('mouseup', save); f.addEventListener('touchend', () => setTimeout(save));
}
/** Platzhalter an der gemerkten Stelle einsetzen (markierter Text wird ersetzt); ohne gemerkte Stelle ans Ende. */
function insertAt(t, token) {
  const f = t.field, n = f.value.length, [a0, b0] = cursors.get(t.key) || [n, n];
  const a = Math.min(a0, n), b = Math.min(Math.max(b0, a), n);
  f.value = f.value.slice(0, a) + token + f.value.slice(b); f.dispatchEvent(new Event('input'));
  const c = a + token.length; cursors.set(t.key, [c, c]);
  f.focus({ preventScroll: true }); f.setSelectionRange(c, c);
}
const flat = x => x.replace(/\n/g, ' ↵ ');
/** Wo der Platzhalter landet: Text um die Stelle herum, der Platzhalter hervorgehoben. */
function whereBox(t, token) {
  const f = t.field, n = f.value.length, c = cursors.get(t.key);
  if (!c) return el('div', { class: 'ph-where' }, el('span', { class: 'help', text: n ? 'Am Ende des Textes – oder erst im Feld an die gewünschte Stelle tippen: ' : 'Das Feld ist noch leer: ' }),
    n ? (n > 40 ? '…' : '') + flat(f.value.slice(Math.max(0, n - 40))) : '', el('mark', { text: token }));
  const a = Math.min(c[0], n), b = Math.min(Math.max(c[1], a), n), sel = f.value.slice(a, b);
  return el('div', { class: 'ph-where' }, (a > 40 ? '…' : '') + flat(f.value.slice(Math.max(0, a - 40), a)), el('mark', { text: token }),
    flat(f.value.slice(b, b + 40)) + (n > b + 40 ? '…' : ''), sel ? el('div', { class: 'help', text: 'Ersetzt den markierten Text „' + (sel.length > 60 ? sel.slice(0, 60) + '…' : sel) + '“.' }) : null);
}
const tip = v => v.label + (v.empty ? ' – gerade leer: ' + v.empty : v.value ? ' – ' + (v.person ? 'z. B. ' : 'jetzt: ') + (v.value.length > 80 ? v.value.slice(0, 80) + '…' : v.value) : '');

/**
 * Platzhalter wählen: Antippen zeigt darunter, was eingesetzt wird, in welches Feld und an welche Stelle – erst
 * „Übernehmen“ setzt ihn ein. Mit „direkt einfügen“ (gemerkt auf diesem Gerät) geht es wie früher ohne Zwischenschritt.
 * o: { id, kind, api, rerender, targets: [{ key, label, field }] } – Zielfeld ist das zuletzt benutzte (oder im Fenster gewählte).
 */
export function placeholderPicker(o) {
  if (!cache) { loadTemplates(o.api).then(() => o.rerender()).catch(() => {}); return el('span', { class: 'help', text: 'Lädt Platzhalter …' }); }
  const st = pickState.get(o.id) || { key: '', target: o.targets[0].key }; pickState.set(o.id, st);
  const vars = cache.vars[o.kind] || [], box = el('div', { class: 'ph-pick' }), panel = el('div', { class: 'ph-panel', role: 'region', 'aria-live': 'polite' });
  const target = () => o.targets.find(t => t.key === st.target) || o.targets[0];
  for (const t of o.targets) {
    trackCursor(t.key, t.field);
    t.field.addEventListener('focus', () => { if (st.target !== t.key) { st.target = t.key; draw(); } });
    for (const e of ['click', 'keyup', 'input']) t.field.addEventListener(e, () => { if (st.key && st.target === t.key) draw(); });
  }
  const chips = vars.map(v => el('button', { class: 'btn btn-sm', type: 'button', title: tip(v), style: v.empty ? 'opacity:.55' : null, 'data-key': v.key,
    onclick: () => { if (lsGet(DIRECT)) { insertAt(target(), '{' + v.key + '}'); return; } st.key = st.key === v.key ? '' : v.key; draw(); } }, '{' + v.key + '}'));
  const direct = el('label', { class: 'ph-direct' }, el('input', { type: 'checkbox', checked: lsGet(DIRECT) ? true : null,
    onchange: e => { lsSet(DIRECT, e.target.checked ? '1' : ''); if (e.target.checked) st.key = ''; draw(); } }), ' Beim Antippen direkt einfügen (ohne Vorschau)');
  function draw() {
    for (const c of chips) { const on = c.dataset.key === st.key; c.className = 'btn btn-sm ' + (on ? 'btn-soft' : 'btn-ghost'); c.setAttribute('aria-pressed', String(on)); }
    const v = vars.find(x => x.key === st.key);
    panel.hidden = !v; if (!v) { panel.replaceChildren(); return; }
    const t = target(), token = '{' + v.key + '}';
    panel.replaceChildren(...[
      el('div', null, el('b', { text: token }), ' – ' + v.label),
      v.empty ? el('div', { class: 'warn', text: 'Gerade leer: ' + v.empty + ' Bis das eingetragen ist, ' + (o.kind === 'seite' ? 'bleibt die Stelle leer.' : 'geht eine Mail damit nicht raus.') })
        : el('pre', { class: 'mail-preview ph-value', text: v.value }),
      v.person ? el('p', { class: 'help', style: 'margin:0', text: 'Beispiel – in jeder Mail stehen die Angaben der jeweiligen Person.' }) : null,
      o.targets.length > 1 ? el('div', { class: 'actions', style: 'align-items:center;justify-content:flex-start' }, el('span', { class: 'help', text: 'Einfügen in:' }),
        o.targets.map(x => el('button', { class: 'btn btn-sm ' + (x.key === t.key ? 'btn-primary' : 'btn-ghost'), type: 'button', 'aria-pressed': String(x.key === t.key),
          onclick: () => { st.target = x.key; draw(); } }, x.label))) : null,
      el('div', null, el('span', { class: 'help', text: 'Stelle in „' + t.label + '“:' }), whereBox(t, token)),
      el('div', { class: 'actions', style: 'justify-content:flex-start' },
        el('button', { class: 'btn btn-primary btn-sm', type: 'button', onclick: () => { insertAt(t, token); st.key = ''; draw(); } }, 'In „' + t.label + '“ übernehmen'),
        el('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => { st.key = ''; draw(); } }, 'Schließen')),
    ].filter(Boolean)); // replaceChildren schreibt sonst „null“
  }
  draw();
  box.append(el('div', { class: 'actions', style: 'align-items:center' }, chips), panel, direct);
  return box;
}

/**
 * Editor mit Betreff, Text, Platzhaltern und Textbausteinen.
 * o: { kind, api, toast, draft: { subject, body, tpl }, rerender, subjectPh, bodyPh, note }
 */
export function textEditor(o) {
  const d = o.draft, box = el('div', { class: 'vw-sec' });
  if (!cache) { box.append(el('p', { class: 'help', text: 'Lädt Textbausteine …' })); loadTemplates(o.api).then(() => o.rerender()).catch(e => { box.replaceChildren(el('p', { class: 'help', text: e.message })); }); return box; }
  const list = cache.templates.filter(t => t.kind === o.kind);
  const subj = el('input', { type: 'text', maxlength: 120, value: d.subject, placeholder: o.subjectPh || '', 'aria-label': 'Betreff' });
  const body = el('textarea', { class: 'big', maxlength: o.kind === 'einladung' ? 4000 : 8000, placeholder: o.bodyPh || '', 'aria-label': 'Text' });
  body.value = d.body;
  const warn = el('div', { class: 'warn', role: 'status', hidden: true });
  const check = () => {
    const p = problems(o.kind, [subj.value, body.value]);
    warn.hidden = !p.length;
    warn.replaceChildren(el('b', { text: 'So geht die Mail nicht raus:' }), el('ul', null, p.map(x => el('li', { text: x }))));
  };
  subj.addEventListener('input', () => { d.subject = subj.value; check(); });
  body.addEventListener('input', () => { d.body = body.value; check(); });
  const picker = placeholderPicker({ id: 'mail-' + o.kind, kind: o.kind, api: o.api, rerender: o.rerender,
    targets: [{ key: o.kind + ':body', label: 'Text', field: body }, { key: o.kind + ':subject', label: 'Betreff', field: subj }] });

  // Textbausteine
  const sel = el('select', { 'aria-label': 'Textbaustein', onchange: e => {
    const t = list.find(x => x.id === e.target.value); if (!t) { d.tpl = ''; o.rerender(); return; }
    if ((d.subject.trim() || d.body.trim()) && (d.subject !== t.subject || d.body !== t.body) && !confirm('Textbaustein „' + t.name + '“ laden? Der jetzige Text wird ersetzt.')) { e.target.value = d.tpl || ''; return; }
    d.tpl = t.id; d.subject = t.subject; d.body = t.body; o.rerender();
  } }, el('option', { value: '', text: list.length ? '– Textbaustein wählen –' : 'Noch keine Textbausteine' }),
    list.map(t => el('option', { value: t.id, selected: t.id === d.tpl ? true : null, text: t.name })));
  const cur = list.find(x => x.id === d.tpl);
  const save = el('button', { class: 'btn btn-soft btn-sm', type: 'button', onclick: async () => {
    const name = prompt('Name des Textbausteins (gleicher Name ersetzt den alten):', cur ? cur.name : '');
    if (name == null || !name.trim()) return;
    try {
      const r = await o.api('orga/textbausteine', { kind: o.kind, name: name.trim(), subject: d.subject, body: d.body });
      cache.templates = r.templates; const t = r.templates.find(x => x.kind === o.kind && x.name.toLowerCase() === name.trim().toLowerCase()); d.tpl = t ? t.id : '';
      o.toast(r.replaced ? 'Textbaustein „' + name.trim() + '“ aktualisiert.' : 'Als Textbaustein „' + name.trim() + '“ gespeichert.'); o.rerender();
    } catch (e) { o.toast(e.message, 6000); }
  } }, cur ? 'Speichern' : 'Als Textbaustein speichern');
  const del = cur ? el('button', { class: 'btn btn-ghost btn-sm danger-link', type: 'button', onclick: async () => {
    if (!confirm('Textbaustein „' + cur.name + '“ löschen?')) return;
    try { const r = await o.api('orga/textbausteine/loeschen', { id: cur.id }); cache.templates = r.templates; d.tpl = ''; o.toast('Gelöscht.'); o.rerender(); } catch (e) { o.toast(e.message, 6000); }
  } }, 'Löschen') : null;

  box.append(
    el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Textbaustein' }),
      el('div', { class: 'actions', style: 'align-items:center' }, sel, save, del),
      el('p', { class: 'help', text: 'Gespeicherte Texte gelten für alle Cons dieser Con-Verwaltung – praktisch für die nächste Con.' })),
    el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Betreff' }), subj),
    el('div', { class: 'f' }, el('span', { class: 'lbl', text: 'Text' }), body,
      el('span', { class: 'help', text: 'Platzhalter – antippen zeigt, was eingesetzt wird:' }), picker,
      el('p', { class: 'help', text: 'Platzhalter werden je Empfänger ersetzt. Fehlt ein Wert (z. B. kein Anmeldeschluss eingetragen, Adresse ohne Vornamen), geht nichts raus und es kommt ein Hinweis.' + (o.note ? ' ' + o.note : '') })),
    warn);
  check();
  return box;
}
