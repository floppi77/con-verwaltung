# Vorschlag: Modulsystem

Stand: 5.12.2026 · Status: **umgesetzt** – Schritt 1 in 0.35.0 (Module je Con, Pinnwand abschaltbar), Schritte 2 und 3 in 0.36.0 (Server in `src/module/<modul>/`, Pinnwand-Skript in `client/pinnwand/`, zusammengefügt zu `public/pinnwand.js`). Seit 0.37.0 haben die Pinnwand-Module eine feste Schnittstelle (PinnwandModul.registrieren, ctx) und werden nur geladen, wenn sie an sind und der Zugang bestätigt ist.

## Ziel

Wer nur die Pinnwand braucht, sieht und lädt den Rest nicht – weder in der Verwaltung noch auf der Pinnwand. Module lassen sich unter **Admin › Module** ein- und ausschalten. Für den Code heißt das: Jedes Modul bringt seine Teile an einer Stelle mit, statt quer über große Dateien verteilt zu sein.

## Module

**Kern (immer an):** Instanz und Admins, Cons anlegen, Startseite, E-Mail-Versand, „Update holen“, Daten nach der Con, Bug melden.

| Modul | Enthält | Braucht |
|---|---|---|
| **Pinnwand** | Tische, Mitspielen, Warteliste, Räume, Schnellauswahl, Personen & PINs, Mitteilungen, Infos, Aushang, Live, Push | – |
| Tisch-Chat | Chat am Tisch | Pinnwand |
| Mitgebrachte Spiele | Spieleliste, „Will ich spielen“-Heatmap | Pinnwand |
| Flohmarkt | Angebote, Nachrichten | Pinnwand |
| Statistik | Auswertung nach der Con | Pinnwand |
| **Anmeldung** | Formular, Plätze, Warteliste, Preise, Zahlung, Stornoregel, Anmeldungen, Ankunft, Export | – |
| Übernachtung & Zimmer | Zimmerarten, Zimmerplan, Zimmerwahl | Anmeldung |
| Teilnehmer-Konten | Benutzername/Passwort, „Pinnwand nur für Angemeldete“ | Anmeldung, Pinnwand |
| Einladungen | Einladungen, Einladungscon, Erinnerung | Anmeldung |
| Rundmail | Rundmail, Textbausteine | Anmeldung |
| Essen | Essensplan, Essensabfragen, Küche | Pinnwand oder Anmeldung |
| Selbstversorger | Kochen & Einkaufen | Essen |
| Rezeptsammlung | Rezepte, Allergene, Kochanleitung | Selbstversorger |
| Protokoll | Admin › Protokoll, Einstellungen › Protokoll | – |

Mindestens **Pinnwand oder Anmeldung** muss an sein.

**Vorlagen** beim Einrichten und unter Admin › Module: *Nur Pinnwand* (Pinnwand, Chat, Spiele, Statistik) · *Pinnwand + Anmeldung* · *Alles*. Bestehende Instanzen: alles an (nichts ändert sich von selbst).

## Wie es technisch funktioniert

- **Steckbrief je Modul** (Erweiterung von `src/module.ts`): id, Titel, Beschreibung, braucht, Standard an/aus, eigene Adressen (Con und Instanz), Hülle um Anfragen, Zeitsteuerung.
- **Server sperrt ausgeschaltete Module:** Adressen eines ausgeschalteten Moduls antworten mit 404 („Dieses Modul ist ausgeschaltet“); seine Zeitsteuerung läuft nicht; die Pinnwand-Daten enthalten seine Teile nicht (weniger Daten auf dem Handy).
- **Oberfläche:** Bereiche der Verwaltung tragen ihr Modul (`module: 'rundmail'`) und werden ausgeblendet; auf der Pinnwand steuern `data-module`-Markierungen Reiter und Knöpfe. Die Liste der eingeschalteten Module kommt mit dem Status, den die Seiten ohnehin laden.
- **Datenbank:** Alle Migrationen laufen immer – die Tabellen eines ausgeschalteten Moduls sind einfach leer. Das hält „Update holen“ und die Sicherungen einfach. Ausschalten löscht **nichts**; wieder einschalten zeigt alles wie vorher. Löschen bleibt Sache von „Daten nach der Con“.
- **Abhängigkeiten:** Wer ein Modul ausschaltet, das andere brauchen, sieht vorher, was mit ausgeht („Anmeldung aus → auch Zimmer, Konten, Einladungen, Rundmail“).
- **Protokoll:** Ein- und Ausschalten steht im Protokoll.

## Umsetzung in drei Schritten

1. **Schalter und Sperre** (ohne Dateien umzuziehen): Steckbriefe für alle Module, Admin › Module mit Vorlagen, Sperre im Server, Ausblenden in Verwaltung und Pinnwand, Tests je Vorlage. Bringt den Nutzen sofort. Aufwand: mittel.
2. **Server-Code je Modul:** beim nächsten Anfassen eines Bereichs nach `src/module/<id>/` ziehen (Adressen, Logik, Texte zusammen). Kein Großumbau auf einmal.
3. **Pinnwand aufteilen:** `public/con.html` (≈ 3 800 Zeilen) in Kern und Modul-Skripte zerlegen, die nur geladen werden, wenn das Modul an ist. Größter Brocken, am besten nach einer Con.

## Offene Entscheidungen

1. Module nur **je Instanz** schalten – oder zusätzlich **je Con** (z. B. Flohmarkt nur bei der großen Con)? Vorschlag: erst je Instanz, je Con später als Ergänzung.
2. Soll auch die **Pinnwand** abschaltbar sein (Instanz nur für Anmeldungen)? Vorschlag: ja, ist mit Schritt 1 fast kostenlos.
3. Passt der **Zuschnitt** der Module (Tabelle oben), oder lieber gröber (z. B. Chat, Spiele, Flohmarkt als ein Modul „Extras“)?
4. **Zeitpunkt:** Schritt 1 vor oder nach der VPS Con 2027?
