// Baut aus docs/Finanzfunktionen.md und docs/Finance-Features.md (Quellen) die Fassung, die sich in der App lesen lässt:
// public/finanzfunktionen.de.json und .en.json, geöffnet von public/finanz-hinweis.js. So steht der Text auch ohne GitHub und passt zur Version.
//   node tools/finanzseite.mjs            erzeugen
//   node tools/finanzseite.mjs --pruefen  nur prüfen, ob public/ zu den Quellen passt (Teil von npm run check:js)
import { readFileSync, writeFileSync } from 'node:fs';
const REPO = 'https://github.com/floppi77/con-verwaltung/blob/main/', check = process.argv.includes('--pruefen');
const link = u => /^https?:/.test(u) ? u : REPO + (u.startsWith('../') ? u.slice(3) : 'docs/' + u);
/** Zeile → Teile: Text, ['b', Text] oder ['a', Text, Adresse] */
const inline = s => { const out = []; let at = 0;
  for (const m of s.matchAll(/\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g)) { if (m.index > at) out.push(s.slice(at, m.index)); out.push(m[1] ? ['b', m[1]] : ['a', m[2], link(m[3])]); at = m.index + m[0].length; }
  if (at < s.length) out.push(s.slice(at)); return out; };
function blocks(md) {
  const L = md.split('\n'), out = []; let i = 0; const take = re => { const r = []; while (i < L.length && re.test(L[i])) r.push(L[i++]); return r; };
  while (i < L.length) {
    const h = L[i].match(/^(#{1,3}) (.+)$/);
    if (!L[i].trim()) i++;
    else if (h) { out.push(['h' + h[1].length, inline(h[2])]); i++; }
    else if (/^- /.test(L[i])) { const r = take(/^- /); if (!r.every(x => /\]\(#/.test(x))) out.push(['ul', r.map(x => inline(x.slice(2)))]); } // Sprungliste entfällt
    else if (/^\d+\. /.test(L[i])) out.push(['ol', take(/^\d+\. /).map(x => inline(x.replace(/^\d+\. /, '')))]);
    else if (/^\|/.test(L[i])) out.push(['table', take(/^\|/).filter((_, n) => n !== 1).map(x => x.replace(/^\||\|\s*$/g, '').split('|').map(c => inline(c.trim())))]);
    else { const p = take(/^(?!#|- |\d+\. |\|)\S/).join(' '); out.push(['p', inline(p.replace(/^\[[^\]]+\]\([^)]+\) · /, ''))]); } // Verweis auf die andere Sprache entfällt
  }
  return out;
}
let bad = 0;
for (const [src, out] of [['docs/Finanzfunktionen.md', 'public/finanzfunktionen.de.json'], ['docs/Finance-Features.md', 'public/finanzfunktionen.en.json']]) {
  const text = '[\n' + blocks(readFileSync(src, 'utf8')).map(b => JSON.stringify(b)).join(',\n') + '\n]\n';
  if (!check) { writeFileSync(out, text); continue; }
  let old = ''; try { old = readFileSync(out, 'utf8'); } catch { /* fehlt */ }
  if (old !== text) { bad = 1; console.error(out + ' passt nicht zu ' + src + '. Bitte „node tools/finanzseite.mjs“ ausführen.'); }
}
process.exit(bad);
