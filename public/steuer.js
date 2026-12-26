// Steuer, die auf den Preis aufgeschlagen wird (USA: Sales Tax). Von Server und Browser gemeinsam genutzt, ohne DOM.
// Überall sonst sind Preise Endpreise, dort kommt nie etwas dazu.
/** Steuersatz aus einer Eingabe: 0 bis 25 %, höchstens vier Nachkommastellen; null = ungültig. */
export function taxRateIn(v) {
  const t = String(v ?? '').trim().replace(',', '.').replace(/\s*%$/, '');
  if (!t) return 0;
  return /^\d{1,2}(\.\d{1,4})?$/.test(t) && Number(t) <= 25 ? Number(t) : null;
}
/** Steuer auf einen Betrag in Cent, kaufmännisch gerundet. Gerechnet wird mit ganzen Zahlen (Satz in Zehntausendsteln). */
export const taxOn = (cents, rate) => cents > 0 && rate > 0 ? Math.floor((cents * Math.round(rate * 10000) + 500000) / 1000000) : 0;
/** Satz zur Anzeige: „8,875 %“ bzw. „8.875%“ */
export const rateText = (rate, en = false) => en ? rate + '%' : String(rate).replace('.', ',') + ' %';
