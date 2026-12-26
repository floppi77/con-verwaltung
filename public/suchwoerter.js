// Suchwörter für „Springe zu …“ in der Verwaltung: je Bereich, was Menschen dafür tippen – immer Deutsch UND Englisch (auch amerikanisch),
// egal in welcher Sprache die Seite gerade steht. Wird nie angezeigt, deshalb ohne Übersetzung. Prüfung: test/suchwoerter.test.ts.
// Neuer Bereich: hier eintragen. Wörter, die nur mit einem Modul stimmen, stehen unter dessen Namen (sonst führte die Suche ins Leere).
export const SECTION_WORDS = {
  ueberblick: { de: 'Überblick Übersicht Start Startseite Dashboard Zahlen Kennzahlen Aufgaben Statistik', en: 'overview dashboard home start numbers figures key tasks to-do todo statistics stats' }, // i18n-ok: Suchwörter
  con: { de: 'Ort Adresse Anschrift Datum Uhrzeit Zeitraum Termin Beginn Ende Zeitzone Tage Veranstaltungsort Vorlage Dauer', en: 'location address venue place date dates time times period start end begin time zone timezone days template duration schedule' }, // i18n-ok: Suchwörter
  aussehen: { de: 'Name Aussehen Untertitel Farbe Farben Farbschema Farbwahl Design Theme Pastell Vorschau Symbol Logo Favicon Bild', en: 'name title appearance look subtitle colour colours color colors colour scheme color scheme design theme pastel preview icon logo favicon image branding' }, // i18n-ok: Suchwörter
  module: { de: 'Module Modul Funktionen Funktion einschalten ausschalten aktivieren abschalten Bausteine', en: 'modules module features feature functions enable disable turn on off switch activate add-ons' }, // i18n-ok: Suchwörter
  historie: { de: 'Änderungshistorie Historie Verlauf Änderungen rückgängig wiederherstellen zurückholen', en: 'change history changes undo restore revert versions' }, // i18n-ok: Suchwörter
  anmeldung: { de: 'Anmeldung Anmeldeformular Formular Anmeldeschluss Frist Fristen Plätze Warteliste Kapazität Teilnehmerzahl Anmeldelink öffnen schließen Kinder Unter 18 Minderjährige', en: 'registration sign-up signup form deadline deadlines places spots seats capacity limit waiting list waitlist registration link open close children kids under 18 minors', // i18n-ok: Suchwörter
    zahlung: 'Storno Stornierung Stornofrist Rückzahlung cancellation deadline policy refund' }, // i18n-ok: Suchwörter
  texte: { de: 'Texte Infotext Datenschutz DSGVO Datenschutztext Hausordnung Hausregeln Mails E-Mails Zusage Absage Platzhalter Vorlage', en: 'texts text info privacy policy gdpr house rules emails e-mails mails confirmation rejection placeholders template wording', // i18n-ok: Suchwörter
    zahlung: 'Zahlungsinfo Überweisung überweisen Konto Kontodaten Bankverbindung Bank IBAN BIC QR-Code Zahlungsfrist payment information details bank transfer account qr code payment deadline' }, // i18n-ok: Suchwörter
  meldungen: { de: 'Meldungen Meldung melden gemeldet Beschwerde Moderation Beiträge entfernen Datenschutz-Beschwerde Regeln', en: 'reports report reported complaint complaints moderation remove posts data protection complaint rules' }, // i18n-ok: Suchwörter
  rechtliches: { de: 'Rechtliches Recht Gesetz Widerruf Widerrufsrecht Rücktritt Pauschalreise Reiseveranstalter Sicherungsschein Formblatt Zahlungsart zahlungspflichtig Regeln melden Meldung Meldungen Beschwerde Jugendschutz', en: 'legal law withdrawal right to cancel package travel package holiday organiser organizer insolvency certificate payment method terms rules report reports moderation complaint online safety' }, // i18n-ok: Suchwörter
  zimmer: { de: 'Übernachtung Zimmer Zimmerart Zimmerarten Betten Bett Unterkunft Schlafplatz Tagesgast Tagesgäste Geschlecht', en: 'overnight stay rooms room types beds bed accommodation lodging sleeping day guest guests visitors gender' }, // i18n-ok: Suchwörter
  essen: { de: 'Verpflegung Mahlzeiten vegetarisch vegan', en: 'meals catering board vegetarian vegan', // i18n-ok: Suchwörter
    zahlung: 'Preise Preis Kosten Tarif Tarife Ermäßigung Rabatt Teilnahmebeitrag Kinder children kids prices price cost costs fee fees rate rates tariff discount reduction' }, // i18n-ok: Suchwörter
  rechnung: { de: 'Rechnung Rechnungen Beleg Quittung Steuer Umsatzsteuer Mehrwertsteuer MwSt PDF Storno Stornorechnung Rechnungsnummer Firma', en: 'invoice invoices invoicing receipt billing bill tax vat sales tax pdf cancellation credit note company' }, // i18n-ok: Suchwörter
  ausgaben: { de: 'Ausgaben Einnahmen Gewinn Verlust GuV Ergebnis Bilanz Kosten Belege Saldo Buchhaltung', en: 'expenses expense spending income revenue profit loss statement result balance costs receipts accounting bookkeeping' }, // i18n-ok: Suchwörter
  anmeldungen: { de: 'Anmeldungen Teilnehmende Teilnehmer Teilnehmerliste Gäste Warteliste Zusage zusagen Absage stornieren Stornierung Bemerkungen Helfer Papierkorb gelöscht Datenauskunft Auskunft', en: 'registrations participants attendees guests list waiting list waitlist confirm approve decline cancel cancellation notes helper helpers volunteers trash bin deleted data disclosure gdpr request', // i18n-ok: Suchwörter
    zahlung: 'bezahlt Zahlung Zahlungen Zahlungseingang Überweisung Rückzahlung Erstattung Kontoabgleich Kontoauszug Zahlungserinnerung Mahnung paid payment payments incoming bank transfer refund refunds bank statement reconciliation import payment reminder' }, // i18n-ok: Suchwörter
  zimmerplan: { de: 'Zimmerplan Zimmerverteilung Zimmerbelegung Betten zuweisen Zimmerwunsch Wünsche', en: 'room plan room allocation assignment assign occupancy beds roommates wishes' }, // i18n-ok: Suchwörter
  ankunft: { de: 'Ankunft Anreise Check-in Checkin einchecken angekommen Empfang Schlüssel abhaken', en: 'arrival arrivals arrived check-in check in checkin reception front desk keys tick off' }, // i18n-ok: Suchwörter
  export: { de: 'Export Druck drucken Excel CSV Tabelle Liste Teilnehmerliste Schlüsselliste Namensschilder Namen herunterladen', en: 'export print printing excel csv spreadsheet list participant list key list name badges badge name tags download' }, // i18n-ok: Suchwörter
  einladungen: { de: 'Einladung Einladungen einladen Einladungslink frühere Teilnehmende', en: 'invitation invitations invite invites invitation link previous participants' }, // i18n-ok: Suchwörter
  rundmail: { de: 'Rundmail Mail Mails E-Mail Newsletter Mail an alle Rundschreiben Erinnerung', en: 'group email mailing newsletter email emails mail to all everyone reminder' }, // i18n-ok: Suchwörter
  essensplan: { de: 'Essensplan Essen Mahlzeiten Speiseplan Menü Frühstück Mittagessen Abendessen Essenszeiten', en: 'meal plan food meals menu breakfast lunch dinner supper meal times' }, // i18n-ok: Suchwörter
  essensabfragen: { de: 'Essensabfrage Essensabfragen Essen Umfrage Abfrage Pizza', en: 'meal poll polls food survey pizza' }, // i18n-ok: Suchwörter
  kueche: { de: 'Küche Küchenliste Küchen-Link Essen Allergien Allergie Unverträglichkeiten vegetarisch vegan Ernährung', en: 'kitchen kitchen list kitchen link food allergies allergy intolerances dietary diet vegetarian vegan' }, // i18n-ok: Suchwörter
  kochen: { de: 'Kochen Kochteam Einkaufen Einkauf Einkaufsliste Bestellung Selbstversorger', en: 'cooking cook team shopping shopping list groceries order orders self-catering' }, // i18n-ok: Suchwörter
  rezepte: { de: 'Rezepte Rezept Rezeptsammlung Kochanleitung Zutaten Allergene', en: 'recipes recipe collection cooking instructions ingredients allergens' }, // i18n-ok: Suchwörter
  raeume: { de: 'Spieltische Tische Tisch Tischfelder eigene Felder Regelerklärer', en: 'gaming tables table fields custom fields rules explainer', // i18n-ok: Suchwörter
    raeume: 'Räume Raum Spielräume Saal Tischliste Tischnummer Raumplan Grundriss Karte Lageplan rooms room spaces hall table list table numbers floor plan room map layout' }, // i18n-ok: Suchwörter
  schnellauswahl: { de: 'Schnellauswahl Kneipenquiz Quiz Clocktower Werwölfe Fillergames Spielvorlagen', en: 'quick pick picks pub quiz clocktower werewolves werewolf filler games presets' }, // i18n-ok: Suchwörter
  personen: { de: 'Personen Person PIN PINs Zugang Zugänge Pinnwand-Zugang Nickname wer darf', en: 'people persons pin pins access board access login nickname who can' }, // i18n-ok: Suchwörter
  infos: { de: 'Mitteilung Mitteilungen Nachricht Nachrichten Ankündigung Push Durchsage Hinweis WLAN', en: 'announcement announcements message messages news push notification notice wifi wi-fi' }, // i18n-ok: Suchwörter
  programm: { de: 'Programm Programmpunkte Begrüßung Turnier Turniere Quiz Veranstaltung Kalender', en: 'programme program items agenda schedule welcome opening tournament tournaments quiz event events calendar' }, // i18n-ok: Suchwörter
  druck: { de: 'Aushang Aushänge Plakat Poster Orga-Hinweise drucken PDF Tischaufsteller QR-Code', en: 'notice poster posters sign organiser organizer notes print pdf table tents table cards qr code' }, // i18n-ok: Suchwörter
  spiele: { de: '', en: '', // i18n-ok: Suchwörter
    spiele: 'Spiele Spieleliste mitgebracht Mitbringen Wunschspiele Ausleihen games game list brought bring wished wishlist lend borrow', // i18n-ok: Suchwörter
    flohmarkt: 'Flohmarkt Verkaufen Verkauf Angebote flea market marketplace sell sale selling offers' }, // i18n-ok: Suchwörter
  orgalinks: { de: 'Orga-Link Orga-Links Orga Helfer Zugang Zugänge Team sperren', en: 'organiser organisers organizer organizers link links staff team helpers volunteers access revoke' }, // i18n-ok: Suchwörter
  datenschutz: { de: 'Daten löschen Daten nach der Con Datenschutz DSGVO aufräumen Löschfrist automatisch', en: 'delete data data after the con privacy gdpr erase clean up cleanup retention automatic deletion' }, // i18n-ok: Suchwörter
  protokoll: { de: 'Protokoll Aktivität wer hat was geändert Logbuch', en: 'log audit log activity who changed what' }, // i18n-ok: Suchwörter
};
/** Alle Suchwörter eines Bereichs; mods: eingeschaltete Module der Con (fehlt eins, gilt es als an). */
export const wordsFor = (id, mods = {}) => Object.entries(SECTION_WORDS[id] || {}).filter(([k]) => k === 'de' || k === 'en' || mods[k] !== false).map(([, v]) => v).join(' ');
/** Ausgeschaltete Module, nach denen man trotzdem sucht. */
export const MODULE_WORDS = {
  zahlung: 'Preise Preis Zahlung Zahlungen Zahlungseingang bezahlt Überweisung Rückzahlung IBAN Konto Tarif Tarife Storno Kosten Betrag prices price payment payments paid bank transfer refund account rates fees costs incoming payments', // i18n-ok: Suchwörter
  zimmer: 'Zimmer Zimmerplan Zimmerverteilung Übernachtung Unterkunft Betten Schlüssel rooms room plan lodging accommodation overnight beds keys room allocation', // i18n-ok: Suchwörter
  raeume: 'Räume Raum Spielräume Tischliste Tischnummer Raumplan Karte Tischaufsteller rooms spaces table list table numbers floor plan map table tents', // i18n-ok: Suchwörter
  einladungen: 'Einladungen Einladung einladen invitations invitation invite', rundmail: 'Rundmail Mail an alle Zahlungserinnerung newsletter group email mailing reminder', // i18n-ok: Suchwörter
  essen: 'Essen Essensplan Küche Mahlzeiten Allergien Verpflegung food meals meal plan kitchen allergies catering', programm: 'Programm Programmpunkte Turnier Begrüßung programme program tournament schedule events', // i18n-ok: Suchwörter
  schnellauswahl: 'Schnellauswahl Kneipenquiz Werwölfe quick picks pub quiz werewolves', konten: 'Konten Konto Zugang Benutzername accounts account access username login', // i18n-ok: Suchwörter
};
