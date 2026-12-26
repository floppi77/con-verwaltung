// Übersetzen beim Zusammenbauen (Verwaltung): T('Text') für feste Texte, tf('… {*} …', wert, …) für Sätze mit Angaben.
// Eingaben von Menschen (Namen, Kommentare, Titel …) gehen nie hindurch – sie stehen nur als Wert in tf().
// Gleiche Schnittstelle wie in der Pinnwand (public/i18n.js: CV.T / CV.tf); ohne i18n.js bleibt der deutsche Text.
import { landOf } from './laender.js';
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
/** Schon übersetztes Wort mitten im Satz: englisch klein („waiting list since …“), deutsch bleibt das Hauptwort groß. */
export const midT = x => (window.CV?.lang === 'en' ? x.charAt(0).toLowerCase() + x.slice(1) : x);
/** Uhrzeiten im Text in 12-Stunden-Schreibweise, wenn so eingestellt (nur Anzeige). */
export const clk = s => (window.CV && window.CV.clock ? window.CV.clock(s) : s);
/** Für Suchfelder: „Mueller“ findet „Müller“, „Sean“ findet „Seán“, „Strasse“ findet „Straße“. */
export const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/([aou])e/g, '$1');
const escHtml = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Fertiges HTML als Wert für tH() – wird dort nicht noch einmal maskiert. */
export const raw = html => ({ html: String(html) });
/** Tags, die einen Satz begrenzen (alles andere – <b>, <i>, <br> … – bleibt mitten im Satz und gehört zum Text). */
const BLOCK = /(<\/?(?:div|p|h[1-6]|li|ul|ol|table|thead|tbody|tr|td|th|span|main|footer|header|section|button|a|img|script|style)\b[^>]*>)/i;
/**
 * Übersetzt ein festes HTML-Stück (Druckseiten): Jeder Satz zwischen Block-Tags geht als Ganzes durch T() bzw. tf() –
 * Hervorhebungen wie <b>…</b> stehen im Schlüssel, so lässt sich die Wortstellung im Englischen anpassen.
 * {*} im Text füllt die Werte aus args der Reihe nach; Werte werden maskiert (außer raw(…)) und nie übersetzt –
 * so bleiben Namen und andere Eingaben von Menschen unberührt.
 * Beispiel: tH('<p>Mit {*} und <b>PIN</b> geht es.</p>', name)
 */
export function tH(html, ...args) {
  let n = 0;
  const S = String.fromCharCode(0xE000), E = String.fromCharCode(0xE001), TOKEN = new RegExp(S + '(\\d+)' + E, 'g');
  return String(html).split(BLOCK).map((seg, idx) => {
    if (idx % 2 === 1 || !seg) return seg;
    const k = (seg.match(/\{\*\}/g) || []).length, mine = args.slice(n, n + k).map((_, j) => S + (n + j) + E);
    n += k;
    // Stücke ohne Wörter (nur Platzhalter, Zahlen, Zeichen): nichts zu übersetzen, Werte direkt einsetzen
    const done = !/[A-Za-zÄÖÜäöüß]{2}/.test(seg.replace(/\{\*\}/g, ''))
      ? seg.replace(/\{\*\}/g, () => mine.shift())
      : (k ? tf(seg.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' '), ...mine) : T(seg.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' '))).replace(/&(?!(?:amp|lt|gt|quot|#\d+);)/g, '&amp;');
    return done.replace(TOKEN, (_, i) => { const v = args[Number(i)]; return v && typeof v === 'object' && 'html' in v ? v.html : escHtml(v); });
  }).join('');
}
/** Sprache des Druckfensters (<html lang>). */
export const htmlLang = () => (window.CV && window.CV.lang === 'en' ? 'en' : 'de');
/** Papier zum Drucken: US Letter in den USA, sonst A4 (Maße in mm, hochkant). */
export const PAPER = landOf(globalThis.window?.CV_LAND).paper === 'Letter' ? { size: 'Letter', w: 216, h: 279 } : { size: 'A4', w: 210, h: 297 };
/** Kopfleiste der einfachen Druckseiten (Knopf wird beim Drucken ausgeblendet). */
export const printBar = () => tH('<div class="noprint"><script src="/druckseite.js" defer></script><button data-drucken>Drucken / als PDF sichern</button></div>');
/**
 * Fußzeile der Druckseiten als CSS (@page): links „Con · Titel · Stand …“, rechts „Seite x von y“ – beides in der Sprache der Oberfläche.
 * left: fertiger Text für links (schon übersetzt).
 */
export function pageFootCss(left) {
  const parts = tf('Seite {*} von {*}', '\u0001', '\u0002').split(/\u0001|\u0002/); // z. B. „Seite “, „ von “, „“
  const right = [JSON.stringify(parts[0]), 'counter(page)', JSON.stringify(parts[1]), 'counter(pages)', ...(parts[2] ? [JSON.stringify(parts[2])] : [])].join(' '); // i18n-ok: CSS
  return '@bottom-left{content:' + JSON.stringify(left).replace(/</g, '\\3c ') + ';font:8pt system-ui,sans-serif;color:#555}@bottom-right{content:' + right + ';font:8pt system-ui,sans-serif;color:#555}'; // i18n-ok: CSS
}
