// Baut aus docs/Datenschutz-Vorlage.md (Quelle) die Klartext-Fassung für den Knopf „Datenschutz-Vorlage einfügen“
// (Verwaltung › Anmeldung einrichten › Texte): nur der Teil ab „Datenschutzhinweise zur Anmeldung“, ohne Markdown,
// weil die Anmeldeseite den Text als reinen Text zeigt.
//   node tools/datenschutz-vorlage.mjs            erzeugen
//   node tools/datenschutz-vorlage.mjs --pruefen  nur prüfen, ob public/ zur Quelle passt (für „Prüfen“)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const SRC = 'docs/Datenschutz-Vorlage.md', OUT = 'public/datenschutz-vorlage.js', START = '## Datenschutzhinweise zur Anmeldung';
const md = readFileSync(SRC, 'utf8');
if (!md.includes(START)) { console.error(SRC + ': Überschrift „' + START.slice(3) + '“ fehlt.'); process.exit(1); }
const plain = md.slice(md.indexOf(START)).split('\n').map(l => l
  .replace(/^#{1,6}\s+/, '')         // Überschriften: nur der Text
  .replace(/\*\*([^*]+)\*\*/g, '$1') // fett
  .replace(/^- /, '• ')              // Aufzählung
  .trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
const out = '// ERZEUGT aus ' + SRC + ' mit tools/datenschutz-vorlage.mjs – nicht von Hand ändern.\n' +
  'export const DATENSCHUTZ_VORLAGE = ' + JSON.stringify(plain) + ';\n';

if (process.argv.includes('--pruefen')) {
  if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== out) { console.error(OUT + ' passt nicht zu ' + SRC + ' – bitte „node tools/datenschutz-vorlage.mjs“ ausführen.'); process.exit(1); }
  console.log('Datenschutz-Vorlage ist aktuell (' + plain.length + ' Zeichen).');
} else {
  writeFileSync(OUT, out);
  console.log(OUT + ' geschrieben (' + plain.length + ' Zeichen).');
}
