/**
 * Zweite Sprache (Englisch): Wörterbuch Deutsch → Englisch in en.json.
 * Schlüssel sind die deutschen Texte. Schlüssel mit {*} sind Muster für zusammengesetzte Texte
 * („Löscht am {*} Uhr.“); im Englischen stehen {1}, {2} … für die Teile in ihrer Reihenfolge (oder wieder {*}).
 * Dieselbe Logik läuft im Browser (public/i18n.js); hier für Fehlermeldungen, Mails und Server-Seiten.
 */
import type { Env } from '../env';
import { land } from '../land';
// @ts-ignore – reines JavaScript-Modul, gemeinsam mit den Tests
import { usDictionary } from '../../public/us-englisch.js';
import BRITISH from './en.json';

export type Lang = 'de' | 'en';
export const LANGS: Lang[] = ['de', 'en'];
export const isLang = (v: unknown): v is Lang => v === 'de' || v === 'en';

type Pat = { re: RegExp; to: string; lit: string; keep: boolean[]; soft: boolean[] };
// Zwei fertige Fassungen: britisch (Vorgabe) und – mit Land USA – amerikanisch. Je Anfrage gewählt, nie gemischt.
type Book = { words: Record<string, string>; pats: Pat[] | null };
const GB: Book = { words: BRITISH as Record<string, string>, pats: null };
let US: Book | null = null;
const book = (): Book => land() === 'US' ? (US ??= { words: usDictionary(BRITISH), pats: null }) : GB;
/** Englisches Wörterbuch für das Land dieser Anfrage. */
export const dictionary = (): Record<string, string> => book().words;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function patterns(): Pat[] {
  const b = book();
  if (b.pats) return b.pats;
  // {*} = Teil wird mitübersetzt, {~} = Inhalt von Menschen (Name, Text der Orga) bleibt wie er ist
  b.pats = Object.entries(b.words).filter(([k]) => /\{[*~]\}/.test(k))
    .sort((a, b) => b[0].replace(/\{[*~]\}/g, '').length - a[0].replace(/\{[*~]\}/g, '').length) // genaueste zuerst
    .map(([k, v]) => {
      const parts = k.split(/\{[*~]\}/), keep = (k.match(/\{[*~]\}/g) || []).map(x => x === '{~}');
      // „{*}“ in Anführungszeichen ist meist ein Name (Con, Spiel, Person): übersetzen, wenn möglich, aber nicht als deutscher Rest werten
      const soft = keep.map((x, j) => x || (parts[j].endsWith('„') && parts[j + 1].startsWith('“')));
      // Lücke ganz am Ende darf leer sein („Noch keine Partie gestartet{*}“ passt auch ohne Zusatz)
      const body = parts.map(esc).join('([\\s\\S]+?)'), tail = parts[parts.length - 1] === '' && parts.length > 1 ? body.replace(/\(\[\\s\\S\]\+\?\)$/, '([\\s\\S]*?)') : body;
      return { re: new RegExp('^' + tail + '$'), to: v, lit: parts.reduce((a, b) => b.length > a.length ? b : a, ''), keep, soft };
    });
  return b.pats;
}
/** Unübersetzter deutscher Satzteil (kleingeschriebenes Funktionswort oder Wort mit Umlaut)? Dann passt das Muster nicht –
 *  lieber ganz deutsch als halb („Es fehlt ein Datenschutztext for die …“). Namen und Zahlen gelten als neutral. */
const GERMAN = /(^|[\s(„"–-])(der|die|das|und|oder|nicht|ist|sind|ein|eine|einen|einem|dem|den|des|für|mit|von|vom|zu|zum|zur|bei|beim|auf|aus|nach|noch|nur|wird|werden|kann|bitte|hier|es|wir|du|dich|dir|ich|sie|er|dein|deine|wer|wie|wann|wo|als|auch|schon|gibt|fehlt|ab|bis|im|am|ohne|pro|jetzt|gerade|kein|keine|alle|neu|neue|offen|gesperrt|gelöscht|angemeldet|eingetragen|zugesagt|bezahlt|warten|wartet|z\. B\.)(?=$|[\s.,:;!?)“"–-])|(^|\s)[a-zäöüß]*[äöüß][a-zäöüß]*(?=$|[\s.,:;!?)“"])/;
const residue = (orig: string, out: string) => out === orig && GERMAN.test(orig);
function core(s: string, depth: number): string | undefined {
  const hit = dictionary()[s];
  if (hit !== undefined) return hit;
  if (depth > 7 || !/[A-Za-zÄÖÜäöüß]/.test(s)) return undefined;
  for (const p of patterns()) {
    if (p.lit && !s.includes(p.lit)) continue;
    const m = s.match(p.re);
    if (!m) continue;
    const caps = m.slice(1), parts = caps.map((x, j) => p.keep[j] ? x : tr(x, depth + 1));
    if (parts.some((x, k) => !p.soft[k] && residue(caps[k], x))) continue;
    let i = 0;
    return p.to.replace(/\{(\d+|\*)\}/g, (_, n) => parts[n === '*' ? i++ : Number(n) - 1] ?? '');
  }
  return undefined;
}
const EMOJI = /^((?:[\u2190-\u2BFF\uFE0F\u200D]|\uD83C[\uDC00-\uDFFF]|\uD83D[\uDC00-\uDFFF]|\uD83E[\uDC00-\uDFFF])+\s+)([\s\S]+)$/;
function tr(s: string, depth: number): string {
  const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
  if (!m[2]) return s;
  const hit = core(m[2], depth);
  if (hit !== undefined) return m[1] + hit + m[3];
  if (/\s\s|\n/.test(m[2])) { const flat = core(m[2].replace(/\s+/g, ' '), depth); if (flat !== undefined) return m[1] + flat + m[3]; }
  const ic = m[2].match(EMOJI); // „🥩 mit Fleisch“: Symbol vorne, Rest übersetzen
  if (ic) { const rest = tr(ic[2], depth); if (rest !== ic[2]) return m[1] + ic[1] + rest + m[3]; }
  // Absätze einzeln (z. B. Fehlermeldung aus mehreren Sätzen mit Zeilenumbruch)
  if (m[2].includes('\n')) return m[1] + m[2].split(/(\n+)/).map(p => /^\n+$/.test(p) ? p : tr(p, depth)).join('') + m[3];
  return s;
}
/** Deutschen Text in die Sprache übersetzen (ohne Eintrag bleibt er deutsch). */
export function t(s: string, lang: Lang): string {
  return lang === 'en' && s ? dots(s, tr(s, 0)) : s;
}
/** „… eröffnet von Clara Fu..“: Steht ein abgekürzter Name englisch am Satzende, fällt der doppelte Punkt weg. */
export const dots = (orig: string, out: string) => out === orig ? out : out.replace(/([^.])\.\.(?=\s|$)/g, '$1.');

/** Fester Text mit Lücken {*}, erst übersetzen, dann füllen – so bleiben Namen, Datumsangaben und Texte von Admins unberührt.
 *  tf('„{*}“ bringt {*} mit.', 'en', title, name) → '{name} is bringing “{title}”.' (Reihenfolge laut Wörterbuch {1}, {2} …) */
export function tf(key: string, lang: Lang, ...args: (string | number)[]): string {
  const to = lang === 'en' ? (dictionary()[key] ?? key) : key;
  let i = 0;
  // Endet der Wert selbst mit einem Punkt („Cleo Cl.“), entfällt der Punkt der Vorlage dahinter
  return to.replace(/\{(\d+|\*)\}(\.(?!\.))?/g, (_, n, dot = '') => { const v = String(args[n === '*' ? i++ : Number(n) - 1] ?? ''); return /\.\uE001?$/.test(v) ? v : v + dot; });
}
const WD_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WD_DE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
/** Zeitpunkt kurz: „Sa 12.12., 15:00 Uhr“ bzw. „Sat 12/12, 15:00“ (Teile aus zonedParts). */
export function shortWhen(p: { date: string; d: number; mo: number; clock: string }, lang: Lang): string {
  const wd = new Date(p.date + 'T12:00:00Z').getUTCDay(), dd = String(p.d).padStart(2, '0'), mm = String(p.mo).padStart(2, '0');
  return lang === 'en' ? `${WD_EN[wd]} ${dd}/${mm}, ${p.clock}` : `${WD_DE[wd]} ${dd}.${mm}., ${p.clock} Uhr`;
}

/* ---------- Mails: feste Teile übersetzen, Inhalte von Menschen bleiben ---------- */
const K0 = '\uE000', K1 = '\uE001';
/** Markiert einen Inhalt (Name, Con-Name, Text der Orga), der in der Mail nicht übersetzt wird. */
export const keep = (v: string | number) => K0 + String(v).replace(/[\uE000\uE001]/g, '') + K1;
/** Zeitformat der Instanz (Admin: „Zeitformat“): 24 Stunden (Standard) oder 12 Stunden mit AM/PM. */
export type TimeFormat = '24h' | '12h';
export async function timeFormatOf(env: Env): Promise<TimeFormat> {
  try {
    const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'timeFormat'").first<{ value: string }>();
    return r && JSON.parse(r.value) === '12h' ? '12h' : '24h';
  } catch { return '24h'; }
}
/** Uhrzeiten auf 12 Stunden: „21:00 Uhr“ → „9:00 PM“, „12:30–13:15“ → „12:30 PM–1:15 PM“, „ab 18 Uhr“ → „ab 6 PM“.
 *  Schon umgestellte Zeiten (mit AM/PM) bleiben, damit zweimal umstellen nichts ändert. Gleiche Regel wie public/i18n.js. */
const EXAMPLE = /(z\.\s?B\.|e\.\s?g\.|[Zz]um Beispiel|[Ff]or example|\bwie|\blike)\s*[„"“(]?\s*$/;
export function to12h(s: string): string {
  const ap = (h: number) => (h < 12 ? 'AM' : 'PM'), h12 = (h: number) => h % 12 || 12;
  // Beispiele für Eingabefelder („z. B. 14:30“) und „24:00“ (Eingaberegel) bleiben wie sie sind
  const ex = (str: string, at: number) => EXAMPLE.test(str.slice(Math.max(0, at - 18), at));
  return s.replace(/(^|[^\d:.])(\d{1,2}):(\d{2})(?![\d:])(?![\s\u00A0]*[AP]M\b)(?:\s*Uhr\b)?/g, (m, pre: string, h: string, mi: string, at: number, str: string) =>
    +h > 23 || +mi > 59 || ex(str, at + pre.length) ? m : pre + h12(+h) + ':' + mi + '\u00A0' + ap(+h))
    .replace(/(^|[^\d:.,])(\d{1,2})\s+Uhr\b/g, (m, pre: string, h: string, at: number, str: string) => +h > 23 || ex(str, at + pre.length) ? m : pre + h12(+h) + '\u00A0' + ap(+h));
}
/** Mailtext in die Sprache bringen: Zeile für Zeile übersetzen, markierte Inhalte unverändert, Beträge englisch (€1,234.50).
 *  Mit time12 stehen erzeugte Uhrzeiten im 12-Stunden-Format (markierte Inhalte, z. B. Texte der Orga, bleiben wie geschrieben). */
export function mailT(text: string, lang: Lang, time12 = false): string {
  const kept: string[] = [];
  let s = text.replace(/\uE000([\s\S]*?)\uE001/g, (_, x: string) => { kept.push(x); return K0 + (kept.length - 1) + K1; });
  if (lang === 'en') s = s.split('\n').map(l => /[A-Za-zÄÖÜäöüß]{2}/.test(l.replace(/\uE000\d+\uE001/g, '')) ? t(l, 'en') : l).join('\n')
    .replace(/(\d{1,3}(?:\.\d{3})*),(\d{2})[\s\u00A0\u202F]([€£$])/g, (_, a: string, b: string, unit: string) => unit + a.replace(/\./g, ',') + '.' + b);
  if (time12) s = to12h(s);
  return s.replace(/\uE000(\d+)\uE001/g, (_, i: string) => kept[Number(i)] ?? '');
}

/** Voreinstellung der Instanz (Admin: „Sprache für alle“). */
export async function defaultLang(env: Env): Promise<Lang> {
  try {
    const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'lang'").first<{ value: string }>();
    const v = r ? JSON.parse(r.value) : 'de';
    return isLang(v) ? v : 'de';
  } catch { return 'de'; }
}
/** Persönliche Wahl (Cookie cv_lang), sonst die Voreinstellung der Instanz. */
export function cookieLang(req: Request): Lang | '' {
  const m = (req.headers.get('cookie') || '').match(/(?:^|;\s*)cv_lang=(de|en)\b/);
  return m ? m[1] as Lang : '';
}
export async function langOf(req: Request, env: Env): Promise<Lang> {
  return cookieLang(req) || await defaultLang(env);
}
