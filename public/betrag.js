/* Beträge aus Eingabefeldern: „12“, „12,50“, „12.50“, „1.000,50“ und „1,000.50“ → ganze Cent. Reine Funktion, geprüft in test/betrag.test.ts. */
/** '' → 0, nicht eindeutig oder ungültig → null. digits: höchstens so viele Stellen vor dem Komma. Drei Ziffern nach einem einzelnen Trennzeichen
 *  („1.000“) gelten nur dann als Tausender, wenn das in der eingestellten Sprache so üblich ist – sonst lieber nachfragen als falsch buchen. */
export function centsIn(value, { digits = 5, lang = 'de', symbol = '' } = {}) {
  let t = String(value ?? '').replace(/[\s\u00a0\u202f]/g, ''); if (symbol) t = t.replace(symbol, '');
  if (!t) return 0;
  const [thousand, point] = lang === 'en' ? [',', '.'] : ['.', ','], e = c => '\\' + c; // i18n-ok: Zeichen
  for (const [k, p] of [[thousand, point], [point, thousand]]) {
    const m = new RegExp('^(\\d{1,3}(?:' + e(k) + '\\d{3})+)(?:' + e(p) + '(\\d{1,2}))?$').exec(t);
    if (m && (k === thousand || m[2] !== undefined)) { t = m[1].split(k).join('') + (m[2] ? ',' + m[2] : ''); break; }
  }
  const m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(t);
  if (!m || m[1].replace(/^0+(?=\d)/, '').length > digits) return null;
  return Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0'));
}
