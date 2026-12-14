/*
 * Impressum der Instanz (§ 5 DDG): ein Text für alle Cons, gepflegt vom Admin unter ⚙️ Einstellungen › Impressum.
 * Gezeigt auf /impressum; Startseite, Pinnwand und Anmeldung verlinken dorthin, sobald es einen Text gibt.
 * In der Demo-Instanz steht ein erkennbar erfundenes Beispiel (Änderungen sind dort gesperrt).
 */
import { isDemo } from './demo/demo-basis';
import type { Env } from './env';
import { t, type Lang } from './i18n/i18n';

export const IMPRESSUM_MAX = 4000;
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const DEMO_DE = 'Beispiel: Dies ist die Demo der Con-Verwaltung. Alle Angaben hier sind erfunden und zeigen nur, wie ein Impressum aussieht.\n\n'
  + 'Angaben gemäß § 5 Digitale-Dienste-Gesetz (DDG)\n\nSpieleverein Musterstadt e. V.\nMusterstraße 1\n12345 Musterstadt\n\n'
  + 'Vertreten durch: Maxi Mustermann (Vorsitz)\nRegistergericht: Amtsgericht Musterstadt, Registernummer: VR 0000\n\n'
  + 'Kontakt\nE-Mail: kontakt@example.org\nTelefon: 0000 000000\n\nDiese Seiten laufen mit der Software Con-Verwaltung. Verantwortlich für die Inhalte ist der oben genannte Betreiber.';

/** „Kein Impressum – nur private Veranstaltungen“ (Einstellungen › Impressum): keine Links, kein Hinweis in der Vorabprüfung. */
export async function impressumOff(env: Env): Promise<boolean> {
  if (isDemo(env)) return false;
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'impressum_off'").first<{ value: string }>().catch(() => null);
  return !!r && JSON.parse(r.value) === true;
}
/** Gezeigter Impressumstext ('' = keiner oder abgeschaltet); in der Demo das Beispiel. */
export async function impressumOf(env: Env, evenIfOff = false): Promise<string> {
  if (isDemo(env)) return DEMO_DE;
  if (!evenIfOff && await impressumOff(env)) return '';
  try {
    const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'impressum'").first<{ value: string }>();
    const v = r ? JSON.parse(r.value) : '';
    return typeof v === 'string' ? v : '';
  } catch { return ''; }
}

/** Seite /impressum: der Text wie eingegeben (Zeilenumbrüche bleiben), E-Mail-Adressen und Links anklickbar. */
export function impressumPage(text: string, lang: Lang): Response {
  const body = escapeHtml(text.trim())
    .replace(/\bhttps?:\/\/[^\s<]+/g, u => '<a href="' + u + '" rel="noopener">' + u + '</a>')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, m => '<a href="mailto:' + m + '">' + m + '</a>');
  const html = '<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + t('Impressum', lang) + '</title><link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/style.css"></head><body>' +
    '<main style="max-width:640px;margin:0 auto;padding:28px 16px 48px;display:grid;gap:16px">' +
    '<a class="btn btn-ghost btn-sm" href="/" style="justify-self:start">' + t('‹ Zur Startseite', lang) + '</a>' +
    '<h1 style="margin:0;font-size:26px">' + t('Impressum', lang) + '</h1>' +
    (text.trim()
      ? '<div class="card" translate="no" style="white-space:pre-line;line-height:1.55;overflow-wrap:anywhere">' + body + '</div>'
      : '<p class="help">' + t('Für diese Seiten ist noch kein Impressum hinterlegt.', lang) + '</p>') +
    '</main></body></html>';
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
}
