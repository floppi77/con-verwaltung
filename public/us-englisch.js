// Amerikanische Schreibweise für die englischen Texte der App (Land „USA“). Das Wörterbuch (src/i18n/en.json) ist britisch.
// Geändert wird nur das Wörterbuch selbst, nie ein Text von Menschen: Namen, Con-Texte und Chats laufen hier nicht durch.
const WORDS = [ // i18n-ok: englische Wörter
  [/(\b(?:re)?organ)is(e|ed|es|er|ers|ing|ation|ations|ational)\b/gi, '$1iz$2'], [/(\brecogn|\bauthor|\bcustom|\bsummar|\bcategor|\bpersonal|\binitial|\bminim|\bmaxim|\bpriorit|\bsynchron|\bfinal|\bnormal|\boptim|\bspecial|\bapolog)is(e|ed|es|er|ers|ing|ation|ations)\b/gi, '$1iz$2'],
  [/\b(colo|favo|behavio|neighbo|hono|labo)ur/gi, '$1r'], [/\bprogramme(s?)\b/gi, m => m.replace(/me(s?)$/i, '$1')], [/\bcancell(ed|ing)\b/gi, 'cancel$1'], [/\bcentre(s?)\b/gi, m => m.replace(/re(s?)$/i, 'er$1')],
  [/\blicence(s?)\b/gi, m => m.replace(/ce(s?)$/i, 'se$1')], [/\bgrey\b/g, 'gray'], [/\bGrey\b/g, 'Gray'], [/\bpostcode\b/gi, 'ZIP code'], [/\b([Cc])heque(s?)\b/g, '$1heck$2'],
  [/\b([Pp])ackage holiday(s?)\b/g, (_, p, s) => (p === 'P' ? 'T' : 't') + 'ravel package' + s],
  [/\bthe tick\b/g, 'the check mark'], [/\b([Uu])ntick(ed|ing)?\b/g, '$1ncheck$2'], [/\bTick(ed|ing)?\b/g, 'Check$1'], [/\btick(ed|ing)?\b/g, 'check$1'],
];
// Platzhalter ({1}, {Con-Name}), Adressen und HTML-Marken bleiben, wie sie sind
const FIXED = /(\{[^}]*\}|https?:\/\/\S+|<[^>]*>|\/c\/\S*)/;
/** Einen englischen Text der App in amerikanische Schreibweise bringen. */
export const toUS = s => String(s).split(FIXED).map((x, i) => i % 2 ? x : WORDS.reduce((t, [re, to]) => t.replace(re, to), x)).join('');
/** Ganzes Wörterbuch umsetzen (Schlüssel bleiben deutsch). */
export const usDictionary = dict => Object.fromEntries(Object.entries(dict).map(([k, v]) => [k, toUS(v)]));
