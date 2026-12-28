/*
 * Impressum der Instanz (§ 5 DDG): ein Text für alle Cons, gepflegt vom Admin unter ⚙️ Einstellungen › Impressum.
 * Gezeigt auf /impressum; Startseite, Pinnwand und Anmeldung verlinken dorthin, sobald es einen Text gibt.
 * In der Demo-Instanz steht ein erkennbar erfundenes Beispiel (Änderungen sind dort gesperrt).
 */
import { isDemo } from './demo/demo-basis';
import type { Env } from './env';
import { t, type Lang } from './i18n/i18n';
import { rules } from './land';

export const IMPRESSUM_MAX = 4000;
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const DEMO_DE = 'Beispiel: Dies ist die Demo der Con-Verwaltung. Alle Angaben hier sind erfunden und zeigen nur, wie ein Impressum aussieht.\n\n' // i18n-ok: englische Fassung daneben
  + 'Angaben gemäß § 5 Digitale-Dienste-Gesetz (DDG)\n\nSpieleverein Musterstadt e. V.\nMusterstraße 1\n12345 Musterstadt\n\n'
  + 'Vertreten durch: Maxi Mustermann (Vorsitz)\nRegistergericht: Amtsgericht Musterstadt, Registernummer: VR 0000\n\n'
  + 'Kontakt\nE-Mail: kontakt@example.org\nTelefon: 0000 000000\n\nDiese Seiten laufen mit der Software Con-Verwaltung. Verantwortlich für die Inhalte ist der oben genannte Betreiber.';

/** „Kein Impressum (nur private Veranstaltungen)“ (Einstellungen › Impressum): keine Links, kein Hinweis in der Vorabprüfung. */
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

/** Kontaktformular unter dem Impressum (nur mit Empfangsadresse und Mailversand; Senden über /kontakt.js). */
function contactForm(lang: Lang): string {
  const T = (s: string) => escapeHtml(t(s, lang));
  return '<form class="card kontakt" id="kontakt" style="display:grid;gap:12px" data-ok="' + T('Danke! Deine Nachricht ist unterwegs. Wir antworten an die angegebene E-Mail-Adresse.') + '"' +
    ' data-fail="' + T('Das hat nicht geklappt. Bitte später noch einmal versuchen oder die Kontaktangaben oben nutzen.') + '">' +
    '<h2 style="margin:0;font-size:20px">' + T('Kontaktformular') + '</h2>' +
    '<label class="lbl" for="k-name">' + T('Name') + '</label><input id="k-name" name="name" type="text" maxlength="80" required autocomplete="name">' +
    '<label class="lbl" for="k-mail">' + T('E-Mail-Adresse (für die Antwort)') + '</label><input id="k-mail" name="email" type="email" maxlength="200" required autocomplete="email">' +
    '<label class="lbl" for="k-msg">' + T('Nachricht') + '</label><textarea id="k-msg" name="message" rows="7" maxlength="3000" required minlength="5"></textarea>' +
    // für Bots: unsichtbares Feld – wer es ausfüllt, verschickt nichts
    '<div aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden"><label for="k-web">Website</label><input id="k-web" name="website" type="text" tabindex="-1" autocomplete="off"></div>' +
    '<p class="help">' + T('Deine Nachricht geht per E-Mail an die Betreiber dieser Seiten. Name, E-Mail-Adresse und Nachricht nutzen wir nur, um dir zu antworten; die Con-Verwaltung speichert sie nicht.') + '</p>' +
    '<div class="err" role="alert"></div><p class="help kontakt-ok" role="status" hidden></p>' +
    '<button class="btn btn-primary" type="submit" style="justify-self:start">' + T('Nachricht senden') + '</button></form>' +
    '<script src="/kontakt.js" defer></script>';
}

/** Seite /impressum: der Text wie eingegeben (Zeilenumbrüche bleiben), E-Mail-Adressen und Links anklickbar; darunter ggf. das Kontaktformular. */
export function impressumPage(text: string, lang: Lang, form = false): Response {
  // Links und Mail-Adressen in einem Durchgang – sonst würde ein „@“ in einem Link noch einmal als Mail-Adresse umgebaut
  const body = escapeHtml(text.trim()).replace(/\bhttps?:\/\/[^\s<]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, m =>
    /^https?:/.test(m) ? '<a href="' + m + '" rel="noopener">' + m + '</a>' : '<a href="mailto:' + m + '">' + m + '</a>');
  const html = '<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + t(rules().page, lang) + '</title><link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/style.css"><script src="/i18n.js" defer></script></head><body>' +
    '<main style="max-width:640px;margin:0 auto;padding:28px 16px 48px;display:grid;gap:16px">' +
    '<a class="btn btn-ghost btn-sm" href="/" style="justify-self:start">' + t('‹ Zur Startseite', lang) + '</a>' +
    '<h1 style="margin:0;font-size:26px">' + t(rules().page, lang) + '</h1>' +
    (text.trim()
      ? '<div class="card" translate="no" style="white-space:pre-line;line-height:1.55;overflow-wrap:anywhere">' + body + '</div>'
      : '<p class="help">' + t(rules().page === 'Impressum' ? 'Für diese Seiten ist noch kein Impressum hinterlegt.' : 'Für diese Seiten sind noch keine Kontaktangaben hinterlegt.', lang) + '</p>') +
    (form && text.trim() ? contactForm(lang) : '') +
    '</main></body></html>';
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
}
