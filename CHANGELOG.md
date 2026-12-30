# Änderungen

Neue Versionen übernehmen: siehe [docs/Update.md](docs/Update.md). · [English version](CHANGELOG.en.md)

## 0.98.14 – 30. Dezember 2026

### Neu

- Wenn du den eingegangenen Betrag berichtigst, siehst du vor dem Speichern, welche Zahlungen die App um wie viel kürzt.
- Admins sehen, welche Cons denselben Anfang des Verwendungszwecks nutzen.

### Behoben

- Nach einer Preisänderung prüft „Bezahlt“ jede Anmeldung für sich und zeigt den gebuchten Betrag.
- Hebst du eine Rückzahlung auf, behält jede Rate ihren Platz und eine spätere Kürzung trifft das richtige Jahr.
- Nach dem Aufheben lässt sich der Tag einer einzelnen Überweisung wieder berichtigen.
- Ändert das Aufheben die Umsatzsteuer auf Eingänge, fragt die App mit den Beträgen je Monat nach.
- Bei einer geänderten Zahlungsfrist oder einem geänderten manuell gewählten Steuerzeitpunkt musst du die Rechnung erneut prüfen.

<br>

## 0.98.13 – 30. Dezember 2026

### Neu

- Eine doppelt oder falsch eingetragene Rückzahlung lässt sich bei der Anmeldung aufheben. Der Zahlungsverlauf hält es fest.
- Der Schalter „Bezahlt“ nennt den Betrag, den er vermerkt.
- Ist die Con noch ein Entwurf, erinnert die App daran, dass Rechnungen und Zahlungen trotzdem zählen.
- Vor dem Archivieren sagt die App, dass Teilnehmende ihre Rechnung danach nicht mehr herunterladen können.

### Behoben

- „Bezahlt“ vermerkt keinen Betrag mehr, der sich seit dem Öffnen der Liste geändert hat.
- Eine Einzelrechnung entsteht nur so, wie du sie in der Vorschau oder der Rückfrage gesehen hast.
- Seiten, die vor dem Update geöffnet wurden, müssen neu laden, bevor sie Zahlungen, Preise oder Rechnungen speichern.
- Passen Steuerstatus und Rechnungseinstellungen nicht zusammen, fragt die App vor Buchungsliste und DATEV-Datei nach.
- Die Finanzdoku erklärt richtig, wie du eine doppelte Rückzahlung berichtigst.
- Der Hinweis bei archivierten Cons sagt, was sich dort weiter bearbeiten lässt.

<br>

## 0.98.12 – 30. Dezember 2026

### Neu

- Ändert sich der Preis, während jemand das Anmeldeformular offen hat, zeigt die App erst den neuen Betrag. Gespeichert wird nur, was die Person gesehen hat.
- Passt eine Rechnung nach einer berichtigten Zahlung nicht mehr, sagt die App es beim Speichern.

### Behoben

- Ein Doppelklick auf „Rückzahlung vermerken“ bucht nicht mehr zweimal.
- Ein Fenster mit altem Stand überschreibt keine neuere Zahlung mehr. Die Liste lädt dann neu.
- Nennt eine Anzahlungsrechnung andere Zahlungen als vermerkt, entsteht keine Schlussrechnung, bis sie storniert ist.
- Doppelte Belege erkennt die App auch bei weiteren unsichtbaren Zeichen, etwa aus kopiertem Text.
- Hat die Orga einen Betrag festgelegt, steht er beim Ändern der Anmeldung auch im Formular.
- „Anmeldung ändern“ ragt auf schmalen Handys rechts nicht mehr über den Rand.

<br>

## 0.98.11 – 30. Dezember 2026

### Neu

- Verlängerst du eine Anmeldung und haben sich die Preise seither geändert, weist die App vor dem Speichern darauf hin.

### Behoben

- Zahlt jemand zu viel und bekommt den Rest zurück, gilt dieser Teil nicht mehr als „gelöscht“ und lässt sich nicht mehr löschen.
- „Daten für die Steuer“ zählt eine Anmeldung mit solcher Rückzahlung nur noch einmal.
- Die Vorsilbe der Rechnungsnummer nimmt in geschweiften Klammern nur noch {JJJJ} an.
- Namen und Belegangaben nur aus unsichtbaren Zeichen lehnt die App ab. Doppelte Belege erkennt sie auch damit.
- Eine unvollständige Anfrage an die Rechnungseinstellungen stellt die Steuer nicht mehr auf „keine“.

<br>

## 0.98.10 – 29. Dezember 2026

### Neu

- Beim Speichern einer Zahlung nennt die Meldung Betrag und Tag, die gespeichert sind.
- Trägst du weniger ein als bisher, sagt die App vorher, dass sie die zuletzt eingetragenen Zahlungen kürzt.

### Behoben

- Rechnungen nennen nach einer Berichtigung oder Rückgabe den richtigen Zahlungstag.
- Bei mehreren Raten steht jede Zahlung mit Betrag und Tag auf der Rechnung.
- Sagst du eine Anmeldung nach einer Teilrückzahlung wieder zu, bleibt die Steuer beider Jahre unverändert.
- Beim Eintragen von Zahlungen gilt immer der angezeigte Tag, in der Zeitzone der Con.
- „Gewinn & Verlust“ meldet Zahlungen mit Anzahlungsrechnung nicht mehr als „ohne Rechnung“.

### Sonstiges

- Die Beschreibung der Finanzfunktionen ist genauer, etwa zu Export, Aufbewahrung und E-Rechnung.

<br>

## 0.98.9 – 29. Dezember 2026

### Neu

- Rechnungen in Deutschland: Steht eine Rechtsform wie „GmbH“ oder „e. V.“ im Namen statt bei „Firma“, kommt der Hinweis zur E-Rechnung trotzdem.

### Behoben

- Eine Rückzahlung oder zurückgenommene Rate verschiebt den Zahlungstag der übrigen Zahlung nicht mehr.
- Spätere Zahlungen und die Schlussrechnung ändern die Steuer einer Anzahlungsrechnung nicht mehr.
- Pflichtangaben auf Rechnungen müssen sichtbar sein. Unsichtbare Zeichen oder Emojis allein genügen nicht.
- Das Bankkonto lässt sich für DATEV nicht mehr zugleich als Erlös- oder Kostenkonto eintragen.
- Die Steuer stimmt auch bei seltenen Sätzen mit Nachkommastellen auf den Cent.
- Wer den Zahlungstag leert, bekommt eine Meldung am Feld. Bisher galt der heutige Tag.

### Sonstiges

- Der Kontoabgleich mit Kontoauszug-Datei ist entfernt. Zahlungen trägst du bei der Anmeldung ein.

<br>

## 0.98.8 – 29. Dezember 2026

### Neu

- Den bestätigten Hinweis zu den Finanzfunktionen kannst du jederzeit wieder ansehen, unter „Rechnungen“, „Gewinn & Verlust“ und „Daten für die Steuer“.
- Die Rechnungsseite weist darauf hin, wenn beim Aussteller die Kontonummer fehlt.
- Liegt ein Zahlungstag in einem früheren Jahr und vor der Anmeldung, fragt die App nach. Bei Ausgaben fragt sie ab einem Jahr.
- Selbst betrieben: Die Rechnungsseite warnt, wenn die Prüfadresse auf Rechnungen nur im eigenen Netz funktioniert.

### Behoben

- „Auf folgendes Konto“ steht nur noch auf Rechnungen, wenn eine Kontonummer hinterlegt ist.
- Eine lange Absenderzeile verliert auf der Rechnung nicht mehr ihr Ende.
- Ein Empfängername nur aus Emojis ergibt keine Rechnung ohne Namen mehr.
- Die Listen fürs Finanzamt nennen Zahlungstage in der Zeitzone der Con. Datum und Rechnungsart sind ausgeschrieben.
- Die Ausgabenliste trennt am Handy keine Namen mehr mitten im Wort.

### Sonstiges

- Die DATEV-Datei nennt ihren Erstellungszeitpunkt in deutscher Zeit.

<br>

## 0.98.7 – 29. Dezember 2026

### Neu

- Ein gemeinsamer Hinweis für Rechnungen, „Gewinn & Verlust“ und „Daten für die Steuer“, einmal zu bestätigen. Er erscheint schon beim Einschalten der Rechnungen.
- Grenzen und bekannte Fehler der Finanzfunktionen lassen sich direkt in der App lesen.
- Wer angemeldet ist, behält bei neuen Preisen seinen Preis, bis sich die Buchung ändert. Das Formular und die Rechnung zeigen ihn auch so.
- „Gewinn & Verlust“ warnt, wenn der Steuerstatus unter „Land & Recht“ nicht zu den Einstellungen einer Con passt.

### Behoben

- Neue Preise, Zimmerarten oder Tarife ändern die Steuer schon gebuchter Zahlungen nicht mehr.
- Eine Anzahlungsrechnung mit eigenen Positionen und die Auswertung nennen jetzt dieselbe Steuer.
- Kontoauszug: Die App beachtet alle Statusspalten und eine fremde Währung am Betrag. Zurückgebuchtes und Vorgemerktes ist nicht mehr angehakt.
- Ohne bestätigten Hinweis erstellt auch der Server keine Rechnung. Bisher prüfte das nur die Oberfläche.
- Ändert ein Gast nach einer Preiserhöhung nur Namen oder Ernährung, bleibt sein Betrag gleich.

### Sonstiges

- Deutschland und Österreich: Fehlt der Grund für eine Rechnung ohne Umsatzsteuer oder mit 0 %, entsteht keine Rechnung.
- Steuersätze sind auf höchstens 30 % begrenzt.
- Die [Finanzfunktionen](docs/Finanzfunktionen.md) nennen die behobenen Fehler und was du nachprüfen solltest.

<br>

## 0.98.6 – 29. Dezember 2026

### Neu

- Vor der ersten Rechnung bestätigt ein Admin, dass er Steuersätze, Rechnungen und Auswertungen selbst prüft.
- Neue Seite [Finanzfunktionen](docs/Finanzfunktionen.md): Anleitung, Grenzen und bekannte Fehler früherer Versionen.
- Änderst du die Steuer einer Con, fragt die App, ob das auch für schon eingegangene Zahlungen ohne Rechnung gilt, und nennt den Betrag je Jahr.
- Ändert eine neue Rechnung die Steuer früherer Zahlungen, nennt die App vorher Jahr und Betrag.
- Vor einer Rechnung mit ungewöhnlichem Steuersatz, 0 % ohne Grund oder nötiger E-Rechnung fragt die App nach.
- Eine Aufbewahrungsfrist unter der üblichen Dauer löst eine Warnung aus.
- Kontoauszug: Zeilen, die die App nicht berücksichtigt, lassen sich im Wortlaut ansehen.

### Behoben

- Kontoauszug: Abgänge und zurückgebuchte Umsätze schlägt die App nicht mehr als Zahlung vor.
- Der Storno einer Rechnung ändert die Steuer schon gebuchter Zahlungen nicht mehr.
- Betragsfelder lehnen Tippfehler wie „0.125“ oder „12 34,56“ ab.
- Schriftzeichen, die das PDF nicht darstellen kann, meldet die App vor dem Erstellen der Rechnung.
- Derselbe Beleg lässt sich nicht mehr mit anderer Großschreibung doppelt eintragen.
- Die Zahlungslisten für die Steuer nennen bei Ratenzahlungen jede Rate mit ihrem Tag. Bisher stand überall der erste.
- „Ohne Rechnung“ zählt in der Finanzübersicht auch stornierte Rechnungen, voll zurückgezahlte Anmeldungen nicht mehr.
- Eine Rückzahlung lässt sich nicht mehr vor dem Zahlungseingang oder höher als dieser buchen.
- Eine wieder zugesagte Anmeldung behält bei Ratenzahlung die Tage aller früheren Raten.
- Der Hinweis auf die E-Rechnung fehlte bei Leistungen aus 2026, die erst nach dem 30. Juni 2027 berechnet werden.

### Sonstiges

- Wer laut „Land & Recht“ keine Umsatzsteuer ausweist, kann keine Rechnung mit Steuer mehr erstellen.
- Beim Aussteller steht jetzt, dass Steuernummer oder USt-IdNr. Pflicht ist.
- „Gewinn & Verlust“ nennt Zeitraum und Cons am Ergebnis, „Daten für die Steuer“ Eingang, Rückzahlung und Rest getrennt.
- „Daten fürs Finanzamt“ heißt jetzt „Daten für die Steuer“. Die Rechnungsliste darin nennt die Version der App.
- Zahlungswege: In Deutschland und Österreich steht dabei, dass die App keine Kasse ist.

<br>

## 0.98.5 – 29. Dezember 2026

### Neu

- Rechnungen, die automatisch entstehen, warten auf Wunsch erst auf deine Freigabe. Das ist die empfohlene Einstellung.
- Ohne Freigabe gehen Rechnungen erst raus, wenn du die Beispielrechnung angesehen und bestätigt hast.
- Vor dem Erstellen mehrerer Rechnungen siehst du je Rechnung Empfänger, Betrag, Steuer und eine Vorschau. Auffällige stehen oben.
- Der Überblick meldet, wenn Rechnungen auf deine Freigabe warten.

### Behoben

- Auf englischen Rechnungen stand bei Ermäßigungen deutscher Text.
- USA: Anzahlungs- und Schlussrechnung ergeben zusammen jetzt genau die Steuer der Anmeldung. Bisher wich sie manchmal um ein bis zwei Cent ab.
- Anmeldungen über 10.000 € lassen sich als bezahlt buchen.

### Sonstiges

- Die vorbereitete E-Rechnung besteht das amtliche Prüfprogramm. Eingebaut ist sie noch nicht.

<br>

## 0.98.4 – 29. Dezember 2026

### Neu

- Steht eine Leistung mit 0 % auf der Rechnung, gibst du unter „Steuer“ den Grund dafür an.
- Änderst du den Betrag einer Anmeldung, kennzeichnet die Übersicht Rechnungen, die nicht mehr passen.
- Rechnungen einer gelöschten Con lassen sich unter „Daten fürs Finanzamt“ ansehen und stornieren.
- Ab 2027 weist die App bei Rechnungen an Unternehmen in Deutschland auf die mögliche Pflicht zur E-Rechnung hin.

### Behoben

- Bei einem von Hand festgelegten Betrag nahm die Rechnung den allgemeinen Steuersatz statt den für Übernachtung oder Tagesgast.
- Zu viel gezahlte Beträge stehen auf der Rechnung jetzt als „Zu viel bezahlt“.
- Passen „Land & Recht“ und die Steuer auf der Rechnung nicht zusammen, warnt die App.
- Scheitert eine automatische Rechnung, steht das jetzt unter „Störungen“.
- Lange Fußzeilen überlappen auf der Rechnung nicht mehr.
- War die Datenbank direkt nach dem Speichern überlastet, meldete die Anmeldung einen Fehler, obwohl sie gespeichert war.
- Auf der Essenskarte der Pinnwand waren Knöpfe bei großer Schrift abgeschnitten.

### Geschlossene Sicherheitslücken

- Sehr große Anfragen bricht der Server jetzt sofort ab. Bisher las er sie erst ganz in den Speicher.
- Mit eigener Domain leitet die App unverschlüsselte Aufrufe auf https um und nimmt darüber keine Daten mehr an.
- Tabellen zum Herunterladen sind besser gegen eingeschleuste Formeln geschützt.

<br>

## 0.98.3 – 29. Dezember 2026

### Neu

- Rückfragen zum Essen stehen jetzt unter Pinnwand › Mitteilungen. Du wählst, was die Antwort für die Küche bedeutet: „Wer isst mit?“, „Etwas anderes stattdessen“ oder „Zusätzlich“.
- „Zusätzlich Mahlzeiten abfragen“ unter „Verpflegung & Preise“: Die Anmeldung fragt einzelne Mahlzeiten mit Ja oder Nein ab. Das ersetzt die bisherige Essensfrage.
- Die Küche zählt jetzt überall in vollen Tagen, passend zu „Mein Plan“. „Genau nach An- und Abreise“ stellst du unter Essen › Küche ein.
- Unter „Preise“ steht, ob und wo du sie nach Leistungen und Steuersätzen trennst, passend zu Rechtsform und Steuer.
- Die Rechnungseinstellungen sind klar in Abschnitte gegliedert. Beim Aufteilen der Preise hat jede Leistung eine Zeile und eine eigene Farbe.
- Beim Aufteilen der Preise sind je Nacht oder Tag bis zu fünf weitere Leistungen möglich. Was vom Preis übrig bleibt, steht als Betrag dabei.
- Admins können die Rechnungsadresse einer Anmeldung nachtragen, ändern und entfernen.
- Die Küche sieht unter jeder Zahl, wie sie entsteht. Pizza, Grillen und Ähnliches haben eine eigene Zeile, auch im Ausdruck und im Küchen-Link.
- Verschiebst du den Zeitraum der Con, fragt die App, ob Tische, Programm und Essen mitziehen, gelöscht werden oder bleiben sollen.
- Räume und Spieltische lassen sich samt ihren Partien löschen.
- Große Textfelder haben einen Anfasser zum Vergrößern, auch am Handy.
- „Pauschalreise“ und „Einladungstext“ lassen sich einklappen. Ist etwas offen, steht das auf der eingeklappten Karte.

### Behoben

- Wer Pizza statt Abendessen gewählt hat, zählte weiter beim Abendessen mit.
- Ein „Nein“ auf der Pinnwand zog in der Küche niemanden ab.
- „Mein Plan“ zeigt nur noch Mahlzeiten, bei denen die Küche mit dir rechnet.
- Ein Hinweis auf eine unzustellbare Mail erschien manchmal als Fehler an einem fremden Feld.

<br>

## 0.97.2 – 28. Dezember 2026

### Neu

- Module: „Kernmodul“ kennzeichnet, was alle anderen Module eines Bereichs brauchen, zum Beispiel „Pinnwand“.
- Vorlagen: Der Vergleich ist neu gestaltet. Was es nur auf einer Seite gibt, steht gesammelt da, und die Auswahl lässt sich tauschen.

### Behoben

- Module: Der Hinweis beim Ausschalten sagt jetzt, dass mit ausgeschaltete Module einzeln wieder eingeschaltet werden müssen.
- Verwaltung: Wer gleich nach dem Öffnen einer Seite tippt, verliert das Feld nicht mehr, wenn weitere Daten ankommen.
- Statistiken und Überblick: Die Zahlenfelder füllen die ganze Breite.

<br>

## 0.97.1 – 28. Dezember 2026

### Behoben

- Rechnungen: Das Formular mit aufgeteilten Preisen reagierte in Safari träge.
- Rechnungsliste: Namen und Kennzeichen brechen auf schmalen Fenstern nicht mehr mitten im Wort um.

### Sonstiges

- Hinweise zu Recht und Steuern sagen jetzt klar: Alle Vorlagen und Vorschläge der App sind rechtlich ungeprüft, nicht nur die markierten.

<br>

## 0.97.0 – 28. Dezember 2026

### Neu

- „Land & Recht“ und der Einrichtungsassistent fragen nach Rechtsform und Steuerstatus und machen dazu Vorschläge.
- Rechnungen: Eine Beispielrechnung zeigt die Einstellungen als PDF, auch bevor es Anmeldungen gibt.
- Rechnungen: Mehrere lassen sich auf einmal erstellen, auf Wunsch gleich mit Versand per Mail.
- Rechnungen: Getränke lassen sich beim Aufteilen der Preise auch als fester Betrag eintragen.
- „Gewinn & Verlust“ zeigt auf Wunsch eine einzelne Con über alle Jahre, mit offenen Posten.
- Anmeldung: Ein Hinweis der Küche kann bei Ernährung und Allergien stehen, etwa was sie kochen kann.
- Wechselst du den Bereich, ohne zu speichern, fragt die Verwaltung nach.
- Ausgaben: Hat ein Bon keine Nummer, trägt ein Knopf ein Kürzel aus Datum und Zahl ein.
- Belege auslagern: Fotos und PDFs lassen sich als ZIP herunterladen und danach aus der Datenbank entfernen. Die Ausgaben bleiben.
- Vorlagen haben einen eigenen Menüpunkt unter „Con“. Dort lassen sich zwei Cons oder Vorlagen vergleichen.
- „Als Vorlage sichern“ steht jetzt auch im Menü „⋯“ jeder Con auf der Startseite.
- Hinweise in der Verwaltung verlinken direkt auf den genannten Bereich, beim Datenschutztext bis zum Feld.

### Behoben

- Der Schalter „Bezahlt“ sprang manchmal zurück, wenn gerade ein Betrag eingetippt war.
- Anmeldungen mit 0 €, die vor dem Eintragen der Preise eingingen, fallen jetzt auf und lassen sich nachrechnen.

### Sonstiges

- „Rechnungen“ ist neu gegliedert. Fehlt etwas für eine Rechnung, steht dort der Grund mit Link.
- Ausgaben: Das Feld „Belegnummer“ erklärt, wo die Nummer steht. Eine doppelte Nummer wird direkt am Feld gemeldet.
- „Module“ zeigt je Modul einen kurzen Satz, am PC in zwei Spalten. Einzelheiten stehen unter „Mehr“.
- „Anmeldung“ ist kürzer: vier Kästen statt sechs, alle Fristen stehen zusammen.
- Kästen in der Verwaltung haben links einen blassen Streifen in der Farbe des Farbschemas.
- Demo: Jede Ausgabe hat einen passenden Beleg. Neu sind auch Kartenzahlung und eine Con mit fester Platzzahl.

<br>

## 0.96.0 – 28. Dezember 2026

### Neu

- Der Aushang für Teilnehmende geht auch ohne QR-Code. Dann stehen dort Zeiten, Essenszeiten, Räume und Programm.
- Jeder Knopf leuchtet beim Antippen kurz auf. Wo sich sonst nichts sichtbar ändert, kommt dazu eine kurze Meldung.
- „Vorschau“ beim Impressum öffnet ein Fenster und zeigt auch noch nicht gespeicherten Text.

### Behoben

- Bonfotos: Die App findet den Bon auch vor unruhigem Hintergrund, etwa in der Hand vor hellem Boden.
- „Automatisch“ beim Zuschneiden zeigt jetzt, dass gesucht wird und was dabei herauskam.
- In Einstellungen und Verwaltung scrollt das Mausrad die Seite auch dann, wenn der Zeiger über dem Menü steht.
- Rechnungsprüfung und Listen melden, wenn sie neu geladen sind und sich nichts geändert hat.

### Sonstiges

- Die Farben der Startseite sind neu beschrieben. Jede Con behält ihre eigenen Farben.
- Die Reiter der Statistiken heißen „Überblick“, „Details“ und „Frühere Cons“.
- Bei den Feldern zum Tisch eröffnen steht ein Hinweis, dass zu viele Felder unübersichtlich werden.
- Verbrauch und Leistung erklären genauer, was zum Speicherplatz und zu den Tagesgrenzen zählt.
- Texte in App, Mails, Anleitungen und Doku sind kürzer und klarer formuliert.

<br>

## 0.95.1 – 28. Dezember 2026

### Behoben

- Belege: Der Vorschlag für den Ausschnitt klappt auch auf gemusterten Tischen, etwa aus Holz.

<br>

## 0.95.0 – 28. Dezember 2026

### Neu

- Übernachtung: Cons ohne eigene Zimmer: „Jeder kümmert sich selbst darum“, alle melden sich nur für Tage an.
- Plätze: Statt aus den Zimmern zählt auf Wunsch eine eingetragene Gesamtzahl, solange die Zimmer noch nicht feststehen.
- Kartenzahlung: Neuer Zahlungsweg über den Zahlungslink eines Anbieters; bei Stripe mit Betrag und Anmeldenummer.
- Rabatt je Zahlungsweg: In Prozent oder als fester Betrag; die Anmeldung fragt dann, wie jemand bezahlen möchte.
- Steuersätze je Leistung: Zimmer, Speisen, Getränke, Programm und eine eigene Leistung lassen sich auf Rechnungen getrennt versteuern.
- Margenbesteuerung: Für eingekaufte Zimmer und Essen in Deutschland und Österreich, mit Pflichthinweis auf der Rechnung.
- Abrechnung der Marge: Vergleicht geplante und tatsächliche Einkaufskosten, auch als Tabelle in den Daten fürs Finanzamt.
- Belege: Bonfotos lassen sich zuschneiden und drehen, die App schlägt den Ausschnitt vor und verkleinert große Fotos.
- Raumplan: Auch Raumfotos lassen sich beim Hochladen zuschneiden und drehen.
- Meldungen: Orga und Admins bekommen auf Wunsch eine Push-Nachricht, je Gerät einschaltbar unter „Meldungen“.

### Behoben

- Übernachtung & Zimmer: Die Seite warnt, wenn es ohne Zimmer 0 Plätze gibt. Gäste sehen dann keine Übernachtung mehr, die nicht zu haben ist.

### Sonstiges

- Felder beim Tisch eröffnen: Nach Ort, Dauer, Partie, Regeln und eigenen Feldern geordnet, nichts mehr unter „Selten gebraucht“.

<br>

## 0.94.1 – 27. Dezember 2026

### Behoben

- Statistiken: Die Seite braucht in Safari 27.2 nicht mehr mehrere Sekunden, bis sie erscheint.
- Topmenü: Die Beschriftungen passen auch bei 320 Pixeln Breite und breiter Schrift in ihre Knöpfe.
- Einstellungen: Wer gleich beim Laden mit der Tastatur bedient, bleibt am gewählten Knopf.

### Sonstiges

- Änderungsliste: Zwischen den Versionen ist mehr Abstand.

<br>

## 0.94.0 – 27. Dezember 2026

### Neu

- Statistiken: Zahlen ohne Namen für alle, eine oder ausgewählte Cons, als CSV; „Kennzahlen“ stehen jetzt dort unter „Gesichert“.
- E-Mails werden gezählt: Nur die Anzahl je Tag, Con und Art, ohne Empfänger und Inhalt. Für früher rechnet die App nach, soweit Daten da sind.
- Aktualisieren: Der Knopf zeigt, von wann die Zahlen sind.
- Topmenü: Eine Linie trennt „Cons“ und „Einstellungen“ von den Links der gewählten Con; auf sehr schmalen Anzeigen stehen nur Symbole.

### Behoben

- Verwaltung: Gleich nach dem Speichern Getipptes geht nicht mehr verloren.
- Demo-Leiste: „Einklappen“ sitzt jetzt links.

### Sonstiges

- Vor dem Löschen einer Con werden mehr Zahlen gesichert.
- Projekt aufgeräumt: Alte Unterlagen entfernt; die Änderungsliste ist kürzer und jetzt auch auf Englisch da.

<br>

## 0.93.7 – 27. Dezember 2026

### Behoben

- Küche: Ausdrucke holen immer zuerst den neuesten Stand. Bisher konnten neue Anmeldungen und Allergien fehlen.
- E-Mail-Versand: Die Anbieter stehen gleich in Schritt 1 als Knöpfe.
- Küche ohne Namen: Auch E-Mail-Adressen mit Leerzeichen um das @ werden verdeckt.
- Kleinere Korrekturen: Adressen ohne Con führen zur Startseite; Pinnwand auf Tablets und schmalen Handys.

### Sonstiges

- Startseite lädt bei vielen Cons schneller.

<br>

## 0.93.6 – 27. Dezember 2026

### Behoben

- Verbrauch: Auf schmalen Handys überlappen die Prozentzahlen der letzten 7 Tage nicht mehr.

<br>

## 0.93.5 – 27. Dezember 2026

### Neu

- Proton Mail: Neu unter „Eigenes Postfach“; nötig sind ein bezahlter Tarif und eine eigene Domain.
- Datenbank in der EU: Der Einrichtungsassistent führt durch das Anlegen, auch nachträglich (docs/EU-Datenbank.md).
- Datenschutztext: Standort der Datenbank und Angaben zu Proton setzt die App selbst ein.
- Verbrauch selbst gehostet: Zeigt Zeilen, Aufrufe und Datenbankgröße; Grenzen kann der Haupt-Admin eintragen.

### Behoben

- Kleinere Korrekturen: deutsche Texte in der englischen Ansicht, Küche auf schmalen Geräten, Anmeldeformular.

<br>

## 0.93.4 – 27. Dezember 2026

### Behoben

- Pinnwand: Sie braucht viel weniger Datenbank, sodass das kostenlose Tageslimit für deutlich größere Cons reicht.
- Verbrauch: Ein passender Lese-Schlüssel wurde fälschlich abgelehnt.
- Fehlermeldungen erscheinen nur noch einmal direkt am Feld.
- Offene Pinnwand: Kocheinträge und gelöschte Daten aktualisieren sich spätestens nach wenigen Minuten von selbst.
- Speichern: Bei Abbruch mitten im Speichern sehen jetzt alle die gespeicherte Änderung.

<br>

## 0.93.3 – 27. Dezember 2026

### Neu

- Überlast und Tageslimit: Verständliche Meldungen statt „Interner Fehler“; Gespeichertes bleibt erhalten.
- Verbrauch: Balken zeigen den Verbrauch bei Cloudflare passend zum Tarif, mit Warnung ab 75 %.
- Lese-Schlüssel: Der Haupt-Admin hinterlegt ihn einmal; nur lesend, verschlüsselt gespeichert.
- Andrang: Mitspielen, Warteliste und mitgebrachte Spiele versuchen es selbst erneut.
- Fehlende Angaben werden überall rot am Feld markiert.
- Allergien: Admins können Angaben jetzt ändern statt nur löschen; das Protokoll nennt den Inhalt nicht.
- Küche ohne Namen: Angaben vorher durchsehen; Spitznamen und Tippfehler erkennt die App nicht.

### Behoben

- Allergien: Ein höfliches „Nein danke“ zählt nicht mehr als Allergie.
- Doppeltes Tippen legt nichts mehr doppelt an.
- Kleinere Korrekturen: Person löschen, Meldungen bei Überlast, Probemail; die Personenliste braucht weniger Datenbank.

### Geschlossene Sicherheitslücken

- Küche ohne Namen: Abweichend geschriebene Namen, E-Mail-Adressen, Telefonnummern und Webadressen werden jetzt verdeckt.

<br>

## 0.93.2 – 27. Dezember 2026

### Neu

- Andrang: Tische und Flohmarkt-Angebote werden bei Störungen selbst erneut gesendet.

### Behoben

- Tischeröffnung: Viel schneller bei Ansturm, ohne falsche Fehlermeldungen.
- Küche: Zutaten in Klammern und genaue Wortlaute fehlen nicht mehr; doppelte Allergiegruppen sind behoben.
- Archivieren und Einladungen: Seitenaufrufe archivieren keine Con mehr; nach Ende gehen keine Einladungen raus.
- Tastatur: „Springe zu …“ und Filter der Anmeldeliste sind bedienbar.

### Geschlossene Sicherheitslücken

- Küche ohne Namen: Namen in Allergieangaben werden verdeckt; im Zweifel soll die Küche bei der Orga nachfragen.
- Nach dem Update: Bereits weitergegebene Ausdrucke oder Küchen-Links ohne Namen einmal durchsehen.

<br>

## 0.93.1 – 27. Dezember 2026

### Neu

- Änderungsmail: Wer die Anmeldung ändert, bekommt die Änderungen per Mail, ohne Inhalt persönlicher Angaben.
- „Anmeldeseite (Vorschau)“ zeigt das Formular, ohne etwas zu senden.
- Anmeldung und Anleitungen: Zimmeraufteilung in der Übersicht; die obere Leiste ist erklärt.

### Behoben

- Rückzahlungen: Keine doppelte Zählung und keine unmöglichen Einträge mehr.
- Zimmer: Zurückholen aus dem Papierkorb überbelegt nicht mehr; der Vorschlag hält Familien besser zusammen.
- Ausgebucht: Genauere Meldung; bei überbuchter Con lassen sich eigene Angaben trotzdem ändern.
- Ankunft und Einladungen: Später Kommende zählen nicht als fehlend; „Letzte Con“ stimmt.
- Kleinere Korrekturen an Anmeldung, Pinnwand und Küche.

<br>

## 0.93.0 – 27. Dezember 2026

### Neu

- Zimmerwünsche: Bei gemeinsamer Anmeldung fragt das Formular, wer mit wem in ein Zimmer möchte; freiwillig und später änderbar.
- Kinder unter 18 stehen beim Aufteilen immer bei ihrer Aufsichtsperson.
- Zimmerplan: Der Vorschlag richtet sich nach den Wünschen und nennt den Grund; die Aufteilung ist überall zu sehen.

### Behoben

- Zimmerplan: Kind und Aufsichtsperson werden nicht mehr getrennt.
- Datenauskunft: Die englische Fassung ist vollständig übersetzt.

<br>

## 0.92.3 – 26. Dezember 2026

### Neu

- Küche: Die Übersicht zeigt je Tag und Mahlzeit, wie viele essen, davon vegetarisch, vegan und mit Allergie; Antippen zeigt Details.
- Volle Tage: Auf Wunsch zählt, wer da ist, bei jeder Mahlzeit des Tages; voreingestellt ändert sich nichts.
- Essensabfragen: Klar erklärt, dass sie nur für Zusätzliches sind; die normalen Mahlzeiten fragt schon die Anmeldung ab.
- Orga-Links für gedruckte QR-Codes sind als solche erklärt, samt Folgen beim Sperren.
- Aussehen: Mehr Kontrast bei Kästen, Feldern und gewähltem Menüpunkt in allen Farbschemen.

### Behoben

- Zahlung: Die Vorschau der Anmeldeseite folgt jeder Eingabe und sagt, wo Angaben fehlen.

<br>

## 0.92.2 – 26. Dezember 2026

### Neu

- Zahlung: Eigener Bereich; Kontodaten nur noch einmal eintragen.
- Verwendungszweck: Du legst den Anfang fest, die Nummer kommt automatisch dazu.
- Monatssicherungen: Auf Wunsch 6 Monate aufbewahrt; anfangs aus.
- Datenschutz: Die Löschfrist in den Hinweisen passt sich an; selbst formulierte Texte bleiben unverändert.
- Löschen: Endgültig Gelöschtes verschwindet auch aus alten Sicherungen, Monatssicherungen gelöschter Cons nach gut einer Woche.
- Nach dem Update: Beantwortete Fragen zur Pauschalreise einmal prüfen; die App fragt genauer nach.
- Anleitungen sind ausführlicher, mit Bildern.

### Behoben

- Datensicherung: Alte Sicherungen werden zuverlässig gelöscht; Abbestellungen bleiben beim Zurückspielen.
- Kleinere Korrekturen an Zahlung, Pauschalreise, Pinnwand, Farbschema und Störungsmeldungen.

<br>

## 0.92.1 – 26. Dezember 2026

### Behoben

- Land & Recht: Einfarbiges Symbol, Überweisung und weitere Zahlungswege getrennt, Entwurfs-Hinweis jetzt bei jedem Land.

<br>

## 0.92.0 – 26. Dezember 2026

### Neu

- Land: Vorlagen, Rechnungen, Steuern und Papierformat richten sich nach dem gewählten Land; eigene Texte und fertige Rechnungen bleiben.
- Rechtliches je Con: Zahlungsart, Widerrufshinweis und Pauschalreise-Hilfe; Punkte mit ⚖️ brauchen Rechtsberatung.
- Anmeldeknopf: Bei Kosten „Zahlungspflichtig anmelden“ mit Gesamtpreis davor.
- Melden: Tische, Nachrichten und Angebote lassen sich melden; Orga oder Admin entscheidet.
- Zahlungswege: Überweisung, PayPal, Wero oder eigene; Eingänge trägt weiter die Orga ein.
- Schweiz, Großbritannien, USA: Eigene Kontofelder und Steuerangaben, Kontoabgleich auch mit Barclays, Lloyds und Chase.
- Einladungen: Empfänger lassen sich einzeln abwählen.
- Unterlagen: Grundlagen je Land und eine Vorlage für die britische Risikobewertung stehen in docs/Rechtsraeume.md.

### Behoben

- Kleinere Korrekturen an Anmeldung, englischen Texten und Rezeptausdruck.

<br>

## 0.91.3 – 26. Dezember 2026

### Neu

- Allergien: Ein deutlicher Hinweis bittet, schwere Allergien direkt mit der Orga abzusprechen, auch bei leerem Feld.

### Behoben

- Küche ohne Namen: Keine Allergie geht mehr verloren, etwa „Erdbeeren“ bei „Nüsse oder Erdbeeren“.
- Küche ohne Namen: In Angaben geschriebene Namen werden auch beim Druck aus der Verwaltung verdeckt, soweit erkannt.
- Rezepte: Jetzt „keine Allergene erkannt“, mit Hinweis, die Packung zu prüfen; eine englische Frage ist korrigiert.

<br>

## 0.91.2 – 26. Dezember 2026

### Sonstiges

- Vorlagen: Sie sind keine Rechtsberatung; du bestätigst vor dem Einfügen, dass du den Text prüfst. Gespeicherte Texte bleiben.
- Nach dem Update: Neu eingefügte Vorlagen beginnen mit einer Zeile in [Klammern], die du nach dem Prüfen löschen musst.
- Kleines: „Keine Steuerberatung“ steht deutlicher, auch bei EÜR und Finanzamt-Daten; Kurzmeldungen nutzen am Handy die volle Breite.

<br>

## 0.91.1 – 26. Dezember 2026

### Behoben

- Mein Plan: Änderungen an Raum, Zeit oder Essen erscheinen von selbst, ferne Termine in Tagen.
- Pinnwand: „Tisch eröffnen“ passt in den Knopf, und eine gesperrte Seite fragt nicht mehr ständig nach.
- Anmeldung: Beim Sprachwechsel bleiben Eingaben erhalten; Aufsichtsname zieht mit, gleiche Vornamen mit Nachnamen.
- Farbschema: Vor dem Speichern ändert sich nur die kleine Vorschau; auf der Startseite gilt die Auswahl sofort.
- Suche: „Springe zu …“ und das Protokoll finden deutsche und englische Begriffe.

<br>

## 0.91.0 – 26. Dezember 2026

### Neu

- Pinnwand: Laufende Partien sind eine schmale Zeile oben im Tag; Antippen öffnet die ganze Karte.
- Farbschemen: 17 Vorlagen mit drei Farben, auch selbst wählbar; bisherige Schemen sehen etwas anders aus.
- Vorschau: Zeigt Hell und Dunkel samt Signalfarben und warnt, wenn eine eigene Farbe zu ähnlich ist.

### Sonstiges

- Warnungen haben in jedem Farbschema dieselbe Farbe.

<br>

## 0.90.1 – 25. Dezember 2026

### Neu

- Meldungen zu Platzhaltern, Betreff oder Benutzername stehen direkt am Feld.
- Meine Anmeldung: Von der Orga festgelegte Beträge sind gekennzeichnet.

### Behoben

- Am Handy: Lange Namen in der Anmeldeliste brechen um, und der Hinweis „Erste Con?“ steht in voller Breite.

<br>

## 0.90.0 – 25. Dezember 2026

### Neu

- Küchen-Link: Admins erstellen je Con einen Link zum Ansehen und Drucken, mit oder ohne Namen, sperrbar.
- Küchendruck nennt die Gesamtzahl und zählt Mehrfachangaben als eine Person.
- Zahlung: Rückzahlung ohne Storno vermerken; Bestätigungsmail bei eigenen Änderungen.
- Verwaltung: Rechteübersicht in den Anleitungen, Entwurfs-Status sichtbar, Fehler öfter am Feld.
- Chat: Links sind antippbar; Regelerklärer können im Tisch-Chat schreiben.
- Sicherheit: Der Browser führt nur noch Skripte der App aus.

### Behoben

- Zugang: Zugangs-Mail-Links, Admin-Einladungen und archivierte Cons funktionieren wieder.
- Geld: Keine neu vergebenen Rechnungsnummern; Excel-Auszüge, Beträge wie „1.000,50“ und zwei Steuersätze stimmen.
- Kleinere Korrekturen an Anmeldung, Räumen, Essen, Einkaufsliste und Suche.

### Geschlossene Sicherheitslücken

- Gesperrte Links: Orga- und Küchen-Links bleiben gesperrt, auch nach dem Zurückspielen einer älteren Sicherung.

<br>

## 0.88.11 – 25. Dezember 2026

### Neu

- Küche: „Ohne Namen drucken“ nennt bei Allergien, vegan und vegetarisch nur die Anzahl der Personen.

<br>

## 0.88.10 – 25. Dezember 2026

### Behoben

- Am Handy stehen lange Fehlermeldungen in der Speicherleiste jetzt in voller Breite.

<br>

## 0.88.9 – 25. Dezember 2026

### Neu

- Geänderte Rechte: Con und Anmeldung einrichten, Preise, Beträge, Rechnungen und Einladungen sind nur noch für Admins.
- Orga-Links bleiben für Tische, Anmeldeliste mit „bezahlt“, Ankunft, Zimmer, Essen, Programm und Mails; alte gelten weiter.
- Küche: Gleiche Allergien und Ernährungsformen stehen gesammelt mit Anzahl.

### Behoben

- Kleinere Korrekturen: ohne https wieder Aushang und QR-Codes; Zahlungsinfo, Programmzeiten und Orga-Links.

<br>

## 0.88.8 – 25. Dezember 2026

### Neu

- Verlegte Partien: Wird eine Partie verlegt, gelöscht oder jemand entfernt, erhalten Betroffene einen Hinweis, auf Wunsch aufs Handy.
- Regelerklären: Springt jemand ab, erfahren es alle am Tisch; Einladungen kommen sofort an.
- Pinnwand: Bessere Vorschläge für Startzeiten, klarere Fehlermeldungen; Flohmarkt und Wünsche zeigen zuerst die Liste.
- Bedienung: Eingabetaste schickt Nachrichten ab, Textlinks sind leichter zu treffen, „Mein Essen“ steht vor den Essenszeiten.

### Behoben

- Pinnwand: Kein Springen beim Neuladen, richtiger Tag nach Mitternacht und keine verpassten Änderungen mehr.
- Admin-Anmeldung: Leere Versuche sperren nicht mehr.
- Am Handy: Halb ausgefüllte Formulare bleiben beim Drehen erhalten; kleinere Darstellungsfehler behoben.

<br>

## 0.88.7 – 24. Dezember 2026

### Behoben

- Verbindungsabbruch: Statt Absturz oder falschem Ergebnis, etwa bei „Rechnung prüfen“, steht jetzt „Keine Verbindung zum Server“.

<br>

## 0.88.6 – 24. Dezember 2026

### Neu

- Admin-Anmeldung: Wer die Verwaltung oder eine gesperrte Seite öffnet, kann sich direkt dort als Admin anmelden.
- Lange Cons: Tage am Stück stehen als Zeitraum, und die Küche nennt ab einer Woche das Datum.

### Behoben

- Kostenlose Anmeldung spricht nicht mehr von Zahlung; ohne Mailversand werden keine Mails versprochen.
- Ohne HTTPS: Kopieren, Kontoabgleich und Finanzamt-Daten laufen, und der Grund für fehlende Benachrichtigungen wird genannt.
- Anmeldeformular: Ohne Zimmerart gibt es nur Tagesgäste.
- Kleinere Korrekturen an Störungsmeldungen, schnellem Klicken auf der Startseite, Überblick und Protokoll.

<br>

## 0.88.5 – 24. Dezember 2026

### Neu

- Update-Hinweis: Der Haupt-Admin sieht oben „Update verfügbar“ und kann den Hinweis bis zur nächsten Version ausblenden.

<br>

## 0.88.4 – 24. Dezember 2026

### Neu

- Lange Cons: Ab mehr als 7 Tagen steht überall das Datum, und „Tisch eröffnen“ zeigt die Tage wochenweise.

### Behoben

- Pinnwand am Handy: Die Tagesleiste lässt sich wischen, und ohne angelegte Räume gibt es ein Textfeld.

<br>

## 0.88.3 – 24. Dezember 2026

### Neu

- Fußzeile: Die Pinnwand zeigt „Con-Verwaltung“ mit Versionsnummer und Link zum GitHub-Projekt.

### Sonstiges

- Name: Die App heißt vorerst wieder Con-Verwaltung; Adressen, Daten und Einstellungen bleiben, du musst nichts tun.

<br>

## 0.88.2 – 24. Dezember 2026

### Neu

- Fußzeile: Unten auf der Pinnwand stehen Name und Versionsnummer der App.

### Behoben

- Erinnerungen vor eigenen Partien kommen jetzt auch auf dem iPhone an.

### Sonstiges

- Anleitungen an die App angeglichen.

<br>

## 0.88.1 – 24. Dezember 2026

### Neu

- Update-Hinweis: „Jetzt sichern“ legt nur die Sicherung an; das Herunterladen ist freiwillig und ein eigener Knopf.

### Behoben

- Nach Updates bleiben Seiten nicht mehr leer; sie laden selbst neu, und kurze Aussetzer zählen nicht als Störung.

<br>

## 0.88.0 – 23. Dezember 2026

### Neu

- Mailversand: „Verbindung prüfen“ testet das Google-Skript; Admins sehen bei Fehlern den Grund.
- Update und Menüs: Erst sichern, dann Update holen; „Alles anzeigen“ entfällt, alle Bereiche sind sichtbar.

### Behoben

- Google-Skript: Beim Kopieren des Codes wird der Schlüssel gemerkt, damit die App nicht ausgesperrt wird.
- Mailstörung: Mails und Anfragen warten, bis der Versand wieder geht, statt zu scheitern.

### Sonstiges

- Name: Von 0.88.0 bis 0.88.2 hieß die App vorübergehend anders; Adressen, Daten und eigener Seitenname bleiben.

<br>

## 0.87.1 – 23. Dezember 2026

### Neu

- Abgelaufener Anmelde-Link: „Neuen Link schicken“ sendet direkt an die hinterlegte Adresse.
- Frischer Link: Wer eine Woche nicht da war, bekommt eine Woche vor der Con einmal einen neuen; abschaltbar.

### Behoben

- Anmelde-Links: Im selben WLAN war nach fünf pro Stunde Schluss; jetzt gilt die Grenze je E-Mail-Adresse.
- Texte sprechen nicht mehr von Passwörtern per Mail oder fehlenden Menüpunkten.

### Sonstiges

- Datenbank: Eine kleine Ergänzung läuft beim Veröffentlichen von selbst.

<br>

## 0.87.0 – 23. Dezember 2026

### Neu

- Datensicherung: Jede Nacht automatisch, 7 Tage lang, herunterladbar und zurückspielbar.
- Nach dem Update: Vor jedem Update eine Sicherung laden; stammt der Datenschutztext aus der Vorlage, „Text ergänzen“ nutzen.
- Papierkorb: Von der Orga Gelöschtes bleibt 30 Tage; wer sich selbst löscht, ist sofort weg, auch aus Sicherungen.
- Zugang: Der Link der Zugangs-Mail meldet direkt an (14 Tage), ein Passwort ist freiwillig.
- Datenauskunft: Teilnehmende fordern sie selbst an, sofort oder nach Admin-Prüfung, nur an die hinterlegte Adresse.
- Zahlung: QR-Code für Überweisungen (nur Euro) und Kontoauszug abgleichen (nur Admins).
- Störungen und Zeitzone: Admins sehen Störungen der App; jede Con kann eine eigene Zeitzone haben.
- Finanzen: EÜR, Buchungsliste und DATEV-Datei; Rückzahlungen höchstens so hoch wie der Eingang.

### Behoben

- Raten zählen an ihrem eigenen Tag; bisher konnten sie im falschen Jahr stehen und zu früh ablaufen.
- Kleinere Korrekturen: Push-Nachrichten, abgelaufene Anmeldung und Zoom auf dem iPhone.

### Geschlossene Sicherheitslücken

- Datenauskunft: Bei gleichen Namen konnte sie auch Angaben der anderen Person enthalten.
- Live-Aktualisierung: Keine Zugangsschlüssel mehr in der Adresse; private Hinweise nur noch ans eigene Gerät.

### Sonstiges

- Tests: Browser-Tests für alle Seiten (docs/Entwicklung.md).

<br>

## 0.86.3 – 23. Dezember 2026

### Neu

- Zugangs-Mail nicht zustellbar: Die Anmeldung zeigt „Mail prüfen“; nach Berichtigung geht sie von selbst raus.
- Gewählte Con ist auf jeder Seite in ihrer Farbe hinterlegt.

### Behoben

- Zugangs-Mails an Begleitpersonen: keine Dauerschleife, nichts geht bei knappem Kontingent verloren, nur betroffene Adressen.
- Tageskontingent wird voll genutzt, und der Tisch-Chat zeigt auch nach 300 Nachrichten die neuesten.

### Geschlossene Sicherheitslücken

- Mails an Fremde: Nach der Zusage lassen sich über „Meine Anmeldung“ nur noch wenige Adressen und Personen am Tag eintragen.
- „PIN vergessen“-Links verfallen bei neuer PIN oder geänderter bzw. entfernter E-Mail-Adresse.

<br>

## 0.86.2 – 23. Dezember 2026

### Neu

- Begleitpersonen: Mit eigener E-Mail-Adresse bekommen sie ihr Pinnwand-Konto direkt, auch nachträglich eingetragen.
- Konto: Hat die Person schon ein Passwort, ändern nur Admins die Adresse; bestehende Konten werden wiederverwendet.
- Meine Anmeldung zeigt je Begleitperson die Adresse und wohin der Zugang geht.

### Behoben

- Zugangs-Mail nennt, wer angemeldet hat, statt von „deiner Zahlung“ zu sprechen.
- Doppelte Konten bei gleichzeitigem Versand und Klick werden verhindert.

<br>

## 0.86.1 – 23. Dezember 2026

### Neu

- Essensabfrage: „Nein, danke“ blendet sie oben aus; unter „Infos“ lässt sie sich weiter ändern.

### Behoben

- PIN zurücksetzen ging bei Namen ab 8 Zeichen nicht; Personen in zwei Anmeldungen behalten ihren Zugang.
- Mails: Zugangs-Mails bleiben nicht mehr stecken; archivierte Cons und abgeschaltete Module versenden keine Einladungen.
- Kleinere Korrekturen: Vorlagen für neue Cons, Farbschema, Impressum, Protokollsuche, Essensabfrage und Einladen-Knopf.

### Geschlossene Sicherheitslücken

- Fremde Pinnwand-Konten: „Auf die Pinnwand“ öffnet kein Konto mehr mit Passwort oder aus einer anderen Anmeldung.
- Passwort: Beim ersten Festlegen werden andere Geräte abgemeldet; alte Links zum Festlegen gelten nach dem Wechsel nicht mehr.
- Admin-Login: Nach 30 Fehlversuchen ist der Name eine Stunde gesperrt; Einrichtungscode oder neuer Einladungslink hebt das auf.
- Geschlossene Pinnwand: Ohne Anmeldung ist nicht mehr erkennbar, wer dabei ist; bei „Für alle offen“ bleibt Name und PIN möglich.
- Live-Verbindung alter Geräte endet nach neuer PIN oder Entfernen einer Begleitperson.

<br>

## 0.86.0 – 23. Dezember 2026

### Neu

- Tisch-Knöpfe sind überall gleich: Mitspielen oder Warteliste, dazu Symbole, Selteneres hinter „⋯“.
- Essensabfrage: Nach der Antwort verschwindet sie oben; unter „Infos“ lässt sie sich ändern.
- Kalender-Abo: Erklärt für Apple, Google, Outlook und Android; den Link schickst du dir am Handy.

### Behoben

- Konten: Wer ein Konto hat, sieht keine PIN mehr; mit PIN ohne Tisch stehen die PIN-Einstellungen da.

<br>

## 0.85.3 – 23. Dezember 2026

### Neu

- Demo: Deutlich sichtbar, dass keine Mails verschickt werden.
- Rundmail und Einladungen: Fehlende Platzhalter stehen einzeln untereinander.

### Behoben

- Englisch: Viele Fehlermeldungen erschienen auf Deutsch, jetzt sind sie übersetzt.
- Kleinigkeiten: Meldung zu langen Eingaben und Abstände bei den Rechnungsangaben.

<br>

## 0.85.2 – 23. Dezember 2026

### Neu

- Updates: Unter Einstellungen › System stehen Version, Update-Weg, GitHub-Adresse und ausgeblendeter Hinweis.
- Demo-Admin: Sieht „Auftritt“ nur zum Ansehen, darf aber das Farbschema der Startseite ändern.

<br>

## 0.85.1 – 23. Dezember 2026

### Neu

- Doppeltes entfernt: Was in der oberen Leiste steht, fehlt jetzt an anderen Stellen; für Besucher bleibt alles.
- Einstellungen: Das Seitenmenü sieht aus und bedient sich wie in der Verwaltung.

### Behoben

- Pinnwand: Lange Wörter im Con-Namen brechen um.

<br>

## 0.85.0 – 23. Dezember 2026

### Neu

- Leiste oben: Für Admins und Orga auf allen Seiten, mit „Cons“, „Einstellungen“ und der gewählten Con.
- Con wechseln: Über den Con-Namen, im selben Bereich; dort auch „Neue Con“.
- Handy: Alle Knöpfe nebeneinander, die Leiste weicht beim Scrollen, „Abmelden“ steht im Con-Menü.
- Orga-Link: Helfer sehen nur ihre Con und „Beenden“; Besucher sehen keine Leiste.
- Entfallen: Die einzelnen Knöpfe wie „Zur Pinnwand“ und der Balken auf der Pinnwand.

### Behoben

- Verwendungszweck steht in Mails nicht mehr doppelt, wenn euer Text schon {Verwendungszweck} enthält.

<br>

## 0.84.0 – 23. Dezember 2026

### Neu

- Warteliste: Nach Anmeldezeit; Admins können umsortieren. Eine Warnung zeigt, wenn die Höchstzahl überschritten ist.
- Verwendungszweck: Auf Wunsch mit Name; Rechnungen nennen nur die Nummer.
- Bedienung: Ungültige Werte werden am Feld gemeldet, Einstellungen neu geordnet, Turbo einfacher erklärt.
- Einladungen und Pinnwand: Nur frühere Cons wählbar; die PIN-Meldung hat jetzt einen Link.

### Behoben

- Am Handy ist das Anmeldefenster nicht mehr abgeschnitten.

<br>

## 0.83.0 – 22. Dezember 2026

### Neu

- Farbschema: Neun Kombinationen aus zwei Farben, je Con und für die Startseite; Einzelfarben bleiben.
- Anpassungen: Farbfelder statt Liste, kräftigere Töne im Druck, Logo in beiden Farben, deutlicheres Uhr-Symbol.
- Demo: Die Demo-Con nutzt „Himmel & Minze“.

<br>

## 0.82.3 – 22. Dezember 2026

### Neu

- Bug melden / Wunsch: Freiwillige E-Mail-Adresse, an die „Antworten“ direkt geht.
- Anmeldung einrichten: Die Karte heißt jetzt „Zeitraum der Anmeldung“.

### Behoben

- Farbschema: Gewinn & Verlust und andere Bereiche folgen der gewählten Farbe; Rot steht nur für Verlust.

<br>

## 0.82.2 – 22. Dezember 2026

### Neu

- Mitteilungen: Bestehende stehen in einer eigenen Karte „Aktuell auf der Pinnwand“, in Gold mit Megafon.
- Programm: Punkte sind grüne Zeilen mit Uhrzeit, nach Tagen geordnet.

<br>

## 0.82.1 – 22. Dezember 2026

### Neu

- Ort der Con: Mehrere Zeilen möglich; {Con-Ort} bleibt untereinander oder wird mit Kommas geschrieben.
- Module: Bereiche sind anfangs zugeklappt, und deine Wahl wird je Gerät gemerkt.

### Behoben

- Vorschau und Anmeldung: Der Vorschau-Hinweis bleibt oben, Belegung und Preis stehen in einer Zeile.

<br>

## 0.82.0 – 22. Dezember 2026

### Neu

- Gewinn und Verlust: Je Con und für alle Cons, mit Ausgaben, druckbar (docs/Ausgaben.md).
- Übersichtlicher: Kompaktere Verwaltung und Pinnwand; Spiele zeigen, wer sie wie oft mitbringt.

### Behoben

- Beträge: Helfer-Schalter und gleichzeitige Änderungen rechnen richtig; Tarifwechsel warnt vor alter Rechnung.
- Zahlung aus: Die Finanzübersicht zählt dann keine offenen Forderungen.
- Kleinere Korrekturen an Rechnungen, Anmeldung, Pinnwand und englischen Texten.

### Sonstiges

- Datenbank: Kleine Ergänzung, vorhandene Daten bleiben unverändert.

<br>

## 0.81.0 – 22. Dezember 2026

### Neu

- Helfer, ohne Kosten: Der Schalter gilt jetzt je Person. Helfer zahlen nichts, die anderen in derselben Anmeldung zahlen normal.
- Beträge: Rechnungen, Listen und Hinweis-Mail rechnen je Person, auch eine alte Rechnung wird gemeldet.
- Helfer-Einladung: Kostenlos ist nur die eingeladene Person. Begleitpersonen zahlen, bis die Orga sie auch als Helfer markiert.
- Bisherige Helfer: Ihre Anmeldungen bleiben kostenlos.

<br>

## 0.80.0 – 22. Dezember 2026

### Neu

- Ausgaben: Pro Con zuschaltbar. Admins erfassen offene und bezahlte Kosten mit Belegkopien. Die erste Ausgabe sperrt die Währung der Instanz.
- Finanzübersicht: Saldo, Kategorien und Helferbereich. Erlassene Beiträge zählen nicht als Ausgaben. Die ZIP enthält auch Ausgaben und Belegkopien.
- Aufbewahrung: Vor dem ersten Eintrag die Frist prüfen. Abschalten oder Löschen der Con entfernt diese Unterlagen nicht.

<br>

## 0.79.4 – 22. Dezember 2026

### Neu

- Kleinigkeiten: Mehr Platz bei „Deine PIN“, die Live-Demo ist in der README verlinkt.

<br>

## 0.79.3 – 22. Dezember 2026

### Neu

- Spielpartner finden: Passen mehrere Suchende zu deinem Tisch, wählst du, wen du einlädst.

### Behoben

- Raumübersicht: Lädt ein Raumplan-Bild nicht, stehen die Tische als Kacheln da.

<br>

## 0.79.2 – 22. Dezember 2026

### Neu

- Pinnwand: „Regelerklärer benötigt“ fällt jetzt deutlich auf.

<br>

## 0.79.1 – 22. Dezember 2026

### Neu

- Demo: Zeigt die neuen Funktionen und setzt sich nach dem Update selbst neu auf.

<br>

## 0.79.0 – 22. Dezember 2026

### Neu

- Regelerklärer finden: Am Tisch „Regelerklärer benötigt“ markieren, andere melden sich mit „Ich erkläre die Regeln“, auch ohne mitzuspielen.
- Regelerklärer: Alle am Tisch werden benachrichtigt. Wer erklärt, sieht den Termin in „Mein Plan“ und im Kalender-Abo.
- Schalter: Beide Felder sind anfangs aus und stehen unter Pinnwand › Spielräume & Tische.
- Verwaltung: „Spiele & Flohmarkt“ lässt sich dort ansehen, ändern und löschen.
- Außerdem: „Werwölfe von Düsterwald“ als Schnellauswahl, klarerer Aushang und Essensplan, „zuletzt aktiv“ bei Admins.

### Behoben

- Daten nach der Con: Die vier Löschschritte löschen in jeder Reihenfolge dasselbe, und gelöschte Bereiche füllen sich nach der Con nicht wieder.
- Anmeldedaten löschen: Entfernt jetzt auch Zahlungsart und Beleg, Wunsch-Benutzernamen und Links aus Rundmails.
- Kleinigkeiten: Ein- und Mehrzahl stimmen, der Aushang passt auf die Seite, der Überblick zählt dort Personen statt Anmeldungen.

<br>

## 0.78.0 – 22. Dezember 2026

### Neu

- Anmeldungen bearbeiten (nur Admins): Tage, Zimmerart, Essen, Namen, E-Mail und Personen ändern. Der neue Betrag steht vorher da, ein fester bleibt.
- Hinweis-Mail: „Speichern und Hinweis schreiben“ legt „vorher → jetzt“ als Mail zum Prüfen bereit. Warnungen bei Platz, Rechnung, Zahlung und Zimmer.
- Rechnungen: Die Liste steht zuerst, am Handy als Karten. Rechnungen stehen jetzt auch im Protokoll.
- Oberfläche: Pinnwand, Anmeldung in vier Schritten, Startseite, Überblick und Menüs sind übersichtlicher.

### Behoben

- Rechnungen: Vorsilbe ohne {JJJJ} blockiert nicht im neuen Jahr, Storno gelingt nur einmal, 0 % Steuer lässt sich speichern.
- Oberfläche: Englisches Protokoll ohne deutsche Reste, bessere Kontraste, nichts abgeschnitten auf schmalen Handys, Hinweise über Fenstern.

<br>

## 0.77.3 – 22. Dezember 2026

### Behoben

- Einstellungen der Con-Verwaltung: Über den Bereichsüberschriften steht nicht mehr „null“.

<br>

## 0.77.2 – 19. Dezember 2026

### Neu

- Demo: Auch Admins können den Datenbank-Turbo dort nicht einschalten, nur einen laufenden ausschalten.

<br>

## 0.77.1 – 19. Dezember 2026

### Neu

- Turbo: Beide Betriebsarten werden erklärt, der aktuelle Zustand steht oben mit Häkchen.
- Laufzeit: Test 1 Stunde, 1 bis 14 Tage oder unbegrenzt bis zum Ausschalten. Laufende Zeiten bleiben, Standard ist aus.

<br>

## 0.77.0 – 19. Dezember 2026

### Neu

- Einstellungen › System: Bündelt Leistung, E-Mail, Sprache, Admins und Protokoll. Alte Links funktionieren weiter.
- Datenbank-Turbo: Standardmäßig aus, von Admins stundenweise einschaltbar. Höhere Nutzung kann das kostenlose Tageskontingent aufbrauchen.

### Sonstiges

- Nach dem Update: Mit eigener Wrangler-Konfiguration den Zeitplan auf `*/2 * * * *` setzen, damit auch die Mail-Zwischenläufe stattfinden.

<br>

## 0.76.0 – 15. Dezember 2026

### Neu

- Rechnungsvorschau: PDF als Entwurf öffnen, ohne Rechnungsnummer, Währungssperre, Archivbeleg oder Mailversand.

<br>

## 0.75.0 – 15. Dezember 2026

### Neu

- Währung je Instanz: Admins wählen EUR, USD oder GBP, Start ist EUR. Offene Beträge werden beim Wechsel nicht umgerechnet.
- Nach dem Update: Vor einem Währungswechsel offene Zahlungsaufforderungen klären und geöffnete Seiten neu laden.
- Währungssperre: Erste Zahlung, Zahlungsunterlage oder Rechnung sperrt den Wechsel dauerhaft, auch nach Storno oder Löschen.
- Rechnungspositionen: Mit Leistungszeitraum, anpassbar. Eigene Bruttopreise müssen den Anmeldebetrag ergeben, Steuersätze sind überschreibbar.
- Anzahlung: Eine Anzahlungsrechnung je Anmeldung, die Schlussrechnung zieht sie ab. Zum Korrigieren zuerst die Schlussrechnung stornieren.
- Steuerangaben: Hinweis auf § 19 UStG, UK-VAT mit GBP-Kurs, US-Steuersätze. Kurs und Steuerpflicht prüft die Orga; keine E-Rechnung.
- Archiv: PDFs werden unverändert gespeichert und geprüft. Eine Sperre je Con schützt Zahlungsunterlagen vor dem Löschen.
- Finanzamt-ZIP: Neu mit Positionen, Zahlungsverlauf und Prüfsummen. Keine gemischten Währungen, kein automatischer Bankabgleich.
- Aufbewahrung: Die Zahlungshistorie bleibt nach dem Löschen der Con und wird bei gesetzter Frist nach deren Ablauf bereinigt.

### Sonstiges

- Nach dem Update: Eigene Worker-Konfigurationen brauchen das Kompatibilitätsflag `nodejs_als`.

<br>

## 0.74.0 – 15. Dezember 2026

### Neu

- Rechnungen UK und USA: Neue freiwillige Kontofelder (Sort Code, Routing- und Kontonummer) mit Prüfung. Alte Kontrollcodes bleiben gültig.
- VAT-Hinweis: Britische Rechnung mit Umsatzsteuer ohne VAT-Nummer löst eine Warnung aus, sperrt aber nichts.
- Finanzamt-Export: Bei Großbritannien und den USA mit englischen Überschriften, Zahlen und Datumsformat.

<br>

## 0.73.3 – 15. Dezember 2026

### Sonstiges

- Lizenz: Kontakt für kommerzielle Lizenzen ist jetzt con@jpfa.eu.

<br>

## 0.73.2 – 15. Dezember 2026

### Sonstiges

- Lizenz: Kommerzielle Nutzungslizenzen gibt es auf Anfrage (über GitHub). Der Lizenztext PolyForm Noncommercial 1.0.0 bleibt unverändert.

<br>

## 0.73.1 – 15. Dezember 2026

### Behoben

- Englisch: Beschriftungen im Rechnungsmodul sind jetzt übersetzt.

<br>

## 0.73.0 – 15. Dezember 2026

### Neu

- Modul „Rechnungen“: PDF-Rechnungen für Deutschland, Großbritannien und USA mit Nummernkreis und Storno. Anfangs aus, je Con einschaltbar.
- Rechnungen verschicken: Ansehen, drucken, per Mail mit PDF (auf Wunsch automatisch) oder unter „Meine Anmeldung“ laden.
- Fälschungsschutz: Jede Rechnung ist signiert und per QR-Code auf einer Prüfseite kontrollierbar.
- Nach dem Update: Für Rechnungen per Mail über Google Apps Script das neue Skript einfügen und neu bereitstellen.
- Daten fürs Finanzamt: ZIP je Con mit Übersicht, Zahlungen und Rechnungen, auch für gelöschte Cons. Unterlagen bleiben erhalten.
- Aufbewahrungsfrist: Mit Frist in Jahren werden alte Unterlagen automatisch zum Jahresende gelöscht; ohne Eintrag nie.
- Datenschutz: Neue Platzhalter für Rechnungsangaben und Aufbewahrung; die Datenauskunft nennt Rechnungsadresse und Rechnungen.
- Bezeichnung: Statt „Zugesagt“ heißt es überall „Platz zugesagt“.

<br>

## 0.72.2 – 15. Dezember 2026

### Neu

- Zimmervorschlag: Kinder kommen zur Aufsichtsperson, Familien zusammen ins Familienzimmer. Wünsche und Gründe werden besser erklärt.

### Behoben

- Verwaltung: Der Fokusrahmen im Feld „Springe zu“ wird nicht mehr abgeschnitten.

<br>

## 0.72.1 – 15. Dezember 2026

### Neu

- Texte: Unterstreichen im Editor, die Platzhalter-Box lässt sich einklappen.

<br>

## 0.72.0 – 15. Dezember 2026

### Neu

- Texteditor: Infotext, Datenschutz und Zahlungsinfo mit Knöpfen formatieren. Bestehende Texte bleiben gültig, in Mails steht Klartext.
- Vorschau: „Vorschau: so sehen es Teilnehmende“ zeigt die Anmeldeseite mit deinem Entwurf, ohne etwas zu senden.

<br>

## 0.71.0 – 15. Dezember 2026

### Neu

- Darstellung: System, Hell oder Dunkel wählbar, der Browser merkt es sich.
- Bedienung: Bessere Kontraste, mehr Platz auf kleinen Bildschirmen, mehr Barrierefreiheit.

<br>

## 0.70.0 – 15. Dezember 2026

### Neu

- Rezepte auf Englisch: Alle 20 mitgelieferten Rezepte folgen der Sprache. Eigene und angepasste bleiben wie geschrieben.
- Zeitumstellung: Hinweis bei Uhrzeiten, die es wegen der Umstellung nicht gibt.

### Behoben

- Zahlungen: Belege bleiben auch beim Löschen einzelner Anmeldungen erhalten; nach Erstattung zählt nur das Restguthaben.
- Anmeldungen und Zimmer: Wartelistengrenze und Gesamtbelegung stimmen, gleichzeitige Änderungen erzeugen keine Doppelungen.
- Pinnwand und Verwaltung: Alte Antworten überschreiben keine neuen Daten mehr; fehlende englische Texte ergänzt.

<br>

## 0.69.1 – 15. Dezember 2026

### Behoben

- Englisch: Zeitangaben vom Server, etwa zur Öffnung der Anmeldung, erscheinen jetzt englisch.

<br>

## 0.69.0 – 15. Dezember 2026

### Neu

- Englisch: Verwaltung, Druckseiten und Küche sind vollständig übersetzt, deine Eingaben bleiben wie sie sind.

### Behoben

- Englisch: Kleinere deutsche Reste entfernt.

<br>

## 0.68.6 – 15. Dezember 2026

### Behoben

- Englisch: Eingegebene Namen und Texte werden nicht mehr mitübersetzt (z. B. ein Raum „Fisch“ als „Fish“).

<br>

## 0.68.5 – 15. Dezember 2026

### Behoben

- Gleichzeitiges Bearbeiten: Veraltete Seiten überschreiben Räume, Tische, Schnellauswahl und Essensplan nicht mehr, sondern melden sich.
- Begleitperson nachträglich: Sie bekommt jetzt ihren Zugang per Mail.
- Essen und Einladungen: Abgeschaltete Abfragen verschwinden aus „Mein Plan“, der „Keine Einladungen mehr“-Link alter Mails geht weiter.
- Verwaltung: Häkchen bei „Bezahlt“ oder „Angekommen“ springen nicht zurück, das Tiefenfeld der Raumskizze ist bedienbar.

### Geschlossene Sicherheitslücken

- Gesperrter Orga-Link oder entfernter Admin: Eine offene Live-Verbindung zur geschlossenen Pinnwand wird jetzt beendet.

<br>

## 0.68.4 – 15. Dezember 2026

### Neu

- Allergen-Vorschlag: Kennt jetzt mehr Käsesorten und Gebäck.

### Behoben

- Direktnachrichten: Teilnehmende mit Konto werden nicht mehr als „ohne Handy“ abgewiesen.
- Rezepte: Umbenannte Zutaten behalten nicht die alten Allergene.
- Eingaben: Live-Aktualisierungen verwerfen angefangene Eingaben nicht mehr.
- Datenschutz: Koch- und Bestellangaben werden mit der Person gelöscht und stehen in der Datenauskunft.
- Orga und Protokoll: Orga kann Textbausteine neu speichern, halbe Admin-Logins stehen nicht mehr als „Angemeldet“.

### Geschlossene Sicherheitslücken

- Passwort-Link: Er umgeht die Zwei-Faktor-Anmeldung nicht mehr und beendet alle alten Anmeldungen. Bitte aktualisieren.
- Passwortwechsel und Zwei-Faktor: Andere Geräte werden jetzt auch von der Pinnwand abgemeldet.
- PIN vergessen: Erfundene Namen verbrauchen nicht mehr das Tageskontingent für Mails.

<br>

## 0.68.3 – 14. Dezember 2026

### Geschlossene Sicherheitslücken

- Tabellen-Export: Texte, die mit =, +, - oder @ beginnen, laufen in Excel nicht mehr als Formel.
- Textbausteine und Rezepte: Ändern, ausblenden und löschen dürfen nur noch Admins; neue anlegen darf die Orga weiterhin.
- Demo: Besucher können keine Benachrichtigungen an fremde Geräte schicken und sehen keine Namen echter Admins.

<br>

## 0.68.2 – 14. Dezember 2026

### Behoben

- Zeitraum verschieben: Nur Admins dürfen das Ende weit vorziehen, mit Bestätigung. Bei „automatisch löschen“ bitte aktualisieren.
- Anmelde-Einstellungen: Eine veraltete Seite setzt Preise und „Anmeldung offen“ nicht mehr zurück.
- Mails: Geht keine Mail raus, bleiben die alten Links für Einladung, Zusage und Warteliste gültig.
- Warteliste am Tisch: Gleichzeitige Anfragen überfüllen sie nicht mehr.

<br>

## 0.68.1 – 14. Dezember 2026

### Behoben

- Spieltische: Gleichzeitige Partien belegen nicht mehr denselben Tisch zur selben Zeit.

### Geschlossene Sicherheitslücken

- Orga-Link: Archivieren oder auf Entwurf setzen dürfen nur noch Admins.
- Benachrichtigungen: Push geht nur noch an die Dienste der Browser; je Person bleiben die 10 neuesten Geräte.

<br>

## 0.68.0 – 14. Dezember 2026

### Behoben

- Nachzahlung: Wird eine bezahlte Anmeldung teurer, steht der Rest jetzt als „offen“ da, mit „Nachzahlung erhalten“ und in Mails.
- Nach dem Update: Bei nachträglich geänderten Anmeldungen prüfen, ob der Betrag stimmt; er gilt sonst als gezahlt.
- Gleichzeitige Anmeldungen: Keine Überbuchung und keine doppelte Adresse mehr.
- Kleinigkeiten: Falsche Google-Schlüssel werden erkannt; geht keine Mail raus, gilt der alte Link weiter.
- Zahlungsunterlagen: Sie bleiben beim Löschen erhalten (Einstellungen › Zahlungsunterlagen). Bitte aktualisieren.

### Geschlossene Sicherheitslücken

- Sperren und Kontaktformular: Viele gleichzeitige Anfragen umgehen Sperren nicht mehr; Grenzen folgen dem Mail-Tagesmaximum.

<br>

## 0.67.0 – 14. Dezember 2026

### Neu

- Zahlungsinfo: {Verwendungszweck} setzt die Referenz der jeweiligen Anmeldung ein.
- Englische Platzhalter: Deutsche und englische Namen funktionieren, auch gemischt.

### Behoben

- Texte: Lange Datenschutztexte blockieren die englische Ansicht nicht mehr.

<br>

## 0.66.1 – 14. Dezember 2026

### Neu

- Ort & Zeitraum: Menü und Überschriften nennen den Ort zuerst.

<br>

## 0.66.0 – 14. Dezember 2026

### Neu

- Kontaktformular: Erscheint mit Empfangsadresse im Impressum, begrenzt auf 30 Nachrichten am Tag, ohne Speicherung.
- Nach dem Update: Damit Antworten direkt an die Schreibenden gehen, braucht das Google-Konto das neue Skript.
- Ort der Con: Schon beim Anlegen eintragbar; {Con-Ort} setzt ihn in Texte und die Datenschutz-Vorlage ein.

<br>

## 0.65.0 – 14. Dezember 2026

### Neu

- Datenschutz-Vorlage: 13 Stellen füllen sich aus deinen Einstellungen. Bei eigenem SMTP-Server den Anbieter selbst eintragen.
- Ältere Texte: „Platzhalter einsetzen“ ersetzt unveränderte Vorlagenstellen.
- Nur ein Vorschlag: Die Vorlage ist keine Rechtsberatung, prüfe den Text selbst.

<br>

## 0.64.1 – 14. Dezember 2026

### Neu

- Einladungen: Die Zahlen beim Stand sind jetzt Filterknöpfe.

### Behoben

- Von Hand einladen: Fehlende Namen für {Vorname} oder {Name} werden schon beim Tippen gemeldet, dann wird nichts verschickt.

<br>

## 0.64.0 – 14. Dezember 2026

### Neu

- Ungenutzte Konten löschen: Nach 1 bis 5 Jahren, Voreinstellung aus, mit Vorwarnung. Konten mit kommender Anmeldung bleiben.
- Zuletzt aktiv: Auch Nutzung der Pinnwand und neue Anmeldungen zählen; angemeldete Konten gelten nach dem Update als aktiv.
- Datenschutz-Vorlage: Neuer Platzhalter {Löschung Konten}, auch die Zugangs-Mail nennt die Frist.
- Private Treffen: Datenschutzhinweis und Impressum lassen sich abschalten.

<br>

## 0.63.0 – 14. Dezember 2026

### Neu

- Impressum: Ein Text für alle Cons unter Einstellungen, mit Vorlage. Es erscheint als Link unten und auf /impressum.

<br>

## 0.62.0 – 14. Dezember 2026

### Neu

- Kalender-Abo: Holt dein Kalender regelmäßig ab, verschwinden unnötige Kalender-Knöpfe. „Mein Plan“ zeigt den letzten Abruf.

<br>

## 0.61.0 – 14. Dezember 2026

### Neu

- Zeitformat: Admins wählen 24 Stunden (Standard) oder 12 Stunden mit AM/PM, gültig auf allen Seiten und in Mails.
- Essenszeiten: Als Uhrzeit oder Zeitraum; „Mein Plan“ und Kalender zeigen keine erfundene Stunde mehr.
- Außerdem: Aufgeräumte Pinnwand, Flohmarkt-Angebote bearbeitbar, seltene Einstellungen klarer benannt.

### Behoben

- Filter: „Meine“ zusammen mit „Freie Plätze“ zeigt eigene Partien mit freien Plätzen.
- Ohne Ende: Termine ohne Ende stehen als Zeitpunkt; ältere behalten die Stunde, bis du „Ende“ leerst.
- Handy: Die Filterknöpfe der Pinnwand stehen zu zweit nebeneinander.
- Englisch: Raumnamen und eigene Felder bleiben unübersetzt, weitere Übersetzungen ergänzt.

<br>

## 0.60.2 – 14. Dezember 2026

### Neu

- Direkt zur Aufgabe: „Namensschilder“, „Zimmerverteilung“ und „Zahlungseingang“ führen zum passenden Bereich. Die Suche verbucht nichts.

<br>

## 0.60.1 – 14. Dezember 2026

### Neu

- Verwaltung: Menü und Hinweise richten sich nach den eingeschalteten Modulen.
- Springe zu: Findet auch Aufgaben wie „Check-in“ und nennt ausgeschaltete Module.

### Behoben

- Handy: Der Einrichtungsassistent passt auf schmale Bildschirme.
- Anmeldeformular: Ohne gewählten Tarif steht an der Summe „Grundpreis“ mit „Tarif noch wählen“ statt „Gesamt“.

<br>

## 0.60.0 – 14. Dezember 2026

### Neu

- Modul „Preise & Zahlung“: Aus = kostenlose Con, Zugang schon mit der Zusage. Gespeicherte Preise bleiben.
- Modul „Räume & Tische“: Lässt sich abschalten, gespeicherte Räume bleiben.
- Verwaltung: Selten gebrauchte Schalter sind ausgeblendet, „Alle Einstellungen zeigen“ holt sie zurück.

<br>

## 0.59.0 – 13. Dezember 2026

### Neu

- Ersteinrichtung: Erst nur Code, Name und Admin-Zugang, danach ein überspringbarer Assistent in fünf Schritten.
- Startseite: Offene Einrichtungsschritte werden angezeigt und sind unter Einstellungen erreichbar.
- Neue Con: Als Assistent mit drei Fragen zu den Modulen, Vorlagen und Terminvorschau.

<br>

## 0.58.2 – 13. Dezember 2026

### Neu

- Kleinigkeiten: Kleinere Demo-Leiste, „ae“ in der Suche, Raumpläne erst mit Tischen einschaltbar.

### Behoben

- Entwurf: Tarif und Ernährung werden nicht mehr still vorbelegt und müssen neu gewählt werden.
- Anmeldeformular: Die Liste fehlender Angaben erscheint auch bei nur einer und ist am Handy sichtbar.

<br>

## 0.58.1 – 13. Dezember 2026

### Behoben

- Handy: Knöpfe und Datumsfelder überdecken oder überragen nichts mehr.
- Zu erledigen: Der Hinweis zur Pinnwand erscheint nur noch, wenn wirklich niemand hineinkommt.

<br>

## 0.58.0 – 13. Dezember 2026

### Neu

- Neue Module: „Programm“, „Mein Plan & Kalender“, „Schnellauswahl“ und die Vorlage „Schlank: nur Spieltische“.
- Anmeldung abgelaufen: Beim Speichern kannst du dich neu anmelden, die Eingaben bleiben erhalten.
- Verwaltung: „Springe zu …“, letzte Seite wird wieder geöffnet, Historie mit Filtern und „Rückgängig“.
- Anmeldeformular: Liste fehlender Angaben und ein Entwurf auf dem Gerät, ohne Ernährung oder Allergien.
- Raumübersicht: Räume ohne Plan als Tischliste, Status auch ohne Farbe erkennbar, „Mitspielen“ direkt an der Partie.

<br>

## 0.57.0 – 13. Dezember 2026

### Neu

- Raumskizze: Räume direkt in der Verwaltung zeichnen, mit Tischen, Türen, Fenstern und Beschriftungen.
- Programm zwischen den Tischen: Programmpunkte erscheinen als Banner zur passenden Uhrzeit.

<br>

## 0.56.2 – 13. Dezember 2026

### Neu

- Raumübersicht: Mehrere Pläne untereinander, enge Tischmarken werden versetzt.

### Behoben

- Änderungshistorie: Automatisch ergänzte Standardwerte zählen nicht als Änderung.

<br>

## 0.56.1 – 13. Dezember 2026

### Neu

- Änderungshistorie: Auf Englisch und mit verständlichen Feldnamen.
- Raumübersicht: Räume ohne Plan stehen als kurzer Hinweis da.

### Behoben

- Kein stilles Überschreiben: Veraltete Seiten melden „inzwischen geändert“ und lassen sich neu laden.

<br>

## 0.56.0 – 13. Dezember 2026

### Neu

- Raumpläne: Je Raum ein Bild hochladen und Tische darauf platzieren; die Pinnwand zeigt freie und volle Tische.

<br>

## 0.55.0 – 13. Dezember 2026

### Neu

- Änderungshistorie: Admins und Orga-Links sehen Änderungen an Einstellungen und stellen sie wieder her.
- Grenzen: Module und bestimmte Fragen stellen nur Admins wieder her; Mails, Zahlungen und gelöschte Daten lassen sich nicht zurücknehmen.
- Vergleich über Cons: Kennzahlen der letzten sechs Cons nebeneinander, auch als CSV.
- Runde suchen: Freies Feld für eigene Spielart.

<br>

## 0.54.1 – 13. Dezember 2026

### Neu

- Runde suchen: Bis zu 6 Zeiten gleichzeitig.

### Behoben

- Pinnwand: „Essen: meine Auswahl“ blendet keine Tische mehr aus, die Orga darf wieder fremde Spiele ändern.
- Mein Plan: Antworten auf Essensfragen ergänzen die Mahlzeiten statt andere zu verdrängen.

<br>

## 0.54.0 – 13. Dezember 2026

### Neu

- Raumübersicht: Tische je Raum, frei, teils belegt oder voll, nach Tag und Uhrzeit.
- Tischansicht: Kachel oder Link zeigt, was am Tisch läuft, mit „Tisch hier eröffnen“.
- Raum je Tisch: Jeder Tisch kann einem Raum zugeordnet werden.
- Drucken: Tischaufsteller mit QR-Code, der Aushang ohne Anmelde-Kasten.
- Spielpartner finden: Neues Modul: „Ich suche eine Runde“, mit passenden Tischen und Einladen.
- Neue Felder: Schwierigkeit und „Ich erkläre die Regeln“, beide optional.

### Behoben

- Statistik: Beim ersten Besuch stimmen die Con-Tage sofort.

<br>

## 0.53.0 – 13. Dezember 2026

### Neu

- Favoriten: Stern neben dem Spielnamen, wie „Will ich spielen“.
- Benachrichtigungen: Neuer Tisch, freier Platz und Erinnerung vor Partien sind wählbar, anfangs aus.
- Offline: Plan und Infos zeigen den letzten Stand; sie werden beim Abmelden bzw. 14 Tage nach der Con gelöscht.
- Datenschutz: Vorlage und Datenauskunft nennen Favoriten, Benachrichtigungen und Gerätedaten.

<br>

## 0.52.0 – 12. Dezember 2026

### Neu

- Programm: Orga trägt Programmpunkte ein; sie erscheinen in „Infos“, „Mein Plan“ und im Kalender.
- Mein Plan: Zeitleiste je Tag mit Tischen, Essen, Programm und eigenen Terminen, die nur auf dem Gerät bleiben.
- Kalender-Abo: Geheimer Link je Person, erneuerbar oder abschaltbar. Endet auch mit Storno, Löschen oder Ende der Con.
- Außerdem: Sprachknopf mit Flagge, Überschneidungen auch mit Programm, Datenschutz nennt den Kalender-Schlüssel.

<br>

## 0.51.0 – 12. Dezember 2026

### Neu

- Kennzahlen sichern: Vor dem Löschen von Daten oder Con sichert die App Zahlen ohne Namen; kleine Werte stehen als „< 3“.
- Löschen geht vor: Klappt das Sichern nicht, wird trotzdem gelöscht.
- Kennzahlen ansehen: Unter Einstellungen, auch von gelöschten Cons, einzeln löschbar.

<br>

## 0.50.0 – 12. Dezember 2026

### Neu

- Überblick: Kacheln mit Zahlen zu Anmeldungen, Zahlungen, Zimmern und Essen, antippen führt zum Bereich.
- Zu erledigen: Offene Punkte auf einen Blick; E-Mail- und Löschfristen-Punkte sehen nur Admins.
- Con-Vorlagen: Termine werden verschoben statt geleert, mit Vorschau; Essensplan und Ansprechpersonen kommen mit.
- Als Vorlage sichern: Nur Admins, ohne Personendaten; bleibt auch nach Löschen der Con.
- Aushang: Ansprechpersonen werden jetzt gespeichert.

### Behoben

- Handy: Die Kopfzeile der Verwaltung bricht um.

<br>

## 0.49.1 – 12. Dezember 2026

### Neu

- Englische Datenschutz-Vorlage: Eingefügt wird die Sprache der Oberfläche. Bei Abweichungen gilt die deutsche Fassung.

<br>

## 0.49.0 – 12. Dezember 2026

### Neu

- Vorabprüfung: Vor dem Veröffentlichen zeigt ein Dialog, was fehlt. Kritische Punkte musst du ankreuzen.
- Löschfristen im Datenschutztext: Neue Platzhalter setzen die Termine ein, ältere Texte lassen sich umstellen.
- Überschneidungen: Gerechnet mit Beginn und Dauer; Hinweis mit „Trotzdem mitspielen“, auch Essenszeiten zählen.

### Behoben

- Englisch: Kleinere Übersetzungsfehler behoben.

<br>

## 0.48.0 – 12. Dezember 2026

### Neu

- Englisch: Alle Seiten, Druckfenster, Meldungen und Mails gibt es jetzt auf Deutsch und Englisch.
- Sprache wählen: Admins stellen die Sprache für alle ein, jede Person kann sie oben auf ihrem Gerät umschalten.
- Mails: Mails der Orga gehen in der Sprache für alle raus, selbst ausgelöste in deiner Sprache. Eigene Texte bleiben unverändert.

### Behoben

- Demo: Die Demo-Leiste aktualisiert sich nach An- und Abmelden.

<br>

## 0.47.0 – 12. Dezember 2026

### Neu

- Automatisch löschen: Jeder Löschschritt nach der Con lässt sich 1 bis 365 Tage nach Con-Ende automatisch ausführen.
- Nur Admins: Zum Einschalten ist eine doppelte Bestätigung nötig. Neue Cons aus einer Vorlage übernehmen die Automatik nicht.

<br>

## 0.46.0 – 9. Dezember 2026

### Neu

- Einstellungen: Alles für die ganze Instanz steht jetzt auf einer eigenen Seite „Einstellungen“.
- Verwaltung: Neue Gruppe „Essen“, kürzere Erklärungen und aufgeräumte Startseite, Essensplan und Anmeldungen.
- Pinnwand: Übersichtlichere Leiste, Spieleliste und Infos; die Admin-Leiste heißt jetzt „Verwaltung“.
- Anmeldeseite: Kürzer; den Benutzernamen wählst du erst beim Festlegen des Passworts.

<br>

## 0.45.1 – 9. Dezember 2026

### Neu

- Anmeldungen: Neuer Überblick mit Zahlen und übersichtliche Filter, auch am Handy passend.
- Neue Bezeichnungen: „Eingegangen“ heißt für die Orga jetzt „Zu entscheiden“, „Angemeldet“ heißt „Zugesagt“.

<br>

## 0.45.0 – 9. Dezember 2026

### Neu

- Demo-Modus: Eine eigene Demo-Instanz ist per Cloudflare-Secret „DEMO_MODE“ möglich. Ohne das Secret ändert sich nichts.
- Demo-Rechte: Heikles wie Cons löschen, Admins, Passwörter oder E-Mail-Versand dürfen dort nur echte Admins.
- Demo-Inhalt: Anmelden ohne Passwort, jede Nacht frische Beispiel-Con; Mails landen im Demo-Postausgang.
- Zimmerplan: „über Belegung“ heißt jetzt „Normalbelegung voll, Zusatzbett“.

<br>

## 0.44.0 – 8. Dezember 2026

### Neu

- Tischliste: Du kannst Tische anlegen und beim Eröffnen wählen. Ein Tisch trägt zur selben Zeit nur eine Partie.
- Spieletitel: Schreibweisen mit ä, ö, ü, ae oder ß zählen als dasselbe Spiel; doppelte Wünsche werden zusammengeführt.
- Wunschspiele: Beim Tippen siehst du, ob ein Spiel schon gewünscht oder mitgebracht wird.

<br>

## 0.43.1 – 8. Dezember 2026

### Neu

- Spielräume & Tische: Neu gegliedert; Einstellungen zum Eröffnen und Mitspielen stehen jetzt dort.
- Schalter: Bei „Mitspielen nur während der Con“ und „Dauerspiele für alle“ ist die gültige Stellung markiert.

<br>

## 0.43.0 – 8. Dezember 2026

### Neu

- Tarife: Bis zu 20 eigene Ermäßigungen (Prozent oder Betrag), in den Kosten als eigene Zeile, nie unter 0 €.
- Tarif ändern: Die Orga kann den Tarif einer Anmeldung ändern; der Betrag wird neu berechnet, außer er ist von Hand festgelegt.
- Geschlecht und Rauchen: Admins können diese Abfrage in der Anmeldung abschalten.
- Dauerspiele: Tische können über mehrere Tage laufen; eröffnen dürfen Orga und Admins oder auf Wunsch alle.
- Wunschspiele: Neues Modul zum Wünschen und Abstimmen, mit Nachricht, wenn jemand das Spiel mitbringt.
- Sonstiges: Hinweise zur Partie bis 1500 Zeichen; Datenschutz-Vorlage um Tarif und Wunschspiele ergänzt.

<br>

## 0.42.4 – 6. Dezember 2026

### Behoben

- Entwurf: Admins und Orga können die Anmeldeseite einer unveröffentlichten Con wieder ansehen.

<br>

## 0.42.3 – 6. Dezember 2026

### Neu

- Verwaltung: Oben führt „Alle Cons“ zur Übersicht.

<br>

## 0.42.2 – 6. Dezember 2026

### Behoben

- Entwurf: Admins und Orga-Links können dort Tische eröffnen.
- Tisch eröffnen: Beim Laden der Pinnwand kann kein falscher Tag mehr vorausgewählt sein.
- Anmeldung: Fehlt der Datenschutz-Haken oder die Antwort zu Einladungen, springt die Seite jetzt zum Feld.

<br>

## 0.42.1 – 6. Dezember 2026

### Neu

- Orga-Bemerkung: Ein Hinweis erinnert daran, dass die Person die Bemerkung per Datenauskunft lesen kann.

<br>

## 0.42.0 – 6. Dezember 2026

### Neu

- Platzhalter: Vorschau zeigt Wert und Einfügestelle, bevor du sie übernimmst.
- Datenauskunft: Admins können alles zu einer Person Gespeicherte ansehen und verschicken (Art. 15 DSGVO).
- Datenschutztext: Offene [Stellen] sind farbig markiert und lassen sich anspringen.
- Datenschutz-Vorlage: Ergänzt um die Datenauskunft auf Wunsch.

### Behoben

- Namensschilder: Buchstaben wie g oder p werden unten nicht mehr abgeschnitten.

<br>

## 0.41.0 – 6. Dezember 2026

### Neu

- Datenschutz-Vorlage: Lässt sich per Knopf einfügen; offene Stellen in [Klammern] werden angezeigt.
- Name ändern: Admins können den Namen der Con-Verwaltung auf der Startseite ändern.
- Bug melden: Der Absender wird auf dem Gerät gemerkt.

<br>

## 0.40.0 – 6. Dezember 2026

### Neu

- Platzhalter: Infotext, Datenschutz und Zahlungsinfo füllen Daten wie Con-Datum oder Preise selbst aus, auch in Mails.
- Tippfehler: Unbekannte Platzhalter werden beim Speichern abgelehnt.
- Datenschutz-Vorlage: Nutzt die Platzhalter, Name und Zeitraum musst du nicht mehr jedes Jahr eintragen.
- Rundmail: Neue Mailvorschau mit Beispielperson.
- Zwei-Faktor: Für Teilnehmer-Konten jetzt standardmäßig „Freiwillig“. Gespeicherte „Aus“ oder „Pflicht“ bleiben.
- Namensschilder: Möglichst alle in einer Schriftgröße.

<br>

## 0.39.0 – 6. Dezember 2026

### Neu

- Einladungen: Mehrere Erinnerungen, Import aus Excel oder CSV, Mailvorschau und Auswahl früherer Cons.
- Anmeldungen: Zahlen sind anklickbar und filtern die Liste.
- Zimmerwunsch: Admins können den Wunsch-Zimmerpartner abschalten.
- Löschen nach der Con: Vier einzeln bestätigte Schritte, neu für sensible Daten und private Nachrichten.
- Datenschutz-Vorlage: Angepasst, mit eigener Löschfrist für sensible Angaben und private Nachrichten.
- Pinnwand: Bis zu drei eigene Felder beim Tisch eröffnen; die Orga kann Pinnwand-Namen ändern.
- Namensschilder: Du wählst, ob Name, Nickname oder beides groß gedruckt wird.

<br>

## 0.38.4 – 6. Dezember 2026

### Neu

- Tischkarte: Die Startzeit ist deutlicher hervorgehoben.

<br>

## 0.38.3 – 6. Dezember 2026

### Behoben

- Pinnwand-Dialoge: Beim Markieren von Text gehen keine Eingaben mehr verloren.

<br>

## 0.38.2 – 6. Dezember 2026

### Behoben

- Neue Con aus Vorlage: Die Module der alten Con werden mit übernommen.

### Sonstiges

- Technik: Entwicklungswerkzeuge für Tests aktualisiert.

<br>

## 0.38.1 – 5. Dezember 2026

### Neu

- Anmeldung: „Stand“ zeigt, was Teilnehmende gerade sehen; Warnung bei fehlendem Zimmerpreis.
- Anmeldeseite: „Zur Pinnwand“ erscheint bei geschlossener Pinnwand erst mit Zugang.

### Behoben

- Kalender-Link: Funktioniert wieder ohne Anmeldung und enthält nur die eine Partie.
- Neue Con aus Vorlage: Die alte Frist „Kostenlos stornieren bis“ wird nicht mehr übernommen.
- Ausgeschaltete Module: Essen, Teilnehmer-Konten und Einladungen zeigen keine Fragen und Hinweise mehr.
- Übernachtung: Wird sie nicht mehr angeboten, lassen sich bestehende Anmeldungen trotzdem ändern.

### Geschlossene Sicherheitslücken

- Geschlossene Pinnwand: Geräte ohne Zugang bekommen auch über die Live-Verbindung keine Inhalte mehr.
- Entwurf und Archiv: Die Zugangsseite verrät den Namen eines Entwurfs nicht mehr; archivierte Cons zeigen „vorbei“.
- Entwicklung: Eine Lücke in den Entwicklungswerkzeugen wurde durch Aktualisierung geschlossen.

<br>

## 0.38.0 – 5. Dezember 2026

### Neu

- Benutzername: Teilnehmende können ihn bei der Anmeldung selbst wählen und später ändern.
- Nur zum Einloggen: Auf der Pinnwand steht weiter der Name nach der Namensregel der Con.

<br>

## 0.37.0 – 5. Dezember 2026

### Neu

- Module: Die Pinnwand lädt nur eingeschaltete Module und erst, wenn der Zugang bestätigt ist.

### Sonstiges

- Technik: Die Module wurden intern sauberer getrennt. An der Bedienung ändert sich nichts.

<br>

## 0.36.1 – 5. Dezember 2026

### Neu

- Module: Abhängige Module schalten sichtbar mit ein oder aus, mit Rückfrage vorher.

### Behoben

- Geschlossene Pinnwand: Inhalte blitzen nicht mehr kurz auf, und die Seite zeigt keine veraltete Fassung.

<br>

## 0.36.0 – 5. Dezember 2026

### Neu

- Pinnwand nur für Teilnehmende: Mit Anmeldung sehen nur noch Angemeldete, Eingetragene, Orga und Admins die Inhalte.
- Tische: Sie stehen nach vollen Stunden gruppiert.
- Update-Hinweis: „Nicht mehr anzeigen“ blendet ihn bis zur nächsten Version aus.
- „Update holen“: Entfernt nun veraltete Programmdateien; eigene Bilder bleiben.

### Sonstiges

- Technik: Code nach Modulen geordnet. An der Bedienung ändert sich nichts.

<br>

## 0.35.0 – 5. Dezember 2026

### Neu

- Module je Con: 14 Funktionsbereiche lassen sich einzeln ein- und ausschalten; die Daten bleiben erhalten.
- Ohne Pinnwand: Eine Con kann auch nur die Anmeldung nutzen oder nur die Pinnwand.
- Folgen: Ohne Übernachtung nur Tagesgäste, ohne Konten ist die Pinnwand offen, ohne Einladungen die Anmeldung.
- Rechte: Nur Admins schalten Module. Ist „Protokoll“ aus, wird für diese Con nichts protokolliert.

<br>

## 0.34.0 – 5. Dezember 2026

### Neu

- Protokoll: Admins sehen, wer wann was geändert hat; alte Einträge werden nach 12 Monaten gelöscht (einstellbar).
- Teilnehmer-Konten: Mehrere zusammen zurücksetzen oder löschen; Anmeldungen und Zahlungen bleiben dabei.
- Bug melden: Neues Pflichtfeld „Absender / Con“.

<br>

## 0.33.0 – 5. Dezember 2026

### Neu

- Wer darf sich anmelden? Alle, nur Eingeladene oder erst Eingeladene und dann alle.
- Einladungen: Jede gilt für eine Anmeldung; Erinnerung vor der Öffnung für alle und „Einladung verloren?“.
- Anmeldungen: Anzeige und Filter nach Einladung.
- Stornoregel: Frist für kostenloses Stornieren, sichtbar auf Seiten und in Mails, mit Bestätigungsmail.
- Rückzahlung: Die Verwaltung zeigt fällige Rückzahlungen; du vermerkst „Zurückgezahlt“ mit Betrag.

### Behoben

- Einladungen: Neu Eingeladene werden nicht mehr mit „wieder dabei“ begrüßt.

<br>

## 0.32.3 – 4. Dezember 2026

### Neu

- Unbekannte Adressen: Zeigen „Diese Seite gibt es nicht“ statt der Startseite.
- Barrierefreiheit: Vorleseprogramme nennen im Anmeldeformular die Frage zu jeder Auswahl.

### Geschlossene Sicherheitslücken

- Alle Seiten: Schutz gegen Einbetten in fremde Seiten und Weitergabe von Adressen; Kamera, Mikrofon, Standort gesperrt.

### Sonstiges

- Sicherheit melden: Lücken bitte privat über GitHub melden.

<br>

## 0.32.2 – 4. Dezember 2026

### Sonstiges

- Technik: Automatische Prüfungen und Update-Vorschläge auf GitHub. An der App ändert sich nichts.

<br>

## 0.32.1 – 4. Dezember 2026

### Neu

- Rezepte: Die Angabe „Ergibt ca. …“ rechnet jetzt mit der Personenzahl mit.

<br>

## 0.32.0 – 4. Dezember 2026

### Neu

- Rezeptsammlung: 20 Vorlagen und eigene Rezepte mit Allergenen, Suche und Druck.
- Kochen & Einkaufen: Rezepte in Mahlzeiten übernehmen; Einkaufsliste und Kochplan mit Allergenen.
- Pinnwand: Bei Kochmahlzeiten stehen Gericht und Allergene.
- Verpflegung: „Keine“ jetzt auch bei Übernachtung.
- Lizenz: PolyForm Noncommercial 1.0.0 mit Link zum Quellcode unten auf den Seiten.

<br>

## 0.31.2 – 4. Dezember 2026

### Neu

- Kochteam: Bestätigte Teilnehmende lassen sich suchen und auswählen, weitere Namen frei eintragen.

### Behoben

- Kochen und Bestellen: Einträge von Hand gehen nur noch bei passender Mahlzeit.

<br>

## 0.31.1 – 4. Dezember 2026

### Neu

- Essensplan und Rezepte: Übersichtlicher am Handy und auf breiten Bildschirmen.

<br>

## 0.31.0 – 4. Dezember 2026

### Neu

- Selbstversorger-Con: Je Mahlzeit gemeinsam kochen, bestellen oder jeder für sich.
- Mitmachen: „Ich koche mit“ und „Ich bestelle mit“; Bestellwünsche mit Namen sieht nur die Orga.
- Kochen & Einkaufen: Kochteams, Bestellliste, Rezepte mit Mengen sowie Einkaufsliste und Kochplan zum Drucken.
- Datenschutz: Die Koch- und Bestellangaben werden mit den Anmelde- bzw. Pinnwand-Daten gelöscht.

<br>

## 0.30.0 – 4. Dezember 2026

### Neu

- Essensfrage bei der Anmeldung: Pflichtfrage wie „Mittag am letzten Tag?“, auf Wunsch änderbar bis zu einem Termin.
- Einladungen: Vor dem Versand zeigt eine Prüfseite Hinweise und ein Beispiel.

### Behoben

- Anmeldung ändern: Geschlecht und Rauchen gehen im Formular nicht mehr verloren.

<br>

## 0.29.0 – 4. Dezember 2026

### Neu

- Orga-Links: Neue Links lassen sich erneut anzeigen; ältere gelten weiter, lassen sich aber nicht anzeigen.
- Allergie-Angaben: Admins können falsche oder Spaß-Einträge löschen.
- Schnellauswahl: Kürzere Knöpfe; eigene Spiele bis 100 Plätze.

<br>

## 0.28.2 – 4. Dezember 2026

### Neu

- Zimmervorschlag: Bei „gleiche Anmeldung“ stehen Anmeldenummer und Mitbewohner dabei.

<br>

## 0.28.1 – 4. Dezember 2026

### Behoben

- Startseite: Abstand bei den archivierten Cons korrigiert.

<br>

## 0.28.0 – 4. Dezember 2026

### Neu

- E-Mail-Versand: Neben Google jetzt auch eigenes Postfach (SMTP), Brevo, Mailjet und Mailgun, mit Anleitung.
- Testmail: Vor dem Speichern wird getestet, Fehlermeldungen sagen, was zu tun ist.
- Tagesgrenze: Einstellbar; Passwörter und Schlüssel werden verschlüsselt gespeichert.
- Anmeldungen: Die Liste zeigt zuerst alles außer storniert und geghostet.

<br>

## 0.27.0 – 4. Dezember 2026

### Neu

- Automatisch löschen: Auf Wunsch werden archivierte Cons nach 3 Monaten mit allen Daten gelöscht. Standard: aus.
- Einladungsliste: Zustimmende bleiben mit Name und E-Mail erhalten, auch wenn die Con gelöscht wird.
- Einwilligung: Die Anmeldung fragt Ja oder Nein zu Einladungen, ohne Vorauswahl.

### Behoben

- Archivierte Cons: Admins können sie wieder öffnen.

<br>

## 0.26.1 – 4. Dezember 2026

### Neu

- Zimmerplan: Symbole statt Buchstaben für Geschlecht und Rauchen.

<br>

## 0.26.0 – 4. Dezember 2026

### Neu

- Geschlecht und Rauchen: Bei Übernachtung abgefragt; „divers“ nur, wenn ein Admin es anbietet.
- Automatisch zuordnen: Berücksichtigt beides; passt kein Zimmer, bleibt die Person offen.
- Datenschutz: Die Angaben werden nach der Con gelöscht; Vorlage ergänzt.

<br>

## 0.25.1 – 4. Dezember 2026

### Neu

- Zimmerart wählen: Die Erklärung zeigt „An“ und „Aus“ getrennt.

<br>

## 0.25.0 – 4. Dezember 2026

### Neu

- Preisfelder: Nur noch die zur Verpflegung passenden Felder.
- Preise: Der Aufschlag „Verpflegung pro Tag“ entfällt; alte Preise werden beim Update betragsgleich umgerechnet.
- Tagesgäste: „Pflicht“ heißt jetzt „Immer dabei“; Hinweis bei fehlendem Preis mit Verpflegung.

<br>

## 0.24.0 – 4. Dezember 2026

### Neu

- Rechte: Zusage, Warteliste, Nachrücken und Ghosten dürfen nur noch Admins, nicht Orga-Links.
- Übernachtungspreis: Je Zimmerart oder ein Preis für alle.

<br>

## 0.23.0 – 4. Dezember 2026

### Neu

- Belegung und Betten: Normale Belegung und Höchstzahl getrennt; die Orga kann von Hand bis zur Bettenzahl belegen.
- Plätze: Keine Gesamt-Höchstzahl mehr, sondern Betten und Tagesgäste pro Tag.
- Preise: Alle Preise stehen jetzt unter „Verpflegung & Preise“.

### Behoben

- Zimmer ändern: Die Bettenzahl springt nicht mehr auf 1.

<br>

## 0.22.0 – 4. Dezember 2026

### Neu

- Plätze: Übernachtung zählt nach Betten, Tagesgäste haben eine Höchstzahl pro Tag; die Gesamtzahl ist freiwillig.
- Betten: Standard je Zimmerart, einzelne Zimmer können abweichen.
- Warteliste: Mit Höchstzahl; ist sie voll, ist keine Anmeldung mehr möglich. Die Orga kann trotzdem eintragen.
- Ohne Zimmerwahl: Die Anmeldung fragt nur Übernachtung und Wunsch-Zimmerpartner.
- Zimmer zuordnen: Ein Vorschlag lässt sich prüfen, ändern und erst dann übernehmen.
- Überbuchung: Hinweise bei Zusagen über die Plätze hinaus.

<br>

## 0.21.1 – 4. Dezember 2026

### Neu

- Zusage und Warteliste: Der gewählte Knopf ist markiert, und vor Überbuchung wird gewarnt.
- Zusage-Mail: Der Zahlungssatz erscheint nur bei offenem Betrag.

### Behoben

- Sammelzusage: Wird als Ganzes gespeichert; bricht sie ab, ändert sich nichts.

<br>

## 0.21.0 – 4. Dezember 2026

### Neu

- Schnellauswahl: Orga und Admins verwalten sie; neu „Fillergames“, bis 16 eigene Spiele, Einträge ausblendbar.
- Neue Con aus Vorlage: Übernimmt die Schnellauswahl.

<br>

## 0.20.0 – 4. Dezember 2026

### Neu

- Drei Schritte: Eingangsbestätigung, dann Zusage mit Zahlungsaufforderung oder Warteliste, dann nach „Bezahlt“ der Zugang. Abschaltbar.
- Mail schreiben: Eine Mail an genau eine Person direkt aus der Anmeldung.
- Link: Der Anmeldelink auf dem Gerät bleibt gültig, auch wenn eine neue Mail kommt.
- Neue Con aus Vorlage: Übernimmt „nur Nicknamen“.

### Behoben

- Unbekannte Con-Adresse: Zeigt „Diese Con gibt es nicht“ statt einer leeren Pinnwand.

<br>

## 0.19.0 – 3. Dezember 2026

### Neu

- Namen: Vor- und Nachname, angezeigt als „Anna Al.“; auf Wunsch nur Nicknamen.
- Helfer: Eigener Haken ohne Kosten; bisherige 0-€-Anmeldungen gelten als Helfer.
- Ankunft: Liste zum Abhaken mit Zimmer.
- Allergien und Ernährung: Deutlich in Anmeldungen, Küche, Essensplan und Ausdruck.
- Vergangene Cons: Automatisch archiviert; Archiviertes sehen nur Admins.

### Behoben

- Einladungen: Zeigen den aktuellen Stand der Anmeldung.

<br>

## 0.18.0 – 3. Dezember 2026

### Neu

- Startseite: Drei Bereiche für laufende Cons, Entwürfe (nur Admins) und Archiv.
- Pinnwand: Kürzerer Admin- bzw. Orga-Balken mit Knopf zur Startseite.

### Behoben

- Archivierte Cons: Die Pinnwand meldet keinen Fehler mehr.

<br>

## 0.17.0 – 3. Dezember 2026

### Neu

- Verwaltung: Übersichtlicheres Menü mit fünf aufklappbaren Gruppen.

<br>

## 0.16.1 – 3. Dezember 2026

### Neu

- Aushang: Passt sich an, ob die Pinnwand nur für Angemeldete ist.

<br>

## 0.16.0 – 3. Dezember 2026

### Neu

- Pinnwand nur für Angemeldete: Automatisch zu, sobald die Con eine Anmeldung nutzt, oder fest offen oder zu.
- Person anlegen: Die Orga legt Helfer und Gäste ohne Anmeldung an.
- Mitspieler: Aus der Liste wählen; die angemeldete Person ist vorbelegt.
- Bug melden: Neu in der Verwaltung.
- Knopf: Heißt jetzt „Anmelden & Benachrichtigungen“.

### Behoben

- Konten: Personen mit Konto gelten nicht mehr als „ohne Handy eingetragen“.

<br>

## 0.15.0 – 3. Dezember 2026

### Neu

- Teilnehmer-Konten: Nach Bezahlung kommt ein Link zum Passwort-Festlegen; das Konto gilt für alle Cons.
- Anzeigename: Vorname und Anfang des Nachnamens, Nickname in Klammern.
- Konto: Passwort vergessen, ändern, abmelden und löschen.
- Zwei-Faktor: Admins stellen „aus“, „freiwillig“ oder „Pflicht“ ein.
- Zugänge: Die Verwaltung verschickt sie erneut oder an alle und kann Konten zurücksetzen oder löschen.
- Storno: Beendet den Zugang zur Con, das Konto bleibt; Datenschutz-Vorlage ergänzt.

### Behoben

- Anmeldedaten löschen: Listen bleiben nicht mehr bei „Lädt“ hängen; Gelöschtes zählt nicht mehr mit.

<br>

## 0.14.0 – 3. Dezember 2026

### Neu

- Textbausteine und Platzhalter: Für Rundmails und Einladungen, mit Prüfung vor dem Versand.
- Einladungen: Vollständiger Brief mit eigenem Betreff.
- Updates: Die Startseite bietet an, die Update-Funktion einzurichten.

<br>

## 0.13.3 – 2. Dezember 2026

### Neu

- Benachrichtigungen: Einfacher einschalten, testen und ausschalten.

### Behoben

- Benachrichtigungen: „an“ wird nicht mehr fälschlich angezeigt.

<br>

## 0.13.2 – 2. Dezember 2026

### Neu

- Daten löschen: Geht jetzt auch vor der Con, mit deutlicher Warnung.
- Orga-Hinweise: Werden als A4-Seiten mit Seitenzahlen gedruckt.

<br>

## 0.13.1 – 2. Dezember 2026

### Neu

- Update-Hinweis: Führt direkt zu GitHub, wenn du einmal deine Projektadresse einträgst.
- Nach dem Update: Kopien vom Deploy-Knopf legen „Update holen“ über den Hinweis mit „Commit changes“ an.

<br>

## 0.13.0 – 2. Dezember 2026

### Neu

- Mehrere Admins: Der Haupt-Admin lädt weitere ein, setzt Zugänge zurück und entfernt sie.
- Nach dem Update: Der bisherige Admin heißt „admin“; solange er allein ist, geht es auch ohne Benutzernamen.
- Wiederherstellungscode: Jederzeit neu erzeugbar.
- Will ich spielen: Zeigt Interesse an mitgebrachten Spielen.

<br>

## 0.12.0 – 2. Dezember 2026

### Neu

- Verwaltung: Übersichtlicher gruppiert.
- Drucken: Listen sauber über mehrere Seiten.
- Essensplan: Trägt ein, was es je Mahlzeit gibt.
- E-Mail-Versand: Einrichtung auf der Startseite mit Testmail.
- Nach dem Update: Für längere Rundmails ein bestehendes Mail-Skript neu einfügen.
- Farbschema: Auf der Startseite automatisch oder fest.
- Zwei-Faktor: Gleich bei der Einrichtung, mit Wiederherstellungscode.

<br>

## 0.11.0 – 2. Dezember 2026

### Neu

- Meine Daten löschen: Teilnehmende löschen ihre Anmeldung selbst, sofern noch nicht bezahlt.
- Drucken: Namensschilder und Teilnehmerliste nach Anreisetag.
- Unter 18: Anmeldung nur mit volljähriger Aufsicht vor Ort (abschaltbar).

### Behoben

- Schmale Handys: Nichts ragt mehr über den Rand.

<br>

## 0.10.0 – 2. Dezember 2026

### Neu

- Anmeldung: Mit Begleitpersonen, Übernachtung, Verpflegung, Kosten, Warteliste und Stornieren.
- Verwaltung: Alle Einstellungen an einem Ort.
- Teilnehmende: Bezahlt, Zimmerplan, Check-in, Listen, Einladungen und Rundmail.
- Essen: Essensplan und Küchenübersicht.
- Pinnwand: Mit der Anmeldung verknüpft, Farbschema je Con, Benachrichtigungen.
- Drucken: Aushang und Orga-Hinweise.
- Admin-Zugang: Zwei-Faktor und „Passwort vergessen?“.
- Datenschutz: Vorlage und Löschen nach der Con.
- Updates: „Update holen“ über GitHub.
