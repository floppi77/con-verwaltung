# Mitmachen

Danke, dass du die Con-Verwaltung besser machen willst!

## Fehler und Ideen

Am meisten hilft ein **Issue**: [Fehler melden oder Idee vorschlagen](https://github.com/floppi77/con-verwaltung/issues/new/choose). Die Vorlagen fragen nach dem, was zum Nachstellen nötig ist (Version, Rolle, Gerät).

- **Keine personenbezogenen Daten** in Issues und Screenshots: keine echten Namen, E-Mail-Adressen, Allergie- oder Gesundheitsangaben, Orga-Links, PINs oder Anmelde-Links. Am einfachsten in der [Demo](https://con-verwaltung.bgcondemo.workers.dev/) nachstellen.
- **Sicherheitslücken** bitte privat melden, siehe [SECURITY.md](SECURITY.md).
- Ein Issue pro Thema – dann lässt sich jedes einzeln umsetzen und schließen.

## Code beitragen (Pull Requests)

Bitte **vorher ein Issue** aufmachen und kurz absprechen, bevor du Zeit in Code steckst – manches ist schon geplant oder passt anders besser hinein.

Die Con-Verwaltung steht unter der [PolyForm Noncommercial License 1.0.0](LICENSE.md). Mit einem Pull Request stellst du deinen Beitrag unter dieselbe Lizenz.

> **Kommerzielle Lizenzen** zur Nutzung sind **auf Anfrage verfügbar**: [con@jpfa.eu](mailto:con@jpfa.eu) (siehe [README](README.md#kommerzielle-lizenz)).

### Lokal entwickeln und prüfen

```bash
npm install
cp .dev.vars.example .dev.vars   # SETUP_CODE eintragen (mind. 12 Zeichen)
npm run dev        # http://localhost:8787 – lokale Datenbank
npm test           # Tests im Workers-Laufzeitsystem
npm run check      # TypeScript
npm run check:js   # Oberfläche: Pinnwand-Bündel, Namen, Syntax
```

- Die Pinnwand-Quellen liegen in `client/pinnwand/`. Nach Änderungen `npm run build:pinnwand` ausführen und die erzeugten `public/pinnwand*.js` mit einchecken.
- Neue Funktionen bitte mit einem Test in `test/`.
- Texte in der Oberfläche auf Deutsch, kurz und ohne Fachwörter – die Verwaltung bedienen ehrenamtliche Orgas, oft am Handy.
- Änderungen, die man sieht oder merkt, kommen in den [CHANGELOG](CHANGELOG.md).
- Keine Zugangsdaten, Konto-IDs oder echten Daten einchecken.

In der Beschreibung des Pull Requests: was sich ändert, warum (Issue-Nummer) und wie du es geprüft hast.
