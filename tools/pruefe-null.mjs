// append(), replaceChildren() und Co. des Browsers schreiben „null“ bzw. „false“ als Text, wenn ein Argument leer ist.
// Diese Prüfung findet solche Aufrufe: Ein Argument endet auf „: null“, „: ''“ ist erlaubt, „a && b“ ohne Ersatz nicht.
// Ausweg im Code: ...[x ? el(…) : null].filter(Boolean) oder die Hilfe el(…), die leere Kinder überspringt.
import fs from 'node:fs'; import path from 'node:path';
const files = ['public', 'client/pinnwand'].flatMap(d => fs.readdirSync(d).filter(f => f.endsWith('.js') && f !== 'pinnwand.js' && !/^pinnwand-/.test(f)).map(f => path.join(d, f)));
/** Argumente ab der öffnenden Klammer, auf oberster Ebene getrennt; Texte und Kommentare zählen nicht als Klammern. */
function args(s, i) {
  const out = []; let depth = 0, from = i + 1;
  for (let k = i; k < s.length; k++) {
    const c = s[k];
    if (c === '\'' || c === '"' || c === '`') { for (k++; k < s.length && s[k] !== c; k++) { if (s[k] === '\\') k++; else if (c === '`' && s[k] === '$' && s[k + 1] === '{') { let d = 0; for (k++; k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}' && !--d) break; } } } continue; }
    if (c === '/' && s[k + 1] === '/') { while (k < s.length && s[k] !== '\n') k++; continue; }
    if (c === '/' && s[k + 1] === '*') { k = s.indexOf('*/', k) + 1; continue; }
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) { if (!--depth) { out.push(s.slice(from, k)); return out; } }
    else if (c === ',' && depth === 1) { out.push(s.slice(from, k)); from = k + 1; }
  }
  return out;
}
/** Alles in Klammern und Texten ausblenden, damit nur die oberste Ebene des Arguments übrig bleibt. */
const flat = a => { let d = 0, r = '', q = ''; for (let k = 0; k < a.length; k++) { const c = a[k]; if (q) { if (c === '\\') k++; else if (c === q) q = ''; continue; } if ('\'"`'.includes(c)) { q = c; r += 'T'; continue; } if ('([{'.includes(c)) { d++; continue; } if (')]}'.includes(c)) { d--; continue; } if (!d) r += c; } return r.replace(/\s+/g, ' ').trim(); };
const bad = [];
for (const f of files) { const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(/\.(append|prepend|replaceChildren|replaceWith|after|before)\(/g)) for (const a of args(s, m.index + m[0].length - 1)) {
    const x = flat(a); if (x.startsWith('...')) continue;
    if (/[:?] ?(null|undefined|false)$/.test(x) || /^(null|undefined|false)$/.test(x) || (/&&/.test(x) && !/\|\||\?/.test(x) && !/=>/.test(x))) bad.push(f + ':' + s.slice(0, m.index).split('\n').length + '  .' + m[1] + '( … ' + a.trim().replace(/\s+/g, ' ').slice(0, 110));
  } }
if (bad.length) { console.error('Hier kann „null“ oder „false“ auf der Seite stehen:\n' + bad.map(b => '  ' + b).join('\n')); process.exit(1); }
console.log('Leere Kinder: ' + files.length + ' Dateien, nichts gefunden');
