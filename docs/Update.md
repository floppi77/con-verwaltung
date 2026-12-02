# Neue Version übernehmen (für Betreiber)

Deine Con-Verwaltung ist eine **eigene Kopie** des Projekts in deinem GitHub-Konto (angelegt vom Deploy-Knopf). Neue Versionen holst du mit einem Klick – deine Daten, Einstellungen und eigenen Bilder bleiben.

## So geht’s

1. Als Admin zeigt dir die Startseite deiner Con-Verwaltung **„Neue Version … verfügbar“**. Was neu ist, steht in [CHANGELOG.md](../CHANGELOG.md).
2. Auf GitHub dein Projekt öffnen (z. B. `github.com/<dein-name>/con-verwaltung`) › oben **Actions**.
3. Links **„Update holen“** wählen › rechts **„Run workflow“** › grüner Knopf **„Run workflow“**.
4. Nach etwa einer Minute ist der Lauf grün. Cloudflare veröffentlicht danach **von selbst** neu (meist 1–3 Minuten), inklusive nötiger Datenbank-Erweiterungen.
5. Startseite neu laden: unten steht die neue Versionsnummer.

**Am besten nicht während einer Con** aktualisieren – sondern davor oder danach.

## Was dabei passiert

- Die Aktion lädt den neuesten Stand von `github.com/floppi77/con-verwaltung` und überschreibt damit die Dateien deiner Kopie.
- **Behalten werden:**
  - in `wrangler.jsonc`: Name des Workers, `account_id`, Name und ID der Datenbank – also alles, womit Cloudflare deine Instanz und deine Daten findet;
  - eigene Dateien, die es im Original nicht gibt (z. B. `public/eigenes-logo.png`);
  - der Ordner `.github/workflows` (den darf die Aktion aus Sicherheitsgründen nicht ändern).
- Die Datenbank wird nur **erweitert**, nie geleert: Neue Tabellen und Spalten kommen dazu, bestehende Daten bleiben.
- Eine bestimmte Version statt der neuesten: bei „Run workflow“ im Feld **Version** z. B. `v0.10.0` eintragen.

## Du siehst „Update holen“ nicht?

Deine Kopie ist älter als diese Funktion. Einmalig von Hand ergänzen:

1. In deinem Projekt auf GitHub **„Add file“ › „Create new file“**.
2. Als Namen `.github/workflows/update-holen.yml` eintippen.
3. Den Inhalt von [.github/workflows/update-holen.yml](../.github/workflows/update-holen.yml) aus dem Original-Projekt hineinkopieren › **„Commit changes“**.
4. Danach wie oben unter **Actions** › **„Update holen“**.

Steht bei Actions ein Hinweis, dass Workflows ausgeschaltet sind: **„I understand my workflows, go ahead and enable them“** klicken.

## Wenn etwas schiefgeht

- Der Lauf ist rot: auf den Lauf klicken – die Meldung steht im roten Schritt. Häufig hilft einfach ein zweiter Versuch.
- Die Seite zeigt nach dem Update Fehler: In Cloudflare unter **Workers & Pages › con-verwaltung › Deployments** die vorige Version **„Rollback“** auswählen und eine Nachricht an <https://github.com/floppi77/con-verwaltung/issues> schreiben.
