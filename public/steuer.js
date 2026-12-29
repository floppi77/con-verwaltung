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
/** Nettobetrag in Cent aus einem Bruttobetrag, kaufmännisch gerundet. Gerechnet wird mit ganzen Zahlen: Mit Kommazahlen kippt ein genauer halber Cent bei Sätzen wie 3,04 % manchmal zur falschen Seite. */
export function netIn(cents, rate) {
  const d = BigInt(1000000 + Math.round((rate || 0) * 10000)), n = BigInt(Math.round(Math.abs(cents))) * 1000000n, net = Number((2n * n + d) / (2n * d));
  return cents < 0 ? -net : net;
}
/** In der Marge enthaltene Umsatzsteuer in Cent, gerundet wie auf dem Server (euer.ts). */
export const taxInMargin = (cents, rate) => rate > 0 ? cents - netIn(cents, rate) : 0;
/** Satz zur Anzeige: „8,875 %“ bzw. „8.875%“ */
export const rateText = (rate, en = false) => en ? rate + '%' : String(rate).replace('.', ',') + ' %';

/* ---------- Ein Preis, mehrere Leistungen: Anteile mit eigenem Steuersatz (Rechnung und Gewinnrechnung) ---------- */
/** Anteil in Hundertstel Prozent (3000 = 30 %) von einem Betrag in Cent, kaufmännisch gerundet. */
const part = (cents, p) => Math.floor((cents * p + 5000) / 10000);
/** So viele weitere Leistungen je Nacht oder Tag. Die erste steht in „other“, alle übrigen der Reihe nach in „more“. */
export const MAX_OTHERS = 5;
export const othersOf = p => p ? [p.other, ...(Array.isArray(p.more) ? p.more : [])].filter(x => x?.amount > 0) : [];
export const splitHas = p => !!p && (p.meals?.amount > 0 || p.program?.amount > 0 || othersOf(p).length > 0);
/** Ist für Nächte oder Tage eine Aufteilung eingetragen? */
export const splitOn = split => !!split && (splitHas(split.night) || splitHas(split.day));
/**
 * Preis einer Nacht oder eines Tages in Leistungen zerlegen. Verpflegung zählt nur, wenn sie im Preis steckt (fed).
 * Der Rest ist die Übernachtung bzw. Teilnahme (key 'main'). Die Summe ist immer genau der Preis, nichts wird negativ.
 */
export function servicesOf(price, p, fed, mainRate) {
  let rest = Math.max(0, price); const out = [];
  const take = x => { const c = x?.amount > 0 ? Math.min(rest, x.kind === 'percent' ? part(price, x.amount) : x.amount) : 0; rest -= c; return c; };
  const add = (key, cents, rate, name, n) => { if (cents > 0) out.push({ key, cents, rate, ...(name ? { name } : {}), ...(n ? { n } : {}) }); }; // n: zweite, dritte … weitere Leistung (für die Farbe)
  // Getränke: Anteil an der Verpflegung in Hundertstel Prozent; mit drinksKind 'fixed' ein Betrag in Cent je Nacht/Tag, höchstens der Anteil der Verpflegung
  if (fed) { const m = take(p?.meals), g = p?.meals?.drinks || 0, d = p?.meals?.drinksKind === 'fixed' ? Math.min(m, Math.max(0, g)) : part(m, g); add(d ? 'food' : 'meals', m - d, p?.meals?.rate); add('drinks', d, p?.meals?.drinksRate); }
  add('program', take(p?.program), p?.program?.rate); othersOf(p).forEach((x, i) => add('other', take(x), x.rate, x.name, i));
  return rest > 0 ? [{ key: 'main', cents: rest, rate: mainRate }, ...out] : out;
}
/** Kann eine Rechnung mit diesen Einstellungen eine Leistung mit 0 % enthalten? Dann gehört der Grund dazu. */
export function hasZeroRate({ taxMode, taxRate, nightRate, dayRate, split, margin }) {
  const blank = v => v == null || String(v).trim() === '', zero = v => !blank(v) && Number(String(v).replace(',', '.')) === 0, or = v => blank(v) ? taxRate : v;
  const legs = p => p ? [p.meals?.amount > 0 && p.meals.rate, p.meals?.amount > 0 && p.meals.drinks > 0 && p.meals.drinksRate, p.program?.amount > 0 && p.program.rate, ...othersOf(p).map(x => x.rate)].filter(x => x !== false && x !== undefined) : [];
  if (taxMode === 'margin') return [or(dayRate), ...legs(margin?.own)].some(zero);
  return taxMode === 'rate' && [or(nightRate), or(dayRate), ...legs(split?.night), ...legs(split?.day)].some(zero);
}
/** Betrag im Verhältnis der Gewichte verteilen: ganze Cent, Summe stimmt genau. Ist er höchstens so groß wie alle Gewichte zusammen, bekommt keins mehr als sein Gewicht. */
export function shareOut(cents, weights) {
  const all = weights.reduce((a, w) => a + w, 0); let run = 0, done = 0;
  return weights.map(w => { run += w; const c = all > 0 ? Number((2n * BigInt(run) * BigInt(cents) + BigInt(all)) / (2n * BigInt(all))) - done : 0; done += c; return c; });
}
