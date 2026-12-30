import { ApiError } from './http';
import { sha256Hex } from './crypto';

const bad = (msg: string, data?: Record<string, unknown>): never => { throw new ApiError(400, msg, data); };

/** Namen vergleichen: „Jonas“ = „jonas“ = „Jo-nas“ (Groß/klein, Akzente, Satz- und Leerzeichen egal). */
export function nameKey(s: string): string {
  const plain = String(s ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('de-DE');
  const key = plain.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
  return key || plain;
}
/** Spieletitel vergleichen: wie nameKey, dazu Umlaute ausgeschrieben = ohne Punkte („Löwe“ = „Loewe“ = „Lowe“) und ß = ss = s.
 *  Nur ein Vergleichsschlüssel – angezeigt wird immer der eingegebene Titel. Migration 0040 stellt gespeicherte Schlüssel um (gleiche Ersetzungen). */
export const gameKey = (s: string) => nameKey(s).replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u').replace(/ß/g, 'ss').replace(/ss/g, 's');
/** Unsichtbare Zeichen ohne Nutzen (Breite null, Schreibrichtung): Damit sähen zwei verschiedene Namen gleich aus. Die Verbinder in Emojis (U+200C/D) bleiben. */
const HIDDEN = /[\u00AD\u061C\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF\uFFF9-\uFFFB]/g;
/** Einzeiliger Text ohne Steuer- und unsichtbare Zeichen; leer, wenn nichts zu sehen wäre. */
export const clean = (v: unknown) => {
  const t = String(v ?? '').replace(HIDDEN, '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  return /[^\p{C}\p{Z}\p{M}\s\u115F\u1160\u17B4\u17B5\u2800\u3164\uFFA0]/u.test(t) ? t : '';
};
export const NAME_MAX = 12, NICK_MAX = 8;
/** Bestätigungswort zum Löschen: LÖSCHEN, auf der englischen Oberfläche DELETE – beides gilt. */
export const isDeleteWord = (v: unknown) => /^(LÖSCHEN|DELETE)$/.test(String(v ?? '').trim().toUpperCase());
/** Name auf der Pinnwand. Selbst gewählt: höchstens 12 Zeichen; die Orga darf längere (z. B. „Christopher Sch.“ aus der Anmeldung). */
export function personName(v: unknown, max = NAME_MAX): string {
  const n = clean(v);
  if (!n) bad('Bitte deinen Namen eingeben.');
  if ([...n].length > max) bad('Der Name darf höchstens ' + max + ' Zeichen haben, z. B. „Chris S.“.');
  if (!/[\p{L}\p{N}]/u.test(n)) bad('Der Name braucht mindestens einen Buchstaben oder eine Ziffer.');
  return n;
}
export function nickname(v: unknown): string {
  const n = clean(v);
  if ([...n].length > NICK_MAX) bad('Der Nickname darf höchstens ' + NICK_MAX + ' Zeichen haben.');
  return n;
}
export function multiline(v: unknown, max: number): string {
  const t = String(v ?? '').replace(HIDDEN, '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if ([...t].length > max) bad('Der Text ist zu lang (max. ' + max + ' Zeichen).');
  return t;
}
export function line(v: unknown, max: number, label: string, required = true): string {
  const t = clean(v);
  if (!t && required) bad('Bitte ' + label + ' eingeben.');
  if ([...t].length > max) bad('Bitte ' + label + ' kürzen (höchstens ' + max + ' Zeichen).');
  return t;
}

/** Feld, das die Orga selbst benannt hat: Der Name steht in Anführungszeichen, sonst hieße es „Bitte Bitte mitbringen eingeben“. */
export function namedLine(v: unknown, max: number, label: string, required = true): string {
  const t = clean(v);
  if (!t && required) bad('Bitte „' + label + '“ angeben.');
  if ([...t].length > max) bad('Bitte „' + label + '“ kürzen (höchstens ' + max + ' Zeichen).');
  return t;
}

/* ---------- PIN ---------- */
export function pinDigits(v: unknown): string {
  const p = String(v ?? '').trim();
  if (!/^\d{4}$/.test(p)) bad('Die PIN besteht aus genau 4 Ziffern.');
  return p;
}
const WEAK = ['2580', '0852', '1004', '2000', '6969', '1122', '1230', '0007', '4321'];
/** Beim Festlegen: leicht erratbare PINs ablehnen (1234, 0000, 1212, Jahreszahlen …). */
export function strongPin(v: unknown): string {
  const p = pinDigits(v), d = [...p].map(Number);
  const same = d.every(x => x === d[0]);
  const up = d.every((x, i) => !i || x === d[i - 1] + 1), down = d.every((x, i) => !i || x === d[i - 1] - 1);
  const abab = d[0] === d[2] && d[1] === d[3];
  const year = /^(19|20)\d\d$/.test(p);
  if (same || up || down || abab || year || WEAK.includes(p)) bad('Diese PIN ist zu leicht zu erraten (z. B. 1234, 0000, 1212, Jahreszahlen). Bitte eine andere wählen.');
  return p;
}
/** Vier Ziffern schützt kein langsamer Hash – das tun die Sperren. Gesalzen, damit gleiche PINs verschieden aussehen. */
export const pinHash = (pin: string, salt: string) => sha256Hex('con-pin|' + salt + '|' + pin);

/* ---------- Partien ---------- */
export const MAX_PLAYERS = 30, MAX_QUIZ = 100, MAX_WAITLIST = 20, DEFAULT_DURATION = 120;
/** „Hinweise zur Partie“ (Tisch und Schnellauswahl): genug für eine Rollenspielrunde; auf der Karte ab ein paar Zeilen eingeklappt. */
export const MAX_DESCRIPTION = 1500;
export const isQuiz = (g: string) => /kneipen\s*-?\s*quiz|pub\s*-?\s*quiz/i.test(g);
export const isBotc = (g: string) => /clock\s*-?\s*tower|\bbotc\b/i.test(g);
export const hasCoLead = (g: string) => isQuiz(g) || isBotc(g);
/** Plätze prüfen: normal bis 30; Kneipenquiz und eigene Spiele aus der Schnellauswahl der Con (big) bis 100. */
export function maxPlayers(v: unknown, game: string, current = 0, big = false): number {
  const n = Number(v), lim = isQuiz(game) || big ? MAX_QUIZ : MAX_PLAYERS;
  if (!Number.isInteger(n) || n < 1 || n > lim) bad(lim === MAX_PLAYERS ? 'Bitte eine Spielerzahl zwischen 1 und ' + lim + ' wählen. Für mehr Plätze „Quiz“ wählen.' : 'Bitte eine Spielerzahl zwischen 1 und ' + lim + ' wählen.');
  if (current && n < current) bad('Es sind schon ' + current + ' Personen angemeldet. Weniger Plätze gehen nicht.');
  return n;
}
export function duration(v: unknown): number {
  if (v == null || v === '') return DEFAULT_DURATION;
  const d = Number(v);
  if (!Number.isInteger(d) || d < 30 || d > 300 || d % 30) bad('Bitte eine Spieldauer zwischen ½ und 5+ Stunden wählen.');
  return d;
}
export const durationText = (min: number) => min >= 300 ? '5+ Std.' : (Math.floor(min / 60) || '') + (min % 60 ? '½' : '') + ' Std.';
/** Uhrzeit HH:MM, 24:00 erlaubt (= Mitternacht am Ende des Tages). */
export function tableClock(v: unknown): string {
  const m = String(v ?? '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m || +m[1] > 24 || +m[2] > 59 || (+m[1] === 24 && +m[2] !== 0)) bad('Bitte eine gültige Uhrzeit wählen (24:00 ist erlaubt).');
  return m![1].padStart(2, '0') + ':' + m![2];
}
/** Gruppen fürs Kneipenquiz: Vierer, Rest als Dreier; bis 5 Personen eine Gruppe. */
export function makeGroups<T>(items: T[]): T[][] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  const n = a.length;
  if (n <= 5) return [a];
  const threes = (4 - n % 4) % 4, fours = (n - 3 * threes) / 4, out: T[][] = [];
  let k = 0;
  for (let g = 0; g < fours; g++) { out.push(a.slice(k, k + 4)); k += 4; }
  for (let g = 0; g < threes; g++) { out.push(a.slice(k, k + 3)); k += 3; }
  return out;
}
