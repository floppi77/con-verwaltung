// Essenszeiten von–bis: Gespeichert wird ein Text („12:00–13:30“, so lesen ihn Pinnwand, „Mein Plan“ und Kalender),
// eingegeben wird er im Essensplan über zwei Zeitfelder. „–13:30“ = nur das Ende steht schon da (wird so nicht gespeichert).
const TIME = /(\d{1,2})(?:[:.](\d{2}))?(?:\s*Uhr)?(?:\s*([ap])\.?\s?m\.?)?/.source, SEP = /\s*(?:–|-|bis|to)\s*/.source;
const SPAN = new RegExp('^' + TIME + '(?:' + SEP + TIME + ')?$', 'i'), END = new RegExp('^' + SEP + TIME + '$', 'i');
const clock = (h, m, ap) => {
  let n = Number(h); if (ap) n = ap.toLowerCase() === 'p' ? (n % 12) + 12 : n % 12;
  return n > 23 || Number(m || 0) > 59 ? null : String(n).padStart(2, '0') + ':' + (m || '00');
};
/** Text → { from, to } („HH:MM“ oder leer); null, wenn der Text keine Uhrzeit ist (z. B. „nach dem Turnier“). */
export function splitSpan(text) {
  const s = String(text ?? '').trim(); if (!s) return { from: '', to: '' };
  let m = s.match(END); if (m) { const to = clock(m[1], m[2], m[3]); return to ? { from: '', to } : null; }
  m = s.match(SPAN); if (!m) return null;
  const to = m[4] ? clock(m[4], m[5], m[6]) : '';
  let from = clock(m[1], m[2], m[3]);
  if (from && to && !m[3] && m[6] && Number(m[1]) < 12) { const pm = clock(m[1], m[2], m[6]); if (pm && pm <= to) from = pm; } // „6:00–7:30 PM“: gilt für beide
  return from === null || to === null ? null : { from, to };
}
export const joinSpan = (from, to) => (to ? from + '–' + to : from);
/** Was an einer Angabe noch nicht stimmt: 'from' = Beginn fehlt, 'order' = Ende liegt nicht nach dem Beginn, sonst ''. */
export function spanError(text) {
  const s = splitSpan(text); if (!s || !s.to) return '';
  return !s.from ? 'from' : s.to <= s.from ? 'order' : '';
}
