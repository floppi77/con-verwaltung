// Baut aus docs/Datenschutz-Vorlage.md und docs/Privacy-Template.md (Quellen) die Klartext-Fassungen für den Knopf
// „Datenschutz-Vorlage einfügen“ (Verwaltung › Anmeldung einrichten › Texte): nur der Teil ab der Überschrift des
// eigentlichen Hinweises, ohne Markdown, weil die Anmeldeseite den Text als reinen Text zeigt.
// Der Knopf nimmt die Fassung in der Sprache der Oberfläche (englisch: DATENSCHUTZ_VORLAGE_EN).
//   node tools/datenschutz-vorlage.mjs            erzeugen
//   node tools/datenschutz-vorlage.mjs --pruefen  nur prüfen, ob public/ zu den Quellen passt (für „Prüfen“)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { DATENSCHUTZ, DATENSCHUTZ_US, IMPRESSUM } from './vorlagen-land.mjs';

// Dasselbe für das Impressum (⚙️ Einstellungen › Impressum › „Impressum-Vorlage einfügen“): public/impressum-vorlage.js
const GROUPS = [
  { out: 'public/datenschutz-vorlage.js', land: 'datenschutz', sources: [
    { src: 'docs/Datenschutz-Vorlage.md', start: '## Datenschutzhinweise zur Anmeldung', name: 'DATENSCHUTZ_VORLAGE' },
    { src: 'docs/Privacy-Template.md', start: '## Privacy notice for registration', name: 'DATENSCHUTZ_VORLAGE_EN' }] },
  { out: 'public/impressum-vorlage.js', land: 'impressum', sources: [
    // ohne die Überschrift: die Seite /impressum hat schon eine
    { src: 'docs/Impressum-Vorlage.md', start: '## Impressum', name: 'IMPRESSUM_VORLAGE', dropHead: true },
    { src: 'docs/Legal-Notice-Template.md', start: '## Legal notice', name: 'IMPRESSUM_VORLAGE_EN', dropHead: true }] },
];
const plain = md => md.split('\n').map(l => l
  .replace(/^#{1,6}\s+/, '')         // Überschriften: nur der Text
  .replace(/\*\*([^*]+)\*\*/g, '$1') // fett
  .replace(/^- /, '• ')              // Aufzählung
  .trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
const rawOf = ({ src, start, dropHead }) => {
  const md = readFileSync(src, 'utf8');
  if (!md.includes(start)) { console.error(src + ': Überschrift „' + start.slice(3) + '“ fehlt.'); process.exit(1); }
  return md.slice(md.indexOf(start) + (dropHead ? start.length : 0));
};
const plainOf = s => plain(rawOf(s));
/** Fassung eines Landes: Grundfassung mit Ersetzungen. Jede Stelle muss vorkommen, sonst passt die Regel nicht mehr zur Grundfassung. */
function derive(md, rules, label) {
  for (const [from, to] of rules) {
    if (typeof from === 'string') {
      if (!md.includes(from)) { console.error('Vorlage ' + label + ': Stelle fehlt in der Grundfassung: ' + from.slice(0, 80)); process.exit(1); }
      md = md.replace(from, () => to);
    } else {
      const a = md.indexOf(from.from), b = md.indexOf(from.to);
      if (a < 0 || b < a) { console.error('Vorlage ' + label + ': Abschnitt fehlt: ' + from.from); process.exit(1); }
      md = md.slice(0, a) + to + md.slice(b);
    }
  }
  return plain(md);
}
/** {AT: {de, en}, …} – die Schweiz schreibt „ss“ statt „ß“. */
function landTexts(which) {
  const out = {};
  if (which === 'impressum') for (const [c, t] of Object.entries(IMPRESSUM)) out[c] = Object.fromEntries(Object.entries(t).map(([l, x]) => [l, c === 'CH' ? x.replaceAll('ß', 'ss') : x]));
  else {
    const [de, en] = GROUPS[0].sources.map(rawOf);
    for (const [c, r] of Object.entries(DATENSCHUTZ)) {
      out[c] = {};
      if (r.de) out[c].de = c === 'CH' ? derive(de, r.de, c + ' de').replaceAll('ß', 'ss') : derive(de, r.de, c + ' de');
      out[c].en = derive(en, r.en, c + ' en');
    }
    out.US = { en: DATENSCHUTZ_US };
  }
  return out;
}
for (const { out: OUT, sources: SOURCES, land } of GROUPS) {
  const texts = SOURCES.map(s => ({ ...s, plain: plainOf(s) }));
  const out = '// ERZEUGT aus ' + SOURCES.map(s => s.src).join(', ') + ' und tools/vorlagen-land.mjs mit tools/datenschutz-vorlage.mjs – nicht von Hand ändern.\n' +
    texts.map(t => 'export const ' + t.name + ' = ' + JSON.stringify(t.plain) + ';\n').join('') +
    '/** Fassungen je Land (Einstellungen › Land & Recht); ohne deutsche Fassung gilt die englische. */\nexport const VORLAGEN_LAND = ' + JSON.stringify(landTexts(land)) + ';\n';
  const sizes = texts.map(t => t.plain.length).join(' + ');
  if (process.argv.includes('--pruefen')) {
    if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== out) { console.error(OUT + ' passt nicht zu den Vorlagen – bitte „node tools/datenschutz-vorlage.mjs“ ausführen.'); process.exit(1); }
    console.log(OUT + ' ist aktuell (' + sizes + ' Zeichen).');
  } else {
    writeFileSync(OUT, out);
    console.log(OUT + ' geschrieben (' + sizes + ' Zeichen).');
  }
}
