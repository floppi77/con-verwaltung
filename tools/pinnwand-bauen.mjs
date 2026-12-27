// Baut das Skript der Pinnwand aus client/pinnwand/:
//   - Kern (alle Dateien außer modul-*.js, Reihenfolge nach Dateinamen) → public/pinnwand.js, ein Block
//   - je Modul (modul-<datei>.js) → public/pinnwand-<datei>.js; das Modul meldet sich mit PinnwandModul.registrieren(…) an
//     und sieht nur den Kontext ctx (feste Schnittstelle). Der Kern lädt es erst nach bestätigtem Zugang und nur, wenn es an ist.
// PINNWAND_BUILD (Prüfsumme der Module) hängt an den Adressen der Module, damit der Browser nach einem Update die neuen holt.
//   node tools/pinnwand-bauen.mjs            erzeugen
//   node tools/pinnwand-bauen.mjs --pruefen  nur prüfen, ob public/ zu den Quellen passt (für „Prüfen“)
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const DIR = 'client/pinnwand', PUB = 'public';
const all = readdirSync(DIR).filter(f => f.endsWith('.js')).sort();
const core = all.filter(f => !f.startsWith('modul-')), mods = all.filter(f => f.startsWith('modul-'));
const src = f => readFileSync(join(DIR, f), 'utf8');
const HEAD = '// ERZEUGT aus client/pinnwand/ mit tools/pinnwand-bauen.mjs – nicht von Hand ändern.\n';

const modOut = mods.map(f => [PUB + '/pinnwand-' + f.slice(6), HEAD + "(() => {\n  'use strict';\n" + src(f).trimEnd() + '\n})();\n']);
const build = createHash('sha256').update(modOut.map(([, t]) => t).join('\n')).digest('hex').slice(0, 12);
const body = core.map(f => '\n  // ===== ' + f + ' =====\n' + src(f).replace(/^\/\/[^\n]*\n\/\/[^\n]*\n/, '').trimEnd()).join('\n');
const coreOut = HEAD + '// Spieltisch-Pinnwand (Kern): Oberfläche /c/<kürzel>, spricht über die Brücke con-api.js mit der Schnittstelle.\n' +
  "(() => {\n  'use strict';\n  const PINNWAND_BUILD = '" + build + "';\n" + body + '\n\n})();\n';
const outputs = [[PUB + '/pinnwand.js', coreOut], ...modOut];

if (process.argv.includes('--pruefen')) {
  const bad = outputs.filter(([p, t]) => !existsSync(p) || readFileSync(p, 'utf8') !== t).map(([p]) => p);
  const stale = readdirSync(PUB).filter(f => /^pinnwand-.+\.js$/.test(f) && !outputs.some(([p]) => p === PUB + '/' + f));
  if (bad.length || stale.length) {
    console.error('Pinnwand-Skript passt nicht zu ' + DIR + '/: ' + [...bad, ...stale.map(f => PUB + '/' + f + ' (übrig)')].join(', ') + ' – bitte „npm run build:pinnwand“ ausführen.');
    process.exit(1);
  }
  console.log('Pinnwand-Skript ist aktuell (Kern + ' + mods.length + ' Module, Build ' + build + ').');
} else {
  for (const [p, t] of outputs) writeFileSync(p, t);
  console.log('Pinnwand gebaut: Kern (' + core.join(', ') + ') + Module ' + mods.map(f => f.slice(6, -3)).join(', ') + ' · Build ' + build);
}
