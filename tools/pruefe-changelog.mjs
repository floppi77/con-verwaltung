// CHANGELOG.md (Deutsch) und CHANGELOG.en.md (Englisch) müssen zusammenpassen: gleiche Versionen und Tage, gleiche Abschnitte, gleich viele Punkte, kurz gehalten.
import fs from 'node:fs';
const KIND = { Neu: 'New', Behoben: 'Fixed', 'Geschlossene Sicherheitslücken': 'Security fixes', Sonstiges: 'Other' }, MAX = 200;
const MON = { Januar: 'January', Februar: 'February', März: 'March', April: 'April', Mai: 'May', Juni: 'June', Juli: 'July', August: 'August', September: 'September', Oktober: 'October', November: 'November', Dezember: 'December' };
const bad = [], read = f => {
  const out = [], lines = fs.readFileSync(f, 'utf8').split('\n'); let v, s;
  for (const [i, l] of lines.entries()) {
    const at = f + ':' + (i + 1) + ' ';
    if (l.startsWith('## ')) { if (v && lines[i - 2] !== '<br>') bad.push(at + 'vor der Version fehlt die Zeile „<br>“ (Abstand)'); out.push(v = { head: l.slice(3), at, parts: [] }); s = null; }
    else if (l.startsWith('### ')) { if (v) v.parts.push(s = { name: l.slice(4), n: 0 }); }
    else if (/^\s*[-*] /.test(l)) { if (!s) bad.push(at + 'Punkt ohne Abschnitt'); else s.n++; if (/^\s/.test(l)) bad.push(at + 'eingerückter Unterpunkt'); if (l.length > MAX) bad.push(at + l.length + ' Zeichen, höchstens ' + MAX); }
    else if (v && l.trim() && l !== '<br>') bad.push(at + 'Text außerhalb der Punkte: ' + l.slice(0, 60));
  }
  return out;
};
const de = read('CHANGELOG.md'), en = read('CHANGELOG.en.md'), { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
if (de[0]?.head.split(' ')[0] !== version) bad.push('Oberste Version im Changelog ist ' + de[0]?.head + ', in package.json steht ' + version);
if (de.length !== en.length) bad.push('Deutsch ' + de.length + ' Versionen, Englisch ' + en.length);
for (const [i, d] of de.entries()) {
  const e = en[i], m = /^(\d+\.\d+\.\d+) – (\d+)\. (\S+) (\d{4})$/.exec(d.head); if (!m) { bad.push(d.at + 'Überschrift nicht wie „1.2.3 – 4. Dezember 2026“: ' + d.head); continue; }
  if (!e) break;
  if (e.head !== `${m[1]} – ${m[2]} ${MON[m[3]]} ${m[4]}`) { bad.push(e.at + '„' + e.head + '“ passt nicht zu „' + d.head + '“'); continue; }
  const want = d.parts.map(p => (KIND[p.name] || '?' + p.name) + ' ' + p.n).join(', '), is = e.parts.map(p => p.name + ' ' + p.n).join(', ');
  if (want !== is) bad.push(e.at + m[1] + ': Deutsch hat ' + want + '; Englisch hat ' + is); if (!d.parts.length || d.parts.some(p => !p.n)) bad.push(d.at + m[1] + ': leerer Abschnitt');
}
if (bad.length) { console.error('Changelog:\n' + bad.slice(0, 40).join('\n')); process.exit(1); }
