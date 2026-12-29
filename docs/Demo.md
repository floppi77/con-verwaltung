# Demo-Instanz

Wer anderen die Con-Verwaltung zum Ausprobieren zeigen will (auch die Admin-Seite), richtet dafür eine **eigene Instanz** ein (wie jede andere über den Deploy-Knopf, siehe [README](../README.md)) und schaltet dort den **Demo-Modus** ein. Auf allen anderen Instanzen ist der Demo-Modus aus und ändert nichts.

## Was der Demo-Modus macht

- „Als Demo-Admin ausprobieren“: Oben auf jeder Seite steht mit diesem Knopf der Hinweis, dass in der Demo alles öffentlich ist. Ein Klick meldet als Admin an, ganz ohne Passwort. Die Sitzung gilt 12 Stunden.
- Nichts lässt sich kaputt-konfigurieren: Der Demo-Admin darf fast alles ausprobieren: Cons anlegen, Anmeldung und Pinnwand einrichten, Anmeldungen zusagen, Zimmer verteilen, Rundmails schreiben. Gesperrt sind:
  - Cons löschen, archivieren, als Entwurf schalten oder veröffentlichen.
  - Name, Währung, Sprache, Zeitformat und Impressum der Instanz ändern (ansehen geht unter **Startseite › Einstellungen › Auftritt**); E-Mail-Versand speichern.
  - Admins anlegen oder löschen; Passwort, Benutzername und Zwei-Faktor ändern.
  - Teilnehmer-Konten verwalten, Datenauskünfte, das Archiv löschen, das Protokoll einstellen, Feedback senden.
  - Datensicherung, Störungen, Updates, Leistung, Zahlungsunterlagen und die DATEV-Datei.
  - In einer Con: Orga-Links anlegen oder löschen, Module ein- und ausschalten, Raumplan-Bilder und -Skizzen, Rechnungs-Aussteller, Datenschutz-Löschungen.

  Versucht man es trotzdem, kommt der Hinweis „Das geht in der Demo nicht“. Der echte Admin (mit Passwort) darf weiterhin alles. Auch „Passwort vergessen“ mit dem Einrichtungscode funktioniert weiter. Cons werden in der Demo nie automatisch archiviert.
- Farbschema der Startseite ausprobieren. Unter **Startseite › Einstellungen › Name & Farbschema** darf der Demo-Admin die Farben ändern. Beim nächsten Zurücksetzen gilt wieder das Schema, das der echte Admin gewählt hat.
- Keine Mail geht raus: Alles, was verschickt würde (Bestätigungen, Zusagen, Rundmails, Testmails), landet im **Postausgang** oben in der Hinweisleiste. Demo-Admin und Admin sehen ihn. Wer sich zur Con anmeldet, eine PIN oder ein Passwort vergessen hat oder einen Link neu anfordert, liest an der Stelle selbst, dass keine Mail kommt.
- Demo-Daten, jede Nacht frisch: Eine laufende Demo-Con („Demo-Con“, gestern bis übermorgen) mit Anmeldungen, Zimmern, Tarifen, Spieltischen, Dauerspiel, mitgebrachten Spielen, Wunschspielen, Flohmarkt, Essenszeiten und Mitteilungen; dazu ein Entwurf für den Sommer (dort zählt eine Gesamtzahl an Plätzen, weil die Zimmer noch nicht feststehen) und drei frühere Cons im Archiv. Jede Nacht ab 4 Uhr wird alles neu angelegt, mit Terminen passend zum Tag. Dabei werden **alle** Cons, Anmeldungen, Pinnwand-Personen, Konten und der Postausgang ersetzt. Admins, Name, Farbschema und andere Einstellungen der Instanz bleiben.
- Regelerklärer ausprobieren. Der Demo-Admin erklärt heute um 20 Uhr bei „Azul“ die Regeln, ohne mitzuspielen. Dieser Termin und eine weitere Regelerklärung morgen stehen in „Mein Plan“. An seinem eigenen Tisch „Heat“ heute Abend wird noch jemand gesucht. Für „Werwölfe von Düsterwald“ gibt es morgen Abend eine Runde mit Spielleitung.
- Anmeldung bearbeiten. Unter **Teilnehmende › Anmeldungen** möchte eine Person einen Tag früher abreisen (Bemerkung „Ich muss leider schon einen Tag früher nach Hause“). Öffne sie, wähle über „Bearbeiten“ die letzte Nacht ab und lass dir den Hinweis schreiben. Die Mail landet nur im Postausgang.
- Zahlungswege ansehen. Unter **Zahlung** sind Überweisung, PayPal, Wero und SEPA-Lastschrift eingeschaltet, dazu Kartenzahlung mit einem Link, der ins Leere führt; für Überweisung gibt es 2 % Rabatt, deshalb fragt die Anmeldung nach der Zahlungsart. „Vorschau: so sehen es Teilnehmende“ zeigt sie unter „Nach der Anmeldung“. Alle Konten und Adressen sind erfunden.
- Frühere Teilnehmende einladen. Unter **Teilnehmende › Einladungen** wählst du „Letzte Con“, „Alle früheren Cons“ oder „Bestimmte Con“. Drei frühere Demo-Cons liegen im Archiv, dazu eine kleine Einladungsliste aus einer gelöschten Con. Einige waren mehrmals dabei und bekommen trotzdem nur eine Einladung; wer schon angemeldet ist oder sich abgemeldet hat, wird übersprungen. Die Mails landen nur im Postausgang.
- Abgelehnte Mail-Adresse berichtigen. Unter **Teilnehmende › Anmeldungen** steht bei einer Anmeldung „Mail prüfen“: Die Zugangs-Mail an die Begleitperson ließ sich nicht verschicken. Berichtige die Adresse über „Bearbeiten“, dann liegt der Zugang gleich im Postausgang.
- Papierkorb ausprobieren. Unter **Teilnehmende › Anmeldungen** über „Mehr Filter“ den „Papierkorb“ öffnen: Eine versehentlich gelöschte Anmeldung lässt sich dort zurückholen.
- Kontoauszug abgleichen. Unter **Teilnehmende › Anmeldungen** „Kontoauszug abgleichen“ wählen. Mit „Beispiel-Auszug“ lädst du eine passende Datei herunter und liest sie gleich wieder ein. Nichts davon ist echt.
- Warteliste sortieren. Unter **Teilnehmende › Anmeldungen** den Filter „Warteliste“ wählen und die Zeilen am Griff verschieben. Die Warteliste ist mit 6 von höchstens 6 Personen voll: Setzt du noch jemanden darauf, erscheint die Warnung.
- Rechnungen ausprobieren. Unter **Anmeldung › Rechnungen** findest du sieben Musterbelege, darunter eine Anzahlung und die zugehörige Schlussrechnung mit 7 % und 19 %, eine UK-Rechnung mit VAT, eine US-Rechnung mit Sales Tax sowie ein Storno. Alle Beträge bleiben in der Währung der Instanz. Wählst du in den Einstellungen „Mit Umsatzsteuer“, ist dort die Aufteilung nach Leistungen (Zimmer, Speisen, Getränke) schon ausgefüllt. Bei „Nur die Marge (Reiseleistungen)“ stehen erfundene Einkaufskosten. Bei einer anderen Währung als GBP zeigt das UK-Beispiel den VAT-Betrag zusätzlich in GBP mit einem erfundenen Umrechnungskurs.
- Kostenlose Helfer und echte Kosten unterscheiden. Als Demo-Admin in der Demo-Con **Verwaltung › Admin › Ausgaben** öffnen. Drei Helfer zahlen nichts, eine Person davon als Begleitung in einer sonst zahlenden Anmeldung (unter **Anmeldungen** am Kennzeichen „1 Helfer“ zu erkennen; dort lässt sich „Helfer, ohne Kosten“ je Person umschalten). Ihr regulärer Beitrag dient nur zum Vergleich. In der Euro-Demo bezahlt die Con für die beiden anderen 120 € für die Helferzimmer und 48 € für ihre Verpflegung. Unter „Fahrtkosten“ kommen 36 € und 24 € dazu. Die 228 € sind bereits in den bezahlten Ausgaben enthalten. Die doppelte Fahrt wurde storniert und zählt nicht. Eigene Beleg-Uploads sind in der Demo gesperrt.
- Belege ansehen. Unter **Admin › Ausgaben** hat jede Ausgabe einen erfundenen Beleg („Mehr › Beleg herunterladen“), auch bei den früheren Cons in den Daten für die Steuer. Empfänger, Nummer, Datum und Betrag stimmen mit dem Eintrag überein. Die meisten Belege sind PDF-Dateien, „Markt Beispiel“ ist das Foto eines Kassenbons. Er trägt ein festes Datum aus dem März 2025 und zählt deshalb in Gewinn und Verlust zum Jahr 2025. Auf dem Bon der „Bäckerei Krümelglück“ fehlt die Nummer, dort steht ein eigenes Kürzel. Die Demo-Con zieht keine Vorsteuer ab, deshalb bleibt „davon Umsatzsteuer“ leer.
- Saldo ausprobieren. Markiere die offene Endreinigung von 65 € als bezahlt. „Übrig“ sinkt um 65 €. Unter **Startseite › Einstellungen › Daten für die Steuer** findest du die Übersicht, die Ausgabentabelle und den Musterbeleg im ZIP. Bitte nur erfundene Daten verwenden.
- Gewinn und Verlust ansehen. In der Demo-Con unter **Admin › Ausgaben** die Gewinn- und Verlustrechnung aufklappen. Alle Cons zusammen stehen unter **Startseite › Einstellungen › Gewinn & Verlust**: Zwei frühere Demo-Cons und ein Spieletag bringen eigene Einnahmen und Ausgaben mit, eine davon mit Verlust. Blättere zwischen den Jahren oder wähle ein Geschäftsjahr mit eigenem Startdatum. Oben schaltest du auf den **Einnahmenüberschuss (EÜR)** um. In der Euro-Demo hat der „Demo-Spieletag“ 19 % Umsatzsteuer, Vorsteuer und eine Zahlung ans Finanzamt. Die Buchungsliste lässt sich herunterladen und ist als Demodaten gekennzeichnet; die DATEV-Datei gibt es in der Demo nicht.
- Vorschau testen. Wähle bei „Neue Rechnung“ die Anmeldung mit der Rechnungsadresse „Alex Vorschau“. Für sie ist eine Teilzahlung erfasst. Wähle die Rechnungsart und öffne „Rechnungsvorschau (PDF)“. Du kannst die Eingaben ändern und die Vorschau wiederholen. Erst „Rechnung erstellen“ vergibt eine Nummer.
- Zurücksetzen. Nach dem Update der Demo-Daten lädt eine bereits eingerichtete Demo die Beispiele beim nächsten Zeitplanlauf. Dabei und beim täglichen Reset werden auch alte Musterbelege, archivierte PDFs, Löschsperren und Zahlungsverläufe entfernt. Die Währung der Instanz bleibt erhalten.
- Demo-Logo und -Symbol: Startseite, Favicon, App-Symbol und die Symbole der Cons tragen ein „DEMO“-Band bzw. ein gelbes Reagenzglas. So sieht man sofort, dass man in der Demo ist. (Wer das Symbol schon im Browser zwischengespeichert hat, sieht es spätestens nach einem Tag.) Eigene Con-Logos bleiben, wie sie sind.
- Verbrauch: Unter **Einstellungen › Verbrauch** stehen Beispielwerte. Hinterlegt der echte Admin dort einen Lese-Schlüssel des Cloudflare-Kontos, in dem die Demo läuft, sehen alle den echten Verbrauch der Demo. Besucher können den Schlüssel weder sehen noch ändern, und er bleibt beim Zurücksetzen erhalten.
- Orga-Link: Die Demo-Con hat immer denselben Orga-Link: `…/c/demo?admin=demo-orga-zum-ausprobieren`. Er bleibt nach jedem Zurücksetzen gleich und lässt sich weitergeben. Der echte Admin kopiert ihn oben mit „Orga-Link kopieren“.

## Einschalten

1. Instanz auf den aktuellen Stand bringen (Version 0.45.0 oder neuer; siehe [Update.md](Update.md)).
2. Im [Cloudflare-Dashboard](https://dash.cloudflare.com/) › **Workers & Pages** › die Demo-Instanz › **Settings › Variables and Secrets** › **Add**:
   - Type: **Secret**
   - Name: `DEMO_MODE`
   - Value: `1`

   Speichern (**Deploy**). Als Secret bleibt der Schalter auch nach jedem „Update holen“ erhalten.
3. Die Instanz öffnen und als Admin anmelden. Oben steht jetzt die Demo-Leiste mit **„Demo-Daten anlegen“**. Ein Klick ersetzt alle bisherigen Cons der Instanz durch die Demo-Daten. Das geht nicht rückgängig. Vorher gebrauchte Orga-Links funktionieren danach nicht mehr.
4. Ab jetzt setzt sich die Demo jede Nacht selbst zurück. Mit „Demo jetzt zurücksetzen“ geht es sofort.

## Ausschalten

Das Secret `DEMO_MODE` löschen (oder auf `0` setzen). Die Demo-Daten bleiben dann einfach stehen und werden nicht mehr zurückgesetzt; Cons lassen sich wie gewohnt löschen.

## Gut zu wissen

- Alles in der Demo ist öffentlich: Jeder kann sehen, was andere eingetragen haben, bis zur nächsten Nacht.
- Der Demo-Admin taucht nicht in der Admin-Liste auf und kann sich nie mit Passwort anmelden.
- Für Entwickler: Die Liste der erlaubten und gesperrten Adressen steht in `src/demo/demo.ts`. Ein Test prüft, dass jede Adresse der Instanz eingeordnet ist. Eine neue Admin-Funktion muss dort bewusst landen.
