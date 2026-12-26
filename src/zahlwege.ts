/*
 * Zahlungswege neben der Überweisung (PayPal, Wero, eigene): speichern, in Mails nennen, unter „Meine Anmeldung“ zeigen.
 * Regeln: public/zahlwege.js (dieselben wie in der Verwaltung). Die App ruft bei keinem Anbieter etwas ab und bucht nichts.
 */
import { ApiError } from './http';
import { currency } from './currency';
import { type Lang, tf } from './i18n/i18n';
// @ts-ignore – reines JavaScript-Modul
import { OTHER_MAX, linkIn, paypalIn, paypalLink, wayProblems, waysOn, weroIn } from '../public/zahlwege.js';

export interface OtherWay { name: string; info: string }
export type HasWays = { payTransfer?: boolean; payPaypal?: boolean; paypalTo?: string; payWero?: boolean; weroTo?: string; weroLink?: string; payOther?: boolean; otherWays?: OtherWay[] };
export const NO_WAYS = { payTransfer: true, payPaypal: false, paypalTo: '', payWero: false, weroTo: '', weroLink: '', payOther: false, otherWays: [] as OtherWay[] };
/** Ein Zahlungsweg, wie ihn „Meine Anmeldung“ zeigt. link: antippen; to: Adresse oder Nummer zum Kopieren; info: Text der Orga. */
export interface PayWay { kind: 'paypal' | 'wero' | 'other'; name: string; link: string; to: string; info: string }

const text = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** Eingabe der Verwaltung; fehlende Felder (ältere Oberfläche) behalten den gespeicherten Wert. active: Modul „Preise & Zahlung“ ist an. */
export function waysIn(b: Record<string, unknown>, old: HasWays, active: boolean): typeof NO_WAYS {
  const pick = <K extends keyof typeof NO_WAYS>(k: K) => (b[k] === undefined ? old[k] ?? NO_WAYS[k] : b[k]);
  const others = pick('otherWays'), out = { payTransfer: pick('payTransfer') !== false, payPaypal: pick('payPaypal') === true, paypalTo: text(pick('paypalTo'), 200), payWero: pick('payWero') === true, weroTo: text(pick('weroTo'), 200), weroLink: text(pick('weroLink'), 400),
    payOther: pick('payOther') === true, otherWays: (Array.isArray(others) ? others : []).slice(0, OTHER_MAX).map((w: Partial<OtherWay>) => ({ name: text(w?.name, 40), info: text(w?.info, 300) })).filter(w => w.name || w.info) };
  const bad = active ? (wayProblems(out, currency()) as [string, string][])[0] : null;
  if (bad) throw new ApiError(400, bad[1]);
  return out;
}
export const transferOn = (s: HasWays) => s.payTransfer !== false;
/** Gibt es außer der Überweisung noch andere Wege (oder gar keine Überweisung)? Dann heißt es „bezahlen“ statt „überweisen“. */
export const onlyTransfer = (s: HasWays) => transferOn(s) && !payWays(s, 0).length;

/** Alle Wege außer der Überweisung; mit Betrag steht er schon im PayPal-Link. */
export function payWays(s: HasWays, cents: number): PayWay[] {
  const cur = currency(), on = waysOn(s, cur) as string[], out: PayWay[] = [];
  if (on.includes('paypal')) { const p = paypalIn(s.paypalTo) as { name: string; mail: string } | null; if (p) out.push({ kind: 'paypal', name: 'PayPal', link: p.name ? paypalLink(p.name, cents, cur) : '', to: p.mail, info: '' }); }
  if (on.includes('wero')) { const to = (weroIn(s.weroTo) as string | null) || '', link = (linkIn(s.weroLink) as string | null) || ''; if (to || link) out.push({ kind: 'wero', name: 'Wero', link, to, info: '' }); }
  if (on.includes('other')) for (const w of s.otherWays || []) if (w.name && w.info) { const link = (linkIn(w.info) as string | null) || ''; out.push({ kind: 'other', name: w.name, link, to: '', info: link ? '' : w.info }); }
  return out;
}
/** Namen aller Wege als Aufzählung: „Überweisung, PayPal oder Wero“. transfer: Name der Überweisung ('' = nicht nennen). */
export function wayNames(s: HasWays, transfer: string, L: Lang): string {
  const names = [transferOn(s) ? transfer : '', ...payWays(s, 0).map(w => w.name)].filter(Boolean);
  return names.length < 2 ? names.join('') : tf('{*} oder {*}', L, names.slice(0, -1).join(', '), names.at(-1)!);
}
/** Für Mails: je Weg ein Absatz. Was die Orga im eigenen Text schon nennt, steht nicht doppelt da. */
export function wayText(s: HasWays, own: string, L: Lang): string[] {
  const flat = own.toLowerCase().replace(/\s/g, '');
  return payWays(s, 0).filter(w => ![w.link, w.link.replace(/^https:\/\/(www\.)?/, ''), w.to, w.info].some(x => x && flat.includes(x.toLowerCase().replace(/\s/g, '')))).map(w =>
    w.kind === 'paypal' ? (w.link ? 'PayPal: ' + w.link + '\n' + tf('Bitte prüfe dort Empfänger, Betrag und Währung und schreib den Verwendungszweck in die Nachricht.', L)
      : tf('PayPal: an {*}', L, w.to) + '\n' + tf('Bitte schreib den Verwendungszweck in die Nachricht.', L))
    : w.kind === 'wero' ? [w.to ? tf('Wero: an {*}', L, w.to) : '', w.link ? (w.to ? tf('Oder über diesen Link: {*}', L, w.link) : 'Wero: ' + w.link) : '', tf('Bitte gib den Betrag ein und schreib den Verwendungszweck in die Nachricht.', L)].filter(Boolean).join('\n')
    : w.name + ': ' + (w.link || w.info));
}
/** PayPal-Link der Orga im fertigen Text um den offenen Betrag ergänzen (dort, wo noch keiner steht). */
export function amountLinks(body: string, s: HasWays, cents: number): string {
  const w = cents > 0 ? payWays(s, 0).find(x => x.kind === 'paypal' && x.link) : undefined;
  if (!w) return body;
  const name = w.link.slice('https://paypal.me/'.length);
  return body.replace(new RegExp('https://(?:www\\.)?paypal\\.(?:me|com/paypalme)/' + name + '(?![\\w/])', 'gi'), paypalLink(name, cents, currency()) as string);
}
