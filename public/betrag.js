/* Beträge aus Eingabefeldern: „12“, „12,50“, „12.50“, „1.000,50“ und „1,000.50“ → ganze Cent. Reine Funktion, geprüft in test/betrag.test.ts. */
/** '' → 0, nicht eindeutig oder ungültig → null. digits: höchstens so viele Stellen vor dem Komma. Drei Ziffern nach einem einzelnen Trennzeichen
 *  („1.000“) gelten nur dann als Tausender, wenn das in der eingestellten Sprache so üblich ist – sonst lieber nachfragen als falsch buchen. „0.125“ ist nie ein Tausender. */
export function centsIn(value, { digits = 5, lang = 'de', symbol = '' } = {}) {
  let t = String(value ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ').trim();
  if (!t) return 0;
  if (symbol && t.startsWith(symbol)) t = t.slice(symbol.length).trim(); else if (symbol && t.endsWith(symbol)) t = t.slice(0, -symbol.length).trim(); // nur am Rand, nie zwischen den Ziffern
  if (t.includes(' ')) { if (!/^[1-9]\d{0,2}(?: \d{3})+(?:[.,]\d{1,2})?$/.test(t)) return null; t = t.replaceAll(' ', ''); } // Leerzeichen nur als Tausenderzeichen
  const [thousand, point] = lang === 'en' ? [',', '.'] : ['.', ','], e = c => '\\' + c; // i18n-ok: Zeichen
  for (const [k, p] of [[thousand, point], [point, thousand]]) {
    const m = new RegExp('^([1-9]\\d{0,2}(?:' + e(k) + '\\d{3})+)(?:' + e(p) + '(\\d{1,2}))?$').exec(t);
    if (m && (k === thousand || m[2] !== undefined)) { t = m[1].split(k).join('') + (m[2] ? ',' + m[2] : ''); break; }
  }
  const m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(t);
  if (!m || m[1].replace(/^0+(?=\d)/, '').length > digits) return null;
  return Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0'));
}
