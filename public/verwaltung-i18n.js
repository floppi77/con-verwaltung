// Übersetzen beim Zusammenbauen (Verwaltung): T('Text') für feste Texte, tf('… {*} …', wert, …) für Sätze mit Angaben.
// Eingaben von Menschen (Namen, Kommentare, Titel …) gehen nie hindurch – sie stehen nur als Wert in tf().
// Gleiche Schnittstelle wie in der Pinnwand (public/i18n.js: CV.T / CV.tf); ohne i18n.js bleibt der deutsche Text.
export const T = s => (window.CV && window.CV.T ? window.CV.T(s) : s);
export const tf = (tpl, ...args) => {
  if (window.CV && window.CV.tf) return window.CV.tf(tpl, ...args);
  let i = 0; return String(tpl).replace(/\{(\d+|\*)\}/g, (_, n) => String(args[n === '*' ? i++ : Number(n) - 1] ?? ''));
};
/** Zahl + Wort in Einzahl/Mehrzahl, z. B. pluralT(3, 'Person', 'Personen') → „3 Personen“ / „3 people“ (Wort klein mitten im Satz). */
export const pluralT = (n, one, many) => {
  const w = Number(n) === 1 ? one : many;
  let x = window.CV && window.CV.t ? window.CV.t(w) : w;
  if (/^\p{Lu}/u.test(w) && /^\p{Lu}\p{Ll}/u.test(x) && window.CV?.lang === 'en') x = x.charAt(0).toLowerCase() + x.slice(1);
  return n + ' ' + x;
};
/** Uhrzeiten im Text in 12-Stunden-Schreibweise, wenn so eingestellt (nur Anzeige). */
export const clk = s => (window.CV && window.CV.clock ? window.CV.clock(s) : s);
