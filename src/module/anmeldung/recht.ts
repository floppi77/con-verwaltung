/*
 * Rechtliches je Con (Verwaltung › Rechtliches): Zahlungsart zu Beginn der Anmeldung, Hinweis zum Widerrufsrecht und Pauschalreise.
 * Gespeichert in den Einstellungen der Anmeldung. Die Regeln je Land stehen in public/laender.js, die Formblätter in public/pauschalreise.js.
 */
import { ApiError } from '../../http';
import type { ConRow } from '../../con';
import { dateLocale, land, rules } from '../../land';
import { type Lang, t } from '../../i18n/i18n';
import type { RegSettings } from './registration';
import { hasAccount } from '../../girocode';
import { wayNames } from '../../zahlwege';
// @ts-ignore – reines JavaScript-Modul, gemeinsam mit der Oberfläche
import { reiseInfo, reiseLuecken, reiseText } from '../../../public/pauschalreise.js';

export interface Travel {
  /** '' = noch nicht geprüft, 'nein' = keine Pauschalreise, 'ja' = Pauschalreise mit Pflichtangaben */
  status: '' | 'nein' | 'ja';
  answers: Partial<Record<(typeof ANSWERS)[number], boolean>>;
  /** Deutschland: keine Zahlung vor dem Ende der Con, keine Beförderung → keine Absicherung nötig */
  noAdvance: boolean;
  organiser: string; insurerName: string; insurerAddress: string; insurerPhone: string; insurerEmail: string; certificate: string; contact: string;
  minPeople: number | null; minUntil: string; mobility: string; entry: string;
}
export interface TravelInfo { title: string; intro: string[]; facts: [string, string][]; rights: string[]; moreTitle: string; law: { label: string; url: string } | null }
export type Withdrawal = 'auto' | 'own' | 'off';
export const EMPTY_TRAVEL: Travel = { status: '', answers: {}, noAdvance: false, organiser: '', insurerName: '', insurerAddress: '', insurerPhone: '', insurerEmail: '', certificate: '', contact: '', minPeople: null, minUntil: '', mobility: '', entry: '' };
const TEXT: [keyof Travel, number][] = [['organiser', 120], ['insurerName', 120], ['insurerAddress', 200], ['insurerPhone', 60], ['insurerEmail', 120], ['certificate', 300], ['contact', 200], ['mobility', 400], ['entry', 600]];
/** Fragen aus public/laender.js (REISE_FRAGEN); die frühere Sammelfrage „services“ (0.92.0) fällt beim Speichern weg. */
const ANSWERS = ['stay', 'transport', 'extras', 'major', 'short', 'occasional', 'nonprofit', 'closed'] as const;

export function travelIn(v: unknown, old: Travel | undefined, con: ConRow): Travel {
  if (v === undefined) return old ?? EMPTY_TRAVEL;
  const b = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, out: Travel = { ...EMPTY_TRAVEL, answers: {} };
  out.status = b.status === 'ja' || b.status === 'nein' ? b.status : '';
  const a = (b.answers && typeof b.answers === 'object' ? b.answers : {}) as Record<string, unknown>;
  for (const k of ANSWERS) if (typeof a[k] === 'boolean') out.answers[k] = a[k] as boolean;
  out.noAdvance = b.noAdvance === true;
  for (const [k, max] of TEXT) {
    const s = String(b[k] ?? '').replace(/\r\n?/g, '\n').trim();
    if (s.length > max) throw new ApiError(400, 'Pauschalreise: Eine Angabe ist zu lang (höchstens ' + max + ' Zeichen).');
    (out as unknown as Record<string, unknown>)[k] = s;
  }
  if (b.minPeople !== undefined && b.minPeople !== null && b.minPeople !== '') {
    const n = Number(b.minPeople);
    if (!Number.isInteger(n) || n < 1 || n > 5000) throw new ApiError(400, 'Mindestteilnehmerzahl: bitte eine Zahl von 1 bis 5000 oder leer lassen.');
    out.minPeople = n;
  }
  const d = String(b.minUntil ?? '').trim();
  if (d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) throw new ApiError(400, 'Absage bis: bitte ein Datum wählen.');
    if (d >= con.first_day) throw new ApiError(400, 'Absage bis: Das Datum muss vor dem Beginn der Con liegen.');
    out.minUntil = d;
  }
  if (out.status === 'ja') {
    // „Ja“ gibt es nur vollständig – sonst sähen Teilnehmende ein Formblatt mit Lücken
    const gaps = reiseLuecken(land(), out) as [string, string][];
    if (gaps.length) throw new ApiError(400, 'Pauschalreise: Es fehlt noch: ' + gaps.map(g => g[1]).join(', ') + '.');
    if (out.insurerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.insurerEmail)) throw new ApiError(400, 'Pauschalreise: Die E-Mail-Adresse des Absicherers stimmt nicht.');
  }
  return out;
}
export const withdrawIn = (v: unknown, old: Withdrawal | undefined): Withdrawal => v === undefined ? old ?? 'auto' : v === 'own' || v === 'off' ? v : 'auto';

/** Zahlungsart, wie sie zu Beginn der Anmeldung steht: eigene Angabe, sonst alle angebotenen Wege (USA und andere Länder: Überweisung erst mit hinterlegtem Konto). */
export const payWayText = (s: RegSettings, L: Lang) => s.payment === false ? '' : s.payWay || wayNames(s, hasAccount(s) || !['US', 'XX'].includes(land()) ? t('Überweisung', L) : '', L);
/** Hinweis zum Widerrufsrecht, wie er auf Anmeldeseite und in Mails steht ('' = keiner). Nur bei kostenpflichtigen Cons. */
export function withdrawText(s: RegSettings, L: Lang): string {
  if (s.payment === false || s.withdraw === 'off') return '';
  if (s.withdraw === 'own') return (s.withdrawText || '').trim();
  const x = rules().withdraw;
  return x ? t(x, L) : '';
}
const longDay = (d: string, L: Lang) => new Date(d + 'T12:00:00Z').toLocaleDateString(dateLocale(L), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const travelInfo = (s: RegSettings, L: Lang): TravelInfo | null => s.payment === false ? null : reiseInfo(land(), s.travel, L, (d: string) => longDay(d, L));
/** Für die Bestätigungsmail: Widerrufshinweis und – bei einer Pauschalreise – das Formblatt. */
export const legalMail = (s: RegSettings, L: Lang): string => [withdrawText(s, L), reiseText(travelInfo(s, L)) as string].filter(Boolean).join('\n\n');
