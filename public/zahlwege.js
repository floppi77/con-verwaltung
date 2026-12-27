// Zahlungswege neben der Überweisung: PayPal, Wero und bis zu drei eigene (z. B. TWINT, Venmo, bar vor Ort).
// Gemeinsame Regeln für Verwaltung und Server. Die App bucht nichts und überträgt nichts an die Anbieter: Es sind nur Links und Angaben zum Kopieren.
const MAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
export const OTHER_MAX = 3;
/** PayPal: PayPal.Me-Name (auch als ganzer Link) oder E-Mail-Adresse; null = passt nicht. Namen: höchstens 20 Buchstaben und Ziffern (Vorgabe von PayPal). */
export function paypalIn(v) {
  const t = String(v || '').trim();
  if (MAIL.test(t) && t.length <= 200) return { name: '', mail: t };
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:paypal\.me|paypal\.com\/(?:[a-z]{2}\/)?paypalme)\/([A-Za-z0-9]{1,20})(?:\/[\d.,]*[A-Za-z]{0,3})?\/?(?:\?.*)?$/i.exec(t) || /^@?([A-Za-z0-9]{1,20})$/.exec(t);
  return m ? { name: m[1], mail: '' } : null;
}
/** Link mit Betrag und Währung, z. B. https://paypal.me/Verein/42.50EUR – nur ganze Cent, ohne Kommarechnung. */
export const paypalLink = (name, cents = 0, currency = '') => 'https://paypal.me/' + name + (cents > 0 ? '/' + Math.floor(cents / 100) + '.' + String(cents % 100).padStart(2, '0') + currency : '');
/** Wero: Handynummer oder E-Mail-Adresse, unter der das Konto bei Wero angemeldet ist; null = passt nicht. */
export function weroIn(v) {
  const t = String(v || '').replace(/\s+/g, ' ').trim(), n = t.replace(/\D/g, '');
  if (MAIL.test(t) && t.length <= 200) return t;
  return /^(\+|0)[\d ()/.-]+$/.test(t) && n.length >= 8 && n.length <= 15 ? t : null;
}
/** Nur https-Adressen ohne Zugangsdaten; null = passt nicht. */
export function linkIn(v) {
  const t = String(v || '').trim();
  if (!/^https:\/\/[^\s<>"]+$/i.test(t) || t.length > 300) return null;
  try { const u = new URL(t); return u.protocol === 'https:' && !u.username && !u.password && u.hostname.includes('.') ? u.href : null; } catch { return null; }
}
/** Eingeschaltete Wege in fester Reihenfolge. Wero gibt es nur in Euro. */
export const waysOn = (s, currency) => [s.payTransfer !== false && 'transfer', s.payPaypal === true && 'paypal', s.payWero === true && currency === 'EUR' && 'wero', ...(s.payOther === true ? (s.otherWays || []).map(() => 'other') : [])].filter(Boolean);
/** Was an den Zahlungswegen nicht stimmt: [Feld, Satz, fehlt nur noch?] – Verwaltung und Server sagen dasselbe. */
export function wayProblems(s, currency) {
  const out = [], pay = String(s.paypalTo || '').trim(), wero = String(s.weroTo || '').trim(), link = String(s.weroLink || '').trim();
  if (s.payPaypal === true && !pay) out.push(['paypalTo', 'Bitte den PayPal.Me-Namen oder die PayPal-Adresse eintragen.', true]);
  else if (pay && !paypalIn(pay)) out.push(['paypalTo', 'PayPal: Bitte den PayPal.Me-Namen (nur Buchstaben und Ziffern) oder eine E-Mail-Adresse eintragen.']);
  if (s.payWero === true && currency === 'EUR' && !wero && !link) out.push(['weroTo', 'Bitte für Wero eine Handynummer, eine E-Mail-Adresse oder einen Zahlungslink eintragen.', true]);
  if (wero && weroIn(wero) === null) out.push(['weroTo', 'Wero: Bitte eine Handynummer (mit 0 oder + am Anfang) oder eine E-Mail-Adresse eintragen.']);
  if (link && linkIn(link) === null) out.push(['weroLink', 'Wero: Der Zahlungslink muss mit https:// beginnen.']);
  if (s.payOther === true) {
    if (!(s.otherWays || []).length) out.push(['otherWays', 'Bitte den weiteren Zahlungsweg eintragen.', true]);
    (s.otherWays || []).forEach((w, i) => {
      if (!String(w.name || '').trim()) out.push(['other:' + i + ':name', 'Bitte einen Namen für den Zahlungsweg eintragen.', true]);
      else if (!String(w.info || '').trim()) out.push(['other:' + i + ':info', 'Bitte angeben, wie das Bezahlen auf diesem Weg geht.', true]);
    });
  }
  if (!waysOn(s, currency).length) out.push(['payTransfer', 'Bitte mindestens einen Zahlungsweg anbieten.']);
  return out;
}
