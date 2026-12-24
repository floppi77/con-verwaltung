# Neue Version übernehmen (für Betreiber)

Deine Con-Verwaltung ist eine **eigene Kopie** des Projekts in deinem GitHub-Konto (angelegt vom Deploy-Knopf). Neue Versionen holst du mit einem Klick – deine Daten, Einstellungen und eigenen Bilder bleiben.

## So geht’s

1. Als Admin zeigt dir die Startseite deiner Con-Verwaltung ganz oben, direkt unter der Kopfzeile, **„Neue Version … verfügbar“**. Auf allen anderen Seiten sieht der Haupt-Admin oben einen kleinen Hinweis **„Update verfügbar“**, der direkt zu **Einstellungen › System › Updates** führt. „Hinweis nicht mehr anzeigen“ blendet beides bis zur nächsten neuen Version aus. Was neu ist, steht in [CHANGELOG.md](../CHANGELOG.md).
2. Beim ersten Mal dort die Adresse deines GitHub-Projekts eintragen (z. B. `https://github.com/<dein-name>/con-verwaltung`) – danach führt der Knopf **„Update holen (GitHub)“** direkt an die richtige Stelle. (Ohne den Knopf: auf GitHub dein Projekt › oben **Actions** › links **„Update holen“**.)
3. Rechts **„Run workflow“** › grüner Knopf **„Run workflow“**.
4. Nach etwa einer Minute ist der Lauf grün. Cloudflare veröffentlicht danach **von selbst** neu (meist 1–3 Minuten), inklusive nötiger Datenbank-Erweiterungen.
5. Startseite neu laden: unten steht die neue Versionsnummer.

**Vorher sichern:** Im Hinweis auf die neue Version steht zuerst **„Jetzt sichern“** (ab Version 0.88.0; in 0.87 unter **Einstellungen › System › Datensicherung**). Wer mag, lädt die Sicherung danach zusätzlich herunter. Die Datei enthält persönliche Daten, bewahre sie sicher auf. Geht beim Update etwas schief, spielst du sie unter **Datensicherung** wieder zurück. Herunterladen kann nur der Haupt-Admin; andere Admins legen die Sicherung in der App an.

**Am besten nicht während einer Con** aktualisieren – sondern davor oder danach.

## Was dabei passiert

- Die Aktion lädt den neuesten Stand von `github.com/floppi77/con-verwaltung` und überschreibt damit die Dateien deiner Kopie.
- **Behalten werden:**
  - in `wrangler.jsonc`: Name des Workers, `account_id`, Name und ID der Datenbank – also alles, womit Cloudflare deine Instanz und deine Daten findet;
  - eigene Dateien, die es im Original nicht gibt (z. B. `public/eigenes-logo.png`);
  - der Ordner `.github/workflows` (den darf die Aktion aus Sicherheitsgründen nicht ändern).
- Die Datenbank wird nur **erweitert**, nie geleert: Neue Tabellen und Spalten kommen dazu, bestehende Daten bleiben.
- Eine bestimmte Version statt der neuesten: bei „Run workflow“ im Feld **Version** z. B. `v0.10.0` eintragen.

## Gleich nach dem Einrichten

Die Startseite zeigt dir als Admin **„Updates vorbereiten (einmalig)“**: Adresse deines GitHub-Projekts eintragen, dann **„Update-Funktion einrichten (GitHub)“** und auf GitHub **„Commit changes“**. Danach verschwindet der Hinweis – bis es eine neue Version gibt. Ganz automatisch geht es nicht: Dateien unter `.github/workflows` darf GitHub nur von einer Person (oder mit einem besonderen Zugangsschlüssel) anlegen lassen – weder die Kopie vom Deploy-Knopf noch die Aktion selbst dürfen das.

Veröffentlichst du selbst vom PC aus (wrangler), brauchst du das nicht: **„Brauche ich nicht“**.

## Später ändern

Unter **Einstellungen › System › Updates** siehst du jederzeit die installierte und die neueste Version. Dort änderst du auch die Adresse deines GitHub-Projekts, wechselst zwischen „Update holen“ und „Ich veröffentliche selbst“ und holst einen ausgeblendeten Hinweis zurück.

## Du siehst „Update holen“ nicht?

Kopien, die der Deploy-Knopf von Cloudflare anlegt, bekommen die Update-Funktion nicht mit (GitHub zeigt bei **Actions** dann „Get started with GitHub Actions“). Einmalig ergänzen:

- **Am einfachsten:** Startseite (als Admin) › bei „Neue Version … verfügbar“ **„Update-Funktion einrichten (GitHub)“**. GitHub öffnet eine neue Datei mit fertigem Inhalt – oben rechts **„Commit changes …“** und im Fenster noch einmal **„Commit changes“**. Ist das Textfeld leer, vorher **„Inhalt kopieren“** und einfügen.
- **Von Hand:**

1. In deinem Projekt auf GitHub **„Add file“ › „Create new file“**.
2. Als Namen `.github/workflows/update-holen.yml` eintippen.
3. Den Inhalt von [.github/workflows/update-holen.yml](../.github/workflows/update-holen.yml) aus dem Original-Projekt hineinkopieren › **„Commit changes“**.
4. Danach wie oben unter **Actions** › **„Update holen“**.

Steht bei Actions ein Hinweis, dass Workflows ausgeschaltet sind: **„I understand my workflows, go ahead and enable them“** klicken.

## Wenn etwas schiefgeht

- Der Lauf ist rot: auf den Lauf klicken – die Meldung steht im roten Schritt. Häufig hilft einfach ein zweiter Versuch.
- Die Seite zeigt nach dem Update Fehler: In Cloudflare unter **Workers & Pages › con-verwaltung › Deployments** die vorige Version **„Rollback“** auswählen (deine Daten bleiben dabei, wie sie sind) und eine Nachricht an <https://github.com/floppi77/con-verwaltung/issues> schreiben.
