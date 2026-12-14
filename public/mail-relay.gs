/**
 * Mail-Relay für die Con-Verwaltung: Bestätigungen, Rundmails, Einladungen, „PIN vergessen“.
 * Verschickt Mails aus DEINEM Google-Konto (bis ca. 100 am Tag). Anleitung mit fertigem Code:
 * Startseite der Con-Verwaltung › (als Admin) „E-Mail-Versand einrichten“ – oder docs/E-Mail-Versand.md.
 *
 * 1. Unten bei SECRET einen langen, zufälligen Schlüssel eintragen (derselbe kommt in die Con-Verwaltung).
 * 2. Bereitstellen › Neue Bereitstellung › Web-App: „Ausführen als: Ich“, „Zugriff: Jeder“.
 */
const SECRET = 'HIER-DEN-GEHEIMEN-SCHLUESSEL-EINTRAGEN';

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (_) { return out_({ ok: false, error: 'json' }); }
  if (SECRET.length < 16 || SECRET.indexOf('HIER-') === 0 || d.secret !== SECRET) return out_({ ok: false, error: 'secret' });
  const to = String(d.to || '').trim();
  if (!/^[^\s@<>"']+@[^\s@<>"']+\.[A-Za-z]{2,}$/.test(to)) return out_({ ok: false, error: 'to' });
  const mail = { to: to, subject: String(d.subject || '').slice(0, 200), body: String(d.body || '').slice(0, 20000), name: 'Con-Verwaltung' };
  // Antwort-an (Kontaktformular unter dem Impressum): „Antworten“ geht direkt an die Person, die geschrieben hat
  const replyTo = String(d.replyTo || '').trim();
  if (/^[^\s@<>"']+@[^\s@<>"']+\.[A-Za-z]{2,}$/.test(replyTo)) mail.replyTo = replyTo;
  MailApp.sendEmail(mail);
  return out_({ ok: true });
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
