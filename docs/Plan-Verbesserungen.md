# Plan: Verbesserungen (12 Vorschläge)

Stand: 13.12.2026 · Status: **vollständig umgesetzt (0.56)**. Umgesetzt: **0.49** (3 Konfliktwarnung, 11 Vorabprüfung, Löschfristen im Datenschutztext), **0.50** (1 Orga-Cockpit, 9 Con-Vorlagen), **0.51** (12a Kennzahlen sichern), **0.52** (Programmpunkte, 2 Persönlicher Tagesplan mit Kalender-Abo), **0.53** (6 Favoriten und Benachrichtigungen, 4 Offline-Ansicht), **0.54** (7 Raumübersicht mit Raum je Tisch, 8 Tischansicht und Tischaufsteller, 5 Spielpartner finden), **0.54.1** (Fehler bei Essen und Mein Plan behoben, mehrere Suchen je Person, Flohmarkt „Nur eigene“), **0.55** (10 Änderungshistorie mit Wiederherstellen, 12b Vergleich über Cons). **0.56** (7 Stufe 2 Raumpläne). Damit sind alle Punkte des Plans umgesetzt. Grundlage ist die Liste „Verbesserungsvorschläge für die Con-Verwaltung“ (Priorität 1–3). Jeder Punkt beschreibt drei Dinge: was es schon gibt, was neu dazukommt und was dafür nötig ist.

**Für alle Punkte gilt:**
- Jede neue Oberfläche bekommt gleich die englische Fassung. Der Prüfer `tools/pruefe-uebersetzung.mjs` läuft in `check:js` mit.
- Jeder Punkt gehört zu einem Modul. Er erscheint nur, wenn dieses Modul an ist und die Rolle passt (Admin, Orga-Link, Teilnehmende).
- Neue Tabellen oder Spalten kommen nur über Migrationen. Vorher gibt es jedes Mal eine Sicherung, eine Probe und danach den Rauchtest.
- Neue personenbezogene Daten bekommen einen Löschschritt unter „Daten nach der Con“ und einen Absatz in der Datenschutz-Vorlage.
- Die Demo-Daten zeigen jede neue Funktion. Dazu kommen Tests und, wo es Admins betrifft, ein kurzer Absatz in der Anleitung. Die Admin-Anleitung bleibt bei 6 Seiten, Details stehen deshalb in der App-Hilfe.

Aufwand: **S** = bis 1 Tag · **M** = 2–3 Tage · **L** = eine Woche oder mehr.

## Reihenfolge

| Version | Inhalt | Warum so |
|---|---|---|
| 0.48 | Englische Oberfläche (läuft) + QA-Befunde vom 12.12. | ist angefangen |
| 0.49 | **3** Konfliktwarnung · **11** Vorabprüfung · Löschfristen im Datenschutztext (zu **9**) | klein, ohne Migration, sofort nützlich |
| 0.50 | **1** Orga-Cockpit · **9** Con-Vorlagen | Cockpit nutzt die Prüfregeln aus 11 |
| 0.51 | **12a** Kennzahlen sichern (vor dem Löschen) | muss vor dem nächsten Löschen nach einer Con fertig sein |
| 0.52 | Programmpunkte (neu, Grundlage) · **2** Persönlicher Tagesplan | 2 und 3 brauchen Programmpunkte |
| 0.53 | **6** Favoriten & Erinnerungen · **4** Offline-Ansicht | 4 zeigt den Tagesplan aus 2 offline |
| 0.54 | **7** Raumübersicht · **8** Tischansicht mit QR · **5** Spielpartner finden | 5 schlägt Tische vor, 7 zeigt sie, 8 nutzt dieselbe Tischansicht |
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
- **Kalender als Abo-Link:** eine `.ics`-Adresse mit geheimem Schlüssel je Person (`/c/<con>/kalender/<schlüssel>.ics`).
  - Der Kalender auf dem Handy aktualisiert sich selbst (Partien, Warteliste, Mahlzeiten, Programmpunkte).
  - „Neuen Link erzeugen“ macht den alten ungültig. Der Schlüssel wird mit „Pinnwand-Daten löschen“ gelöscht.
  - Persönliche Termine stehen nicht im Abo (sie liegen nur auf dem Gerät).
- **Mehrere Personen auf einem Gerät:** Umschalter „Anna / Ben / beide“.

**Entschieden (12.12.):** Programmpunkte werden als neue Funktion gebaut, der Kalender kommt als Abo-Link.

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
  - Gespeichert werden je Con nur „Mein Plan“ (eigene Partien mit Raum, Tisch, Zeit und Mitspielenden) und die Infos (Mitteilungen, Essenszeiten, Programm, Räume). Die übrige Pinnwand nicht.
  - Ohne Netz erscheint die Leiste „Offline – Stand Sa 13:23“. Alles Ändern ist dann gesperrt.
  - Beim Ereignis `online` wird sofort neu geladen.
- **Datenschutz:**
  - Gespeichert wird nur, was die Pinnwand ohnehin anzeigt: Anzeigenamen der eigenen Mitspielenden, keine E-Mails, keine Gesundheitsdaten.
  - Die Daten werden gelöscht beim Abmelden, wenn die Con archiviert ist, und spätestens 14 Tage nach ihrem Ende.
  - Die Verwaltung wird nie offline gespeichert.

**Entschieden (12.12.):** nur eigener Plan und Infos.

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

- **Sichtbar:** Suchende stehen mit ihrem Anzeigenamen in der Liste „Suchen eine Runde“; man kann sie direkt einladen oder anschreiben.

**Entschieden (12.12.):** Suchende sind mit Namen sichtbar.

### 6 · Favoriten und Benachrichtigungen — M–L, Migration
**Gibt es schon:**
- „Will ich spielen“ bei mitgebrachten Spielen.
- Wunschspiele.
- Push bei Nachrücken, Mitteilungen der Orga, neuen Essensabfragen und „Wunschspiel kommt mit“.

**Neu:**
- **Favoriten = „Will ich spielen“ und Wunschspiele.** Kein drittes System.
  - Der Stern erscheint überall, wo ein Spielname steht (Tischkarte, Spieleliste, Suche).
  - Bringt jemand das Spiel mit, setzt der Stern „Will ich spielen“. Sonst legt der Stern ein neues Wunschspiel an (bzw. stimmt einem vorhandenen zu).
- **Push-Nachrichten:**
  - Wenn ein Tisch mit einem Favoriten eröffnet wird.
  - Wenn bei einem solchen Tisch ein Platz frei wird.
  - Abgleich über den Spielnamen (`gameKey`).
- **Erinnerung:**
  - Wahlweise 30 oder 60 Minuten vor eigenen Partien.
  - Zeitgenau über einen Wecker (Alarm) im Durable Object, nicht über den 20-Minuten-Takt.
- **Einstellungen:** je Person in „Anmelden & Benachrichtigungen“ ankreuzen, was man bekommen will. Standard ist aus, nur Nachrücken bleibt an.
- **Grenzen:** höchstens eine Favoriten-Nachricht je Spiel und Stunde, damit es kein Spam wird.

**Entschieden (12.12.):** Favoriten sind dasselbe wie „Will ich spielen“ und Wunschspiel; per Stern darf man auch neue Wunschspiele anlegen.

### 7 · Grafische Raumübersicht — M (Stufe 1), L (Stufe 2)
**Gibt es schon:** Räume und eine Tischliste je Con („belegt“ heißt: gleicher Tag, Zeiten überschneiden sich).
**Neu:**
- **Stufe 1:** eine schematische Übersicht.
  - Je Raum die Tische als Kacheln, eingefärbt nach Zustand: frei, belegt, voll, läuft gerade.
  - Ein Zeitregler (Tag + Uhrzeit, ±30 Min.) blättert durch die Belegung.
  - Antippen öffnet die Partie oder „Tisch hier eröffnen“.
- **Stufe 2 (optional, „für Fortgeschrittene“):** wird nur angeboten, wer sie einschaltet; ohne Raumplan bleibt Stufe 1.
  - Raumplan als Bild hochladen und die Tische darauf platzieren.
  - Neue Spalten `x, y` an `table_spots` und ein Bild je Raum.

**Entschieden (12.12.):** Stufe 2 kommt als optionale, fortgeschrittene Einstellung.

### 8 · Tischansicht mit QR-Code — S (zusammen mit 7), keine Migration
**Gibt es schon:** QR-Erzeugung (`src/qr.ts`), Druckansichten (Aushang, Namensschilder) und die Tischliste.
**Neu:**
- **Link je Tisch:** `/c/<con>?tisch=<id>` öffnet die Pinnwand auf diesen Tisch gefiltert.
  - Gerade läuft, als Nächstes kommt, freie Plätze.
  - Mit „Mitspielen“ oder „Tisch hier eröffnen“.
- **Druck:** „Tischaufsteller“ unter Pinnwand › Aushang & Orga-Hinweise.
  - Je Tisch ein A6-Aufsteller zum Falten mit Tischnummer, Raum, QR-Code und Con-Farben.
  - Alle Tische auf einmal oder einzeln.

**Bewertung (12.12.):**
- Sinnvoll nur, wenn die Con eine **Tischliste** nutzt (Spielräume & Tische › Tische). Ohne Tischliste wird der Punkt gar nicht angeboten.
- Gedruckt wird in der Vorbereitung, einmal; während der Con nutzt man nur den Link. Das ist eher Spezialbedarf großer Cons mit vielen nummerierten Tischen.
- Der eigentliche Aufwand ist die **Tischansicht** (`?tisch=`). Die braucht die Raumübersicht (**7**) ohnehin, wenn man auf eine Kachel tippt. Der Aufsteller-Druck ist danach eine kleine Ergänzung.
- **Darum:** kein eigener Schritt in 0.49, sondern zusammen mit **7** in 0.54. Der Druck „Tischaufsteller“ erscheint nur bei vorhandener Tischliste.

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
- **Löschfristen im Datenschutztext (vorgezogen in 0.49):**
  - Neue Platzhalter für den Datenschutztext, die die App selbst füllt – wie heute schon `{Enddatum}`: `{Löschung sensible Daten}`, `{Löschung Nachrichten}`, `{Löschung Anmeldedaten}`, `{Löschung Pinnwand}`.
  - Ist das automatische Löschen eingeschaltet, steht dort der echte Termin, z. B. „3 Tage nach der Con (am 1. Dezember 2027)“. Ändert die Orga den Fahrplan, ändert sich der Text mit – er stimmt also immer.
  - Ist es aus, bleibt die Frist von Hand im Text. Die Vorabprüfung (**11**) erinnert dann daran, dass die Orga das Löschen selbst erledigen muss.
  - Die Datenschutz-Vorlage nutzt die Platzhalter; bestehende Texte bekommen beim Öffnen einen Hinweis „Fristen automatisch einsetzen?“.
  - Beim Anlegen aus einer Vorlage wird der Fahrplan mit übernommen, die Fristen im Text passen dadurch sofort zur neuen Con.

**Entschieden (12.12.):** Löschfristen werden bei eingeschaltetem automatischem Löschen in den Datenschutztext übernommen.

### 10 · Änderungshistorie mit Rückgängig — L, Migration
**Gibt es schon:** das Protokoll (wer, wann, was; bei Einstellungen oft „von … auf …“). Bisher sehen es nur Admins, alte Einträge werden nach der eingestellten Frist gelöscht.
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
- **Wer darf:** Admins und Orga-Links. Orga-Links sehen dafür eine „Änderungshistorie“ ihrer Con – nur Einstellungsänderungen, keine Einträge zu einzelnen Anmeldungen und nichts aus den Admin-Bereichen (Orga-Links, Admins, E-Mail-Versand). Das volle Protokoll bleibt bei den Admins.

**Entschieden (12.12.):** Rückgängig auch für Orga-Links.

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
    - Gefragteste Spiele, also Spielnamen mit Anzahl Partien, **Anzahl verschiedener Spielender** je Spiel und „Will ich spielen“.
    - Wartelisten: wie oft, wie lang, wie viele nachgerückt.
  - Tisch-Kennzahlen (Partien, Plätze, Spiele, Wartelisten, Raumnutzung) nur, wenn das Modul Pinnwand an ist und es Tische gab; sonst nur die Anmelde-Kennzahlen.
  - Kleine Zahlen unter 3 werden, wo sie auf Personen schließen lassen könnten, als „< 3“ gespeichert.
- **12b · Vergleich:**
  - Startseite › Einstellungen › „Nachbetrachtung“: Cons nebeneinander, Entwicklung der Teilnehmerzahlen.
  - CSV-Export für die Planung.

**Entschieden (12.12.):** Die Kennzahlen bleiben, auch wenn die Con gelöscht wird, bis der Admin sie einzeln löscht.

---

## Entscheidungen vom 12.12.2026
1. Programmpunkte: **ja**, als neue Funktion (Grundlage für 2 und 3).
2. Tagesplan im Kalender: **Abo-Link**.
3. Offline: **nur eigener Plan + Infos**.
4. Spielpartner: Suchende **mit Namen** sichtbar.
5. Favoriten: **dasselbe wie „Will ich spielen“ / Wunschspiel**; per Stern auch neue Wunschspiele anlegen.
6. Raumplan als Bild: **optional**, als fortgeschrittene Einstellung.
7. Rückgängig: **Admins und Orga-Links**.
8. Kennzahlen: bleiben **bis der Admin sie einzeln löscht**; Tisch-Kennzahlen nur mit Pinnwand und Tischen; zusätzlich verschiedene Spielende je Spiel.
9. QR-Codes für Tische: geprüft – nur mit Tischliste sinnvoll, darum zusammen mit der Raumübersicht (0.54).
10. Löschfristen: bei automatischem Löschen **automatisch im Datenschutztext** (0.49).

## Vorgemerkt: E-Rechnung (nicht gebaut, nur falls sie Pflicht wird)

Das Modul „Rechnungen“ erzeugt PDF-Rechnungen, keine E-Rechnungen (strukturierte Daten). Beschluss vom 15.12.2026: **nicht bauen**, nur vormerken für den Fall, dass die Pflicht die Nutzer betrifft.

**Stand der Pflicht (nach unserem Kenntnisstand, vor dem Bauen neu prüfen):** Seit 2025 müssen Unternehmen E-Rechnungen empfangen können. Ausstellen müssen sie im Inland zwischen Unternehmen (B2B) bei Vorjahresumsatz über 800.000 € ab 1.1.2027 und alle ab 1.1.2028. Ausgenommen sind nach unserem Stand Rechnungen an Privatpersonen, Kleinbeträge bis 250 € und Kleinunternehmer. Ein Verein, der nur an Teilnehmende (Privatpersonen) abrechnet oder unter die Kleinunternehmerregelung fällt, ist daher meist nicht betroffen.

**Wenn es kommt – Aufwand und Stolperstellen:**
- **XRechnung** (XML nach EN 16931, Syntax UBL oder CII) als zweite Datei neben dem PDF ist machbar: reiner Text, mit dem vorhandenen Schnappschuss der Rechnung (`Snapshot`) als Quelle. Das XML zählt rechtlich als die Rechnung, das PDF als Darstellung – beide müssen übereinstimmen.
- **Zusatzfelder:** Käuferreferenz bzw. Leitweg-ID (BT-10, bei Behörden Pflicht), elektronische Adressen von Aussteller und Empfänger (BT-34/BT-49), Kontakt des Ausstellers, Steuerkategorie je Zeile (z. B. „E“ steuerfrei, „S“ mit Satz) samt Befreiungsgrund, Zahlungsart und Fälligkeit.
- **Stornorechnung** wird in der E-Rechnung eine Gutschrift (Typ 381) mit positiven Beträgen; die Rundung muss EN 16931 entsprechen (je Zeile und je Steuersatz).
- **ZUGFeRD/Factur-X** (PDF mit eingebettetem XML) geht mit dem vorhandenen PDF-Schreiber (`src/pdf.ts`, nicht eingebettete Standardschriften) nicht: Es braucht PDF/A-3 mit eingebetteten Schriften, Farbprofil (Output Intent) und XMP. Erst dafür müsste der PDF-Schreiber deutlich erweitert werden.
- **Prüfen:** Ohne Validator keine Gewissheit. Der KoSIT-Validator (Prüftool mit XRechnung-Konfiguration) ist ein Download und braucht die Erlaubnis des Nutzers; die Rechnungen sind erst nach bestandener Prüfung brauchbar.
- **Aufbewahrung:** Die E-Rechnung (XML) ist als Original aufzubewahren – dann gehört sie in den Finanzamt-Export und in die Aufbewahrungsfrist (`finanz_aufbewahrung`).
- **Digitale Signatur:** Für E-Rechnungen nicht nötig; die vorhandene PDF-Signatur und die Echtheitsprüfung bleiben als Schutz vor Änderung der Kontoverbindung sinnvoll.
