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

/**
 * Platzhalter-Knöpfe für eine Art (z. B. „seite“): fügen {Name} in das zuletzt benutzte Feld ein.
 * o: { kind, api, rerender, insert(text) } – gerade leere Platzhalter sind blasser, mit Hinweis im Tooltip.
 */
export function placeholderChips(o) {
  if (!cache) { loadTemplates(o.api).then(() => o.rerender()).catch(() => {}); return [el('span', { class: 'help', text: 'Lädt Platzhalter …' })]; }
  return (cache.vars[o.kind] || []).map(v => el('button', { class: 'btn btn-ghost btn-sm', type: 'button', title: v.label + (v.empty ? ' – gerade leer: ' + v.empty : ''),
    style: v.empty ? 'opacity:.55' : null, onclick: () => o.insert('{' + v.key + '}') }, '{' + v.key + '}'));
}

/**
 * Editor mit Betreff, Text, Platzhaltern und Textbausteinen.
 * o: { kind, api, toast, draft: { subject, body, tpl }, rerender, subjectPh, bodyPh, note }
 */
export function textEditor(o) {
  const d = o.draft, box = el('div', { class: 'vw-sec' });
  if (!cache) { box.append(el('p', { class: 'help', text: 'Lädt Textbausteine …' })); loadTemplates(o.api).then(() => o.rerender()).catch(e => { box.replaceChildren(el('p', { class: 'help', text: e.message })); }); return box; }
  const list = cache.templates.filter(t => t.kind === o.kind), vars = cache.vars[o.kind];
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
  let last = body;
  subj.addEventListener('focus', () => { last = subj; }); body.addEventListener('focus', () => { last = body; });
  const insert = t => {
    const f = last, a = f.selectionStart ?? f.value.length, b = f.selectionEnd ?? a;
    f.value = f.value.slice(0, a) + t + f.value.slice(b); f.dispatchEvent(new Event('input')); f.focus(); f.selectionStart = f.selectionEnd = a + t.length;
  };
  const chips = vars.map(v => el('button', { class: 'btn btn-ghost btn-sm', type: 'button', title: v.label + (v.empty ? ' – gerade leer: ' + v.empty : ''),
    style: v.empty ? 'opacity:.55' : null, onclick: () => insert('{' + v.key + '}') }, '{' + v.key + '}'));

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
      el('div', { class: 'actions', style: 'align-items:center' }, el('span', { class: 'help', text: 'Einsetzen:' }), chips),
      el('p', { class: 'help', text: 'Platzhalter werden je Empfänger ersetzt. Fehlt ein Wert (z. B. kein Anmeldeschluss eingetragen, Adresse ohne Vornamen), geht nichts raus und es kommt ein Hinweis.' + (o.note ? ' ' + o.note : '') })),
    warn);
  check();
  return box;
}
