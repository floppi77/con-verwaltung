# Datenschutzhinweise – Vorlage für die Anmeldung

> 🇬🇧 English version: [Privacy-Template.md](Privacy-Template.md) (Übersetzung; bei Abweichungen gilt diese deutsche Fassung).

> ⚠️ **Nur ein Vorschlag, keine Rechtsberatung.** Die Vorlage beschreibt, was die Con-Verwaltung technisch speichert und weitergibt – ob sie für eure Veranstaltung rechtlich vollständig und richtig ist, prüft ihr selbst (im Zweifel mit fachkundiger Hilfe, z. B. eurem Verband oder einer Anwältin/einem Anwalt). Für den Inhalt eurer Datenschutzhinweise seid ihr als Verantwortliche zuständig. Die Vorlage folgt deutschem Recht. In anderen Ländern gelten andere Regeln.

**So benutzt ihr diese Vorlage**

1. Alles in [eckigen Klammern] ausfüllen oder streichen.
2. Am einfachsten in der Verwaltung unter **Anmeldung einrichten › Texte › Datenschutz** auf **„Datenschutz-Vorlage einfügen“** tippen (ab Version 0.41.0): Die App setzt den Text ab „Datenschutzhinweise zur Anmeldung“ ohne Formatierungszeichen ins Feld und zeigt an, wie viele Stellen in [eckigen Klammern] noch offen sind. Oder den Text hier kopieren und dort einfügen. Er erscheint auf der Anmeldeseite zum Aufklappen; die Teilnehmenden bestätigen ihn mit dem Häkchen.
3. Was in {geschweiften Klammern} steht, sind **Platzhalter** (ab Version 0.40.0 der Con-Verwaltung): Die App setzt sie beim Anzeigen selbst ein – {Con} den Namen der Con, {Con-Datum} den Zeitraum, {Anmeldelink} und {Pinnwand} die Adressen. Diese Stellen also **nicht** ausfüllen. Weil der Text mit „Neue Con aus Vorlage“ ins nächste Jahr übernommen wird, passt er dann von selbst. Unter **Texte › Vorschau** seht ihr, wie er bei den Teilnehmenden ankommt. Alle Platzhalter stehen dort über den Textfeldern.

Die Vorlage beschreibt genau, was die Con-Verwaltung speichert und an wen etwas geht (Stand der App: Dezember 2026). Das Löschen nach der Con erledigt der Admin unter **Verwaltung › Admin › Daten nach der Con** in vier Schritten: **sensible Daten** (direkt nach der Con), **private Nachrichten**, **Anmeldedaten** (nach der Abrechnung; Name und E-Mail bleiben nur bei Einladungs-Einwilligung) und **Pinnwand-Daten**. Die Löschfristen stehen als Platzhalter im Text ({Löschung sensible Daten}, {Löschung Nachrichten}, {Löschung Anmeldedaten}, {Löschung Pinnwand}): Ist dort für einen Schritt **automatisches Löschen** eingeschaltet, setzt die App den echten Termin ein, z. B. „3 Tage nach der Con (am 1. Dezember 2027)“ – ändert ihr den Fahrplan, ändert sich der Text mit. Löscht ihr einen Schritt lieber von Hand, ersetzt den Platzhalter durch eure Frist, z. B. „spätestens 3 Monate nach der Con“; die Verwaltung weist auf leere Platzhalter hin. Sie ist **keine Rechtsberatung**. Wer als Verein oder mit vielen Teilnehmenden arbeitet, lässt sie am besten einmal von einer fachkundigen Person prüfen, zum Beispiel vom Datenschutzbeauftragten des Dachverbands. Von bezahlten Anmeldungen bewahrt die App seit Version 0.68.0 Name, Betrag, Verwendungszweck und Zahlungsdatum auch nach dem Löschen auf (Startseite › ⚙️ Einstellungen › Zahlungsunterlagen); dort löscht ihr sie, wenn die Aufbewahrungsfrist vorbei ist.

Wie lange **Pinnwand-Konten** bleiben, steht im Platzhalter {Löschung Konten}: Er wird zum Satz „bleibt für künftige Cons bestehen, bis du es löschst …“ und – wenn unter **Startseite › ⚙️ Einstellungen › Teilnehmer-Konten** „Konten ohne Nutzung automatisch löschen“ eingestellt ist – zusätzlich „Wird es 3 Jahre lang nicht benutzt …, löschen wir es automatisch; einen Monat vorher bekommst du eine E-Mail.“ Als Nutzung zählt jede Anmeldung und jeder Tag, an dem jemand angemeldet die Pinnwand öffnet.

Viele Stellen, die früher in [eckigen Klammern] standen, füllt die App seit Version 0.65.0 **selbst aus den Einstellungen** – und passt sie an, wenn ihr etwas umstellt: {Angaben Zimmer} (Geschlecht mit oder ohne „divers“, Rauchen – nur was bei Übernachtung abgefragt wird), {Angaben Tarif} und {Tarif sensibel} (eure Tarife), {Angaben Rechnung} und {Aufbewahrung Rechnungen} (nur wenn das Modul „Rechnungen“ an ist; seit 0.73.0), {Angaben Mitkochen} und {Hinweis Mitkochen} (nur bei Selbstversorger-Cons), {Angaben Pinnwand-Name} und {Anzeige Pinnwand-Name} (Namensregel der Pinnwand), {Einladungs-Erinnerungen} (bei „Erst Einladung, dann alle“), {Mail-Anbieter} (eingerichteter Mailversand; bei eigenem SMTP-Server bitte selbst eintragen, außer bei Proton Mail), {Standort Datenbank} (seit 0.93.5; „fest in der EU“ steht nur da, wenn das bei Cloudflare so eingestellt ist, siehe [EU-Datenbank](EU-Datenbank.md)), {Löschung Archiv}, {Löschung Protokoll}, {Löschung Sicherungen} (7 Tage, mit Monatssicherungen auch 6 Monate) und {Stand} (Monat der letzten Änderung am Text); seit 0.66.0 außerdem {Con-Ort} (Ort aus Con › Ort & Zeitraum). Trifft eine Stelle nicht zu, fällt sie weg – ganze Aufzählungspunkte eingeschlossen. Ältere Datenschutztexte bietet die Verwaltung unter Texte › Datenschutz mit „Platzhalter einsetzen“ zum Umstellen an.

---

## Datenschutzhinweise zur Anmeldung

**Verantwortlich** für die Verarbeitung deiner Daten ist:
[Name des Vereins bzw. der verantwortlichen Person], [Anschrift], E-Mail: [Kontaktadresse].
[Falls vorhanden: Datenschutzbeauftragte/r: Name, E-Mail.]

### Wofür wir deine Daten brauchen

Wir organisieren mit dieser App die {Con} ({Con-Datum}) in {Con-Ort}: deine Anmeldung, Übernachtung und Zimmer, Verpflegung, Bezahlung, Check-in vor Ort und die Spieltisch-Pinnwand.

### Welche Daten wir speichern

**Bei der Anmeldung** (für dich und deine Begleitpersonen):
- Vorname, Nachname, Nickname (freiwillig), E-Mail-Adresse (für Begleitpersonen freiwillig)
- Tagesgast oder Übernachtung, deine Tage bzw. Nächte, Zimmerart, Zimmerwunsch, zugeteiltes Zimmer
- {Angaben Zimmer}
- {Angaben Tarif}
- Verpflegung, Ernährungsform (normal, vegetarisch, vegan), ggf. deine Antwort, ob du zu einzelnen Mahlzeiten mitisst (z. B. Mittag am letzten Tag){Angaben Mitkochen} und – freiwillig – Allergien und Unverträglichkeiten
- deine Bemerkung an die Orga, Betrag, Verwendungszweck, ob bezahlt ist bzw. ob du als Helfer kostenlos dabei bist, nach einer Stornierung ob und wie viel zurückgezahlt wurde, ob du vor Ort angekommen bist
- {Angaben Rechnung}
- Notizen der Orga zu deiner Anmeldung
- ob du Einladungen zu künftigen Cons möchtest

**Dein Pinnwand-Konto** (sobald deine Anmeldung bestätigt und bezahlt ist; Pinnwand: {Pinnwand}):
- Vor- und Nachname, Nickname, E-Mail-Adresse, Benutzername (auf Wunsch schon bei der Anmeldung gewählt; er dient nur zum Einloggen und steht nicht auf der Pinnwand), auf Wunsch ein Passwort (nur als Prüfwert, nie im Klartext), falls eingeschaltet der Schlüssel für die Zwei-Faktor-Anmeldung, deine Anmelde-Links (nur als Prüfwert, 14 Tage gültig), wann du dich zuletzt angemeldet und wann du das Konto zuletzt benutzt hast (Tag, an dem du angemeldet die Pinnwand geöffnet hast – nötig für das Löschen ungenutzter Konten)
- {Anzeige Pinnwand-Name}

**Auf der Spieltisch-Pinnwand** (wenn du sie nutzt):
- {Angaben Pinnwand-Name}
- ohne Konto eine 4-stellige PIN (nur verschlüsselt gespeichert) und freiwillig eine E-Mail-Adresse für „PIN vergessen“
- an welchen Spieltischen du teilnimmst oder auf der Warteliste stehst, Tische, die du eröffnest, deine Kommentare und Nachrichten im Tisch-Chat, Flohmarkt und Direktnachrichten, mitgebrachte Spiele, Spiele, die du dir wünschst oder bei denen du „will ich auch“ angibst, Antworten auf Essensabfragen{Angaben Mitkochen}
- wenn du Benachrichtigungen einschaltest: eine technische Adresse deines Browsers für Push-Nachrichten und, was du zusätzlich bekommen willst (Favoriten, Erinnerung vor deinen Partien)
- wenn du Spiele mit dem Stern merkst: welche Spiele du spielen willst (wie „Will ich spielen“)
- wenn du „Ich suche eine Runde“ nutzt: wann du Zeit hast und was du gern spielen würdest – alle auf der Pinnwand sehen das mit deinem Anzeigenamen; der Eintrag endet von selbst
- wenn du deinen Plan als Kalender abonnierst: einen geheimen Schlüssel für den Kalender-Link (nur als Prüfwert gespeichert). Eigene Termine in „Mein Plan“ bleiben nur auf deinem Gerät.
- auf deinem Gerät (für unterwegs ohne Netz): dein Plan und die Infos der Pinnwand, solange du angemeldet bist – gelöscht beim Abmelden und spätestens 14 Tage nach der Con

**Technisch:**
- Stürzt die Seite ab oder scheitert eine automatische Aufgabe, speichern wir Stelle, Fehlermeldung, Version und Art des Geräts (z. B. „Safari, Handy“), damit wir den Fehler beheben können. Namen, Adressen und Eingaben sind nicht dabei. Diese Einträge löschen wir nach 60 Tagen.
- Nach falschen PIN- oder Passworteingaben speichern wir kurzzeitig deine IP-Adresse, um weitere Versuche zu sperren (Schutz vor Missbrauch). Diese Einträge löschen wir spätestens 24 Stunden nach Ablauf der Sperre.
- Im Speicher deines Browsers (localStorage) legt die App deine Anmeldung auf diesem Gerät, deine Pinnwand-Anmeldung und Einstellungen wie hell/dunkel ab. Das ist für die Funktion nötig. Wir verwenden keine Werbe- oder Analyse-Cookies und kein Tracking.

### Rechtsgrundlagen

- **Durchführung der Veranstaltung** (Art. 6 Abs. 1 lit. b DSGVO): Anmeldung, Zimmer, Verpflegung, Bezahlung, Check-in, Pinnwand sowie organisatorische E-Mails an Angemeldete (z. B. Bestätigung, Infos zur Anreise, Zahlungserinnerung).
- **Deine Einwilligung** (Art. 6 Abs. 1 lit. a DSGVO): Einladungen zu künftigen Cons{Einladungs-Erinnerungen}, Push-Benachrichtigungen, E-Mail-Adresse auf der Pinnwand. **Besonders geschützte Daten** (Art. 9 DSGVO): Angaben zu **Allergien und Unverträglichkeiten** sind Gesundheitsdaten; auch die **Ernährungsform** (vegetarisch, vegan), die Angabe, **ob du rauchst**, und Hinweise in deiner **Bemerkung** (z. B. zu Rollstuhl oder Medikamenten) können Rückschlüsse auf deine Gesundheit oder eine religiöse oder weltanschauliche Überzeugung zulassen. Dafür gilt Art. 9 Abs. 2 lit. a DSGVO: Du gibst sie freiwillig an und willigst damit ein, dass Orga und Küche sie nur für dein Essen bzw. die Zimmerverteilung nutzen.
- **Berechtigtes Interesse** (Art. 6 Abs. 1 lit. f DSGVO): Schutz vor Missbrauch (Sperren nach Fehlversuchen), sicherer Betrieb der App.
- **Gesetzliche Pflichten** (Art. 6 Abs. 1 lit. c DSGVO): Aufbewahrung von Zahlungsunterlagen, [falls zutreffend, z. B. als buchführungspflichtiger Verein].

Eine Einwilligung kannst du jederzeit für die Zukunft widerrufen: Einladungen über den Abmelde-Link in jeder Einladung, Allergien, Raucherangabe und Pinnwand-E-Mail durch Löschen bzw. „Keine Angabe“ in der App, im Übrigen per Mail an [Kontaktadresse].

### Wer deine Daten sieht

- **Die Orga** der Con sieht alle Angaben deiner Anmeldung.
- **Die Küche** bekommt Zahlen je Mahlzeit sowie Ernährungsformen und – mit Namen, damit sie dir das richtige Essen geben kann – deine Allergien und Unverträglichkeiten (auch Hinweise aus Essensabfragen der Pinnwand).
- [Falls zutreffend: **Die Unterkunft** bekommt eine Liste mit Namen und Zimmern.]
- **Andere Teilnehmende** sehen auf der Pinnwand nur deinen Pinnwand-Namen, Nickname, an welchen Tischen du spielst und was du dort schreibst – nicht deine Anmeldedaten, E-Mail-Adresse oder Zahlungen.{Hinweis Mitkochen}
- **Nach der Con:** Die Pinnwand bleibt noch **eine Woche** nach dem Ende für alle sichtbar. Danach wird die Con automatisch archiviert: Nur noch der Admin kann sie ansehen, alle anderen sehen nur den Hinweis, dass sie vorbei ist.

### Dienstleister und Übermittlung in Drittländer

- **Hosting:** Die App läuft bei der Cloudflare, Inc. (USA) bzw. Cloudflare Germany GmbH. Die Datenbank ist {Standort Datenbank}. Anfragen laufen über das weltweite Netz von Cloudflare. Mit Cloudflare besteht ein Vertrag zur Auftragsverarbeitung (Data Processing Addendum); Cloudflare ist nach dem EU-US Data Privacy Framework zertifiziert.
- **E-Mail-Versand:** Mails verschicken wir über {Mail-Anbieter}. Er erhält deine E-Mail-Adresse und den Inhalt der Mail; mit ihm besteht ein Vertrag zur Auftragsverarbeitung.
- {Zahlungsdienste}
- **Push-Benachrichtigungen** (nur wenn du sie einschaltest) laufen über den Dienst deines Browser-Herstellers, z. B. Apple, Google oder Mozilla.

Darüber hinaus geben wir deine Daten nicht weiter und verkaufen sie nicht.

### Wie lange wir speichern

- **Sensible Angaben** – Allergien und Unverträglichkeiten, Ernährungsform, Rauchen, Hinweise aus Essensabfragen, deine Bemerkung an die Orga, Geschlecht, „unter 18“ mit Aufsichtsperson, Zimmerwunsch{Tarif sensibel} – löschen wir {Löschung sensible Daten}; die Con endet am {Enddatum}, danach braucht sie niemand mehr.
- **Private Nachrichten** auf der Pinnwand (Tisch-Chat, Direktnachrichten, Flohmarkt-Nachrichten) und Push-Abos löschen wir {Löschung Nachrichten}.
- **Die übrigen Anmeldedaten** löschen wir {Löschung Anmeldedaten}.
- **Zahlungsunterlagen** (Name, Betrag, Verwendungszweck, Zahlungsdatum) bewahren wir auf, solange das Gesetz es verlangt [z. B. bis zu 10 Jahre nach § 147 AO – nur falls für euch zutreffend]. Zahlungseingänge gleicht die Orga auf ihrem eigenen Gerät mit dem Kontoauszug ab; der Auszug selbst wird nicht in der App gespeichert, nur Betrag, Tag und ein Prüfwert der Zeile.
- {Aufbewahrung Rechnungen}
- **Für Einladungen** behalten wir deinen Namen und deine E-Mail-Adresse, wenn du eingewilligt hast, bis du die Einwilligung widerrufst – auch dann, wenn die Con selbst gelöscht wird.
- **Pinnwand-Daten** sind eine Woche nach der Con nur noch für den Admin sichtbar (Archiv) und werden {Löschung Pinnwand} gelöscht.{Löschung Archiv}
- **Dein Pinnwand-Konto** {Löschung Konten} So musst du dich nicht jedes Jahr neu einrichten.
- **Protokoll der Orga:** Änderungen, die die Orga an deiner Anmeldung vornimmt (z. B. „bezahlt“, „storniert“, Zimmer), stehen mit deinem Namen und deiner Anmeldenummer in einem Protokoll, das nur Admins sehen – damit nachvollziehbar ist, wer was geändert hat (berechtigtes Interesse, Art. 6 Abs. 1 lit. f DSGVO). Die Einträge werden {Löschung Protokoll} automatisch gelöscht.
- **Papierkorb:** Löscht die Orga deine Anmeldung, liegt sie noch 30 Tage im Papierkorb, falls es ein Versehen war. Löschst du sie selbst, ist sie sofort weg.
- **Sicherungen:** Jede Nacht entsteht eine Sicherung der Datenbank, die wir {Löschung Sicherungen} löschen. Löschst du deine Anmeldung oder dein Konto, holt auch eine Sicherung sie nicht zurück. [Falls ihr Sicherungen herunterladet: Heruntergeladene Sicherungen löschen wir spätestens nach … Wochen.]
- **Sperr-Einträge mit IP-Adresse:** spätestens 24 Stunden nach Ablauf der Sperre.

### Pflichtangaben

Name, E-Mail-Adresse und die Angaben zu Tagen bzw. Übernachtung brauchen wir für die Anmeldung; ohne sie geht es nicht. Alles als „freiwillig“ Markierte kannst du weglassen.

### Deine Rechte

Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch gegen Verarbeitungen auf Grund berechtigten Interesses (Art. 15–21 DSGVO). Eine Aufstellung aller zu dir gespeicherten Daten kannst du unter „Meine Anmeldung“ oder in deinem Pinnwand-Konto selbst anfordern; sie kommt an deine hinterlegte E-Mail-Adresse. Dass du sie angefordert hast, merken wir uns 90 Tage. Vieles kannst du selbst über „Meine Anmeldung“ einsehen und ändern (über deinen persönlichen Link oder auf {Anmeldelink} mit „Link neu schicken“); sonst genügt eine Mail an [Kontaktadresse].

Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel bei [zuständige Landesbehörde, z. B. „dem/der Landesbeauftragten für Datenschutz in …“].

{Stand}
