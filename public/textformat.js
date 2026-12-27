// Kleine Textauszeichnung für die Texte zur Con (Infotext, Datenschutz, Zahlungsinfo).
// Gespeichert wird einfacher Text; dieselbe Schreibweise lesen Menschen auch in Mails und Berichten:
//   **fett**   *kursiv*   __unterstrichen__   [Linktext](https://…)   https://… (wird zum Link)
//   ## Überschrift          – eigene Zeile
//   - Punkt   oder   • Punkt   /   1. Punkt   – Listen, je Punkt eine Zeile
//   \* \[ \\  – ein Zeichen, das nicht auszeichnen soll
// Ausgabe nur mit createElement/Textknoten (nie innerHTML): Zeichen wie < oder & bleiben Text.
// Der Server nutzt dasselbe Modul (src/richtext.ts) für Klartext in Mails und Berichten – so weichen Seite und Mail nie voneinander ab.

/** Text → Blöcke: { t: 'p'|'h'|'ul'|'ol', lines|text|items, start }. */
export function parseBlocks(text) {
  const blocks = [];
  for (const par of String(text || '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    let cur = null;
    const flush = () => { if (cur) { blocks.push(cur); cur = null; } };
    for (const ln of par.split('\n')) {
      let m;
      if ((m = /^#{1,3} +(\S.*)$/.exec(ln))) { flush(); blocks.push({ t: 'h', text: m[1].trim() }); }
      else if ((m = /^(?:[-•]) +(\S.*)$/.exec(ln))) { if (!cur || cur.t !== 'ul') { flush(); cur = { t: 'ul', items: [] }; } cur.items.push(m[1]); }
      else if ((m = /^(\d{1,3})\. +(\S.*)$/.exec(ln))) { if (!cur || cur.t !== 'ol') { flush(); cur = { t: 'ol', items: [], start: Number(m[1]) }; } cur.items.push(m[2]); }
      else { if (!cur || cur.t !== 'p') { flush(); cur = { t: 'p', lines: [] }; } cur.lines.push(ln); }
    }
    flush();
  }
  return blocks;
}

/** Eine Zeile → Teile: { s } Text, { b } fett, { i } kursiv, { a, href } Link (Teile darin sind wieder Teile). */
export function parseInline(s, depth = 0) {
  const out = [];
  let buf = '';
  const push = () => { if (buf) { out.push({ s: buf }); buf = ''; } };
  for (let k = 0; k < s.length;) {
    const rest = s.slice(k), prev = k ? s[k - 1] : ' ';
    let m;
    if (s[k] === '\\' && /[\\*_[\]()#\-•]/.test(s[k + 1] || '')) { buf += s[k + 1]; k += 2; continue; }
    if (depth < 3 && (m = /^\*\*(?! )((?:\\.|[^\\])*?[^\s\\])\*\*(?!\*)/.exec(rest)) && !/\w/.test(prev)) { push(); out.push({ b: parseInline(m[1], depth + 1) }); k += m[0].length; continue; }
    if (depth < 3 && (m = /^\*(?![ *])((?:\\.|[^*\\])*?[^\s\\*])\*(?![*\w])/.exec(rest)) && !/\w/.test(prev)) { push(); out.push({ i: parseInline(m[1], depth + 1) }); k += m[0].length; continue; }
    if (depth < 3 && (m = /^__(?![\s_])((?:\\.|[^\\])*?[^\s\\_])__(?!_)/.exec(rest)) && !/\w/.test(prev)) { push(); out.push({ u: parseInline(m[1], depth + 1) }); k += m[0].length; continue; }
    if ((m = /^\[([^\]\n]{1,200})\]\((https:\/\/[^\s()<>"]+)\)/.exec(rest))) { push(); out.push({ a: parseInline(m[1], depth + 1), href: m[2] }); k += m[0].length; continue; }
    if ((m = /^https:\/\/[^\s<>"]+/.exec(rest)) && !/[\w/]/.test(prev === ' ' ? '' : prev)) {
      const url = m[0].replace(/[.,;:!?)\]]+$/, '');
      push(); out.push({ a: [{ s: url }], href: url }); k += url.length; continue;
    }
    buf += s[k]; k++;
  }
  push();
  return out;
}

/** Teile → Klartext (ohne Zeichen der Auszeichnung); Links: „Text (https://…)“. */
export function plainParts(parts) {
  return parts.map(p => p.s != null ? p.s : p.b ? plainParts(p.b) : p.i ? plainParts(p.i) : p.u ? plainParts(p.u) : p.a ? (plainParts(p.a) === p.href ? p.href : plainParts(p.a) + ' (' + p.href + ')') : '').join('');
}
/** Text mit Auszeichnung → Klartext für Mails, Berichte und Platzhalterwerte. Listenpunkte bleiben „• “, Überschriften werden Zeilen. */
export function plainText(text) {
  return parseBlocks(text).map(b => b.t === 'p' ? b.lines.map(l => plainParts(parseInline(l))).join('\n')
    : b.t === 'h' ? plainParts(parseInline(b.text))
    : b.items.map((x, i) => (b.t === 'ul' ? '• ' : (b.start + i) + '. ') + plainParts(parseInline(x))).join('\n')).join('\n\n');
}

/** Teile → DOM (b, i, a). Links nur mit https://. */
export function inlineNodes(parts) {
  return parts.map(p => {
    if (p.s != null) return document.createTextNode(p.s);
    const n = document.createElement(p.b ? 'strong' : p.i ? 'em' : p.u ? 'u' : 'a');
    if (p.a) { n.href = p.href; n.target = '_blank'; n.rel = 'noopener noreferrer'; }
    n.append(...inlineNodes(p.b || p.i || p.u || p.a));
    return n;
  });
}
/** Text mit Auszeichnung → <div class="rich" translate="no">: Texte der Orga werden nie mitübersetzt. */
export function renderRich(text, cls = '') {
  const root = document.createElement('div');
  root.className = ('rich ' + cls).trim(); root.setAttribute('translate', 'no');
  for (const b of parseBlocks(text)) {
    let n;
    if (b.t === 'p') {
      n = document.createElement('p');
      b.lines.forEach((l, i) => { if (i) n.append(document.createElement('br')); n.append(...inlineNodes(parseInline(l))); });
    } else if (b.t === 'h') { n = document.createElement('h3'); n.append(...inlineNodes(parseInline(b.text))); }
    else {
      n = document.createElement(b.t);
      if (b.t === 'ol' && b.start !== 1) n.start = b.start;
      for (const x of b.items) { const li = document.createElement('li'); li.append(...inlineNodes(parseInline(x))); n.append(li); }
    }
    root.append(n);
  }
  return root;
}

/* ---------- Werkzeugleiste für ein <textarea> ---------- */
const BTNS = [
  ['b', 'B', 'Fett', 'Strg+B', (ta, tr) => wrap(ta, '**', '**', tr('fett'))],
  ['i', 'I', 'Kursiv', 'Strg+I', (ta, tr) => wrap(ta, '*', '*', tr('kursiv'))],
  ['u', 'U', 'Unterstrichen', 'Strg+U', (ta, tr) => wrap(ta, '__', '__', tr('unterstrichen'))],
  ['h', 'H', 'Überschrift', '', ta => linePrefix(ta, '## ', /^#{1,3} +/)],
  ['ul', '•', 'Aufzählung', '', ta => linePrefix(ta, '- ', /^[-•] +/)],
  ['ol', '1.', 'Nummerierte Liste', '', ta => numbered(ta)],
  ['a', '🔗', 'Link', 'Strg+K', (ta, tr) => link(ta, tr('Linktext'))],
];
function done(ta, a, b) { ta.focus(); ta.setSelectionRange(a, b); ta.dispatchEvent(new Event('input', { bubbles: true })); }
/** Auswahl mit Zeichen umschließen; ist sie schon umschlossen, wieder lösen; ohne Auswahl: Platzhaltertext markieren. */
export function wrap(ta, open, close, ph) {
  const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd, sel = v.slice(a, b);
  if (sel && v.slice(a - open.length, a) === open && v.slice(b, b + close.length) === close && (open === '**' || v[a - 2] !== '*') ) {
    ta.value = v.slice(0, a - open.length) + sel + v.slice(b + close.length); return done(ta, a - open.length, b - open.length);
  }
  const t = sel || ph;
  ta.value = v.slice(0, a) + open + t + close + v.slice(b);
  done(ta, a + open.length, a + open.length + t.length);
}
function lineRange(ta) {
  const v = ta.value, a = v.lastIndexOf('\n', ta.selectionStart - 1) + 1; let b = v.indexOf('\n', Math.max(ta.selectionEnd, a)); if (b < 0) b = v.length;
  return [a, b];
}
function linePrefix(ta, pre, re) {
  const [a, b] = lineRange(ta), lines = ta.value.slice(a, b).split('\n'), all = lines.every(l => !l.trim() || re.test(l));
  const out = lines.map(l => !l.trim() ? l : all ? l.replace(re, '') : pre + l.replace(/^(?:#{1,3}|[-•]|\d{1,3}\.) +/, '')).join('\n');
  ta.value = ta.value.slice(0, a) + out + ta.value.slice(b); done(ta, a, a + out.length);
}
function numbered(ta) {
  const [a, b] = lineRange(ta), lines = ta.value.slice(a, b).split('\n'), re = /^\d{1,3}\. +/, all = lines.every(l => !l.trim() || re.test(l));
  let n = 0;
  const out = lines.map(l => !l.trim() ? l : all ? l.replace(re, '') : (++n) + '. ' + l.replace(/^(?:#{1,3}|[-•]|\d{1,3}\.) +/, '')).join('\n');
  ta.value = ta.value.slice(0, a) + out + ta.value.slice(b); done(ta, a, a + out.length);
}
function link(ta, ph) {
  const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd, sel = v.slice(a, b), isUrl = /^https:\/\/\S+$/.test(sel);
  const text = isUrl ? ph : sel || ph, url = isUrl ? sel : 'https://', ins = '[' + text + '](' + url + ')';
  ta.value = v.slice(0, a) + ins + v.slice(b);
  // die noch auszufüllende Stelle markieren: Adresse (bei markiertem Text) bzw. Linktext
  const s = isUrl || !sel ? a + 1 : a + 3 + text.length;
  done(ta, s, isUrl || !sel ? s + text.length : s + url.length);
}

/**
 * Werkzeugleiste über einem <textarea>: Fett, Kursiv, Überschrift, Listen, Link (Strg+B/I/K).
 * tr(text): Übersetzung für Beschriftungen (Browser: T). Liefert das Element; das Feld bleibt ein normales <textarea>.
 */
export function toolbar(ta, tr = x => x) {
  const bar = document.createElement('div');
  bar.className = 'rich-bar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', tr('Formatierung'));
  for (const [id, label, name, key, fn] of BTNS) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn btn-ghost btn-sm rich-' + id; b.textContent = label;
    b.title = tr(name) + (key ? ' (' + key + ')' : ''); b.setAttribute('aria-label', tr(name));
    b.addEventListener('mousedown', e => e.preventDefault()); // Auswahl im Feld behalten
    b.addEventListener('click', () => fn(ta, tr));
    bar.append(b);
  }
  ta.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase(), id = { b: 'b', i: 'i', u: 'u', k: 'a' }[k], f = id ? BTNS.find(x => x[0] === id)[4] : null;
    if (f) { e.preventDefault(); f(ta, tr); }
  });
  return bar;
}
