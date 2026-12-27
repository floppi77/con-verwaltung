# Mitmachen

[English](#english)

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
npm run test:browser -- --project=chrome-pc   # alle Seiten und Abläufe im Browser (vorher: npx playwright install chromium webkit)
```

- Die Pinnwand-Quellen liegen in `client/pinnwand/`. Nach Änderungen `npm run build:pinnwand` ausführen und die erzeugten `public/pinnwand*.js` mit einchecken.
- Neue Funktionen bitte mit einem Test in `test/`.
- Texte in der Oberfläche auf Deutsch, kurz und ohne Fachwörter – die Verwaltung bedienen ehrenamtliche Orgas, oft am Handy.
- Änderungen, die man sieht oder merkt, kommen in beide Änderungslisten, [deutsch](CHANGELOG.md) und [englisch](CHANGELOG.en.md): je Änderung ein kurzer Satz, die Überschrift mit Version und Tag (z. B. „0.88.7 – 24. Dezember 2026“). `npm run check:js` vergleicht beide.
- Keine Zugangsdaten, Konto-IDs oder echten Daten einchecken.

In der Beschreibung des Pull Requests: was sich ändert, warum (Issue-Nummer) und wie du es geprüft hast.

---

## English

[Deutsch](#mitmachen)

Thanks for helping improve Con-Verwaltung!

### Bugs and ideas

To [report a bug or suggest a feature](https://github.com/floppi77/con-verwaltung/issues/new/choose), open a GitHub issue. The templates ask for details such as the app version, your role and your device.

- **Keep personal data and access details out of issues and screenshots.** Don’t include real names, email addresses, allergy or health information, organiser links, PINs or registration links. Try reproducing the issue in the [demo](https://con-verwaltung.bgcondemo.workers.dev/) using fictional data.
- **Report security vulnerabilities privately.** See the [security policy](SECURITY.md#english).
- Open a separate issue for each topic so it can be tracked and closed independently.

### Contributing code (pull requests)

Please **open an issue first** to discuss your idea before you start coding. The feature may already be planned, or another approach might fit better.

Con-Verwaltung uses the [PolyForm Noncommercial License 1.0.0](LICENSE.md). By submitting a pull request, you make your contribution available under the same licence.

> **Commercial licences** are available on request: [con@jpfa.eu](mailto:con@jpfa.eu). See the [README](README.md#commercial-licence).

#### Local development and checks

```bash
npm install
cp .dev.vars.example .dev.vars   # Set SETUP_CODE in .dev.vars (at least 12 characters)
npm run dev        # http://localhost:8787 – local database
npm test           # Run tests in the Workers runtime
npm run check      # Check TypeScript
npm run check:js   # Check board bundles, names and syntax
npm run test:browser -- --project=chrome-pc   # All pages and flows in the browser (first: npx playwright install chromium webkit)
```

- The board source files are in `client/pinnwand/`. After editing them, run `npm run build:pinnwand` and commit the generated `public/pinnwand*.js` files too.
- Include a test in `test/` for each new feature.
- Write interface text in German. Keep it short and avoid jargon: volunteer organisers often use the app on their phones.
- Add user-visible changes to both changelogs, [German](CHANGELOG.md) and [English](CHANGELOG.en.md): one short sentence per change, with version and full date in the heading (e.g. “0.88.7 – 24 December 2026”). `npm run check:js` compares the two.
- Never commit credentials, account IDs or real user data.

In your pull request, explain what changed, why (include the issue number) and how you tested it.
