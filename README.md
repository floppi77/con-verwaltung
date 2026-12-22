# Con-Verwaltung

[English](#english) · [Anleitung für Veranstalter (PDF)](docs/Anleitung-Veranstalter.pdf) · [Anleitung für Admins (PDF)](docs/Anleitung-Admins.pdf)

Organisiere deine Brettspiel-Con von der Anmeldung bis zur Abrechnung. Auf der Live-Pinnwand finden Gäste freie Plätze, eröffnen Spieltische und planen ihre Partien. Die Oberfläche gibt es auf Deutsch und Englisch.

**[Live-Demo ausprobieren](https://con-verwaltung.bgcondemo.workers.dev/c/demo)** – auch als Admin, ohne Passwort. Alles ist öffentlich und wird jede Nacht zurückgesetzt. Bitte nur erfundene Daten verwenden.

[![Demo-Con: Pinnwand mit Spieltischen, freien Plätzen und Filtern](docs/live-demo.png)](https://con-verwaltung.bgcondemo.workers.dev/c/demo)

## Was kann die Con-Verwaltung?

- **Vor der Con:** Einladungen verschicken, Anmeldungen und Zahlungen verwalten, Zimmer verteilen und Mahlzeiten planen.
- **Während der Con:** Spielpartner und Regelerklärer finden, Wartelisten und Tisch-Chat nutzen, im Raumplan nachsehen und auf dem Flohmarkt stöbern.
- **Nach der Con:** Rechnungen als PDF erstellen, Daten fürs Finanzamt exportieren und die Con auswerten.

## Eigene Con einrichten

Du brauchst ein [GitHub-Konto](https://github.com/signup) und ein [Cloudflare-Konto](https://dash.cloudflare.com/sign-up). Die App läuft in deinem eigenen Konto. Innerhalb der Gratisgrenzen von Cloudflare kostet der Betrieb 0 €.

**EU-Datenbank nötig?** Der Knopf garantiert keinen EU-Standort. Lege die Datenbank in diesem Fall vorab mit [Cloudflares EU-Option](https://developers.cloudflare.com/d1/configuration/data-location/) an.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/floppi77/con-verwaltung)

1. Klicke auf **Deploy to Cloudflare** und wähle einen Einrichtungscode (`SETUP_CODE`, mindestens 12 Zeichen). Bewahre ihn sicher auf: Er ermöglicht auch später den Notfallzugang.
2. Öffne die angezeigte Adresse, lege dein Admin-Konto an und folge dem Einrichtungsassistenten.
3. Prüfe vor dem Anmeldestart [E-Mail-Versand](docs/E-Mail-Versand.md), [Datenschutz](docs/Datenschutz-Vorlage.md) und [Impressum](docs/Impressum-Vorlage.md). Die Vorlagen ersetzen keine Rechtsberatung.

[Updates installieren](docs/Update.md) · [Änderungen](CHANGELOG.md) · [Demo-Modus](docs/Demo.md) · [Entwicklung](docs/Entwicklung.md) · [Mitmachen und Fehler melden](CONTRIBUTING.md)

### Kommerzielle Lizenz

Für private, Vereins-, Hobby- und gemeinnützige Cons ist die Nutzung unter [PolyForm Noncommercial 1.0.0](LICENSE.md) kostenlos. Für kommerzielle Nutzung ist eine eigene Lizenz erforderlich: [con@jpfa.eu](mailto:con@jpfa.eu).

---

## English

[Deutsch](#con-verwaltung) · [Guide for organisers (PDF)](docs/Guide-Organisers.pdf) · [Guide for admins (PDF)](docs/Guide-Admins.pdf)

Run your board game convention from registration to final accounts. Guests can find open seats, host games and plan their day on a live board. The interface is available in English and German.

**[Try the live demo](https://con-verwaltung.bgcondemo.workers.dev/c/demo)** – no password needed, even for admin access. Use the flag at the top to switch to English. Everything is public and resets nightly. Please use fictional data only.

[![Demo-Con board showing game tables, available seats and filters](docs/live-demo-en.png)](https://con-verwaltung.bgcondemo.workers.dev/c/demo)

### What can you do?

- **Before the con:** Send invitations, manage registrations and payments, assign rooms and plan meals.
- **During the con:** Find players or someone to teach a game, join waiting lists, chat with your table, check room maps and browse the flea market.
- **After the con:** Create PDF invoices, export tax records and review attendance statistics.

### Set up your own convention

You need a [GitHub account](https://github.com/signup) and a [Cloudflare account](https://dash.cloudflare.com/sign-up). The app runs in your own account at no cost within Cloudflare’s free tier limits.

**Need an EU database?** The button does not guarantee EU hosting. Create the database first using [Cloudflare’s EU jurisdiction option](https://developers.cloudflare.com/d1/configuration/data-location/).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/floppi77/con-verwaltung)

1. Click **Deploy to Cloudflare** and choose a setup code (`SETUP_CODE`, at least 12 characters). Keep it secure: it also grants emergency access.
2. Open the URL Cloudflare gives you, create your admin account and follow the setup wizard.
3. Before opening registration, check email delivery, your [privacy notice](docs/Privacy-Template.md) and your [legal notice](docs/Legal-Notice-Template.md). The templates are not legal advice.

Further reading in German: [Updates](docs/Update.md) · [Changelog](CHANGELOG.md) · [Demo mode](docs/Demo.md) · [Development](docs/Entwicklung.md) · [Contributing and reporting issues](CONTRIBUTING.md)

### Commercial licence

Private, club, hobby and non-profit use is free under [PolyForm Noncommercial 1.0.0](LICENSE.md). Commercial use requires a separate licence. Contact [con@jpfa.eu](mailto:con@jpfa.eu).

© 2026 Joachim Pfaffl
