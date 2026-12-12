# Plan: Verbesserungen (12 Vorschläge)

Stand: 12.12.2026 · Status: **Plan**, noch nichts umgesetzt. Grundlage ist die Liste „Verbesserungsvorschläge für die Con-Verwaltung“ (Priorität 1–3). Jeder Punkt beschreibt drei Dinge: was es schon gibt, was neu dazukommt und was dafür nötig ist.

**Für alle Punkte gilt:**
- Jede neue Oberfläche bekommt gleich die englische Fassung. Der Prüfer `tools/pruefe-uebersetzung.mjs` läuft in `check:js` mit.
- Jeder Punkt gehört zu einem Modul. Er erscheint nur, wenn dieses Modul an ist und die Rolle passt (Admin, Orga-Link, Teilnehmende).
- Neue Tabellen oder Spalten kommen nur über Migrationen. Vorher gibt es jedes Mal eine Sicherung, eine Probe und danach den Rauchtest.
- Neue personenbezogene Daten bekommen einen Löschschritt unter „Daten nach der Con“ und einen Absatz in der Datenschutz-Vorlage.
- Die Demo-Daten zeigen jede neue Funktion. Dazu kommen Tests und, wo es Admins betrifft, ein kurzer Absatz in der Anleitung. Die Admin-Anleitung bleibt bei 6 Seiten, Details stehen deshalb in der App-Hilfe.

Aufwand: **S** = bis 1 Tag · **M** = 2–3 Tage · **L** = eine Woche oder mehr.

## Reihenfolge (Vorschlag)

| Version | Inhalt | Warum so |
|---|---|---|
| 0.48 | Englische Oberfläche (läuft) + QA-Befunde vom 12.12. | ist angefangen |
| 0.49 | **3** Konfliktwarnung · **11** Vorabprüfung · **8** QR-Codes für Tische | klein, ohne Migration, sofort nützlich |
| 0.50 | **1** Orga-Cockpit · **9** Con-Vorlagen | Cockpit nutzt die Prüfregeln aus 11 |
| 0.51 | **12a** Kennzahlen sichern (vor dem Löschen) | muss vor dem nächsten Löschen nach einer Con fertig sein |
| 0.52 | Programmpunkte (neu, Grundlage) · **2** Persönlicher Tagesplan | 2 und 3 brauchen Programmpunkte |
| 0.53 | **6** Favoriten & Erinnerungen · **4** Offline-Ansicht | 4 zeigt den Tagesplan aus 2 offline |
| 0.54 | **7** Raumübersicht · **5** Spielpartner finden | 5 schlägt Tische vor, 7 zeigt sie |
| 0.55 | **10** Änderungshistorie mit Rückgängig · **12b** Vergleich über Cons | größter Umbau im Protokoll |

---

## Priorität 1

### 1 · Orga-Cockpit — M, keine Migration
**Gibt es schon:** In der Verwaltung gibt es sechs aufklappbare Gruppen. Zahlen gibt es nur einzeln, etwa in den Anmeldungen (Filterknöpfe), in der Küche und im Zimmerplan.
**Neu:**
- Oben in der Verwaltung kommt die Karte „Überblick“. Jede Kachel zeigt eine Zahl und führt per Antippen zum passenden Bereich mit dem passenden Filter.
- Kacheln:
  - Anmeldungen: offen, zugesagt, Warteliste.
  - Zahlungen: ausstehend, mit Anzahl und Summe.
  - Zimmer: wer noch ohne Zimmer ist, freie Betten.
  - Aktive Essensabfragen.
  - Auslastung: Plätze, Tische heute.
  - Während der Con: wer noch nicht angekommen ist.
- Darunter steht „Zu erledigen“, abgeleitet aus den Regeln von **11**. Beispiele: Anmeldung noch nicht geöffnet, Zugangsmails ausstehend, fehlgeschlagene Mails, fällige Löschschritte.
- Neuer Endpunkt `GET /api/c/:slug/orga/ueberblick`. Er zählt nur, was die Module liefern (`modulesOf`). Admin-Kacheln wie Orga-Links oder Mailversand bekommen nur Admins.
**Zu entscheiden:** keine.

### 2 · Persönlicher Tagesplan — L, Migration (Programmpunkte)
**Gibt es schon:**
- Filter „Meine“ (alle Tage).
- Hinweis „Als Nächstes“ mit Countdown.
- Raum und Tisch auf jeder Karte.
- `.ics` je Partie.
- Mehrere Personen auf einem Gerät.
- Essenszeiten in „Infos“.

**Fehlt:**
- Programmpunkte, also Veranstaltungen der Orga. Die gibt es noch gar nicht.
- Eine gemeinsame Zeitleiste.
- Persönliche Termine.
- Ein Kalenderexport für alles zusammen.

**Neu:**
- **Programmpunkte (Grundlage):**
  - Die Orga trägt unter Pinnwand › Programm Titel, Tag, Zeit von–bis, Raum und Hinweis ein.
  - Die Punkte erscheinen in „Infos“ und im Tagesplan.
  - Dafür kommt eine neue Tabelle `programme`.
- **Ansicht „Mein Plan“** auf der Pinnwand:
  - Eine Zeitleiste je Tag oder über alle Tage.
  - Sie enthält eigene Partien, eigene Tische, Wartelistenplätze (als solche markiert), die gewählten Mahlzeiten aus Anmeldung und Essensabfrage und Programmpunkte.
  - Ganz oben steht der nächste Termin mit Countdown.
- **Persönliche Termine:**
  - Nur auf dem Gerät gespeichert (localStorage), nicht auf dem Server. Das ist datenschutzfreundlich.
  - Gerätewechsel heißt dann: neu eintragen.
- **Kalenderexport:** ein `.ics` mit allem.
  - Entweder als einmaliger Download.
  - Oder als Abo-Link mit geheimem Schlüssel je Person. Den kann man zurücksetzen.
- **Mehrere Personen auf einem Gerät:** Umschalter „Anna / Ben / beide“.

**Zu entscheiden:**
- Programmpunkte als neue Funktion bauen?
- Kalender als Abo-Link (aktualisiert sich selbst) oder nur Download?

### 3 · Zeitliche Konfliktwarnung — S, keine Migration
**Gibt es schon:** einen Hinweis beim Eröffnen und beim Mitspielen. Er prüft starr, ob die Startzeiten am selben Tag weniger als 2 Stunden auseinanderliegen, und ignoriert die Spieldauer und die Warteliste.
**Neu:**
- **Prüfung:**
  - Gemeinsame Funktion `ueberschneidung(a, b)` mit echten Zeitspannen (Beginn + geschätzte Dauer, auch über Mitternacht).
  - Dauerspiele zählen nicht.
  - Wartelistenplätze erzeugen einen schwächeren Hinweis („Du stehst um 15:00 auf der Warteliste bei …“).
  - Mahlzeiten und Programmpunkte kommen optional dazu. Ein Schalter im Gerät entscheidet, Standard ist an.
- **Bewusst übergehen:** Bei einer festen Überschneidung wird aus „Mitspielen“ erst „Trotzdem mitspielen“. Der zweite Tipp trägt dann ein. Es gibt keine Sperre.

**Zu entscheiden:** keine.

### 4 · Offline-Notfallansicht — M, keine Migration
**Gibt es schon:** einen Service Worker, aber nur für Push. Ohne Netz bleibt die Pinnwand leer.
**Neu:**
- **App-Hülle:**
  - Der Service Worker speichert con.html, die Pinnwand-Skripte, CSS und Wörterbuch.
  - Der Cache hat den Build-Hash als Namen. Nach „Update holen“ läuft also nie alter Code.
- **Daten:**
  - Die letzte erfolgreiche Pinnwand-Antwort und „Mein Plan“ werden je Con auf dem Gerät gespeichert.
  - Ohne Netz erscheint die Leiste „Offline – Stand Sa 13:23“. Alles Ändern ist dann gesperrt.
  - Beim Ereignis `online` wird sofort neu geladen.
- **Datenschutz:**
  - Gespeichert wird nur, was die Pinnwand ohnehin anzeigt: Anzeigenamen, keine E-Mails, keine Gesundheitsdaten.
  - Die Daten werden gelöscht beim Abmelden, wenn die Con archiviert ist, und spätestens 14 Tage nach ihrem Ende.
  - Die Verwaltung wird nie offline gespeichert.

**Zu entscheiden:** ganze Pinnwand offline speichern oder nur den eigenen Plan und die Infos? Die ganze Pinnwand speichert auch fremde Anzeigenamen auf dem Gerät.

## Priorität 2

### 5 · Spielpartner finden — L, Migration, neues Modul „Spielpartner“ (braucht Pinnwand)
**Neu:**
- **Eintrag „Ich suche eine Runde“:**
  - Angaben: verfügbar von–bis, gewünschte Dauer, Spielarten (feste Liste: Strategie, Familie, Party, Koop, Kartenspiel, Rätsel …), Schwierigkeit (leicht/mittel/schwer), ob eine Regelerklärung gewünscht ist, wie viele noch mitkommen.
  - Der Eintrag läuft am Ende der Verfügbarkeit von selbst ab.
- **Vorschläge:**
  - Offene Tische mit freien Plätzen, die zeitlich passen, nach Übereinstimmung sortiert.
  - Dafür bekommen Tische zwei optionale Standardfelder: „Schwierigkeit“ und „Ich erkläre die Regeln“.
- **Für Tisch-Eröffnende:**
  - „3 suchen gerade eine Runde ab 15 Uhr“.
  - Mit dem Knopf „Einladen“ geht eine Push-Nachricht an die Suchenden.
- **Neue Gäste:** ein Hinweis auf „Erste Con? Hier findest du eine Runde mit Regelerklärung“.
- **Daten:** neue Tabelle `runde_gesucht`. Gelöscht wird sie im Schritt „Pinnwand-Daten löschen“.

**Zu entscheiden:** Suchende mit Namen sichtbar oder nur als Anzahl, bis jemand einlädt?

### 6 · Favoriten und Benachrichtigungen — M–L, Migration
**Gibt es schon:**
- „Will ich spielen“ bei mitgebrachten Spielen.
- Wunschspiele.
- Push bei Nachrücken, Mitteilungen der Orga, neuen Essensabfragen und „Wunschspiel kommt mit“.

**Neu:**
- **Favoriten:** Spiele mit Stern als Favorit markieren.
- **Push-Nachrichten:**
  - Wenn ein Tisch mit einem Favoriten eröffnet wird.
  - Wenn bei einem solchen Tisch ein Platz frei wird.
  - Abgleich über den Spielnamen (`gameKey`).
- **Erinnerung:**
  - Wahlweise 30 oder 60 Minuten vor eigenen Partien.
  - Zeitgenau über einen Wecker (Alarm) im Durable Object, nicht über den 20-Minuten-Takt.
- **Einstellungen:** je Person in „Anmelden & Benachrichtigungen“ ankreuzen, was man bekommen will. Standard ist aus, nur Nachrücken bleibt an.
- **Grenzen:** höchstens eine Favoriten-Nachricht je Spiel und Stunde, damit es kein Spam wird.

**Zu entscheiden:** Favoriten als eigener Stern oder dasselbe wie „Will ich spielen“ / Wunschspiel? Eins für alles wäre einfacher.

### 7 · Grafische Raumübersicht — M (Stufe 1), L (Stufe 2)
**Gibt es schon:** Räume und eine Tischliste je Con („belegt“ heißt: gleicher Tag, Zeiten überschneiden sich).
**Neu:**
- **Stufe 1:** eine schematische Übersicht.
  - Je Raum die Tische als Kacheln, eingefärbt nach Zustand: frei, belegt, voll, läuft gerade.
  - Ein Zeitregler (Tag + Uhrzeit, ±30 Min.) blättert durch die Belegung.
  - Antippen öffnet die Partie oder „Tisch hier eröffnen“.
- **Stufe 2 (optional):**
  - Raumplan als Bild hochladen und die Tische darauf platzieren.
  - Neue Spalten `x, y` an `table_spots` und ein Bild je Raum.

**Zu entscheiden:** ob Stufe 2 überhaupt gebraucht wird.

### 8 · QR-Codes für Spieltische — S–M, keine Migration
**Gibt es schon:** QR-Erzeugung (`src/qr.ts`), Druckansichten (Aushang, Namensschilder) und die Tischliste.
**Neu:**
- **Link je Tisch:** `/c/<con>?tisch=<id>` öffnet die Pinnwand auf diesen Tisch gefiltert.
  - Gerade läuft, als Nächstes kommt, freie Plätze.
  - Mit „Mitspielen“ oder „Tisch hier eröffnen“.
- **Druck:** „Tischaufsteller“ unter Pinnwand › Aushang & Orga-Hinweise.
  - Je Tisch ein A6-Aufsteller zum Falten mit Tischnummer, Raum, QR-Code und Con-Farben.
  - Alle Tische auf einmal oder einzeln.

**Zu entscheiden:** keine.

## Priorität 3

### 9 · Con-Vorlagen — M, keine Migration
**Gibt es schon:** „Neue Con aus Vorlage“ übernimmt:
- Räume, Tische, Aussehen und Tischfelder;
- Namensregel, Schnellauswahl und Module;
- Anmelde-Einstellungen mit Zimmerarten und Zimmern.

Termine werden dabei geleert. Personendaten werden nie übernommen.

**Neu:**
- **Termine verschieben statt leeren:**
  - Der Abstand zwischen altem und neuem ersten Tag wird auf alle Termine angewendet.
  - Betroffen sind: Anmeldung offen von–bis, Ändern bis, kostenlos stornieren bis, „Tische ab“, Essensplan je Tag, Essensfragen und Schluss-Zeiten.
  - Jeder verschobene Termin steht in einer Vorschau, bevor angelegt wird.
- **Mehr übernehmen:**
  - Infotexte, Zahlungs- und Datenschutztext (falls nicht schon dabei).
  - Essensplan, Tarife und Preise, Ansprechpersonen für den Aushang.
  - Einstellungen zum automatischen Löschen.
- **„Als Vorlage sichern“:** speichert die Einstellungen einer Con als eigene Vorlage. So bleibt sie erhalten, auch wenn die alte Con gelöscht wird. Es ist ein reiner Einstellungs-Schnappschuss ohne Personen.
- **Test:** stellt sicher, dass keine Anmeldungen, Personen, PINs, Mails oder Nachrichten mitkommen.

**Zu entscheiden:** keine.

### 10 · Änderungshistorie mit Rückgängig — L, Migration
**Gibt es schon:** das Protokoll (wer, wann, was; bei Einstellungen oft „von … auf …“). Nur Admins sehen es, alte Einträge werden nach der eingestellten Frist gelöscht.
**Neu:**
- **Werte vorher/nachher:**
  - Bei Einstellungsänderungen wird zusätzlich der vorherige und der neue Wert gespeichert.
  - Das gilt für Con-Einstellungen, Anmelde-Einstellungen, Essensplan, Räume und Tische, Schnellauswahl und Module.
  - Neue Spalte am Protokoll.
- **„Wiederherstellen“** je Eintrag:
  - Geht nur, wenn der Wert seitdem nicht wieder geändert wurde. Sonst kommt eine Rückfrage mit dem jetzigen Wert.
  - Das Wiederherstellen erscheint selbst im Protokoll.
- **Nicht rückgängig zu machen, und so gekennzeichnet:** verschickte Mails, gelöschte Daten, Zahlungen, Push.
- **Datenschutz:** Für Anmeldungen und Personen werden keine Vorher-Werte gespeichert, nur „geändert von …“.

**Zu entscheiden:** nur Admins oder auch Orga-Links?

### 11 · Vorabprüfung vor Veröffentlichung — M, keine Migration
**Neu:**
- **Prüfregeln:** `pruefeCon(con)` auf dem Server liefert eine Liste. Jeder Eintrag hat:
  - die Stufe „kritisch“ oder „Empfehlung“;
  - einen Text;
  - einen Link zur Einstellung, also zum Abschnitt in der Verwaltung.
- **Regeln (Auswahl):**
  - Anmeldung endet nach Con-Beginn.
  - „Ändern bis“ liegt nach dem Anmeldeschluss.
  - Es gibt Preise, aber keinen Zahlungstext.
  - Eine Zimmerart hat keine Zimmer oder keine Betten.
  - Ein Tarif hat keinen Preis.
  - Der Datenschutztext fehlt.
  - Ansprechperson oder Kontakt-E-Mail fehlt.
  - Ein Modul ist an, aber seine Voraussetzung fehlt: Rundmail, Konten oder Einladungen ohne E-Mail-Versand; Selbstversorger ohne Essensplan.
  - Der Essensplan hat Tage außerhalb der Con.
  - Die Pinnwand ist „nur für Angemeldete“, aber die Anmeldung ist aus.
- **Wo:**
  - Beim Umschalten von Entwurf auf aktiv und beim Öffnen der Anmeldung. Kritische Punkte muss man bewusst bestätigen.
  - Außerdem dauerhaft als Abschnitt „Prüfung“ im Cockpit (**1**).

**Zu entscheiden:** keine.

### 12 · Anonymisierte Nachbetrachtung — L, Migration
**Gibt es schon:** das Statistik-Modul (live aus Tischen und Plätzen). Nach „Pinnwand-Daten löschen“ ist es leer.
**Neu:**
- **12a · Kennzahlen sichern:**
  - Läuft automatisch als erster Teil der Löschschritte unter „Daten nach der Con“ und zusätzlich per Knopf.
  - Speichert nur Zahlen, keine Personen-IDs, in der neuen Tabelle `con_kennzahlen`.
  - Inhalt:
    - Teilnehmende gesamt und je Tag, Übernachtung und Tagesgäste.
    - Zimmerauslastung in Prozent.
    - Anmeldungen je Woche vor der Con.
    - Eröffnete Tische gegenüber besetzten und vollen Tischen.
    - Plätze je Stunde (Heatmap der Stoßzeiten).
    - Raumnutzung in Stunden.
    - Gefragteste Spiele, also Spielnamen mit Anzahl Partien und „Will ich spielen“.
    - Wartelisten: wie oft, wie lang, wie viele nachgerückt.
  - Kleine Zahlen unter 3 werden, wo sie auf Personen schließen lassen könnten, als „< 3“ gespeichert.
- **12b · Vergleich:**
  - Startseite › Einstellungen › „Nachbetrachtung“: Cons nebeneinander, Entwicklung der Teilnehmerzahlen.
  - CSV-Export für die Planung.

**Zu entscheiden:** Bleiben die Kennzahlen, wenn die Con selbst gelöscht wird? Vorschlag: ja, bis der Admin sie einzeln löscht.

---

## Offene Entscheidungen auf einen Blick
1. Programmpunkte als neue Funktion (Grundlage für 2 und 3)?
2. Tagesplan im Kalender: Abo-Link oder nur Download?
3. Offline: ganze Pinnwand oder nur eigener Plan + Infos?
4. Spielpartner: Suchende mit Namen sichtbar oder nur als Anzahl?
5. Favoriten: eigener Stern oder dasselbe wie „Will ich spielen“?
6. Raumplan als Bild (Stufe 2 von 7) gewünscht?
7. Rückgängig nur für Admins oder auch für Orga-Links?
8. Kennzahlen auch nach dem Löschen der Con behalten?
