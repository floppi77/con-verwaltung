import { type Lang, t } from '../../i18n/i18n';

/**
 * Protokoll auf Englisch. Gespeichert wird Deutsch (ein Protokoll, egal wer es wie anzeigt), übersetzt wird beim Abrufen.
 * Namen, Zahlen und Texte in „…“ bleiben, wie sie sind. Bezeichnungen der Einstellungen stehen im allgemeinen Wörterbuch
 * (en.json); hier stehen nur Sätze, die es ausschließlich im Protokoll gibt.
 */
const EN: Record<string, string> = {
  // Zustände und Werte
  eingegangen: 'received', angemeldet: 'registered', geghostet: 'ghosted', storniert: 'cancelled', Warteliste: 'Waiting list', unbekannt: 'unknown', berechnet: 'calculated',
  ja: 'yes', nein: 'no', an: 'on', aus: 'off', leer: 'empty', 'geändert': 'changed', 'gelöscht': 'deleted', bearbeitet: 'edited', umbenannt: 'renamed', angelegt: 'created', gespeichert: 'saved',
  'veröffentlicht': 'published', Entwurf: 'draft', archiviert: 'archived', freiwillig: 'optional', Pflicht: 'required', unbegrenzt: 'unlimited', Deutsch: 'German', Englisch: 'English',
  Person: 'Person', Zusage: 'Confirmation', Entscheidung: 'Decision', Ankunft: 'Arrival', 'als Helfer': 'as a helper', 'neuer admin': 'new admin', Einrichtungscode: 'Setup code', 'Orga-Link': 'Organiser link',
  // Bereiche
  Anmeldung: 'Registration', 'Übernachtung & Zimmer': 'Overnight stay & rooms', Einladungen: 'Invitations', Rundmail: 'Newsletter', Textbausteine: 'Text snippets', Con: 'Con', Cons: 'Cons', Module: 'Modules',
  Pinnwand: 'Board', 'Kochen & Einkaufen': 'Cooking & shopping', 'Küche': 'Kitchen', Rezeptsammlung: 'Recipe collection', 'Orga-Links': 'Organiser links', 'Daten nach der Con': 'Data after the con',
  Admin: 'Admin', Admins: 'Admins', 'Teilnehmer-Konten': 'Participant accounts', Konten: 'Accounts', 'E-Mail-Versand': 'Sending email', Protokoll: 'Log', 'Änderungshistorie': 'Change history', Rechnungen: 'Invoices', System: 'System',
  // Felder
  Aufenthalt: 'Stay', Zimmerart: 'Room type', Essen: 'Meals', 'E-Mail der Anmeldung': 'Email of the registration', 'mit Essen': 'with meals', 'ohne Essen': 'without meals', 'ohne Zimmerart': 'no room type', 'mit Essen (vegetarisch)': 'with meals (vegetarian)', 'mit Essen (vegan)': 'with meals (vegan)',
  Status: 'Status', Bezahlt: 'Paid', 'Helfer, ohne Kosten': 'Helper, free of charge', Betrag: 'Amount', 'Rechnungsadresse geändert': 'Billing address changed', 'Orga-Bemerkung geändert': 'Organiser note changed', 'Zurückgezahlt': 'Refunded', Betreff: 'Subject', Quelle: 'Source', Tagesgrenze: 'Daily limit',
  // Anmeldung
  'Mail an': 'Email to', 'Datenauskunft (Art. 15 DSGVO) geschickt': 'Data disclosure (Art. 15 GDPR) sent', 'Datenauskunft geschickt': 'Data disclosure sent', 'Angeforderte Datenauskunft geschickt': 'Requested data disclosure sent', 'Pinnwand-Zugang geschickt': 'Board access sent', 'Pinnwand-Zugang zurückgesetzt': 'Board access reset',
  'Zimmer zugewiesen': 'room assigned', 'Pinnwand verknüpft': 'board linked', 'Angaben geändert': 'details changed', 'Essen geändert': 'meals changed', 'Helfer geändert': 'helper changed', 'Buchung geändert': 'booking changed',
  'Zimmer zugeordnet (Zimmerplan)': 'Rooms assigned (room plan)', 'Zimmer gelöscht': 'Room deleted', 'Zimmerart gelöscht': 'Room type deleted', 'Zimmer geändert': 'Room changed', 'Zimmerart geändert': 'Room type changed',
  'Zimmer angelegt': 'Room created', 'Zimmerart angelegt': 'Room type created', 'Pinnwand-Zugänge an alle Bezahlten geschickt': 'Board access sent to everyone who has paid',
  // Einladungen, Rundmail, Textbausteine
  'Einladungen in die Warteschlange': 'Invitations queued', 'Einladungen weiter verschickt': 'Sending of invitations continued', 'Einladungslink erzeugt': 'Invitation link created', 'Von Hand eingeladen': 'Invited manually',
  'Probemail an sich selbst': 'Test email to oneself', 'Rundmail weiter verschickt': 'Sending of newsletter continued', 'Rundmail verschickt': 'Newsletter sent',
  'Hinweis zu Rechnungen und Steuern bestätigt': 'Notice on invoices and tax confirmed', 'Hinweis zu den Finanzfunktionen bestätigt': 'Notice on the finance features confirmed', 'Zahlung aus dem Kontoauszug übernommen': 'Payment taken from the bank statement', 'Neue Steuer gilt auch für bisherige Zahlungen ohne Rechnung': 'New tax also applies to earlier payments without an invoice', 'Bisherige Zahlungen ohne Rechnung behalten ihre Steuer': 'Earlier payments without an invoice keep their tax',
  'Textbaustein gelöscht': 'Text snippet deleted', 'Textbaustein gespeichert': 'Text snippet saved',
  // Pinnwand
  'Raumliste gespeichert': 'Room list saved', 'Tischliste gespeichert': 'Table list saved', 'Raumplan hochgeladen': 'Room plan uploaded', 'Raumplan gelöscht': 'Room plan deleted', 'Tische auf dem Raumplan platziert': 'Tables placed on the room plan', 'Raumskizze gespeichert': 'Room sketch saved',
  'Mitteilung gelöscht': 'Announcement deleted', 'Mitteilung geändert': 'Announcement changed', 'Mitteilung veröffentlicht': 'Announcement published', 'Essensplan gespeichert': 'Meal plan saved',
  'Rückfrage zum Essen gelöscht': 'Meal question deleted', 'Rückfrage zum Essen geändert': 'Meal question changed', 'Rückfrage zum Essen angelegt': 'Meal question created', 'Mahlzeiten-Abfrage der Anmeldung geändert': 'Meal selection in the sign-up changed', 'Mahlzeiten-Abfrage der Anmeldung angelegt': 'Meal selection in the sign-up created', 'Essensfrage der Anmeldung geändert': 'Meal question in the sign-up changed', 'Essensfrage der Anmeldung angelegt': 'Meal question in the sign-up created', 'Essensabfrage gelöscht': 'Meal poll deleted', 'Essensabfrage geändert': 'Meal poll changed', 'Essensabfrage angelegt': 'Meal poll created', 'Schnellauswahl gespeichert': 'Quick picks saved',
  'Person angelegt': 'Person created', 'PIN gesetzt': 'PIN set', 'PIN entfernt': 'PIN removed', 'Con-Einstellungen gespeichert': 'Con settings saved', 'Module geändert': 'Modules changed', 'Einstellungen der Anmeldung gespeichert': 'Registration settings saved',
  // Kochen
  'Eintrag gespeichert': 'Entry saved', 'Eintrag gelöscht': 'Entry deleted', 'Rezept gespeichert': 'Recipe saved', 'Rezept gelöscht': 'Recipe deleted', 'Allergie-Angabe gelöscht': 'Allergy information deleted', 'Allergie-Angabe geändert': 'Allergy information changed',
  'Rezept gelöscht bzw. ausgeblendet': 'Recipe deleted or hidden', 'Rezept auf das Original zurückgesetzt': 'Recipe reset to the original',
  // Admin-Bereich
  'Orga-Link erstellt': 'Organiser link created', 'Orga-Link gesperrt': 'Organiser link revoked', 'Orga-Link angezeigt': 'Organiser link shown',
  Anmeldedaten: 'Registration data', 'Pinnwand-Daten': 'Board data', 'Sensible Daten': 'Sensitive data', 'Private Nachrichten': 'Private messages',
  'Instanz eingerichtet': 'Instance set up', Angemeldet: 'Signed in', 'Passwort des Haupt-Admins mit dem Einrichtungscode zurückgesetzt': 'Main admin’s password reset with the setup code', 'Admin-Einladung angenommen': 'Admin invitation accepted',
  'Eigenes Passwort geändert': 'Own password changed', 'Benutzername geändert': 'Username changed', 'Benutzername geändert in': 'Username changed to', 'Zwei-Faktor eingeschaltet': 'Two-factor turned on', 'Zwei-Faktor ausgeschaltet': 'Two-factor turned off', 'Neue Wiederherstellungscodes': 'New recovery codes',
  'Admin eingeladen': 'Admin invited', 'Neuer Einladungslink für Admin': 'New invitation link for admin', 'Admin entfernt': 'Admin removed', 'Zwei-Faktor für Teilnehmende': 'Two-factor for participants',
  'Konto gelöscht': 'Account deleted', 'Zugang zurückgesetzt': 'Access reset', 'E-Mail-Versand ausgeschaltet': 'Sending email turned off', 'E-Mail-Versand eingerichtet': 'Sending email set up', 'Testmail verschickt': 'Test email sent',
  'Farbschema der Startseite': 'Colour scheme of the start page', 'Datenbank-Turbo ausgeschaltet': 'Database turbo turned off', 'Datenbank-Turbo eingeschaltet': 'Database turbo turned on', 'Sprache für alle': 'Language for everyone', 'Land des Veranstalters': 'Organiser’s country', 'Postanschrift für Einladungs-Mails geändert': 'Postal address for invitation emails changed',
  Deutschland: 'Germany', 'Österreich': 'Austria', Schweiz: 'Switzerland', 'Großbritannien': 'United Kingdom', USA: 'USA', 'Anderes Land': 'Other country',
  'GitHub-Verknüpfung (Update holen) geändert': 'GitHub link (get update) changed', 'Update-Hinweis wieder eingeblendet': 'Update notice shown again', 'Datenschutzhinweis angepasst': 'Privacy notice updated', 'Datenschutzhinweis: Frist für Sicherungen angepasst': 'Privacy notice: deletion period for backups updated', 'Archivierte Cons automatisch löschen': 'Delete archived cons automatically', 'Archivierte Cons automatisch gelöscht': 'Archived cons deleted automatically',
  'Protokoll aufbewahren': 'Keep the log', 'Con angelegt': 'Con created',
  // Rechnungen
  'Rechnungsaussteller geändert': 'Invoice issuer changed', 'Rechnungs-Einstellungen geändert': 'Invoice settings changed', 'Rechnung erstellt': 'Invoice created', 'Rechnung storniert': 'Invoice cancelled', 'Rechnung per Mail verschickt': 'Invoice sent by email',
  // System
  'Kennzahlen konnten nicht gesichert werden': 'Key figures could not be saved', 'Automatisch löschen': 'Delete automatically',
};
/** Sätze mit Zahlen und Namen: $1, $2 … aus dem Muster, @1, @2 … übersetzt, #1{day|days} = Zahl mit Wort in Ein- oder Mehrzahl. Ältere Einträge enthalten noch „Anmeldung(en)“. */
const RULES: [RegExp, string][] = [
  [/^Fassung (\d+) des Hinweises, Version (\S+)$/, 'Text version $1 of the notice, app version $2'],
  [/^Neue Steuer gilt auch für bisherige Zahlungen ohne Rechnung \(Umsatzsteuer (.*)\)$/, 'New tax also applies to earlier payments without an invoice (VAT $1)'],
  [/^Anmeldung (\S*\d{4}(?: \(.*\))?) (geändert|gelöscht|bearbeitet)$/, 'Registration $1 @2'],
  [/^Eingang: (.*) am (\d\d\.\d\d\.\d{4})$/, 'Received: $1 on $2'],
  [/^Mail an Anmeldung(.*)$/, 'Email to registration$1'],
  [/^Anmeldung (\S*\d{4}(?: \(.*\))?)$/, 'Registration $1'],
  [/^Zusage für (\d+) Anmeldung(?:en|\(en\))?$/, 'Confirmation for #1{registration|registrations}'],
  [/^Warteliste für (\d+) Anmeldung(?:en|\(en\))?$/, 'Waiting list for #1{registration|registrations}'],
  [/^Entscheidung für (\d+) Anmeldung(?:en|\(en\))?$/, 'Decision for #1{registration|registrations}'],
  [/^Rundmail verschickt an (\d+)$/, 'Newsletter sent to $1'],
  [/^Rechnung (\S+) erstellt \((.*)\)$/, 'Invoice $1 created ($2)'],
  [/^Rechnung (\S+) storniert \((.*)\)$/, 'Invoice $1 cancelled ($2)'],
  [/^Rechnung (\S+) per Mail verschickt$/, 'Invoice $1 sent by email'],
  [/^(Anmeldedaten|Pinnwand-Daten|Sensible Daten|Private Nachrichten) gelöscht$/, '@1 deleted'],
  [/^(Anmeldedaten|Pinnwand-Daten|Sensible Daten|Private Nachrichten) automatisch löschen$/, 'Delete automatically – @1'],
  [/^(.+) automatisch gelöscht \((\d+) (?:Tag|Tage) nach der Con\)$/, '@1 deleted automatically (#2{day|days} after the con)'],
  [/^(\d+) (?:Tag|Tage) nach der Con$/, '#1{day|days} after the con'],
  [/^nach (\d+) Monaten$/, 'after $1 months'],
  [/^(\d+) Monate$/, '$1 months'], [/^1 Stunde$/, '1 hour'], [/^1 Tag$/, '1 day'], [/^(\d+) Tage$/, '$1 days'],
  [/^E-Mail-Versand eingerichtet \((.*)\)$/, 'Sending email set up ($1)'],
  [/^Benutzername geändert in (.*)$/, 'Username changed to $1'],
  [/^Update-Hinweis für Version (\S+) ausgeblendet$/, 'Update notice for version $1 hidden'],
  [/^Erinnerung vor ([^:]+)$/, 'Reminder before $1'],
  [/^Orga-Link ([^:]+)$/, 'Organiser link $1'],
  [/^(?:Con) (\uE000\d+\uE001) gelöscht$/, 'Con $1 deleted'],
  [/^(\d+) verschickt, (\d+) fehlgeschlagen$/, '$1 sent, $2 failed'], [/^(\d+) verschickt$/, '$1 sent'],
  [/^(\d+) Cons? automatisch archiviert \(eine Woche nach dem Ende\)$/, '#1{con|cons} archived automatically (one week after the end)'],
  [/^Aufbewahrungsfrist abgelaufen, automatisch gelöscht$/, 'Retention period expired, deleted automatically'],
  [/^(\d+) Rechnung(?:en|\(en\))?, (\d+) Zahlungsunterlage(?:n|\(n\))?$/, '#1{invoice|invoices}, #2{payment record|payment records}'],
  [/^(\d+) Kont(?:o|en) vorgewarnt$/, '#1{account|accounts} warned'], [/^(\d+) Kont(?:o|en) gelöscht$/, '#1{account|accounts} deleted'],
  // „Anna Albers – Aufenthalt: Do., 21.1. – So., 24.1. (3 Nächte) → …“ (Anmeldung bearbeiten)
  [/^(.+) – (Aufenthalt|Zimmerart|Essen|E-Mail): ([\s\S]+?)( → )([\s\S]+)$/, '$1 – @2: @3$4@5'],
  [/^(.+) – (Zimmerart): ([\s\S]+)$/, '$1 – @2: $3'],
  [/^(.+) \((\d+) N(?:acht|ächte)\)$/, '$1 (#2{night|nights})'], [/^Tagesgast am (.+)$/, 'Day guest on $1'], [/^Teilnahme am (.+)$/, 'Taking part on $1'], [/^Nächte ab (.+)$/, 'Nights from $1'],
  [/^(.+) ist neu dabei: ([\s\S]+)$/, '$1 was added: @2'], [/^(.+) ist nicht mehr dabei$/, '$1 was removed'],
  [/^(ja|nein) \((.*)\)$/, '@1 ($2)'],
  [/^an (\S+@\S+)$/, 'to $1'],
];

function phrase(s: string): string {
  const hit = EN[s]; if (hit !== undefined) return hit;
  for (const [re, to] of RULES) {
    const m = s.match(re);
    if (m) return to.replace(/#(\d)\{([^|}]*)\|([^}]*)\}|([$@])(\d)/g, (_, c, one, many, k, n) => c ? m[Number(c)] + ' ' + (m[Number(c)] === '1' ? one : many) : k === '@' ? phrase(m[Number(n)] || '') : m[Number(n)] || '');
  }
  const pair = s.match(/^(.+?): ([\s\S]+)$/); // „Bezeichnung: Wert“, „Name: was geschah“
  if (pair) return phrase(pair[1]) + ': ' + phrase(pair[2]);
  const change = s.match(/^([\s\S]*) → ([\s\S]*)$/);
  if (change) return phrase(change[1]) + ' → ' + phrase(change[2]);
  return t(s, 'en');
}
/** Eine Zeile des Protokolls (Aktion, Einzelheit, Bereich, Name eines Links) in der Sprache der Anzeige. */
export function auditText(s: string, lang: Lang): string {
  if (lang !== 'en' || !s) return s;
  if (EN[s] !== undefined) return EN[s];
  // Texte von Menschen und Feldnamen in „…“ herausnehmen. Bezeichnungen wie „Feld „Raum““ stehen ganz im Wörterbuch.
  const known = s.match(/^(.+?): ([\s\S]*)$/);
  if (known && /„/.test(known[1]) && t(known[1], 'en') !== known[1]) return t(known[1], 'en') + ': ' + auditText(known[2], lang);
  const kept: string[] = [];
  const masked = s.replace(/„([^“]*)“/g, (_, x) => { kept.push('“' + x + '”'); return '\uE000' + (kept.length - 1) + '\uE001'; });
  return phrase(masked).replace(/\uE000(\d+)\uE001/g, (_, n) => kept[Number(n)] ?? '');
}
export const auditLines = (s: string, lang: Lang) => lang === 'en' ? s.split('\n').map(l => auditText(l, lang)).join('\n') : s;
