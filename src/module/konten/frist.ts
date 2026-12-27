/* Automatisches Löschen von Teilnehmer-Konten ohne Nutzung: Einstellung und Satz für den Datenschutztext ({Löschung Konten}). */
import type { Env } from '../../env';
import { type Lang, tf } from '../../i18n/i18n';
import { isDemo } from '../../demo/demo-basis';

export const PURGE_YEARS = [0, 1, 2, 3, 5] as const; // 0 = aus (Voreinstellung)
export const WARN_DAYS = 30; // so lange vorher kommt die Vorwarnung per E-Mail

export async function accountPurgeYears(env: Env): Promise<number> {
  if (isDemo(env)) return 3; // Demo: zeigt die Einstellung eingeschaltet (Speichern ist dort gesperrt, gelöscht wird nichts)
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'account_purge_years'").first<{ value: string }>();
  const n = r ? Number(JSON.parse(r.value)) : 0;
  return (PURGE_YEARS as readonly number[]).includes(n) ? n : 0;
}
/** {Löschung Konten}: Satzrest nach „Dein Pinnwand-Konto“ – immer gefüllt – auch wenn automatisches Löschen aus ist (dann bleibt der Platzhalter nicht leer). */
export function accountPurgeText(years: number, L: Lang = 'de'): string {
  if (!years) return tf('bleibt für künftige Cons bestehen, bis du es löschst (auf der Pinnwand unter „Anmelden & Benachrichtigungen“ › „Konto löschen“) oder uns bittest, es zu löschen.', L);
  return tf(years === 1
    ? 'bleibt für künftige Cons bestehen, bis du es löschst (auf der Pinnwand unter „Anmelden & Benachrichtigungen“ › „Konto löschen“) oder uns bittest, es zu löschen. Wird es ein Jahr lang nicht benutzt (weder angemeldet noch die Pinnwand geöffnet), löschen wir es automatisch; einen Monat vorher bekommst du eine E-Mail.'
    : 'bleibt für künftige Cons bestehen, bis du es löschst (auf der Pinnwand unter „Anmelden & Benachrichtigungen“ › „Konto löschen“) oder uns bittest, es zu löschen. Wird es {*} Jahre lang nicht benutzt (weder angemeldet noch die Pinnwand geöffnet), löschen wir es automatisch; einen Monat vorher bekommst du eine E-Mail.', L, ...(years === 1 ? [] : [years]));
}
