// Baut aus docs/Datenschutz-Vorlage.md und docs/Privacy-Template.md (Quellen) die Klartext-Fassungen für den Knopf
// „Datenschutz-Vorlage einfügen“ (Verwaltung › Anmeldung einrichten › Texte): nur der Teil ab der Überschrift des
// eigentlichen Hinweises, ohne Markdown, weil die Anmeldeseite den Text als reinen Text zeigt.
// Der Knopf nimmt die Fassung in der Sprache der Oberfläche (englisch: DATENSCHUTZ_VORLAGE_EN).
//   node tools/datenschutz-vorlage.mjs            erzeugen
//   node tools/datenschutz-vorlage.mjs --pruefen  nur prüfen, ob public/ zu den Quellen passt (für „Prüfen“)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

// Dasselbe für das Impressum (⚙️ Einstellungen › Impressum › „Impressum-Vorlage einfügen“): public/impressum-vorlage.js
const GROUPS = [
  { out: 'public/datenschutz-vorlage.js', sources: [
    { src: 'docs/Datenschutz-Vorlage.md', start: '## Datenschutzhinweise zur Anmeldung', name: 'DATENSCHUTZ_VORLAGE' },
    { src: 'docs/Privacy-Template.md', start: '## Privacy notice for registration', name: 'DATENSCHUTZ_VORLAGE_EN' }] },
  { out: 'public/impressum-vorlage.js', sources: [
    // ohne die Überschrift: die Seite /impressum hat schon eine
    { src: 'docs/Impressum-Vorlage.md', start: '## Impressum', name: 'IMPRESSUM_VORLAGE', dropHead: true },
    { src: 'docs/Legal-Notice-Template.md', start: '## Legal notice', name: 'IMPRESSUM_VORLAGE_EN', dropHead: true }] },
];
const plainOf = ({ src, start, dropHead }) => {
  const md = readFileSync(src, 'utf8');
  if (!md.includes(start)) { console.error(src + ': Überschrift „' + start.slice(3) + '“ fehlt.'); process.exit(1); }
  const from = md.indexOf(start) + (dropHead ? start.length : 0);
  return md.slice(from).split('\n').map(l => l
    .replace(/^#{1,6}\s+/, '')         // Überschriften: nur der Text
    .replace(/\*\*([^*]+)\*\*/g, '$1') // fett
    .replace(/^- /, '• ')              // Aufzählung
    .trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
};
for (const { out: OUT, sources: SOURCES } of GROUPS) {
  const texts = SOURCES.map(s => ({ ...s, plain: plainOf(s) }));
  const out = '// ERZEUGT aus ' + SOURCES.map(s => s.src).join(' und ') + ' mit tools/datenschutz-vorlage.mjs – nicht von Hand ändern.\n' +
    texts.map(t => 'export const ' + t.name + ' = ' + JSON.stringify(t.plain) + ';\n').join('');
  const sizes = texts.map(t => t.plain.length).join(' + ');
  if (process.argv.includes('--pruefen')) {
    if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== out) { console.error(OUT + ' passt nicht zu den Vorlagen – bitte „node tools/datenschutz-vorlage.mjs“ ausführen.'); process.exit(1); }
    console.log(OUT + ' ist aktuell (' + sizes + ' Zeichen).');
  } else {
    writeFileSync(OUT, out);
    console.log(OUT + ' geschrieben (' + sizes + ' Zeichen).');
  }
}
