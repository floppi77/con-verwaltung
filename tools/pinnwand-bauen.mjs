// Fügt die Teile der Pinnwand (client/pinnwand/*.js, je Modul eine Datei) zu public/pinnwand.js zusammen –
// ein Block mit gemeinsamem Gültigkeitsbereich, Reihenfolge nach Dateinamen (00-kern … 90-start).
// Ein Bauschritt statt mehrerer <script>-Dateien, damit zwischen den Teilen nichts dazwischenkommt (Netzwerkantworten).
//   node tools/pinnwand-bauen.mjs            erzeugen
//   node tools/pinnwand-bauen.mjs --pruefen  nur prüfen, ob public/pinnwand.js zu den Teilen passt (für „Prüfen“)
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'client/pinnwand', OUT = 'public/pinnwand.js';
const files = readdirSync(DIR).filter(f => f.endsWith('.js')).sort();
const body = files.map(f => '\n  // ===== ' + f + ' =====\n' + readFileSync(join(DIR, f), 'utf8').replace(/^\/\/[^\n]*\n\/\/[^\n]*\n/, '').trimEnd()).join('\n');
const out = '// ERZEUGT aus client/pinnwand/*.js mit tools/pinnwand-bauen.mjs – nicht von Hand ändern.\n' +
  '// Spieltisch-Pinnwand: Oberfläche (/c/<kürzel>), spricht über die Brücke con-api.js mit der Schnittstelle.\n' +
  "(() => {\n  'use strict';\n" + body + '\n\n})();\n';
if (process.argv.includes('--pruefen')) {
  if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== out) { console.error(OUT + ' passt nicht zu ' + DIR + '/ – bitte „npm run build:pinnwand“ ausführen.'); process.exit(1); }
  console.log(OUT + ' ist aktuell (' + files.length + ' Teile).');
} else { writeFileSync(OUT, out); console.log(OUT + ' erzeugt aus ' + files.length + ' Teilen: ' + files.join(', ')); }
