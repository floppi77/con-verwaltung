// Wegangaben in Hinweisen („Anmeldung einrichten › Texte“) anklickbar machen. Rein: Text und Wege hinein, Stücke heraus.

/** paths: [[Text des Wegs, Ziel], …]. Ergebnis: Liste aus Texten und { text, href }. Der längste passende Weg gewinnt, Groß und klein ist egal. */
export function splitPaths(text, paths) {
  if (!String(text ?? '').includes('›')) return [String(text ?? '')];
  const s = String(text ?? ''), low = s.toLowerCase(), list = paths.filter(([p]) => p).map(([p, h]) => [p.toLowerCase(), h]).sort((a, b) => b[0].length - a[0].length), out = [];
  let rest = 0, i = 0;
  const word = c => !!c && /[\p{L}\p{N}]/u.test(c);
  while (i < s.length) {
    const hit = word(s[i - 1]) ? null : list.find(([p]) => low.startsWith(p, i) && !word(s[i + p.length]));
    if (!hit) { i++; continue; }
    if (i > rest) out.push(s.slice(rest, i));
    out.push({ text: s.slice(i, i + hit[0].length), href: hit[1] });
    rest = i += hit[0].length;
  }
  if (rest < s.length) out.push(s.slice(rest));
  return out;
}
