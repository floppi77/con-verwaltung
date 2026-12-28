// Zahlungswege neben der Überweisung: PayPal, Wero, Karte über einen Zahlungslink und bis zu drei eigene (z. B. TWINT, Venmo, bar vor Ort).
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
/** Kartenzahlung: Zahlungslink eines Anbieters (Stripe, SumUp, Mollie …). Nur Stripe nimmt Betrag und Anmeldenummer im Link an, dort bleibt der Betrag änderbar
 *  (docs.stripe.com/payment-links/customize, …/url-parameters). Eigene Angaben des Veranstalters im Link bleiben stehen. */
export const cardFills = v => { const l = linkIn(v); return !!l && new URL(l).hostname === 'buy.stripe.com'; };
export function cardUrl(v, cents = 0, ref = '') {
  const l = linkIn(v); if (!l || !cardFills(l)) return l || '';
  const u = new URL(l); if (cents > 0) u.searchParams.set('prefilled_amount', String(cents));
  if (/^[A-Za-z0-9_-]{1,200}$/.test(ref)) u.searchParams.set('client_reference_id', ref);
  return u.href;
}
/** Eingeschaltete Wege in fester Reihenfolge. Wero gibt es nur in Euro. */
export const waysOn = (s, currency) => [s.payTransfer !== false && 'transfer', s.payPaypal === true && 'paypal', s.payWero === true && currency === 'EUR' && 'wero', s.payByCard === true && 'card', ...(s.payOther === true ? (s.otherWays || []).map(() => 'other') : [])].filter(Boolean);
/* ---------- Rabatt je Zahlungsweg (bewusst kein Aufschlag: meist verboten, siehe docs/Rechtsraeume.md) ---------- */
/** Schlüssel und Name aller eingeschalteten Wege. Eigene Wege heißen nach ihrem Namen – so bleibt die Wahl beim Umsortieren richtig. */
export const wayKeys = (s, currency) => waysOn({ ...s, payOther: false }, currency).map(k => ({ key: k, name: { transfer: 'Überweisung', paypal: 'PayPal', wero: 'Wero', card: 'Karte' }[k] }))
  .concat(s.payOther === true ? (s.otherWays || []).filter(w => String(w.name || '').trim()).map(w => ({ key: 'other:' + String(w.name).trim(), name: String(w.name).trim(), own: true })) : []);
/** Rabatt eines Wegs: { kind: 'percent' (Hundertstel Prozent, je Person) | 'fixed' (Cent, einmal je Anmeldung), amount: größer 0 } oder null. */
export function discountOf(s, key) {
  const a = key && s.wayDiscounts && Object.hasOwn(s.wayDiscounts, key) ? s.wayDiscounts[key] : null;
  return a && (a.kind === 'percent' || a.kind === 'fixed') && Number.isInteger(a.amount) && a.amount > 0 ? a : null;
}
/** Eingeschaltete Wege mit ihrem Rabatt; leer, wenn es für keinen einen gibt (dann muss niemand wählen). */
export const discountWays = (s, currency) => { const l = wayKeys(s, currency).map(w => ({ ...w, discount: discountOf(s, w.key) })); return l.some(w => w.discount) ? l : []; };
/**
 * Rabatt je Person in Cent (0 oder größer). sums: Preis je Person davor; free: zahlt nichts (Helfer).
 * Prozent rechnet je Person, ein fester Betrag gilt einmal je Anmeldung: Er verteilt sich nach dem Preis auf die Zahlenden (wichtig bei zwei Steuersätzen), nie unter 0.
 */
export function discountShares(a, sums, free = []) {
  if (!a) return sums.map(() => 0);
  if (a.kind === 'percent') return sums.map(x => Math.min(x, Math.floor((x * a.amount + 5000) / 10000)));
  const pay = sums.map((x, i) => (free[i] || x <= 0 ? 0 : x)), all = pay.reduce((n, x) => n + x, 0), off = Math.min(a.amount, all);
  let run = 0, done = 0;
  return pay.map(x => { run += x; const c = all ? Math.floor((2 * run * off + all) / (2 * all)) - done : 0; done += c; return c; });
}
/** Was am Rabatt nicht stimmt: [Regel des Felds, Satz]. */
export const discountProblems = (s, currency) => wayKeys(s, currency).flatMap(w => { const a = s.wayDiscounts?.[w.key]; if (!a) return [];
  if (!Number.isInteger(a.amount) || a.amount < 0) return [['discount:' + w.key, 'Rabatt: bitte eine Zahl eintragen, zum Beispiel 3 oder 2,50.']];
  return a.amount > (a.kind === 'percent' ? 5000 : 100000) ? [['discount:' + w.key, a.kind === 'percent' ? 'Rabatt: bitte höchstens 50 % eintragen.' : 'Rabatt: Der feste Betrag ist zu hoch.']] : []; });
/** Was an den Zahlungswegen nicht stimmt: [Feld, Satz, fehlt nur noch?] – Verwaltung und Server sagen dasselbe. */
export function wayProblems(s, currency) {
  const out = [], pay = String(s.paypalTo || '').trim(), wero = String(s.weroTo || '').trim(), link = String(s.weroLink || '').trim();
  if (s.payPaypal === true && !pay) out.push(['paypalTo', 'Bitte den PayPal.Me-Namen oder die PayPal-Adresse eintragen.', true]);
  else if (pay && !paypalIn(pay)) out.push(['paypalTo', 'PayPal: Bitte den PayPal.Me-Namen (nur Buchstaben und Ziffern) oder eine E-Mail-Adresse eintragen.']);
  if (s.payWero === true && currency === 'EUR' && !wero && !link) out.push(['weroTo', 'Bitte für Wero eine Handynummer, eine E-Mail-Adresse oder einen Zahlungslink eintragen.', true]);
  if (wero && weroIn(wero) === null) out.push(['weroTo', 'Wero: Bitte eine Handynummer (mit 0 oder + am Anfang) oder eine E-Mail-Adresse eintragen.']);
  if (link && linkIn(link) === null) out.push(['weroLink', 'Wero: Der Zahlungslink muss mit https:// beginnen.']);
  const card = String(s.cardLink || '').trim();
  if (s.payByCard === true && !card) out.push(['cardLink', 'Bitte den Zahlungslink für die Kartenzahlung eintragen.', true]);
  else if (card && linkIn(card) === null) out.push(['cardLink', 'Karte: Der Zahlungslink muss mit https:// beginnen.']);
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
