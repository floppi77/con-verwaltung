/**
 * Zweite Sprache (Englisch): Wörterbuch Deutsch → Englisch in en.json.
 * Schlüssel sind die deutschen Texte. Schlüssel mit {*} sind Muster für zusammengesetzte Texte
 * („Löscht am {*} Uhr.“); im Englischen stehen {1}, {2} … für die Teile in ihrer Reihenfolge (oder wieder {*}).
 * Dieselbe Logik läuft im Browser (public/i18n.js); hier für Fehlermeldungen, Mails und Server-Seiten.
 */
import type { Env } from '../env';
import EN from './en.json';

export type Lang = 'de' | 'en';
export const LANGS: Lang[] = ['de', 'en'];
export const isLang = (v: unknown): v is Lang => v === 'de' || v === 'en';

type Pat = { re: RegExp; to: string; lit: string };
let pats: Pat[] | null = null;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function patterns(): Pat[] {
  if (pats) return pats;
  pats = Object.entries(EN as Record<string, string>).filter(([k]) => k.includes('{*}'))
    .sort((a, b) => b[0].replace(/\{\*\}/g, '').length - a[0].replace(/\{\*\}/g, '').length) // genaueste zuerst
    .map(([k, v]) => { const parts = k.split('{*}'); return { re: new RegExp('^' + parts.map(esc).join('([\\s\\S]+?)') + '$'), to: v, lit: parts.reduce((a, b) => b.length > a.length ? b : a, '') }; });
  return pats;
}
function core(s: string, depth: number): string | undefined {
  const hit = (EN as Record<string, string>)[s];
  if (hit !== undefined) return hit;
  if (depth > 2 || !/[A-Za-zÄÖÜäöüß]/.test(s)) return undefined;
  for (const p of patterns()) {
    if (p.lit && !s.includes(p.lit)) continue;
    const m = s.match(p.re);
    if (!m) continue;
    const parts = m.slice(1).map(x => tr(x, depth + 1));
    let i = 0;
    return p.to.replace(/\{(\d+|\*)\}/g, (_, n) => parts[n === '*' ? i++ : Number(n) - 1] ?? '');
  }
  return undefined;
}
function tr(s: string, depth: number): string {
  const m = s.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
  if (!m[2]) return s;
  const hit = core(m[2], depth);
  if (hit !== undefined) return m[1] + hit + m[3];
  // Absätze einzeln (z. B. Fehlermeldung aus mehreren Sätzen mit Zeilenumbruch)
  if (m[2].includes('\n')) return m[1] + m[2].split(/(\n+)/).map(p => /^\n+$/.test(p) ? p : tr(p, depth)).join('') + m[3];
  return s;
}
/** Deutschen Text in die Sprache übersetzen (ohne Eintrag bleibt er deutsch). */
export function t(s: string, lang: Lang): string {
  return lang === 'en' && s ? tr(s, 0) : s;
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
