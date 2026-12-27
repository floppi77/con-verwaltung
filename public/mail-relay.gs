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
  // Fähigkeiten abfragen (die Con-Verwaltung fragt vor einer Mail mit Anhang, z. B. einer Rechnung als PDF): nichts wird verschickt
  if (d.caps === true) return out_({ ok: true, att: true });
  const to = String(d.to || '').trim();
  if (!/^[^\s@<>"']+@[^\s@<>"']+\.[A-Za-z]{2,}$/.test(to)) return out_({ ok: false, error: 'to' });
  const mail = { to: to, subject: String(d.subject || '').slice(0, 200), body: String(d.body || '').slice(0, 20000), name: String(d.name || 'Con-Verwaltung').slice(0, 80) };
  // Antwort-an (Kontaktformular unter dem Impressum): „Antworten“ geht direkt an die Person, die geschrieben hat
  const replyTo = String(d.replyTo || '').trim();
  if (/^[^\s@<>"']+@[^\s@<>"']+\.[A-Za-z]{2,}$/.test(replyTo)) mail.replyTo = replyTo;
  // Anhänge (Rechnung als PDF): bis zu 3 Dateien, je höchstens ca. 3 MB
  if (Array.isArray(d.attachments) && d.attachments.length) {
    mail.attachments = d.attachments.slice(0, 3).map(function (a) {
      return Utilities.newBlob(Utilities.base64Decode(String(a.b64 || '')), String(a.type || 'application/octet-stream'), String(a.name || 'anhang').replace(/[^A-Za-z0-9._-]+/g, '_'));
    });
  }
  // Tagesgrenze von Google erreicht? Dann wartet die Mail in der Con-Verwaltung bis morgen
  if (MailApp.getRemainingDailyQuota() < 1) return out_({ ok: false, error: 'quota' });
  MailApp.sendEmail(mail);
  return out_({ ok: true });
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
