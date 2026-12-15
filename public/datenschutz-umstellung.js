// Ältere Datenschutztexte (Vorlage vor 0.65, deutsch und englisch, wortgleich übernommen) auf Platzhalter umstellen:
// [eckige Klammern], die die App jetzt aus den Einstellungen füllt. Nur wortgleiche Stellen – wer sie schon von Hand
// ausgefüllt hat, behält seinen Text. Reine Daten (alter Vorlagentext), deshalb nicht in der Übersetzungsprüfung.
const PAARE = [
  // seit 0.73.0: Rechnungen (Platzhalter hinter den passenden Aufzählungspunkten einfügen; nicht doppelt, wenn schon vorhanden)
  ["Angaben Rechnung", /(• deine Bemerkung an die Orga, Betrag, Verwendungszweck, ob bezahlt ist bzw\. ob du als Helfer kostenlos dabei bist, nach einer Stornierung ob und wie viel zurückgezahlt wurde, ob du vor Ort angekommen bist)(?!\n• \{Angaben Rechnung\})/, "$1\n• {Angaben Rechnung}"],
  ["Aufbewahrung Rechnungen", /(• Zahlungsunterlagen \(Name, Betrag, Verwendungszweck, Zahlungsdatum\) bewahren wir auf, solange das Gesetz es verlangt \[z\. B\. bis zu 10 Jahre nach § 147 AO – nur falls für euch zutreffend\]\.)(?!\n• \{Aufbewahrung Rechnungen\})/, "$1\n• {Aufbewahrung Rechnungen}"],
  ["Angaben Rechnung", /(• your note to the organisers, amount, payment reference, whether you have paid or are taking part free of charge as a helper, after a cancellation whether and how much was refunded, whether you have arrived on site)(?!\n• \{Angaben Rechnung\})/, "$1\n• {Angaben Rechnung}"],
  ["Aufbewahrung Rechnungen", /(• Payment records \(name, amount, payment reference, payment date\) are kept as long as the law requires \[e\.g\. up to 10 years under § 147 of the German Fiscal Code \(AO\) – only if this applies to you\]\.)(?!\n• \{Aufbewahrung Rechnungen\})/, "$1\n• {Aufbewahrung Rechnungen}"],
  ["Angaben Zimmer", "• bei Übernachtung[, falls wir danach fragen]: Geschlecht (weiblich, männlich[, divers]) und – freiwillig – ob du rauchst; beides nur für die Zimmerverteilung", "• {Angaben Zimmer}"],
  ["Angaben Tarif", "• [falls ihr Tarife anbietet:] den Tarif, den du wählst (z. B. [Vereinsmitglied, Kind, ermäßigt]) – nur für den Preis", "• {Angaben Tarif}"],
  ["Angaben Mitkochen", "(z. B. Mittag am letzten Tag), [bei Selbstversorger-Cons: ob du mitkochst und was bzw. was du mitbestellst,] und – freiwillig – Allergien", "(z. B. Mittag am letzten Tag){Angaben Mitkochen} und – freiwillig – Allergien"],
  ["Anzeige Pinnwand-Name", "• auf der Pinnwand erscheinst du als Vorname mit den ersten Buchstaben des Nachnamens (z. B. „Anna Al.“), mit Nickname in Klammern", "• {Anzeige Pinnwand-Name}"],
  ["Angaben Pinnwand-Name", "• dein Vor- und Nachname (damit dich die Pinnwand wiedererkennt) und freiwillig ein Nickname; angezeigt werden nur dein Vorname mit den ersten Buchstaben des Nachnamens (z. B. „Anna Al.“) und der Nickname. [Falls ihr „nur Nicknamen“ eingestellt habt: Auf der Pinnwand gibst du nur einen Nickname an; Vor- und Nachname werden dort nicht abgefragt.]", "• {Angaben Pinnwand-Name}"],
  ["Angaben Mitkochen", "Antworten auf Essensabfragen [bei Selbstversorger-Cons: ob du mitkochst und was bzw. was du mitbestellst]", "Antworten auf Essensabfragen{Angaben Mitkochen}"],
  ["Einladungs-Erinnerungen", "Einladungen zu künftigen Cons (je Con höchstens [eine/zwei/…] Erinnerung(en), falls die Anmeldung zuerst nur für Eingeladene offen ist – so viele, wie unter Anmeldung › „Erinnerung vorher“ angekreuzt sind), Push", "Einladungen zu künftigen Cons{Einladungs-Erinnerungen}, Push"],
  ["Hinweis Mitkochen", "nicht deine Anmeldedaten, E-Mail-Adresse oder Zahlungen. [Bei Selbstversorger-Cons: Wer bei einer Mahlzeit mitkocht und was, steht für alle auf der Pinnwand; Bestellwünsche mit Namen sieht nur die Orga.]", "nicht deine Anmeldedaten, E-Mail-Adresse oder Zahlungen.{Hinweis Mitkochen}"],
  ["Mail-Anbieter", "Mails verschicken wir über [unseren Mail-Anbieter / Brevo (Sendinblue SAS, Frankreich) / Mailjet SAS (Frankreich) / Mailgun Technologies Inc. (EU-Region) / das Google-Konto der Orga (Google Ireland Ltd. / Google LLC, USA; Data Privacy Framework)] – zutreffendes stehen lassen. Er erhält", "Mails verschicken wir über {Mail-Anbieter}. Er erhält"],
  ["Tarif sensibel", "Zimmerwunsch und [falls ihr Tarife anbietet:] der gewählte Tarif – löschen wir", "Zimmerwunsch{Tarif sensibel} – löschen wir"],
  ["Löschung Archiv", "{Löschung Pinnwand} gelöscht. [Falls „Archivierte Cons automatisch löschen“ eingeschaltet ist: Die ganze Con mit allen Daten wird 3 Monate nach dem Archivieren automatisch gelöscht.]", "{Löschung Pinnwand} gelöscht.{Löschung Archiv}"],
  ["Löschung Protokoll", "Die Einträge werden nach [12] Monaten automatisch gelöscht.", "Die Einträge werden {Löschung Protokoll} automatisch gelöscht."],
  ["Stand", "Stand: [Monat Jahr]", "{Stand}"],
  ["Con-Ort", "({Con-Datum}) in [Ort]: ", "({Con-Datum}) in {Con-Ort}: "],
  ["Angaben Zimmer", "• for overnight stays[, if we ask for it]: gender (female, male[, diverse]) and – optionally – whether you smoke; both only for allocating rooms", "• {Angaben Zimmer}"],
  ["Angaben Tarif", "• [if you offer rates:] the rate you choose (e.g. [club member, child, reduced]) – only for the price", "• {Angaben Tarif}"],
  ["Angaben Mitkochen", "(e.g. lunch on the last day), [for self-catering cons: whether you cook along and what, or what you order along,] and – optionally – allergies", "(e.g. lunch on the last day){Angaben Mitkochen} and – optionally – allergies"],
  ["Anzeige Pinnwand-Name", "• on the board you appear as your first name with the first letters of your last name (e.g. “Anna Al.”), with your nickname in brackets", "• {Anzeige Pinnwand-Name}"],
  ["Angaben Pinnwand-Name", "• your first and last name (so the board recognises you) and optionally a nickname; only your first name with the first letters of your last name (e.g. “Anna Al.”) and the nickname are shown. [If you have chosen “Nicknames only”: on the board you only enter a nickname; first and last name are not asked there.]", "• {Angaben Pinnwand-Name}"],
  ["Angaben Mitkochen", "answers to meal polls [for self-catering cons: whether you cook along and what, or what you order along]", "answers to meal polls{Angaben Mitkochen}"],
  ["Einladungs-Erinnerungen", "invitations to future cons (per con at most [one/two/…] reminder(s) if registration is at first open to invited people only – as many as are ticked under Registration › “Reminder before”), push", "invitations to future cons{Einladungs-Erinnerungen}, push"],
  ["Hinweis Mitkochen", "not your registration data, email address or payments. [For self-catering cons: who cooks what for a meal is shown to everyone on the board; order wishes with names are only seen by the organisers.]", "not your registration data, email address or payments.{Hinweis Mitkochen}"],
  ["Mail-Anbieter", "we send emails via [our email provider / Brevo (Sendinblue SAS, France) / Mailjet SAS (France) / Mailgun Technologies Inc. (EU region) / the organisers' Google account (Google Ireland Ltd. / Google LLC, USA; Data Privacy Framework)] – keep what applies. It receives", "we send emails via {Mail-Anbieter}. It receives"],
  ["Tarif sensibel", "room wish and [if you offer rates:] the chosen rate – is deleted", "room wish{Tarif sensibel} – is deleted"],
  ["Löschung Archiv", "is deleted {Löschung Pinnwand}. [If “Automatically delete archived cons” is switched on: the whole con with all its data is deleted automatically 3 months after archiving.]", "is deleted {Löschung Pinnwand}.{Löschung Archiv}"],
  ["Löschung Protokoll", "The entries are deleted automatically after [12] months.", "The entries are deleted automatically {Löschung Protokoll}."],
  ["Stand", "Last updated: [month year]", "{Stand}"],
  ["Con-Ort", "({Con-Datum}) in [place]: ", "({Con-Datum}) in {Con-Ort}: "]
];
const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** [Platzhalter, Muster der alten Stelle, Ersatz] – wie PURGE_FIX in verwaltung.js */
export const UMSTELLUNG = PAARE.map(([k, alt, neu]) => [k, alt instanceof RegExp ? alt : new RegExp(esc(alt)), alt instanceof RegExp ? neu : neu.replace(/\$/g, '$$$$')]);
