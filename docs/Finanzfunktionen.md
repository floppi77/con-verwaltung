# Finanzfunktionen: Umfang, Grenzen und bekannte Fehler

[English version](Finance-Features.md) · Stand: Version 0.98.12, 30. Dezember 2026

Die Con-Verwaltung ist eine Veranstaltungssoftware mit unterstützenden Finanzfunktionen. Sie rechnet mit den Angaben, die du einträgst.

- [Was die App macht](#was-die-app-macht)
- [Was die App nicht macht](#was-die-app-nicht-macht)
- [Verantwortung](#verantwortung)
- [Schritt für Schritt](#schritt-für-schritt)
- [Bekannte Fehler früherer Versionen](#bekannte-fehler-früherer-versionen)

## Was die App macht

- Sie schreibt PDF-Rechnungen aus Anmeldung, Preisen und den hinterlegten Steuersätzen, vergibt fortlaufende Nummern und legt Stornorechnungen an.
- Sie erfasst Zahlungen, Raten und Rückzahlungen.
- Sie erfasst Ausgaben mit Beleg und Prüfsumme.
- Sie stellt daraus „Gewinn & Verlust“ und eine vorbereitende Einnahmenüberschussrechnung zusammen.
- Sie exportiert je Con Übersicht, Tabellen, Rechnungen und Belege als ZIP-Datei, mit dem Stand beim Herunterladen.

## Was die App nicht macht

- Sie ist keine Kasse und hat keine technische Sicherheitseinrichtung (TSE). Für Bargeld brauchst du eigene Aufzeichnungen außerhalb der App oder eine zugelassene Kasse. In Deutschland sind Bareinnahmen und Barausgaben täglich festzuhalten ([§ 146 AO](https://www.gesetze-im-internet.de/ao_1977/__146.html)). Für elektronische Kassen gilt zusätzlich [§ 146a AO](https://www.gesetze-im-internet.de/ao_1977/__146a.html), in Österreich [§ 131b BAO](https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10003940&Paragraf=131b).
- Sie erstellt und liest keine E-Rechnungen (XRechnung, ZUGFeRD). Sie weist darauf hin, wenn eine nötig sein könnte, erkennt Unternehmen aber nur an Angaben wie Firma oder Rechtsform. Unternehmen in Deutschland müssen E-Rechnungen seit 2025 empfangen können, ein E-Mail-Postfach genügt dafür ([Fragen und Antworten des BMF](https://www.bundesfinanzministerium.de/Content/DE/FAQ/e-rechnung.html)).
- Sie führt keine doppelte Buchführung, erstellt keine Bilanz und keine Umsatzsteuer-Voranmeldung und übermittelt nichts an Behörden.
- Sie prüft nicht, ob dein Steuersatz, deine Befreiung oder die Einstufung als Kleinunternehmer stimmt. Sie hält nur offene Widersprüche an, etwa eine Rechnung mit Steuer, obwohl du laut „Land & Recht“ keine ausweist.
- Sie prüft auch nicht, ob du deinen Gewinn als Einnahmenüberschuss ermitteln darfst, ob eine Ausgabe steuerlich abziehbar ist oder ob deine Con eine Pauschalreise ist. Eine Kategorie oder ein Beleg in der App entscheidet das nicht.
- „Gewinn & Verlust“ kennt nur Teilnahmebeiträge und die erfassten Ausgaben. Zuschüsse, Getränkekasse und Erstattungen vom Finanzamt fehlen. Du wählst, ob der Tag der Zahlung, der Beginn der Con oder eine einzelne Con zählt. Die Einnahmenüberschussrechnung fasst alle Cons eines Kalender- oder Geschäftsjahrs nach dem Tag der Zahlung zusammen. Regelmäßige Zahlungen kurz vor oder nach dem Jahreswechsel, für die in Deutschland [§ 11 EStG](https://www.gesetze-im-internet.de/estg/__11.html) eine Ausnahme vorsieht, ordnest du in deiner Steuererklärung selbst zu. Den Zahlungstag in der App lässt du dabei, wie er war.
- Sie sorgt nicht dafür, dass du Unterlagen lange genug aufbewahrst. Rechnungen musst du als Unternehmen in Deutschland acht Jahre aufheben ([§ 14b UStG](https://www.gesetze-im-internet.de/ustg_1980/__14b.html)). Die Frist beginnt am Ende des Jahres, in dem die Rechnung ausgestellt wurde. Für 2026 heißt das: bis Ende 2034. Für andere Unterlagen gelten teils andere Fristen ([§ 147 AO](https://www.gesetze-im-internet.de/ao_1977/__147.html)). Sicher sie auch außerhalb der App.
- Sie kennt keine Rechnungen, bei denen der Empfänger die Steuer schuldet, und keine Umsatzsteuer anderer Länder im selben Betrieb. Jede Installation rechnet in einer Währung.
- Bei der Margenbesteuerung rechnet die Einnahmenüberschussrechnung mit deinen geplanten Einkaufskosten. Die Datei zur Marge vergleicht sie mit den eingetragenen Ausgaben. Klär die Differenz mit deiner Steuerberatung.
- Bei der Margenbesteuerung fehlen Unterkünfte teils innerhalb, teils außerhalb der EU und einbehaltene Stornogebühren. Die britische Regelung (TOMS) fehlt ganz.
- Sie sperrt abgeschlossene Jahre nicht. Lade nach jeder Meldung den Export herunter und heb ihn auf.
- Sie kann Namen und Anschriften auf Rechnungen nur in lateinischen Buchstaben drucken.
- Niemand hat die App nach handels- oder steuerrechtlichen Vorgaben (in Deutschland etwa den GoBD) geprüft oder bescheinigt. Ihr Einsatz allein erfüllt diese Vorgaben nicht.

Bei Raten mit mehreren Steuersätzen kann in einem Jahr ein Cent zwischen den Sätzen wandern. Bei sehr kleinen Raten kann ein Satz dabei einen Cent abgeben, dann steht in der DATEV-Datei eine Gegenbuchung über 0,01 €. Über alle Raten stimmt die Summe.

## Verantwortung

Die App erbringt keine Steuer-, Rechts- oder Wirtschaftsberatung. Wie ein Geschäft steuerlich einzuordnen ist, welcher Satz gilt und ob eine Befreiung greift, entscheidest du als Veranstalter. Prüf deine Einstellungen, Rechnungen und Auswertungen auf Vollständigkeit und Richtigkeit, bevor du sie verwendest, verschickst oder an eine Behörde gibst. Frag im Zweifel eine Steuerberatung.

Vor der ersten Rechnung bestätigt ein Admin in der App einmal für alle Cons, dass er das selbst prüft. Ändert sich der Hinweis, fragt die App erneut. Dieser Hinweis klärt auf. Er ist kein Vertrag und nimmt niemandem gesetzliche Rechte.

Für die nichtkommerzielle Nutzung gilt die [Lizenz](../LICENSE.md) mit ihren Regeln zur Haftung. Gesetzliche Rechte bei Mängeln und zwingende Haftungsregeln bleiben unberührt.

Die Vorgaben der einzelnen Länder stehen mit Quellen unter [Land & Recht](Rechtsraeume.md).

## Schritt für Schritt

### Einrichten

1. Trag unter **Einstellungen › Land & Recht** Land, Rechtsform und Steuerstatus ein. Die App macht dazu Vorschläge.
2. Leg unter **Verpflegung & Preise** die Preise fest und unter **Zahlung** die Zahlungswege.
3. Schalte unter **Con › Module** die **Rechnungen** ein. Ab Werk sind sie aus.
4. Lies den Hinweis, der dabei erscheint, und bestätige ihn als Admin. Gespeichert werden Name, Zeitpunkt und Version. Er gilt für alle Cons und auch für „Gewinn & Verlust“ und „Daten für die Steuer“. Ohne Bestätigung entsteht keine Rechnung, Auswertungen und Export bleiben offen. Mit **Hinweis ansehen** kannst du ihn dort später wieder öffnen.
5. Trag den **Rechnungsaussteller** ein. In Deutschland gehört eine Steuernummer oder USt-IdNr. dazu.
6. Wähl unter **Einstellungen für diese Con** die Steuer. Übernachtung, Speisen, Getränke und Programm können eigene Sätze haben (**Preise nach Leistungen aufteilen**). Ein Satz darf höchstens 30 % betragen. In Deutschland und Österreich verlangt die App einen Grund, wenn eine Rechnung keine Umsatzsteuer enthält oder eine Position mit 0 % darauf steht.
7. Sieh dir mit **Beispielrechnung ansehen** das Ergebnis als PDF an und geh es Punkt für Punkt durch.

### Zahlungen und Rechnungen

1. Trag Zahlungen bei der Anmeldung ein, mit Betrag und Tag des Eingangs. Unter **Zahlung mit Betrag erfassen** steht immer die Summe: Kamen erst 80 € und dann 30 €, trägst du 110 € ein, dazu den Tag der 30 €.
2. Trägst du weniger ein als bisher, kürzt die App die zuletzt eingetragenen Zahlungen. Nutze das nur für Berichtigungen. Geld, das du zurücküberweist, trägst du als Rückzahlung ein. Hat sich die Zahlung, der Betrag oder der Status inzwischen geändert, speichert die App nichts und zeigt den neuen Stand.
3. Erstell Rechnungen einzeln oder mit **Mehrere erstellen**. Vor dem Erstellen siehst du Empfänger, Betrag und Steuer, dazu auf Wunsch die Vorschau als PDF. Ändert sich danach etwas, entsteht keine Rechnung, bis du sie noch einmal angesehen hast.
4. Lass automatische Rechnungen auf deine Freigabe warten. Das ist die empfohlene Einstellung.
5. Stimmt etwas nicht, storniere die Rechnung und stell sie neu aus. Ändern lässt sie sich nicht. Gibt es eine Schlussrechnung, storniere sie vor der Anzahlungsrechnung. Berichtigst du eine Zahlung, die schon auf einer Anzahlungsrechnung steht, storniere diese vor der Schlussrechnung. Ein Storno überweist kein Geld zurück.
6. War eine Rückzahlung doppelt oder falsch eingetragen, hebt ein Admin sie bei der Anmeldung mit **War falsch eingetragen** auf. Der Betrag zählt dann wieder als eingegangen, an dem Tag, an dem er kam. Der Zahlungsverlauf hält die Berichtigung fest. Ändert sich dadurch die Umsatzsteuer auf die Eingänge, zeigt die App vor dem Speichern die Änderung je Monat und fragt nach deiner Zustimmung.
7. Auch Zahlungen und Rechnungen einer Con im Entwurf zählen. Zum Ausprobieren nimm die Beispielrechnung.

### Preise nachträglich ändern

1. Neue Preise gelten für neue Anmeldungen. Wer schon angemeldet ist, behält seinen Preis, auch auf der Rechnung.
2. Ändert jemand später Aufenthalt, Zimmer, Essen, Tarif oder Zahlungsart, gelten für die ganze Anmeldung die heutigen Preise. Eine Korrektur am Namen oder ein Tausch gegen gleich viele gleichartige Tage ändert nichts. Sieh dir den neuen Gesamtpreis vor dem Speichern an.
3. Zahlungen aus früheren Monaten behalten in „Gewinn & Verlust“ ihre bisherige Steuer.

### Steuer nachträglich ändern

1. Gibt es schon Zahlungen, fragt die App, ob die neue Steuer nur für neue oder für alle Zahlungen ohne Rechnung gilt. Dabei steht, um wie viel sich die Umsatzsteuer je Jahr ändert.
2. Ein Storno allein ändert an der Auswertung nichts. Erst eine neue Rechnung zählt anders. Ändert sie die Steuer früherer Monate, nennt die App vorher Jahr und Betrag. Beim laufenden Monat und bei Rundungen von einem Cent fragt sie nicht.
3. Hast du das betroffene Jahr schon gemeldet, klär die Änderung mit deiner Steuerberatung.

### Auswerten und weitergeben

1. Trag Ausgaben mit Beleg ein, auch Einkäufe vor Ort.
2. Öffne **Einstellungen › Gewinn & Verlust** und wähl Jahr oder Con. Von dort druckst du auch die Einnahmenüberschussrechnung und lädst Buchungsliste und DATEV-Datei herunter.
3. Lade unter **Einstellungen › Daten für die Steuer** für jede Con die ZIP-Datei mit Übersicht, Tabellen, Rechnungen und Belegen herunter.
4. Heb alles zusammen auf: die ZIP-Dateien, die Auswertung des Jahres, die Buchungsliste, ausgelagerte Belege und die abgegebene Steuererklärung mit ihrem Nachweis. Die App weiß nicht, was du gemeldet hast.

Ausführlich und mit Bildern steht das in der [Anleitung für Admins](Anleitung-Admins.pdf), zu Ausgaben unter [Ausgaben](Ausgaben.md).

## Was du vor der Verwendung prüfst

1. Sieh dir die Beispielrechnung an: Aussteller, Steuernummer, Sätze, Hinweistexte.
2. Prüf jede Rechnung in der Vorschau, auch Zahlungstag und Steuerzeitpunkt. Danach lässt sie sich nur noch stornieren.
3. Vergleich die Zahlungen vor jeder Meldung mit deinem Konto.
4. Geh „Gewinn & Verlust“ mit deinen Belegen durch, bevor du Zahlen weitergibst.
5. Lies nach einem Update die Liste unten.

## Bekannte Fehler früherer Versionen

Ein Update behebt den Fehler für die Zukunft. Gespeicherte Angaben, ausgestellte Rechnungen und alte Downloads ändert es nicht. Eine neu geöffnete Auswertung kann danach andere Werte zeigen. Vergleich sie mit deiner gesicherten Fassung.

| Betroffen | Fehler | Was du prüfen solltest |
| - | - | - |
| nur 0.98.13 | Nach einer Betragsänderung konnte „Bezahlt“ bei einer anderen, ursprünglich gleich teuren Anmeldung einen inzwischen geänderten Betrag buchen. | Bei gleich teuren Anmeldungen die vermerkten Eingänge mit dem Konto vergleichen |
| nur 0.98.13 | Nach dem Aufheben einer Rückzahlung konnte eine spätere Kürzung die falsche Rate und damit das falsche Jahr treffen. | Bei solchen Berichtigungen die Beträge je Zahlungstag mit dem Konto abgleichen und die betroffenen Monate und Jahre in GuV, EÜR und Exporten prüfen |
| bis 0.98.13 | Eine nach der Vorschau geänderte Zahlungsfrist oder ein geänderter manuell eingetragener Steuerzeitpunkt konnte unbemerkt auf die Rechnung gelangen. | Fälligkeit und Steuerzeitpunkt ausgestellter Rechnungen mit den vorgesehenen Angaben vergleichen |
| bis 0.98.12 | Wurde eine Buchung teurer oder storniert, während die Anmeldeliste noch offen war, vermerkte „Bezahlt“ den neuen Betrag als eingegangen, ohne ihn zu zeigen. | Zahlungen mit dem Konto vergleichen, vor allem bei Anmeldungen, die nach der Zusage geändert wurden |
| bis 0.98.12 | „Rechnung erstellen“ konnte eine Rechnung über einen anderen Betrag ausstellen als in der Vorschau, wenn sich die Buchung dazwischen geändert hatte. | Einzeln erstellte Rechnungen mit der Anmeldung vergleichen |
| bis 0.98.12 | Eine Seite, die schon vor dem Update auf 0.98.12 offen war, umging den Schutz vor veralteten Zahlungen und Preisen. | Zahlungen und Anmeldungen vom Tag des Updates |
| bis 0.98.12 | Buchungsliste und DATEV-Datei ließen sich ohne Hinweis herunterladen, auch wenn Steuerstatus und Rechnungseinstellungen nicht zusammenpassten. | Ob unter „Gewinn & Verlust“ ein Hinweis zum Steuerstatus steht. Dann schon weitergegebene Dateien prüfen |
| bis 0.98.12 | Diese Liste riet bei doppelten Rückzahlungen, „Insgesamt erhalten“ zu erhöhen. Wer dabei den doppelten Betrag zusätzlich zur ersten Rückzahlung eintrug, hatte danach zu hohe Einnahmen. | Berichtigte doppelte Rückzahlungen mit dem Konto vergleichen |
| bis 0.98.11 | Ein Doppelklick auf „Rückzahlung vermerken“ konnte eine Teilrückzahlung zweimal buchen. Möglich war das nur, wenn der Betrag höchstens halb so hoch war wie die Überzahlung. | Zwei gleiche Rückzahlungen am selben Tag mit dem Konto vergleichen. War es nur eine, heb die andere bei der Anmeldung mit „War falsch eingetragen“ auf (ab 0.98.13) |
| bis 0.98.11 | Zwei gleichzeitig offene Fenster: Das ältere konnte eine neuere Zahlung ohne Warnung überschreiben. | Zahlungen mit dem Konto vergleichen, wenn mehrere Admins gleichzeitig Zahlungen eingetragen haben |
| bis 0.98.11 | Wurde eine Zahlung nach der Anzahlungsrechnung berichtigt, entstand die Schlussrechnung ohne Hinweis. Die Anzahlungsrechnung nannte dann einen anderen Tag oder Betrag. | Zahlungstag und Betrag auf Anzahlungsrechnungen mit der Zahlungsliste vergleichen |
| bis 0.98.11 | Änderte sich der Preis bei offenem Formular, wurde der neue Betrag gespeichert, ohne dass die Person ihn vorher gesehen hatte. | Anmeldungen aus der Zeit kurz nach einer Preisänderung |
| bis 0.98.11 | Derselbe Beleg ließ sich doppelt erfassen, wenn der Text bestimmte unsichtbare Zeichen enthielt. | Ausgaben mit gleicher Belegnummer |
| bis 0.98.10 | Wurde zu viel gezahltes Geld zurückgegeben oder eine Anmeldung nach einer Teilrückzahlung wieder zugesagt, stand der zurückgezahlte Teil als „gelöscht“ in der Zahlungsliste und unter „Zahlungsunterlagen“. Wer ihn dort löschte, änderte Einnahmen und Steuer der betroffenen Jahre. | Ob du unter „Zahlungsunterlagen“ etwas gelöscht hast, während die Con noch bestand. Dann Einnahmen und Umsatzsteuer dieser Jahre mit dem Konto vergleichen. Gelöschtes stellt das Update nicht wieder her |
| bis 0.98.10 | Die Vorsilbe der Rechnungsnummer nahm unbekannte Platzhalter wie {NNNN} an und druckte sie unverändert in die Nummer. | Die Vorsilbe beim Rechnungsaussteller |
| bis 0.98.9 | Rechnungen konnten einen falschen Zahlungstag und Steuerzeitpunkt nennen, wenn eine Zahlung berichtigt oder zu viel gezahltes Geld zurückgegeben wurde. Bei mehreren Raten stand nur der Tag der letzten auf der Rechnung. Zahlungsliste und Auswertung waren richtig. | Zahlungstag auf Rechnungen zu Anmeldungen mit Raten oder berichtigten Zahlungen, vor allem auf Anzahlungsrechnungen |
| bis 0.98.9 | Wurde eine Anmeldung nach einer Teilrückzahlung wieder zugesagt, konnte die App die Steuer des zurückgezahlten Teils mit den heutigen Einstellungen rechnen. Das verschob Umsatzsteuer zwischen zwei Jahren. Betroffen sind Cons, deren Steuersatz sich nach der Rechnung geändert hat. | Umsatzsteuer der betroffenen Jahre bei wieder zugesagten Anmeldungen. Schon wieder zugesagte Anmeldungen berichtigt das Update nicht. |
| bis 0.98.9 | Wer beim Berichtigen den heutigen Tag wählte, änderte den gespeicherten Zahlungstag nicht. War am eigenen Rechner schon oder noch ein anderer Tag als am Ort der Con, konnte ein falscher Tag gespeichert werden. | Zahlungen, deren Tag du auf den Tag der Eingabe berichtigt hast, und Eingaben rund um Mitternacht |
| bis 0.98.9 | „Gewinn & Verlust“ meldete Zahlungen ohne Rechnung, obwohl eine Anzahlungsrechnung sie abdeckte. Die Beträge waren richtig. | Nichts |
| bis 0.98.8 | Eine Rückzahlung oder eine zurückgenommene Rate konnte den Zahlungstag der übrigen Zahlung verschieben, auch in ein anderes Jahr. | Anmeldungen mit mehreren Raten und Rückzahlung, vor allem rund um den Jahreswechsel |
| bis 0.98.8 | Nach einer Anzahlungsrechnung konnten spätere Zahlungen oder die Schlussrechnung die Steuer der Anzahlung nachträglich ändern, auch im Vorjahr. Betroffen sind nur Cons mit mehreren Steuersätzen. | Umsatzsteuer von Zeiträumen mit Anzahlungsrechnungen mit deinen Meldungen vergleichen. Die App zeigt nach dem Update die berichtigten Werte. |
| bis 0.98.8 | Der Kontoabgleich konnte Abgänge als Zahlung vorschlagen, wenn die Datei Soll und Haben in einer eigenen Spalte nannte. Seit 0.98.9 gibt es ihn nicht mehr. | Abgeglichene Zahlungen mit dem Konto vergleichen |
| bis 0.98.8 | Bestand eine Pflichtangabe nur aus unsichtbaren Zeichen, entstand trotzdem eine Rechnung. Beim Grund für die Steuerfreiheit und bei Positionen galt das auch für Emojis. | Rechnungen mit leerem Namen, Grund oder leerer Position |
| bis 0.98.8 | Die DATEV-Datei ließ sich herunterladen, wenn das Bankkonto zugleich als Erlös- oder Kostenkonto eingetragen war. | Kontonummern unter „Gewinn & Verlust“ prüfen und die Datei bei Bedarf neu erzeugen |
| bis 0.98.8 | Bei seltenen Steuersätzen mit Nachkommastellen lag die Steuer bei einem genauen halben Cent um einen Cent daneben. 7 % und 19 % waren nicht betroffen. | Rechnungen mit ungewöhnlichen Sätzen |
| bis 0.98.8 | Ein geleertes Feld für den Zahlungstag galt als „heute“. | Zahlungstage kurz nach dem Jahreswechsel |
| bis 0.98.6 | Änderte ein Admin die Preisliste, eine Zimmerart oder einen Tarif, verteilte die App schon gebuchte Zahlungen neu auf die Steuersätze, auch in Vorjahren. Der Betrag der Anmeldung blieb gleich. Betroffen sind nur Cons mit mehreren Steuersätzen. | Umsatzsteuer früherer Zeiträume mit deinen Meldungen vergleichen, wenn du Preise nach den ersten Zahlungen geändert hast. Welche Preise damals galten, weiß die App bei diesen Anmeldungen nicht mehr |
| bis 0.98.6 | Eine Anzahlungsrechnung mit eigenen Positionen konnte eine andere Steuer ausweisen als „Gewinn & Verlust“ für dieselbe Zahlung. | Steuer auf Anzahlungsrechnungen mit eigenen Positionen mit der Auswertung vergleichen |
| bis 0.98.6 | Der Kontoabgleich wertete nur eine Statusspalte aus. Hatte die Datei mehrere, konnten zurückgebuchte oder vorgemerkte Umsätze als passend angehakt sein. Eine fremde Währung direkt am Betrag fiel nicht auf. | Abgeglichene Zahlungen mit dem Konto vergleichen |
| bis 0.98.6 | Die App erstellte Rechnungen ohne Umsatzsteuer oder mit 0 %, auch wenn der Grund fehlte, und nahm Steuersätze bis 100 % an. | Rechnungen ohne Steuer aus Deutschland und Österreich, ungewöhnliche Sätze |
| bis 0.98.6 | Stand unter „Land & Recht“ eine Steuerbefreiung, in der Con aber eine Steuer, warnte die App nur. „Gewinn & Verlust“ zeigte den Widerspruch nicht. | Steuerstatus unter „Land & Recht“ mit den Rechnungseinstellungen jeder Con vergleichen |
| bis 0.98.6 | Änderte ein Gast nach einer Preiserhöhung nur seinen Namen oder die Ernährung, bekam er den neuen Preis. | Beträge von Anmeldungen, die nach einer Preisänderung bearbeitet wurden |
| bis 0.98.7 | Fehlte beim Rechnungsaussteller die Kontonummer, stand trotzdem „auf folgendes Konto“ auf der Rechnung, darunter nur der Name der Bank. | Offene Rechnungen, falls dort nur die Bank eingetragen war |
| bis 0.98.7 | Die Liste der Zahlungsereignisse im Export nannte Zahlungstage in Weltzeit (UTC). Kurz nach Mitternacht gebuchte Zahlungen standen dort am Vortag, an Neujahr im Vorjahr. Zahlungsliste und Auswertung waren richtig. | Zahlungsereignisse vom Jahreswechsel mit der Zahlungsliste vergleichen |
| 0.98.6 | Den Hinweis vor der ersten Rechnung prüfte nur die Oberfläche. Automatische Rechnungen konnten ohne Bestätigung entstehen. | Rechnungen, die vor der Bestätigung entstanden sind |
| bis 0.98.5 | Änderte ein Admin die Steuer einer Con, rechnete „Gewinn & Verlust“ auch frühere Zahlungen ohne Rechnung neu, selbst in Vorjahren. | Umsatzsteuer der Vorjahre mit deinen Meldungen vergleichen |
| bis 0.98.5 | Dasselbe geschah nach dem Storno einer Rechnung. Eine neue Rechnung konnte die Steuer eines Vorjahrs ohne Hinweis ändern. | Zahlungen aus Vorjahren, deren Rechnung storniert oder erst später ausgestellt wurde |
| bis 0.98.5 | Wurde eine Anmeldung storniert und wieder zugesagt, zählten alle Raten am Tag der ersten. Einnahmen konnten ins falsche Jahr geraten. | Wieder zugesagte Anmeldungen mit Raten |
| bis 0.98.5 | Die Zahlungslisten im Export nannten bei Raten nur den ersten Tag. | Export neu herunterladen |
| bis 0.98.5 | Der Kontoabgleich konnte einzelne Abgänge und zurückgebuchte Umsätze als Zahlungseingang vorschlagen. | Abgeglichene Zahlungen mit dem Konto vergleichen |
| bis 0.98.5 | Betragsfelder nahmen Tippfehler an. Aus „0.125“ wurden 125 €, aus „12 34,56“ 1.234,56 €. | Ungewöhnlich hohe Zahlungen und Ausgaben |
| bis 0.98.5 | Derselbe Beleg ließ sich doppelt erfassen, wenn der Name mit Umlaut anders großgeschrieben war. | Ausgaben mit gleicher Belegnummer |
| bis 0.98.5 | Eine Rückzahlung ließ sich vor dem Zahlungseingang oder höher als dieser buchen. | Rückzahlungen rund um den Jahreswechsel |
| bis 0.98.5 | Namen in nicht lateinischer Schrift erschienen auf der Rechnung als Fragezeichen. | Betroffene Rechnungen stornieren und neu ausstellen |
| bis 0.98.4 | USA: Anzahlungs- und Schlussrechnung wichen zusammen um ein bis zwei Cent von der Steuer der Anmeldung ab. | Anmeldungen mit beiden Rechnungen |
| bis 0.98.3 | Bei einem von Hand festgelegten Betrag nahm die Rechnung den allgemeinen Steuersatz statt den für Übernachtung oder Tagesgast. | Rechnungen mit festem Betrag, wenn du getrennte Sätze nutzt |

Ältere Korrekturen stehen im [Änderungsverlauf](../CHANGELOG.md), zu Geldbeträgen vor allem unter 0.87.0 und 0.90.0.

Findest du einen Rechenfehler, melde ihn bitte mit Version und Beispiel. Die Version steht unter **Einstellungen › System** und seit 0.98.6 bei jeder Rechnung im Export.
