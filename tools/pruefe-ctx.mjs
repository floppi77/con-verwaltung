// Prüft: Jeder Name, den ein Pinnwand-Modul aus ctx liest, steht auch im Kontext CTX (client/pinnwand/90-start.js).
// Sonst ist er undefined und das Modul bricht ab (z. B. ein Kommentar, der versehentlich Getter verschluckt).
//   node tools/pruefe-ctx.mjs
import { readFileSync, readdirSync } from 'node:fs';

const DIR = 'client/pinnwand/';
const start = readFileSync(DIR + '90-start.js', 'utf8');
const i = start.indexOf('const CTX = Object.freeze({');
const block = start.slice(i, start.indexOf('});', i)).split('\n').map(l => l.replace(/\/\/.*$/, '')).join('\n'); // Kommentare zählen nicht
const keys = new Set([...block.matchAll(/(?:get\s+)?([A-Za-z_$][\w$]*)\s*(?=\(|:|,|\n)/g)].map(m => m[1]));
let bad = 0;
for (const f of readdirSync(DIR).filter(f => f.startsWith('modul-'))) {
  const src = readFileSync(DIR + f, 'utf8');
  const used = new Set([...src.matchAll(/\bctx\.([A-Za-z_$][\w$]*)/g)].map(m => m[1]));
  for (const m of src.matchAll(/const\s*\{([^}]*)\}\s*=\s*ctx\b/g)) m[1].split(',').map(x => x.trim().split(':')[0].trim()).filter(Boolean).forEach(x => used.add(x));
  const miss = [...used].filter(x => !keys.has(x));
  if (miss.length) { bad++; console.error(f + ': nicht im Pinnwand-Kontext (CTX): ' + miss.join(', ')); }
}
if (bad) process.exit(1);
console.log('Pinnwand-Kontext: alle Modul-Zugriffe vorhanden.');
