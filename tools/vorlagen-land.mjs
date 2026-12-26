// Vorlagen für Impressum/Kontaktseite und Datenschutz je Land (außer Deutschland: docs/Impressum-Vorlage.md, docs/Datenschutz-Vorlage.md).
// tools/datenschutz-vorlage.mjs baut daraus public/impressum-vorlage.js und public/datenschutz-vorlage.js.
// Datenschutz: AT, CH, GB und XX entstehen aus der deutschen bzw. englischen Grundfassung durch die Ersetzungen unten. Trifft eine Stelle nicht
// mehr zu (Grundfassung geändert), bricht das Werkzeug ab – so veraltet keine Fassung unbemerkt. USA: eigener Text.
// Quellen und offene Punkte: docs/Rechtsraeume.md. Alle Fassungen sind Entwürfe, nicht rechtlich geprüft.

const SOFT_DE = 'Diese Seiten laufen mit der Software Con-Verwaltung. Verantwortlich für die Inhalte ist der oben genannte Betreiber.';
const SOFT_EN = 'These pages run on the Con-Verwaltung software. The operator named above is responsible for the content.';

export const IMPRESSUM = {
  AT: {
    de: `Angaben gemäß § 5 E-Commerce-Gesetz (ECG) und Offenlegung gemäß § 25 Mediengesetz

[Name des Vereins, der Firma bzw. Vor- und Nachname]
[Straße und Hausnummer]
[Postleitzahl und Ort], Österreich

Vertreten durch: [Namen der vertretungsbefugten Personen – bei Vereinen und Firmen, sonst Zeile streichen]
ZVR-Zahl: [Nummer im Zentralen Vereinsregister – nur bei Vereinen, sonst Zeile streichen]
Firmenbuchnummer: [FN …], Firmenbuchgericht: [Gericht] – [nur bei eingetragenen Firmen, sonst Zeile streichen]
UID-Nummer: [ATU … – falls vorhanden, sonst Zeile streichen]
Aufsichtsbehörde, Kammer oder Berufsverband: [nur falls zutreffend, sonst Zeile streichen]

Vereinszweck bzw. Unternehmensgegenstand: [z. B. Förderung des Brettspiels und Veranstaltung von Spieletreffen]
Grundlegende Richtung dieser Seiten: Information und Anmeldung zu unseren Veranstaltungen [bitte anpassen]

Kontakt
E-Mail: [Kontaktadresse]
Telefon: [Telefonnummer – oder Zeile streichen, wenn unter dem Impressum das Kontaktformular steht]

${SOFT_DE}
`,
    en: `Information according to section 5 of the Austrian E-Commerce Act (ECG) and disclosure according to section 25 of the Austrian Media Act

[Name of the association or company, or first and last name]
[Street and house number]
[Postcode and town], Austria

Represented by: [names of the authorised representatives – associations and companies, otherwise delete the line]
ZVR number: [number in the central register of associations – associations only, otherwise delete the line]
Company register number: [FN …], register court: [court] – [registered companies only, otherwise delete the line]
VAT ID (UID): [ATU … – if any, otherwise delete the line]
Supervisory authority, chamber or professional body: [only if applicable, otherwise delete the line]

Purpose of the association or business: [e.g. promoting board games and organising gaming events]
Editorial line of these pages: information about and registration for our events [please adapt]

Contact
Email: [contact address]
Phone: [phone number – or delete the line if the contact form is shown below the legal notice]

${SOFT_EN}
`,
  },
  CH: {
    de: `[Name des Vereins, der Firma bzw. Vor- und Nachname]
[Strasse und Hausnummer]
[Postleitzahl und Ort], Schweiz

Vertreten durch: [Name der vertretungsberechtigten Person – bei Vereinen und Firmen, sonst Zeile streichen]
UID: [CHE-… – falls vorhanden, sonst Zeile streichen]

Kontakt
E-Mail: [Kontaktadresse]
Telefon: [Telefonnummer – freiwillig, sonst Zeile streichen]

${SOFT_DE}
`,
    en: `[Name of the association or company, or first and last name]
[Street and house number]
[Postcode and town], Switzerland

Represented by: [name of the authorised person – associations and companies, otherwise delete the line]
UID: [CHE-… – if any, otherwise delete the line]

Contact
Email: [contact address]
Phone: [phone number – optional, otherwise delete the line]

${SOFT_EN}
`,
  },
  GB: {
    en: `Who runs these pages

[Name of the club, charity or company, or your full name]
[Postal address, including postcode], United Kingdom

Company number: [number], registered in [England and Wales / Scotland / Northern Ireland], registered office: [address] – [limited companies only, otherwise delete the line]
Charity number: [number] – [registered charities only, otherwise delete the line]
VAT registration number: [GB … – only if registered for VAT, otherwise delete the line]
Supervisory authority or trade register: [only if applicable, otherwise delete the line]

Contact
Email: [contact address]
Phone: [optional, otherwise delete the line]

${SOFT_EN}
`,
  },
  US: {
    en: `Who runs these pages

[Name of the club, organization or company, or your full name]
[Mailing address: street, city, state, ZIP code]
[Legal status, e.g. a 501(c)(3) nonprofit organization in the state of … – otherwise delete the line]

Contact
Email: [contact address]
Phone: [optional, otherwise delete the line]

${SOFT_EN}
`,
  },
  XX: {
    de: `[Name des Vereins, der Firma bzw. Vor- und Nachname]
[Straße und Hausnummer]
[Postleitzahl und Ort]
[Land]

[Weitere Pflichtangaben nach dem Recht eures Landes, z. B. vertretungsberechtigte Person, Registernummer, Steuernummer – sonst Zeile streichen]

Kontakt
E-Mail: [Kontaktadresse]
Telefon: [freiwillig, sonst Zeile streichen]

${SOFT_DE}
`,
    en: `[Name of the association or company, or first and last name]
[Street and house number]
[Postcode and town]
[Country]

[Any other details your country's law requires, e.g. authorised representative, register number, tax number – otherwise delete the line]

Contact
Email: [contact address]
Phone: [optional, otherwise delete the line]

${SOFT_EN}
`,
  },
};

/* ---------- Datenschutz ---------- */
const between = (from, to) => ({ from, to }); // Abschnitt von … bis vor … ersetzen
const BASE_DE = { keep: '[z. B. bis zu 10 Jahre nach § 147 AO – nur falls für euch zutreffend]', auth: 'bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel bei [zuständige Landesbehörde, z. B. „dem/der Landesbeauftragten für Datenschutz in …“].' };
const BASE_EN = { keep: '[e.g. up to 10 years under § 147 of the German Fiscal Code (AO) – only if this applies to you]', auth: 'You can also lodge a complaint with a data protection supervisory authority, for example [the competent authority, e.g. “the State Commissioner for Data Protection in …”].',
  german: '[If you also publish the German version: If the German and English versions differ, the German version applies.]\n\n' };
const LEGAL_DE = between('### Rechtsgrundlagen', '### Wer deine Daten sieht'), LEGAL_EN = between('### Legal bases', '### Who sees your data');

const legalOpen = (de, law, health) => de ? `### Warum wir das dürfen

- **Durchführung der Veranstaltung:** Anmeldung, Zimmer, Verpflegung, Bezahlung, Check-in, Pinnwand sowie organisatorische E-Mails an Angemeldete (z. B. Bestätigung, Infos zur Anreise, Zahlungserinnerung).
- **Deine ausdrückliche Einwilligung:** Einladungen zu künftigen Cons{Einladungs-Erinnerungen}, Push-Benachrichtigungen, E-Mail-Adresse auf der Pinnwand. Angaben zu **Allergien und Unverträglichkeiten** sind Gesundheitsdaten${health}; auch die **Ernährungsform**, die Angabe, **ob du rauchst**, und Hinweise in deiner **Bemerkung** können Rückschlüsse auf Gesundheit oder Weltanschauung zulassen. Du gibst sie freiwillig an und willigst damit ausdrücklich ein, dass Orga und Küche sie nur für dein Essen bzw. die Zimmerverteilung nutzen.
- **Sicherer Betrieb:** Schutz vor Missbrauch (Sperren nach Fehlversuchen), Fehlersuche.
- **Gesetzliche Pflichten:** Aufbewahrung von Zahlungsunterlagen, [falls zutreffend].

${law}

Eine Einwilligung kannst du jederzeit für die Zukunft widerrufen: Einladungen über den Abmelde-Link in jeder Einladung, Allergien, Raucherangabe und Pinnwand-E-Mail durch Löschen bzw. „Keine Angabe“ in der App, im Übrigen per Mail an [Kontaktadresse].

` : `### Why we may do this

- **Running the event:** registration, rooms, meals, payment, check-in, board and organisational emails to registered people (e.g. confirmation, travel information, payment reminder).
- **Your explicit consent:** invitations to future cons{Einladungs-Erinnerungen}, push notifications, email address on the board. Information on **allergies and intolerances** is health data${health}; your **diet**, whether **you smoke** and remarks in your **note** can also allow conclusions about your health or beliefs. You give this information voluntarily and thereby explicitly consent to the organisers and the kitchen using it only for your meals or the room allocation.
- **Secure operation:** protection against misuse (blocking after failed attempts), troubleshooting.
- **Legal obligations:** keeping payment records, [if applicable].

${law}

You can withdraw consent at any time with effect for the future: invitations via the unsubscribe link in every invitation; allergies, smoking and board email by deleting them or choosing “Not specified” in the app; everything else by email to [contact address].

`;
const noArticle = [[' (Art. 6 Abs. 1 lit. f DSGVO)', ''], [', Art. 6 Abs. 1 lit. f DSGVO)', ')']];

export const DATENSCHUTZ = {
  AT: {
    de: [[BASE_DE.keep, '[z. B. 7 Jahre nach § 132 BAO – nur falls für euch zutreffend]'],
      [BASE_DE.auth, 'bei der Österreichischen Datenschutzbehörde beschweren (www.dsb.gv.at).']],
    en: [[BASE_EN.keep, '[e.g. 7 years under section 132 of the Austrian Federal Fiscal Code (BAO) – only if this applies to you]'],
      [BASE_EN.auth, 'You can also lodge a complaint with the Austrian Data Protection Authority (Datenschutzbehörde, www.dsb.gv.at).'], [BASE_EN.german, '']],
  },
  CH: {
    de: [[LEGAL_DE, legalOpen(true, 'Es gilt das Schweizer Datenschutzgesetz (DSG). [Meldet ihr gezielt Personen aus der EU an, kann zusätzlich die DSGVO gelten – bitte fachlich prüfen lassen, sonst streichen.]', ' und damit besonders schützenswerte Personendaten (Art. 5 lit. c DSG)')],
      [' (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO)', ''],
      ['Cloudflare ist nach dem EU-US Data Privacy Framework zertifiziert.', 'Daten können dabei auch in die USA gelangen; Cloudflare gibt an, nach dem Swiss-U.S. Data Privacy Framework zertifiziert zu sein [bitte auf www.dataprivacyframework.gov prüfen].'],
      [BASE_DE.keep, '[z. B. 10 Jahre nach Art. 958f OR – nur falls für euch zutreffend]'],
      ['Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch gegen Verarbeitungen auf Grund berechtigten Interesses (Art. 15–21 DSGVO).', 'Du hast nach dem Datenschutzgesetz das Recht auf Auskunft (Art. 25 DSG), auf Herausgabe oder Übertragung deiner Daten, auf Berichtigung und Löschung, und du kannst der Bearbeitung widersprechen.'],
      ['Du kannst dich außerdem ' + BASE_DE.auth, 'Du kannst dich außerdem an den Eidgenössischen Datenschutz- und Öffentlichkeitsbeauftragten (EDÖB, www.edoeb.admin.ch) wenden.']],
    en: [[LEGAL_EN, legalOpen(false, 'The Swiss Federal Act on Data Protection (FADP) applies. [If you specifically address people from the EU, the GDPR may apply as well – please have this checked, otherwise delete.]', ' and therefore sensitive personal data (Art. 5(c) FADP)')],
      [' (legitimate interest, Art. 6(1)(f) GDPR)', ''],
      ['Cloudflare is certified under the EU-US Data Privacy Framework.', 'Data may also reach the USA; Cloudflare states that it is certified under the Swiss-U.S. Data Privacy Framework [please check at www.dataprivacyframework.gov].'],
      [BASE_EN.keep, '[e.g. 10 years under Art. 958f of the Swiss Code of Obligations – only if this applies to you]'],
      ['You have the right of access, rectification, erasure, restriction of processing, data portability and to object to processing based on legitimate interest (Art. 15–21 GDPR).', 'Under the Data Protection Act you have the right of access (Art. 25 FADP), to receive or transfer your data, to have it corrected and deleted, and you can object to its processing.'],
      [BASE_EN.auth, 'You can also contact the Federal Data Protection and Information Commissioner (FDPIC, www.edoeb.admin.ch).'], [BASE_EN.german, '']],
  },
  GB: {
    en: [['(Art. 6(1)(b) GDPR)', '(Art. 6(1)(b) UK GDPR)'], ['(Art. 6(1)(a) GDPR)', '(Art. 6(1)(a) UK GDPR)'], ['(Art. 9 GDPR)', '(Art. 9 UK GDPR)'], ['Art. 9(2)(a) GDPR applies: you give this information voluntarily and thereby consent', 'Art. 9(2)(a) UK GDPR applies: you give this information voluntarily and thereby explicitly consent'],
      ['(Art. 6(1)(f) GDPR)', '(Art. 6(1)(f) UK GDPR)'], ['Art. 6(1)(f) GDPR)', 'Art. 6(1)(f) UK GDPR)'], ['(Art. 6(1)(c) GDPR)', '(Art. 6(1)(c) UK GDPR)'], ['(Art. 15–21 GDPR)', '(Art. 15–21 UK GDPR)'],
      ['[If applicable: data protection officer: name, email.]', '[If applicable: data protection officer: name, email.]\n[If you pay the data protection fee: ICO registration number …, otherwise delete the line.]'],
      ['[stored in the EU – please check for your instance: Cloudflare dashboard › D1 › database › location/jurisdiction]', '[stored in … – please check for your instance: Cloudflare dashboard › D1 › database › location/jurisdiction]'],
      ['Cloudflare is certified under the EU-US Data Privacy Framework.', 'data may also reach the USA; Cloudflare states that it is certified under the UK Extension to the EU-US Data Privacy Framework [please check at www.dataprivacyframework.gov].'],
      [BASE_EN.keep, '[e.g. 6 years for VAT records – only if this applies to you]'],
      [BASE_EN.auth, '**Complaints about how we handle your data:** please tell us first, using “Data protection complaint” at the bottom of the registration page or the board, or by email to [contact address]. We confirm receipt within 30 days, look into it and tell you the outcome. You can also complain to the Information Commissioner’s Office (ICO, www.ico.org.uk) at any time.'],
      [BASE_EN.german, '']],
  },
  XX: {
    de: [[LEGAL_DE, legalOpen(true, '[Welches Datenschutzgesetz gilt in eurem Land? Bitte hier nennen, ebenso die Rechtsgrundlagen, falls euer Recht sie verlangt.]', '')],
      [' (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO)', ''],
      [BASE_DE.keep, '[Frist nach dem Recht eures Landes]'], [' (Art. 15–21 DSGVO)', ' [bitte an das Recht eures Landes anpassen]'],
      ['bei [zuständige Landesbehörde, z. B. „dem/der Landesbeauftragten für Datenschutz in …“]', 'bei [zuständige Behörde eures Landes, sonst Satz streichen]']],
    en: [[LEGAL_EN, legalOpen(false, '[Which data protection law applies in your country? Please name it here, and the legal bases if your law requires them.]', '')],
      [' (legitimate interest, Art. 6(1)(f) GDPR)', ''],
      [BASE_EN.keep, '[period under your country’s law]'], [' (Art. 15–21 GDPR)', ' [please adapt to your country’s law]'],
      ['[the competent authority, e.g. “the State Commissioner for Data Protection in …”]', '[the competent authority in your country, otherwise delete the sentence]'], [BASE_EN.german, '']],
  },
};

/** USA: eigener Text (kein einheitliches Bundesgesetz; Aufbau nach den Angaben, die Kalifornien verlangt). */
export const DATENSCHUTZ_US = `Privacy Policy for Registration

Effective date: [month, day, year]

This policy explains what information [name of the organization or person] ("we") collects when you register for {Con} ({Con-Datum}) in {Con-Ort} or use the game table board, how we use it, and the choices you have.

Who we are

[Name of the organization or person], [mailing address], email: [contact address].

Information we collect

When you register (for you and the people you register with you):
• first name, last name, nickname (optional), email address (optional for companions)
• day guest or overnight stay, your days or nights, room type, room request, assigned room
• {Angaben Zimmer}
• {Angaben Tarif}
• meals, diet (regular, vegetarian, vegan), your answers about individual meals{Angaben Mitkochen} and – only if you choose to tell us – allergies and intolerances
• your note to the organizers, amount, payment reference, whether you have paid, refunds, whether you have arrived on site
• {Angaben Rechnung}
• the organizers' notes on your registration
• whether you would like invitations to future cons

Your board account (once your registration is confirmed and paid; board: {Pinnwand}):
• name, nickname, email address, username, optionally a password (only as a check value), the key for two-factor sign-in if switched on, your sign-in links (only as a check value, valid for 14 days), when you last signed in and last used the account
• {Anzeige Pinnwand-Name}

On the game table board (if you use it):
• {Angaben Pinnwand-Name}
• the tables you join or open, your comments and messages in the table chat, flea market and direct messages, games you bring or wish for, answers to meal polls{Angaben Mitkochen}
• if you switch on notifications: a technical address of your browser for push messages

Technical information:
• if the page crashes: the place, error message, version and type of device, without names or what you typed; deleted after 60 days
• after wrong PIN or password entries: your IP address for a short time to block further attempts; deleted at the latest 24 hours after the block ends
• your browser's storage keeps your registration, your board sign-in and settings on your device. We use no advertising or analytics cookies.

How we use your information

We use it to run the event: registration, rooms, meals, payment, check-in, the board, and emails about your registration. We send invitations to future cons only if you agreed; every invitation has an unsubscribe link{Einladungs-Erinnerungen}. Allergies, intolerances and dietary information are used only for your meals and are given only to the organizers and the kitchen. By entering them you consent to this use. You can leave them out or delete them at any time.

Who receives your information

• the organizers of the con
• the kitchen: numbers per meal, diets and – with names – allergies and intolerances
• [If applicable: the accommodation: a list with names and rooms]
• other participants: only your board name, the tables you play at and what you write on the board{Hinweis Mitkochen}
• service providers that run the app for us: Cloudflare, Inc. (hosting), {Mail-Anbieter} (sending email), and, only if you switch on notifications, your browser vendor (e.g. Apple, Google, Mozilla)
• {Zahlungsdienste}

We do not sell your personal information and do not share it for advertising. [Please check that this is true for you.]

How long we keep it

• Sensitive information – allergies and intolerances, diet, smoking, your note, gender, “under 18” with supervising person, room request{Tarif sensibel} – is deleted {Löschung sensible Daten}.
• Private messages on the board and push subscriptions are deleted {Löschung Nachrichten}.
• The remaining registration data is deleted {Löschung Anmeldedaten}.
• Payment records are kept as long as the law requires [e.g. 7 years].
• {Aufbewahrung Rechnungen}
• Board data is deleted {Löschung Pinnwand}.{Löschung Archiv}
• Your board account {Löschung Konten}
• The organizers' change log is deleted {Löschung Protokoll}. Backups are deleted after 7 days.

Reviewing and changing your information

You can view, change and download your information under “My registration” (via your personal link, or on {Anmeldelink} with “Resend the link”) and in your board account. You can also ask us by email to [contact address] to access, correct or delete it. [Several states give residents additional rights. Please check whether those laws apply to you and add what is required.]

Children

The con may accept participants under 18 only together with a supervising adult. Children under 13 may not register or create an account themselves; a parent or guardian enters their information. If you believe a child under 13 has given us information directly, contact us and we will delete it.

Do Not Track

We do not track you across other websites, and we do not allow others to do so on our pages. The app therefore works the same whether or not your browser sends a “Do Not Track” signal.

Security

We use encrypted connections, store passwords only as check values and limit access to the organizers. No system is completely secure.

Changes to this policy

If we change this policy, we post the new version here with a new effective date and, for important changes, tell registered participants by email.

{Stand}
`;
export { between };
