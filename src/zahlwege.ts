/*
 * Zahlungswege neben der Überweisung (PayPal, Wero, eigene): speichern, in Mails nennen, unter „Meine Anmeldung“ zeigen.
 * Regeln: public/zahlwege.js (dieselben wie in der Verwaltung). Die App ruft bei keinem Anbieter etwas ab und bucht nichts.
 */
import { ApiError } from './http';
import { currency } from './currency';
import { type Lang, tf } from './i18n/i18n';
// @ts-ignore – reines JavaScript-Modul
import { OTHER_MAX, discountOf, discountProblems, discountShares, discountWays, cardFills, cardUrl, linkIn, paypalIn, paypalLink, wayProblems, waysOn, weroIn } from '../public/zahlwege.js';

export interface OtherWay { name: string; info: string }
/** Rabatt, immer größer 0: percent in Hundertstel Prozent je Person, fixed in Cent einmal je Anmeldung. */
export interface PayDiscount { kind: 'percent' | 'fixed'; amount: number }
export type HasWays = { payTransfer?: boolean; payPaypal?: boolean; paypalTo?: string; payWero?: boolean; weroTo?: string; weroLink?: string; payByCard?: boolean; cardLink?: string; payOther?: boolean; otherWays?: OtherWay[]; wayDiscounts?: Record<string, PayDiscount> };
export const NO_WAYS = { payTransfer: true, payPaypal: false, paypalTo: '', payWero: false, weroTo: '', weroLink: '', payByCard: false, cardLink: '', payOther: false, otherWays: [] as OtherWay[], wayDiscounts: {} as Record<string, PayDiscount> };
/** Ein Zahlungsweg, wie ihn „Meine Anmeldung“ zeigt. link: antippen; to: Adresse oder Nummer zum Kopieren; info: Text der Orga; filled: Betrag steht schon im Link. */
export interface PayWay { kind: 'paypal' | 'wero' | 'card' | 'other'; name: string; link: string; to: string; info: string; filled?: boolean }

const text = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** Eingabe der Verwaltung; fehlende Felder (ältere Oberfläche) behalten den gespeicherten Wert. active: Modul „Preise & Zahlung“ ist an. */
export function waysIn(b: Record<string, unknown>, old: HasWays, active: boolean): typeof NO_WAYS {
  const pick = <K extends keyof typeof NO_WAYS>(k: K) => (b[k] === undefined ? old[k] ?? NO_WAYS[k] : b[k]);
  const others = pick('otherWays'), out = { payTransfer: pick('payTransfer') !== false, payPaypal: pick('payPaypal') === true, paypalTo: text(pick('paypalTo'), 200), payWero: pick('payWero') === true, weroTo: text(pick('weroTo'), 200), weroLink: text(pick('weroLink'), 400), payByCard: pick('payByCard') === true, cardLink: text(pick('cardLink'), 400),
    payOther: pick('payOther') === true, otherWays: (Array.isArray(others) ? others : []).slice(0, OTHER_MAX).map((w: Partial<OtherWay>) => ({ name: text(w?.name, 40), info: text(w?.info, 300) })).filter(w => w.name || w.info), wayDiscounts: discountsIn(pick('wayDiscounts')) };
  const bad = active ? (wayProblems(out, currency()) as [string, string][])[0] || (discountProblems(out, currency()) as [string, string][])[0] : null;
  if (bad) throw new ApiError(400, bad[1]);
  return out;
}
function discountsIn(v: unknown): Record<string, PayDiscount> {
  const out: Record<string, PayDiscount> = {};
  for (const [k, a] of Object.entries((v && typeof v === 'object' ? v : {}) as Record<string, Partial<PayDiscount>>).slice(0, 10)) {
    if (!/^(transfer|paypal|wero|card|other:.{1,40})$/.test(k) || !a) continue;
    const amount = Number(a.amount);
    if (a.kind !== 'percent' && a.kind !== 'fixed' || !Number.isInteger(amount) || amount < 0) throw new ApiError(400, 'Rabatt: bitte eine Zahl eintragen, zum Beispiel 3 oder 2,50.');
    if (amount) out[k] = { kind: a.kind!, amount };
  }
  return out;
}
/* ---------- Rabatt je Zahlungsweg ---------- */
/** Zur Wahl bei der Anmeldung; leer, wenn es für keinen Weg Rabatt gibt. */
export const wayChoice = (s: HasWays & { payment?: boolean }) => s.payment === false ? [] : discountWays(s, currency()) as { key: string; name: string; own?: boolean; discount: PayDiscount | null }[];
/** Gewählter Weg aus dem Formular. Nötig nur, wenn es für einen Weg Rabatt gibt; sonst bleibt der bisherige stehen. */
export function wayIn(v: unknown, s: HasWays & { payment?: boolean }, old?: string): string {
  const l = wayChoice(s), k = String(v ?? '');
  if (!l.length) return old ?? '';
  if (l.some(w => w.key === k)) return k;
  if (old !== undefined && (v === undefined || k === old)) return old;
  throw new ApiError(400, 'Bitte wählen, wie du bezahlen möchtest.');
}
/** Rabattzeile je Person (null = keine, sum ist negativ). sums: Preis je Person davor, free: Helfer; kept: Beiträge stehen fest und enthalten den festen Rabatt schon. */
export function wayLines(s: HasWays & { payment?: boolean }, key: string, sums: number[], free: boolean[], kept = false): ({ label: string; sum: number } | null)[] {
  const w = wayChoice(s).find(x => x.key === key);
  if (!w?.discount || (kept && w.discount.kind === 'fixed')) return sums.map(() => null);
  return (discountShares(discountOf(s, key), sums, free) as number[]).map(c => c ? { label: 'Rabatt: ' + w.name, sum: -c } : null);
}
/** Name des gewählten Wegs (auch wenn er inzwischen abgeschaltet ist); '' = keiner gewählt. */
export const wayName = (key: string, L: Lang) => key.startsWith('other:') ? key.slice(6) : key === 'transfer' ? tf('Überweisung', L) : key === 'card' ? tf('Karte', L) : key === 'paypal' ? 'PayPal' : key === 'wero' ? 'Wero' : '';
/** Einstellungen, die nur noch den gewählten Weg nennen: Mails und „Meine Anmeldung“ zeigen sonst einen Betrag, der für die anderen Wege nicht stimmt. */
export function onlyWay<S extends HasWays & { payment?: boolean }>(s: S, key: string): S {
  if (!key || !wayChoice(s).some(w => w.key === key)) return s;
  return { ...s, payTransfer: key === 'transfer', payPaypal: key === 'paypal', payWero: key === 'wero', payByCard: key === 'card', payOther: key.startsWith('other:'), otherWays: (s.otherWays || []).filter(w => 'other:' + w.name === key) };
}
export const transferOn = (s: HasWays) => s.payTransfer !== false;
/** Gibt es außer der Überweisung noch andere Wege (oder gar keine Überweisung)? Dann heißt es „bezahlen“ statt „überweisen“. */
export const onlyTransfer = (s: HasWays) => transferOn(s) && !payWays(s, 0).length;

/** Alle Wege außer der Überweisung; mit Betrag steht er schon im PayPal-Link. */
export function payWays(s: HasWays, cents: number, ref = ''): PayWay[] {
  const cur = currency(), on = waysOn(s, cur) as string[], out: PayWay[] = [];
  if (on.includes('paypal')) { const p = paypalIn(s.paypalTo) as { name: string; mail: string } | null; if (p) out.push({ kind: 'paypal', name: 'PayPal', link: p.name ? paypalLink(p.name, cents, cur) : '', to: p.mail, info: '' }); }
  if (on.includes('wero')) { const to = (weroIn(s.weroTo) as string | null) || '', link = (linkIn(s.weroLink) as string | null) || ''; if (to || link) out.push({ kind: 'wero', name: 'Wero', link, to, info: '' }); }
  if (on.includes('card')) { const link = cardUrl(s.cardLink, cents, cents > 0 ? ref : '') as string; if (link) out.push({ kind: 'card', name: 'Karte', link, to: '', info: '', filled: cents > 0 && cardFills(s.cardLink) }); }
  if (on.includes('other')) for (const w of s.otherWays || []) if (w.name && w.info) { const link = (linkIn(w.info) as string | null) || ''; out.push({ kind: 'other', name: w.name, link, to: '', info: link ? '' : w.info }); }
  return out;
}
/** Namen aller Wege als Aufzählung: „Überweisung, PayPal oder Wero“. transfer: Name der Überweisung ('' = nicht nennen). */
export function wayNames(s: HasWays, transfer: string, L: Lang): string {
  const names = [transferOn(s) ? transfer : '', ...payWays(s, 0).map(w => w.kind === 'card' ? tf('Karte', L) : w.name)].filter(Boolean);
  return names.length < 2 ? names.join('') : tf('{*} oder {*}', L, names.slice(0, -1).join(', '), names.at(-1)!);
}
/** Für Mails: je Weg ein Absatz. Was die Orga im eigenen Text schon nennt, steht nicht doppelt da. */
export function wayText(s: HasWays, own: string, L: Lang): string[] {
  const flat = own.toLowerCase().replace(/\s/g, '');
  return payWays(s, 0).filter(w => ![w.link, w.link.replace(/^https:\/\/(www\.)?/, ''), w.to, w.info].some(x => x && flat.includes(x.toLowerCase().replace(/\s/g, '')))).map(w =>
    w.kind === 'paypal' ? (w.link ? 'PayPal: ' + w.link + '\n' + tf('Bitte prüfe dort Empfänger, Betrag und Währung und schreib den Verwendungszweck in die Nachricht.', L)
      : tf('PayPal: an {*}', L, w.to) + '\n' + tf('Bitte schreib den Verwendungszweck in die Nachricht.', L))
    : w.kind === 'wero' ? [w.to ? tf('Wero: an {*}', L, w.to) : '', w.link ? (w.to ? tf('Oder über diesen Link: {*}', L, w.link) : 'Wero: ' + w.link) : '', tf('Bitte gib den Betrag ein und schreib den Verwendungszweck in die Nachricht.', L)].filter(Boolean).join('\n')
    : w.kind === 'card' ? tf('Karte: {*}', L, w.link) + '\n' + tf(cardFills(s.cardLink) ? 'Bitte prüfe dort den Betrag.' : 'Bitte gib dort den Betrag ein und, wenn es geht, den Verwendungszweck.', L)
    : w.name + ': ' + (w.link || w.info));
}
/** PayPal- und Stripe-Link der Orga im fertigen Text um den offenen Betrag ergänzen (dort, wo noch keiner steht), bei Stripe auch um die Anmeldenummer. */
export function amountLinks(body: string, s: HasWays, cents: number, ref = ''): string {
  const card = cents > 0 && s.payByCard === true && cardFills(s.cardLink) ? cardUrl(s.cardLink) as string : '';
  if (card) body = body.split(card).map((part, i, all) => i < all.length - 1 ? part + (/^[\w/?&=-]/.test(all[i + 1]) ? card : cardUrl(card, cents, ref)) : part).join('');
  const w = cents > 0 ? payWays(s, 0).find(x => x.kind === 'paypal' && x.link) : undefined;
  if (!w) return body;
  const name = w.link.slice('https://paypal.me/'.length);
  return body.replace(new RegExp('https://(?:www\\.)?paypal\\.(?:me|com/paypalme)/' + name + '(?![\\w/])', 'gi'), paypalLink(name, cents, currency()) as string);
}
