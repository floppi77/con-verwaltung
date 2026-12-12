// Baut aus docs/Datenschutz-Vorlage.md und docs/Privacy-Template.md (Quellen) die Klartext-Fassungen für den Knopf
// „Datenschutz-Vorlage einfügen“ (Verwaltung › Anmeldung einrichten › Texte): nur der Teil ab der Überschrift des
// eigentlichen Hinweises, ohne Markdown, weil die Anmeldeseite den Text als reinen Text zeigt.
// Der Knopf nimmt die Fassung in der Sprache der Oberfläche (englisch: DATENSCHUTZ_VORLAGE_EN).
//   node tools/datenschutz-vorlage.mjs            erzeugen
//   node tools/datenschutz-vorlage.mjs --pruefen  nur prüfen, ob public/ zu den Quellen passt (für „Prüfen“)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = 'public/datenschutz-vorlage.js';
const SOURCES = [
  { src: 'docs/Datenschutz-Vorlage.md', start: '## Datenschutzhinweise zur Anmeldung', name: 'DATENSCHUTZ_VORLAGE' },
  { src: 'docs/Privacy-Template.md', start: '## Privacy notice for registration', name: 'DATENSCHUTZ_VORLAGE_EN' },
];
const plainOf = ({ src, start }) => {
  const md = readFileSync(src, 'utf8');
  if (!md.includes(start)) { console.error(src + ': Überschrift „' + start.slice(3) + '“ fehlt.'); process.exit(1); }
  return md.slice(md.indexOf(start)).split('\n').map(l => l
    .replace(/^#{1,6}\s+/, '')         // Überschriften: nur der Text
    .replace(/\*\*([^*]+)\*\*/g, '$1') // fett
    .replace(/^- /, '• ')              // Aufzählung
    .trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
};
const texts = SOURCES.map(s => ({ ...s, plain: plainOf(s) }));
const out = '// ERZEUGT aus ' + SOURCES.map(s => s.src).join(' und ') + ' mit tools/datenschutz-vorlage.mjs – nicht von Hand ändern.\n' +
  texts.map(t => 'export const ' + t.name + ' = ' + JSON.stringify(t.plain) + ';\n').join('');

const sizes = texts.map(t => t.plain.length).join(' + ');
if (process.argv.includes('--pruefen')) {
  if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== out) { console.error(OUT + ' passt nicht zu den Vorlagen – bitte „node tools/datenschutz-vorlage.mjs“ ausführen.'); process.exit(1); }
  console.log('Datenschutz-Vorlagen sind aktuell (' + sizes + ' Zeichen).');
} else {
  writeFileSync(OUT, out);
  console.log(OUT + ' geschrieben (' + sizes + ' Zeichen).');
}
